// Shell.cpp (修复版)
#include "Shell/Shell.h"
#include <algorithm>
#include <array>
#include <cctype>
#include <cerrno>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <chrono>
#include <fstream>
#include <limits.h>
#include <map>
#include <sstream>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include <arpa/inet.h>
#include <curl/curl.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <signal.h>
#include <sys/socket.h>
#include <sys/ioctl.h>
#include <sys/prctl.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <sys/stat.h>
#include <termios.h>
#include <poll.h>
#include <unistd.h>

namespace {

std::mutex g_shellBridgeRegistryMutex;
std::unordered_set<ShellBridge*> g_shellBridgeRegistry;

static std::string Base64Encode(const unsigned char* data, size_t len) {
    static const char chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string ret;
    ret.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        unsigned int b1 = data[i];
        unsigned int b2 = (i + 1 < len) ? data[i + 1] : 0;
        unsigned int b3 = (i + 2 < len) ? data[i + 2] : 0;
        unsigned int triple = (b1 << 16) | (b2 << 8) | b3;
        ret += chars[(triple >> 18) & 63];
        ret += chars[(triple >> 12) & 63];
        ret += (i + 1 < len) ? chars[(triple >> 6) & 63] : '=';
        ret += (i + 2 < len) ? chars[triple & 63] : '=';
    }
    return ret;
}

static std::string Trim(const std::string& value) {
    size_t start = 0;
    while (start < value.size() && std::isspace(static_cast<unsigned char>(value[start]))) start++;
    size_t end = value.size();
    while (end > start && std::isspace(static_cast<unsigned char>(value[end - 1]))) end--;
    return value.substr(start, end - start);
}

static std::string ToLower(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

static std::string ToUpper(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::toupper(c));
    });
    return value;
}

static std::string UrlEncodePath(const std::string& path) {
    std::ostringstream encoded;
    for (unsigned char c : path) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
            c == '/' || c == '-' || c == '_' || c == '.' ) {
            encoded << c;
        } else {
            char buf[4];
            std::snprintf(buf, sizeof(buf), "%02X", c);
            encoded << '%' << buf;
        }
    }
    return encoded.str();
}

static std::string DecodeUrlPath(const std::string& path) {
    std::string result;
    result.reserve(path.size());
    for (size_t i = 0; i < path.size(); i++) {
        if (path[i] == '%' && i + 2 < path.size()) {
            const std::string hex = path.substr(i + 1, 2);
            char ch = static_cast<char>(std::strtol(hex.c_str(), nullptr, 16));
            result.push_back(ch);
            i += 2;
        } else if (path[i] == '+') {
            result.push_back(' ');
        } else {
            result.push_back(path[i]);
        }
    }
    return result;
}

static bool SendAll(int fd, const char* data, size_t length) {
    size_t sent = 0;
    while (sent < length) {
        const ssize_t written = send(fd, data + sent, length - sent, 0);
        if (written <= 0) return false;
        sent += static_cast<size_t>(written);
    }
    return true;
}

static bool SendAll(int fd, const std::string& data) {
    return SendAll(fd, data.data(), data.size());
}

static std::string BuildHttpResponse(const std::string& status, const std::string& contentType, const std::string& body) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << body.size() << "\r\n";
    response << "Connection: close\r\n\r\n";
    response << body;
    return response.str();
}

static std::string BuildHttpResponseHeader(
    const std::string& status,
    const std::string& contentType,
    long long contentLength,
    const std::vector<std::string>& extraHeaders = {}) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << contentLength << "\r\n";
    response << "Accept-Ranges: bytes\r\n";
    response << "Connection: close\r\n";
    for (const auto& header : extraHeaders) response << header << "\r\n";
    response << "\r\n";
    return response.str();
}

static std::string GuessMimeType(const std::string& path) {
    std::string ext;
    const size_t dot = path.find_last_of('.');
    if (dot != std::string::npos) ext = ToUpper(path.substr(dot + 1));
    if (ext == "MP4") return "video/mp4";
    if (ext == "MKV") return "video/x-matroska";
    if (ext == "WEBM") return "video/webm";
    if (ext == "AVI") return "video/x-msvideo";
    if (ext == "MOV") return "video/quicktime";
    if (ext == "M4V") return "video/x-m4v";
    if (ext == "MP3") return "audio/mpeg";
    if (ext == "FLAC") return "audio/flac";
    if (ext == "WAV") return "audio/wav";
    if (ext == "PNG") return "image/png";
    if (ext == "JPG" || ext == "JPEG") return "image/jpeg";
    if (ext == "GIF") return "image/gif";
    if (ext == "TXT" || ext == "LOG" || ext == "MD" || ext == "JSON" || ext == "JS" || ext == "TS" || ext == "CSS" || ext == "HTML" || ext == "XML") return "text/plain; charset=utf-8";
    return "application/octet-stream";
}

static bool ParseRangeHeader(const std::string& rangeHeader, long long fileSize, long long& start, long long& end) {
    const std::string prefix = "bytes=";
    if (rangeHeader.rfind(prefix, 0) != 0) return false;

    const std::string spec = Trim(rangeHeader.substr(prefix.size()));
    const size_t dashPos = spec.find('-');
    if (dashPos == std::string::npos) return false;

    const std::string startPart = Trim(spec.substr(0, dashPos));
    const std::string endPart = Trim(spec.substr(dashPos + 1));

    try {
        if (startPart.empty()) {
            const long long suffixLength = std::stoll(endPart);
            if (suffixLength <= 0) return false;
            start = (suffixLength >= fileSize) ? 0 : (fileSize - suffixLength);
            end = fileSize - 1;
            return true;
        }

        start = std::stoll(startPart);
        end = endPart.empty() ? (fileSize - 1) : std::stoll(endPart);
        if (start < 0 || end < start || start >= fileSize) return false;
        if (end >= fileSize) end = fileSize - 1;
        return true;
    } catch (...) {
        return false;
    }
}

static std::string GetHttpServerBaseUrl(int port) {
    return std::string("http://127.0.0.1:") + std::to_string(port);
}

static std::string GetShellProxyToken(const std::string& requestPath) {
    const std::string path = requestPath.substr(0, requestPath.find('?'));
    const std::string prefix = "/__shell_proxy__/";
    if (path.rfind(prefix, 0) != 0) return "";
    return DecodeUrlPath(path.substr(prefix.size()));
}

struct RemoteProxyHeaderState {
    int clientFd = -1;
    bool headOnly = false;
    bool sendFailed = false;
    bool sentResponseHeaders = false;
    std::string currentStatusLine;
    std::vector<std::string> currentHeaders;
    std::string finalStatusLine;
    std::vector<std::string> finalHeaders;
};

