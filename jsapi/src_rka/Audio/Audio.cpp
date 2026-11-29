/**
 * Audio.cpp — LoliAPP 独立音频播放引擎实现
 */

#define LOG_MODULE "Audio"
#include "loli_log.h"
#include "Audio.hpp"
#include "../Video/AudioOutputManager.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <ctime>
#include <cassert>

#include <unistd.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>
#include <dirent.h>
#include <poll.h>

// 注意：loli_log_l 的签名是 (level, fmt, ...)，没有 module 参数，
// 模块名必须拼进格式串（与 loli_log.h 的 VLOG 宏同款写法）。
// 旧写法把 "Audio" 当格式串、真实消息被当成了可变参数丢弃，只输出 "[I] Audio"。
#define ALOG_I(fmt, ...) loli_log_l(LOG_ALL,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_W(fmt, ...) loli_log_l(LOG_ERR,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_E(fmt, ...) loli_log_l(LOG_ERR,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_D(fmt, ...) loli_log_l(LOG_ALL,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_F(fmt, ...) loli_log_l(LOG_FATAL, "[Audio] " fmt, ##__VA_ARGS__)

// ============================================================
//  工具
// ============================================================

static bool isNumericProcName(const char* name) {
    if (!name || !*name) return false;
    for (const char* p = name; *p; ++p) {
        if (*p < '0' || *p > '9') return false;
    }
    return true;
}

static std::string readProcCmdline(pid_t pid) {
    char path[64];
    snprintf(path, sizeof(path), "/proc/%d/cmdline", (int)pid);
    FILE* f = fopen(path, "rb");
    if (!f) return "";
    char buf[4096];
    size_t n = fread(buf, 1, sizeof(buf) - 1, f);
    fclose(f);
    if (n == 0) return "";
    buf[n] = '\0';
    std::string cmd(buf, n);
    for (char& ch : cmd) {
        if (ch == '\0') ch = ' ';
    }
    return cmd;
}

// 是否是「我们自己上一轮遗留的」音频进程。
//
// 注意刻意**不匹配** /oem/YoudaoDictPen/output/SoundPlayer：那是厂商守护进程，
// 系统提示音/播放器都靠它，杀掉会连带影响整机声音。它与我们抢 card0 时表现为 EBUSY，
// 按 doc 的建议后续应走 ydubus stop，而不是 kill。
static bool isStaleLoliAudioProcess(const std::string& cmd) {
    if (cmd.empty()) return false;

    // 本机（RV1106）的链路：解码端 ffmpeg(pipe:1) + 输出端 ffmpeg(-f alsa hw:0,0)
    if (cmd.find("ffmpeg") != std::string::npos &&
        cmd.find("-f alsa") != std::string::npos) {
        return true;
    }
    if (cmd.find("ffmpeg") != std::string::npos &&
        cmd.find("/tmp/loli_audio_prog.fifo") != std::string::npos) {
        return true;
    }
    // 旧版本遗留（cvi/s6 的 aplay 链路），一并回收
    if (cmd.find("aplay") != std::string::npos) return true;
    if (cmd.find("ffmpeg") != std::string::npos &&
        cmd.find("-nostdin -hide_banner -loglevel error -i") != std::string::npos) {
        return true;
    }
    if (cmd.find("/tmp/loli_audio_s6.fifo") != std::string::npos &&
        cmd.find("aplay") != std::string::npos) {
        return true;
    }
    return false;
}

static void killStaleLoliAudioProcesses(const char* reason) {
    DIR* dir = opendir("/proc");
    if (!dir) {
        ALOG_W("清理旧音频进程失败: opendir(/proc): %s", strerror(errno));
        return;
    }

    int killed = 0;
    const pid_t self = getpid();
    struct dirent* entry = nullptr;
    while ((entry = readdir(dir)) != nullptr) {
        if (!isNumericProcName(entry->d_name)) continue;
        pid_t pid = (pid_t)atoi(entry->d_name);
        if (pid <= 1 || pid == self) continue;
        std::string cmd = readProcCmdline(pid);
        if (!isStaleLoliAudioProcess(cmd)) continue;
        ALOG_W("%s: kill stale audio pid=%d cmd=%s", reason, (int)pid, cmd.c_str());
        if (kill(pid, SIGKILL) == 0) ++killed;
    }
    closedir(dir);
    ALOG_I("%s: 清理旧音频进程完成 killed=%d", reason, killed);
    usleep(100000);
}

int64_t AudioBridge::nowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000LL + ts.tv_nsec / 1000000LL;
}

// ============================================================
//  构造 / 析构
// ============================================================

