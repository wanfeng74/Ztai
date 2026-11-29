#include "Camera/Camera.h"

#include <cctype>
#include <cerrno>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dirent.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>
#include <unordered_set>

static std::mutex g_cameraRegistryMutex;
static std::unordered_set<CameraBridge*> g_cameraRegistry;

static long long camNowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

CameraBridge::CameraBridge() {
    std::lock_guard<std::mutex> lk(g_cameraRegistryMutex);
    g_cameraRegistry.insert(this);
}

CameraBridge::~CameraBridge() {
    cleanupAll();
    std::lock_guard<std::mutex> lk(g_cameraRegistryMutex);
    g_cameraRegistry.erase(this);
}

void CameraBridge::ForceReleaseAll() {
    std::vector<CameraBridge*> bridges;
    {
        std::lock_guard<std::mutex> lk(g_cameraRegistryMutex);
        bridges.assign(g_cameraRegistry.begin(), g_cameraRegistry.end());
    }
    for (CameraBridge* b : bridges) {
        if (b) b->cleanupAll();
    }
}

// ---------------------------------------------------------
// 校验
// ---------------------------------------------------------

bool CameraBridge::isValidVideoDevice(const std::string& s) {
    static const std::string prefix = "/dev/video";
    if (s.compare(0, prefix.size(), prefix) != 0) return false;
    const std::string num = s.substr(prefix.size());
    if (num.empty() || num.size() > 2) return false;
    for (char c : num) if (c < '0' || c > '9') return false;
    int n = atoi(num.c_str());
    return n >= 0 && n < 64;
}

bool CameraBridge::isValidMediaPath(const std::string& s) {
    if (s.empty() || s.size() > 480) return false;
    static const char* prefixes[] = {
        "/userdisk/Pictures/", "/userdisk/DCIM/", "/userdata/", "/tmp/", "/userdisk/",
    };
    bool ok = false;
    for (const char* p : prefixes) {
        if (s.compare(0, strlen(p), p) == 0) { ok = true; break; }
    }
    if (!ok) return false;
    if (s.find("..") != std::string::npos) return false;
    // 任何 shell 元字符都不放行（路径经 shellQuote 双保险，这里白名单再卡一层）
    static const char* bad = "\"'`$\\;|&<>\n\r\t ";
    for (const char* b = bad; *b; ++b) {
        if (s.find(*b) != std::string::npos) return false;
    }
    return true;
}

std::string CameraBridge::shellQuote(const std::string& s) {
    // 调用前已经过 isValidMediaPath 白名单（无单引号/反斜杠），这里仍按规范包一层
    std::string out = "'";
    for (char c : s) {
        if (c == '\'') out += "'\\''";
        else out += c;
    }
    out += "'";
    return out;
}

std::string CameraBridge::previewFlipFilter(int rotation) {
    // camera.vue 历史行为：预览固定 videoflip video-direction=90l（物理屏旋转）。
    // rotation 留作扩展（未来支持多方向），0 即现状。
    (void)rotation;
    return "videoflip video-direction=90l qos=false";
}

std::string CameraBridge::captureVfFilter(int rotation) {
    switch (rotation & 3) {
        case 1: return "transpose=1,setsar=1";
        case 2: return "hflip,vflip,setsar=1";
        case 3: return "transpose=2,setsar=1";
        default: return "setsar=1";
    }
}

// ---------------------------------------------------------
// 进程生命周期
// ---------------------------------------------------------

pid_t CameraBridge::spawnDetached(const std::string& cmdline) {
    pid_t pid = fork();
    if (pid < 0) {
        fprintf(stderr, "[Camera] fork failed: %s\n", strerror(errno));
        return -1;
    }
    if (pid == 0) {
        // 父进程死亡 → 内核 SIGKILL（相机收尸的终极兜底，不依赖 JS 心跳）
        prctl(PR_SET_PDEATHSIG, SIGKILL);
        // 竞态兜底：fork 与 prctl 之间父线程已死 → 已被过继给 init，主动退出
        if (getppid() == 1) _exit(1);
        setsid();
        int devnull = open("/dev/null", O_RDWR);
        if (devnull >= 0) {
            dup2(devnull, STDIN_FILENO);
            dup2(devnull, STDOUT_FILENO);
            dup2(devnull, STDERR_FILENO);
            if (devnull > STDERR_FILENO) close(devnull);
        }
        execlp("sh", "sh", "-c", cmdline.c_str(), (char*)nullptr);
        _exit(127);
    }
    return pid;
}

