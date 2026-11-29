/**
 * Video.cpp — LoliAPP S6 版本
 *
 * 设计原则：
 *  1. 视频帧：ffmpeg 解码 → rawvideo BGRA pipe → C++ → /dev/fb0 子区域
 *  2. 音频：同一 ffmpeg 命令解码音轨，通过命名管道(FIFO) → aplay/bluealsa-aplay 实时播放
 *     同一进程保证音视频天然同步，误差 < 100ms
 *  3. 倍速：同时对 vf setpts 和 af atempo 应用，音画保持同步
 *  4. 网络流(http/https/rtsp/rtmp)：直接传给 ffmpeg -i，无额外处理
 *  5. Bilibili CDN：自动附加 Referer 头
 *
 * 日志等级（持久化到 /userdata/applog/loglevel）：
 *   0=DEBUG  1=INFO  2=WARN  3=ERROR(默认)
 */

#include "Video/Video.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <ctime>
#include <climits>

#include <unistd.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <linux/fb.h>
#include <time.h>

#include <string>
#include <vector>
#include <thread>
#include <mutex>
#include <atomic>
#include <algorithm>
#include <cmath>
#include <chrono>
#include <sstream>
#include <map>
#include <unordered_set>

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/prctl.h>

#include <linux/input.h>
#include <dirent.h>
#include <poll.h>

#include "Fetch/CurlRuntime.hpp"

// ============================================================
//  日志系统（带等级）
// ============================================================
static FILE*      g_logFp    = nullptr;
static std::mutex g_logMtx;
static std::mutex g_videoBridgeRegistryMutex;
static std::unordered_set<VideoBridge*> g_videoBridgeRegistry;

static void arm_child_parent_death_sig() {
    prctl(PR_SET_PDEATHSIG, SIGKILL);
    if (getppid() == 1) _exit(1);
}
static int        g_logLevel = LOG_ERROR;

static const char* levelStr(int lv) {
    switch(lv) {
        case LOG_NET:   return "N";
        case LOG_DEBUG: return "D";
        case LOG_INFO:  return "I";
        case LOG_WARN:  return "W";
        case LOG_ERROR: return "E";
        default:        return "?";
    }
}

void loli_log_init() {
    std::lock_guard<std::mutex> lk(g_logMtx);
    if (g_logFp) return;
    ::system("mkdir -p /userdata/applog 2>/dev/null");
    g_logFp = fopen("/userdata/applog/loli_s6_dev.txt", "a");
    if (!g_logFp) {
        fprintf(stderr, "[loli] 无法打开日志文件: %s\n", strerror(errno));
    }
    // 读持久化等级
    FILE* lf = fopen("/userdata/applog/loglevel", "r");
    if (lf) {
        int saved = LOG_ERROR;
        if (fscanf(lf, "%d", &saved) == 1 && saved >= 0 && saved <= 4)
            g_logLevel = saved;
        fclose(lf);
    }
    if (g_logFp) {
        time_t t = time(nullptr);
        char tb[64];
        strftime(tb, sizeof(tb), "%Y-%m-%d %H:%M:%S", localtime(&t));
        fprintf(g_logFp, "\n=== LoliAPP S6 启动 %s  日志等级=%d ===\n", tb, g_logLevel);
        fflush(g_logFp);
    }
}

void loli_log_l(int level, const char* fmt, ...) {
    if (level < g_logLevel) return;
    char buf[2048];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    std::lock_guard<std::mutex> lk(g_logMtx);
    fprintf(stderr, "[%s] %s\n", levelStr(level), buf);
    if (g_logFp) {
        fprintf(g_logFp, "[%s] %s\n", levelStr(level), buf);
        fflush(g_logFp);
    }
}

void loli_set_log_level(int level) {
    if (level < 0) level = 0;
    if (level > 4) level = 4;
    { std::lock_guard<std::mutex> lk(g_logMtx); g_logLevel = level; }
    FILE* lf = fopen("/userdata/applog/loglevel", "w");
    if (lf) { fprintf(lf, "%d\n", level); fclose(lf); }
    LOG_E("[Log] 日志等级已设置为 %d (%s)", level, levelStr(level));
}

int loli_get_log_level() { return g_logLevel; }

// ============================================================
//  工具函数
// ============================================================
int64_t VideoBridge::nowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000LL + ts.tv_nsec / 1000000LL;
}

bool VideoBridge::isHttpUrl(const std::string& p) {
    return p.rfind("http://",0)==0 || p.rfind("https://",0)==0
        || p.rfind("rtmp://",0)==0 || p.rfind("rtsp://",0)==0;
}

bool VideoBridge::needBiliHeader(const std::string& path) {
    return path.find("bilivideo.com") != std::string::npos
        || path.find("bilibili.com")  != std::string::npos
        || path.find("akamaized.net") != std::string::npos
        || path.find("mountaintoys.cn") != std::string::npos
        || path.find("hdslb.com")    != std::string::npos
        || path.find("bvc=vod")      != std::string::npos
        || path.find("os=mcdn")      != std::string::npos;
}

bool VideoBridge::queryFramebufferGeometry(int& physW, int& physH, int& virtW, int& virtH) {
    FILE* fp = popen("fbset -fb /dev/fb0 -s 2>/dev/null", "r");
    if (!fp) return false;

    char line[256];
    bool ok = false;
    while (fgets(line, sizeof(line), fp)) {
        char* geometry = strstr(line, "geometry");
        if (!geometry) continue;

        int x = 0;
        int y = 0;
        int vx = 0;
        int vy = 0;
        int bpp = 0;
        if (sscanf(geometry, "geometry %d %d %d %d %d", &x, &y, &vx, &vy, &bpp) == 5 &&
            x > 0 && y > 0) {
            physW = x;
            physH = y;
            virtW = vx > 0 ? vx : x;
            virtH = vy > 0 ? vy : y;
            ok = true;
            break;
        }
    }

    pclose(fp);
    return ok;
}