AudioBridge::AudioBridge() {
    loli_log_init();
    // 读持久化音频设备配置（与 Video 模块共用同一配置文件）
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "r");
    if (f) {
        char buf[256] = {0};
        if (fgets(buf, sizeof(buf), f)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) audio_device_ = buf;
        }
        fclose(f);
    }
    ALOG_I("AudioBridge 初始化，设备=%s",
           audio_device_.empty() ? "自动" : audio_device_.c_str());
}

AudioBridge::~AudioBridge() {
    ALOG_I("AudioBridge 析构");
    vol_thread_run_.store(false);                       // 先让音量监视线程退出
    if (vol_thread_.joinable()) vol_thread_.join();     // 分片睡 50ms，最多等一小下
    stopInternal();
}

// ============================================================
//  ALSA 设备探测（10s 缓存）
// ============================================================

std::string AudioBridge::getAlsaDevice() {
    // 本机（RV1106 / Y09）只有一张声卡：card0 = rv1106-acodec，播放端 pcmC0D0p。
    // /etc/asound.conf 里的 speaker/tc_analog/tc_digital 指向 card1/3/4 与
    // "Master Playback Volume"，在本机全部不存在 —— 用它只会打开失败。
    //
    // 所以这里固定 hw:0,0（与 Video 模块的 A6_ALSA_DEVICE 一致）。
    // audio_device.cfg 里可能残留旧版本写下的 asound.conf 名字，这里不再采信，
    // 只记一行日志，避免"设备名看着对、实际打不开"。
    if (!audio_device_.empty() && audio_device_ != "hw:0,0") {
        ALOG_W("忽略持久化的输出设备 '%s'（本机只有 card0，统一用 hw:0,0）",
               audio_device_.c_str());
    }
    return "hw:0,0";
}

// ============================================================
//  事件队列
// ============================================================

void AudioBridge::pushEvent(AudioEvent evt) {
    std::lock_guard<std::mutex> lk(event_mutex_);
    // 最多保留 64 个事件，避免无人消费时内存无限增长
    if (event_queue_.size() < 64) {
        event_queue_.push(std::move(evt));
    }
}

// ============================================================
//  进度读取线程
//
//  读取 ffmpeg -progress 输出的命名管道，解析 out_time_ms。
//  格式（每 ~500ms 一帧）：
//    out_time_us=2000000
//    out_time_ms=2000
//    out_time=00:00:02.000000
//    progress=continue   ← 每组最后一行
//    ...
//    progress=end        ← 播放自然结束
// ============================================================

void AudioBridge::progressReaderFn() {
    ALOG_D("progressReaderFn 启动");

    // 以阻塞读方式打开 FIFO（会等待 ffmpeg 打开写端）
    int fd = open(PROGRESS_FIFO, O_RDONLY);
    if (fd < 0) {
        ALOG_E("打开 progress FIFO 失败: %s", strerror(errno));
        return;
    }

    FILE* fp = fdopen(fd, "r");
    if (!fp) {
        close(fd);
        ALOG_E("fdopen progress FIFO 失败");
        return;
    }

    char line[256];
    while (threads_running_.load() && fgets(line, sizeof(line), fp)) {
        line[strcspn(line, "\r\n")] = '\0';

        if (strncmp(line, "out_time_ms=", 12) == 0) {
            int64_t t = (int64_t)atoll(line + 12);
            // ffmpeg 的 out_time_ms 单位是微秒(microseconds)，需除以 1000 转为毫秒。
            // 注意：-ss 放在 -i 之前属于「输入定位」，ffmpeg 的输出时间戳会从 0 重算，
            // 所以必须加上本次起播的 seek 偏移；否则 seek 之后上报位置会跳回 0，
            // 表现就是「进度条重置、但音乐确实已经被拉到新位置」。
            if (t >= 0) pos_ms_.store(current_start_ms_ + t / 1000);

        } else if (strncmp(line, "Duration: ", 10) == 0) {
            // ffmpeg 有时也把 duration 写进 progress（实际不多见）
            // 主要靠 ffprobe 取，这里是补充
        } else if (strcmp(line, "progress=end") == 0) {
            ALOG_I("progress=end 检测到播放自然结束");
            natural_end_.store(true);
            AudioEvent evt;
            evt.type = AudioEventType::END;
            pushEvent(evt);
            break;
        }
        // progress=continue → 忽略，继续读
    }

    fclose(fp);
    is_playing_.store(false);
    ALOG_D("progressReaderFn 退出");
}

// ============================================================
//  监控线程（备用结束检测 + pid 回收）
//
//  等待 ffmpeg 进程退出；如果是自然退出（WIFEXITED）且 progressReader
//  没有先推 END 事件，则这里推一个 END 事件（双保险）。
// ============================================================

