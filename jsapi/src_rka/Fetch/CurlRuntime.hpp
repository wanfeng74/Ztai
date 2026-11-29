#pragma once

#include <curl/curl.h>

#include <mutex>
#include <string>

class CurlRuntime {
public:
    static CurlRuntime& Instance();

    bool EnsureLoaded();
    const std::string& GetLoadError() const { return loadError_; }

    CURL* EasyInit() const;
    void EasyCleanup(CURL* handle) const;
    CURLcode EasyPerform(CURL* handle) const;
    const char* EasyStrerror(CURLcode code) const;
    struct curl_slist* SlistAppend(struct curl_slist* list, const char* header) const;
    void SlistFreeAll(struct curl_slist* list) const;
    CURLcode EasySend(CURL* handle, const void* buffer, size_t length, size_t* sent) const;
    CURLcode EasyRecv(CURL* handle, void* buffer, size_t length, size_t* received) const;

    template <typename T>
    CURLcode EasySetopt(CURL* handle, CURLoption option, T value) const {
        if (!easySetopt_) return CURLE_FAILED_INIT;
        return easySetopt_(handle, option, value);
    }

    template <typename T>
    CURLcode EasyGetinfo(CURL* handle, CURLINFO info, T value) const {
        if (!easyGetinfo_) return CURLE_FAILED_INIT;
        return easyGetinfo_(handle, info, value);
    }

private:
    CurlRuntime() = default;
    ~CurlRuntime();
    CurlRuntime(const CurlRuntime&) = delete;
    CurlRuntime& operator=(const CurlRuntime&) = delete;

    bool Load();
    bool ResolveSymbol(void** slot, const char* name);

    mutable std::once_flag loadOnce_;
    bool loaded_ = false;
    void* handle_ = nullptr;
    std::string loadError_;

    using CurlEasyInitFn = CURL* (*)();
    using CurlEasyCleanupFn = void (*)(CURL*);
    using CurlEasyPerformFn = CURLcode (*)(CURL*);
    using CurlEasyStrerrorFn = const char* (*)(CURLcode);
    using CurlEasySetoptFn = CURLcode (*)(CURL*, CURLoption, ...);
    using CurlEasyGetinfoFn = CURLcode (*)(CURL*, CURLINFO, ...);
    using CurlSlistAppendFn = curl_slist* (*)(curl_slist*, const char*);
    using CurlSlistFreeAllFn = void (*)(curl_slist*);
    using CurlEasySendFn = CURLcode (*)(CURL*, const void*, size_t, size_t*);
    using CurlEasyRecvFn = CURLcode (*)(CURL*, void*, size_t, size_t*);

    CurlEasyInitFn easyInit_ = nullptr;
    CurlEasyCleanupFn easyCleanup_ = nullptr;
    CurlEasyPerformFn easyPerform_ = nullptr;
    CurlEasyStrerrorFn easyStrerror_ = nullptr;
    CurlEasySetoptFn easySetopt_ = nullptr;
    CurlEasyGetinfoFn easyGetinfo_ = nullptr;
    CurlSlistAppendFn slistAppend_ = nullptr;
    CurlSlistFreeAllFn slistFreeAll_ = nullptr;
    CurlEasySendFn easySend_ = nullptr;
    CurlEasyRecvFn easyRecv_ = nullptr;
};