void VideoBridge::loadDisplayConfig() {
    std::ifstream file("/etc/miniapp/resources/cfg.json");
    if (!file.is_open()) return;
    std::string content((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    auto parseInt = [&content](const char* key, int fallback) {
        const std::string needle = std::string("\"") + key + "\"";
        const size_t keyPos = content.find(needle);
        if (keyPos == std::string::npos) return fallback;
        const size_t colon = content.find(':', keyPos + needle.size());
        if (colon == std::string::npos) return fallback;
        const size_t start = content.find_first_of("-0123456789", colon + 1);
        if (start == std::string::npos) return fallback;
        char* end = nullptr;
        const long value = std::strtol(content.c_str() + start, &end, 10);
        if (end == content.c_str() + start || value < INT_MIN || value > INT_MAX) return fallback;
        return static_cast<int>(value);
    };
    const int rotation = parseInt("direction", cfgRotation_);
    if (rotation == 0 || rotation == 90 || rotation == 180 || rotation == 270) cfgRotation_ = rotation;
    cfgXOffset_ = std::max(-10000, std::min(10000, parseInt("xoffset", cfgXOffset_)));
    cfgYOffset_ = std::max(-10000, std::min(10000, parseInt("yoffset", cfgYOffset_)));
    videoRotate_ = cfgRotation_ == 270;
    VLOG_I("显示配置: rotation=%d offset=(%d,%d) videoRotate=%d",
           cfgRotation_, cfgXOffset_, cfgYOffset_, (int)videoRotate_);
}

bool VideoBridge::refreshDisplayGeometry() {
    int physW = physW_;
    int physH = physH_;
    int virtW = 0;
    int virtH = 0;

    if (queryFramebufferGeometry(physW, physH, virtW, virtH)) {
        physW_ = physW;
        physH_ = physH;
        VLOG_I("fbset geometry: phys=%dx%d virt=%dx%d", physW_, physH_, virtW, virtH);
    } else {
        physW_ = VIDEO_DEFAULT_PHYS_W;
        physH_ = VIDEO_DEFAULT_PHYS_H;
        VLOG_W("fbset 读取失败，回退默认 geometry %dx%d", physW_, physH_);
    }

    logicW_ = physH_;
    logicH_ = physW_;
    loadDisplayConfig();
    return true;
}

/**
 * 获取 ALSA 音频设备（基于 AudioOutputManager 扫描结果）
 *
 * 优先级：用户手动指定 > snapshot.preferred（通常为内置扬声器）
 * 蓝牙设备仅在用户手动 SET_OUTPUT 时使用，不会自动选择。
 */
std::string VideoBridge::getAlsaDevice() {
    // 优先使用手动指定的设备
    if (!manualOutputName_.empty()) {
        VLOG_I("getAlsaDevice: manual='%s'", manualOutputName_.c_str());
        return manualOutputName_;
    }
    if (!audioOutputDevice_.empty()) {
        VLOG_I("getAlsaDevice: audioOutputDevice_='%s'", audioOutputDevice_.c_str());
        return audioOutputDevice_;
    }

    // 使用 snapshot 中的 preferred（内置扬声器）
    if (!audioSnapshot_.preferred.name.empty()) {
        VLOG_I("getAlsaDevice: preferred='%s' label='%s'",
               audioSnapshot_.preferred.name.c_str(),
               audioSnapshot_.preferred.label.c_str());
        return audioSnapshot_.preferred.name;
    }

    VLOG_I("getAlsaDevice: fallback to 'default'");
    return "default";
}

/**
 * 逻辑横屏坐标(lx,ly,lw,lh) → fb0 物理坐标(px,py,pw,ph)
 * 硬件 270°CW 旋转：逻辑(x,y) = 物理(y, H-1-x)
 * 所以物理区域：px=ly, py=H-lx-lw, pw=lh, ph=lw
 */
void VideoBridge::logicToPhys(int lx, int ly, int lw, int lh,
                              int& px, int& py, int& pw, int& ph) const {
    // cfg.json 的 direction 描述逻辑横屏到 fb0 的旋转方向；偏移在物理坐标系应用。
    switch (cfgRotation_) {
        case 0:
            px = lx; py = ly; pw = lw; ph = lh; break;
        case 90:
            px = physW_ - ly - lh; py = lx; pw = lh; ph = lw; break;
        case 180:
            px = physW_ - lx - lw; py = physH_ - ly - lh; pw = lw; ph = lh; break;
        case 270:
        default:
            px = ly; py = physH_ - lx - lw; pw = lh; ph = lw; break;
    }
    px += cfgXOffset_;
    py += cfgYOffset_;
    if (px < 0) { pw += px; px = 0; }
    if (py < 0) { ph += py; py = 0; }
    if (px + pw > physW_) pw = physW_ - px;
    if (py + ph > physH_) ph = physH_ - py;
    pw = std::max(0, pw);
    ph = std::max(0, ph);
}

int64_t VideoBridge::currentPlaybackPositionMs() const {
    int64_t elapsed = nowMs() - tStart_;
    int64_t paused = tPausedAcc_;
    if (tPauseAt_ > 0) paused += nowMs() - tPauseAt_;
    int64_t posMs = tSeekBase_ + (int64_t)((elapsed - paused) * playbackSpeed_);
    if (posMs < 0) posMs = 0;
    if (tDuration_ > 0 && posMs > tDuration_) posMs = tDuration_;
    return posMs;
}

int64_t VideoBridge::currentStandaloneAudioPositionMs() const {
    if (actx_.pid <= 0) return 0;
    int64_t elapsed = nowMs() - actx_.startMs;
    int64_t paused = actx_.pauseAcc;
    if (actx_.pauseAt > 0) paused += nowMs() - actx_.pauseAt;
    int64_t posMs = actx_.seekMs + (elapsed - paused);
    if (posMs < 0) posMs = 0;
    if (actx_.durationMs > 0 && posMs > actx_.durationMs) posMs = actx_.durationMs;
    return posMs;
}

void VideoBridge::recalcVideoRectLocked() {
    int lx = vctx_.lx;
    int ly = vctx_.ly;
    int lw = vctx_.lw;
    int lh = vctx_.lh;

    const int maxLw = std::max(1, logicW_ - VIDEO_LEFT_BAR_W - VIDEO_SIDE_PANEL_W);
    const int maxLh = std::max(1, logicH_ - VIDEO_BOTTOM_BAR_H);
    if (autoLayout_ || lw <= 0 || lh <= 0) {
        lw = maxLw;
        lh = maxLh;
        // 左侧进度条区域留空
        lx = VIDEO_LEFT_BAR_W;
        ly = 0;
    } else {
        // 短板边自适应：当请求尺寸超出可用区域时，按短边优先等比缩放，避免溢出
        bool resized = false;
        if (lw > maxLw || lh > maxLh) {
            const double reqW = std::max(1, lw);
            const double reqH = std::max(1, lh);
            const double aspect = reqW / reqH;
            const int shortSide = std::max(1, std::min(maxLw, maxLh));

            int fitLw = 0;
            int fitLh = 0;
            if (aspect >= 1.0) {
                fitLh = shortSide;
                fitLw = (int)std::lround((double)fitLh * aspect);
            } else {
                fitLw = shortSide;
                fitLh = (int)std::lround((double)fitLw / std::max(0.001, aspect));
            }

            // 二次限幅，确保严格落在可用区域内
            double scale = std::min((double)maxLw / std::max(1, fitLw),
                                    (double)maxLh / std::max(1, fitLh));
            if (scale < 1.0) {
                fitLw = (int)std::floor(fitLw * scale);
                fitLh = (int)std::floor(fitLh * scale);
            }
            lw = std::max(1, std::min(maxLw, fitLw));
            lh = std::max(1, std::min(maxLh, fitLh));
            resized = true;
        }

        // 发生缩放时按可用区域居中，避免贴边
        if (resized) {
            lx = std::max(0, (maxLw - lw) / 2);
            ly = std::max(0, (maxLh - lh) / 2);
        } else {
            if (lx < 0) lx = 0;
            if (ly < 0) ly = 0;
            if (lx + lw > maxLw) lx = std::max(0, maxLw - lw);
            if (ly + lh > maxLh) ly = std::max(0, maxLh - lh);
        }
    }

    vctx_.lx = lx;
    vctx_.ly = ly;
    vctx_.lw = lw;
    vctx_.lh = lh;
    logicToPhys(lx, ly, lw, lh, vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    VLOG_I("逻辑区域自适应: logic(%d,%d,%d,%d) max(%d,%d) auto=%d",
           vctx_.lx, vctx_.ly, vctx_.lw, vctx_.lh, maxLw, maxLh, (int)autoLayout_);
}

void VideoBridge::clearRegionOnAllPages(int px, int py, int pw, int ph) {
    if (!fbBuf_ || fbLineBytes_ <= 0 || fbBytesPerPixel_ <= 0) return;
    int cw = std::min(pw, physW_ - px);
    int ch = std::min(ph, physH_ - py);
    if (cw <= 0 || ch <= 0) return;

    const size_t rowBytes = (size_t)cw * fbBytesPerPixel_;
    for (int page = 0; page < fbPageCount_; ++page) {
        uint8_t* base = fbBuf_ + (size_t)page * physH_ * fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            memset(base + (size_t)(py + row) * fbLineBytes_ + (size_t)px * fbBytesPerPixel_, 0, rowBytes);
        }
    }
}

// ============================================================
//  探测视频时长（ffprobe，仅本地文件）
// ============================================================
int64_t VideoBridge::probeDurationMs(const std::string& path) {
    if (isHttpUrl(path)) return 0;
    char cmd[2048];
    snprintf(cmd, sizeof(cmd),
        "ffprobe -v quiet -show_entries format=duration -of csv=p=0 \"%s\" 2>/dev/null",
        path.c_str());
    FILE* fp = popen(cmd, "r");
    if (!fp) return 0;
    char buf[64] = {0};
    int64_t ms = 0;
    if (fgets(buf, sizeof(buf), fp)) {
        double sec = atof(buf);
        ms = (int64_t)(sec * 1000.0);
        VLOG_I("时长: %.2fs", sec);
    }
    pclose(fp);
    return ms;
}

// ============================================================
//  帧缓冲管理
// ============================================================
bool VideoBridge::openFb() {
    if (fbFd_ >= 0) return true;
    refreshDisplayGeometry();
    fbFd_ = open("/dev/fb0", O_RDWR);
    if (fbFd_ < 0) { VLOG_E("打开 /dev/fb0 失败: %s", strerror(errno)); return false; }
    struct fb_var_screeninfo var;
    struct fb_fix_screeninfo fix;
    if (ioctl(fbFd_, FBIOGET_VSCREENINFO, &var) < 0) {
        VLOG_E("FBIOGET_VSCREENINFO: %s", strerror(errno));
        close(fbFd_); fbFd_ = -1; return false;
    }
    if (ioctl(fbFd_, FBIOGET_FSCREENINFO, &fix) < 0) {
        VLOG_E("FBIOGET_FSCREENINFO: %s", strerror(errno));
        close(fbFd_); fbFd_ = -1; return false;
    }
    // 以 fbset 结果为主，仅在 fbset 失效时才回退到 ioctl 尺寸
    if ((physW_ <= 0 || physH_ <= 0) && var.xres > 0 && var.yres > 0) {
        physW_ = (int)var.xres;
        physH_ = (int)var.yres;
        logicW_ = physH_;
        logicH_ = physW_;
        VLOG_W("fbset无效，回退到fb0尺寸 %dx%d", physW_, physH_);
    } else if (var.xres > 0 && var.yres > 0 &&
               (physW_ != (int)var.xres || physH_ != (int)var.yres)) {
        VLOG_I("保持fbset尺寸 %dx%d（fb0报告 %ux%u）",
               physW_, physH_, var.xres, var.yres);
    }

    fbBpp_ = (int)var.bits_per_pixel;
    if (fbBpp_ <= 0) fbBpp_ = 32;
    fbBytesPerPixel_ = std::max(1, (fbBpp_ + 7) / 8);
    fbPageH_ = (int)var.yres;
    if (fbPageH_ <= 0) fbPageH_ = physH_;

    // 先尝试开启双缓冲：虚拟高度至少两页
    if ((int)var.yres_virtual < fbPageH_ * 2) {
        struct fb_var_screeninfo req = var;
        req.yres_virtual = (unsigned)(fbPageH_ * 2);
        req.activate = FB_ACTIVATE_NOW;
        if (ioctl(fbFd_, FBIOPUT_VSCREENINFO, &req) < 0) {
            VLOG_W("FBIOPUT_VSCREENINFO(双缓冲)失败: %s，降级单缓冲", strerror(errno));
        } else {
            if (ioctl(fbFd_, FBIOGET_VSCREENINFO, &var) < 0) {
                VLOG_W("刷新VSCREENINFO失败: %s", strerror(errno));
            }
        }
    }

    fbVirtH_ = (int)var.yres_virtual;
    if (fbVirtH_ <= 0) fbVirtH_ = fbPageH_;
    fbLineBytes_ = (int)fix.line_length;
    if (fbLineBytes_ <= 0) {
        fbLineBytes_ = (int)(var.xres_virtual > 0 ? var.xres_virtual : physW_) * fbBytesPerPixel_;
    }
    fbPageCount_ = std::max(1, fbVirtH_ / std::max(1, fbPageH_));
    fbCanPan_ = (fbPageCount_ >= 2);
    fbActivePage_ = 0;
    fbMapSize_ = fix.smem_len > 0
        ? (size_t)fix.smem_len
        : (size_t)fbLineBytes_ * fbVirtH_;

    VLOG_I("fb0: phys=%dx%d pageH=%d virtH=%d lineBytes=%d pages=%d bpp=%d pan=%d",
           physW_, physH_, fbPageH_, fbVirtH_, fbLineBytes_, fbPageCount_, fbBpp_, (int)fbCanPan_);

    fbBuf_ = (uint8_t*)mmap(nullptr, fbMapSize_, PROT_READ|PROT_WRITE, MAP_SHARED, fbFd_, 0);
    if (fbBuf_ == MAP_FAILED) {
        VLOG_E("mmap fb0: %s", strerror(errno));
        fbBuf_ = nullptr; close(fbFd_); fbFd_ = -1; return false;
    }
    VLOG_I("fb0 mmap 成功 mapSz=%zu", fbMapSize_);
    return true;
}

void VideoBridge::closeFb() {
    if (fbBuf_) { munmap(fbBuf_, fbMapSize_); fbBuf_=nullptr; }
    fbVirtH_ = 0;
    fbPageH_ = 0;
    fbLineBytes_ = 0;
    fbPageCount_ = 1;
    fbMapSize_ = 0;
    fbActivePage_ = 0;
    fbCanPan_ = false;
    fbBpp_ = 32;
    fbBytesPerPixel_ = 4;
    if (fbFd_ >= 0) { close(fbFd_); fbFd_ = -1; }
}

void VideoBridge::renderFrameToRegion(const uint8_t* frame, int px, int py, int pw, int ph) {
    if (!fbBuf_ || fbFd_ < 0 || fbLineBytes_ <= 0 || fbBytesPerPixel_ <= 0) return;
    int cw = std::min(pw, physW_ - px);
    int ch = std::min(ph, physH_ - py);
    if (cw <= 0 || ch <= 0) return;

    const size_t srcRowBytes = (size_t)pw * fbBytesPerPixel_;
    const size_t copyRowBytes = (size_t)cw * fbBytesPerPixel_;

    // 自适应双缓冲：能翻页时写“后台页”并PAN；失败时自动退回旧方案（多页镜像写）
    if (fbCanPan_ && fbPageCount_ >= 2 && fbPageH_ > 0) {
        int writePage = (fbActivePage_ + 1) % fbPageCount_;
        uint8_t* base = fbBuf_ + (size_t)writePage * (size_t)fbPageH_ * (size_t)fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            memcpy(base + (size_t)(py + row) * (size_t)fbLineBytes_ + (size_t)px * (size_t)fbBytesPerPixel_,
                   frame + (size_t)row * srcRowBytes, copyRowBytes);
        }

        struct fb_var_screeninfo var;
        if (ioctl(fbFd_, FBIOGET_VSCREENINFO, &var) == 0) {
            var.yoffset = (unsigned)(writePage * fbPageH_);
            if (ioctl(fbFd_, FBIOPAN_DISPLAY, &var) == 0) {
                fbActivePage_ = writePage;
                // 不同驱动可能不支持VSYNC，失败可忽略
                ioctl(fbFd_, FBIO_WAITFORVSYNC, 0);
                return;
            } else {
                VLOG_W("FBIOPAN_DISPLAY失败: %s，回退旧方案", strerror(errno));
                fbCanPan_ = false;
                fbActivePage_ = 0;
            }
        } else {
            fbCanPan_ = false;
            fbActivePage_ = 0;
        }
    }

    for (int page = 0; page < fbPageCount_; ++page) {
        uint8_t* base = fbBuf_ + (size_t)page * (size_t)std::max(1, fbPageH_) * (size_t)fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            memcpy(base + (size_t)(py + row) * (size_t)fbLineBytes_ + (size_t)px * (size_t)fbBytesPerPixel_,
                   frame + (size_t)row * srcRowBytes, copyRowBytes);
        }
    }
}

// ============================================================
//  核心：启动统一的 ffmpeg 进程
//
//  一个 ffmpeg 命令同时处理视频帧和音频：
//    ffmpeg -i input
//           -map 0:v -vf scale+setpts -f rawvideo -pix_fmt bgra pipe:1   (视频→stdout)
//           -map 0:a -af aresample+atempo -f s16le /tmp/loli_audio.fifo  (音频→FIFO)
//
//  同一个 ffmpeg 进程保证音视频天然同步，即使倍速也完全对齐
//  aplay/bluealsa-aplay 以独立进程读取 FIFO 播放音频
// ============================================================

static const char* AUDIO_FIFO = "/tmp/loli_audio_s6.fifo";