void AudioBridge::monitorFn() {
    ALOG_D("monitorFn 启动，ffmpeg_pid=%d", (int)ffmpeg_pid_);

    while (threads_running_.load()) {
        usleep(200000);  // 200ms 轮询
        if (ffmpeg_pid_ <= 0) break;

        // ALSA 输出端先于解码端退出 = 输出设备没了（声卡被占 / 路由变化）：
        // 这是「被打断」，绝不能当成自然播完，否则前端会一路自动切歌。
        if (sink_pid_ > 0) {
            int ast = 0;
            pid_t ar = waitpid(sink_pid_, &ast, WNOHANG);
            if (ar == sink_pid_) {
                sink_pid_ = -1;
                if (ffmpeg_pid_ > 0) {
                    ALOG_W("ALSA 输出端提前退出（输出设备丢失？）exit=%d sig=%d → 判定为被打断",
                           WIFEXITED(ast) ? WEXITSTATUS(ast) : -1,
                           WIFSIGNALED(ast) ? WTERMSIG(ast) : -1);
                    natural_end_.store(false);
                    is_playing_.store(false);
                    kill(ffmpeg_pid_, SIGKILL);   // 别让它继续解码
                }
            }
        }

        int st;
        pid_t r = waitpid(ffmpeg_pid_, &st, WNOHANG);
        if (r == 0) continue;  // 还在跑
        if (r < 0) break;      // 出错（进程已被其他地方回收）

        // 进程退出
        ffmpeg_pid_ = -1;

        if (WIFEXITED(st) || WIFSIGNALED(st)) {
            bool natural = WIFEXITED(st) && (WEXITSTATUS(st) == 0);
            ALOG_I("ffmpeg 退出: exit=%d sig=%d natural=%d",
                   WIFEXITED(st) ? WEXITSTATUS(st) : -1,
                   WIFSIGNALED(st) ? WTERMSIG(st) : -1,
                   (int)natural);
            if (natural) {
                natural_end_.store(true);
                // progressReaderFn 已经推了 END，这里不重复推
                // 但如果它没推（异常路径），则在这里补一个
                // 用一个 500ms 的等待判断事件队列
                usleep(500000);
                // 暂无简单方法判断是否已有 END，所以这里多推一个
                // JS 侧 poll() 处理时对多余 END 去重即可
                if (!is_playing_.load()) {
                    AudioEvent evt;
                    evt.type = AudioEventType::END;
                    pushEvent(evt);
                }
            }
        }
        break;
    }

    ALOG_D("monitorFn 退出");
}

// ============================================================
//  ffprobe 异步获取时长
// ============================================================

void AudioBridge::probeDurationAsync(const std::string& path) {
    std::thread([this, path]() {
        char cmd[4096];
        // ffprobe 输出纯数字秒数
        snprintf(cmd, sizeof(cmd),
            "ffprobe -v quiet -show_entries format=duration "
            "-of csv=p=0 \"%s\" 2>/dev/null",
            path.c_str());
        FILE* fp = popen(cmd, "r");
        if (!fp) return;
        char buf[64] = {0};
        if (fgets(buf, sizeof(buf), fp)) {
            double sec = atof(buf);
            if (sec > 0) {
                int64_t ms = (int64_t)(sec * 1000.0);
                duration_ms_.store(ms);
                ALOG_I("ffprobe 时长: %.2fs (%lldms)", sec, (long long)ms);
                // 同时推一个进度事件让 JS 侧及时感知到 duration 更新
                AudioEvent evt;
                evt.type     = AudioEventType::PROGRESS;
                evt.position = pos_ms_.load();
                evt.duration = ms;
                pushEvent(evt);
            }
        }
        pclose(fp);
    }).detach();
}

// ============================================================
//  停止内部（清理进程、线程、管道）
// ============================================================

void AudioBridge::stopInternal() {
    ALOG_D("stopInternal");
    threads_running_.store(false);
    natural_end_.store(false);   // 主动停止/切歌/seek 都不算「自然播完」

    // 先杀解码端（它关闭写端后输出端读到 EOF 会自然退出）
    if (ffmpeg_pid_ > 0) {
        kill(ffmpeg_pid_, SIGKILL);
        waitpid(ffmpeg_pid_, nullptr, 0);
        ffmpeg_pid_ = -1;
    }

    // 关闭管道（促使输出端 stdin 得到 EOF 尽快退出）
    if (pipe_write_ >= 0) { close(pipe_write_); pipe_write_ = -1; }
    if (pipe_read_  >= 0) { close(pipe_read_);  pipe_read_  = -1; }

    // 等输出端自然退出（最多 1s）；超时就强杀
    if (sink_pid_ > 0) {
        for (int i = 0; i < 10; i++) {
            int st;
            int r = waitpid(sink_pid_, &st, WNOHANG);
            // >0 已退出；<0(ECHILD) 说明已被 monitorFn 收掉，同样可以收工
            if (r != 0) { sink_pid_ = -1; break; }
            usleep(100000);
        }
        if (sink_pid_ > 0) {
            kill(sink_pid_, SIGKILL);
            waitpid(sink_pid_, nullptr, 0);
            sink_pid_ = -1;
        }
    }

    // join 线程（线程内会检测 threads_running_ 退出）
    if (progress_reader_thread_.joinable()) progress_reader_thread_.join();
    if (monitor_thread_.joinable())         monitor_thread_.join();

    // 清理 FIFO
    unlink(PROGRESS_FIFO);

    is_playing_.store(false);
    is_paused_.store(false);
    pos_ms_.store(0);
    pause_at_ms_   = 0;
    paused_acc_ms_ = 0;
}

