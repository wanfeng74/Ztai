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
 * 日志：所有运行时错误写入 /userdata/applog/loli_s6_dev.txt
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
#include <fstream>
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
#include "loli_log.h"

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
    void setAudioTrack(JQUTIL_NS::JQFunctionInfo& info);  // 设置独立音轨URL  // true=横屏(旋转270°),false=竖屏(不旋转)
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

    bool ensureProxyServer(const std::string& host, int port);
    void stopProxyServer();
    std::string registerProxyTarget(const std::string& url, const std::vector<std::string>& headers);
    void waitForProxyClients();

    // ── 视频内部 ─────────────────────────────────────────────
    struct VideoCtx {
        pid_t   pid    = -1;   // ffmpeg 统一进程（视频+音频通过FIFO）
        FILE*   fp     = nullptr;
        pid_t   apid   = -1;   // aplay/bluealsa-aplay 进程
        std::string audioDevice; // 当前视频音频输出设备
        int lx=0, ly=0, lw=0, lh=0;
        int px=0, py=0, pw=0,  ph=0;
    } vctx_;

    std::thread       renderThread_;
    std::atomic<bool> renderRunning_{false};
    std::atomic<bool> renderPaused_{false};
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
    int       cfgRotation_ = 270;
    int       cfgXOffset_ = 0;
    int       cfgYOffset_ = 0;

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
    double playbackSpeed_ = 1.0;       // 视频播放倍速
    double audioPlaybackRate_ = 1.0;  // 独立音频倍速
    std::string audioOutputDevice_;   // 用户选择的音频输出设备（空=自动）

    // ── 声卡检测（从 musicd 移植）─────────────────────────────
    AudioOutputManager   audioOutputMgr_;
    AudioOutputSnapshot  audioSnapshot_;
    std::string          manualOutputName_;   // 用户手动选择的设备名

    void    loadDisplayConfig();
    bool    refreshDisplayGeometry();
    bool    openFb();
    void    closeFb();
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
    void    startAudioPlayer();
    void    startAudioDrain();
    void    stopAudioPlayer(bool removeFifo = true);
    pid_t   spawnAudioConsumer(bool drain, const std::string& dev);
    int64_t probeDurationMs(const std::string& path);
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