static std::string NormalizeProxyStatusLine(const std::string& rawStatusLine, long fallbackStatusCode) {
    std::string line = Trim(rawStatusLine);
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

static bool SendRemoteProxyResponseHeaders(RemoteProxyHeaderState* state, long statusCode) {
    if (!state || state->sendFailed || state->sentResponseHeaders) return !state || !state->sendFailed;

    std::ostringstream response;
    response << "HTTP/1.1 " << NormalizeProxyStatusLine(state->finalStatusLine, statusCode) << "\r\n";
    bool hasContentLength = false;
    bool hasContentType = false;

    for (size_t i = 0; i < state->finalHeaders.size(); i++) {
        std::string headerLine = Trim(state->finalHeaders[i]);
        if (headerLine.empty()) continue;
        size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        std::string key = ToLower(Trim(headerLine.substr(0, colonPos)));
        if (key == "transfer-encoding" || key == "connection" || key == "content-encoding") continue;
        if (key == "content-length") hasContentLength = true;
        if (key == "content-type") hasContentType = true;
        response << headerLine << "\r\n";
    }

    if (!hasContentType) response << "Content-Type: application/octet-stream\r\n";
    if (!hasContentLength && state->headOnly) response << "Content-Length: 0\r\n";
    response << "Connection: close\r\n\r\n";

    if (!SendAll(state->clientFd, response.str())) {
        state->sendFailed = true;
        return false;
    }
    state->sentResponseHeaders = true;
    return true;
}

static size_t RemoteProxyHeaderCallback(char* buffer, size_t size, size_t nitems, void* userdata) {
    RemoteProxyHeaderState* state = static_cast<RemoteProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nitems;
    std::string line(buffer, total);
    std::string trimmed = Trim(line);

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

static size_t RemoteProxyWriteCallback(void* contents, size_t size, size_t nmemb, void* userdata) {
    RemoteProxyHeaderState* state = static_cast<RemoteProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nmemb;
    if (!state->sentResponseHeaders) {
        if (!SendRemoteProxyResponseHeaders(state, 200)) return 0;
    }
    if (!SendAll(state->clientFd, static_cast<const char*>(contents), total)) {
        state->sendFailed = true;
        return 0;
    }
    return total;
}

static bool ResolveRequestedLocalPath(
    const std::string& rootPath,
    const std::string& requestPath,
    std::string& localPath,
    bool& bypassRoot) {
    // 只解码一次，移除二次解码
    std::string decodedPath = DecodeUrlPath(requestPath.substr(0, requestPath.find('?')));
    bypassRoot = decodedPath.rfind("/@file/", 0) == 0;

    if (bypassRoot) {
        localPath = decodedPath.substr(6); // "/@file/xxx" -> "/xxx"
        return !localPath.empty() && localPath[0] == '/';
    }

    const std::string relativePath = decodedPath.empty() ? "/" : decodedPath;
    localPath = rootPath;
    if (!localPath.empty() && localPath.back() == '/' && relativePath[0] == '/') localPath.pop_back();
    localPath += relativePath;

    char resolvedRoot[PATH_MAX];
    char resolvedPath[PATH_MAX];
    if (!realpath(rootPath.c_str(), resolvedRoot) || !realpath(localPath.c_str(), resolvedPath)) return false;

    const std::string resolvedRootPath = resolvedRoot;
    const std::string resolvedLocalPath = resolvedPath;
    if (resolvedLocalPath != resolvedRootPath && resolvedLocalPath.rfind(resolvedRootPath + "/", 0) != 0) return false;

    localPath = resolvedLocalPath;
    return true;
}


// 处理单个 HTTP 客户端的函数 (在线程中调用)
static void HandleClient(int clientFd, const std::string& rootPath, ShellBridge* bridge) {
    std::string rawRequest;
    char buffer[4096];
    while (rawRequest.find("\r\n\r\n") == std::string::npos &&
           rawRequest.find("\n\n") == std::string::npos &&
           rawRequest.size() < 65536) {
        const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
        if (bytesRead <= 0) break;
        rawRequest.append(buffer, static_cast<size_t>(bytesRead));
    }
    if (rawRequest.empty()) {
        close(clientFd);
        return;
    }

    size_t headerEnd = rawRequest.find("\r\n\r\n");
    size_t headerSize = 4;
    if (headerEnd == std::string::npos) {
        headerEnd = rawRequest.find("\n\n");
        headerSize = 2;
    }
    if (headerEnd == std::string::npos) {
        close(clientFd);
        return;
    }

    std::istringstream requestStream{rawRequest.substr(0, headerEnd + headerSize)};
    std::string requestLine;
    std::getline(requestStream, requestLine);
    if (!requestLine.empty() && requestLine.back() == '\r') requestLine.pop_back();

    std::istringstream lineStream(requestLine);
    std::string method;
    std::string requestPath;
    std::string version;
    lineStream >> method >> requestPath >> version;
    if (method.empty() || requestPath.empty()) {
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
        headers[ToLower(Trim(headerLine.substr(0, colonPos)))] = Trim(headerLine.substr(colonPos + 1));
    }

    if (requestPath == "/__ping__") {
        const std::string response = BuildHttpResponse("200 OK", "text/plain; charset=utf-8", "pong");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    const bool headOnly = (method == "HEAD");
    if (method != "GET" && method != "HEAD") {
        const std::string response = BuildHttpResponse("405 Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    const std::string proxyToken = GetShellProxyToken(requestPath);
    if (!proxyToken.empty()) {
        if (!bridge) {
            SendAll(clientFd, BuildHttpResponse("500 Internal Server Error", "text/plain; charset=utf-8", "proxy bridge unavailable"));
            close(clientFd);
            return;
        }

        ShellBridge::HttpProxyTarget target;
        if (!bridge->getHttpProxyTarget(proxyToken, target)) {
            SendAll(clientFd, BuildHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found"));
            close(clientFd);
            return;
        }

        CURL* curl = curl_easy_init();
        if (!curl) {
            SendAll(clientFd, BuildHttpResponse("500 Internal Server Error", "text/plain; charset=utf-8", "curl init failed"));
            close(clientFd);
            return;
        }

        struct curl_slist* headerList = nullptr;
        for (size_t i = 0; i < target.headers.size(); i++) {
            headerList = curl_slist_append(headerList, target.headers[i].c_str());
        }
        std::map<std::string, std::string>::const_iterator rangeIter = headers.find("range");
        if (rangeIter != headers.end() && !rangeIter->second.empty()) {
            headerList = curl_slist_append(headerList, ("Range: " + rangeIter->second).c_str());
        }

        RemoteProxyHeaderState state;
        state.clientFd = clientFd;
        state.headOnly = headOnly;

        curl_easy_setopt(curl, CURLOPT_URL, target.url.c_str());
        curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 10L);
        curl_easy_setopt(curl, CURLOPT_TIMEOUT, 0L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, RemoteProxyHeaderCallback);
        curl_easy_setopt(curl, CURLOPT_HEADERDATA, &state);
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, RemoteProxyWriteCallback);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, &state);
        if (headOnly) curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);
        if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);

        CURLcode result = curl_easy_perform(curl);
        long statusCode = 0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);

        if (result != CURLE_OK && !state.sentResponseHeaders) {
            std::string body = std::string("proxy error: ") + curl_easy_strerror(result);
            SendAll(clientFd, BuildHttpResponse("502 Bad Gateway", "text/plain; charset=utf-8", body));
        } else if (!state.sentResponseHeaders) {
            SendRemoteProxyResponseHeaders(&state, statusCode);
        }

        if (headerList) curl_slist_free_all(headerList);
        curl_easy_cleanup(curl);
        close(clientFd);
        return;
    }

    std::string localPath;
    bool bypassRoot = false;
    if (!ResolveRequestedLocalPath(rootPath, requestPath, localPath, bypassRoot)) {
        const std::string response = BuildHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    std::ifstream input(localPath, std::ios::binary);
    if (!input.is_open()) {
        const std::string response = BuildHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    input.seekg(0, std::ios::end);
    const long long fileSize = static_cast<long long>(input.tellg());
    input.seekg(0, std::ios::beg);

    long long rangeStart = 0;
    long long rangeEnd = fileSize > 0 ? fileSize - 1 : 0;
    bool hasRange = false;
    const auto rangeIter = headers.find("range");
    if (rangeIter != headers.end() && fileSize > 0) {
        hasRange = ParseRangeHeader(rangeIter->second, fileSize, rangeStart, rangeEnd);
        if (!hasRange) {
            const std::string response = BuildHttpResponseHeader(
                "416 Range Not Satisfiable",
                "text/plain; charset=utf-8",
                0,
                {std::string("Content-Range: bytes */") + std::to_string(fileSize)});
            SendAll(clientFd, response);
            close(clientFd);
            return;
        }
    }

    const long long contentLength = fileSize > 0 ? (rangeEnd - rangeStart + 1) : 0;
    const std::string mimeType = GuessMimeType(localPath);
    const std::string responseHeader = hasRange
        ? BuildHttpResponseHeader(
            "206 Partial Content",
            mimeType,
            contentLength,
            {std::string("Content-Range: bytes ") + std::to_string(rangeStart) + "-" + std::to_string(rangeEnd) + "/" + std::to_string(fileSize)})
        : BuildHttpResponseHeader("200 OK", mimeType, contentLength);

    if (!SendAll(clientFd, responseHeader)) {
        close(clientFd);
        return;
    }
    if (headOnly || contentLength <= 0) {
        close(clientFd);
        return;
    }

    input.seekg(rangeStart, std::ios::beg);
    long long remaining = contentLength;
    std::vector<char> fileBuffer(65536); // 堆分配，避免栈溢出
    while (remaining > 0 && input.good()) {
        const std::streamsize chunkSize = static_cast<std::streamsize>(std::min<long long>(remaining, (long long)fileBuffer.size()));
        input.read(fileBuffer.data(), chunkSize);
        const std::streamsize readCount = input.gcount();
        if (readCount <= 0) break;
        if (!SendAll(clientFd, fileBuffer.data(), static_cast<size_t>(readCount))) break;
        remaining -= static_cast<long long>(readCount);
    }
    close(clientFd);
}

// 保持 HTTP 服务主循环
static void RunHttpServerLoop(int serverFd, const std::string& rootPath, ShellBridge* bridge, std::atomic<bool>& runningFlag) {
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

        if (bridge) bridge->onHttpClientStart();
        // 每个客户端启动一个线程处理，实现并发
        std::thread([clientFd, rootPath, bridge]() {
            HandleClient(clientFd, rootPath, bridge);
            if (bridge) bridge->onHttpClientFinish();
        }).detach();
    }
}

} // namespace