// ============================================================
//  启动进程（ffmpeg + aplay）
// ============================================================

bool AudioBridge::startProcesses(const std::string& path, int64_t startMs) {
    std::string dev = getAlsaDevice();
    natural_end_.store(false);   // 新一轮播放，先撤销上一轮的「自然播完」标记
    ALOG_I("startProcesses: path=%s startMs=%lld dev=%s",
           path.c_str(), (long long)startMs, dev.c_str());

    // 创建进度 FIFO
    unlink(PROGRESS_FIFO);
    if (mkfifo(PROGRESS_FIFO, 0666) < 0 && errno != EEXIST) {
        ALOG_W("mkfifo 失败: %s", strerror(errno));
        // 继续运行，只是没有准确进度了
    }

    // 创建音频传输管道：ffmpeg stdout → aplay stdin
    int pfd[2];
    if (pipe(pfd) < 0) {
        ALOG_E("pipe: %s", strerror(errno));
        return false;
    }

    // ── fork ffmpeg ──────────────────────────────────────────
    pid_t fpid = fork();
    if (fpid < 0) {
        ALOG_E("fork ffmpeg: %s", strerror(errno));
        close(pfd[0]); close(pfd[1]); return false;
    }

    if (fpid == 0) {
        // 子进程：ffmpeg
        setsid();
        close(STDIN_FILENO);
        // stdout → 管道写端（音频 PCM）
        dup2(pfd[1], STDOUT_FILENO);
        close(pfd[0]); close(pfd[1]);
        // stderr → 日志文件
        int lfd = open(LOLI_LOG_PATH,
                       O_WRONLY | O_CREAT | O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        // 构建参数（避免 shell 注入，使用 execvp）
        std::vector<const char*> args;
        args.push_back("ffmpeg");
        args.push_back("-y");

        // Seek 起点
        char ssStr[32] = "";
        if (startMs > 0) {
            snprintf(ssStr, sizeof(ssStr), "%.3f", startMs / 1000.0);
            args.push_back("-ss");
            args.push_back(ssStr);
        }

        args.push_back("-i");
        args.push_back(path.c_str());

        // 全局选项
        args.push_back("-nostdin");
        args.push_back("-v"); args.push_back("warning");

        // 输出：PCM → stdout（pipe:1）
        args.push_back("-vn");
        args.push_back("-af"); args.push_back("aresample=44100");
        args.push_back("-c:a"); args.push_back("pcm_s16le");
        args.push_back("-f"); args.push_back("s16le");
        args.push_back("-ar"); args.push_back("44100");
        args.push_back("-ac"); args.push_back("2");

        // 进度输出 → FIFO（每 500ms 一次）
        args.push_back("-progress");
        args.push_back(PROGRESS_FIFO);

        // 隐藏 stats（避免与 progress 格式冲突）
        args.push_back("-nostats");

        // 输出到 stdout
        args.push_back("pipe:1");
        args.push_back(nullptr);

        execvp("ffmpeg", const_cast<char* const*>(args.data()));
        fprintf(stderr, "[Audio] execvp ffmpeg 失败: %s\n", strerror(errno));
        _exit(1);
    }

    // ── 父进程：记录写端（不需要它，但先保留以便 stopInternal 关闭）
    close(pfd[1]);  // 父进程关闭写端；ffmpeg 独占写端
    // 注：pipe_write_ 在 fork 前已经关闭，这里不需要额外保存

    // ── fork ALSA 输出端 ─────────────────────────────────────
    // 本机（RV1106）没有 aplay，也没有 libasound 的 aplay 封装；
    // 唯一可用的输出是 ffmpeg 的 alsa muxer（/usr/bin/ffmpeg 4.4.1，libavdevice NEEDED libasound.so.2）。
    // 与 Video 模块的链路保持一致：解码 ffmpeg → PCM 管道 → 输出 ffmpeg -f alsa hw:0,0。
    pid_t apid = fork();
    if (apid < 0) {
        ALOG_E("fork alsa consumer: %s", strerror(errno));
        kill(fpid, SIGKILL); waitpid(fpid, nullptr, 0);
        close(pfd[0]);
        return false;
    }

    if (apid == 0) {
        // 子进程：ALSA 输出端（ffmpeg）
        setsid();
        // stdin → 管道读端（PCM 来自解码端）
        dup2(pfd[0], STDIN_FILENO);
        close(pfd[0]);
        // stdout/stderr → 日志
        int lfd = open(LOLI_LOG_PATH,
                       O_WRONLY | O_CREAT | O_APPEND, 0644);
        if (lfd >= 0) {
            dup2(lfd, STDOUT_FILENO);
            dup2(lfd, STDERR_FILENO);
            close(lfd);
        }

        execlp("ffmpeg", "ffmpeg",
               "-nostdin", "-v", "warning",
               "-f", "s16le", "-ar", "44100", "-ac", "2",
               "-i", "pipe:0",
               "-f", "alsa", dev.c_str(),
               (char*)nullptr);
        fprintf(stderr, "[Audio] execvp ffmpeg(alsa) 失败: %s\n", strerror(errno));
        _exit(1);
    }

    // 父进程关闭读端（ALSA 输出端独占）
    close(pfd[0]);

    ffmpeg_pid_ = fpid;
    sink_pid_  = apid;
    pipe_read_  = -1;   // 已交给 ALSA 输出端
    pipe_write_ = -1;   // 已交给 ffmpeg

    ALOG_I("ffmpeg pid=%d  aplay pid=%d  dev=%s", (int)fpid, (int)apid, dev.c_str());
    return true;
}

// ============================================================
//  启动监控线程
// ============================================================

void AudioBridge::startThreads() {
    threads_running_.store(true);
    progress_reader_thread_ = std::thread(&AudioBridge::progressReaderFn, this);
    monitor_thread_         = std::thread(&AudioBridge::monitorFn,         this);
}

// ============================================================
//  JS API：play(path [, startMs])
// ============================================================

void AudioBridge::play(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        JS_ThrowTypeError(ctx, "Audio.play: 需要路径参数");
        return;
    }
    const char* pc = JS_ToCString(ctx, info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string path = pc;
    JS_FreeCString(ctx, pc);

    int64_t startMs = 0;
    if (info.Length() >= 2) {
        int32_t v = 0; JS_ToInt32(ctx, &v, info[1]); startMs = (int64_t)v;
    }

    ALOG_I("play: \"%s\" startMs=%lld", path.c_str(), (long long)startMs);

    killStaleLoliAudioProcesses("Audio.play");
    stopInternal();

    current_path_      = path;
    current_start_ms_  = startMs;
    pos_ms_.store(startMs);
    duration_ms_.store(0);  // 异步更新

    if (!startProcesses(path, startMs)) {
        AudioEvent err;
        err.type    = AudioEventType::ERROR;
        err.message = "启动 ffmpeg/aplay 失败";
        pushEvent(err);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    startThreads();
    is_playing_.store(true);
    is_paused_.store(false);
    paused_acc_ms_ = 0;
    pause_at_ms_   = 0;

    // 异步获取时长
    probeDurationAsync(path);

    // 状态变更事件
    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "playing";
    pushEvent(evt);

    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// ============================================================
//  JS API：pause()
// ============================================================

void AudioBridge::pause(JQUTIL_NS::JQFunctionInfo& info) {
    if (!is_playing_.load() || is_paused_.load()) return;

    // 先停 ffmpeg（解码），再停 aplay（播放）
    // 顺序：先停 ffmpeg 避免管道再写入，再停 aplay 让它保留当前缓冲
    if (ffmpeg_pid_ > 0) kill(ffmpeg_pid_, SIGSTOP);
    if (sink_pid_  > 0) kill(sink_pid_,  SIGSTOP);

    is_paused_.store(true);
    pause_at_ms_ = nowMs();
    ALOG_I("pause");

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "paused";
    pushEvent(evt);
}

// ============================================================
//  JS API：resume()
// ============================================================

void AudioBridge::resume(JQUTIL_NS::JQFunctionInfo& info) {
    if (!is_playing_.load() || !is_paused_.load()) return;

    // 先恢复 aplay（开始消费缓冲），再恢复 ffmpeg（继续解码）
    if (sink_pid_  > 0) kill(sink_pid_,  SIGCONT);
    if (ffmpeg_pid_ > 0) kill(ffmpeg_pid_, SIGCONT);

    if (pause_at_ms_ > 0) {
        paused_acc_ms_ += nowMs() - pause_at_ms_;
        pause_at_ms_ = 0;
    }
    is_paused_.store(false);
    ALOG_I("resume");

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "playing";
    pushEvent(evt);
}

// ============================================================
//  JS API：seek(ms)
// ============================================================

void AudioBridge::seek(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int32_t ms = 0; JS_ToInt32(ctx, &ms, info[0]);
    if (ms < 0) ms = 0;
    ALOG_I("seek(%dms)", ms);

    if (current_path_.empty()) {
        ALOG_W("seek: 无当前播放文件");
        return;
    }

    // 停止旧进程
    stopInternal();

    // 重置状态并重启
    current_start_ms_  = (int64_t)ms;
    pos_ms_.store((int64_t)ms);
    paused_acc_ms_ = 0;
    pause_at_ms_   = 0;

    if (!startProcesses(current_path_, (int64_t)ms)) {
        AudioEvent err;
        err.type    = AudioEventType::ERROR;
        err.message = "seek 重启失败";
        pushEvent(err);
        return;
    }

    startThreads();
    is_playing_.store(true);
    is_paused_.store(false);

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "playing";
    pushEvent(evt);
}

// ============================================================
//  JS API：stop()
// ============================================================

void AudioBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    ALOG_I("stop");
    stopInternal();
    current_path_.clear();

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "stopped";
    pushEvent(evt);
}

// ============================================================
//  JS API：getState() → {playing, paused, position, duration}
// ============================================================

void AudioBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();

    int64_t pos = pos_ms_.load();
    int64_t dur = duration_ms_.load();

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "playing",  JS_NewBool(ctx,  is_playing_.load()));
    JS_SetPropertyStr(ctx, obj, "paused",   JS_NewBool(ctx,  is_paused_.load()));
    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, dur));
    // ended：本轮是不是真的播到结尾（前端据此区分「下一首」与「被打断→暂停」）
    JS_SetPropertyStr(ctx, obj, "ended",    JS_NewBool(ctx, natural_end_.load()));
    info.GetReturnValue().Set(obj);
}

