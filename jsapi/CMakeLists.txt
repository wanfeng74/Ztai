cmake_minimum_required(VERSION 3.10)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)

# ==============================================
# 【CMake交叉编译铁则：所有核心配置必须放在project()之前！】
set(CMAKE_DEPEND_INFO_SKIP 1)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
# ==============================================
# 1. 读取环境变量，定位交叉编译器
if(NOT DEFINED ENV{CROSS_TOOLCHAIN_PREFIX})
    message(FATAL_ERROR "CROSS_TOOLCHAIN_PREFIX environment variable is not set.")
endif()
set(CMAKE_C_COMPILER "$ENV{CROSS_TOOLCHAIN_PREFIX}gcc")
set(CMAKE_CXX_COMPILER "$ENV{CROSS_TOOLCHAIN_PREFIX}g++")

# 2. 【核心！让编译器自己输出原生SYSROOT，100%匹配内置路径，彻底解决#include_next问题】
execute_process(
    COMMAND ${CMAKE_C_COMPILER} -print-sysroot
    OUTPUT_VARIABLE GCC_NATIVE_SYSROOT
    OUTPUT_STRIP_TRAILING_WHITESPACE
)
# 自动从编译器获取目标三元组（适配 x7/aarch64 和 s6/armv7，无需手动维护）
execute_process(
    COMMAND ${CMAKE_C_COMPILER} -dumpmachine
    OUTPUT_VARIABLE GCC_TARGET_TRIPLE
    OUTPUT_STRIP_TRAILING_WHITESPACE
)
if(GCC_TARGET_TRIPLE MATCHES "^aarch64")
    set(DETECTED_PROCESSOR "aarch64")
else()
    set(DETECTED_PROCESSOR "arm")
endif()

set(CMAKE_SYSTEM_NAME Linux)
set(CMAKE_SYSTEM_PROCESSOR "${DETECTED_PROCESSOR}")
set(CMAKE_SYSROOT "${GCC_NATIVE_SYSROOT}")

# 3. 强制给编译器传递sysroot参数，和系统gcc行为完全一致
set(CMAKE_SYSROOT_FLAG "--sysroot=${CMAKE_SYSROOT}")
set(CMAKE_C_FLAGS "${CMAKE_C_FLAGS} ${CMAKE_SYSROOT_FLAG}")
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} ${CMAKE_SYSROOT_FLAG}")

# 4. 交叉编译搜索规则：只从工具链找系统库，不碰主机系统
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_PACKAGE ONLY)

# 额外库搜索路径（匹配工具链目录结构，TARGET_TRIPLE 自动检测）
get_filename_component(TOOLCHAIN_BIN_DIR "${CMAKE_C_COMPILER}" DIRECTORY)
get_filename_component(TOOLCHAIN_ROOT_DIR "${TOOLCHAIN_BIN_DIR}" DIRECTORY)
set(TARGET_TRIPLE "${GCC_TARGET_TRIPLE}")
set(TOOLCHAIN_TARGET_DIR "${TOOLCHAIN_ROOT_DIR}/${TARGET_TRIPLE}")

# DEPS_ROOT 由 build.sh 通过 -D 传入，指向 deps/x7 或 deps/s6。
# CVI 交叉编译（bootlin armv7，本机无真机 deps）用 deps_stub 链接桩：
# 仅在目录存在时兜底（libcurl/libsqlite3 空 ELF 桩 + 头文件，真库由笔机运行时提供）。
if(NOT DEFINED DEPS_ROOT)
    if(EXISTS "${CMAKE_SOURCE_DIR}/deps_stub")
        set(DEPS_ROOT "${CMAKE_SOURCE_DIR}/deps_stub")
    else()
        set(DEPS_ROOT "${CMAKE_SOURCE_DIR}/lib")
    endif()
endif()

# Rime 依赖（librime/boost/leveldb/marisa/opencc/yaml-cpp/miniz）静态库
# 供 Spell 引擎内部调用 librime API
if(NOT DEFINED RIME_DEPS_ROOT)
    set(RIME_DEPS_ROOT "${DEPS_ROOT}/rime")
endif()