// --- ShellBridge 构造函数 ---
ShellBridge::ShellBridge() : cfg_width(280), cfg_height(936), cfg_rotation(0), httpServerFd(-1) {
    loadConfig();  // 构造时加载配置
    std::lock_guard<std::mutex> lock(g_shellBridgeRegistryMutex);
    g_shellBridgeRegistry.insert(this);
}

ShellBridge::~ShellBridge() {
    closePtyInternal();
    shutdownHttpServer(true);
    std::lock_guard<std::mutex> lock(g_shellBridgeRegistryMutex);
    g_shellBridgeRegistry.erase(this);
}

// 内部启动 HTTP 服务器，成功返回 true
static bool StartHttpServerInternal(const std::string& rootPath, const std::string& host, int port, ShellBridge* bridge,
                                    std::atomic<int>& outFd, std::atomic<bool>& running, std::atomic<bool>& ready,
                                    std::thread& outThread,
                                    std::string& errorOut) {
    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) {
        errorOut = std::string("socket failed: ") + std::strerror(errno);
        return false;
    }

    int opt = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    sockaddr_in address;
    std::memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    if (inet_pton(AF_INET, host.c_str(), &address.sin_addr) != 1) {
        errorOut = std::string("invalid host: ") + host;
        close(serverFd);
        return false;
    }
    address.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) < 0) {
        errorOut = std::string("bind failed port=") + std::to_string(port) + ": " + std::strerror(errno);
        close(serverFd);
        return false;
    }
    if (listen(serverFd, 8) < 0) {
        errorOut = std::string("listen failed: ") + std::strerror(errno);
        close(serverFd);
        return false;
    }

    // 设置原子变量，新线程会读取它们
    outFd = serverFd;
    running = true;
    ready = true;

    outThread = std::thread([serverFd, rootPath, bridge, &running]() {
        RunHttpServerLoop(serverFd, rootPath, bridge, running);
        // 循环结束后清理
        close(serverFd);
    });

    return true;
}

bool ShellBridge::ensureHttpServer(const std::string& rootPath, const std::string& host, int port, int waitMs) {
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        if (httpServerRunning.load() && httpServerReady.load() &&
            httpServerRoot == rootPath && httpServerHost == host && httpServerPort == port) {
            return true;
        }
    }
    shutdownHttpServer(true);

    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        httpServerRoot = rootPath;
        httpServerHost = host;
        httpServerPort = port;
        httpServerLastError.clear();
        if (!StartHttpServerInternal(rootPath, host, port, this, httpServerFd, httpServerRunning, httpServerReady, httpServerThread, httpServerLastError)) {
            httpServerRunning = false;
            httpServerReady = false;
            return false;
        }
    }

    // 等待服务器就绪
    const int sleepMs = waitMs > 0 ? waitMs : 0;
    const int step = 20;
    for (int waited = 0; waited < sleepMs; waited += step) {
        if (httpServerReady.load() || !httpServerRunning.load()) break;
        std::this_thread::sleep_for(std::chrono::milliseconds(step));
    }

    return httpServerReady.load();
}

void ShellBridge::shutdownHttpServer(bool clearTargets) {
    int fd = -1;
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        httpServerRunning = false;
        httpServerReady = false;
        fd = httpServerFd.exchange(-1);
        if (clearTargets) httpProxyTargets.clear();
    }
    if (fd >= 0) shutdown(fd, SHUT_RDWR);
    if (httpServerThread.joinable()) httpServerThread.join();
    waitForHttpClients();
}

void ShellBridge::onHttpClientStart() {
    httpClientCount.fetch_add(1);
}

void ShellBridge::onHttpClientFinish() {
    httpClientCount.fetch_sub(1);
    std::lock_guard<std::mutex> lock(httpClientMutex);
    httpClientCv.notify_all();
}

void ShellBridge::waitForHttpClients() {
    std::unique_lock<std::mutex> lock(httpClientMutex);
    httpClientCv.wait_for(lock, std::chrono::seconds(3), [this]() {
        return httpClientCount.load() <= 0;
    });
}

void ShellBridge::ForceReleaseAll() {
    std::vector<ShellBridge*> bridges;
    {
        std::lock_guard<std::mutex> lock(g_shellBridgeRegistryMutex);
        bridges.assign(g_shellBridgeRegistry.begin(), g_shellBridgeRegistry.end());
    }
    for (ShellBridge* bridge : bridges) {
        if (!bridge) continue;
        bridge->closePtyInternal();
        bridge->shutdownHttpServer(true);
    }
}

// --- 从配置文件加载屏幕尺寸 ---
void ShellBridge::loadConfig() {
    std::ifstream f("/etc/miniapp/resources/cfg.json");
    if (!f.is_open()) {
        printf("[Shell] Config file not found, using default 280x936\n");
        return;
    }

    std::string content((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
    f.close();

    auto parseVal = [&](const std::string& key) -> int {
        size_t pos = content.find("\"" + key + "\"");
        if (pos == std::string::npos) return -1;
        size_t colonPos = content.find(":", pos);
        if (colonPos == std::string::npos) return -1;
        size_t start = content.find_first_of("0123456789", colonPos);
        if (start == std::string::npos) return -1;
        size_t end = content.find_first_not_of("0123456789", start);
        return std::stoi(content.substr(start, end - start));
    };

    int w = parseVal("width");
    int h = parseVal("height");
    int d = parseVal("direction");
    int xo = parseVal("xoffset");
    int yo = parseVal("yoffset");

    if (d == 0 || d == 90 || d == 180 || d == 270) cfg_rotation = d;
    if (xo > -10000 && xo < 10000) cfg_xoffset = xo;
    if (yo > -10000 && yo < 10000) cfg_yoffset = yo;
    if (w > 0 && h > 0) {
        if ((cfg_rotation == 90 || cfg_rotation == 270) && w > h) {
            cfg_width = h;
            cfg_height = w;
        } else {
            cfg_width = w;
            cfg_height = h;
        }
        printf("[Shell] Config loaded: %d x %d (Rotation: %d, Offset: %d,%d)\n",
               cfg_width, cfg_height, cfg_rotation, cfg_xoffset, cfg_yoffset);
    }
}

// --- 获取屏幕尺寸 ---
void ShellBridge::getScreenSize(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "width", JS_NewInt32(ctx, cfg_width));
    JS_SetPropertyStr(ctx, obj, "height", JS_NewInt32(ctx, cfg_height));
    JS_SetPropertyStr(ctx, obj, "rotation", JS_NewInt32(ctx, cfg_rotation));
    JS_SetPropertyStr(ctx, obj, "xoffset", JS_NewInt32(ctx, cfg_xoffset));
    JS_SetPropertyStr(ctx, obj, "yoffset", JS_NewInt32(ctx, cfg_yoffset));
    info.GetReturnValue().Set(obj);
}

void ShellBridge::startLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "startLocalHttpServer: options object required");
        return;
    }

    std::string rootPath = "/";
    int port = 18080;
    std::string host = "127.0.0.1";

    JSValue rootVal = JS_GetPropertyStr(ctx, info[0], "rootPath");
    if (JS_IsString(rootVal)) {
        const char* s = JS_ToCString(ctx, rootVal);
        if (s && *s) rootPath = s;
        if (s) JS_FreeCString(ctx, s);
    }
    JS_FreeValue(ctx, rootVal);

    JSValue portVal = JS_GetPropertyStr(ctx, info[0], "port");
    if (JS_IsNumber(portVal)) {
        int32_t p = 0;
        JS_ToInt32(ctx, &p, portVal);
        if (p > 0 && p < 65536) port = p;
    }
    JS_FreeValue(ctx, portVal);

    JSValue hostVal = JS_GetPropertyStr(ctx, info[0], "host");
    if (JS_IsString(hostVal)) {
        const char* s = JS_ToCString(ctx, hostVal);
        if (s && *s) host = s;
        if (s) JS_FreeCString(ctx, s);
    }
    JS_FreeValue(ctx, hostVal);

    ensureHttpServer(rootPath, host, port, 1200);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "running", JS_NewBool(ctx, httpServerRunning.load()));
    JS_SetPropertyStr(ctx, obj, "ready", JS_NewBool(ctx, httpServerReady.load()));
    JS_SetPropertyStr(ctx, obj, "port", JS_NewInt32(ctx, httpServerPort));
    JS_SetPropertyStr(ctx, obj, "host", JS_NewString(ctx, httpServerHost.c_str()));
    JS_SetPropertyStr(ctx, obj, "rootPath", JS_NewString(ctx, httpServerRoot.c_str()));
    JS_SetPropertyStr(ctx, obj, "baseUrl", JS_NewString(ctx, GetHttpServerBaseUrl(httpServerPort).c_str()));
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        if (!httpServerLastError.empty()) {
            JS_SetPropertyStr(ctx, obj, "error", JS_NewString(ctx, httpServerLastError.c_str()));
        }
    }
    info.GetReturnValue().Set(obj);
}

