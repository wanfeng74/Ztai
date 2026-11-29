#ifndef LOLIAPP_LOG_H
#define LOLIAPP_LOG_H

#include <cstdarg>

#define LOLI_LOG_PATH "/userdata/applog/LoliAPP.log"

// Lower numeric values are more verbose. Messages at or above the configured
// level are written to stderr and the shared log file.
#define LOG_NET    0
#define LOG_DEBUG  1
#define LOG_INFO   2
#define LOG_WARN   3
#define LOG_ERROR  4

void loli_log_init();
void loli_log_l(int level, const char* fmt, ...) __attribute__((format(printf, 2, 3)));
void loli_set_log_level(int level);
int loli_get_log_level();
int loli_log_open_child_stderr();

#define LOG_N(fmt, ...) loli_log_l(LOG_NET, fmt, ##__VA_ARGS__)
#define LOG_D(fmt, ...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)
#define LOG_I(fmt, ...) loli_log_l(LOG_INFO, fmt, ##__VA_ARGS__)
#define LOG_W(fmt, ...) loli_log_l(LOG_WARN, fmt, ##__VA_ARGS__)
#define LOG_E(fmt, ...) loli_log_l(LOG_ERROR, fmt, ##__VA_ARGS__)

#define VLOG(fmt, ...)   loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_D(fmt, ...) loli_log_l(LOG_DEBUG, "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_I(fmt, ...) loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_W(fmt, ...) loli_log_l(LOG_WARN,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_E(fmt, ...) loli_log_l(LOG_ERROR, "[Video] " fmt, ##__VA_ARGS__)

#define loli_log(fmt, ...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)
#define LOLI_LOG(fmt, ...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)

#endif
