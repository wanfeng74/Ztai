#pragma once

// Legacy include path retained for platform modules. The implementation and
// five-level policy live in the shared Log module.
#include "Log/Log.h"

// Older Audio implementations used these names; keep them source-compatible
// while preserving stable's level ordering.
#ifndef LOG_ALL
#define LOG_ALL LOG_INFO
#endif
#ifndef LOG_ERR
#define LOG_ERR LOG_ERROR
#endif
#ifndef LOG_FATAL
#define LOG_FATAL LOG_ERROR
#endif