void ShellBridge::stopLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    shutdownHttpServer(true);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "running", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, obj, "port", JS_NewInt32(ctx, httpServerPort));
    JS_SetPropertyStr(ctx, obj, "host", JS_NewString(ctx, httpServerHost.c_str()));
    JS_SetPropertyStr(ctx, obj, "rootPath", JS_NewString(ctx, httpServerRoot.c_str()));
    JS_SetPropertyStr(ctx, obj, "baseUrl", JS_NewString(ctx, GetHttpServerBaseUrl(httpServerPort).c_str()));
    info.GetReturnValue().Set(obj);
}

void ShellBridge::getLocalHttpServerInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "running", JS_NewBool(ctx, httpServerRunning.load()));
    JS_SetPropertyStr(ctx, obj, "ready", JS_NewBool(ctx, httpServerReady.load()));
    JS_SetPropertyStr(ctx, obj, "port", JS_NewInt32(ctx, httpServerPort));
    JS_SetPropertyStr(ctx, obj, "host", JS_NewString(ctx, httpServerHost.c_str()));
    JS_SetPropertyStr(ctx, obj, "rootPath", JS_NewString(ctx, httpServerRoot.c_str()));
    JS_SetPropertyStr(ctx, obj, "baseUrl", JS_NewString(ctx, GetHttpServerBaseUrl(httpServerPort).c_str()));
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        if (!httpServerLastError.empty()) {
            JS_SetPropertyStr(ctx, obj, "error", JS_NewString(ctx, httpServerLastError.c_str()));
        }
    }
    info.GetReturnValue().Set(obj);
}

void ShellBridge::getLocalFileUrl(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "getLocalFileUrl: file path required");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string filePath = cstr;
    JS_FreeCString(ctx, cstr);

    std::string relativePath = filePath;
    if (relativePath.find(httpServerRoot) == 0) relativePath = relativePath.substr(httpServerRoot.size());
    if (relativePath.empty() || relativePath[0] != '/') relativePath = "/" + relativePath;
    const std::string url = GetHttpServerBaseUrl(httpServerPort) + UrlEncodePath(relativePath);
    info.GetReturnValue().Set(JS_NewString(ctx, url.c_str()));
}

void ShellBridge::getAbsoluteFileUrl(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "getAbsoluteFileUrl: absolute file path required");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string filePath = cstr;
    JS_FreeCString(ctx, cstr);

    if (filePath.empty() || filePath[0] != '/') {
        JS_ThrowTypeError(ctx, "getAbsoluteFileUrl: path must start with '/'");
        return;
    }
    const std::string url = GetHttpServerBaseUrl(httpServerPort) + std::string("/@file") + UrlEncodePath(filePath);
    info.GetReturnValue().Set(JS_NewString(ctx, url.c_str()));
}

std::string ShellBridge::registerHttpProxyTarget(const std::string& url, const std::vector<std::string>& headers) {
    std::lock_guard<std::mutex> lock(httpServerMutex);
    httpProxyTokenSeed++;
    std::string token = std::to_string(static_cast<unsigned long long>(httpProxyTokenSeed));
    httpProxyTargets[token] = HttpProxyTarget{url, headers};
    return token;
}

bool ShellBridge::getHttpProxyTarget(const std::string& token, HttpProxyTarget& target) {
    std::lock_guard<std::mutex> lock(httpServerMutex);
    std::unordered_map<std::string, HttpProxyTarget>::const_iterator it = httpProxyTargets.find(token);
    if (it == httpProxyTargets.end()) return false;
    target = it->second;
    return true;
}

void ShellBridge::getAudioProxyUrl(JQUTIL_NS::JQFunctionInfo &info) {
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
    const std::string rootPath = httpServerRoot.empty() ? "/" : httpServerRoot;
    for (int port = 18080; port <= 18085; port++) {
        if (ensureHttpServer(rootPath, "127.0.0.1", port, 20)) { ready = true; break; }
    }
    if (!ready) {
        JS_ThrowInternalError(ctx, "Failed to start local shell proxy server");
        return;
    }

    std::vector<std::string> headers;
    if (!referer.empty()) headers.push_back("Referer: " + referer);
    if (!userAgent.empty()) headers.push_back("User-Agent: " + userAgent);
    if (!origin.empty()) headers.push_back("Origin: " + origin);
    const std::string token = registerHttpProxyTarget(url, headers);
    const std::string proxyUrl = GetHttpServerBaseUrl(httpServerPort) + "/__shell_proxy__/" + UrlEncodePath(token);
    info.GetReturnValue().Set(JS_NewString(ctx, proxyUrl.c_str()));
}

void ShellBridge::openSystemVideo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "openSystemVideo: path required");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string path = cstr;
    JS_FreeCString(ctx, cstr);

    if (path.empty()) {
        JSValue result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, false));
        JS_SetPropertyStr(ctx, result, "error", JS_NewString(ctx, "empty path"));
        info.GetReturnValue().Set(result);
        return;
    }

    std::string url = path;
    if (path[0] == '/') {
        bool ok = false;
        std::string err;
        // 尝试有限的端口范围
        for (int port = 18080; port <= 18085; port++) {
            ok = ensureHttpServer("/", "127.0.0.1", port, 1000);
            if (ok) break;
            std::lock_guard<std::mutex> lock(httpServerMutex);
            if (!httpServerLastError.empty()) err = httpServerLastError;
        }

        url = GetHttpServerBaseUrl(httpServerPort) + std::string("/@file") + UrlEncodePath(path);

        JSValue result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
        JS_SetPropertyStr(ctx, result, "url", JS_NewString(ctx, url.c_str()));
        JS_SetPropertyStr(ctx, result, "port", JS_NewInt32(ctx, httpServerPort));
        if (!ok) {
            JS_SetPropertyStr(ctx, result, "error", JS_NewString(ctx, err.empty() ? "local http server not ready" : err.c_str()));
        }
        info.GetReturnValue().Set(result);
        return;
    }

    JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "url", JS_NewString(ctx, url.c_str()));
    info.GetReturnValue().Set(result);
}