// ============================================================
//  JS API：poll() → 事件数组（drain）
// ============================================================

void AudioBridge::poll(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    uint32_t idx = 0;

    std::queue<AudioEvent> drain;
    {
        std::lock_guard<std::mutex> lk(event_mutex_);
        std::swap(drain, event_queue_);
    }

    // 对 END 事件去重（monitorFn 可能重复推）
    bool end_pushed = false;

    while (!drain.empty()) {
        AudioEvent& e = drain.front();

        if (e.type == AudioEventType::END) {
            if (end_pushed) { drain.pop(); continue; }
            end_pushed = true;
        }

        JSValue obj = JS_NewObject(ctx);
        switch (e.type) {
            case AudioEventType::PROGRESS:
                JS_SetPropertyStr(ctx, obj, "type",     JS_NewString(ctx, "progress"));
                JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, e.position));
                JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, e.duration));
                break;
            case AudioEventType::END:
                JS_SetPropertyStr(ctx, obj, "type", JS_NewString(ctx, "end"));
                break;
            case AudioEventType::ERROR:
                JS_SetPropertyStr(ctx, obj, "type",    JS_NewString(ctx, "error"));
                JS_SetPropertyStr(ctx, obj, "message", JS_NewString(ctx, e.message.c_str()));
                break;
            case AudioEventType::STATE_CHANGE:
                JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "stateChange"));
                JS_SetPropertyStr(ctx, obj, "state", JS_NewString(ctx, e.state.c_str()));
                break;
        }
        JS_DefinePropertyValueUint32(ctx, arr, idx++, obj, JS_PROP_C_W_E);
        drain.pop();
    }

    // 始终附加一个当前进度（方便 JS 不订阅 PROGRESS 事件也能知道位置）
    // 只在播放中时附加
    if (is_playing_.load()) {
        JSValue prog = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, prog, "type",     JS_NewString(ctx, "progress"));
        JS_SetPropertyStr(ctx, prog, "position", JS_NewInt64(ctx, pos_ms_.load()));
        JS_SetPropertyStr(ctx, prog, "duration", JS_NewInt64(ctx, duration_ms_.load()));
        JS_DefinePropertyValueUint32(ctx, arr, idx++, prog, JS_PROP_C_W_E);
    }

    info.GetReturnValue().Set(arr);
}