void CameraBridge::detachReaper(pid_t pid, std::string tag) {
    // detached 收割线程：等待子进程退出并 waitpid 收尸，防僵尸。
    // 不触碰任何 CameraBridge 成员（桥可能已析构），纯 pid 级等待。
    std::thread([pid, tag]() {
        int st = 0;
        for (int i = 0; i < 12000; ++i) {  // 最长守 ~1h（preview/record 已先被 INT/KILL，正常 <10s）
            pid_t r = waitpid(pid, &st, WNOHANG);
            if (r == pid) return;                    // 已收
            if (r < 0 && errno == ECHILD) return;    // 已被别处收走
            std::this_thread::sleep_for(std::chrono::milliseconds(300));
        }
        // 超时仍活着：强杀（防御，正常不会到这）
        kill(pid, SIGKILL);
        waitpid(pid, &st, 0);
        fprintf(stderr, "[Camera] reaper timeout force-killed pid=%d (%s)\n", (int)pid, tag.c_str());
    }).detach();
}

// 纯 pid 级三级停止（无锁无成员）：INT（graceful，gst-launch -e / avimux 落盘头）
// → TERM → KILL，每级宽限 3s。绝不能在 JS 桥线程上跑——gst 不理 TERM 时整段
// 循环阻塞 QuickJS = 退出相机卡 3 秒的根因（v2.0.45 实锤）。收尸由 detachReaper 兜。
static void stopPidSequence(pid_t pid, bool graceful) {
    if (pid <= 0) return;
    if (graceful) {
        kill(pid, SIGINT);
        for (int i = 0; i < 30 && kill(pid, 0) == 0; ++i)
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
    if (kill(pid, 0) == 0) {
        kill(pid, SIGTERM);
        for (int i = 0; i < 30 && kill(pid, 0) == 0; ++i)
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
    if (kill(pid, 0) == 0) {
        kill(pid, SIGKILL);
    }
}

bool CameraBridge::stopGuarded(ProcGuard& g, bool graceful) {
    if (g.pid <= 0) return false;
    pid_t pid = g.pid;
    g.pid = -1;
    // 收割线程仍挂在旧 pid 上等待（detachReaper），这里只管发信号
    stopPidSequence(pid, graceful);
    return true;
}

bool CameraBridge::cmdlineOf(pid_t pid, std::string& out) {
    char p[64];
    snprintf(p, sizeof(p), "/proc/%d/cmdline", (int)pid);
    FILE* f = fopen(p, "rb");
    if (!f) return false;
    char buf[1024];
    size_t n = fread(buf, 1, sizeof(buf) - 1, f);
    fclose(f);
    if (n == 0) return false;
    for (size_t i = 0; i < n; ++i) if (buf[i] == '\0') buf[i] = ' ';
    buf[n] = '\0';
    out.assign(buf, n);
    return true;
}

void CameraBridge::sweepByDeviceLocked(const std::string& device) {
    // 扫 /proc/*/cmdline：凡 cmdline 同时含 gst-launch 与该设备节点的，一律杀掉。
    // 这是「上次退出 pid 丢了」的兜底——正常路径 stopGuarded 已杀，sweep 只清漏网。
    if (device.empty()) return;
    DIR* d = opendir("/proc");
    if (!d) return;
    pid_t self = getpid();
    struct dirent* de;
    while ((de = readdir(d)) != nullptr) {
        if (de->d_name[0] < '0' || de->d_name[0] > '9') continue;
        pid_t pid = (pid_t)atoi(de->d_name);
        if (pid <= 1 || pid == self) continue;
        std::string cmd;
        if (!cmdlineOf(pid, cmd)) continue;
        if (cmd.find("gst-launch") == std::string::npos) continue;
        if (cmd.find(device) == std::string::npos) continue;
        // 不误伤自己跟踪的
        if (pid == preview_.pid || pid == record_.pid || pid == capture_.pid) continue;
        fprintf(stderr, "[Camera] sweep orphan pid=%d (%s)\n", (int)pid, cmd.substr(0, 120).c_str());
        kill(pid, SIGKILL);
    }
    closedir(d);
}

void CameraBridge::cleanupAll() {
    destroying_.store(true);
    std::lock_guard<std::mutex> lk(mutex_);
    stopGuarded(record_, true);
    stopGuarded(preview_, false);
    stopGuarded(capture_, false);
    // 自家进程全停（sensor 释放）后才踢扫词守护，guardian 重拉的新会话才能拿到
    // 干净 sensor——顺序反了（我们先还占着 sensor）重拉会立刻再挂死。
    kickCaptureFrame();
}

// v2.0.44：踢活官方扫词链。真机实锤（2026-10-14）：我们的 gst 会话结束后，
// CaptureFrame（官方扫词取帧，guardian_run 看护）进程存活但取流会话已挂死——
// 扫词全废；kill 它 → guardian_run 秒级重拉新会话 → 扫词复活（活体实验验证）。
// 前缀锚定匹配天然免疫自匹配（自家 sh/脚本的 cmdline 均不以 /usr/bin/ 开头且
// 长得不同）；10s 节流防退出链+随后的析构连发二踢误杀已复活的健康守护。
void CameraBridge::kickCaptureFrame() {
    static const std::string kScanDaemon = "/usr/bin/CaptureFrame";
    static long long lastKickMs = 0;
    long long now = camNowMs();
    DIR* d = opendir("/proc");
    if (!d) return;
    pid_t self = getpid();
    struct dirent* de;
    pid_t hit = -1;
    while ((de = readdir(d)) != nullptr) {
        if (de->d_name[0] < '0' || de->d_name[0] > '9') continue;
        pid_t pid = (pid_t)atoi(de->d_name);
        if (pid <= 1 || pid == self) continue;
        std::string cmd;
        if (!cmdlineOf(pid, cmd)) continue;
        if (cmd.compare(0, kScanDaemon.size(), kScanDaemon) != 0) continue;
        hit = pid;
        break;
    }
    closedir(d);
    if (hit > 0 && (lastKickMs == 0 || now - lastKickMs >= 10000)) {
        fprintf(stderr, "[Camera] kick CaptureFrame pid=%d (guardian respawn revives scan)\n", (int)hit);
        kill(hit, SIGTERM);
        lastKickMs = now;
    }
}

// ---------------------------------------------------------
// 命令组装
// ---------------------------------------------------------

std::string CameraBridge::buildPreviewCmd(const std::string& device, int rotation,
                                          int x, int y, int w, int h, int srcW, int srcH) {
    // 与 camera.vue 原 pipeline 等价：v4l2src → 90l 翻转 → 缩放 → kmssink plane75
    char rect[64];
    snprintf(rect, sizeof(rect), "<%d,%d,%d,%d>", x, y, w, h);
    std::string cmd = "gst-launch-1.0 v4l2src device=" + device +
        " ! video/x-raw,width=" + std::to_string(srcW) +
        ",height=" + std::to_string(srcH) +
        ",framerate=30/1,pixel-aspect-ratio=1/1 ! " +
        previewFlipFilter(rotation) +
        " ! videoscale ! video/x-raw,width=" + std::to_string(srcH) +  // 90l 翻转后源宽高互换（640x360→360x640，与 JS 版 PREVIEW_ROTATED_* 一致；错用矩形 w/h 会出横缓冲信箱套娃）
        ",height=" + std::to_string(srcW) + ",pixel-aspect-ratio=1/1" +
        " ! kmssink plane-id=75 sync=false driver-name=rockchip force-aspect-ratio=true" +
        " render-rectangle=\"" + rect + "\"";
    return cmd;
}

std::string CameraBridge::buildRecordCmd(const std::string& device, const std::string& file,
                                         int w, int h, int fps) {
    return "gst-launch-1.0 -e v4l2src device=" + device +
        " ! video/x-raw,format=NV12,width=" + std::to_string(w) +
        ",height=" + std::to_string(h) +
        ",framerate=" + std::to_string(fps) + "/1,pixel-aspect-ratio=1/1" +
        " ! jpegenc ! avimux ! filesink location=" + shellQuote(file);
}

std::string CameraBridge::buildCaptureCmd(const std::string& device, const std::string& file,
                                          int w, int h, int rotation) {
    // 两步：v4l2-ctl 抓一帧 UYVY 裸流 → ffmpeg 转 JPEG（与 camera.vue 原行为一致）
    std::string tmp = "/tmp/loli_cam_cap.yuv";
    std::string cmd =
        "v4l2-ctl -d " + device +
        " --silent --set-fmt-video=width=" + std::to_string(w) +
        ",height=" + std::to_string(h) + ",pixelformat=UYVY" +
        " --stream-skip=1 --stream-mmap=1 --stream-poll --stream-count=1" +
        " --stream-to=" + tmp + " && " +
        "ffmpeg -y -f rawvideo -video_size " + std::to_string(w) + "x" + std::to_string(h) +
        " -pixel_format uyvy422 -i " + tmp +
        " -vf " + captureVfFilter(rotation) +
        " -frames:v 1 -q:v 2 " + shellQuote(file) + " && rm -f " + tmp;
    return cmd;
}

// ---------------------------------------------------------
// JS 入口
// ---------------------------------------------------------

// openPreview({device, rotation, rect:{x,y,w,h}, width, height})
void CameraBridge::openPreview(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "Args: {device, rotation, rect:{x,y,w,h}, width, height}");
        return;
    }
    JSValue opts = info[0];

    auto getStr = [&](const char* k) -> std::string {
        JSValue v = JS_GetPropertyStr(ctx, opts, k);
        std::string s;
        if (JS_IsString(v)) {
            const char* c = JS_ToCString(ctx, v);
            if (c) { s = c; JS_FreeCString(ctx, c); }
        }
        JS_FreeValue(ctx, v);
        return s;
    };
    auto getInt = [&](const char* k, int dflt) -> int {
        JSValue v = JS_GetPropertyStr(ctx, opts, k);
        int32_t n = dflt;
        if (JS_IsNumber(v)) JS_ToInt32(ctx, &n, v);
        JS_FreeValue(ctx, v);
        return n;
    };

    std::string device = getStr("device");
    int rotation = getInt("rotation", 0);
    int srcW = getInt("width", 640);
    int srcH = getInt("height", 360);
    JSValue rect = JS_GetPropertyStr(ctx, opts, "rect");
    int x = getInt("x", 0), y = getInt("y", 0), w = 0, h = 0;
    if (JS_IsObject(rect)) {
        JSValue xv = JS_GetPropertyStr(ctx, rect, "x"); JS_ToInt32(ctx, &x, xv); JS_FreeValue(ctx, xv);
        JSValue yv = JS_GetPropertyStr(ctx, rect, "y"); JS_ToInt32(ctx, &y, yv); JS_FreeValue(ctx, yv);
        JSValue wv = JS_GetPropertyStr(ctx, rect, "w"); JS_ToInt32(ctx, &w, wv); JS_FreeValue(ctx, wv);
        JSValue hv = JS_GetPropertyStr(ctx, rect, "h"); JS_ToInt32(ctx, &h, hv); JS_FreeValue(ctx, hv);
    }
    JS_FreeValue(ctx, rect);

    if (!isValidVideoDevice(device)) {
        JS_ThrowTypeError(ctx, "invalid device (expect /dev/videoN)");
        return;
    }
    if (w <= 0 || h <= 0) {
        JS_ThrowTypeError(ctx, "rect.w/h required");
        return;
    }

    std::lock_guard<std::mutex> lk(mutex_);
    stopGuarded(preview_, false);
    sweepByDeviceLocked(device);

    std::string cmd = buildPreviewCmd(device, rotation, x, y, w, h, srcW, srcH);
    pid_t pid = spawnDetached(cmd);
    if (pid < 0) {
        JS_ThrowInternalError(ctx, "spawn preview failed");
        return;
    }
    preview_.pid = pid;
    preview_.tag = "preview";
    preview_.startedMs = camNowMs();
    detachReaper(pid, "preview");
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void CameraBridge::closePreview(JQUTIL_NS::JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lk(mutex_);
    bool had = preview_.pid > 0;
    stopGuarded(preview_, false);
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), had));
}

