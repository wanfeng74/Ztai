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
#include "HttpServer/HttpServer.h"
#include "Camera/Camera.h"
#include "McFast/McFast.h"

static std::vector<std::string> exportList = {
    "Shell",
    "Video",
    "Files",
    "Fetch",
    "Spell",
    "Dbase",
    "Chaty",
    "HttpServer",
    "Camera",
    "McFast"
};

namespace {

std::mutex g_bridgeLifecycleMutex;
std::unordered_set<std::string> g_bridgeTrackedAppIds;
bool g_bridgeLifecycleRegistered = false;

void cleanupBridgeResources() {
    ShellBridge::ForceReleaseAll();
    VideoBridge::ForceReleaseAll();
    FetchAsyncManager::ReleaseAll();
    SpellBridge::ForceReleaseAll();
    DatasBridge::ForceReleaseAll();
    ChatyBridge::ForceReleaseAll();
    HttpServerBridge::ForceReleaseAll();
    CameraBridge::ForceReleaseAll();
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
    auto env = JQUTIL_NS::JQModuleEnv::CreateModule(ctx, m, "bridge");
    
    env->setModuleExport("Shell", ShellBridge::CreateClass(env.get()));
    env->setModuleExport("Video", VideoBridge::CreateClass(env.get()));
    env->setModuleExport("Files", FilesBridge::CreateClass(env.get()));
    env->setModuleExport("Fetch", FetchBridge::CreateClass(env.get()));
    env->setModuleExport("Spell", SpellBridge::CreateClass(env.get()));
    env->setModuleExport("Dbase", DatasBridge::CreateClass(env.get()));
    env->setModuleExport("Chaty", ChatyBridge::CreateClass(env.get()));
    env->setModuleExport("HttpServer", HttpServerBridge::CreateClass(env.get()));
    env->setModuleExport("Camera", CameraBridge::CreateClass(env.get()));
    env->setModuleExport("McFast", McFastBridge::CreateClass(env.get()));

    env->setModuleExportDone(JS_UNDEFINED, exportList);
    return 0;
}

DEF_MODULE_LOAD_FUNC_EXPORT(bridge, module_init, exportList);

extern "C" JQUICK_EXPORT void custom_init_jsapis() {
    registerCModuleLoader("bridge", &bridge_module_load); 
}