// ============================================================
//  系统音量：RV1106 (rv1106-acodec) 的真实链路
//
//  本机没有 amixer / aplay，也不能用 /etc/asound.conf 里的 card1/2/7 与
//  "Master Playback Volume"（那些都是别的机型的陈旧配置）。
//  唯一的播放控件是 card0 的 `DAC LINEOUT Volume`，走 tinymix。
//  详细事实与逆向依据见 work/rka-822/AUDIO_REVERSE_Y09_RV1106.md。
//
//  与 Video 模块共用同一个蓝牙能力判断（AudioOutputManager::BluetoothAvailable），
//  无蓝牙的机型不会去调 bluealsa。
// ============================================================

#include "SysVolume.hpp"
using namespace loli_rka_sysvol;


void AudioBridge::storeVolumeCache(int percent, int raw, bool ok,
                                   const std::string& device, const std::string& key,
                                   const std::string& source,
                                   const std::string& reason) {
    {
        std::lock_guard<std::mutex> lk(vol_mutex_);
        vol_device_ = device;
        vol_key_    = key;
        vol_source_ = source;
        vol_reason_ = reason;
    }
    vol_percent_.store(percent);
    vol_raw_.store(raw);
    vol_ok_.store(ok);
    vol_updated_ms_.store(monoMs());
}