bool VideoBridge::startCombinedProcess(const std::string& path, double seekSec) {
    // 创建音频 FIFO（如不存在则创建）
    unlink(AUDIO_FIFO);
    if (mkfifo(AUDIO_FIFO, 0666) < 0 && errno != EEXIST) {
        VLOG_W("mkfifo 失败: %s，降级为纯视频", strerror(errno));
    }

    // ffmpeg 直接输出目标物理区域大小的帧。
    // 等比模式下使用 scale+pad 补黑边；拉伸模式下直接铺满。
    const int pw = vctx_.pw;
    const int ph = vctx_.ph;
    double spd = playbackSpeed_;
    const char* rawPixFmt = "bgra";
    if (fbBytesPerPixel_ == 2) rawPixFmt = "rgb565le";
    else if (fbBytesPerPixel_ == 3) rawPixFmt = "bgr24";

    char vf[512], af[256], sizeStr[32];
    snprintf(sizeStr, sizeof(sizeStr), "%dx%d", pw, ph);

    if (spd < 0.99 || spd > 1.01) {
        double pts_factor = 1.0 / spd;
        if (videoRotate_) {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setpts=%.6f*PTS,transpose=2",
                    ph, pw, ph, pw, pts_factor);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,setpts=%.6f*PTS,transpose=2",
                    ph, pw, pts_factor);
            }
        } else {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setpts=%.6f*PTS",
                    pw, ph, pw, ph, pts_factor);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,setpts=%.6f*PTS",
                    pw, ph, pts_factor);
            }
        }
        if (spd >= 0.5 && spd <= 2.0) {
            snprintf(af, sizeof(af), "aresample=48000,atempo=%.4f", spd);
        } else if (spd > 2.0) {
            double a1 = sqrt(spd); double a2 = spd / a1;
            snprintf(af, sizeof(af), "aresample=48000,atempo=%.4f,atempo=%.4f", a1, a2);
        } else {
            snprintf(af, sizeof(af), "aresample=48000,atempo=0.5,atempo=%.4f", spd/0.5);
        }
    } else {
        if (videoRotate_) {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,transpose=2",
                    ph, pw, ph, pw);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,transpose=2", ph, pw);
            }
        } else {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black",
                    pw, ph, pw, ph);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear", pw, ph);
            }
        }
        snprintf(af, sizeof(af), "aresample=48000");
    }

    bool isNet = isHttpUrl(path);
    bool needHdr = needBiliHeader(path);
    const char* headers =
        "Referer: https://www.bilibili.com\r\n"
        "Origin: https://www.bilibili.com\r\n"
        "User-Agent: Mozilla/5.0 (Linux armv7l)\r\n";

    char ssStr[32] = "";
    if (seekSec > 0.01) snprintf(ssStr, sizeof(ssStr), "%.3f", seekSec);

    VLOG_I("启动 ffmpeg: vf=%s af=%s size=%s ss=%s net=%d bili=%d",
           vf, af, sizeStr, ssStr, (int)isNet, (int)needHdr);

    // 管道：ffmpeg stdout → 视频帧
    int pfd[2];
    if (pipe(pfd) < 0) { VLOG_E("pipe: %s", strerror(errno)); return false; }

    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("fork: %s", strerror(errno));
        close(pfd[0]); close(pfd[1]); return false;
    }

    if (pid == 0) {
        // 子进程
        arm_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO);
        // stderr → 日志文件（记录 ffmpeg 详细输出）
        int lfd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY|O_CREAT|O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }
        dup2(pfd[1], STDOUT_FILENO);
        close(pfd[0]); close(pfd[1]);

        // 构建 ffmpeg 参数数组（避免 shell 注入，使用 execvp）
        std::vector<const char*> args;
        args.push_back("ffmpeg");
        args.push_back("-y");

        // HTTP 头
        if (needHdr) {
            args.push_back("-headers");
            args.push_back(headers);
        }

        // 限速（本地文件用 -re，网络流不限）
        if (!isNet) args.push_back("-re");

        // Seek
        if (ssStr[0]) { args.push_back("-ss"); args.push_back(ssStr); }

        // 输入（视频）
        args.push_back("-i");
        args.push_back(path.c_str());

        // 如果有独立音轨（DASH分离流），加第二个输入
        bool hasSeparateAudio = !audioTrackUrl_.empty();
        if (hasSeparateAudio) {
            if (needBiliHeader(audioTrackUrl_)) {
                args.push_back("-headers");
                args.push_back(headers);
            }
            args.push_back("-i");
            args.push_back(audioTrackUrl_.c_str());
            VLOG_I("独立音轨: %s", audioTrackUrl_.c_str());
        }

        // ── 全局选项（在输入之后、输出之前）──
        args.push_back("-nostdin");
        args.push_back("-v"); args.push_back("warning");

        // ══════════════════════════════════════════════
        // 重要：ffmpeg 多输出时，每组输出选项必须紧跟
        // 其对应的输出文件名，且顺序不能混淆
        // 正确顺序：[音频选项] FIFO  [视频选项] pipe:1
        // ══════════════════════════════════════════════

        // ── 输出1：音频 → FIFO（始终输出，静音时由排水进程消费）──
        {
            // 有独立音轨时从第二个输入取音频，否则从视频文件取
            args.push_back("-map");
            args.push_back(hasSeparateAudio ? "1:a:0" : "0:a:0");
            args.push_back("-af"); args.push_back(af);
            args.push_back("-c:a"); args.push_back("pcm_s16le");
            args.push_back("-f"); args.push_back("s16le");
            args.push_back("-ar"); args.push_back("44100");
            args.push_back("-ac"); args.push_back("2");
            args.push_back("-vn");          // 此输出仅音频
            args.push_back(AUDIO_FIFO);
        }

        // ── 输出2：视频 → stdout (pipe:1) ──
        args.push_back("-map"); args.push_back("0:v:0");
        args.push_back("-vf"); args.push_back(vf);
        args.push_back("-f"); args.push_back("rawvideo");
        args.push_back("-pix_fmt"); args.push_back(rawPixFmt);
        args.push_back("-s"); args.push_back(sizeStr);
        args.push_back("-an");              // 此输出仅视频
        args.push_back("-threads"); args.push_back("2");
        args.push_back("pipe:1");
        args.push_back(nullptr);

        execvp("ffmpeg", const_cast<char* const*>(args.data()));
        // 子进程 fork 后不能使用带锁的 loli_log_l，直接用 write 写入日志文件
        {
            char ebuf[256];
            int len = snprintf(ebuf, sizeof(ebuf), "[E] [Video] execvp ffmpeg 失败: %s\n", strerror(errno));
            int fd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY | O_APPEND | O_CREAT, 0644);
            if (fd >= 0) { write(fd, ebuf, (size_t)len); close(fd); }
        }
        fprintf(stderr, "[Video] execvp ffmpeg 失败: %s\n", strerror(errno));
        _exit(1);
    }

    close(pfd[1]);
    FILE* fp = fdopen(pfd[0], "rb");
    if (!fp) {
        VLOG_E("fdopen: %s", strerror(errno));
        close(pfd[0]); kill(pid, SIGKILL); waitpid(pid, nullptr, 0);
        return false;
    }
    setvbuf(fp, nullptr, _IONBF, 0);
    vctx_.pid = pid;
    vctx_.fp  = fp;
    VLOG_I("ffmpeg pid=%d 帧尺寸=%dx%d pixfmt=%s", (int)pid, pw, ph, rawPixFmt);
    return true;
}

/**
 * 启动音频播放进程（读取 FIFO → aplay 或 bluealsa-aplay）
 * 在 startCombinedProcess 之后立即调用
 * 因为 ffmpeg 已经在写 FIFO，只需要打开 FIFO 读端播放
 */
pid_t VideoBridge::spawnAudioConsumer(bool drain, const std::string& dev) {
    VLOG_I("spawnAudioConsumer: drain=%d dev='%s'", drain ? 1 : 0, dev.c_str());
    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("%s fork: %s", drain ? "静音排水" : "音频", strerror(errno));
        return -1;
    }

    if (pid == 0) {
        arm_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO); close(STDOUT_FILENO);
        int lfd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY|O_CREAT|O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        if (drain) {
            VLOG_I("spawnAudioConsumer[child]: 启动 drain cat FIFO");
            std::string cmd = std::string("cat '") + AUDIO_FIFO + "' > /dev/null";
            execlp("sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        } else {
            VLOG_I("spawnAudioConsumer[child]: 启动 aplay -D '%s'", dev.c_str());
            execlp("aplay", "aplay",
                   "-f", "S16_LE", "-r", "48000", "-c", "2",
                   "-D", dev.c_str(),
                   AUDIO_FIFO, (char*)nullptr);
        }
        VLOG_E("spawnAudioConsumer[child]: execlp 失败: %s", strerror(errno));
        _exit(1);
    }
    VLOG_I("spawnAudioConsumer: 子进程 pid=%d", (int)pid);
    return pid;
}

void VideoBridge::startAudioPlayer() {
    if (videoMuted_) {
        // 静音模式：启动排水进程，消费 FIFO 保持 ffmpeg 不阻塞
        pid_t pid = spawnAudioConsumer(true, "");
        if (pid <= 0) return;
        vctx_.apid = pid;
        vctx_.audioDevice = "__mute_drain__";
        VLOG_I("静音排水进程 pid=%d", (int)pid);
        return;
    }
    std::string dev = getAlsaDevice();
    pid_t pid = spawnAudioConsumer(false, dev);
    if (pid <= 0) return;

    // 检测 aplay 是否存活（蓝牙设备可能初始化失败）
    usleep(100000);
    int status = 0;
    pid_t ret = waitpid(pid, &status, WNOHANG);
    if (ret == pid) {
        VLOG_W("startAudioPlayer: aplay 启动即退出(dev=%s) exit=%d，回退到静音排水",
               dev.c_str(), WIFEXITED(status) ? WEXITSTATUS(status) : -1);
        pid_t drainPid = spawnAudioConsumer(true, "");
        if (drainPid > 0) {
            vctx_.apid = drainPid;
            vctx_.audioDevice = "__mute_drain__";
            videoMuted_ = true;
            VLOG_W("startAudioPlayer: 已回退到静音排水 pid=%d", (int)drainPid);
        }
        return;
    }

    vctx_.apid = pid;
    vctx_.audioDevice = dev;
    VLOG_I("音频播放器 pid=%d dev=%s", (int)pid, dev.c_str());
}

void VideoBridge::startAudioDrain() {
    pid_t pid = spawnAudioConsumer(true, "");
    if (pid <= 0) return;
    vctx_.apid = pid;
    vctx_.audioDevice = "__mute_drain__";
    VLOG_I("静音排水进程 pid=%d", (int)pid);
}

void VideoBridge::stopAudioPlayer(bool removeFifo) {
    if (vctx_.apid > 0) {
        kill(vctx_.apid, SIGKILL);
        waitpid(vctx_.apid, nullptr, 0);
        VLOG_D("音频播放器 pid=%d 已停止", (int)vctx_.apid);
        vctx_.apid = -1;
    }
    vctx_.audioDevice.clear();
    if (removeFifo) unlink(AUDIO_FIFO);
}

// ============================================================
//  渲染线程
// ============================================================
void VideoBridge::renderThreadFn() {
    VLOG_I("渲染线程启动 帧=%dx%d", vctx_.pw, vctx_.ph);
    const size_t frameBytes = (size_t)vctx_.pw * vctx_.ph * fbBytesPerPixel_;
    std::vector<uint8_t> buf(frameBytes);
    uint64_t cnt = 0;
    while (renderRunning_.load()) {
        if (renderPaused_.load()) { usleep(20000); continue; }
        if (!vctx_.fp) { usleep(5000); continue; }
        size_t got = fread(buf.data(), 1, frameBytes, vctx_.fp);
        if (got != frameBytes) {
            if (ferror(vctx_.fp)) VLOG_W("fread错误: %s", strerror(errno));
            else VLOG_I("视频结束，共%llu帧", (unsigned long long)cnt);
            break;
        }
        renderFrameToRegion(buf.data(), vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
        ++cnt;
    }
    renderRunning_.store(false);
    VLOG_I("渲染线程退出 共%llu帧", (unsigned long long)cnt);
}

// ============================================================
//  停止视频（内部）
// ============================================================
void VideoBridge::stopVideoPipeline(bool closeFramebuffer) {
    renderRunning_.store(false);
    renderPaused_.store(false);
    if (vctx_.pid > 0) {
        kill(vctx_.pid, SIGKILL);
        waitpid(vctx_.pid, nullptr, 0);
        VLOG_D("ffmpeg pid=%d 已终止", (int)vctx_.pid);
        vctx_.pid = -1;
    }
    if (renderThread_.joinable()) renderThread_.join();
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        if (vctx_.fp) { fclose(vctx_.fp); vctx_.fp = nullptr; }
    }
    stopAudioPlayer();
    if (closeFramebuffer) closeFb();
}

void VideoBridge::stopVideoInternal() {
    stopVideoPipeline(true);
    VLOG_I("视频已停止");
}

bool VideoBridge::restartVideoAtCurrentPosition(bool preservePauseState) {
    if (!renderRunning_.load() || videoPath_.empty()) return false;

    const bool wasPaused = renderPaused_.load();
    const int64_t posMs = currentPlaybackPositionMs();
    const double sec = posMs / 1000.0;

    stopVideoPipeline(false);
    if (!openFb()) return false;
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        recalcVideoRectLocked();
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    if (!startCombinedProcess(videoPath_, sec)) return false;
    usleep(100000);
    startAudioPlayer();

    tSeekBase_ = posMs;
    tStart_ = nowMs();
    tPausedAcc_ = 0;
    tPauseAt_ = 0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);

    if (preservePauseState && wasPaused) {
        renderPaused_.store(true);
        tPauseAt_ = nowMs();
        if (vctx_.pid > 0) kill(vctx_.pid, SIGSTOP);
        if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
    }
    return true;
}

bool VideoBridge::restartAudioAtCurrentPosition(bool preservePauseState) {
    if (actx_.pid <= 0 || actx_.url.empty()) return false;

    const bool wasPaused = actx_.paused;
    const int64_t posMs = currentStandaloneAudioPositionMs();
    const double sec = posMs / 1000.0;
    const std::string path = actx_.url;
    const std::string dev = getAlsaDevice();
    const int64_t durationMs = actx_.durationMs;

    stopAudioInternal();

    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("restartAudioAtCurrentPosition fork: %s", strerror(errno));
        return false;
    }

    if (pid == 0) {
        arm_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO);
        close(STDOUT_FILENO);
        int lfd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY|O_CREAT|O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        char ssArg[32] = {0};
        if (sec > 0.0) snprintf(ssArg, sizeof(ssArg), "%.3f", sec);

        std::string cmd = "ffmpeg -nostdin -hide_banner -loglevel error ";
        if (ssArg[0]) {
            cmd += "-ss ";
            cmd += ssArg;
            cmd += " ";
        }
        cmd += "-i '";
        cmd += path;
        std::string filter = "aresample=48000";
        if (audioPlaybackRate_ != 1.0) {
            double r = audioPlaybackRate_;
            while (r > 2.0)  { filter += ",atempo=2.0"; r /= 2.0; }
            while (r < 0.5)  { filter += ",atempo=0.5"; r /= 0.5; }
            if (r != 1.0)    { char b[32]; snprintf(b,sizeof(b),",atempo=%.3f",r); filter += b; }
        }
        cmd += "' -vn -af " + filter + " -c:a pcm_s16le -f s16le -ar 48000 -ac 2 -"
               " 2>>/userdata/applog/loli_s6_dev.txt"
               " | aplay -q -f S16_LE -r 48000 -c 2 -D '";
        cmd += dev;
        cmd += "' -";
        execlp("sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        _exit(1);
    }

    actx_.pid = pid;
    actx_.paused = false;
    actx_.seekMs = posMs;
    actx_.startMs = nowMs();
    actx_.pauseAcc = 0;
    actx_.pauseAt = 0;
    actx_.url = path;
    actx_.outputDevice = dev;
    actx_.durationMs = durationMs;
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    if (preservePauseState && wasPaused) {
        kill(-actx_.pid, SIGSTOP);
        actx_.paused = true;
        actx_.pauseAt = nowMs();
    }

    VLOG_I("独立音频已按当前位置重启 pos=%lldms dev=%s paused=%d",
           (long long)posMs, dev.c_str(), preservePauseState && wasPaused ? 1 : 0);
    return true;
}