// startRecord({device, file, width, height, fps})
void CameraBridge::startRecord(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "Args: {device, file, width, height, fps}");
        return;
    }
    JSValue opts = info[0];
    auto getStr = [&](const char* k) -> std::string {
        JSValue v = JS_GetPropertyStr(ctx, opts, k);
        std::string s;
        if (JS_IsString(v)) { const char* c = JS_ToCString(ctx, v); if (c) { s = c; JS_FreeCString(ctx, c); } }
        JS_FreeValue(ctx, v);
        return s;
    };
    auto getInt = [&](const char* k, int dflt) -> int {
        JSValue v = JS_GetPropertyStr(ctx, opts, k);
        int32_t n = dflt;
        if (JS_IsNumber(v)) JS_ToInt32(ctx, &n, v);
        JS_FreeValue(ctx, v);
        return n;
    };

    std::string device = getStr("device");
    std::string file = getStr("file");
    int w = getInt("width", 1280);
    int h = getInt("height", 720);
    int fps = getInt("fps", 30);

    if (!isValidVideoDevice(device)) { JS_ThrowTypeError(ctx, "invalid device"); return; }
    if (!isValidMediaPath(file)) { JS_ThrowTypeError(ctx, "invalid file path"); return; }

    std::lock_guard<std::mutex> lk(mutex_);
    if (record_.pid > 0) {
        JS_ThrowInternalError(ctx, "already recording");
        return;
    }
    sweepByDeviceLocked(device);
    std::string cmd = buildRecordCmd(device, file, w, h, fps);
    pid_t pid = spawnDetached(cmd);
    if (pid < 0) { JS_ThrowInternalError(ctx, "spawn record failed"); return; }
    record_.pid = pid;
    record_.tag = "record";
    record_.path = file;
    record_.startedMs = camNowMs();
    detachReaper(pid, "record");
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void CameraBridge::stopRecord(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lk(mutex_);
    std::string path = record_.path;
    bool had = record_.pid > 0;
    stopGuarded(record_, true);
    record_.path.clear();
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "ok", JS_NewBool(ctx, had));
    JS_SetPropertyStr(ctx, obj, "path", JS_NewString(ctx, path.c_str()));
    info.GetReturnValue().Set(obj);
}