// 后台刷音量缓存。
//
// 判定逻辑全部在 SysVolume.hpp 的 ReadCurrentPercent()：扬声器（唯一能控硬件的一路）
// 以 tinymix 回读的 `DAC LINEOUT Volume` 为准，其余路由读 sysconfig。
void AudioBridge::refreshVolumeCache() {
    const SysVolTarget t = ResolveSysVolTarget();
    int raw = -1;
    std::string source = "none";
    const int percent = ReadCurrentPercent(t, &raw, &source);

    storeVolumeCache(percent, raw, (percent >= 0), t.device, t.key, source, t.reason);

    // 只在值/设备变化时打日志，避免刷屏
    static int lastPercent = -2;
    static std::string lastDevice;
    if (percent != lastPercent || t.device != lastDevice) {
        lastPercent = percent;
        lastDevice = t.device;
        ALOG_I("系统音量: device=%s key=%s percent=%d raw=%d source=%s%s%s",
               t.device.c_str(), t.key.c_str(), percent, raw, source.c_str(),
               t.reason.empty() ? "" : " reason=", t.reason.c_str());
    }
}

void AudioBridge::volumeMonitorFn() {
    ALOG_I("音量监视线程启动");
    while (vol_thread_run_.load()) {
        refreshVolumeCache();
        // 3 秒一刷；按 50ms 分片睡，便于被要求退出时立刻响应
        for (int i = 0; i < 60 && vol_thread_run_.load(); ++i) usleep(50000);
        // 30 秒内没人再查（页面关了 / App 已销毁，析构不一定跑得到）就自行退出，
        // 免得残留线程一直 popen 后端命令。
        if (monoMs() - vol_last_query_ms_.load() > 30000) break;
    }
    vol_thread_run_.store(false);
    ALOG_I("音量监视线程退出");
}

void AudioBridge::ensureVolumeMonitor() {
    vol_last_query_ms_.store(monoMs());
    if (vol_thread_run_.load()) return;
    if (vol_thread_.joinable()) vol_thread_.join();   // 回收上一轮已结束的线程
    vol_thread_run_.store(true);
    vol_thread_ = std::thread([this]() { volumeMonitorFn(); });
}

// ============================================================
//  JS API：setVolume(0.0~1.0) / getSystemVolume / setSystemVolume
// ============================================================

void AudioBridge::setVolume(JQUTIL_NS::JQFunctionInfo& info) {
    // (0.0~1.0) → 系统音量。本机走 tinymix 写 card0 的 "DAC LINEOUT Volume"
    // 并把百分比落盘到 sys_config（见 SysVolume.hpp）。
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    double vol = 1.0;
    if (JS_ToFloat64(ctx, &vol, info[0]) != 0) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    if (vol < 0.0) vol = 0.0;
    if (vol > 1.0) vol = 1.0;
    int pct = (int)(vol * 100.0 + 0.5);
    SysVolTarget used;
    const bool ok = SetSystemVolumePercent(pct, &used);
    if (ok) storeVolumeCache(pct, used.hwControllable ? PercentToRaw(pct) : -1,
                             true, used.device, used.key, "set", used.reason);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void AudioBridge::getSystemVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();

    // 本函数**不跑任何命令**：只把后台监视线程拉起来 + 立刻返回缓存值。
    // 取音量要 popen sys_config/amixer，而设备上 amixer 访问声卡控件会瞬时挂死
    // （实测 >200s 不返回）——以前在 JS 线程里同步跑，一堵整个 App 就冻死。
    ensureVolumeMonitor();

    bool     ok = false;
    int      percent = -1, raw = -1;
    int64_t  updatedMs = 0;
    std::string device, key, source, reason;
    {
        std::lock_guard<std::mutex> lk(vol_mutex_);
        ok        = vol_ok_.load();
        percent   = vol_percent_.load();
        raw       = vol_raw_.load();
        updatedMs = vol_updated_ms_.load();
        device    = vol_device_;
        key       = vol_key_;
        source    = vol_source_;
        reason    = vol_reason_;
    }
    int64_t ageMs = updatedMs > 0 ? (monoMs() - updatedMs) : -1;

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "ok",     JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, obj, "volume", JS_NewInt32(ctx, percent));
    JS_SetPropertyStr(ctx, obj, "device", JS_NewString(ctx, device.c_str()));
    JS_SetPropertyStr(ctx, obj, "key",    JS_NewString(ctx, key.c_str()));
    JS_SetPropertyStr(ctx, obj, "raw",    JS_NewInt32(ctx, raw));
    JS_SetPropertyStr(ctx, obj, "source", JS_NewString(ctx, source.c_str()));
    JS_SetPropertyStr(ctx, obj, "reason", JS_NewString(ctx, reason.c_str()));
    JS_SetPropertyStr(ctx, obj, "ageMs",  JS_NewInt32(ctx, (int32_t)ageMs));
    info.GetReturnValue().Set(obj);
}

