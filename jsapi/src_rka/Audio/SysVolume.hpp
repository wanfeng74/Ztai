#pragma once

/**
 * SysVolume.hpp — rka (Rockchip RV1106 / 有道 Y09) 系统音量
 *
 * 依据 `work/rka-822/AUDIO_REVERSE_Y09_RV1106.md` 的逆向结论（本文件只做代码化）：
 *
 *   设备：Rockchip RV1106 片内 acodec，全机只有一张声卡 card0(=rv1106acodec)，
 *         /dev/snd 只有 controlC0 + pcmC0D0p + pcmC0D0c；内核未开 SND_PROC_FS
 *         （/proc/asound 不存在）。
 *   ⇒ 没有 aplay、没有 amixer、没有 /etc/asound.conf 里那些 card1/2/7 与
 *     "Master Playback Volume" —— 之前照抄 cvi 的那套（amixer -c1/-c3/-c4）在本机全是死路。
 *
 *   播放侧唯一的音量控件：`DAC LINEOUT Volume`，量程 0..30
 *         dB = -39.0 + 1.5*v ；v=0 → -39dB 且 TLV mute；v=26 → 0dB；v=30 → +6dB
 *   HAL 的换算（libydhal_audio.so 反汇编）：hw = (int)(vol * (max-min)/100)，只上钳到 max
 *         ⇒ hw = (int)(spk_volume * 30 / 100)
 *   持久化：/data/cfg/sys_config.conf 的 spk_volume（type0=扬声器）/ ahs_volume（type2,3）
 *           / dhs_volume / bt_volume，读写走 /usr/bin/sys_config。
 *
 *   两个坑：
 *     1. `hal-audio-volume` 的 `-g` 实测返回 is_okay=0 / ret=34(ERANGE)，不能当真相源；
 *        正确选项是 `-D/-g/-s`（`volum`/`volume` 都是非法选项）。本文件一律不依赖它。
 *     2. `spk_volume=0` 是地雷：任何一次按公式的 volume_set 都会写成 hw=0 = 硬静音。
 *        因此读的时候如果 sysconfig 说 0 而硬件控件 >0，以硬件为准（说明那份 sysconfig
 *        根本没被推下去），不要把 UI 显示成 0。
 *
 *   写：优先 `tinymix -D 0 set "DAC LINEOUT Volume"`（真实生效），再 `sys_config spk_volume`
 *       落盘保持与系统 UI 同源。耳机/蓝牙两路在本机**没有**可用的 mixer 通路
 *       （type1 要 card1，本机没有；A2DP 走 bluealsa D-Bus，尚未打通），
 *       所以那两路只做 sysconfig 持久化，并在 reason 里说明。
 */

#include "loli_log.h"
#include "../Video/AudioOutputManager.h"   // BluetoothAvailable()

#include <atomic>
#include <cerrno>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <mutex>
#include <string>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>