// capture({device, file, width, height, rotation}) —— 同步阻塞（拍照本身秒级，UI 冻结可接受，
// camera.vue 原 takePhoto 也是同步 await execCmd）
void CameraBridge::capture(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "Args: {device, file, width, height, rotation}");
        return;
    }
    JSValue opts = info[0];
    auto getStr = [&](const char* k) -> std::string {
        JSValue v = JS_GetPropertyStr(ctx, opts, k);
        std::string s;
        if (JS_IsString(v)) { const char* c = JS_ToCString(ctx, v); if (c) { s = c; JS_FreeCString(ctx, c); } }
        JS_FreeValue(ctx, v);
        return s;
    };
    auto getInt = [&](const char* k, int dflt) -> int {
        JSValue v = JS_GetPropertyStr(ctx, opts, k);
        int32_t n = dflt;
        if (JS_IsNumber(v)) JS_ToInt32(ctx, &n, v);
        JS_FreeValue(ctx, v);
        return n;
    };

    std::string device = getStr("device");
    std::string file = getStr("file");
    int w = getInt("width", 1920);
    int h = getInt("height", 1080);
    int rotation = getInt("rotation", 0);

    if (!isValidVideoDevice(device)) { JS_ThrowTypeError(ctx, "invalid device"); return; }
    if (!isValidMediaPath(file)) { JS_ThrowTypeError(ctx, "invalid file path"); return; }

    std::string cmd = buildCaptureCmd(device, file, w, h, rotation);
    pid_t pid = spawnDetached(cmd);
    if (pid < 0) { JS_ThrowInternalError(ctx, "spawn capture failed"); return; }

    {
        std::lock_guard<std::mutex> lk(mutex_);
        capture_.pid = pid;
        capture_.tag = "capture";
        capture_.path = file;
        capture_.startedMs = camNowMs();
    }

    // 同步等收（拍照秒级，与 JS 侧原 execCmd await 语义一致）
    int st = 0;
    waitpid(pid, &st, 0);
    {
        std::lock_guard<std::mutex> lk(mutex_);
        if (capture_.pid == pid) capture_.pid = -1;
        capture_.path.clear();
    }
    bool ok = (WIFEXITED(st) && WEXITSTATUS(st) == 0);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