// ============================================================
//  本地代理 — curl 宏（与 Fetch.cpp 一致，通过 CurlRuntime 动态调用）
// ============================================================
#ifdef curl_easy_setopt
#undef curl_easy_setopt
#endif
#ifdef curl_easy_getinfo
#undef curl_easy_getinfo
#endif
#define curl_easy_init CurlRuntime::Instance().EasyInit
#define curl_easy_cleanup CurlRuntime::Instance().EasyCleanup
#define curl_easy_perform CurlRuntime::Instance().EasyPerform
#define curl_easy_strerror CurlRuntime::Instance().EasyStrerror
#define curl_easy_setopt CurlRuntime::Instance().EasySetopt
#define curl_easy_getinfo CurlRuntime::Instance().EasyGetinfo
#define curl_slist_append CurlRuntime::Instance().SlistAppend
#define curl_slist_free_all CurlRuntime::Instance().SlistFreeAll

// ============================================================
//  本地代理工具函数
// ============================================================
static std::string trimString(const std::string& value) {
    size_t start = 0;
    while (start < value.size() && std::isspace(static_cast<unsigned char>(value[start]))) start++;
    size_t end = value.size();
    while (end > start && std::isspace(static_cast<unsigned char>(value[end - 1]))) end--;
    return value.substr(start, end - start);
}

static std::string toLowerString(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

static std::string urlEncodePath(const std::string& value) {
    std::ostringstream encoded;
    for (unsigned char c : value) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
            c == '/' || c == '-' || c == '_' || c == '.') {
            encoded << c;
        } else {
            char buf[4];
            std::snprintf(buf, sizeof(buf), "%02X", c);
            encoded << '%' << buf;
        }
    }
    return encoded.str();
}

static bool sendAllToSocket(int fd, const char* data, size_t length) {
    size_t sent = 0;
    while (sent < length) {
        const ssize_t written = send(fd, data + sent, length - sent, 0);
        if (written <= 0) return false;
        sent += static_cast<size_t>(written);
    }
    return true;
}

static bool sendAllToSocket(int fd, const std::string& data) {
    return sendAllToSocket(fd, data.data(), data.size());
}

static std::string buildSimpleHttpResponse(
    const std::string& status,
    const std::string& contentType,
    const std::string& body) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << body.size() << "\r\n";
    response << "Connection: close\r\n\r\n";
    response << body;
    return response.str();
}

static std::string getProxyServerBaseUrl(int port) {
    return std::string("http://127.0.0.1:") + std::to_string(port);
}

static std::string proxyPathToToken(const std::string& requestPath) {
    const std::string path = requestPath.substr(0, requestPath.find('?'));
    const std::string prefix = "/__video_proxy__/";
    if (path.rfind(prefix, 0) != 0) return "";
    return path.substr(prefix.size());
}

struct ProxyHeaderState {
    int clientFd = -1;
    bool headOnly = false;
    bool sendFailed = false;
    bool sentResponseHeaders = false;
    std::string currentStatusLine;
    std::vector<std::string> currentHeaders;
    std::string finalStatusLine;
    std::vector<std::string> finalHeaders;
};

static void resetProxyResponseState(ProxyHeaderState& state) {
    state.currentStatusLine.clear();
    state.currentHeaders.clear();
    state.finalStatusLine.clear();
    state.finalHeaders.clear();
}

static bool isRetryableProxyError(CURLcode code) {
    switch (code) {
        case CURLE_COULDNT_RESOLVE_PROXY:
        case CURLE_COULDNT_RESOLVE_HOST:
        case CURLE_COULDNT_CONNECT:
        case CURLE_OPERATION_TIMEDOUT:
        case CURLE_SEND_ERROR:
        case CURLE_RECV_ERROR:
        case CURLE_GOT_NOTHING:
        case CURLE_PARTIAL_FILE:
        case CURLE_HTTP2:
        case CURLE_HTTP2_STREAM:
            return true;
        default:
            return false;
    }
}

static std::string normalizeStatusLine(const std::string& rawStatusLine, long fallbackStatusCode) {
    std::string line = trimString(rawStatusLine);
    if (!line.empty() && line.rfind("HTTP/", 0) == 0) {
        size_t pos = line.find(' ');
        if (pos != std::string::npos && pos + 1 < line.size()) return line.substr(pos + 1);
    }
    if (fallbackStatusCode == 206) return "206 Partial Content";
    if (fallbackStatusCode == 404) return "404 Not Found";
    if (fallbackStatusCode == 416) return "416 Range Not Satisfiable";
    if (fallbackStatusCode >= 400) return std::to_string(fallbackStatusCode) + " Upstream Error";
    return std::to_string(fallbackStatusCode > 0 ? fallbackStatusCode : 200) + " OK";
}

static bool sendProxyResponseHeaders(ProxyHeaderState* state, long statusCode) {
    if (!state || state->sendFailed || state->sentResponseHeaders) return !state || !state->sendFailed;

    std::ostringstream response;
    response << "HTTP/1.1 " << normalizeStatusLine(state->finalStatusLine, statusCode) << "\r\n";
    bool hasContentLength = false;
    bool hasContentType = false;

    for (size_t i = 0; i < state->finalHeaders.size(); i++) {
        std::string headerLine = trimString(state->finalHeaders[i]);
        if (headerLine.empty()) continue;
        size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        std::string key = toLowerString(trimString(headerLine.substr(0, colonPos)));
        if (key == "transfer-encoding" || key == "connection" || key == "content-encoding") continue;
        if (key == "content-length") hasContentLength = true;
        if (key == "content-type") hasContentType = true;
        response << headerLine << "\r\n";
    }

    if (!hasContentType) response << "Content-Type: application/octet-stream\r\n";
    if (!hasContentLength && state->headOnly) response << "Content-Length: 0\r\n";
    response << "Connection: close\r\n\r\n";

    if (!sendAllToSocket(state->clientFd, response.str())) {
        state->sendFailed = true;
        return false;
    }
    state->sentResponseHeaders = true;
    return true;
}

static size_t proxyHeaderCallback(char* buffer, size_t size, size_t nitems, void* userdata) {
    ProxyHeaderState* state = static_cast<ProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nitems;
    std::string line(buffer, total);
    std::string trimmed = trimString(line);

    if (trimmed.rfind("HTTP/", 0) == 0) {
        state->currentStatusLine = trimmed;
        state->currentHeaders.clear();
    } else if (trimmed.empty()) {
        if (!state->currentStatusLine.empty()) {
            state->finalStatusLine = state->currentStatusLine;
            state->finalHeaders = state->currentHeaders;
        }
    } else {
        state->currentHeaders.push_back(trimmed);
    }
    return total;
}

static size_t proxyWriteCallback(char* contents, size_t size, size_t nmemb, void* userdata) {
    ProxyHeaderState* state = static_cast<ProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nmemb;
    if (!state->sentResponseHeaders) {
        if (!sendProxyResponseHeaders(state, 200)) return 0;
    }
    if (!sendAllToSocket(state->clientFd, contents, total)) {
        state->sendFailed = true;
        return 0;
    }
    return total;
}

static void handleProxyClient(int clientFd, VideoBridge* bridge) {
    if (!bridge) { close(clientFd); return; }

    std::string rawRequest;
    char buffer[4096];
    while (rawRequest.find("\r\n\r\n") == std::string::npos &&
           rawRequest.find("\n\n") == std::string::npos &&
           rawRequest.size() < 65536) {
        const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
        if (bytesRead <= 0) break;
        rawRequest.append(buffer, static_cast<size_t>(bytesRead));
    }
    if (rawRequest.empty()) { close(clientFd); return; }

    size_t headerEnd = rawRequest.find("\r\n\r\n");
    size_t headerSize = 4;
    if (headerEnd == std::string::npos) {
        headerEnd = rawRequest.find("\n\n");
        headerSize = 2;
    }
    if (headerEnd == std::string::npos) { close(clientFd); return; }

    std::istringstream requestStream(rawRequest.substr(0, headerEnd + headerSize));
    std::string requestLine;
    std::getline(requestStream, requestLine);
    if (!requestLine.empty() && requestLine.back() == '\r') requestLine.pop_back();

    std::istringstream lineStream(requestLine);
    std::string method;
    std::string requestPath;
    std::string version;
    lineStream >> method >> requestPath >> version;
    const bool headOnly = (method == "HEAD");
    if ((method != "GET" && method != "HEAD") || requestPath.empty()) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("405 Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed"));
        close(clientFd);
        return;
    }

    std::map<std::string, std::string> headers;
    std::string headerLine;
    while (std::getline(requestStream, headerLine)) {
        if (!headerLine.empty() && headerLine.back() == '\r') headerLine.pop_back();
        if (headerLine.empty()) break;
        const size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        headers[toLowerString(trimString(headerLine.substr(0, colonPos)))] = trimString(headerLine.substr(colonPos + 1));
    }

    if (requestPath == "/__ping__") {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("200 OK", "text/plain; charset=utf-8", "pong"));
        close(clientFd);
        return;
    }

    const std::string token = proxyPathToToken(requestPath);
    VideoBridge::ProxyTarget target;
    if (token.empty() || !bridge->getProxyTarget(token, target)) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found"));
        close(clientFd);
        return;
    }

    struct curl_slist* headerList = nullptr;
    for (size_t i = 0; i < target.headers.size(); i++) {
        headerList = curl_slist_append(headerList, target.headers[i].c_str());
    }
    headerList = curl_slist_append(headerList, "Accept-Encoding: identity");
    std::map<std::string, std::string>::const_iterator rangeIter = headers.find("range");
    if (rangeIter != headers.end() && !rangeIter->second.empty()) {
        headerList = curl_slist_append(headerList, ("Range: " + rangeIter->second).c_str());
    }

    ProxyHeaderState state;
    state.clientFd = clientFd;
    state.headOnly = headOnly;

    CURLcode result = CURLE_FAILED_INIT;
    long statusCode = 0;
    std::string errorDetail = "curl init failed";

    for (int attempt = 1; attempt <= 2; ++attempt) {
        CURL* curl = curl_easy_init();
        if (!curl) break;

        resetProxyResponseState(state);
        char errorBuffer[CURL_ERROR_SIZE] = {0};
        curl_easy_setopt(curl, CURLOPT_URL, target.url.c_str());
        curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 10L);
        curl_easy_setopt(curl, CURLOPT_TIMEOUT, 0L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_LIMIT, 1L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_TIME, 30L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPALIVE, 1L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPIDLE, 30L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPINTVL, 15L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_ERRORBUFFER, errorBuffer);
        curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, proxyHeaderCallback);
        curl_easy_setopt(curl, CURLOPT_HEADERDATA, &state);
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, proxyWriteCallback);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, &state);
        if (headOnly) curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);
        if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
        if (attempt == 2) {
            curl_easy_setopt(curl, CURLOPT_HTTP_VERSION, CURL_HTTP_VERSION_1_1);
            curl_easy_setopt(curl, CURLOPT_FRESH_CONNECT, 1L);
        }

        result = curl_easy_perform(curl);
        statusCode = 0;
        double connectTime = 0.0;
        double startTransferTime = 0.0;
        double totalTime = 0.0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);
        curl_easy_getinfo(curl, CURLINFO_CONNECT_TIME, &connectTime);
        curl_easy_getinfo(curl, CURLINFO_STARTTRANSFER_TIME, &startTransferTime);
        curl_easy_getinfo(curl, CURLINFO_TOTAL_TIME, &totalTime);
        errorDetail = errorBuffer[0] ? errorBuffer : curl_easy_strerror(result);

        LOG_I("[Video Proxy] token=%s method=%s attempt=%d curl=%d error=%s http=%ld headers=%d sendFailed=%d connect=%.3f ttfb=%.3f total=%.3f",
              token.c_str(), method.c_str(), attempt, static_cast<int>(result), errorDetail.c_str(),
              statusCode, state.sentResponseHeaders ? 1 : 0, state.sendFailed ? 1 : 0,
              connectTime, startTransferTime, totalTime);

        curl_easy_cleanup(curl);

        const bool canRetry = attempt == 1 && result != CURLE_OK &&
                              isRetryableProxyError(result) &&
                              !state.sentResponseHeaders && !state.sendFailed;
        if (!canRetry) break;
        std::this_thread::sleep_for(std::chrono::milliseconds(200));
    }

    if (result != CURLE_OK && !state.sentResponseHeaders && !state.sendFailed) {
        std::string body = std::string("proxy error: ") + errorDetail;
        sendAllToSocket(clientFd, buildSimpleHttpResponse("502 Bad Gateway", "text/plain; charset=utf-8", body));
    } else if (!state.sentResponseHeaders && !state.sendFailed) {
        sendProxyResponseHeaders(&state, statusCode);
    }

    if (headerList) curl_slist_free_all(headerList);
    close(clientFd);
}