namespace loli_rka_sysvol {

const char* const kDacLineoutCtl = "DAC LINEOUT Volume";
const int         kDacLineoutMax = 30;
const char* const kSysConfigBin  = "/usr/bin/sys_config";
const char* const kSysConfigFile = "/data/cfg/sys_config.conf";
const char* const kTinymixBin    = "/usr/bin/tinymix";
const char* const kHalStateBin   = "/usr/bin/hal-audio-state";

std::string TrimStr(const std::string& s) {
    size_t b = s.find_first_not_of(" \t\r\n");
    if (b == std::string::npos) return "";
    size_t e = s.find_last_not_of(" \t\r\n");
    return s.substr(b, e - b + 1);
}

int64_t monoMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

bool FileExists(const char* path) {
    struct stat st;
    return stat(path, &st) == 0;
}

std::string BinPath(const char* abs, const char* name) {
    return FileExists(abs) ? std::string(abs) : std::string(name);
}

// 带超时的命令执行（同 x7 的做法：miniapp 框架把 SIGCHLD 设成 SIG_IGN，
// 且设备上 open 声卡控件偶发挂死，必须 fork/exec + poll 超时后 SIGKILL）。
std::string RunCmdCapture(const std::string& cmd, int timeoutMs = 500) {
    std::string out;
    int fds[2];
    if (pipe(fds) != 0) return out;

    pid_t pid = fork();
    if (pid < 0) { close(fds[0]); close(fds[1]); return out; }
    if (pid == 0) {
        close(fds[0]);
        dup2(fds[1], STDOUT_FILENO);
        close(fds[1]);
        int devnull = open("/dev/null", O_WRONLY);
        if (devnull >= 0) { dup2(devnull, STDERR_FILENO); close(devnull); }
        execl("/bin/sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        _exit(127);
    }

    close(fds[1]);
    fcntl(fds[0], F_SETFL, O_NONBLOCK);
    const int64_t deadline = monoMs() + (timeoutMs > 0 ? timeoutMs : 500);
    bool timedOut = false;
    char buf[512];
    for (;;) {
        int64_t remain = deadline - monoMs();
        if (remain <= 0) { timedOut = true; break; }
        struct pollfd pfd;
        pfd.fd = fds[0];
        pfd.events = POLLIN;
        pfd.revents = 0;
        int slice = (int)(remain > 50 ? 50 : remain);
        int pr = poll(&pfd, 1, slice);
        if (pr > 0) {
            if (pfd.revents & (POLLIN | POLLHUP | POLLERR)) {
                ssize_t n = read(fds[0], buf, sizeof(buf));
                if (n > 0) out.append(buf, (size_t)n);
                else if (n == 0) break;
                else if (errno != EAGAIN && errno != EINTR) break;
            }
        } else if (pr < 0 && errno != EINTR) {
            break;
        }
    }
    close(fds[0]);
    if (timedOut) {
        kill(pid, SIGKILL);
        LOG_W("[Audio] 命令超时 %dms 已杀掉: %s", timeoutMs, cmd.c_str());
    }
    return out;
}

int RunCmdSilent(const std::string& cmd) {
    int rc = system(cmd.c_str());
    if (rc == -1 || !WIFEXITED(rc)) return -1;
    return WEXITSTATUS(rc);
}

// ============================================================
//  路由（hal-audio-state 是唯一真相源）
// ============================================================

struct RouteInfo {
    bool ok = false;
    bool speaker = false;
    bool digital = false;        // Type-C 数字耳机
    bool typeCAnalog = false;    // Type-C 模拟耳机
    bool analog35 = false;       // 3.5mm
    bool bluetooth = false;
    std::string a2dpAddr;
};

// hal-audio-state 输出形如 "is_speaker_on: true"
RouteInfo ReadRoute() {
    RouteInfo r;
    if (!FileExists(kHalStateBin)) return r;
    const std::string out = RunCmdCapture(std::string(kHalStateBin) + " 2>/dev/null", 800);
    if (out.empty()) return r;

    size_t pos = 0;
    while (pos < out.size()) {
        size_t eol = out.find('\n', pos);
        const std::string line = out.substr(pos, eol == std::string::npos ? std::string::npos : eol - pos);
        pos = (eol == std::string::npos) ? out.size() : eol + 1;

        const size_t colon = line.find(':');
        if (colon == std::string::npos) continue;
        const std::string key = TrimStr(line.substr(0, colon));
        const std::string val = TrimStr(line.substr(colon + 1));
        const bool on = (val == "true" || val == "1" || val == "yes");

        if (key == "is_speaker_on")        r.speaker = on;
        else if (key == "is_digital_on")   r.digital = on;
        else if (key == "is_type_c_analog_on") r.typeCAnalog = on;
        else if (key == "is_3_5_mm_analog_on") r.analog35 = on;
        else if (key == "is_bluetooth_on") r.bluetooth = on;
        else if (key == "a2dp_dev_addr")   r.a2dpAddr = val;
        r.ok = true;
    }
    return r;
}

// ============================================================
//  硬件控件（tinymix，本机没有 amixer）
// ============================================================

// 读 DAC LINEOUT Volume 原始值（0..30）；失败 -1。
// tinymix get 输出形如 "26 (range 0->30)" 或 "value 26"。
int ReadDacLineoutRaw() {
    if (!FileExists(kTinymixBin)) return -1;
    const std::string out = RunCmdCapture(
        std::string(kTinymixBin) + " -D 0 get \"" + kDacLineoutCtl + "\" 2>/dev/null", 600);
    if (out.empty()) return -1;

    for (size_t i = 0; i < out.size(); ++i) {
        if (out[i] < '0' || out[i] > '9') continue;
        const int v = atoi(out.c_str() + i);
        if (v >= 0 && v <= 1000) return v;
    }
    return -1;
}

bool WriteDacLineoutRaw(int raw) {
    if (!FileExists(kTinymixBin)) return false;
    if (raw < 0) raw = 0;
    if (raw > kDacLineoutMax) raw = kDacLineoutMax;
    RunCmdSilent(std::string(kTinymixBin) + " -D 0 set \"" + kDacLineoutCtl + "\" " +
                 std::to_string(raw) + " >/dev/null 2>&1");
    for (int i = 0; i < 3; ++i) {
        if (ReadDacLineoutRaw() == raw) return true;
        usleep(20000);
    }
    return false;
}

// ============================================================
//  sys_config 持久化
// ============================================================

int ReadSysConfigPercent(const std::string& key) {
    if (key.empty()) return -1;
    const std::string out = TrimStr(RunCmdCapture(
        BinPath(kSysConfigBin, "sys_config") + " " + key + " 2>/dev/null", 500));
    if (!out.empty()) {
        bool numeric = true;
        for (size_t i = 0; i < out.size(); ++i) {
            if (out[i] < '0' || out[i] > '9') { numeric = false; break; }
        }
        if (numeric) return atoi(out.c_str());
    }

    FILE* f = fopen(kSysConfigFile, "r");
    if (f) {
        char line[256];
        while (fgets(line, sizeof(line), f)) {
            std::string s(line);
            const size_t eq = s.find('=');
            if (eq == std::string::npos) continue;
            if (TrimStr(s.substr(0, eq)) != key) continue;
            fclose(f);
            return atoi(TrimStr(s.substr(eq + 1)).c_str());
        }
        fclose(f);
    }
    return -1;
}

void WriteSysConfigPercent(const std::string& key, int percent) {
    if (key.empty()) return;
    RunCmdSilent(BinPath(kSysConfigBin, "sys_config") + " " + key + " " +
                 std::to_string(percent) + " >/dev/null 2>&1");
}

// ============================================================
//  目标解析
// ============================================================

struct SysVolTarget {
    bool        ok = false;
    std::string device;          // speaker / analog_hs / digital_hs / bt
    std::string key;             // sys_config 键
    bool        hwControllable = false;   // 是否能落到真实 mixer（本机只有扬声器能）
    std::string reason;
};

SysVolTarget ResolveSysVolTargetUncached() {
    SysVolTarget t;
    const RouteInfo r = ReadRoute();

    const bool bt = r.bluetooth && AudioOutputManager::BluetoothAvailable();

    if (bt) {
        t.device = "bt";
        t.key = "bt_volume";
        t.hwControllable = false;
        t.reason = "A2DP 走 bluealsa D-Bus，尚未打通；仅持久化 sysconfig";
        t.ok = true;
        return t;
    }
    if (r.digital) {
        t.device = "digital_hs";
        t.key = "dhs_volume";
        t.hwControllable = false;
        t.reason = "本机无 card1，数字耳机无可用 mixer 控件；仅持久化 sysconfig";
        t.ok = true;
        return t;
    }
    if (r.typeCAnalog || r.analog35) {
        t.device = "analog_hs";
        t.key = "ahs_volume";
        t.hwControllable = false;
        t.reason = "type2/3 的控件映射未逆出；仅持久化 sysconfig";
        t.ok = true;
        return t;
    }

    // 默认/扬声器：唯一有真实硬件控件的一路
    t.device = "speaker";
    t.key = "spk_volume";
    t.hwControllable = true;
    t.ok = true;
    return t;
}

SysVolTarget ResolveSysVolTarget() {
    static std::mutex   mtx;
    static SysVolTarget cached;
    static int64_t      cachedAtMs = 0;
    std::lock_guard<std::mutex> lk(mtx);
    const int64_t now = monoMs();
    if (cachedAtMs != 0 && now - cachedAtMs < 5000) return cached;
    cachedAtMs = now;
    cached = ResolveSysVolTargetUncached();
    return cached;
}

int PercentToRaw(int percent) {
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;
    // HAL 公式：hw = (int)(vol * 30 / 100)。0 是 TLV mute，1..3 也会被截成 0，
    // 所以非零音量下限钳到 1；只有显式 0 才允许写 0（= 用户要静音）。
    if (percent == 0) return 0;
    int hw = (int)(percent * kDacLineoutMax / 100);
    if (hw < 1) hw = 1;
    if (hw > kDacLineoutMax) hw = kDacLineoutMax;
    return hw;
}

int RawToPercent(int raw) {
    if (raw < 0) return -1;
    if (raw > kDacLineoutMax) raw = kDacLineoutMax;
    return (int)(raw * 100 / kDacLineoutMax);
}

// 读当前音量：能控硬件的（扬声器）以 mixer 为准，其余只读 sysconfig。
// spk_volume=0 但硬件 >0 时以硬件为准（说明那份 sysconfig 没被推下去，别把 UI 显示成 0）。
int ReadCurrentPercent(const SysVolTarget& t, int* rawOut, std::string* sourceOut) {
    int percent = -1;
    int raw = -1;
    std::string source = "none";

    if (t.ok) {
        if (t.hwControllable) {
            raw = ReadDacLineoutRaw();
            if (raw >= 0) {
                percent = RawToPercent(raw);
                if (percent >= 0) source = "mixer";
            }
        }
        const int sysconf = ReadSysConfigPercent(t.key);
        if (percent < 0) {
            percent = sysconf;
            if (percent >= 0) source = "sysconf";
        } else if (sysconf >= 0) {
            const int diff = sysconf > percent ? sysconf - percent : percent - sysconf;
            // 只在「不一致的组合」真正变化时记一行。
            // 后台线程每 3s 读一次，而本机 spk_volume 出厂恒为 0、硬件恒为 26，
            // 无条件打日志会变成每 3s 一条的日志风暴（/ 分区还是 100% 满），必须去重。
            static int lastMixer = -2, lastSysconf = -2;
            static std::string lastKey;
            if (diff > 1 && (percent != lastMixer || sysconf != lastSysconf || t.key != lastKey)) {
                lastMixer = percent;
                lastSysconf = sysconf;
                lastKey = t.key;
                LOG_W("[Audio] 音量不一致: mixer=%d%% sysconf(%s)=%d%% → 以 mixer 为准",
                      percent, t.key.c_str(), sysconf);
            }
        }
    }

    if (rawOut) *rawOut = raw;
    if (sourceOut) *sourceOut = source;
    return percent;
}

// 写音量：可硬件控的写 tinymix（真生效）+ sysconfig 落盘；其余只落盘。
bool SetSystemVolumePercent(int percent, SysVolTarget* used) {
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;

    SysVolTarget t = ResolveSysVolTarget();
    if (used) *used = t;

    int  raw = -1;
    bool applied = false;
    if (t.hwControllable) {
        raw = PercentToRaw(percent);
        applied = WriteDacLineoutRaw(raw);
        if (!applied) {
            LOG_W("[Audio] tinymix 写入未回读成功: %s = %d", kDacLineoutCtl, raw);
        }
    }

    WriteSysConfigPercent(t.key, percent);
    bool persisted = false;
    for (int i = 0; i < 3 && !persisted; ++i) {
        if (i) usleep(20000);
        persisted = (ReadSysConfigPercent(t.key) == percent);
    }

    LOG_I("[Audio] 系统音量 setSystemVolume: device=%s key=%s %d%% -> raw=%d applied=%d persisted=%d%s%s",
          t.device.c_str(), t.key.c_str(), percent, raw, (int)applied, (int)persisted,
          t.reason.empty() ? "" : " reason=", t.reason.c_str());
    return applied || persisted;
}

}  // namespace loli_rka_sysvol