// 解析 v4l2-ctl --get-selection 输出。实测输出带 "Crop Bounds: " 前缀（v2.0.41 前
// 行首锚定 sscanf 恒失配 → 裁剪静默失效 → 预览 4:3 硬挤 16:9 caps = 比例异常）。
// 与 JS 版 parseSelectionRect 的 anywhere-match 正则同语义：大小写不敏感定位 "Left"，
// 随后依次收 4 个整数（逗号/空白任意）。
static bool parseCropBoundsOutput(const char* s, int* l, int* t, int* w, int* h) {
    if (!s || !l || !t || !w || !h) return false;
    const char* p = s;
    while (*p) {
        if (tolower((unsigned char)p[0]) == 'l' && tolower((unsigned char)p[1]) == 'e' &&
            tolower((unsigned char)p[2]) == 'f' && tolower((unsigned char)p[3]) == 't') break;
        p++;
    }
    if (!*p) return false;
    p += 4;
    int* out[4] = {l, t, w, h};
    for (int i = 0; i < 4; i++) {
        while (*p && *p != '-' && !isdigit((unsigned char)*p)) p++;
        if (!*p) return false;
        char* end = nullptr;
        long v = strtol(p, &end, 10);
        if (end == p) return false;
        *out[i] = (int)v;
        p = end;
    }
    return true;
}

