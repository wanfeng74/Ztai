#include "Log/Log.h"

#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <fcntl.h>
#include <mutex>
#include <string>
#include <unistd.h>

namespace {

constexpr long kLogFileMaxBytes = 2 * 1024 * 1024;
FILE* g_logFile = nullptr;
std::mutex g_logMutex;
int g_logLevel = LOG_ERROR;

const char* levelName(int level) {
    switch (level) {
        case LOG_NET: return "N";
        case LOG_DEBUG: return "D";
        case LOG_INFO: return "I";
        case LOG_WARN: return "W";
        case LOG_ERROR: return "E";
        default: return "?";
    }
}

void rotateLogFileLocked() {
    if (!g_logFile || std::fseek(g_logFile, 0, SEEK_END) != 0) return;
    const long size = std::ftell(g_logFile);
    if (size <= kLogFileMaxBytes) return;

    std::fclose(g_logFile);
    g_logFile = nullptr;
    const std::string rotatedPath = std::string(LOLI_LOG_PATH) + ".1";
    (void)std::rename(LOLI_LOG_PATH, rotatedPath.c_str());
    g_logFile = std::fopen(LOLI_LOG_PATH, "a");
}

}  // namespace

void loli_log_init() {
    std::lock_guard<std::mutex> lock(g_logMutex);
    if (g_logFile) return;

    (void)::system("mkdir -p /userdata/applog 2>/dev/null");
    g_logFile = std::fopen(LOLI_LOG_PATH, "a");
    if (!g_logFile) {
        std::fprintf(stderr, "[loli] cannot open %s: %s\n", LOLI_LOG_PATH, std::strerror(errno));
    } else {
        rotateLogFileLocked();
    }

    FILE* levelFile = std::fopen("/userdata/applog/loglevel", "r");
    if (levelFile) {
        int savedLevel = LOG_ERROR;
        if (std::fscanf(levelFile, "%d", &savedLevel) == 1 &&
            savedLevel >= LOG_NET && savedLevel <= LOG_ERROR) {
            g_logLevel = savedLevel;
        }
        std::fclose(levelFile);
    }

    if (g_logFile) {
        char timestamp[64] = {};
        const std::time_t now = std::time(nullptr);
        const std::tm* local = std::localtime(&now);
        if (local) std::strftime(timestamp, sizeof(timestamp), "%Y-%m-%d %H:%M:%S", local);
        std::fprintf(g_logFile, "\n=== LoliAPP 启动 %s 日志等级=%d (%s) ===\n",
                     timestamp, g_logLevel, levelName(g_logLevel));
        std::fflush(g_logFile);
    }
}

void loli_log_l(int level, const char* fmt, ...) {
    char message[2048];
    va_list args;
    va_start(args, fmt);
    std::vsnprintf(message, sizeof(message), fmt, args);
    va_end(args);

    std::lock_guard<std::mutex> lock(g_logMutex);
    if (level < g_logLevel) return;

    std::fprintf(stderr, "[%s] %s\n", levelName(level), message);
    if (!g_logFile) return;
    rotateLogFileLocked();
    if (g_logFile) {
        std::fprintf(g_logFile, "[%s] %s\n", levelName(level), message);
        std::fflush(g_logFile);
    }
}

void loli_set_log_level(int level) {
    if (level < LOG_NET) level = LOG_NET;
    if (level > LOG_ERROR) level = LOG_ERROR;
    {
        std::lock_guard<std::mutex> lock(g_logMutex);
        g_logLevel = level;
    }

    FILE* levelFile = std::fopen("/userdata/applog/loglevel", "w");
    if (levelFile) {
        std::fprintf(levelFile, "%d\n", level);
        std::fclose(levelFile);
    }
    LOG_E("[Log] 日志等级已设置为 %d (%s)", level, levelName(level));
}

int loli_get_log_level() {
    std::lock_guard<std::mutex> lock(g_logMutex);
    return g_logLevel;
}

int loli_log_open_child_stderr() {
    return ::open(LOLI_LOG_PATH, O_WRONLY | O_CREAT | O_APPEND, 0644);
}
