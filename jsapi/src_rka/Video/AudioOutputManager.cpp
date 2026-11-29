/**
 * AudioOutputManager.cpp — 从 musicd 移植的声卡检测方案
 *
 * 检测顺序：
 *   1. Type-C Digital (/sys/class/sound/card4) → hw:4,0
 *   2. Type-C Analog  (gpio-463 电平)          → hw:3,0
 *   3. Bluetooth A2DP (bluealsa-aplay -L)      → bluealsa:DEV=XX,PROFILE=a2dp
 *   4. 内置扬声器 (speaker)                       → hw:1,0
 *
 * 硬件变化指纹包含 gpio-463 / card4 / h2w 状态，主循环可定期对比。
 */

#include "AudioOutputManager.h"
#include "Log/Log.h"

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <mutex>
#include <sstream>
#include <sys/stat.h>

// ============================================================
//  工具函数
// ============================================================

bool AudioOutputManager::BluetoothAvailable() {
    // 缓存 60s：适配器可能是 USB 后插的，不做永久缓存；但也不能每次探测都 stat 一遍
    static std::mutex mtx;
    static bool cached = false;
    static int64_t cachedAtMs = 0;

    std::lock_guard<std::mutex> lk(mtx);
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    const int64_t now = (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
    if (cachedAtMs != 0 && now - cachedAtMs < 60000) return cached;
    cachedAtMs = now;

    struct stat st;
    const bool hasAdapter = (stat("/sys/class/bluetooth/hci0", &st) == 0);
    const bool hasTool    = (stat("/usr/bin/bluealsa-aplay", &st) == 0) ||
                            (stat("/usr/bin/bluealsa", &st) == 0);
    cached = hasAdapter && hasTool;

    static bool logged = false;
    if (!logged) {
        logged = true;
        LOG_I("[AudioOutputManager] 蓝牙能力: adapter=%d tool=%d → %s",
              (int)hasAdapter, (int)hasTool, cached ? "可用" : "不可用（跳过所有 bluealsa 探测）");
    }
    return cached;
}

std::string AudioOutputManager::RunCommand(const std::string& command) {
    std::string result;
    // 探测命令本身不记 INFO：Scan() 每 5s 一轮，日志会被刷屏。需要时开 DEBUG 级。
    LOG_D("[AudioOutputManager] RunCommand begin: %s", command.c_str());
    FILE* fp = popen(command.c_str(), "r");
    if (!fp) return result;

    char buf[256];
    while (fgets(buf, sizeof(buf), fp) != nullptr) {
        result += buf;
    }
    int rc = pclose(fp);
    LOG_D("[AudioOutputManager] RunCommand end: rc=%d bytes=%zu", rc, result.size());
    return result;
}

std::string AudioOutputManager::Trim(const std::string& input) {
    const std::string whitespace = " \t\r\n";
    const auto begin = input.find_first_not_of(whitespace);
    if (begin == std::string::npos) return "";
    const auto end = input.find_last_not_of(whitespace);
    return input.substr(begin, end - begin + 1);
}

// ============================================================
//  Type-C 耳机检测
// ============================================================

static bool FileExists(const char* path) {
    struct stat st;
    return stat(path, &st) == 0;
}

static std::string ReadFileTrimmed(const char* path) {
    FILE* f = fopen(path, "r");
    if (!f) return "";
    char buf[64] = {0};
    fgets(buf, sizeof(buf), f);
    fclose(f);
    std::string s(buf);
    // trim whitespace
    auto pos = s.find_last_not_of(" \t\r\n");
    if (pos != std::string::npos) s.erase(pos + 1);
    return s;
}

std::vector<AudioOutput> AudioOutputManager::DetectAlsaOutputs() {
    std::vector<AudioOutput> results;

    // ── Type-C Digital 耳机 (/sys/class/sound/card4) ──
    if (FileExists("/sys/class/sound/card4")) {
        AudioOutput out;
        out.type = AudioOutputType::kAlsa;
        out.name = "tc_digital";
        out.label = "USB Digital Headset";
        results.push_back(out);
    }

    // ── Type-C Analog 耳机 (gpio-463) ──
    // lo = 插入, hi = 未插入
    if (FileExists("/sys/class/gpio/gpio463/value")) {
        const std::string value = ReadFileTrimmed("/sys/class/gpio/gpio463/value");
        if (value == "lo") {
            AudioOutput out;
            out.type = AudioOutputType::kAlsa;
            out.name = "tc_analog";
            out.label = "USB Analog Headset";
            results.push_back(out);
        }
    }

    // ── 内置扬声器 (speaker) ──
    // 始终作为兜底输出，尝试 hw:1,0，不存在则用 default
    {
        AudioOutput out;
        out.type = AudioOutputType::kAlsa;
        if (FileExists("/sys/class/sound/card1")) {
            out.name = "speaker";
            out.label = "Internal Speaker";
        } else {
            out.name = "default";
            out.label = "Default ALSA Output";
        }
        results.push_back(out);
    }

    return results;
}

// ============================================================
//  Bluetooth A2DP 检测
// ============================================================

std::vector<AudioOutput> AudioOutputManager::DetectBluetoothOutputs() {
    std::vector<AudioOutput> results;
    // 无蓝牙机型直接返回，连 bluealsa-aplay 都不执行（避免找不到命令/守护进程时刷日志）
    if (!BluetoothAvailable()) return results;

    const std::string output = RunCommand("bluealsa-aplay -L 2>/dev/null");
    if (output.empty()) return results;

    std::istringstream stream(output);
    std::string line;
    while (std::getline(stream, line)) {
        std::string dev = Trim(line);
        if (dev.find("bluealsa:") != 0) continue;

        // 从设备字符串里提取 MAC
        const auto devPos = dev.find("DEV=");
        if (devPos == std::string::npos) continue;
        const auto macBegin = devPos + 4;
        const auto macEnd = dev.find(',', macBegin);
        std::string mac = (macEnd == std::string::npos)
            ? dev.substr(macBegin)
            : dev.substr(macBegin, macEnd - macBegin);
        if (mac.size() != 17) continue;

        AudioOutput out;
        out.type = AudioOutputType::kBluetooth;
        out.name = dev;
        out.label = "BT: " + mac;
        results.push_back(out);
    }
    return results;
}

// ============================================================
//  硬件变化指纹
// ============================================================

std::string AudioOutputManager::DetectHardwareStateFingerprint() {
    std::string f;

    // gpio-463 (Type-C 模拟耳机检测)
    const std::string gpio463 = ReadFileTrimmed("/sys/class/gpio/gpio463/value");
    f += "gpio463=" + (gpio463.empty() ? "na" : gpio463) + ";";

    // card4 (Type-C 数字耳机检测)
    f += "card4=" + std::string(FileExists("/sys/class/sound/card4") ? "1" : "0") + ";";

    // h2w 状态 (有道词典笔 legacy headset 状态)
    const std::string h2w = ReadFileTrimmed("/sys/class/gpio/h2w/value");
    f += "h2w=" + (h2w.empty() ? "na" : h2w) + ";";

    return f;
}

std::string AudioOutputManager::BuildSignature(
    const std::vector<AudioOutput>& outputs,
    const std::string& hardware_state_fingerprint) {
    std::string sig = hardware_state_fingerprint;
    for (const auto& out : outputs) {
        sig += out.name + "|";
    }
    return sig;
}

// ============================================================
//  主扫描接口
// ============================================================

AudioOutputSnapshot AudioOutputManager::Scan() const {
    AudioOutputSnapshot snapshot;
    LOG_D("[AudioOutputManager] Scan begin");

    snapshot.outputs = DetectAlsaOutputs();
    const auto btOutputs = DetectBluetoothOutputs();
    snapshot.outputs.insert(snapshot.outputs.end(), btOutputs.begin(), btOutputs.end());

    const std::string hwFingerprint = DetectHardwareStateFingerprint();
    snapshot.signature = BuildSignature(snapshot.outputs, hwFingerprint);

    // 选择优先级：数字声卡 > 模拟声卡 > 蓝牙 > 外放
    const AudioOutput* best = nullptr;
    int bestPriority = 999;

    for (const auto& out : snapshot.outputs) {
        int priority = 999;
        if (out.name == "tc_digital") {
            priority = 0;
        } else if (out.name == "tc_analog") {
            priority = 1;
        } else if (out.type == AudioOutputType::kBluetooth) {
            priority = 2;
        } else {
            // speaker / default
            priority = 3;
        }
        if (priority < bestPriority) {
            bestPriority = priority;
            best = &out;
        }
    }

    if (best) {
        snapshot.preferred = *best;
    } else if (!snapshot.outputs.empty()) {
        snapshot.preferred = snapshot.outputs.front();
    }

    // 只在输出集合真正变化时打一行，避免每 5s 一轮把日志刷满
    static std::string lastSig;
    if (snapshot.signature != lastSig) {
        lastSig = snapshot.signature;
        LOG_I("[AudioOutputManager] 输出变化: outputs=%zu preferred=%s [%s]",
              snapshot.outputs.size(),
              snapshot.preferred.label.c_str(),
              snapshot.preferred.name.c_str());
    } else {
        LOG_D("[AudioOutputManager] Scan end: outputs=%zu preferred=%s [%s]",
              snapshot.outputs.size(),
              snapshot.preferred.label.c_str(),
              snapshot.preferred.name.c_str());
    }

    return snapshot;
}