// setCrop({device}) —— v4l2 16:9 居中裁剪（camera.vue applyCropForDevice 等价物）
// 失败一律返回 false 不抛异常：JQ 桥 Caller 不检查 pending exception（raw JS_Throw*
// 会静默吞掉，JS 只见 undefined），camera.vue 以 === false 判失败落回 JS 裁剪链路。
void CameraBridge::setCrop(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "Args: {device}");
        return;
    }
    JSValue opts = info[0];
    JSValue dv = JS_GetPropertyStr(ctx, opts, "device");
    std::string device;
    if (JS_IsString(dv)) { const char* c = JS_ToCString(ctx, dv); if (c) { device = c; JS_FreeCString(ctx, c); } }
    JS_FreeValue(ctx, dv);
    if (!isValidVideoDevice(device)) { JS_ThrowTypeError(ctx, "invalid device"); return; }

    // 读 crop_bounds → 居中 16:9 → set-crop（与 JS 版 buildCentered16By9Crop 同算法）
    std::string getCmd = "v4l2-ctl -d " + device + " --get-selection=target=crop_bounds 2>/dev/null";
    FILE* fp = popen(getCmd.c_str(), "r");
    if (!fp) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    char buf[512] = {0};
    fread(buf, 1, sizeof(buf) - 1, fp);
    pclose(fp);

    int bl = 0, bt = 0, bw = 0, bh = 0;
    if (!parseCropBoundsOutput(buf, &bl, &bt, &bw, &bh) || bw <= 0 || bh <= 0) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    int w = bw;
    int h = w * 9 / 16;
    int l = bl, t = bt + (bh - h) / 2;
    if (h > bh) { h = bh; w = h * 16 / 9; l = bl + (bw - w) / 2; t = bt; }
    l &= ~1; t &= ~1; w &= ~1; h &= ~1;

    char setCmd[256];
    snprintf(setCmd, sizeof(setCmd),
             "v4l2-ctl -d %s --set-crop top=%d,left=%d,width=%d,height=%d 2>/dev/null",
             device.c_str(), t, l, w, h);
    int rc = system(setCmd);
    info.GetReturnValue().Set(JS_NewBool(ctx, rc == 0));
}

void CameraBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lk(mutex_);
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "previewing", JS_NewBool(ctx, preview_.pid > 0));
    JS_SetPropertyStr(ctx, obj, "recording", JS_NewBool(ctx, record_.pid > 0));
    JS_SetPropertyStr(ctx, obj, "capturing", JS_NewBool(ctx, capture_.pid > 0));
    JS_SetPropertyStr(ctx, obj, "recordPath", JS_NewString(ctx, record_.path.c_str()));
    long long elapsed = (record_.pid > 0 && record_.startedMs > 0) ? (camNowMs() - record_.startedMs) : 0;
    JS_SetPropertyStr(ctx, obj, "recordElapsedMs", JS_NewInt64(ctx, elapsed));
    info.GetReturnValue().Set(obj);
}

// releaseAll() —— 页面退出收尾（v2.0.45 改异步）。v2.0.44 版在 JS 桥线程上同步
// cleanupAll：三级停 INT 3s + TERM 3s 循环全程阻塞 QuickJS = 退出相机卡 3 秒。
// 现在瞬时返回：锁内清三个 guard（防重入/防析构再同步阻塞）→ 派 detached 线程
// 按序停三 pid → 全死透（sensor 释放）后才 kickCaptureFrame——顺序反了重拉的
// 扫词守护拿不到干净 sensor 会立刻再挂死。快速退出重进的争抢由 openPreview 的
// sweepByDeviceLocked 兜（SIGKILL 同设备残留）。kickCaptureFrame 自带 10s 节流，
// 析构路径 cleanupAll 的同步踢与本线程的踢互不双杀。
void CameraBridge::releaseAll(JQUTIL_NS::JQFunctionInfo& info) {
    pid_t rec, prev, cap;
    {
        std::lock_guard<std::mutex> lk(mutex_);
        rec = record_.pid; prev = preview_.pid; cap = capture_.pid;
        record_.pid = preview_.pid = capture_.pid = -1;
        record_.path.clear();
    }
    std::thread([rec, prev, cap]() {
        stopPidSequence(rec, true);   // 录像 graceful：INT 给 avimux 落盘头
        stopPidSequence(prev, false);
        stopPidSequence(cap, false);
        kickCaptureFrame();
    }).detach();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

// ---------------------------------------------------------
// 模块注册
// ---------------------------------------------------------

JSValue CameraBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl =
        JQUTIL_NS::JQFunctionTemplate::New(env, "Camera");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new CameraBridge();
    });
    tpl->SetProtoMethod("openPreview",  &CameraBridge::openPreview);
    tpl->SetProtoMethod("closePreview", &CameraBridge::closePreview);
    tpl->SetProtoMethod("startRecord",  &CameraBridge::startRecord);
    tpl->SetProtoMethod("stopRecord",   &CameraBridge::stopRecord);
    tpl->SetProtoMethod("capture",      &CameraBridge::capture);
    tpl->SetProtoMethod("setCrop",      &CameraBridge::setCrop);
    tpl->SetProtoMethod("getState",     &CameraBridge::getState);
    tpl->SetProtoMethod("releaseAll",   &CameraBridge::releaseAll);
    return tpl->CallConstructor();
}