static void runProxyServerLoop(int serverFd, VideoBridge* bridge, std::atomic<bool>& runningFlag) {
    while (runningFlag.load()) {
        fd_set readfds;
        FD_ZERO(&readfds);
        FD_SET(serverFd, &readfds);
        struct timeval tv;
        tv.tv_sec = 0;
        tv.tv_usec = 500000;
        int ret = select(serverFd + 1, &readfds, nullptr, nullptr, &tv);
        if (ret <= 0) {
            if (!runningFlag.load()) break;
            continue;
        }

        sockaddr_in clientAddr;
        socklen_t clientLen = sizeof(clientAddr);
        int clientFd = accept(serverFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
        if (clientFd < 0) continue;

        if (bridge) bridge->onProxyClientStart();
        std::thread([clientFd, bridge]() {
            handleProxyClient(clientFd, bridge);
            if (bridge) bridge->onProxyClientFinish();
        }).detach();
    }
}

// ============================================================
//  构造 / 析构
// ============================================================
VideoBridge::VideoBridge() {
    loli_log_init();
    VLOG_I("VideoBridge 构造开始");

    // 首次扫描声卡
    audioSnapshot_ = audioOutputMgr_.Scan();
    VLOG_I("声卡扫描: %zu 个设备, preferred=%s [%s]",
           audioSnapshot_.outputs.size(),
           audioSnapshot_.preferred.label.c_str(),
           audioSnapshot_.preferred.name.c_str());

    // 从文件读取手动指定的设备名
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "r");
    if (f) {
        char buf[256] = {0};
        if (fgets(buf, sizeof(buf), f)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) {
                manualOutputName_ = buf;
                // 同时设置 preferred（如果手动设备存在于列表中）
                for (const auto& out : audioSnapshot_.outputs) {
                    if (out.name == manualOutputName_) {
                        audioSnapshot_.preferred = out;
                        break;
                    }
                }
            }
        }
        fclose(f);
    }
    VLOG_I("VideoBridge 构造完成，音频设备=%s",
           getAlsaDevice().c_str());
    {
        std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
        g_videoBridgeRegistry.insert(this);
    }
    startMediaKeyMonitor();
}

VideoBridge::~VideoBridge() {
    VLOG_D("VideoBridge 析构");
    stopVideoInternal();
    cleanupRecord();
    stopAudioInternal();
    stopProxyServer();
    stopMediaKeyMonitor();
    std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
    g_videoBridgeRegistry.erase(this);
}

// ============================================================
//  play(path, lx, ly, lw, lh)
// ============================================================
void VideoBridge::play(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        JS_ThrowTypeError(ctx, "play: 需要路径"); return;
    }
    const char* pc = JS_ToCString(ctx, info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string path = pc;
    JS_FreeCString(ctx, pc);

    // 强制自动布局：完全忽略前端传入的手动尺寸
    int lx = 0, ly = 0, lw = 0, lh = 0;
    autoLayout_ = true;
    VLOG_I("play: \"%s\" (强制自动布局，忽略手动尺寸)", path.c_str());

    stopVideoInternal();
    videoPath_ = path;
    tDuration_ = probeDurationMs(path);

    // 探测源是否包含音频流
    {
        char cmd[2048];
        snprintf(cmd, sizeof(cmd),
            "ffprobe -v quiet -select_streams a -show_entries stream=codec_type -of csv=p=0 \"%s\" 2>/dev/null",
            path.c_str());
        FILE* afp = popen(cmd, "r");
        bool hasAudio = false;
        if (afp) {
            char abuf[32] = {0};
            if (fgets(abuf, sizeof(abuf), afp)) {
                hasAudio = (strstr(abuf, "audio") != nullptr);
            }
            pclose(afp);
        }
        VLOG_I("音频流探测: %s", hasAudio ? "有音频流" : (isHttpUrl(path) ? "网络流(跳过探测)" : "无音频流(纯视频)"));
    }

    if (!openFb()) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        vctx_.lx = lx;
        vctx_.ly = ly;
        vctx_.lw = lw;
        vctx_.lh = lh;
        recalcVideoRectLocked();
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    VLOG_I("物理坐标: (%d,%d,%d,%d)", vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);

    if (vctx_.pw <= 0 || vctx_.ph <= 0) {
        VLOG_E("物理尺寸无效 pw=%d ph=%d", vctx_.pw, vctx_.ph);
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }

    // 先创建 FIFO（让 ffmpeg 可以开始写），再启动播放器进程读
    // 但 FIFO open 会阻塞直到两端都打开，所以先 fork ffmpeg，再 fork aplay
    // 通过非阻塞方式处理：先创建 FIFO，ffmpeg 异步写，aplay 异步读
    if (!startCombinedProcess(path, 0.0)) {
        closeFb(); info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }

    // 稍等 ffmpeg 启动后再启动播放器（避免 FIFO 两端时序问题）
    usleep(100000);  // 100ms
    startAudioPlayer();

    tStart_=nowMs(); tPausedAcc_=0; tPauseAt_=0; tSeekBase_=0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);

    VLOG_I("play 成功 时长=%lldms 静音=%d", (long long)tDuration_, videoMuted_);

    // 记录当前系统音量状态，便于排查无声问题
    {
        FILE* vfp = popen("amixer -M sget 'Speaker' 2>/dev/null || amixer -M sget 'Master' 2>/dev/null || amixer -M sget 'Headphone' 2>/dev/null", "r");
        if (vfp) {
            char vbuf[256] = {0};
            if (fgets(vbuf, sizeof(vbuf), vfp)) {
                size_t vlen = strlen(vbuf);
                while (vlen > 0 && (vbuf[vlen-1] == '\n' || vbuf[vlen-1] == '\r')) vbuf[--vlen] = '\0';
                VLOG_I("amixer 音量: %s", vbuf);
            }
            pclose(vfp);
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// ============================================================
//  pause / resume / stop
// ============================================================
void VideoBridge::pause(JQUTIL_NS::JQFunctionInfo& info) {
    if (!renderRunning_.load()) return;
    renderPaused_.store(true);
    tPauseAt_ = nowMs();
    // 同时暂停 ffmpeg（SIGSTOP）保持音视频同步暂停
    if (vctx_.pid  > 0) kill(vctx_.pid,  SIGSTOP);
    if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
    VLOG_I("pause");
}

void VideoBridge::resume(JQUTIL_NS::JQFunctionInfo& info) {
    if (!renderRunning_.load()) return;
    if (!videoMuted_ && !vctx_.audioDevice.empty()) {
        const std::string nextDev = getAlsaDevice();
        if (nextDev != vctx_.audioDevice) {
            VLOG_I("resume: 输出设备变化 %s -> %s，按当前位置重启视频播放",
                   vctx_.audioDevice.c_str(), nextDev.c_str());
            restartVideoAtCurrentPosition(false);
            return;
        }
    }
    if (tPauseAt_ > 0) { tPausedAcc_ += nowMs()-tPauseAt_; tPauseAt_=0; }
    if (vctx_.pid  > 0) kill(vctx_.pid,  SIGCONT);
    if (vctx_.apid > 0) kill(vctx_.apid, SIGCONT);
    renderPaused_.store(false);
    VLOG_I("resume");
}

void VideoBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    VLOG_I("stop");
    stopVideoInternal();
}

// ============================================================
//  seek(ms) — 重启 ffmpeg 从精确位置开始，音视频同步
// ============================================================
void VideoBridge::seek(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int32_t ms = 0; JS_ToInt32(ctx, &ms, info[0]);
    if (ms < 0) ms = 0;
    VLOG_I("seek(%dms)", ms);
    if (videoPath_.empty()) return;

    bool wasRunning = renderRunning_.load();
    stopVideoInternal();
    if (!wasRunning) return;

    double sec = ms / 1000.0;
    if (!openFb()) return;
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        recalcVideoRectLocked();
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    if (!startCombinedProcess(videoPath_, sec)) { closeFb(); return; }
    usleep(100000);
    startAudioPlayer();

    tSeekBase_=ms; tStart_=nowMs(); tPausedAcc_=0; tPauseAt_=0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);
    VLOG_I("seek(%dms) 完成", ms);
}

// ============================================================
//  设备变化检测（getInfo 调用频率约 1~2 秒/次，顺便扫描）
// ============================================================
void VideoBridge::CheckAudioOutputChange() {
    AudioOutputSnapshot next = audioOutputMgr_.Scan();
    if (next.signature == audioSnapshot_.signature) return;

    VLOG_I("声卡变化: %s → %s",
           audioSnapshot_.preferred.label.c_str(),
           next.preferred.label.c_str());

    audioSnapshot_ = next;

    // 设备变化 → 自动暂停视频播放
    if (renderRunning_.load() && !renderPaused_.load()) {
        renderPaused_.store(true);
        tPauseAt_ = nowMs();
        if (vctx_.pid  > 0) kill(vctx_.pid,  SIGSTOP);
        if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
        VLOG_I("声卡变化，视频播放已暂停");
    }

    // 设备变化 → 自动暂停独立音频播放
    if (actx_.pid > 0 && !actx_.paused) {
        // 独立音频是 shell + ffmpeg + aplay 的进程组，必须暂停整个进程组
        kill(-actx_.pid, SIGSTOP);
        actx_.paused = true;
        actx_.pauseAt = nowMs();
        VLOG_I("声卡变化，音频播放已暂停");
    }
}

// ============================================================
//  getInfo → {position, duration}
// ============================================================
void VideoBridge::getInfo(JQUTIL_NS::JQFunctionInfo& info) {
    // 每次前端轮询时顺便检测设备变化
    CheckAudioOutputChange();

    JSContext* ctx = info.GetContext();
    int64_t pos = 0;
    if (renderRunning_.load()) {
        int64_t elapsed = nowMs() - tStart_;
        int64_t paused  = tPausedAcc_;
        if (tPauseAt_ > 0) paused += nowMs() - tPauseAt_;
        // 倍速下经过的实际内容时间 = elapsed * speed
        pos = tSeekBase_ + (int64_t)((elapsed - paused) * playbackSpeed_);
        if (pos < 0) pos = 0;
        if (tDuration_ > 0 && pos > tDuration_) pos = tDuration_;
    }
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration",  JS_NewInt64(ctx, tDuration_));
    info.GetReturnValue().Set(obj);
}

void VideoBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    const char* state = "none";
    const char* errorMsg = "";

    if (renderRunning_.load()) {
        if (renderPaused_.load())
            state = "paused";
        else
            state = "playing";
    }

    JS_SetPropertyStr(ctx, obj, "state",   JS_NewString(ctx, state));
    JS_SetPropertyStr(ctx, obj, "error",   JS_NewString(ctx, errorMsg));
    JS_SetPropertyStr(ctx, obj, "message", JS_NewString(ctx, ""));
    info.GetReturnValue().Set(obj);
}

// ============================================================
//  录音接口（arecord）
// ============================================================
void VideoBridge::cleanupRecord() {
    if (recPid_ > 0) {
        kill(recPid_, SIGINT);
        int st; waitpid(recPid_,&st,0);
        recPid_=-1; VLOG_D("录音进程已停止");
    }
    recording_=false; recStartMs_=0; recError_.clear();
}


// ── 自动检测可用的 ALSA 录音设备 ──────────────────────────────
static std::string detectRecordDevice() {
    // 方法1：直接尝试 hw:0,0（最常见）
    // 方法2：用 arecord -l 找有 Capture 能力的声卡
    FILE* fp = popen("arecord -l 2>/dev/null | grep -m1 'card' | awk '{print $2}' | tr -d ':'", "r");
    if (fp) {
        char buf[16] = {0};
        if (fgets(buf, sizeof(buf), fp)) {
            pclose(fp);
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) {
                std::string dev = "plughw:";
                dev += buf;
                dev += ",0";
                return dev;
            }
        } else { pclose(fp); }
    }
    return "plughw:0,0";
}