// --- ShellExecutor 实现 ---
ShellResult ShellExecutor::Execute(const std::string& command) {
    ShellResult result{-1, ""};
    std::string cmd_with_redirect = command + " 2>&1";

    FILE* pipe = popen(cmd_with_redirect.c_str(), "r");
    if (!pipe) {
        result.output = "Error: Failed to open pipe.";
        return result;
    }

    std::array<char, 256> buffer;
    while (fgets(buffer.data(), buffer.size(), pipe) != nullptr) {
        result.output += buffer.data();
    }

    int status = pclose(pipe);
    if (WIFEXITED(status)) {
        result.code = WEXITSTATUS(status);
    }
    return result;
}

// --- ShellBridge::exec 实现 ---
void ShellBridge::exec(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();

    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "Argument must be a string command.");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;

    std::string cmd = cstr;
    JS_FreeCString(ctx, cstr);

    ShellResult res = ShellExecutor::Execute(cmd);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    JS_SetPropertyStr(ctx, obj, "output", JS_NewString(ctx, res.output.c_str()));

    info.GetReturnValue().Set(obj);
}

void ShellBridge::closePtyInternal() {
    std::lock_guard<std::mutex> lock(ptyMutex);
    if (ptyPid > 0) {
        kill(ptyPid, SIGHUP);
        kill(ptyPid, SIGKILL);
        waitpid(ptyPid, nullptr, 0);
        ptyPid = -1;
    }
    if (ptyMaster >= 0) {
        close(ptyMaster);
        ptyMaster = -1;
    }
}