set(CMAKE_FIND_ROOT_PATH
    "${TOOLCHAIN_TARGET_DIR}/libc"
    "${TOOLCHAIN_TARGET_DIR}/sysroot"
    "${TOOLCHAIN_TARGET_DIR}"
    "${DEPS_ROOT}/lib"
    "${RIME_DEPS_ROOT}/lib"
)

# 5. 【修复红色高亮：用系统shell的echo -e，兼容所有cmake版本，无命令报错】
execute_process(COMMAND echo -e "\\033[31m==================================================\\033[0m")
execute_process(COMMAND echo -e "\\033[31m【交叉编译关键变量排查（红色高亮）】\\033[0m")
execute_process(COMMAND echo -e "\\033[31m==================================================\\033[0m")
execute_process(COMMAND echo -e "\\033[31m1. 交叉编译器前缀: $ENV{CROSS_TOOLCHAIN_PREFIX}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m2. C编译器路径: ${CMAKE_C_COMPILER}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m3. C++编译器路径: ${CMAKE_CXX_COMPILER}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m4. 编译器原生SYSROOT: ${GCC_NATIVE_SYSROOT}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m5. 目标三元组(自动): ${GCC_TARGET_TRIPLE}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m6. 处理器架构(自动): ${DETECTED_PROCESSOR}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m7. 工具链目标目录: ${TOOLCHAIN_TARGET_DIR}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m8. 系统库搜索根路径: ${CMAKE_FIND_ROOT_PATH}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m==================================================\\033[0m")

# ==============================================
# 项目定义
# ==============================================
project(jsapi_langningchen C CXX)
set(CMAKE_DEPEND_INFO_SKIP 1)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
set(CMAKE_DEPEND_INFO_SKIP 1)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
set(LIB_NAME jsapi_bridge)
set(MID_LIB_NAME iot_sdk_lib)

set(IOT_UI_SDK_PATH "${CMAKE_SOURCE_DIR}/iot-miniapp-sdk")

# 根据目标架构选择源码/头文件目录
#   aarch64 (x7/rk)  → src/
#   arm     (a6/s6)  → src/ 打底 + src_s6/ 同名覆盖/追加
#   arm rka (RV1106 uClibc) → src/ 打底 + src_rka/ 覆盖（独立 Audio 引擎、
#                            RKA 专用 SysVolume/AudioOutputManager；传 -DPLATFORM=rka 启用）
#   不传 -DPLATFORM 时，arm 走默认 src_s6（CVI/a6），aarch64 走 src；既有构建零影响。
if(NOT DEFINED PLATFORM)
    set(PLATFORM "")
endif()
if(DETECTED_PROCESSOR STREQUAL "aarch64")
    set(JSAPI_SRC_DIR "${CMAKE_SOURCE_DIR}/src")
    message("📁 源码目录: src/ (x7/rk, aarch64)")
    include_directories(${JSAPI_SRC_DIR})
elseif(PLATFORM STREQUAL "rka")
    set(JSAPI_BASE_DIR     "${CMAKE_SOURCE_DIR}/src")
    set(JSAPI_PLATFORM_DIR "${CMAKE_SOURCE_DIR}/src_rka")
    message("📁 源码目录: src/ 打底 + src_rka/ 覆盖 (rka, armv7 uClibc)")
    include_directories(${JSAPI_PLATFORM_DIR} ${JSAPI_BASE_DIR})
else()
    set(JSAPI_BASE_DIR     "${CMAKE_SOURCE_DIR}/src")
    set(JSAPI_PLATFORM_DIR "${CMAKE_SOURCE_DIR}/src_s6")
    message("📁 源码目录: src/ 打底 + src_s6/ 覆盖 (a6/s6, arm)")
    # s6 头文件优先，确保 Video.h/Fetch.hpp 等覆盖 x7 版本
    include_directories(${JSAPI_PLATFORM_DIR} ${JSAPI_BASE_DIR})
endif()

include_directories(${DEPS_ROOT}/include)
include_directories(${RIME_DEPS_ROOT}/include)

