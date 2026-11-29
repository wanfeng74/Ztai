#include "jqutil_v2/jqutil.h"
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>
#include <JQuickContext.h>
#include <mutex>
#include <unordered_set>

// 引入各模块头文件
#include "Shell/Shell.h"
#include "Video/Video.h"
#include "Files/Files.h"
#include "Fetch/Fetch.hpp"
#include "Spell/Spell.h"
#include "Datas/Datas.h"
#include "Chaty/Chaty.h"
// 独立音频引擎（ffmpeg 解码 → PCM 管道 → ffmpeg -f alsa 输出，RKA 无 aplay/amixer）
#include "Audio/Audio.hpp"

static std::vector<std::string> exportList = {
    "Shell",
    "Video",
    "Files",
    "Fetch",
    "Spell",
    "Dbase",
    "Chaty",
    "Audio"
};

namespace {

std::mutex g_bridgeLifecycleMutex;
std::unordered_set<std::string> g_bridgeTrackedAppIds;
bool g_bridgeLifecycleRegistered = false;

void cleanupBridgeResources() {
    ShellBridge::ForceReleaseAll();
    VideoBridge::ForceReleaseAll();
    FetchAsyncManager::ReleaseAll();
    ChatyBridge::ForceReleaseAll();
}

void onBridgeLifecycle(JQuick::LifecycleState state, const std::string& appid) {
    if (state != JQuick::LC_STATE_DESTROYED) return;
    bool tracked = false;
    {
        std::lock_guard<std::mutex> lock(g_bridgeLifecycleMutex);
        auto it = g_bridgeTrackedAppIds.find(appid);
        if (it != g_bridgeTrackedAppIds.end()) {
            g_bridgeTrackedAppIds.erase(it);
            tracked = true;
        }
    }
    if (tracked) cleanupBridgeResources();
}

void ensureBridgeLifecycle(JSContext* ctx) {
    const std::string appid = JQuick::getAppid(ctx);
    std::lock_guard<std::mutex> lock(g_bridgeLifecycleMutex);
    if (!g_bridgeLifecycleRegistered) {
        JQuick::registerAppLifecycle(&onBridgeLifecycle);
        g_bridgeLifecycleRegistered = true;
    }
    if (!appid.empty()) g_bridgeTrackedAppIds.insert(appid);
}

}

static int module_init(JSContext *ctx, JSModuleDef *m) {
    ensureBridgeLifecycle(ctx);
    // 日志系统：所有模块运行时错误写入 /userdata/applog/loli_s6_dev.txt
    loli_log_init();
    LOG_E("[bridge] module_init 开始，RKA 版本");

    auto env = JQUTIL_NS::JQModuleEnv::CreateModule(ctx, m, "bridge");

    env->setModuleExport("Shell", ShellBridge::CreateClass(env.get()));
    LOG_D("[bridge] Shell 模块注册完成");
    env->setModuleExport("Video", VideoBridge::CreateClass(env.get()));
    LOG_E("[bridge] Video 模块注册完成");
    env->setModuleExport("Files", FilesBridge::CreateClass(env.get()));
    LOG_D("[bridge] Files 模块注册完成");
    env->setModuleExport("Fetch", FetchBridge::CreateClass(env.get()));
    LOG_D("[bridge] Fetch 模块注册完成");
    env->setModuleExport("Spell", SpellBridge::CreateClass(env.get()));
    LOG_D("[bridge] Spell 模块注册完成");
    env->setModuleExport("Dbase", DatasBridge::CreateClass(env.get()));
    LOG_D("[bridge] Dbase 模块注册完成");
    env->setModuleExport("Chaty", ChatyBridge::CreateClass(env.get()));
    LOG_D("[bridge] Chaty 模块注册完成");
    // 独立音频引擎：Audio.play/pause/resume/seek/stop/getState/poll/setVolume/...
    env->setModuleExport("Audio", AudioBridge::CreateClass(env.get()));
    LOG_E("[bridge] Audio 模块注册完成");

    env->setModuleExportDone(JS_UNDEFINED, exportList);
    return 0;
}

DEF_MODULE_LOAD_FUNC_EXPORT(bridge, module_init, exportList);

extern "C" JQUICK_EXPORT void custom_init_jsapis() {
    LOG_E("[bridge] custom_init_jsapis 注册 bridge 模块加载器");
    registerCModuleLoader("bridge", &bridge_module_load);
}