void ShellBridge::openPty(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lock(ptyMutex);

    if (ptyPid > 0) {
        kill(ptyPid, SIGHUP);
        kill(ptyPid, SIGKILL);
        waitpid(ptyPid, nullptr, 0);
        ptyPid = -1;
    }
    if (ptyMaster >= 0) {
        close(ptyMaster);
        ptyMaster = -1;
    }

    ptyCols = 80;
    ptyRows = 24;
    if (info.Length() >= 1) {
        int32_t value = 80;
        JS_ToInt32(ctx, &value, info[0]);
        if (value > 0) ptyCols = value;
    }
    if (info.Length() >= 2) {
        int32_t value = 24;
        JS_ToInt32(ctx, &value, info[1]);
        if (value > 0) ptyRows = value;
    }

    int master = posix_openpt(O_RDWR | O_NOCTTY);
    if (master < 0) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    if (grantpt(master) < 0 || unlockpt(master) < 0) {
        close(master);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    char* slaveName = ptsname(master);
    if (!slaveName) {
        close(master);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    struct winsize ws;
    std::memset(&ws, 0, sizeof(ws));
    ws.ws_col = static_cast<unsigned short>(ptyCols);
    ws.ws_row = static_cast<unsigned short>(ptyRows);
    ioctl(master, TIOCSWINSZ, &ws);

    int flags = fcntl(master, F_GETFL, 0);
    if (flags >= 0) fcntl(master, F_SETFL, flags | O_NONBLOCK);

    pid_t pid = fork();
    if (pid < 0) {
        close(master);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    if (pid == 0) {
#ifdef PR_SET_PDEATHSIG
        prctl(PR_SET_PDEATHSIG, SIGHUP);
#endif
        setsid();
        int slave = open(slaveName, O_RDWR | O_NOCTTY);
        if (slave < 0) _exit(1);

        ioctl(slave, TIOCSCTTY, 0);
        ioctl(slave, TIOCSWINSZ, &ws);
        dup2(slave, STDIN_FILENO);
        dup2(slave, STDOUT_FILENO);
        dup2(slave, STDERR_FILENO);
        if (slave > STDERR_FILENO) close(slave);
        close(master);

        setenv("TERM", "xterm-256color", 1);
        setenv("COLORTERM", "truecolor", 1);
        setenv("HOME", "/root", 1);
        setenv("PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", 1);
        setenv("LANG", "zh_CN.UTF-8", 1);
        setenv("PS1", "\\w # ", 1);
        setenv("PROMPT_COMMAND", "", 1);
        chdir("/root");

        execlp("bash", "bash", "--norc", (char*)nullptr);
        execlp("sh", "sh", (char*)nullptr);
        _exit(1);
    }

    ptyMaster = master;
    ptyPid = pid;
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void ShellBridge::writePty(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lock(ptyMutex);
    if (info.Length() < 1 || ptyMaster < 0) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    const char* data = JS_ToCString(ctx, info[0]);
    if (!data) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    std::string text = data;
    JS_FreeCString(ctx, data);
    size_t total = 0;

    const int flags = fcntl(ptyMaster, F_GETFL, 0);
    if (flags >= 0) fcntl(ptyMaster, F_SETFL, flags & ~O_NONBLOCK);

    while (total < text.size()) {
        const ssize_t written = write(ptyMaster, text.data() + total, text.size() - total);
        if (written < 0) {
            if (errno == EINTR) continue;
            break;
        }
        total += static_cast<size_t>(written);
    }

    if (flags >= 0) fcntl(ptyMaster, F_SETFL, flags);
    info.GetReturnValue().Set(JS_NewBool(ctx, total == text.size()));
}

void ShellBridge::readPty(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lock(ptyMutex);
    if (ptyMaster < 0) {
        info.GetReturnValue().Set(JS_NewString(ctx, ""));
        return;
    }

    char buffer[4096];
    const ssize_t size = read(ptyMaster, buffer, sizeof(buffer));
    if (size > 0) {
        info.GetReturnValue().Set(JS_NewStringLen(ctx, buffer, static_cast<size_t>(size)));
        return;
    }

    info.GetReturnValue().Set(JS_NewString(ctx, ""));
}

void ShellBridge::closePty(JQUTIL_NS::JQFunctionInfo &info) {
    closePtyInternal();
    info.GetReturnValue().Set(JS_UNDEFINED);
}

void ShellBridge::resizePty(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lock(ptyMutex);
    if (info.Length() < 2 || ptyMaster < 0) return;

    int32_t cols = 80;
    int32_t rows = 24;
    JS_ToInt32(ctx, &cols, info[0]);
    JS_ToInt32(ctx, &rows, info[1]);
    if (cols <= 0 || rows <= 0) return;

    ptyCols = cols;
    ptyRows = rows;

    struct winsize ws;
    std::memset(&ws, 0, sizeof(ws));
    ws.ws_col = static_cast<unsigned short>(cols);
    ws.ws_row = static_cast<unsigned short>(rows);
    ioctl(ptyMaster, TIOCSWINSZ, &ws);
    if (ptyPid > 0) kill(ptyPid, SIGWINCH);
}

void ShellBridge::isPtyRunning(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lock(ptyMutex);
    bool running = false;
    if (ptyPid > 0 && ptyMaster >= 0) {
        int status = 0;
        const pid_t result = waitpid(ptyPid, &status, WNOHANG);
        if (result == 0) {
            running = true;
        } else if (result > 0) {
            ptyPid = -1;
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, running));
}

void ShellBridge::execAsync(JQUTIL_NS::JQAsyncInfo &info) {
    if (info.Length() < 1 || !info[0].is_string()) {
        info.postError("Argument must be a string command.");
        return;
    }
    std::string cmd = info[0].string_value();
    ShellResult res = ShellExecutor::Execute(cmd);

    JQUTIL_NS::Bson::object obj;
    obj["code"] = res.code;
    obj["output"] = res.output;
    info.post(JQUTIL_NS::Bson(obj));
}

void ShellBridge::getBatteryInfoAsync(JQUTIL_NS::JQAsyncInfo &info) {
    const char* dirs[] = {
        "/sys/devices/platform/ff200000.i2c/i2c-0/0-0020/rk817-battery/power_supply/battery",
        "/sys/class/power_supply/battery",
        "/sys/class/power_supply/BAT0",
        "/sys/class/power_supply/maxfg"
    };
    int level = -1;
    std::string statusStr = "";

    for (int i = 0; i < 4; i++) {
        std::string capPath = std::string(dirs[i]) + "/capacity";
        std::ifstream capFile(capPath);
        if (capFile.is_open()) {
            capFile >> level;
            capFile.close();
            if (level >= 0) {
                if (level > 100) level = 100;
                std::string statPath = std::string(dirs[i]) + "/status";
                std::ifstream statFile(statPath);
                if (statFile.is_open()) {
                    std::getline(statFile, statusStr);
                    statusStr = Trim(statusStr);
                    statFile.close();
                }
                break;
            }
        }
    }

    JQUTIL_NS::Bson::object obj;
    obj["level"] = level;
    obj["status"] = statusStr;
    info.post(JQUTIL_NS::Bson(obj));
}

void ShellBridge::getFileSizeAsync(JQUTIL_NS::JQAsyncInfo &info) {
    if (info.Length() < 1 || !info[0].is_string()) {
        info.postError("Argument must be a string path.");
        return;
    }
    std::string path = info[0].string_value();
    struct stat stat_buf;
    int rc = stat(path.c_str(), &stat_buf);
    long long size = rc == 0 ? stat_buf.st_size : -1;
    info.post(JQUTIL_NS::Bson((double)size));
}

void ShellBridge::readFileChunkBase64Async(JQUTIL_NS::JQAsyncInfo &info) {
    if (info.Length() < 3 || !info[0].is_string() || !info[1].is_number() || !info[2].is_number()) {
        info.postError("Arguments: path(string), skip(number), count(number)");
        return;
    }
    std::string path = info[0].string_value();
    long long skip = info[1].number_value();
    long long count = info[2].number_value();

    std::ifstream file(path, std::ios::binary);
    if (!file.is_open()) {
        info.postError("Cannot open file");
        return;
    }
    file.seekg(skip, std::ios::beg);
    std::vector<unsigned char> buffer(count);
    file.read(reinterpret_cast<char*>(buffer.data()), count);
    size_t read_bytes = file.gcount();

    std::string b64 = Base64Encode(buffer.data(), read_bytes);
    info.post(JQUTIL_NS::Bson(b64));
}

// 1. 获取系统全量状态
void ShellBridge::getSystemStatus(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    char screenStr[32];
    snprintf(screenStr, sizeof(screenStr), "%dx%d", cfg_width, cfg_height);
    JS_SetPropertyStr(ctx, obj, "screen", JS_NewString(ctx, screenStr));

    bool adbState = !ShellExecutor::Execute("pgrep adbd").output.empty();
    bool adbAuth = !ShellExecutor::Execute("test -f /tmp/.adb_auth_verified && echo 1").output.empty();
    JS_SetPropertyStr(ctx, obj, "adbState", JS_NewBool(ctx, adbState));
    JS_SetPropertyStr(ctx, obj, "adbAuth", JS_NewBool(ctx, adbAuth));

    bool audioReady = false; std::string audioName = "未加载";
    auto res = ShellExecutor::Execute("cat /proc/asound/cards 2>/dev/null | head -2");
    if (!res.output.empty() && res.output.find("no soundcards") == std::string::npos) {
        audioReady = true; audioName = "ALSA";
    } else if (!ShellExecutor::Execute("pgrep -x audioserver").output.empty()) {
        audioReady = true; audioName = "AudioServer";
    }
    JS_SetPropertyStr(ctx, obj, "audioReady", JS_NewBool(ctx, audioReady));
    JS_SetPropertyStr(ctx, obj, "audioName", JS_NewString(ctx, audioName.c_str()));

    bool videoReady = false; std::string videoName = "未加载";
    if (!ShellExecutor::Execute("cat /sys/class/drm/card0/device/driver/module/drivers 2>/dev/null").output.empty()) {
        videoReady = true; videoName = "DRM";
    } else if (!ShellExecutor::Execute("pgrep surfaceflinger").output.empty()) {
        videoReady = true; videoName = "SurfaceFlinger";
    }
    JS_SetPropertyStr(ctx, obj, "videoReady", JS_NewBool(ctx, videoReady));
    JS_SetPropertyStr(ctx, obj, "videoName", JS_NewString(ctx, videoName.c_str()));

    res = ShellExecutor::Execute("ps | grep bluealsa | grep sbc-quality");
    int btQuality = -1;
    size_t pos = res.output.find("sbc-quality=");
    if (pos != std::string::npos && pos + 12 < res.output.length()) {
        btQuality = res.output[pos + 12] - '0';
    }
    JS_SetPropertyStr(ctx, obj, "btQuality", JS_NewInt32(ctx, btQuality));

    info.GetReturnValue().Set(obj);
}

// 1.1 获取存储信息 (参考 PenTool df -h 逻辑)
void ShellBridge::getStorageInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    auto res = ShellExecutor::Execute("df -h /userdisk / /data 2>/dev/null");

    // 解析 df -h 输出
    // Filesystem                Size      Used Available Use% Mounted on
    // /dev/mmcblk0p10          10.8G    244.5M     10.0G   2% /userdisk

    std::string total = "0 GB", used = "0 GB", free = "0 GB";
    int percent = 0;

    std::stringstream ss(res.output);
    std::string line;
    std::getline(ss, line); // 跳过表头

    while (std::getline(ss, line)) {
        std::stringstream ls(line);
        std::vector<std::string> parts;
        std::string part;
        while (ls >> part) parts.push_back(part);

        if (parts.size() >= 6) {
            // 优先使用 /userdisk，其次是 /
            if (parts[5] == "/userdisk" || (total == "0 GB" && parts[5] == "/")) {
                total = parts[1];
                used = parts[2];
                free = parts[3];
                std::string pStr = parts[4];
                if (!pStr.empty() && pStr.back() == '%') pStr.pop_back();
                try { percent = std::stoi(pStr); } catch(...) {}

                if (parts[5] == "/userdisk") break; // 找到 /userdisk 就结束
            }
        }
    }

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "total", JS_NewString(ctx, total.c_str()));
    JS_SetPropertyStr(ctx, obj, "used", JS_NewString(ctx, used.c_str()));
    JS_SetPropertyStr(ctx, obj, "free", JS_NewString(ctx, free.c_str()));
    JS_SetPropertyStr(ctx, obj, "percent", JS_NewInt32(ctx, percent));
    info.GetReturnValue().Set(obj);
}

// 1.2 获取内存信息 (解析 /proc/meminfo 以获取真实 Available 内存)
void ShellBridge::getMemoryInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::ifstream meminfo("/proc/meminfo");
    std::string line;
    long total = 0, free = 0, available = 0, buffers = 0, cached = 0;

    while (std::getline(meminfo, line)) {
        if (line.compare(0, 9, "MemTotal:") == 0) sscanf(line.c_str(), "MemTotal: %ld", &total);
        else if (line.compare(0, 8, "MemFree:") == 0) sscanf(line.c_str(), "MemFree: %ld", &free);
        else if (line.compare(0, 13, "MemAvailable:") == 0) sscanf(line.c_str(), "MemAvailable: %ld", &available);
        else if (line.compare(0, 8, "Buffers:") == 0) sscanf(line.c_str(), "Buffers: %ld", &buffers);
        else if (line.compare(0, 7, "Cached:") == 0) sscanf(line.c_str(), "Cached: %ld", &cached);
    }

    // 如果没有 MemAvailable (旧内核)，则估算：Free + Buffers + Cached
    if (available <= 0) available = free + buffers + cached;

    long used = total - available;
    int percent = (total > 0) ? (int)((used * 100) / total) : 0;

    auto formatMB = [](long kb) {
        if (kb >= 1024 * 1024) return std::to_string(kb / (1024 * 1024.0)).substr(0, 4) + " GB";
        return std::to_string(kb / 1024) + " MB";
    };

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "total", JS_NewString(ctx, formatMB(total).c_str()));
    JS_SetPropertyStr(ctx, obj, "used", JS_NewString(ctx, formatMB(used).c_str()));
    JS_SetPropertyStr(ctx, obj, "free", JS_NewString(ctx, formatMB(available).c_str()));
    JS_SetPropertyStr(ctx, obj, "percent", JS_NewInt32(ctx, percent));
    info.GetReturnValue().Set(obj);
}