# 项目本地库，只在项目目录找，不碰工具链系统库
find_library(CURL_LIBRARY curl PATHS ${DEPS_ROOT}/lib NO_DEFAULT_PATH REQUIRED)
find_library(SQLITE_LIBRARY sqlite3 PATHS ${DEPS_ROOT}/lib NO_DEFAULT_PATH REQUIRED)
if(DETECTED_PROCESSOR STREQUAL "aarch64" OR PLATFORM STREQUAL "rka")
    find_library(RIME_LIBRARY rime PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_BOOST_REGEX_LIBRARY boost_regex PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_LEVELDB_LIBRARY leveldb PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_MARISA_LIBRARY marisa PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_OPENCC_LIBRARY opencc PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_YAML_LIBRARY yaml-cpp PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_MINIZ_LIBRARY miniz PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_GLOG_LIBRARY glog PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
else()
    set(RIME_LIBRARY "")
    set(RIME_BOOST_REGEX_LIBRARY "")
    set(RIME_LEVELDB_LIBRARY "")
    set(RIME_MARISA_LIBRARY "")
    set(RIME_OPENCC_LIBRARY "")
    set(RIME_YAML_LIBRARY "")
    set(RIME_MINIZ_LIBRARY "")
    set(RIME_GLOG_LIBRARY "")
endif()
link_directories(${IOT_UI_SDK_PATH}/lib)

message("CURL_LIBRARY: ${CURL_LIBRARY}")
message("SQLITE_LIBRARY: ${SQLITE_LIBRARY}")
message("RIME_LIBRARY: ${RIME_LIBRARY}")

set(CMAKE_CXX_STANDARD 17)
add_compile_options(-Wall -Werror=return-type -Wno-psabi)

if(CMAKE_BUILD_TYPE STREQUAL "Release")
    add_compile_options(-Ofast)
else()
    add_compile_options(-g -Ofast)
    add_compile_options(-Wformat -Wformat-security -fstack-protector --param ssp-buffer-size=4)
endif()

# ==============================================
# 中间库
# ==============================================
file(GLOB_RECURSE LIB_SOURCES iot-miniapp-sdk/src/*.cpp)
add_library(${MID_LIB_NAME} STATIC ${LIB_SOURCES})
target_compile_options(${MID_LIB_NAME} PRIVATE -w)
target_include_directories(${MID_LIB_NAME} PUBLIC ${IOT_UI_SDK_PATH}/include)
set_target_properties(${MID_LIB_NAME} PROPERTIES POSITION_INDEPENDENT_CODE ON)

# ==============================================
# 最终动态库
# ==============================================
if(DETECTED_PROCESSOR STREQUAL "aarch64")
    file(GLOB_RECURSE SOURCES "${JSAPI_SRC_DIR}/*.cpp")
    # RimeIme 已合并进 Spell，排除独立 RimeIme 目录避免符号冲突
    file(GLOB_RECURSE RIME_IME_SOURCES "${JSAPI_SRC_DIR}/RimeIme/*.cpp")
    list(REMOVE_ITEM SOURCES ${RIME_IME_SOURCES})
elseif(PLATFORM STREQUAL "rka")
    file(GLOB_RECURSE BASE_SOURCES     "${JSAPI_BASE_DIR}/*.cpp")
    file(GLOB_RECURSE PLATFORM_SOURCES "${JSAPI_PLATFORM_DIR}/*.cpp")
    # rka 保留 Spell（src/Spell/*.cpp 需 uClibc librime，RIME_DEPS_ROOT 指向 deps/a6/rime）
    file(GLOB_RECURSE RIME_IME_BASE_SOURCES "${JSAPI_BASE_DIR}/RimeIme/*.cpp")
    list(REMOVE_ITEM BASE_SOURCES ${RIME_IME_BASE_SOURCES})
    # 平台同名文件覆盖 src 版本
    foreach(PLATFORM_FILE ${PLATFORM_SOURCES})
        file(RELATIVE_PATH REL_PATH "${JSAPI_PLATFORM_DIR}" "${PLATFORM_FILE}")
        list(REMOVE_ITEM BASE_SOURCES "${JSAPI_BASE_DIR}/${REL_PATH}")
    endforeach()
    set(SOURCES ${BASE_SOURCES} ${PLATFORM_SOURCES})
else()
    file(GLOB_RECURSE BASE_SOURCES     "${JSAPI_BASE_DIR}/*.cpp")
    file(GLOB_RECURSE PLATFORM_SOURCES "${JSAPI_PLATFORM_DIR}/*.cpp")
    # s6/a6 的 deps 没有 librime 依赖，排除 RimeIme 和 Spell（含 Rime）目录
    file(GLOB_RECURSE RIME_IME_BASE_SOURCES "${JSAPI_BASE_DIR}/RimeIme/*.cpp")
    list(REMOVE_ITEM BASE_SOURCES ${RIME_IME_BASE_SOURCES})
    file(GLOB_RECURSE LEGACY_SPELL_SOURCES "${JSAPI_BASE_DIR}/Spell/*.cpp")
    list(REMOVE_ITEM BASE_SOURCES ${LEGACY_SPELL_SOURCES})
    # 平台同名文件覆盖 src 版本（src_s6 或 src_rka）
    foreach(PLATFORM_FILE ${PLATFORM_SOURCES})
        file(RELATIVE_PATH REL_PATH "${JSAPI_PLATFORM_DIR}" "${PLATFORM_FILE}")
        list(REMOVE_ITEM BASE_SOURCES "${JSAPI_BASE_DIR}/${REL_PATH}")
    endforeach()
    set(SOURCES ${BASE_SOURCES} ${PLATFORM_SOURCES})
endif()
add_library(${LIB_NAME} SHARED ${SOURCES})

# 包含所有依赖库头文件
target_include_directories(${LIB_NAME} PRIVATE)

# 链接所有库
target_link_libraries(${LIB_NAME} PRIVATE
    ${MID_LIB_NAME}
    ${CURL_LIBRARY}
    ${SQLITE_LIBRARY}
    ${RIME_LIBRARY}
    ${RIME_BOOST_REGEX_LIBRARY}
    ${RIME_LEVELDB_LIBRARY}
    ${RIME_MARISA_LIBRARY}
    ${RIME_OPENCC_LIBRARY}
    ${RIME_YAML_LIBRARY}
    ${RIME_MINIZ_LIBRARY}
    ${RIME_GLOG_LIBRARY}
    # <experimental/filesystem> 的实现在独立静态库里，必须排在目标文件之后才会被收录。
    # 放进 target_link_options 会被 CMake 排到 .o 之前，静态库被整体丢弃。
    stdc++fs
    pthread
    dl
    -Wl,-unresolved-symbols=ignore-all
)

# 交叉编译链接器参数：禁用 LTO 插件 + 指定 sysroot（-Wl, 确保透传到 ld）
# rka（uClibc 动态链 libstdc++）需 -Bsymbolic-functions：作用域里还有设备自带的 libstdc++（GCC 9）
# 同名符号，默认会优先命中它——而我们要的是 .so 自带那份。仅 rka 启用，不影响 x7/s6 既有构建。
if(PLATFORM STREQUAL "rka")
    target_link_options(${LIB_NAME} PRIVATE
        -fno-use-linker-plugin
        -Wl,-Bsymbolic-functions
        -Wl,--sysroot=${CMAKE_SYSROOT}
    )
else()
    target_link_options(${LIB_NAME} PRIVATE
        -fno-use-linker-plugin
        -Wl,--sysroot=${CMAKE_SYSROOT}
    )
endif()

# 静态链 libstdc++/libgcc（适配老运行时设备）。
# rka（RV1106 uClibc）必须动态链设备自带 libstdc++（6.0.28）——静态链版首次网络请求后
# SIGABRT（uClibc 1.0.30 工具链 vs 1.0.43 设备 malloc 校验炸），故 rka 构建传 -DLOLI_STATIC_LIBSTDCXX=OFF。
# 默认 OFF 保持既有 x7/s6 构建零影响（不加 -static-libstdc++ 标志=工具链默认动态）。
option(LOLI_STATIC_LIBSTDCXX "Statically link libstdc++/libgcc for devices with an older runtime" OFF)
if(LOLI_STATIC_LIBSTDCXX)
    target_link_options(${LIB_NAME} PRIVATE -static-libstdc++ -static-libgcc)
endif()