void VideoBridge::startRecord(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (recording_) cleanupRecord();
    if (info.Length() < 1) { JS_ThrowTypeError(ctx,"startRecord: 需要路径"); return; }
    const char* pc = JS_ToCString(ctx, info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    recPath_=pc; JS_FreeCString(ctx,pc);
    recRate_=44100;
    if (info.Length() >= 2) { int32_t r=44100; JS_ToInt32(ctx,&r,info[1]); if(r>=8000&&r<=96000) recRate_=r; }
    recTmp_=recPath_+".tmp.wav";
    VLOG_I("startRecord: 自动检测设备 rate=%d -> %s", recRate_, recTmp_.c_str());
    pid_t pid=fork();
    if (pid<0) { VLOG_E("录音fork: %s",strerror(errno)); info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    if (pid==0) {
        arm_child_parent_death_sig();
        char rs[16]; snprintf(rs,sizeof(rs),"%d",recRate_);
        // 自动检测录音设备（plughw 会自动处理格式转换）
        std::string recDev = detectRecordDevice();
        // 录音前取消麦克风静音（部分设备默认静音）
        system("amixer -q sset 'Mic' unmute 100% 2>/dev/null || true");
        system("amixer -q sset 'Capture' unmute 100% 2>/dev/null || true");
        system("amixer -q sset 'Mic Boost' 1 2>/dev/null || true");
        fprintf(stderr, "[Video] 录音设备: %s\n", recDev.c_str());
        execlp("arecord","arecord","-D",recDev.c_str(),"-f","S16_LE","-r",rs,"-c","2",recTmp_.c_str(),(char*)nullptr);
        _exit(1);
    }
    recPid_=pid; recording_=true; recStartMs_=nowMs(); recError_.clear();
    VLOG_I("录音开始 pid=%d", (int)recPid_);
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::stopRecord(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (!recording_||recPid_<=0) { info.GetReturnValue().Set(JS_NewString(ctx,"")); return; }
    kill(recPid_,SIGINT); int st; waitpid(recPid_,&st,0); recPid_=-1; recording_=false;
    FILE* chk=fopen(recTmp_.c_str(),"r");
    if (!chk) { VLOG_E("临时文件不存在: %s",recTmp_.c_str()); info.GetReturnValue().Set(JS_NewString(ctx,"")); return; }
    fclose(chk);
    char cmd[2048]; int ret;
    snprintf(cmd,sizeof(cmd),"ffmpeg -y -i \"%s\" -ac 1 -ar %d \"%s\" 2>>/userdata/applog/loli_s6_dev.txt",
             recTmp_.c_str(),recRate_,recPath_.c_str());
    ret=system(cmd);
    if (ret!=0) { char cmd2[2048]; snprintf(cmd2,sizeof(cmd2),"cp \"%s\" \"%s\"",recTmp_.c_str(),recPath_.c_str()); system(cmd2); }
    unlink(recTmp_.c_str());
    VLOG_I("录音完成: %s", recPath_.c_str());
    info.GetReturnValue().Set(JS_NewString(ctx,recPath_.c_str()));
}

void VideoBridge::getRecordInfo(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (recording_&&recPid_>0) { int st; if(waitpid(recPid_,&st,WNOHANG)!=0){recording_=false;recPid_=-1;} }
    JSValue obj = JS_NewObject(ctx);
    bool rec = recording_;
    int64_t elapsed = 0;
    if (recStartMs_ > 0 && rec)
        elapsed = nowMs() - recStartMs_;
    JS_SetPropertyStr(ctx, obj, "recording",  JS_NewBool(ctx, rec));
    JS_SetPropertyStr(ctx, obj, "file",       JS_NewString(ctx, recPath_.c_str()));
    JS_SetPropertyStr(ctx, obj, "elapsedMs",  JS_NewInt64(ctx, elapsed));
    JS_SetPropertyStr(ctx, obj, "error",      JS_NewString(ctx, recError_.c_str()));
    info.GetReturnValue().Set(obj);
}

// ============================================================
//  独立音频播放接口（用于音乐，不走 FIFO，直接 ffmpeg→ALSA）
// ============================================================

// 读取进程组（sh/ffmpeg/aplay）累计 CPU 时间（毫秒）。
// 用于区分两种“超过时长”的情形：
//  - 系统高负载导致解码变慢：进程组仍在消耗 CPU，绝不能杀；
//  - aplay 卡死在 snd_pcm_drain：ffmpeg 已退出、进程组 CPU 长时间零增长，可兜底杀掉。
static long long readAudioProcessGroupCpuMs(pid_t pgid) {
    DIR* dir = opendir("/proc");
    if (!dir) return -1;
    long long ticks = 0;
    struct dirent* de;
    while ((de = readdir(dir)) != nullptr) {
        if (de->d_name[0] < '0' || de->d_name[0] > '9') continue;
        // d_name 最长 255 字节，需留足空间避免 -Wformat-truncation 截断
        char p[320];
        snprintf(p, sizeof(p), "/proc/%s/stat", de->d_name);
        FILE* f = fopen(p, "r");
        if (!f) continue;
        char line[1024];
        if (fgets(line, sizeof(line), f)) {
            // comm 可能包含空格/括号，跳到最后一个 ')' 之后再解析
            char* rp = strrchr(line, ')');
            if (rp) {
                // ')' 后字段：state ppid pgrp session tty_nr tpgid flags minflt cminflt majflt cmajflt utime stime
                unsigned long fld[13];
                int nf = 0;
                char* tok = strtok(rp + 2, " ");
                while (tok && nf < 13) {
                    fld[nf++] = strtoul(tok, nullptr, 10);
                    tok = strtok(nullptr, " ");
                }
                if (nf >= 13 && (long)fld[2] == (long)pgid) {
                    ticks += (long long)fld[11] + (long long)fld[12];
                }
            }
        }
        fclose(f);
    }
    closedir(dir);
    static long long clkTck = sysconf(_SC_CLK_TCK);
    if (clkTck <= 0) clkTck = 100;
    return ticks * 1000 / clkTck;
}

void VideoBridge::audioMonitorFn() {
    // 本地文件时长未知时在后台线程异步探测（避免在 JS 线程同步 popen 阻塞 UI）
    if (actx_.durationMs <= 0 && !actx_.url.empty() && !isHttpUrl(actx_.url)) {
        std::string probePath = actx_.url;
        int64_t probed = probeDurationMs(probePath);
        if (probed > 0 && actx_.pid > 0 && actx_.url == probePath && actx_.durationMs <= 0) {
            actx_.durationMs = probed;
            VLOG_I("异步探测到音频时长 %lldms", (long long)probed);
        }
    }

    long long lastGrpCpuMs = -1;
    int cpuStallTicks = 0;

    while (audioMonRunning_.load()) {
        usleep(300000);
        if (actx_.pid <= 0) { lastGrpCpuMs = -1; cpuStallTicks = 0; continue; }

        // 方式1：进程退出检测（正常结束的主判定）
        int st;
        if (waitpid(actx_.pid,&st,WNOHANG)>0) {
            VLOG_I("音频进程 pid=%d 自然结束",(int)actx_.pid);
            actx_.pid=-1; actx_.paused=false;
            lastGrpCpuMs = -1; cpuStallTicks = 0;
            continue;
        }

        // 方式2：aplay 卡死兜底（sh/aplay 可能因 snd_pcm_drain 阻塞而不退出）。
        // 旧实现仅凭墙钟进度超过时长 +1s 就杀进程：系统高负载（如 WebSocket
        // 重连风暴抢占 CPU）时墙钟会大幅超前于实际播放进度，导致正在播放的音乐
        // 被误杀、前端播放器状态被重置。现在要求同时满足：
        //   a) 墙钟进度超过时长 + max(15s, 时长的10%)，留足负载滞后余量；
        //   b) 进程组连续 ~3s CPU 零增长，确认 ffmpeg 已退出、aplay 真卡死。
        if (actx_.durationMs > 0 && !actx_.paused) {
            long long grpCpuMs = readAudioProcessGroupCpuMs(actx_.pid);
            if (lastGrpCpuMs >= 0 && grpCpuMs >= 0 && grpCpuMs - lastGrpCpuMs >= 10) {
                cpuStallTicks = 0;
            } else {
                cpuStallTicks += 1;
            }
            lastGrpCpuMs = grpCpuMs;

            int64_t elapsed = nowMs() - actx_.startMs - actx_.pauseAcc;
            if (actx_.pauseAt > 0) elapsed -= (nowMs() - actx_.pauseAt);
            int64_t posMs = actx_.seekMs + elapsed;
            int64_t margin = actx_.durationMs / 10;
            if (margin < 15000) margin = 15000;
            if (posMs >= actx_.durationMs + margin && cpuStallTicks >= 10) {
                VLOG_I("音频播放超时且进程组 CPU 停滞 pos=%lldms dur=%lldms，判定卡死结束",
                       (long long)posMs, (long long)actx_.durationMs);
                kill(-actx_.pid, SIGKILL);
                waitpid(actx_.pid, nullptr, 0);
                actx_.pid=-1; actx_.paused=false;
                lastGrpCpuMs = -1; cpuStallTicks = 0;
            }
        }
    }
}

void VideoBridge::stopAudioInternal() {
    audioMonRunning_.store(false);
    if (audioMonThread_.joinable()) audioMonThread_.join();
    if (actx_.pid>0) {
        kill(-actx_.pid,SIGKILL); waitpid(actx_.pid,nullptr,0);
        VLOG_D("独立音频 pid=%d 已停止",(int)actx_.pid);
        actx_.pid=-1;
    }
    actx_.paused=false;
    actx_.seekMs=0;
    actx_.durationMs=0;
    actx_.startMs=0;
    actx_.pauseAcc=0;
    actx_.pauseAt=0;
    actx_.url.clear();
    actx_.outputDevice.clear();
}

void VideoBridge::playAudio(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) { JS_ThrowTypeError(ctx,"playAudio: 需要路径"); return; }
    const char* pc=JS_ToCString(ctx,info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    std::string path=pc; JS_FreeCString(ctx,pc);
    VLOG_I("playAudio: %s", path.c_str());
    stopAudioInternal();
    std::string dev=getAlsaDevice();
    // 优先用前端传入的时长；未知时长交给 audioMonitorFn 在后台线程
    // 异步 ffprobe 并回填，避免在 JS 线程同步 popen 阻塞 UI。
    int64_t durationMs = 0;
    if (info.Length() >= 2) { int64_t d=0; JS_ToInt64(ctx,&d,info[1]); if(d>0) durationMs=d; }
    pid_t pid=fork();
    if (pid<0) { VLOG_E("playAudio fork: %s",strerror(errno)); info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    if (pid==0) {
        arm_child_parent_death_sig();
        setsid(); close(STDIN_FILENO); close(STDOUT_FILENO);
        int lfd=open("/userdata/applog/loli_s6_dev.txt",O_WRONLY|O_CREAT|O_APPEND,0644);
        if (lfd>=0) { dup2(lfd,STDERR_FILENO); close(lfd); }
    // ffmpeg 解码 → 重采样到48kHz → atempo(不变调变速) → s16le → aplay 播放
    std::string filter = "aresample=48000";
    if (audioPlaybackRate_ != 1.0) {
        double r = audioPlaybackRate_;
        while (r > 2.0)  { filter += ",atempo=2.0"; r /= 2.0; }
        while (r < 0.5)  { filter += ",atempo=0.5"; r /= 0.5; }
        if (r != 1.0)    { char b[32]; snprintf(b,sizeof(b),",atempo=%.3f",r); filter += b; }
    }
        execlp("sh","sh","-c",
            (std::string("ffmpeg -nostdin -hide_banner -loglevel error -i '") + path +
             "' -vn -af " + filter + " -c:a pcm_s16le -f s16le -ar 48000 -ac 2 -"
             " 2>>/userdata/applog/loli_s6_dev.txt"
             " | aplay -q -f S16_LE -r 48000 -c 2 -D '" + dev + "' -").c_str(),
            (char*)nullptr);
        _exit(1);
    }
    actx_.pid=pid; actx_.paused=false;
    actx_.seekMs=0; actx_.durationMs=durationMs; actx_.startMs=nowMs(); actx_.pauseAcc=0; actx_.pauseAt=0;
    actx_.url=path; actx_.outputDevice=dev;
    audioMonRunning_.store(true);
    audioMonThread_=std::thread(&VideoBridge::audioMonitorFn,this);
    VLOG_I("playAudio 启动 pid=%d durationMs=%lld", (int)pid, (long long)durationMs);
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::pauseAudio(JQUTIL_NS::JQFunctionInfo& info) {
    if (actx_.pid>0&&!actx_.paused) { kill(-actx_.pid,SIGSTOP); actx_.paused=true; actx_.pauseAt=nowMs(); VLOG_D("pauseAudio pgid=%d",(int)actx_.pid); }
}
void VideoBridge::resumeAudio(JQUTIL_NS::JQFunctionInfo& info) {
    if (actx_.pid>0&&actx_.paused) {
        const std::string nextDev = getAlsaDevice();
        if (!actx_.outputDevice.empty() && !actx_.url.empty() && nextDev != actx_.outputDevice) {
            VLOG_I("resumeAudio: 输出设备变化 %s -> %s，按当前位置重启独立音频",
                   actx_.outputDevice.c_str(), nextDev.c_str());
            restartAudioAtCurrentPosition(false);
            return;
        }
        if (actx_.pauseAt>0) { actx_.pauseAcc+=nowMs()-actx_.pauseAt; actx_.pauseAt=0; }
        kill(-actx_.pid,SIGCONT); actx_.paused=false; VLOG_D("resumeAudio pgid=%d",(int)actx_.pid);
    }
}
void VideoBridge::stopAudio(JQUTIL_NS::JQFunctionInfo& info) { VLOG_I("stopAudio"); stopAudioInternal(); }

void VideoBridge::seekAudio(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    int32_t ms=0; JS_ToInt32(ctx,&ms,info[0]);
    actx_.seekMs=ms;
    VLOG_D("seekAudio(%dms) 已记录", ms);
}

void VideoBridge::getAudioInfo(JQUTIL_NS::JQFunctionInfo& info) {
    // 纯音频播放链也需要参与设备变化检测，否则 QQ 音乐/文件管理不会自动暂停
    CheckAudioOutputChange();

    JSContext* ctx=info.GetContext();
    bool playing=(actx_.pid>0&&!actx_.paused);
    bool paused=(actx_.pid>0&&actx_.paused);
    int64_t pos=0;
    if (actx_.pid>0) {
        int64_t elapsed=nowMs()-actx_.startMs;
        int64_t acc=actx_.pauseAcc;
        if (actx_.pauseAt>0) acc+=nowMs()-actx_.pauseAt;
        pos=actx_.seekMs+(elapsed-acc);
        if (pos<0) pos=0;
        if (actx_.durationMs > 0 && pos > actx_.durationMs) pos = actx_.durationMs;
    }
    JSValue obj=JS_NewObject(ctx);
    JS_SetPropertyStr(ctx,obj,"position",JS_NewInt64(ctx,pos));
    JS_SetPropertyStr(ctx,obj,"duration",JS_NewInt64(ctx,actx_.durationMs));
    JS_SetPropertyStr(ctx,obj,"playing",JS_NewBool(ctx,playing));
    JS_SetPropertyStr(ctx,obj,"paused",JS_NewBool(ctx,paused));
    info.GetReturnValue().Set(obj);
}

void VideoBridge::isAudioPlaying(JQUTIL_NS::JQFunctionInfo& info) {
    bool playing=(actx_.pid>0&&!actx_.paused);
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(),playing));
}

void VideoBridge::setAudioVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    double vol=1.0; JS_ToFloat64(ctx,&vol,info[0]);
    if (vol<0.0) vol=0.0;
    if (vol>2.0) vol=2.0;
    int pct=(int)(vol*100.0);
    char cmd[128];
    snprintf(cmd,sizeof(cmd),"amixer -q sset Master %d%% 2>>/userdata/applog/loli_s6_dev.txt",pct);
    if (system(cmd)!=0) VLOG_W("amixer 失败，音量可能未生效");
    else VLOG_I("音量设置 %.2f (%d%%)",vol,pct);
}

// ============================================================
//  setMuted — 静音/开声（实时效果）
// ============================================================
void VideoBridge::setMuted(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    bool mute=true;
    if (JS_IsBool(info[0])) mute=(bool)JS_ToBool(ctx,info[0]);
    else { int32_t v=1; JS_ToInt32(ctx,&v,info[0]); mute=(v!=0); }
    VLOG_I("setMuted: %s", mute?"静音":"出声");
    bool wasMuted = videoMuted_;
    if (videoMuted_ == mute) return;
    videoMuted_=mute;
    if (!renderRunning_.load() || videoPath_.empty()) return;

    auto stopConsumerPid = [](pid_t pid) {
        if (pid <= 0) return;
        VLOG_I("stopConsumerPid: killing pid=%d", (int)pid);
        kill(pid, SIGKILL);
        waitpid(pid, nullptr, 0);
        VLOG_I("stopConsumerPid: pid=%d 已回收", (int)pid);
    };

    // 已开声音频流 -> 切静音：只替换 FIFO 读端，避免重启视频链导致卡顿。
    if (!wasMuted && mute && vctx_.pid > 0) {
        pid_t oldPid = vctx_.apid;
        VLOG_I("setMuted: 开声→静音 oldPid=%d", (int)oldPid);
        pid_t newPid = spawnAudioConsumer(true, "");
        VLOG_I("setMuted: drain spawn newPid=%d", (int)newPid);
        if (newPid > 0) {
            vctx_.apid = newPid;
            vctx_.audioDevice = "__mute_drain__";
            usleep(30000);
            stopConsumerPid(oldPid);
            VLOG_I("setMuted: 已切到静音排水模式 old=%d new=%d", (int)oldPid, (int)newPid);
            return;
        }
    }

    // 已有静音排水进程 -> 切回开声：直接接回 aplay，不重启视频链。
    if (wasMuted && !mute && vctx_.pid > 0 && vctx_.apid > 0) {
        pid_t oldPid = vctx_.apid;
        std::string dev = getAlsaDevice();
        VLOG_I("setMuted: 开声 oldPid=%d dev='%s' isBT=%d",
               (int)oldPid, dev.c_str(), dev.compare(0, 9, "bluealsa:") == 0 ? 1 : 0);
        pid_t newPid = spawnAudioConsumer(false, dev);
        VLOG_I("setMuted: spawnAudioConsumer 返回 newPid=%d", (int)newPid);
        if (newPid > 0) {
            // 等 100ms 后检查新进程是否存活（蓝牙设备可能初始化失败）
            usleep(100000);
            int status = 0;
            pid_t ret = waitpid(newPid, &status, WNOHANG);
            VLOG_I("setMuted: waitpid(%d) ret=%d status=%d WIFEXITED=%d WEXITSTATUS=%d",
                   (int)newPid, (int)ret, status,
                   WIFEXITED(status) ? 1 : 0,
                   WIFEXITED(status) ? WEXITSTATUS(status) : -1);
            if (ret == newPid) {
                // aplay 已退出（初始化失败），保留旧 drain，回退到静音
                VLOG_W("setMuted: aplay 启动失败(dev=%s)，回退到静音排水", dev.c_str());
                videoMuted_ = true;
                return;
            }
            VLOG_I("setMuted: aplay 存活，杀旧 drain pid=%d", (int)oldPid);
            vctx_.apid = newPid;
            vctx_.audioDevice = dev;
            stopConsumerPid(oldPid);
            VLOG_I("setMuted: 已从静音排水模式恢复音频 old=%d new=%d dev=%s",
                   (int)oldPid, (int)newPid, dev.c_str());
            return;
        } else {
            VLOG_W("setMuted: spawnAudioConsumer 失败");
        }
    }

    // 兜底：正常情况下不应走到这里（ffmpeg 始终输出音频，drain/aplay 可热切换）
    VLOG_W("setMuted: drain/aplay 切换失败(vctx_.pid=%d vctx_.apid=%d)，尝试重启播放链",
           (int)vctx_.pid, (int)vctx_.apid);
    if (restartVideoAtCurrentPosition(true)) {
        VLOG_I("setMuted: 已按当前位置重启播放链 mute=%d", mute ? 1 : 0);
    }
}

// ============================================================
//  setSpeed — 倍速播放（音视频同步重启）
// ============================================================
void VideoBridge::setPlaybackRate(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    double rate=1.0; JS_ToFloat64(ctx,&rate,info[0]);
    if (rate<0.25) rate=0.25;
    if (rate>5.0) rate=5.0;
    VLOG_I("setPlaybackRate: %.2fx", rate);
    playbackSpeed_=rate;
    audioPlaybackRate_=rate;
    bool ok = true;
    // 视频倍速
    if (renderRunning_.load() && !videoPath_.empty()) {
        ok = restartVideoAtCurrentPosition(true);
        VLOG_I("setPlaybackRate(%.2fx) 视频已重启", rate);
    }
    // 独立音频倍速
    if (actx_.pid > 0 && !actx_.url.empty()) {
        bool wasPaused = actx_.paused;
        restartAudioAtCurrentPosition(wasPaused);
        VLOG_I("setPlaybackRate(%.2fx) 音频已重启", rate);
    }
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), ok));
}

