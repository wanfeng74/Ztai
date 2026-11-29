/**
 * Video.h
 * 嵌入式 GStreamer 播放器 + 音频播放 + ALSA 录音功能
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <queue>
#include <string>
#include <thread>
#include <unordered_map>
#include <dlfcn.h>
#include <vector>
#include <sys/types.h>

// ---------------------------------------------------------
// GStreamer ABI Defines
// ---------------------------------------------------------

typedef struct _GstElement GstElement;
typedef struct _GstBus GstBus;
typedef struct _GstMessage GstMessage;
typedef struct _GError GError;

typedef enum {
    GST_STATE_VOID_PENDING = 0,
    GST_STATE_NULL         = 1,
    GST_STATE_READY        = 2,
    GST_STATE_PAUSED       = 3,
    GST_STATE_PLAYING      = 4
} GstState;

typedef enum {
    GST_FORMAT_UNDEFINED = 0,
    GST_FORMAT_DEFAULT   = 1,
    GST_FORMAT_BYTES     = 2,
    GST_FORMAT_TIME      = 3,
    GST_FORMAT_BUFFERS   = 4,
    GST_FORMAT_PERCENT   = 5
} GstFormat;

typedef enum {
    GST_SEEK_FLAG_NONE     = 0,
    GST_SEEK_FLAG_FLUSH    = (1 << 0),
    GST_SEEK_FLAG_ACCURATE = (1 << 1),
    GST_SEEK_FLAG_KEY_UNIT = (1 << 2),
    GST_SEEK_FLAG_SEGMENT  = (1 << 3),
} GstSeekFlags;

typedef enum {
    GST_SEEK_TYPE_NONE = 0,
    GST_SEEK_TYPE_SET  = 1,
    GST_SEEK_TYPE_END  = 2
} GstSeekType;

// GstMessageType 是位域
typedef enum {
    GST_MESSAGE_UNKNOWN       = 0,
    GST_MESSAGE_EOS           = (1 << 0),
    GST_MESSAGE_ERROR         = (1 << 1),
    GST_MESSAGE_WARNING       = (1 << 2),
    GST_MESSAGE_INFO          = (1 << 3),
    GST_MESSAGE_TAG           = (1 << 4),
    GST_MESSAGE_BUFFERING     = (1 << 5),
    GST_MESSAGE_STATE_CHANGED = (1 << 6),
} GstMessageType;

// GstStateChangeReturn
typedef enum {
    GST_STATE_CHANGE_FAILURE    = 0,
    GST_STATE_CHANGE_SUCCESS    = 1,
    GST_STATE_CHANGE_ASYNC      = 2,
    GST_STATE_CHANGE_NO_PREROLL = 3
} GstStateChangeReturn;

#define GST_MSECOND ((long long)1000000)
#define GST_SECOND  ((long long)1000000000)

// ---------------------------------------------------------
// Helper: Dynamic Loader
// ---------------------------------------------------------
struct GstLib {
    void* handle = nullptr;
    void* gobject_handle = nullptr;
    void* glib_handle = nullptr;
    bool loaded = false;

    // 基础函数
    void (*gst_init)(int *argc, char **argv[]) = nullptr;
    GstElement* (*gst_parse_launch)(const char *pipeline_description, GError **error) = nullptr;
    int (*gst_element_set_state)(GstElement *element, GstState state) = nullptr;
    void (*gst_object_unref)(void *object) = nullptr;
    int (*gst_element_seek_simple)(GstElement *element, GstFormat format,
                                   GstSeekFlags flags, long long position) = nullptr;
    int (*gst_element_seek)(GstElement *element, double rate, GstFormat format,
                            GstSeekFlags flags, GstSeekType start_type,
                            long long start, GstSeekType stop_type,
                            long long stop) = nullptr;
    int (*gst_element_query_position)(GstElement *element, GstFormat format,
                                      long long *cur) = nullptr;
    int (*gst_element_query_duration)(GstElement *element, GstFormat format,
                                      long long *duration) = nullptr;
    int (*gst_element_get_state)(GstElement *element, GstState *state,
                                 GstState *pending, long long timeout) = nullptr;

    // Bus 消息
    GstBus* (*gst_element_get_bus)(GstElement *element) = nullptr;
    GstMessage* (*gst_bus_timed_pop_filtered)(GstBus *bus, long long timeout,
                                              GstMessageType types) = nullptr;
    GstMessage* (*gst_bus_pop)(GstBus *bus) = nullptr;
    void (*gst_message_unref)(GstMessage *msg) = nullptr;
    void (*gst_mini_object_unref)(void *mini_object) = nullptr;

    // Bin 操作
    void* (*gst_bin_get_by_name)(GstElement *bin, const char *name) = nullptr;

    // GObject
    void (*g_object_set)(void *object, const char *first_property_name, ...) = nullptr;
    void (*g_object_get)(void *object, const char *first_property_name, ...) = nullptr;

    // GstVideoOverlay 接口函数（libgstvideo-1.0）：kmssink 的 render-rectangle
    // 属性形态是 GstValueArray of gint（真机 gst-inspect 实测），严禁 g_object_set
    // vararg 裸写（marshal 错配→垃圾矩形进 drmModeSetPlane→VOP 内核锁死，
    // v2.0.26 整机死机根因）。必须走此类型化接口函数。
    void* gstvideo_handle = nullptr;
    int (*gst_video_overlay_set_render_rectangle)(void *overlay, int x, int y,
                                                  int width, int height) = nullptr;

    // Pad/Caps（getFrameSize 用：从 videocrop 的 sink pad 读裁剪前整帧尺寸）
    void* (*gst_element_get_static_pad)(GstElement *element, const char *name) = nullptr;
    void* (*gst_pad_get_current_caps)(void *pad) = nullptr;
    void (*gst_caps_unref)(void *caps) = nullptr;
    const void* (*gst_caps_get_structure)(void *caps, unsigned int index) = nullptr;
    int (*gst_structure_get_int)(const void *structure, const char *fieldname, int *value) = nullptr;

    // GError
    void (*g_error_free)(GError *error) = nullptr;

    // Message 解析
    void (*gst_message_parse_error)(GstMessage *message, GError **gerror, char **debug) = nullptr;
    void (*g_free)(void *mem) = nullptr;

    // 获取消息类型 — 通过结构体偏移直接读取
    GstMessageType getMessageType(GstMessage *msg);

    static GstLib& get();
private:
    GstLib();
    ~GstLib();
};

// ---------------------------------------------------------
// VideoBridge Class
// ---------------------------------------------------------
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
    virtual ~VideoBridge();

    // JS API - 视频
    void play(JQUTIL_NS::JQFunctionInfo &info);
    void pause(JQUTIL_NS::JQFunctionInfo &info);
    void resume(JQUTIL_NS::JQFunctionInfo &info);
    void stop(JQUTIL_NS::JQFunctionInfo &info);
    void seek(JQUTIL_NS::JQFunctionInfo &info);
    // ★ 混合缩放（v2.0.31）：setRect 改 dst=缩放矩形∩屏幕（跟手长大、永不越屏——
    //   越屏 dst 被驱动收窄压扁，实锤）；setCrop 把越出屏幕的部分裁进源窗口。
    //   setRect 必须走 GstVideoOverlay 类型化接口（libgstvideo），严禁 vararg 裸写
    //   render-rectangle（GstValueArray of gint，marshal 错配=VOP 死机）。
    void setRect(JQUTIL_NS::JQFunctionInfo &info);
    void setCrop(JQUTIL_NS::JQFunctionInfo &info);
    // 整帧尺寸（裁剪前）：读 loli_vcrop 的 sink pad caps，返回 {w,h}
    void getFrameSize(JQUTIL_NS::JQFunctionInfo &info);
    void setPlaybackRate(JQUTIL_NS::JQFunctionInfo &info);
    void getInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getState(JQUTIL_NS::JQFunctionInfo &info);
    // ★ 息屏状态查询（息屏连播修复）：true=息屏（VOP 已 DISABLE，起管线须走纯音频）
    void screenBlanked(JQUTIL_NS::JQFunctionInfo &info);
    void getProxyUrl(JQUTIL_NS::JQFunctionInfo &info);
    void getAudioProxyUrl(JQUTIL_NS::JQFunctionInfo &info);
    void pollMediaKeys(JQUTIL_NS::JQFunctionInfo &info);

    // JS API - 音频播放
    void playAudio(JQUTIL_NS::JQFunctionInfo &info);
    void pauseAudio(JQUTIL_NS::JQFunctionInfo &info);
    void resumeAudio(JQUTIL_NS::JQFunctionInfo &info);
    void stopAudio(JQUTIL_NS::JQFunctionInfo &info);
    void seekAudio(JQUTIL_NS::JQFunctionInfo &info);
    void getAudioInfo(JQUTIL_NS::JQFunctionInfo &info);
    void isAudioPlaying(JQUTIL_NS::JQFunctionInfo &info);
    void setAudioVolume(JQUTIL_NS::JQFunctionInfo &info);
    void release(JQUTIL_NS::JQFunctionInfo &info);
    bool getProxyTarget(const std::string& token, ProxyTarget& target);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();
    void onProxyClientStart();
    void onProxyClientFinish();

private:
    // 视频相关
    GstElement *pipeline;
    long long last_duration_ms;
    double current_playback_rate;
    bool audio_only_ = false;   // ★ 当前管线因息屏走纯音频（fakesink 代替 kmssink）
    std::string pipeline_audio_device_;  // ★ 蓝牙热插拔：play() 烘焙进管线的音频 sink（JS 与当前 sink 比对插拔）
    void cleanup();

    // 音频播放相关（ffmpeg 子进程 + aplay，支持 atempo 变速不变调）
    pid_t audioPid_ = -1;
    bool audioPaused;
    int64_t audioSeekMs_ = 0;
    int64_t audioDurationMs_ = 0;
    int64_t audioStartMs_ = 0;
    int64_t audioPauseAcc_ = 0;
    int64_t audioPauseAt_ = 0;
    std::string currentAudioPath;
    std::string audioEndReason_;   // ★ 蓝牙热插拔：独立音频异常退出原因（"bt_drop"=蓝牙断开打死，前端禁自动下一首）
    std::string audioOutputDevice_;
    int audioProgressFd_ = -1;   // ★ v1.22.7 ffmpeg -progress 管道读端（出流检测）
    std::string audioProgressBuf_;
    double audioPlaybackRate_ = 1.0;
    std::thread audioMonThread_;
    std::atomic<bool> audioMonRunning_{false};
    void cleanupAudio();
    void stopAudioInternal();
    void audioMonitorFn();
    bool restartStandaloneAudio(bool preservePauseState, int64_t explicitSeekMs = -1);
    int64_t currentStandaloneAudioPositionMs() const;
    int64_t probeAudioDurationMs(const std::string& path, bool allowNetwork = false);

    std::atomic<int> proxyServerFd;
    std::atomic<bool> proxyServerRunning;
    std::atomic<bool> proxyServerReady;
    std::atomic<int> proxyClientCount{0};
    std::mutex proxyMutex;
    std::string proxyServerHost;
    int proxyServerPort;
    unsigned long long proxyTokenSeed;
    std::unordered_map<std::string, ProxyTarget> proxyTargets;
    std::thread proxyServerThread;
    std::mutex proxyClientMutex;
    std::condition_variable proxyClientCv;

    bool ensureProxyServer(const std::string& host, int port);
    void stopProxyServer();
    std::string registerProxyTarget(const std::string& url, const std::vector<std::string>& headers);
    void waitForProxyClients();

    // 通用辅助
    bool checkPipelineError(GstElement *pipe, const char *tag);
    bool seekElementRate(GstElement *elem, double rate);

    // ---- 录音 ----
public:
    void startRecord(JQUTIL_NS::JQFunctionInfo &info);
    void stopRecord(JQUTIL_NS::JQFunctionInfo &info);
    void getRecordInfo(JQUTIL_NS::JQFunctionInfo &info);

private:
    enum class RecordState { Idle, Recording, Stopping };

    struct RecordParams {
        std::string device;     // ALSA 设备，如 "hw:1,0"
        std::string filePath;   // 输出文件路径
        int rate;               // 采样率
        int channels;           // 声道数
        int format;             // SND_PCM_FORMAT_* 值（枚举整数）
        int maxSeconds;         // 0=不限制
    };

    std::atomic<RecordState>  recordState{RecordState::Idle};
    std::thread               recordThread;
    std::mutex                recordMutex;
    std::condition_variable   recordCv;

    std::string               recordFilePath;
    long long                 recordStartTimeMs{0};
    long long                 recordStopTimeMs{0};
    std::string               recordError;

    void runRecordThread(RecordParams params);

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