void AudioBridge::setSystemVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    int32_t percent = 0;
    if (JS_ToInt32(ctx, &percent, info[0]) != 0) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    SysVolTarget used;
    const bool ok = SetSystemVolumePercent((int)percent, &used);
    if (ok) storeVolumeCache((int)percent, used.hwControllable ? PercentToRaw((int)percent) : -1,
                             true, used.device, used.key, "set", used.reason);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

// ============================================================
//  JS API：setAudioOutput / getAudioOutput / listAudioDevices
// ============================================================

void AudioBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    audio_device_ = p;
    JS_FreeCString(ctx, p);
    // 持久化
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "w");
    if (f) { fprintf(f, "%s\n", audio_device_.c_str()); fclose(f); }
    ALOG_I("音频输出设备: %s", audio_device_.c_str());
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void AudioBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), audio_device_.c_str()));
}

void AudioBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    // 本机唯一可用输出：card0 = rv1106-acodec，播放端 pcmC0D0p → hw:0,0
    {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, "hw:0,0"));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "alsa"));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, "内置扬声器 (rv1106-acodec card0)"));
        JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, true));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
    }

    // 无蓝牙机型直接跳过，不执行 bluealsa-aplay（避免刷日志 / 白等超时）
    if (AudioOutputManager::BluetoothAvailable()) {
        FILE* bt = popen("bluealsa-aplay -L 2>/dev/null", "r");
        if (bt) {
            char buf[256];
            while (fgets(buf, sizeof(buf), bt)) {
                buf[strcspn(buf, "\r\n")] = '\0';
                if (strncmp(buf, "bluealsa:", 9) != 0 || !strstr(buf, "a2dp")) continue;
                std::string pcm(buf);
                std::string label = "蓝牙 A2DP: ";
                size_t s = pcm.find("DEV="), e = pcm.find(",", s);
                if (s != std::string::npos && e != std::string::npos)
                    label += pcm.substr(s + 4, e - s - 4);
                JSValue obj = JS_NewObject(ctx);
                JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, pcm.c_str()));
                JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "bt"));
                JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, label.c_str()));
                JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, false));
                JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
            }
            pclose(bt);
        }
    }

    info.GetReturnValue().Set(arr);
}

// ============================================================
//  模块注册
// ============================================================

JSValue AudioBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Audio");
    tpl->InstanceTemplate()->setObjectCreator([]() { return new AudioBridge(); });

    // 播放控制
    tpl->SetProtoMethod("play",    &AudioBridge::play);
    tpl->SetProtoMethod("pause",   &AudioBridge::pause);
    tpl->SetProtoMethod("resume",  &AudioBridge::resume);
    tpl->SetProtoMethod("seek",    &AudioBridge::seek);
    tpl->SetProtoMethod("stop",    &AudioBridge::stop);

    // 状态 & 事件
    tpl->SetProtoMethod("getState", &AudioBridge::getState);
    tpl->SetProtoMethod("poll",     &AudioBridge::poll);

    // 音频输出
    tpl->SetProtoMethod("setVolume",       &AudioBridge::setVolume);
    tpl->SetProtoMethod("getSystemVolume", &AudioBridge::getSystemVolume);
    tpl->SetProtoMethod("setSystemVolume", &AudioBridge::setSystemVolume);
    tpl->SetProtoMethod("setAudioOutput",  &AudioBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",  &AudioBridge::getAudioOutput);
    tpl->SetProtoMethod("listAudioDevices",&AudioBridge::listAudioDevices);

    return tpl->CallConstructor();
}
