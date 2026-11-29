/**
 * Video.h — LoliAPP S6 版本
 *
 * 完全移除 GStreamer，所有功能均通过 ffmpeg 子进程实现：
 *  - 视频播放：ffmpeg → rawvideo BGRA → pipe → C++ 旋转 → /dev/fb0 子区域
 *  - 视频音轨：ffmpeg -vn → ALSA (自动探测蓝牙 bluealsa)
 *  - 独立音频 API：ffmpeg 子进程，SIGSTOP/SIGCONT 暂停恢复
 *  - 录音：arecord 子进程
 *  - 网络流媒体：URL 直接传给 ffmpeg，-re 控制帧率
 *
 * 坐标约定：play(path, lx, ly, lw, lh) 均为逻辑横屏坐标系
 *   - 物理屏幕尺寸启动时通过 fbset 读取
 *   - 逻辑横屏尺寸 = 物理高×物理宽（硬件旋转 270° CW）
 *   - 默认播放区域会自动避开右侧控制条和底部进度条
 *
 * 日志：所有运行时错误写入 LOLI_LOG_PATH
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"
#include "AudioOutputManager.h"

#include <string>
#include <vector>
#include <unordered_map>
#include <queue>
#include <thread>
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <cstdint>
#include <cstdio>
#include <cstdarg>
#include <sys/types.h>

// ============================================================
//  默认屏幕参数（fbset 失败时兜底）
// ============================================================
constexpr int VIDEO_DEFAULT_PHYS_W = 260;
constexpr int VIDEO_DEFAULT_PHYS_H = 640;
constexpr int VIDEO_SIDE_PANEL_W = 50;
constexpr int VIDEO_BOTTOM_BAR_H = 0;
constexpr int VIDEO_LEFT_BAR_W = 50;
#define PIXEL_BYTES 4

// ============================================================
//  全局日志
// ============================================================
#include "Log/Log.h"

// ============================================================
//  VideoBridge
// ============================================================
class VideoBridge : public JQUTIL_NS::JQBaseObject {
public:
    struct ProxyTarget {
        std::string url;
        std::vector<std::string> headers;
    };

    struct MediaKeyEvent {
        std::string action;  // "toggle", "next", "prev"
    };

    VideoBridge();
    ~VideoBridge() override;

    // 视频播放接口（ffmpeg→/dev/fb0 子区域）
    void play(JQUTIL_NS::JQFunctionInfo& info);   // (path, lx, ly, lw, lh)
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);   // (position_ms)
    void getInfo(JQUTIL_NS::JQFunctionInfo& info);// → {position, duration}
    void getState(JQUTIL_NS::JQFunctionInfo& info);// → {state, error, message}
    void getFrameCounter(JQUTIL_NS::JQFunctionInfo& info);// → frame counter
    void setRenderBuffer(JQUTIL_NS::JQFunctionInfo& info);// (arrayBuffer) canvas 渲染模式

    // 渲染几何接口（供前端弹幕对齐 / 内嵌播放）
    void setRenderRect(JQUTIL_NS::JQFunctionInfo& info);    // (lx, ly, lw, lh) 动态改渲染区域
    void getRenderGeometry(JQUTIL_NS::JQFunctionInfo& info);// → {valid, revision, nativeEnvelope, ...}
    void setRenderViewport(JQUTIL_NS::JQFunctionInfo& info);// (x,y,w,h) 视口约束

    // 弹幕接口（cvi 无 KMS，返回 unsupported 桩，前端走 dom 后端）
    void configureDanmakuOverlay(JQUTIL_NS::JQFunctionInfo& info);
    void renderDanmakuFrame(JQUTIL_NS::JQFunctionInfo& info);
    void clearDanmakuOverlay(JQUTIL_NS::JQFunctionInfo& info);

    // 录音接口（arecord）
    void startRecord(JQUTIL_NS::JQFunctionInfo& info);
    void stopRecord(JQUTIL_NS::JQFunctionInfo& info);
    void getRecordInfo(JQUTIL_NS::JQFunctionInfo& info);

    // 独立音频播放接口（ffmpeg→ALSA）
    void playAudio(JQUTIL_NS::JQFunctionInfo& info);
    void pauseAudio(JQUTIL_NS::JQFunctionInfo& info);
    void resumeAudio(JQUTIL_NS::JQFunctionInfo& info);
    void stopAudio(JQUTIL_NS::JQFunctionInfo& info);
    void seekAudio(JQUTIL_NS::JQFunctionInfo& info);
    void getAudioInfo(JQUTIL_NS::JQFunctionInfo& info);
    void isAudioPlaying(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioVolume(JQUTIL_NS::JQFunctionInfo& info);
    void setMuted(JQUTIL_NS::JQFunctionInfo& info);  // true=静音,false=出声
    void setRotate(JQUTIL_NS::JQFunctionInfo& info);
    void setScaleMode(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioTrack(JQUTIL_NS::JQFunctionInfo& info);  // 设置独立音轨URL
    void setUseCanvasPlayer(JQUTIL_NS::JQFunctionInfo& info); // true=canvas渲染, false=fb0渲染
    void setCacheBeforePlay(JQUTIL_NS::JQFunctionInfo& info);  // true=先缓冲完整视频再播放
    void setAvSyncDelayMs(JQUTIL_NS::JQFunctionInfo& info);  // A/V 同步补偿(ms)：>0 延迟画面, <0 延迟声音
    void setPlaybackRate(JQUTIL_NS::JQFunctionInfo& info);  // (rate: 0.25~5.0)
    void getProxyUrl(JQUTIL_NS::JQFunctionInfo& info);    // (url, [referer], [userAgent], [origin])
    bool getProxyTarget(const std::string& token, ProxyTarget& target);
    void pollMediaKeys(JQUTIL_NS::JQFunctionInfo& info);  // → [{action:"toggle"/"next"/"prev"}]

    // 音频输出设备管理
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info); // → [{name,type,label}]
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info);   // (deviceName: str)
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);   // → deviceName: str
    void CheckAudioOutputChange();  // 设备变化检测，变化时自动暂停播放

    // 日志等级控制（供开发者模式调用）
    void setLogLevel(JQUTIL_NS::JQFunctionInfo& info);  // (level: 0-3)
    void getLogLevel(JQUTIL_NS::JQFunctionInfo& info);  // → level: int
    void release(JQUTIL_NS::JQFunctionInfo& info);      // 主动释放资源


    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();
    void onProxyClientStart();
    void onProxyClientFinish();

private:
    // ── 本地代理 ─────────────────────────────────────────────
    std::atomic<int> proxyServerFd{-1};
    std::atomic<bool> proxyServerRunning{false};
    std::atomic<bool> proxyServerReady{false};
    std::atomic<int> proxyClientCount{0};
    std::mutex proxyMutex;
    std::string proxyServerHost;
    int proxyServerPort = 18180;
    unsigned long long proxyTokenSeed = 0;
    std::unordered_map<std::string, ProxyTarget> proxyTargets;
    std::thread proxyServerThread;
    std::mutex proxyClientMutex;
    std::condition_variable proxyClientCv;

    bool ensureProxyServer(const std::string& host, int port, int waitMs);
    void stopProxyServer();
    std::string registerProxyTarget(const std::string& url, const std::vector<std::string>& headers);
    void waitForProxyClients();

    // ── 视频内部 ─────────────────────────────────────────────
    struct VideoCtx {
        pid_t   pid    = -1;   // ffmpeg 统一进程（视频→pipe:1，音频→pipe:3）
        FILE*   fp     = nullptr;
        pid_t   apid   = -1;   // ALSA 输出端 ffmpeg 进程（a6 固定 hw:0,0）
        std::string audioDevice; // 当前视频音频输出设备
        int lx=0, ly=0, lw=0, lh=0;
        int px=0, py=0, pw=0,  ph=0;
    } vctx_;

    // ── 视频音频（a6：进程内软件增益 → ALSA hw:0,0，替代 aplay/FIFO）──
    // 链路：ffmpeg(合并) --pipe:3--> 增益线程(本进程) --pipe--> ffmpeg(ALSA)
    // 音量规则与 Audio 引擎一致：目标增益 = JS附加增益 × (HAL音量/100)²，
    // PCM 逐采样线性渐变，静音↔非静音无爆音；音量变化不重启链路。
    int        audioPcmRead_    = -1;   // 解码端 ffmpeg(pipe:3) → 增益线程
    int        audioGainWrite_  = -1;   // 增益线程 → ALSA 端 ffmpeg(stdin)
    std::thread audioGainThread_;
    std::atomic<bool> audioGainRunning_{false};
    std::thread audioHalThread_;
    std::atomic<bool> audioHalRunning_{false};
    std::mutex  audioGainMutex_;
    double jsGain_     = 1.0;   // JS 附加增益（setAudioVolume 0.0~1.0）
    double halGain_    = 1.0;   // HAL 音量增益 (V/100)²
    double targetGain_ = 0.0;   // 生效目标：静音 ? 0 : jsGain_*halGain_
    int    audioHalVolume_ = -1;   // 最近一次 HAL 音量 V(0~100)

    std::thread       renderThread_;
    std::atomic<bool> renderRunning_{false};
    std::atomic<bool> renderPaused_{false};
    std::atomic<int>  avSyncDelayMs_{0};   // A/V 同步补偿：>0 推后画面提交到 fb0 的毫秒数
    std::mutex        videoMtx_;

    // fb0 双缓冲
    int       fbFd_       = -1;
    uint8_t*  fbBuf_      = nullptr;
    int       fbVirtH_    = 0;
    int       fbPageH_    = 0;
    int       fbLineBytes_= 0;
    int       fbPageCount_= 1;
    size_t    fbMapSize_  = 0;
    int       fbActivePage_= 0;
    bool      fbCanPan_   = false;
    int       fbBpp_      = 32;
    int       fbBytesPerPixel_ = 4;
    int       physW_      = VIDEO_DEFAULT_PHYS_W;
    int       physH_      = VIDEO_DEFAULT_PHYS_H;
    int       logicW_     = VIDEO_DEFAULT_PHYS_H;
    int       logicH_     = VIDEO_DEFAULT_PHYS_W;

    // Canvas 渲染模式（浏览器同款方案）
    uint8_t*  renderCanvasBuf_ = nullptr;
    size_t    renderCanvasBufLen_ = 0;
    int       renderCanvasW_  = 0;
    int       renderCanvasH_  = 0;
    // 前端 ArrayBuffer 的**强引用**：只存裸指针的话，JS 侧一旦替换 imageData
    // 就会 GC 掉这块堆内存，而渲染线程还在往里写（UAF → 花屏/偶发崩溃）。
    // 在 setRenderBuffer 里 JS_DupValue，替换时 JS_FreeValue；析构不释放
    // （那时 QuickJS runtime 可能已经销毁，Free 会崩，代价只是一次性的泄漏）。
    JSValue   renderCanvasValue_ = JS_UNDEFINED;
    std::atomic<uint64_t> renderFrameCounter_{0};
    JSValue   renderCallback_  = JS_UNDEFINED;
    JSContext* renderCtx_      = nullptr;
    std::vector<uint8_t> renderCache_;  // cacheBeforePlay 缓冲

    // 旋转临时缓冲（最大视频区域）

    // 时间跟踪（ms）
    int64_t tStart_    = 0;
    int64_t tPausedAcc_= 0;
    int64_t tPauseAt_  = 0;
    int64_t tSeekBase_ = 0;
    int64_t tDuration_ = 0;

    std::string videoPath_;
    std::string audioTrackUrl_;  // DASH 独立音轨URL（空=无分离音轨）
    bool videoMuted_  = true;   // 默认静音，前端点击后开声
    bool videoRotate_ = true;   // true=横屏(transpose=2), false=竖屏(无旋转)
    bool videoKeepAspect_ = true;  // true=等比缩放，false=拉伸铺满
    bool autoLayout_ = true;       // true=由 native 根据控件状态自动算区域
    bool useCanvasPlayer_ = true;  // A7 默认走 Canvas；可由前端显式切回 fb0
    bool cacheBeforePlay_ = false; // true=先缓冲完整视频再播放
    double playbackSpeed_ = 1.0;       // 视频播放倍速
    double audioPlaybackRate_ = 1.0;  // 独立音频倍速
    std::string audioOutputDevice_;   // 用户选择的音频输出设备（空=自动）

    // ── 声卡检测（从 musicd 移植）─────────────────────────────
    AudioOutputManager   audioOutputMgr_;
    AudioOutputSnapshot  audioSnapshot_;
    std::string          manualOutputName_;   // 用户手动选择的设备名

    bool    refreshDisplayGeometry();
    bool    openFb();
    void    closeFb();
    // Canvas 渲染是否真正可用：开关 + 前端已注册同尺寸 buffer，缺一不可。
    bool    canvasModeActive() const;
    // 统一计算渲染矩形：canvas 模式直接取 canvas 尺寸，
    // fb0 模式走布局余量计算并清屏（play/seek/restart 共用）。
    void    updateRenderRectLocked(bool canvasMode);
    void    stopVideoPipeline(bool closeFramebuffer);
    bool    restartVideoAtCurrentPosition(bool preservePauseState);
    bool    restartAudioAtCurrentPosition(bool preservePauseState);
    int64_t currentPlaybackPositionMs() const;
    int64_t currentStandaloneAudioPositionMs() const;
    void    recalcVideoRectLocked();
    void    clearRegionOnAllPages(int px, int py, int pw, int ph);
    void    renderFrameToRegion(const uint8_t* frame, int px, int py, int pw, int ph);
    void    renderThreadFn();
    void    stopVideoInternal();
    bool    startCombinedProcess(const std::string& path, double seekSec);
    void    startAudioPlayer();      // 启动增益/HAL 轮询线程（ALSA 端已在 startCombinedProcess fork）
    void    stopAudioPlayer();       // 停止 ALSA 输出端 + 增益/HAL 线程，关闭管道
    void    audioGainFn();           // PCM 实时软件增益线程
    void    audioHalVolumeFn();      // HAL 音量轮询线程（~200ms）
    void    setVideoTargetGain();    // 合成 targetGain_（静音?0 : jsGain_*halGain_）
    int64_t probeDurationMs(const std::string& path);
    bool    probeVideoResolution(const std::string& path, int& w, int& h);
    static  int64_t nowMs();
    static  bool    isHttpUrl(const std::string& path);
    static  bool    needBiliHeader(const std::string& path);
    static  bool    queryFramebufferGeometry(int& physW, int& physH, int& virtW, int& virtH);
    // 逻辑→物理坐标转换（270° CW 硬件旋转下）
    void    logicToPhys(int lx, int ly, int lw, int lh,
                        int& px, int& py, int& pw, int& ph) const;

    // ── 录音内部 ─────────────────────────────────────────────
    pid_t       recPid_   = -1;
    std::string recPath_;
    std::string recTmp_;
    bool        recording_= false;
    int         recRate_  = 44100;
    int64_t     recStartMs_ = 0;
    std::string recError_;
    void cleanupRecord();

    // ── 音频播放内部（ffmpeg→ALSA 子进程）────────────────────
    struct AudioCtx {
        pid_t   pid   = -1;
        // 音频监控：定期 waitpid(WNOHANG) 检测播放结束
        bool    paused= false;
        int64_t seekMs= 0;   // 最近一次 seek 位置
        int64_t durationMs = 0;
        int64_t startMs=0;
        int64_t pauseAcc=0;
        int64_t pauseAt =0;
        std::string url;     // 当前播放的源URL，用于设备切换后重启
        std::string outputDevice; // 当前独立音频绑定的输出设备
    } actx_;

    std::thread audioMonThread_;
    std::atomic<bool> audioMonRunning_{false};

    void stopAudioInternal();
    void audioMonitorFn();
    std::string getAlsaDevice();

    // ── 媒体按键监听（蓝牙 AVRCP / 有线线控）──────────────────
    int  mediaKeyFd_ = -1;
    int  mediaKeyWakeupFd_[2] = {-1, -1};
    std::thread mediaKeyThread_;
    std::atomic<bool> mediaKeyRunning_{false};
    std::mutex mediaKeyMutex_;
    std::queue<MediaKeyEvent> mediaKeyQueue_;

    void startMediaKeyMonitor();
    void stopMediaKeyMonitor();
    void mediaKeyMonitorFn();
};

#endif // VIDEO_H
