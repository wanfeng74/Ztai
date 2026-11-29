#ifndef SHELL_H
#define SHELL_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <atomic>
#include <condition_variable>
#include <memory>
#include <mutex>
#include <thread>
#include <unordered_map>
#include <vector>

struct ShellResult {
    int code;
    std::string output;
};

class ShellExecutor {
public:
    static ShellResult Execute(const std::string& command);
};

class ShellBridge : public JQUTIL_NS::JQBaseObject {
public:
    struct HttpProxyTarget {
        std::string url;
        std::vector<std::string> headers;
    };

    ShellBridge();
    ~ShellBridge() override;

    void exec(JQUTIL_NS::JQFunctionInfo &info);
    void openPty(JQUTIL_NS::JQFunctionInfo &info);
    void writePty(JQUTIL_NS::JQFunctionInfo &info);
    void readPty(JQUTIL_NS::JQFunctionInfo &info);
    void closePty(JQUTIL_NS::JQFunctionInfo &info);
    void resizePty(JQUTIL_NS::JQFunctionInfo &info);
    void isPtyRunning(JQUTIL_NS::JQFunctionInfo &info);
    void getSystemStatus(JQUTIL_NS::JQFunctionInfo &info);
    void getStorageInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getMemoryInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getWlan0Address(JQUTIL_NS::JQFunctionInfo &info);
    void setBtQuality(JQUTIL_NS::JQFunctionInfo &info);
    void toggleAdb(JQUTIL_NS::JQFunctionInfo &info);
    void reloadDriver(JQUTIL_NS::JQFunctionInfo &info);

    void getScreenSize(JQUTIL_NS::JQFunctionInfo &info);

    void execAsync(JQUTIL_NS::JQAsyncInfo &info);
    void getBatteryInfoAsync(JQUTIL_NS::JQAsyncInfo &info);
    void getFileSizeAsync(JQUTIL_NS::JQAsyncInfo &info);
    void readFileChunkBase64Async(JQUTIL_NS::JQAsyncInfo &info);

    void startLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info);
    void stopLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info);
    void getLocalHttpServerInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getLocalFileUrl(JQUTIL_NS::JQFunctionInfo &info);
    void getAbsoluteFileUrl(JQUTIL_NS::JQFunctionInfo &info);
    void getAudioProxyUrl(JQUTIL_NS::JQFunctionInfo &info);
    void openSystemVideo(JQUTIL_NS::JQFunctionInfo &info);

    void wifiScan(JQUTIL_NS::JQFunctionInfo &info);
    void wifiScanResults(JQUTIL_NS::JQFunctionInfo &info);
    void wifiStatus(JQUTIL_NS::JQFunctionInfo &info);
    void wifiAddNetwork(JQUTIL_NS::JQFunctionInfo &info);
    void wifiSetNetwork(JQUTIL_NS::JQFunctionInfo &info);
    void wifiEnableNetwork(JQUTIL_NS::JQFunctionInfo &info);
    void wifiDisconnect(JQUTIL_NS::JQFunctionInfo &info);
    void wifiSaveConfig(JQUTIL_NS::JQFunctionInfo &info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();
    void onHttpClientStart();
    void onHttpClientFinish();

    std::string registerHttpProxyTarget(const std::string& url, const std::vector<std::string>& headers);
    bool getHttpProxyTarget(const std::string& token, HttpProxyTarget& target);

private:
    void closePtyInternal();
    int32_t cfg_width = 280;
    int32_t cfg_height = 936;
    int32_t cfg_rotation = 0;
    int32_t cfg_xoffset = 0;
    int32_t cfg_yoffset = 0;
    void loadConfig();

    std::mutex ptyMutex;
    int ptyMaster = -1;
    int ptyPid = -1;
    int ptyCols = 80;
    int ptyRows = 24;

    std::mutex httpServerMutex;
    std::atomic<bool> httpServerRunning{false};
    std::atomic<bool> httpServerReady{false};
    std::atomic<int>  httpServerFd{-1};          // 改为 atomic<int>
    std::atomic<int>  httpClientCount{0};
    int httpServerPort = 18080;
    std::string httpServerHost = "127.0.0.1";
    std::string httpServerRoot = "/";
    std::string httpServerLastError;
    unsigned long long httpProxyTokenSeed = 0;
    std::unordered_map<std::string, HttpProxyTarget> httpProxyTargets;
    std::thread httpServerThread;
    std::mutex httpClientMutex;
    std::condition_variable httpClientCv;

    bool ensureHttpServer(const std::string& rootPath, const std::string& host, int port, int waitMs);
    void shutdownHttpServer(bool clearTargets);
    void waitForHttpClients();
};

#endif
