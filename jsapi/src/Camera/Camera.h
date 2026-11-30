#ifndef CAMERA_H
#define CAMERA_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <mutex>
#include <atomic>
#include <thread>
#include <sys/types.h>
#include <sys/wait.h>

// ============================================================
// Camera 原生模块：把相机页的 gst-launch / v4l2-ctl / ffmpeg 进程生命周期
// 从 JS 页面上收到 native 层统一管控（v2.0.35 之前相机在 camera.vue 里用
// Shell.exec 拉后台进程 + JS 心跳看门狗，JS 上下文被销毁/页面异常路径下
// 进程与 pid 双丢，残留 gst-launch 越开越多=「一开摄像头就炸」）。
//
// 设计：
//   · 每个 JS 桥实例（页面）独占 preview / record / capture 三类任务各一
//   · 子进程 fork 后即 PR_SET_PDEATHSIG=SIGKILL：宿主进程死亡内核直接收尸，
//     不依赖任何 JS 层心跳/看门狗（与 Video 音频播放同款手法）
//   · 每子进程一条 detached 收割线程：waitpid 兜底防僵尸
//   · 录像停止按 INT（3s 宽限保 avimux 头）→ TERM（3s）→ KILL 三级
//   · 预览/录像管线路径白名单化（/userdata、/userdisk、/tmp），设备节点
//     只允许 /dev/video 前缀，参数逐字段强校验，杜绝 shell 注入面
//   · bridge.cpp 生命周期回调（应用销毁）→ ForceReleaseAll 全收
//
// JS 接口（桥对象 cam = $falcon.jsapi.Camera 或 bridge.Camera）：
//   cam.openPreview({device, rotation, rect:{x,y,w,h}, width, height}) → bool
//   cam.closePreview() → bool
//   cam.startRecord({device, file, width, height, fps}) → bool
//   cam.stopRecord() → {ok, path}
//   cam.capture({device, file, width, height, rotation}) → bool（同步阻塞，~秒级）
//   cam.setCrop({device}) → bool（v4l2 16:9 居中裁剪，打开前调用）
//   cam.getState() → {previewing, recording, capturing, recordPath, recordElapsedMs}
//   cam.releaseAll() → bool（页面退出收尾：瞬时返回，后台线程停全部子进程 +
//                        死透后踢活扫词守护；v2.0.45 前同步三级停会卡 UI 3 秒）
// ============================================================

class CameraBridge : public JQUTIL_NS::JQBaseObject {
public:
    CameraBridge();
    virtual ~CameraBridge();

    void openPreview(JQUTIL_NS::JQFunctionInfo& info);
    void closePreview(JQUTIL_NS::JQFunctionInfo& info);
    void startRecord(JQUTIL_NS::JQFunctionInfo& info);
    void stopRecord(JQUTIL_NS::JQFunctionInfo& info);
    void capture(JQUTIL_NS::JQFunctionInfo& info);
    void setCrop(JQUTIL_NS::JQFunctionInfo& info);
    void getState(JQUTIL_NS::JQFunctionInfo& info);
    void releaseAll(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();

private:
    struct ProcGuard {
        pid_t pid = -1;
        std::string tag;        // 诊断标签（preview/record/capture）
        std::string path;       // 录像/拍照输出路径（stopRecord 回给 JS）
        long long startedMs = 0;
    };

    mutable std::mutex mutex_;
    ProcGuard preview_;
    ProcGuard record_;
    ProcGuard capture_;
    std::atomic<bool> destroying_{false};

    // 校验与构造（全部不持锁内部调用，锁在入口方法）
    static bool isValidVideoDevice(const std::string& s);   // /dev/video\d+，数字 < 64
    static bool isValidMediaPath(const std::string& s);     // 前缀白名单 + 无 shell 元字符
    static std::string shellQuote(const std::string& s);    // 单引号包裹（仅白名单通过后双保险）
    static std::string previewFlipFilter(int rotation);     // 0/1/2/3 → videoflip 参数
    static std::string captureVfFilter(int rotation);       // 0/1/2/3 → ffmpeg -vf 参数

    // 进程生命周期
    pid_t spawnDetached(const std::string& cmdline);        // fork+setsid+pdeathsig+重定向
    static void detachReaper(pid_t pid, std::string tag);   // detached 线程 waitpid 收尸
    bool stopGuarded(ProcGuard& g, bool graceful);          // 三级停止；graceful=先 INT
    void sweepByDeviceLocked(const std::string& device);    // /proc/*/cmdline 扫残留
    static bool cmdlineOf(pid_t pid, std::string& out);
    static void kickCaptureFrame();                         // 踢活官方扫词守护（v2.0.44）
    void cleanupAll();                                      // 析构/ForceRelease 共用

    // 具体命令组装
    std::string buildPreviewCmd(const std::string& device, int rotation,
                                int x, int y, int w, int h, int srcW, int srcH);
    std::string buildRecordCmd(const std::string& device, const std::string& file,
                               int w, int h, int fps);
    std::string buildCaptureCmd(const std::string& device, const std::string& file,
                                int w, int h, int rotation);
};

#endif // CAMERA_H
