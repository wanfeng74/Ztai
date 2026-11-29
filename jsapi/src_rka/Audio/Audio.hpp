#pragma once

/**
 * Audio.hpp — LoliAPP 独立音频播放引擎
 *
 * 实现原理：
 *  - ffmpeg 子进程：解码任意格式 → PCM s16le → stdout 管道
 *                   同时写 -progress 到命名管道，提供准确的实时进度
 *  - aplay  子进程：从管道读 PCM，输出到 ALSA / 蓝牙 bluealsa
 *  - progress_reader 线程：读 ffmpeg -progress 命名管道，更新 pos_ms_
 *  - monitor 线程：waitpid(WNOHANG) 检测 ffmpeg 自然结束，推 END 事件
 *
 * JS 侧通过 poll() 轮询事件队列（与 Fetch.downloadPoll 相同模式）。
 * 暂停/恢复：SIGSTOP/SIGCONT 同时作用于 ffmpeg 和 aplay 两个 pid。
 * Seek：kill 两者后用 -ss 重启，准确定位。
 */

#include "jqutil_v2/jqutil.h"
#include "loli_log.h"

#include <string>
#include <vector>
#include <thread>
#include <mutex>
#include <atomic>
#include <queue>
#include <cstdint>
#include <sys/types.h>

// ============================================================
//  事件
// ============================================================

enum class AudioEventType {
    PROGRESS,
    END,
    ERROR,
    STATE_CHANGE
};

struct AudioEvent {
    AudioEventType type;
    int64_t  position = 0;   // ms (PROGRESS)
    int64_t  duration = 0;   // ms (PROGRESS)
    std::string message;     // ERROR
    std::string state;       // STATE_CHANGE: "playing"|"paused"|"stopped"
};

// ============================================================
//  AudioBridge
// ============================================================

class AudioBridge : public JQUTIL_NS::JQBaseObject {
public:
    AudioBridge();
    ~AudioBridge() override;

    // ── 播放控制 ────────────────────────────────────────────
    void play(JQUTIL_NS::JQFunctionInfo& info);     // (path [, startMs])
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);     // (ms)
    void stop(JQUTIL_NS::JQFunctionInfo& info);

    // ── 状态查询 ────────────────────────────────────────────
    void getState(JQUTIL_NS::JQFunctionInfo& info);
    // → { playing, paused, position(ms), duration(ms), ended }
    //   ended：上一次停止是否为「自然播完」。中途被打断（输出设备消失/解码失败）为 false，
    //   前端据此区分「播完了→下一首」和「被打断了→暂停在原地」。

    // ── 事件轮询 ────────────────────────────────────────────
    void poll(JQUTIL_NS::JQFunctionInfo& info);
    // → [ {type, position, duration, message, state}, ... ]

    // ── 音频输出 ────────────────────────────────────────────
    void setVolume(JQUTIL_NS::JQFunctionInfo& info);      // (0.0~1.0) → 系统音量
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info); // (deviceName)
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info);

    // ── 系统音量（与厂商 HAL 同源，详见 Audio.cpp 顶部说明） ──
    // 读：当前输出设备的音量百分比
    // → { ok, volume(0~100), device, key, raw, source, reason, ageMs }
    //
    // 注意：读值走**后台线程 + 缓存**，本函数在 JS 线程上只读缓存、不跑任何命令。
    // 取音量需要 popen `sys_config`/`amixer`，而设备上 amixer 访问声卡控件会瞬时挂死
    // （实测 >200s 不返回）；以前在 JS 线程里同步跑，一堵就是整个 App 冻死。
    void getSystemVolume(JQUTIL_NS::JQFunctionInfo& info);
    // 写：百分比（0~100）→ 按 HAL 的曲线写 mixer + 落盘 sysconfig
    void setSystemVolume(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // ── 进程句柄 ────────────────────────────────────────────
    pid_t   ffmpeg_pid_  = -1;
    pid_t   sink_pid_   = -1;

    // 音频管道：ffmpeg stdout → aplay stdin
    int     pipe_read_  = -1;   // aplay 读端
    int     pipe_write_ = -1;   // ffmpeg 写端（父进程不持有，仅用于生命周期管理）

    // ── 进度管道 ────────────────────────────────────────────
    // ffmpeg -progress /tmp/loli_audio_prog.fifo → progress_reader 线程
    static constexpr const char* PROGRESS_FIFO = "/tmp/loli_audio_prog.fifo";

    // ── 状态 ────────────────────────────────────────────────
    std::atomic<bool>    is_playing_{false};
    std::atomic<bool>    is_paused_{false};
    std::atomic<int64_t> pos_ms_{0};
    std::atomic<int64_t> duration_ms_{0};

    // 上一次停止是否为自然播完（progress=end / ffmpeg 正常退出）。startProcesses 与
    // stopInternal 会清零，只有真正播到结尾才置真。
    std::atomic<bool>    natural_end_{false};

    // 当前播放的文件路径（seek/restart 时用）
    std::string current_path_;
    int64_t     current_start_ms_ = 0;   // 最近一次 play/seek 的起点

    // 暂停时间戳（用于 pos 修正）
    int64_t pause_at_ms_ = 0;
    int64_t paused_acc_ms_ = 0;

    // ── 音频设备 ────────────────────────────────────────────
    std::string audio_device_;  // 空=自动探测
    std::string getAlsaDevice();

    // ── 线程 ────────────────────────────────────────────────
    std::thread progress_reader_thread_;
    std::thread monitor_thread_;
    std::atomic<bool> threads_running_{false};

    void progressReaderFn();
    void monitorFn();

    // ── 事件队列（线程安全） ─────────────────────────────────
    std::mutex              event_mutex_;
    std::queue<AudioEvent>  event_queue_;
    void pushEvent(AudioEvent evt);

    // ── 后台音量监视 ────────────────────────────────────────
    // 所有取音量的命令（tinymix / sys_config / hal-audio-state / bluealsa-aplay）
    // 都只在这个线程里跑，JS 线程的 getSystemVolume() 只读下面的缓存。
    std::thread          vol_thread_;
    std::atomic<bool>    vol_thread_run_{false};
    std::atomic<int64_t> vol_last_query_ms_{0};   // 最近一次被 JS 查询的时间
    std::atomic<int64_t> vol_updated_ms_{0};      // 缓存刷新时间
    std::atomic<bool>    vol_ok_{false};
    std::atomic<int>     vol_percent_{-1};
    std::atomic<int>     vol_raw_{-1};
    std::mutex           vol_mutex_;
    std::string          vol_device_, vol_key_, vol_source_, vol_reason_;

    void ensureVolumeMonitor();
    void volumeMonitorFn();
    void refreshVolumeCache();
    void storeVolumeCache(int percent, int raw, bool ok,
                          const std::string& device, const std::string& key,
                          const std::string& source, const std::string& reason);

    // ── 内部操作 ────────────────────────────────────────────
    void stopInternal();    // kill 两个进程 + join 线程 + 重置状态
    bool startProcesses(const std::string& path, int64_t startMs);
    void startThreads();

    // 从 ffprobe 异步获取时长
    void probeDurationAsync(const std::string& path);

    static int64_t nowMs();
};
