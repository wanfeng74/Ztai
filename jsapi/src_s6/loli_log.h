/**
 * loli_log.h — LoliAPP S6 运行时日志工具
 *
 * 日志等级（level >= current_log_level 时才写入文件）：
 *   LOG_NET   = 0  网络请求/响应
 *   LOG_DEBUG = 1  调试信息
 *   LOG_INFO  = 2  普通运行信息
 *   LOG_WARN  = 3  警告
 *   LOG_ERROR = 4  错误（默认等级）
 *
 * 示例：current=0 → 0~4 全记录；current=1 → 1~4；current=4 → 仅 ERROR。
 * 持久化：等级保存在 /userdata/applog/loglevel
 */
#pragma once
#include <cstdarg>

#define LOG_NET    0
#define LOG_DEBUG  1
#define LOG_INFO   2
#define LOG_WARN   3
#define LOG_ERROR  4

void loli_log_init();
void loli_log_l(int level, const char* fmt, ...) __attribute__((format(printf, 2, 3)));
void loli_set_log_level(int level);
int  loli_get_log_level();

// 便捷宏
#define LOG_N(fmt,...) loli_log_l(LOG_NET,   fmt, ##__VA_ARGS__)
#define LOG_D(fmt,...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)
#define LOG_I(fmt,...) loli_log_l(LOG_INFO,  fmt, ##__VA_ARGS__)
#define LOG_W(fmt,...) loli_log_l(LOG_WARN,  fmt, ##__VA_ARGS__)
#define LOG_E(fmt,...) loli_log_l(LOG_ERROR, fmt, ##__VA_ARGS__)

// Video 模块专用宏
#define VLOG(fmt,...)   loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_D(fmt,...) loli_log_l(LOG_DEBUG, "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_I(fmt,...) loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_W(fmt,...) loli_log_l(LOG_WARN,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_E(fmt,...) loli_log_l(LOG_ERROR, "[Video] " fmt, ##__VA_ARGS__)

// 兼容旧代码（映射到 DEBUG 级别）
#define loli_log(fmt,...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)
#define LOLI_LOG(fmt,...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)