void ShellBridge::getWlan0Address(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    auto res = ShellExecutor::Execute("cat /sys/class/net/wlan0/address 2>/dev/null");
    std::string mac = res.output;

    size_t start = mac.find_first_not_of(" \n\r\t");
    if (start == std::string::npos) {
        mac.clear();
    } else if (start > 0) {
        mac.erase(0, start);
    }

    if (!mac.empty()) {
        size_t end = mac.find_last_not_of(" \n\r\t");
        if (end != std::string::npos && end + 1 < mac.size()) {
            mac.erase(end + 1);
        }
    }

    info.GetReturnValue().Set(JS_NewString(ctx, mac.c_str()));
}

// 2. 注入蓝牙音质
void ShellBridge::setBtQuality(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int level = 0; JS_ToInt32(ctx, &level, info[0]);

    char cmd[1024];
    snprintf(cmd, sizeof(cmd),
        "mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom && "
        "umount /usr/bin/bluealsa 2>/dev/null; cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null; "
        "chmod 755 /data/local/bluealsa_custom/bluealsa_orig && "
        "echo '#!/bin/sh\nexec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=%d' > /data/local/bluealsa_custom/bluealsa_proxy && "
        "chmod 755 /data/local/bluealsa_custom/bluealsa_proxy && "
        "mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa && "
        "killall -9 bluealsa bluealsa_orig 2>/dev/null", level);

    auto res = ShellExecutor::Execute(cmd);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    JS_SetPropertyStr(ctx, obj, "output", JS_NewString(ctx, res.output.c_str()));
    info.GetReturnValue().Set(obj);
}

// 3. 切换 ADB
void ShellBridge::toggleAdb(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int enable = JS_ToBool(ctx, info[0]);

    if (enable > 0) {
        ShellExecutor::Execute("mkdir -p /tmp 2>/dev/null; touch /tmp/.adb_auth_verified 2>/dev/null; start adbd 2>/dev/null");
    } else {
        ShellExecutor::Execute("pkill -9 adbd 2>/dev/null; rm -f /tmp/.adb_auth_verified 2>/dev/null");
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// 4. 重载驱动
void ShellBridge::reloadDriver(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string type = cstr;
    JS_FreeCString(ctx, cstr);

    ShellResult res{-1, ""};
    if (type == "network") {
        res = ShellExecutor::Execute("insmod /system/lib/modules/bes2600.ko");
    } else if (type == "audio") {
        res = ShellExecutor::Execute("pkill audioserver 2>/dev/null; modprobe snd_soc_core; modprobe snd_pcm; modprobe snd_hda_intel; modprobe snd_usb_audio; start audioserver 2>/dev/null");
    } else if (type == "video") {
        res = ShellExecutor::Execute("pkill surfaceflinger 2>/dev/null; start surfaceflinger 2>/dev/null");
    }

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    info.GetReturnValue().Set(obj);
}

// ======== WPA Supplicant 原生控制通信 ========

static ShellResult WpaCtrlCommand(const std::string& cmd) {
    auto isDir = [](const std::string& path) -> bool {
        struct stat st {};
        return stat(path.c_str(), &st) == 0 && S_ISDIR(st.st_mode);
    };

    auto isSock = [](const std::string& path) -> bool {
        struct stat st {};
        return stat(path.c_str(), &st) == 0 && S_ISSOCK(st.st_mode);
    };

    auto trimOutput = [](ShellResult& res) {
        while (!res.output.empty() && (res.output.back() == '\n' || res.output.back() == '\r')) {
            res.output.pop_back();
        }
        while (!res.output.empty() && (res.output.front() == '\n' || res.output.front() == '\r')) {
            res.output.erase(res.output.begin());
        }
    };

    auto looksFail = [](const std::string& out) -> bool {
        const std::string t = Trim(out);
        if (t == "FAIL") return true;
        if (t.rfind("FAIL\n", 0) == 0) return true;
        if (t.rfind("FAIL\r\n", 0) == 0) return true;
        return false;
    };

    auto wpaCtrlSocketPaths = [](const std::string& ifname) -> std::vector<std::string> {
        std::vector<std::string> dirs = {
            "/var/run/wpa_supplicant",
            "/run/wpa_supplicant",
            "/tmp/wpa_supplicant"
        };
        std::vector<std::string> paths;
        paths.reserve(dirs.size() * 2);
        for (const auto& dir : dirs) {
            paths.push_back(dir + "/" + ifname);
            paths.push_back(dir + "/global");
        }
        return paths;
    };

    auto wpaCtrlSendRecv = [&](const std::string& remotePath, const std::string& request, int timeoutMs) -> ShellResult {
        ShellResult res{-1, ""};

        const int fd = socket(AF_UNIX, SOCK_DGRAM, 0);
        if (fd < 0) {
            res.output = std::string("Error: socket() failed: ") + std::strerror(errno);
            return res;
        }

        sockaddr_un local ;
        local.sun_family = AF_UNIX;
        std::string localPath = std::string("/tmp/wpa_ctrl_") + std::to_string(getpid()) + "_" +
                                std::to_string(std::chrono::steady_clock::now().time_since_epoch().count());
        if (localPath.size() >= sizeof(local.sun_path)) {
            close(fd);
            res.output = "Error: local socket path too long";
            return res;
        }
        std::snprintf(local.sun_path, sizeof(local.sun_path), "%s", localPath.c_str());
        unlink(local.sun_path);
        if (bind(fd, reinterpret_cast<sockaddr*>(&local), sizeof(local)) < 0) {
            close(fd);
            res.output = std::string("Error: bind() failed: ") + std::strerror(errno);
            return res;
        }

        sockaddr_un remote {};
        remote.sun_family = AF_UNIX;
        if (remotePath.size() >= sizeof(remote.sun_path)) {
            unlink(local.sun_path);
            close(fd);
            res.output = "Error: remote socket path too long";
            return res;
        }
        std::snprintf(remote.sun_path, sizeof(remote.sun_path), "%s", remotePath.c_str());
        if (connect(fd, reinterpret_cast<sockaddr*>(&remote), sizeof(remote)) < 0) {
            unlink(local.sun_path);
            close(fd);
            res.output = std::string("Error: connect() failed: ") + std::strerror(errno);
            return res;
        }

        if (!SendAll(fd, request)) {
            unlink(local.sun_path);
            close(fd);
            res.output = "Error: send() failed";
            return res;
        }

        pollfd pfd {};
        pfd.fd = fd;
        pfd.events = POLLIN;
        const int pr = poll(&pfd, 1, timeoutMs);
        if (pr <= 0 || !(pfd.revents & POLLIN)) {
            unlink(local.sun_path);
            close(fd);
            res.output = "Error: wpa_ctrl timeout";
            return res;
        }

        std::vector<char> buffer;
        buffer.resize(65535);
        const ssize_t n = recv(fd, buffer.data(), buffer.size(), 0);
        if (n < 0) {
            unlink(local.sun_path);
            close(fd);
            res.output = std::string("Error: recv() failed: ") + std::strerror(errno);
            return res;
        }

        unlink(local.sun_path);
        close(fd);

        res.code = 0;
        res.output.assign(buffer.data(), static_cast<size_t>(n));
        trimOutput(res);
        if (looksFail(res.output)) res.code = 1;
        return res;
    };

    const std::string ifname = "wlan0";

    static std::string cachedCtrlSockPath;
    if (!cachedCtrlSockPath.empty() && isSock(cachedCtrlSockPath)) {
        auto res = wpaCtrlSendRecv(cachedCtrlSockPath, cmd, 300);
        if (res.code == 0 || looksFail(res.output)) return res;
        cachedCtrlSockPath.clear();
    }

    for (const auto& p : wpaCtrlSocketPaths(ifname)) {
        if (!isSock(p)) continue;
        auto res = wpaCtrlSendRecv(p, cmd, 300);
        if (res.code == 0 || looksFail(res.output)) {
            cachedCtrlSockPath = p;
            return res;
        }
    }

    static std::string cachedWpaCliPrefix;
    if (!cachedWpaCliPrefix.empty()) {
        ShellResult res = ShellExecutor::Execute(cachedWpaCliPrefix + " " + cmd);
        trimOutput(res);
        if (res.code == 0 && looksFail(res.output)) res.code = 1;
        if (res.code == 0 || looksFail(res.output)) return res;
        cachedWpaCliPrefix.clear();
    }

    std::vector<std::string> wpaCliBins = {"wpa_cli", "/usr/sbin/wpa_cli", "/sbin/wpa_cli", "/bin/wpa_cli"};
    std::vector<std::string> ctrlDirs = {"/var/run/wpa_supplicant", "/run/wpa_supplicant", "/tmp/wpa_supplicant"};

    for (const auto& dir : ctrlDirs) {
        if (!isDir(dir)) continue;
        for (const auto& bin : wpaCliBins) {
            std::string prefix = bin + " -i " + ifname + " -p " + dir;
            ShellResult res = ShellExecutor::Execute(prefix + " " + cmd);
            trimOutput(res);
            if (res.code == 0 && looksFail(res.output)) res.code = 1;
            if (res.code == 0 || looksFail(res.output)) {
                cachedWpaCliPrefix = prefix;
                return res;
            }
        }
    }

    for (const auto& bin : wpaCliBins) {
        std::string prefix = bin + " -i " + ifname;
        ShellResult res = ShellExecutor::Execute(prefix + " " + cmd);
        trimOutput(res);
        if (res.code == 0 && looksFail(res.output)) res.code = 1;
        if (res.code == 0 || looksFail(res.output)) {
            cachedWpaCliPrefix = prefix;
            return res;
        }
    }

    ShellResult res{-1, "Error: no usable wpa_supplicant control method"};
    return res;
}

static JSValue ShellResultToJS(JSContext* ctx, const ShellResult& res) {
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    JS_SetPropertyStr(ctx, obj, "output", JS_NewString(ctx, res.output.c_str()));
    return obj;
}

void ShellBridge::wifiScan(JQUTIL_NS::JQFunctionInfo &info) {
    auto res = WpaCtrlCommand("SCAN");
    info.GetReturnValue().Set(ShellResultToJS(info.GetContext(), res));
}

void ShellBridge::wifiScanResults(JQUTIL_NS::JQFunctionInfo &info) {
    auto res = WpaCtrlCommand("SCAN_RESULTS");
    info.GetReturnValue().Set(ShellResultToJS(info.GetContext(), res));
}

void ShellBridge::wifiStatus(JQUTIL_NS::JQFunctionInfo &info) {
    auto res = WpaCtrlCommand("STATUS");
    info.GetReturnValue().Set(ShellResultToJS(info.GetContext(), res));
}

void ShellBridge::wifiAddNetwork(JQUTIL_NS::JQFunctionInfo &info) {
    auto res = WpaCtrlCommand("ADD_NETWORK");
    info.GetReturnValue().Set(ShellResultToJS(info.GetContext(), res));
}

void ShellBridge::wifiSetNetwork(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 3) {
        info.GetReturnValue().Set(ShellResultToJS(ctx, ShellResult{-1, "需要 3 个参数: id, var, val"}));
        return;
    }
    const char* id = JS_ToCString(ctx, info[0]);
    const char* var = JS_ToCString(ctx, info[1]);
    const char* val = JS_ToCString(ctx, info[2]);
    if (!id || !var || !val) {
        if (id) JS_FreeCString(ctx, id);
        if (var) JS_FreeCString(ctx, var);
        if (val) JS_FreeCString(ctx, val);
        return;
    }
    std::string cmd = "SET_NETWORK ";
    cmd += id; cmd += " "; cmd += var; cmd += " "; cmd += val;
    JS_FreeCString(ctx, id); JS_FreeCString(ctx, var); JS_FreeCString(ctx, val);
    auto res = WpaCtrlCommand(cmd);
    info.GetReturnValue().Set(ShellResultToJS(ctx, res));
}

void ShellBridge::wifiEnableNetwork(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        info.GetReturnValue().Set(ShellResultToJS(ctx, ShellResult{-1, "需要 network id"}));
        return;
    }
    const char* id = JS_ToCString(ctx, info[0]);
    if (!id) return;
    std::string cmd = "ENABLE_NETWORK "; cmd += id;
    JS_FreeCString(ctx, id);
    auto res = WpaCtrlCommand(cmd);
    info.GetReturnValue().Set(ShellResultToJS(ctx, res));
}