// ============================================================
//  音频设备管理
// ============================================================
void VideoBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    VLOG_D("listAudioDevices: begin");

    // 每次查询时重新扫描，确保插拔后列表是最新的
    audioSnapshot_ = audioOutputMgr_.Scan();
    VLOG_D("listAudioDevices: scan done outputs=%zu", audioSnapshot_.outputs.size());

    JSValue arr = JS_NewArray(ctx);
    int idx = 0;
    const std::string current = getAlsaDevice();
    VLOG_D("listAudioDevices: current=%s", current.c_str());

    for (const auto& out : audioSnapshot_.outputs) {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, out.name.c_str()));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx,
            out.type == AudioOutputType::kBluetooth ? "bt" : "alsa"));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, out.label.c_str()));
        JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, out.name == current));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
    }

    // 兜底：如果列表为空
    if (idx == 0) {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, "default"));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "alsa"));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, "Default ALSA Output"));
        JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, true));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
    }

    VLOG_D("listAudioDevices: end idx=%d", idx);
    info.GetReturnValue().Set(arr);
}

void VideoBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    VLOG_I("setAudioOutput: begin");
    if (info.Length() < 1) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string name(p);
    JS_FreeCString(ctx, p);

    if (name == "auto" || name == "automatic") {
        // 恢复自动选择
        manualOutputName_.clear();
        audioOutputDevice_.clear();
        audioSnapshot_ = audioOutputMgr_.Scan();
    } else {
        manualOutputName_ = name;
        audioOutputDevice_ = name;
        // 立即更新 preferred
        for (const auto& out : audioSnapshot_.outputs) {
            if (out.name == name) {
                audioSnapshot_.preferred = out;
                break;
            }
        }
    }

    // 持久化到文件
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "w");
    if (f) { fprintf(f, "%s\n", manualOutputName_.c_str()); fclose(f); }

    VLOG_I("setAudioOutput: end device=%s", getAlsaDevice().c_str());
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void VideoBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    const std::string current = getAlsaDevice();
    VLOG_D("getAudioOutput: %s", current.c_str());
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), current.c_str()));
}


// ============================================================
//  setRotate(bool) — 横竖屏旋转控制
//  true  = 横屏模式：对视频帧应用 transpose=2（270°旋转）
//  false = 竖屏模式：不旋转，适合竖向内容（9:16等）
// ============================================================

// ============================================================
//  setAudioTrack(url) — 设置独立音轨（DASH分离流）
//  在 play() 之前调用，下次 play/seek 时生效
// ============================================================
void VideoBridge::setAudioTrack(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        // 无参数：清除独立音轨
        audioTrackUrl_.clear();
        VLOG_I("清除独立音轨");
        return;
    }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) return;
    audioTrackUrl_ = (strlen(p) > 0) ? std::string(p) : std::string();
    JS_FreeCString(ctx, p);
    VLOG_I("设置独立音轨: %s", audioTrackUrl_.empty() ? "(清除)" : audioTrackUrl_.c_str());
}

void VideoBridge::setRotate(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    bool rot = true;
    if (JS_IsBool(info[0])) rot = (bool)JS_ToBool(ctx, info[0]);
    else { int32_t v=1; JS_ToInt32(ctx,&v,info[0]); rot=(v!=0); }
    if (videoRotate_ == rot) return;
    VLOG_I("setRotate: %s", rot?"横屏(transpose=2)":"竖屏(无旋转)");
    videoRotate_ = rot;
    if (renderRunning_.load() && !videoPath_.empty()) {
        restartVideoAtCurrentPosition(true);
    }
}

void VideoBridge::setScaleMode(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    bool keep = true;
    if (JS_IsBool(info[0])) keep = (bool)JS_ToBool(ctx, info[0]);
    else { int32_t v = 1; JS_ToInt32(ctx, &v, info[0]); keep = (v != 0); }
    if (videoKeepAspect_ == keep) return;

    videoKeepAspect_ = keep;
    VLOG_I("setScaleMode: %s", keep ? "keep-aspect" : "stretch");

    if (renderRunning_.load() && !videoPath_.empty()) {
        restartVideoAtCurrentPosition(true);
    }
}

void VideoBridge::setLogLevel(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    int32_t lv=LOG_ERROR; JS_ToInt32(ctx,&lv,info[0]);
    loli_set_log_level((int)lv);
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::getLogLevel(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewInt32(info.GetContext(), loli_get_log_level()));
}

void VideoBridge::release(JQUTIL_NS::JQFunctionInfo& info) {
    VLOG_I("JS调用 Video.release() 释放资源");
    stopVideoInternal();
    cleanupRecord();
    stopAudioInternal();
    stopProxyServer();
    stopMediaKeyMonitor();
    info.GetReturnValue().Set(JS_UNDEFINED);
}

void VideoBridge::ForceReleaseAll() {
    std::vector<VideoBridge*> bridges;
    {
        std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
        bridges.assign(g_videoBridgeRegistry.begin(), g_videoBridgeRegistry.end());
    }
    for (VideoBridge* bridge : bridges) {
        if (!bridge) continue;
        bridge->stopVideoInternal();
        bridge->cleanupRecord();
        bridge->stopAudioInternal();
        bridge->stopProxyServer();
        bridge->stopMediaKeyMonitor();
    }
}

void VideoBridge::onProxyClientStart() {
    proxyClientCount.fetch_add(1);
}

void VideoBridge::onProxyClientFinish() {
    proxyClientCount.fetch_sub(1);
    std::lock_guard<std::mutex> lock(proxyClientMutex);
    proxyClientCv.notify_all();
}

void VideoBridge::waitForProxyClients() {
    std::unique_lock<std::mutex> lock(proxyClientMutex);
    proxyClientCv.wait(lock, [this]() {
        return proxyClientCount.load() <= 0;
    });
}


