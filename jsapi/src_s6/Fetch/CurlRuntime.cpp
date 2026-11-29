#include "CurlRuntime.hpp"

#ifndef _WIN32
#include <dlfcn.h>
#include <limits.h>
#include <unistd.h>
#endif

#include <algorithm>
#include <cstdlib>
#include <sstream>
#include <string>
#include <vector>

namespace {

std::string DirName(const std::string& path) {
    size_t pos = path.find_last_of('/');
    if (pos == std::string::npos) return "";
    return path.substr(0, pos);
}

void AppendUnique(std::vector<std::string>* dirs, const std::string& dir) {
    if (dir.empty()) return;
    if (std::find(dirs->begin(), dirs->end(), dir) == dirs->end()) {
        dirs->push_back(dir);
    }
}

std::vector<std::string> BuildCurlCandidates() {
    std::vector<std::string> candidates;
    const char* envDir = getenv("LOLIAPP_JSAPI_LIBDIR");
    const char* device = getenv("LOLIAPP_DEVICE");
    std::vector<std::string> baseDirs;

    if (envDir && envDir[0]) {
        AppendUnique(&baseDirs, envDir);
    }

#ifndef _WIN32
    Dl_info info {};
    if (dladdr(reinterpret_cast<void*>(&CurlRuntime::Instance), &info) != 0 && info.dli_fname) {
        std::string moduleDir = DirName(info.dli_fname);
        if (!moduleDir.empty()) {
            AppendUnique(&baseDirs, moduleDir);
            AppendUnique(&baseDirs, moduleDir + "/../lib");
            if (device && device[0]) {
                AppendUnique(&baseDirs, moduleDir + "/../../deps/" + std::string(device) + "/lib");
            }
            AppendUnique(&baseDirs, moduleDir + "/../../deps/s6/lib");
            AppendUnique(&baseDirs, moduleDir + "/../../deps/a6/lib");
        }
    }

    char cwd[PATH_MAX] = {0};
    if (getcwd(cwd, sizeof(cwd)) != nullptr) {
        std::string cwdRoot(cwd);
        if (device && device[0]) {
            AppendUnique(&baseDirs, cwdRoot + "/jsapi/deps/" + std::string(device) + "/lib");
        }
        AppendUnique(&baseDirs, cwdRoot + "/jsapi/deps/s6/lib");
        AppendUnique(&baseDirs, cwdRoot + "/jsapi/deps/a6/lib");
        AppendUnique(&baseDirs, cwdRoot + "/jsapi/lib");
        AppendUnique(&baseDirs, cwdRoot + "/ui/libs");
    }
#endif

    const char* names[] = { "libcurl.so", "libcurl.so.4" };
    for (const auto& dir : baseDirs) {
        for (const char* name : names) {
            candidates.push_back(dir + "/" + name);
        }
    }
    for (const char* name : names) {
        candidates.emplace_back(name);
    }
    return candidates;
}

}  // namespace

CurlRuntime& CurlRuntime::Instance() {
    static CurlRuntime runtime;
    return runtime;
}

CurlRuntime::~CurlRuntime() {
#ifndef _WIN32
    if (handle_) {
        dlclose(handle_);
        handle_ = nullptr;
    }
#endif
}

bool CurlRuntime::EnsureLoaded() {
    std::call_once(loadOnce_, [this]() {
        loaded_ = Load();
    });
    return loaded_;
}

bool CurlRuntime::Load() {
#ifdef _WIN32
    loadError_ = "CurlRuntime only supports dlopen on Linux in this build";
    return false;
#else
    auto candidates = BuildCurlCandidates();
    std::ostringstream err;

    for (const auto& candidate : candidates) {
        handle_ = dlopen(candidate.c_str(), RTLD_GLOBAL | RTLD_NOW);
        if (handle_) {
            break;
        }
        const char* dlErr = dlerror();
        if (dlErr && candidate.find('/') != std::string::npos) {
            err << candidate << ": " << dlErr << '\n';
        }
    }

    if (!handle_) {
        loadError_ = err.str().empty() ? "Failed to load libcurl.so" : err.str();
        return false;
    }

    if (!ResolveSymbol(reinterpret_cast<void**>(&easyInit_), "curl_easy_init") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easyCleanup_), "curl_easy_cleanup") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easyPerform_), "curl_easy_perform") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easyStrerror_), "curl_easy_strerror") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easySetopt_), "curl_easy_setopt") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easyGetinfo_), "curl_easy_getinfo") ||
        !ResolveSymbol(reinterpret_cast<void**>(&slistAppend_), "curl_slist_append") ||
        !ResolveSymbol(reinterpret_cast<void**>(&slistFreeAll_), "curl_slist_free_all") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easySend_), "curl_easy_send") ||
        !ResolveSymbol(reinterpret_cast<void**>(&easyRecv_), "curl_easy_recv")) {
        dlclose(handle_);
        handle_ = nullptr;
        return false;
    }

    loadError_.clear();
    return true;
#endif
}

bool CurlRuntime::ResolveSymbol(void** slot, const char* name) {
#ifdef _WIN32
    (void)slot;
    (void)name;
    return false;
#else
    dlerror();
    *slot = dlsym(handle_, name);
    const char* err = dlerror();
    if (err || !*slot) {
        loadError_ = std::string("Failed to resolve ") + name + ": " + (err ? err : "unknown error");
        return false;
    }
    return true;
#endif
}

CURL* CurlRuntime::EasyInit() const {
    return easyInit_ ? easyInit_() : nullptr;
}

void CurlRuntime::EasyCleanup(CURL* handle) const {
    if (easyCleanup_ && handle) {
        easyCleanup_(handle);
    }
}

CURLcode CurlRuntime::EasyPerform(CURL* handle) const {
    return easyPerform_ ? easyPerform_(handle) : CURLE_FAILED_INIT;
}

const char* CurlRuntime::EasyStrerror(CURLcode code) const {
    return easyStrerror_ ? easyStrerror_(code) : "curl runtime not loaded";
}

struct curl_slist* CurlRuntime::SlistAppend(struct curl_slist* list, const char* header) const {
    return slistAppend_ ? slistAppend_(list, header) : nullptr;
}

void CurlRuntime::SlistFreeAll(struct curl_slist* list) const {
    if (slistFreeAll_ && list) {
        slistFreeAll_(list);
    }
}

CURLcode CurlRuntime::EasySend(CURL* handle, const void* buffer, size_t length, size_t* sent) const {
    return easySend_ ? easySend_(handle, buffer, length, sent) : CURLE_FAILED_INIT;
}

CURLcode CurlRuntime::EasyRecv(CURL* handle, void* buffer, size_t length, size_t* received) const {
    return easyRecv_ ? easyRecv_(handle, buffer, length, received) : CURLE_FAILED_INIT;
}
