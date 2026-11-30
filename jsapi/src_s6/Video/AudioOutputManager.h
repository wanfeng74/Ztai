/**
 * AudioOutputManager.h — 从 musicd 移植的声卡检测方案
 *
 * 支持 4 种输出设备：
 *   1. Type-C Digital 耳机 (/sys/class/sound/card4)
 *   2. Type-C Analog 耳机 (gpio-463 电平)
 *   3. Bluetooth A2DP (bluealsa-aplay -L)
 *   4. 内置扬声器 (始终可用)
 *
 * 提供硬件变化指纹，主循环可定期扫描检测插拔/蓝牙连接变化。
 */
#ifndef LOLIAPP_AUDIO_OUTPUT_MANAGER_H
#define LOLIAPP_AUDIO_OUTPUT_MANAGER_H

#include <string>
#include <vector>

enum class AudioOutputType {
    kNone     = 0,
    kAlsa     = 1,
    kBluetooth= 2,
};

struct AudioOutput {
    AudioOutputType type = AudioOutputType::kNone;
    std::string name;     // ALSA 设备名（aplay -D 参数）
    std::string label;    // 前端显示用
};

struct AudioOutputSnapshot {
    std::vector<AudioOutput> outputs;
    AudioOutput preferred;       // 默认输出（内置扬声器）
    std::string signature;       // 硬件变化指纹
};

class AudioOutputManager {
public:
    AudioOutputSnapshot Scan() const;

private:
    static std::string RunCommand(const std::string& command);
    static std::string Trim(const std::string& input);
    static std::string BuildSignature(
        const std::vector<AudioOutput>& outputs,
        const std::string& hardware_state_fingerprint);
    static std::string DetectHardwareStateFingerprint();
    static std::vector<AudioOutput> DetectBluetoothOutputs();
    static std::vector<AudioOutput> DetectAlsaOutputs();
};

#endif // LOLIAPP_AUDIO_OUTPUT_MANAGER_H