// ============================================================
//  本地代理 — 类方法
// ============================================================
bool VideoBridge::ensureProxyServer(const std::string& host, int port) {
    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        if (proxyServerRunning.load() && proxyServerReady.load() &&
            proxyServerHost == host && proxyServerPort == port) {
            return true;
        }
    }
    stopProxyServer();

    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) return false;

    int opt = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    sockaddr_in address;
    std::memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    if (inet_pton(AF_INET, host.c_str(), &address.sin_addr) != 1) {
        close(serverFd);
        return false;
    }
    address.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) < 0) {
        close(serverFd);
        return false;
    }
    if (listen(serverFd, 8) < 0) {
        close(serverFd);
        return false;
    }

    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        proxyServerHost = host;
        proxyServerPort = port;
        proxyServerFd = serverFd;
        proxyServerRunning = true;
        proxyServerReady = true;
    }

    proxyServerThread = std::thread([this, serverFd]() {
        runProxyServerLoop(serverFd, this, this->proxyServerRunning);
        close(serverFd);
    });

    // bind+listen 已成功即认为就绪：内核会把新连接排入 backlog，
    // accept 循环稍晚启动不影响调用方，无需在 JS 线程 sleep 等待。
    return proxyServerReady.load();
}

void VideoBridge::stopProxyServer() {
    int fd = -1;
    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        if (!proxyServerRunning.load() && !proxyServerThread.joinable()) {
            proxyTargets.clear();
            return;
        }
        proxyServerRunning = false;
        proxyServerReady = false;
        fd = proxyServerFd.exchange(-1);
        proxyTargets.clear();
    }
    if (fd >= 0) shutdown(fd, SHUT_RDWR);
    if (proxyServerThread.joinable()) proxyServerThread.join();
    waitForProxyClients();
}

std::string VideoBridge::registerProxyTarget(const std::string& url, const std::vector<std::string>& headers) {
    std::lock_guard<std::mutex> lock(proxyMutex);
    proxyTokenSeed++;
    std::string token = std::to_string(static_cast<unsigned long long>(proxyTokenSeed));
    proxyTargets[token] = ProxyTarget{url, headers};
    return token;
}

bool VideoBridge::getProxyTarget(const std::string& token, ProxyTarget& target) {
    std::lock_guard<std::mutex> lock(proxyMutex);
    auto it = proxyTargets.find(token);
    if (it == proxyTargets.end()) return false;
    target = it->second;
    return true;
}

void VideoBridge::getProxyUrl(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "Args: url, [referer], [userAgent], [origin]");
        return;
    }

    const char* urlCstr = JS_ToCString(ctx, info[0]);
    if (!urlCstr) return;
    std::string url = urlCstr;
    JS_FreeCString(ctx, urlCstr);

    std::string referer;
    if (info.Length() >= 2 && JS_IsString(info[1])) {
        const char* refererCstr = JS_ToCString(ctx, info[1]);
        if (refererCstr) {
            referer = refererCstr;
            JS_FreeCString(ctx, refererCstr);
        }
    }

    std::string userAgent;
    if (info.Length() >= 3 && JS_IsString(info[2])) {
        const char* uaCstr = JS_ToCString(ctx, info[2]);
        if (uaCstr) {
            userAgent = uaCstr;
            JS_FreeCString(ctx, uaCstr);
        }
    }

    std::string origin;
    if (info.Length() >= 4 && JS_IsString(info[3])) {
        const char* originCstr = JS_ToCString(ctx, info[3]);
        if (originCstr) {
            origin = originCstr;
            JS_FreeCString(ctx, originCstr);
        }
    }

    bool ready = false;
    for (int port = 18180; port <= 18185; port++) {
        if (ensureProxyServer("127.0.0.1", port)) { ready = true; break; }
    }
    if (!ready) {
        JS_ThrowInternalError(ctx, "Failed to start local video proxy server");
        return;
    }

    std::vector<std::string> headers;
    if (!referer.empty()) headers.push_back("Referer: " + referer);
    if (!userAgent.empty()) headers.push_back("User-Agent: " + userAgent);
    if (!origin.empty()) headers.push_back("Origin: " + origin);
    const std::string token = registerProxyTarget(url, headers);
    const std::string proxyUrl = getProxyServerBaseUrl(proxyServerPort) + "/__video_proxy__/" + urlEncodePath(token);
    info.GetReturnValue().Set(JS_NewString(ctx, proxyUrl.c_str()));
}

// ============================================================
//  媒体按键监听（蓝牙 AVRCP / 有线线控）
//  扫描 /dev/input/event* 找到支持 KEY_PLAYPAUSE 的设备
//  后台线程读取按键事件并放入队列，前端定时轮询 pollMediaKeys() 消费
// ============================================================

void VideoBridge::startMediaKeyMonitor() {
    if (mediaKeyRunning_.load()) return;

    DIR* dir = opendir("/dev/input");
    if (!dir) {
        VLOG_I("[MediaKey] 无法打开 /dev/input");
        return;
    }

    std::string foundPath;
    struct dirent* entry;
    while ((entry = readdir(dir)) != nullptr) {
        const char* name = entry->d_name;
        if (strncmp(name, "event", 5) != 0) continue;
        std::string path = std::string("/dev/input/") + name;

        int fd = open(path.c_str(), O_RDONLY | O_NONBLOCK);
        if (fd < 0) continue;

        unsigned long keyBits[KEY_CNT / (sizeof(unsigned long) * 8) + 1];
        memset(keyBits, 0, sizeof(keyBits));
        if (ioctl(fd, EVIOCGBIT(EV_KEY, sizeof(keyBits)), keyBits) < 0) {
            close(fd);
            continue;
        }

        bool hasPlayPause = (keyBits[KEY_PLAYPAUSE / (sizeof(unsigned long) * 8)]
                             & (1UL << (KEY_PLAYPAUSE % (sizeof(unsigned long) * 8)))) != 0;
        bool hasNextSong  = (keyBits[KEY_NEXTSONG / (sizeof(unsigned long) * 8)]
                             & (1UL << (KEY_NEXTSONG % (sizeof(unsigned long) * 8)))) != 0;

        if (hasPlayPause || hasNextSong) {
            foundPath = path;
            // 保持非阻塞，使用 poll/select 监听
            mediaKeyFd_ = fd;
            break;
        }
        close(fd);
    }
    closedir(dir);

    if (mediaKeyFd_ < 0) {
        VLOG_I("[MediaKey] 未找到支持媒体按键的 input 设备");
        return;
    }

    if (pipe(mediaKeyWakeupFd_) < 0) {
        VLOG_I("[MediaKey] 创建唤醒 pipe 失败");
        close(mediaKeyFd_);
        mediaKeyFd_ = -1;
        return;
    }

    mediaKeyRunning_.store(true);
    mediaKeyThread_ = std::thread(&VideoBridge::mediaKeyMonitorFn, this);
    VLOG_I("[MediaKey] 启动监控 %s", foundPath.c_str());
}

void VideoBridge::stopMediaKeyMonitor() {
    if (!mediaKeyRunning_.load()) return;
    mediaKeyRunning_.store(false);

    if (mediaKeyWakeupFd_[1] >= 0) {
        write(mediaKeyWakeupFd_[1], "q", 1);
    }

    if (mediaKeyThread_.joinable()) {
        mediaKeyThread_.join();
    }

    if (mediaKeyFd_ >= 0) {
        close(mediaKeyFd_);
        mediaKeyFd_ = -1;
    }
    if (mediaKeyWakeupFd_[0] >= 0) {
        close(mediaKeyWakeupFd_[0]);
        mediaKeyWakeupFd_[0] = -1;
    }
    if (mediaKeyWakeupFd_[1] >= 0) {
        close(mediaKeyWakeupFd_[1]);
        mediaKeyWakeupFd_[1] = -1;
    }
    VLOG_I("[MediaKey] 已停止监控");
}

void VideoBridge::mediaKeyMonitorFn() {
    VLOG_I("[MediaKey] 监控线程启动 fd=%d", mediaKeyFd_);
    struct input_event ev;
    while (mediaKeyRunning_.load()) {
        int fd = mediaKeyFd_;
        if (fd < 0) break;

        struct pollfd pfd[2];
        pfd[0].fd = fd;
        pfd[0].events = POLLIN;
        pfd[1].fd = mediaKeyWakeupFd_[0];
        pfd[1].events = POLLIN;

        int ret = poll(pfd, 2, -1); // infinite timeout
        if (ret < 0) {
            if (errno == EINTR) continue;
            break;
        }

        if (pfd[1].revents & POLLIN) {
            // 被唤醒退出
            break;
        }

        if (!(pfd[0].revents & POLLIN)) {
            continue;
        }

        ssize_t n = read(fd, &ev, sizeof(ev));
        if (n < 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            break;
        }
        if (n != sizeof(ev)) continue;

        if (ev.type != EV_KEY || ev.value != 1) continue;

        MediaKeyEvent mkev;
        bool valid = false;
        switch (ev.code) {
            case KEY_PLAYPAUSE:
            case KEY_PLAY:
            case KEY_PAUSE:
                mkev.action = "toggle"; valid = true; break;
            case KEY_NEXTSONG:
                mkev.action = "next"; valid = true; break;
            case KEY_PREVIOUSSONG:
                mkev.action = "prev"; valid = true; break;
            default: break;
        }
        if (!valid) continue;

        VLOG_I("[MediaKey] 按键: %s", mkev.action.c_str());
        {
            std::lock_guard<std::mutex> lk(mediaKeyMutex_);
            if (mediaKeyQueue_.size() < 32) {
                mediaKeyQueue_.push(mkev);
            }
        }
    }
    VLOG_I("[MediaKey] 监控线程退出");
}

void VideoBridge::pollMediaKeys(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    std::lock_guard<std::mutex> lk(mediaKeyMutex_);
    while (!mediaKeyQueue_.empty()) {
        const auto& ev = mediaKeyQueue_.front();
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "action", JS_NewString(ctx, ev.action.c_str()));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
        mediaKeyQueue_.pop();
    }
    info.GetReturnValue().Set(arr);
}

// ============================================================
//  模块注册
// ============================================================
JSValue VideoBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl=JQUTIL_NS::JQFunctionTemplate::New(env,"Video");
    tpl->InstanceTemplate()->setObjectCreator([](){ return new VideoBridge(); });
    // 视频
    tpl->SetProtoMethod("play",       &VideoBridge::play);
    tpl->SetProtoMethod("pause",      &VideoBridge::pause);
    tpl->SetProtoMethod("resume",     &VideoBridge::resume);
    tpl->SetProtoMethod("stop",       &VideoBridge::stop);
    tpl->SetProtoMethod("seek",       &VideoBridge::seek);
    tpl->SetProtoMethod("getInfo",    &VideoBridge::getInfo);
    tpl->SetProtoMethod("getState",   &VideoBridge::getState);
    tpl->SetProtoMethod("setPlaybackRate", &VideoBridge::setPlaybackRate);
    // 录音
    tpl->SetProtoMethod("startRecord",   &VideoBridge::startRecord);
    tpl->SetProtoMethod("stopRecord",    &VideoBridge::stopRecord);
    tpl->SetProtoMethod("getRecordInfo", &VideoBridge::getRecordInfo);
    // 独立音频
    tpl->SetProtoMethod("playAudio",      &VideoBridge::playAudio);
    tpl->SetProtoMethod("pauseAudio",     &VideoBridge::pauseAudio);
    tpl->SetProtoMethod("resumeAudio",    &VideoBridge::resumeAudio);
    tpl->SetProtoMethod("stopAudio",      &VideoBridge::stopAudio);
    tpl->SetProtoMethod("seekAudio",      &VideoBridge::seekAudio);
    tpl->SetProtoMethod("getAudioInfo",   &VideoBridge::getAudioInfo);
    tpl->SetProtoMethod("isAudioPlaying", &VideoBridge::isAudioPlaying);
    tpl->SetProtoMethod("setAudioVolume", &VideoBridge::setAudioVolume);
    // 控制
    tpl->SetProtoMethod("setMuted",         &VideoBridge::setMuted);
    tpl->SetProtoMethod("setRotate",        &VideoBridge::setRotate);
    tpl->SetProtoMethod("setScaleMode",     &VideoBridge::setScaleMode);
    tpl->SetProtoMethod("setAudioTrack",    &VideoBridge::setAudioTrack);
    tpl->SetProtoMethod("listAudioDevices", &VideoBridge::listAudioDevices);
    tpl->SetProtoMethod("setAudioOutput",   &VideoBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",   &VideoBridge::getAudioOutput);
    tpl->SetProtoMethod("setLogLevel",      &VideoBridge::setLogLevel);
    tpl->SetProtoMethod("getLogLevel",      &VideoBridge::getLogLevel);
    tpl->SetProtoMethod("getProxyUrl",      &VideoBridge::getProxyUrl);
    tpl->SetProtoMethod("pollMediaKeys",    &VideoBridge::pollMediaKeys);
    tpl->SetProtoMethod("release",          &VideoBridge::release);
    return tpl->CallConstructor();
}