void ShellBridge::wifiDisconnect(JQUTIL_NS::JQFunctionInfo &info) {
    auto res = WpaCtrlCommand("DISCONNECT");
    info.GetReturnValue().Set(ShellResultToJS(info.GetContext(), res));
}

void ShellBridge::wifiSaveConfig(JQUTIL_NS::JQFunctionInfo &info) {
    auto res = WpaCtrlCommand("SAVE_CONFIG");
    info.GetReturnValue().Set(ShellResultToJS(info.GetContext(), res));
}

// 供 bridge.cpp 调用，封装了模板创建过程
JSValue ShellBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Shell");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new ShellBridge();
    });

    tpl->SetProtoMethod("exec", &ShellBridge::exec);
    tpl->SetProtoMethodPromise("execAsync", &ShellBridge::execAsync);
    tpl->SetProtoMethod("openPty", &ShellBridge::openPty);
    tpl->SetProtoMethod("writePty", &ShellBridge::writePty);
    tpl->SetProtoMethod("readPty", &ShellBridge::readPty);
    tpl->SetProtoMethod("closePty", &ShellBridge::closePty);
    tpl->SetProtoMethod("resizePty", &ShellBridge::resizePty);
    tpl->SetProtoMethod("isPtyRunning", &ShellBridge::isPtyRunning);
    tpl->SetProtoMethod("getStorageInfo", &ShellBridge::getStorageInfo);
    tpl->SetProtoMethod("getMemoryInfo", &ShellBridge::getMemoryInfo);
    tpl->SetProtoMethodPromise("getBatteryInfoAsync", &ShellBridge::getBatteryInfoAsync);
    tpl->SetProtoMethodPromise("getFileSizeAsync", &ShellBridge::getFileSizeAsync);
    tpl->SetProtoMethodPromise("readFileChunkBase64Async", &ShellBridge::readFileChunkBase64Async);
    tpl->SetProtoMethod("getSystemStatus", &ShellBridge::getSystemStatus);
    tpl->SetProtoMethod("getWlan0Address", &ShellBridge::getWlan0Address);
    tpl->SetProtoMethod("setBtQuality", &ShellBridge::setBtQuality);
    tpl->SetProtoMethod("toggleAdb", &ShellBridge::toggleAdb);
    tpl->SetProtoMethod("reloadDriver", &ShellBridge::reloadDriver);

    tpl->SetProtoMethod("getScreenSize", &ShellBridge::getScreenSize);

    tpl->SetProtoMethod("startLocalHttpServer", &ShellBridge::startLocalHttpServer);
    tpl->SetProtoMethod("stopLocalHttpServer", &ShellBridge::stopLocalHttpServer);
    tpl->SetProtoMethod("getLocalHttpServerInfo", &ShellBridge::getLocalHttpServerInfo);
    tpl->SetProtoMethod("getLocalFileUrl", &ShellBridge::getLocalFileUrl);
    tpl->SetProtoMethod("getAbsoluteFileUrl", &ShellBridge::getAbsoluteFileUrl);
    tpl->SetProtoMethod("getAudioProxyUrl", &ShellBridge::getAudioProxyUrl);
    tpl->SetProtoMethod("openSystemVideo", &ShellBridge::openSystemVideo);

    tpl->SetProtoMethod("wifiScan", &ShellBridge::wifiScan);
    tpl->SetProtoMethod("wifiScanResults", &ShellBridge::wifiScanResults);
    tpl->SetProtoMethod("wifiStatus", &ShellBridge::wifiStatus);
    tpl->SetProtoMethod("wifiAddNetwork", &ShellBridge::wifiAddNetwork);
    tpl->SetProtoMethod("wifiSetNetwork", &ShellBridge::wifiSetNetwork);
    tpl->SetProtoMethod("wifiEnableNetwork", &ShellBridge::wifiEnableNetwork);
    tpl->SetProtoMethod("wifiDisconnect", &ShellBridge::wifiDisconnect);
    tpl->SetProtoMethod("wifiSaveConfig", &ShellBridge::wifiSaveConfig);

    return tpl->CallConstructor();
}
