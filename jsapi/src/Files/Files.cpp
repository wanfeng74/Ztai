#include "Files/Files.h"
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <sys/sysinfo.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <dirent.h>
#include <unistd.h>
#include <fstream>
#include <sstream>
#include <iomanip>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <cerrno>
#include <chrono>
#include <cstdlib>
#include <map>
#include <mutex>
#include <sqlite3/sqlite3.h>

namespace {

static const char* kFileIndexPath = "/userdisk/loli/indexes/file_search_v1.sqlite3";
static const char* kFileIndexTempPath = "/userdisk/loli/indexes/file_search_v1.sqlite3.tmp";
static const char* kFileIndexDir = "/userdisk/loli/indexes";
static const int kFileIndexSchemaVersion = 1;
static const int kDefaultFileIndexLimit = 500;
static const int kMaxFileIndexLimit = 1000;

// Execute fixed argv without a shell so file names cannot inject commands.
static int runCommandNoShell(const std::vector<std::string>& args) {
    if (args.empty()) return -1;

    std::vector<char*> argv;
    argv.reserve(args.size() + 1);
    for (const std::string& arg : args) {
        argv.push_back(const_cast<char*>(arg.c_str()));
    }
    argv.push_back(nullptr);

    const pid_t pid = fork();
    if (pid < 0) return -1;
    if (pid == 0) {
        execvp(argv[0], argv.data());
        _exit(127);
    }

    int status = 0;
    if (waitpid(pid, &status, 0) < 0) return -1;
    return WIFEXITED(status) ? WEXITSTATUS(status) : -1;
}

static std::mutex& fileIndexBuildMutex() {
    static std::mutex mutex;
    return mutex;
}

static int64_t fileIndexNowMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
}

static int64_t fileIndexElapsedMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count();
}

static bool ensureDirectory(const std::string& path) {
    if (path.empty()) return false;
    std::string current;
    for (size_t i = 0; i < path.size(); ++i) {
        current.push_back(path[i]);
        if (path[i] != '/' || current == "/") continue;
        if (access(current.c_str(), F_OK) != 0 && mkdir(current.c_str(), 0755) != 0 && errno != EEXIST) return false;
    }
    if (access(path.c_str(), F_OK) != 0 && mkdir(path.c_str(), 0755) != 0 && errno != EEXIST) return false;
    return true;
}

static std::string normalizeAbsolutePath(const std::string& input) {
    std::string path = input;
    if (path.empty()) path = "/";
    if (path[0] != '/') return std::string();
    std::vector<std::string> parts;
    std::string part;
    for (size_t i = 1; i <= path.size(); ++i) {
        if (i == path.size() || path[i] == '/') {
            if (part.empty() || part == ".") {
                part.clear();
                continue;
            }
            if (part == "..") {
                if (!parts.empty()) parts.pop_back();
            } else {
                parts.push_back(part);
            }
            part.clear();
            continue;
        }
        part.push_back(path[i]);
    }
    std::string out;
    for (size_t i = 0; i < parts.size(); ++i) out += "/" + parts[i];
    return out.empty() ? "/" : out;
}

static bool removePathRecursively(const std::string& path) {
    struct stat st;
    if (lstat(path.c_str(), &st) != 0) return errno == ENOENT;

    if (!S_ISDIR(st.st_mode) || S_ISLNK(st.st_mode)) {
        return unlink(path.c_str()) == 0 || errno == ENOENT;
    }

    DIR* dir = opendir(path.c_str());
    if (!dir) return false;

    bool success = true;
    struct dirent* ent = NULL;
    while ((ent = readdir(dir)) != NULL) {
        if (strcmp(ent->d_name, ".") == 0 || strcmp(ent->d_name, "..") == 0) continue;
        std::string child = path;
        if (child.size() > 1 && child[child.size() - 1] != '/') child += "/";
        child += ent->d_name;
        if (!removePathRecursively(child)) success = false;
    }
    closedir(dir);

    if (!success) return false;
    return rmdir(path.c_str()) == 0 || errno == ENOENT;
}

static std::string asciiFold(const std::string& input) {
    std::string out = input;
    for (size_t i = 0; i < out.size(); ++i) {
        unsigned char ch = static_cast<unsigned char>(out[i]);
        if (ch >= 'A' && ch <= 'Z') out[i] = static_cast<char>(ch - 'A' + 'a');
    }
    return out;
}

static bool isPathUnder(const std::string& path, const std::string& root) {
    if (path == root) return true;
    if (root == "/") return !path.empty() && path[0] == '/';
    return path.size() > root.size() && path.compare(0, root.size(), root) == 0 && path[root.size()] == '/';
}

static bool shouldSkipIndexPath(const std::string& path) {
    static const char* skipped[] = {"/proc", "/sys", "/dev", "/run"};
    if (isPathUnder(path, kFileIndexDir)) return true;
    for (size_t i = 0; i < sizeof(skipped) / sizeof(skipped[0]); ++i) {
        if (isPathUnder(path, skipped[i])) return true;
    }
    return false;
}

static bool sqliteExec(sqlite3* db, const char* sql, std::string* error = NULL) {
    char* message = NULL;
    int rc = sqlite3_exec(db, sql, NULL, NULL, &message);
    if (rc != SQLITE_OK) {
        if (error) *error = message ? message : sqlite3_errmsg(db);
        if (message) sqlite3_free(message);
        return false;
    }
    return true;
}

static bool readIndexMetadata(sqlite3* db, std::map<std::string, std::string>& metadata) {
    sqlite3_stmt* stmt = NULL;
    if (sqlite3_prepare_v2(db, "SELECT key, value FROM metadata", -1, &stmt, NULL) != SQLITE_OK) return false;
    int rc = SQLITE_OK;
    while ((rc = sqlite3_step(stmt)) == SQLITE_ROW) {
        const unsigned char* key = sqlite3_column_text(stmt, 0);
        const unsigned char* value = sqlite3_column_text(stmt, 1);
        if (key && value) metadata[reinterpret_cast<const char*>(key)] = reinterpret_cast<const char*>(value);
    }
    sqlite3_finalize(stmt);
    return rc == SQLITE_DONE;
}

static int metadataInt(const std::map<std::string, std::string>& metadata, const char* key, int fallback) {
    std::map<std::string, std::string>::const_iterator it = metadata.find(key);
    if (it == metadata.end()) return fallback;
    return std::atoi(it->second.c_str());
}

static bool hasMetadata(const std::map<std::string, std::string>& metadata, const char* key) {
    return metadata.find(key) != metadata.end();
}

static double metadataDouble(const std::map<std::string, std::string>& metadata, const char* key, double fallback) {
    std::map<std::string, std::string>::const_iterator it = metadata.find(key);
    if (it == metadata.end()) return fallback;
    return std::atof(it->second.c_str());
}

} // namespace

// --- 辅助结构体：用于排序 ---
struct FileEntry {
    std::string name;
    std::string type;
    std::string sizeStr;
    uint64_t sizeBytes;
    int64_t mtime;
    bool isDir;
    
    // 排序规则：目录在前，文件在后；同类按名称升序
    bool operator<(const FileEntry& other) const {
        if (isDir != other.isDir) return isDir > other.isDir;
        return name < other.name;
    }
};

// --- 辅助函数实现 ---

// 格式化大小：B -> KB -> MB -> GB
std::string FilesBridge::formatSize(uint64_t bytes) {
    if (bytes == 0) return "0 B";
    const char* suffixes[] = {"B", "KB", "MB", "GB", "TB"};
    int i = 0;
    double dblBytes = bytes;
    while (dblBytes >= 1024 && i < 4) {
        dblBytes /= 1024.0;
        i++;
    }
    std::stringstream ss;
    ss << std::fixed << std::setprecision(i == 0 ? 0 : 1) << dblBytes << " " << suffixes[i];
    return ss.str();
}

// 根据后缀名判断类型
std::string FilesBridge::getFileType(bool isDir, const std::string& name) {
    if (isDir) return "folder";
    
    size_t dotPos = name.rfind('.');
    if (dotPos == std::string::npos) return "file";
    
    std::string ext = name.substr(dotPos);
    // 简单转小写
    std::transform(ext.begin(), ext.end(), ext.begin(), ::tolower);

    if (ext == ".txt" || ext == ".json" || ext == ".xml" || ext == ".log" || ext == ".sh" || ext == ".js") return "text";
    if (ext == ".jpg" || ext == ".jpeg" || ext == ".jpe" || ext == ".jfif" ||
        ext == ".png" || ext == ".apng" || ext == ".gif" || ext == ".bmp" || ext == ".dib" ||
        ext == ".webp" || ext == ".svg" || ext == ".tif" || ext == ".tiff" || ext == ".tga" ||
        ext == ".pcx" || ext == ".ico" || ext == ".ppm" || ext == ".pgm" || ext == ".pbm" ||
        ext == ".pam" || ext == ".pnm" || ext == ".dds" || ext == ".psd" || ext == ".exr" ||
        ext == ".dpx" || ext == ".jp2" || ext == ".j2k" || ext == ".j2c" || ext == ".jpf" ||
        ext == ".jpx" || ext == ".sgi" || ext == ".ras" || ext == ".fits" || ext == ".xbm" ||
        ext == ".xpm" || ext == ".xwd") return "img";
    if (ext == ".mp4" || ext == ".m4v" || ext == ".mov" || ext == ".qt" || ext == ".avi" ||
        ext == ".mkv" || ext == ".webm" || ext == ".wmv" || ext == ".asf" || ext == ".flv" ||
        ext == ".f4v" || ext == ".mpeg" || ext == ".mpg" || ext == ".mpe" || ext == ".m1v" ||
        ext == ".m2v" || ext == ".ts" || ext == ".m2ts" || ext == ".mts" || ext == ".vob" ||
        ext == ".3gp" || ext == ".3g2" || ext == ".ogv" || ext == ".rm" || ext == ".rmvb" ||
        ext == ".mxf" || ext == ".dv" || ext == ".amv") return "video";
    if (ext == ".mp3" || ext == ".mp2" || ext == ".mp1" || ext == ".wav" || ext == ".wave" ||
        ext == ".w64" || ext == ".flac" || ext == ".aac" || ext == ".m4a" || ext == ".m4b" ||
        ext == ".m4p" || ext == ".ogg" || ext == ".oga" || ext == ".opus" || ext == ".wma" ||
        ext == ".ape" || ext == ".ac3" || ext == ".eac3" || ext == ".dts" || ext == ".tta" ||
        ext == ".tak" || ext == ".wv" || ext == ".aiff" || ext == ".aif" || ext == ".aifc" ||
        ext == ".au" || ext == ".snd" || ext == ".caf" || ext == ".ra" || ext == ".spx" ||
        ext == ".mka" || ext == ".mpc" || ext == ".mp+" || ext == ".shn" || ext == ".voc" ||
        ext == ".awb") return "audio";
    if (ext == ".amr" || ext == ".apk" || ext == ".ipk" || ext == ".bin" || ext == ".ko") return "arm";
    
    return "file";
}

// 获取运行时间 HH:MM:SS
std::string FilesBridge::getUptimeStr() {
    struct sysinfo info;
    if (sysinfo(&info) != 0) return "00:00:00";
    
    long up = info.uptime;
    long h = up / 3600;
    long m = (up % 3600) / 60;
    long s = up % 60;
    
    std::stringstream ss;
    ss << std::setfill('0') << std::setw(2) << h << ":"
       << std::setw(2) << m << ":"
       << std::setw(2) << s;
    return ss.str();
}

// 检查挂载点是否为 RW
bool FilesBridge::isPathRW(const std::string& mountPoint) {
    std::ifstream mounts("/proc/mounts");
    std::string line;
    // 默认只读，防止误判
    bool isRW = false; 
    
    while (std::getline(mounts, line)) {
        // line format: /dev/block/.. /userdisk ext4 rw,relatime...
        if (line.find(" " + mountPoint + " ") != std::string::npos) {
            if (line.find("rw,") != std::string::npos || line.find("rw ") != std::string::npos) {
                isRW = true;
            } else {
                isRW = false;
            }
            // 找到即停止，假设 mountPoint 唯一
            break; 
        }
    }
    // 如果没找到指定挂载点，尝试检查根目录
    if (mountPoint != "/" && mounts.eof() && !isRW) {
        return isPathRW("/");
    }
    return isRW;
}

// --- 核心方法实现 ---

void FilesBridge::getSystemInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue rootObj = JS_NewObject(ctx);

    // 1. Storage (优先检查 /userdisk，不存在则检查 /)
    struct statvfs stat;
    const char* path = "/userdisk";
    if (statvfs(path, &stat) != 0) {
        path = "/";
        statvfs(path, &stat);
    }
    
    uint64_t totalBytes = (uint64_t)stat.f_blocks * stat.f_frsize;
    uint64_t freeBytes = (uint64_t)stat.f_bfree * stat.f_frsize;
    uint64_t usedBytes = totalBytes - freeBytes;
    int percent = (totalBytes > 0) ? (int)((usedBytes * 100) / totalBytes) : 0;

    JSValue storageObj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, storageObj, "total", JS_NewString(ctx, formatSize(totalBytes).c_str()));
    JS_SetPropertyStr(ctx, storageObj, "used", JS_NewString(ctx, formatSize(usedBytes).c_str()));
    JS_SetPropertyStr(ctx, storageObj, "percent", JS_NewInt32(ctx, percent));
    JS_SetPropertyStr(ctx, rootObj, "storage", storageObj);

    // 2. RAM
    struct sysinfo si;
    sysinfo(&si);
    // sysinfo 单位可能是 mem_unit，通常是 1
    uint64_t ramTotal = (uint64_t)si.totalram * si.mem_unit;
    uint64_t ramFree = (uint64_t)si.freeram * si.mem_unit; 
    // 注意：linux下 freeram 很小，available 包含 buffer/cache。
    // 这里简单用 total - free，如果要更精确需要读 /proc/meminfo
    uint64_t ramUsed = ramTotal - ramFree; 
    int ramPercent = (ramTotal > 0) ? (int)((ramUsed * 100) / ramTotal) : 0;

    JSValue ramObj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, ramObj, "total", JS_NewString(ctx, formatSize(ramTotal).c_str()));
    JS_SetPropertyStr(ctx, ramObj, "used", JS_NewString(ctx, formatSize(ramUsed).c_str()));
    JS_SetPropertyStr(ctx, ramObj, "percent", JS_NewInt32(ctx, ramPercent));
    JS_SetPropertyStr(ctx, rootObj, "ram", ramObj);

    // 3. System (Mount & Uptime)
    JSValue sysObj = JS_NewObject(ctx);
    bool rw = isPathRW(path); // 检查刚才那个路径
    JS_SetPropertyStr(ctx, sysObj, "isRW", JS_NewBool(ctx, rw));
    JS_SetPropertyStr(ctx, sysObj, "fsType", JS_NewString(ctx, "EXT4")); // 假定 EXT4，也可解析 mounts
    JS_SetPropertyStr(ctx, sysObj, "uptime", JS_NewString(ctx, getUptimeStr().c_str()));
    JS_SetPropertyStr(ctx, rootObj, "system", sysObj);

    info.GetReturnValue().Set(rootObj);
}

void FilesBridge::listFiles(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewArray(ctx)); // 返回空数组
        return;
    }

    const char* pathC = JS_ToCString(ctx, info[0]);
    std::string path = pathC;
    JS_FreeCString(ctx, pathC);

    std::vector<FileEntry> entries;
    DIR* dir = opendir(path.c_str());
    
    if (dir) {
        struct dirent* ent;
        while ((ent = readdir(dir)) != NULL) {
            std::string name = ent->d_name;
            if (name == "." || name == "..") continue;

            std::string fullPath = path + "/" + name;
            struct stat st;
            
            FileEntry entry;
            entry.name = name;
            entry.sizeBytes = 0;
            entry.mtime = 0;
            
            if (stat(fullPath.c_str(), &st) == 0) {
                entry.isDir = S_ISDIR(st.st_mode);
                entry.sizeBytes = entry.isDir ? 0 : static_cast<uint64_t>(st.st_size);
                entry.mtime = static_cast<int64_t>(st.st_mtime);
                entry.sizeStr = entry.isDir ? "-" : formatSize(st.st_size);
                entry.type = getFileType(entry.isDir, name);
            } else {
                // stat 失败兜底
                entry.isDir = false;
                entry.sizeStr = "?";
                entry.type = "file";
            }
            entries.push_back(entry);
        }
        closedir(dir);
    }

    // 排序
    std::sort(entries.begin(), entries.end());

    // 转换为 JS 数组
    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < entries.size(); ++i) {
        JSValue item = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, item, "name", JS_NewString(ctx, entries[i].name.c_str()));
        JS_SetPropertyStr(ctx, item, "type", JS_NewString(ctx, entries[i].type.c_str()));
        JS_SetPropertyStr(ctx, item, "size", JS_NewString(ctx, entries[i].sizeStr.c_str()));
        JS_SetPropertyStr(ctx, item, "sizeBytes", JS_NewInt64(ctx, static_cast<int64_t>(entries[i].sizeBytes)));
        JS_SetPropertyStr(ctx, item, "mtime", JS_NewInt64(ctx, entries[i].mtime));
        JS_SetPropertyStr(ctx, item, "isDir", JS_NewBool(ctx, entries[i].isDir));
        JS_SetPropertyStr(ctx, item, "is_dir", JS_NewBool(ctx, entries[i].isDir));
        JS_SetPropertyUint32(ctx, arr, i, item);
    }

    info.GetReturnValue().Set(arr);
}

void FilesBridge::fsAction(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    // 默认返回值
    JSValue ret = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, -1));
    JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Invalid arguments"));

    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        info.GetReturnValue().Set(ret);
        return;
    }

    JSValue params = info[0];
    
    // 获取 cmd
    JSValue cmdVal = JS_GetPropertyStr(ctx, params, "cmd");
    const char* cmdC = JS_ToCString(ctx, cmdVal);
    std::string cmd = cmdC ? cmdC : "";
    JS_FreeCString(ctx, cmdC);
    JS_FreeValue(ctx, cmdVal);

    // 获取 path
    JSValue pathVal = JS_GetPropertyStr(ctx, params, "path");
    const char* pathC = JS_ToCString(ctx, pathVal);
    std::string path = pathC ? pathC : "";
    JS_FreeCString(ctx, pathC);
    JS_FreeValue(ctx, pathVal);

    int code = 0;
    std::string msg = "Success";

    if (cmd == "touch") {
        std::ofstream outfile(path);
        if (outfile.good()) {
            outfile.close();
        } else {
            code = 1; msg = "Create file failed";
        }
    } 
    else if (cmd == "mkdir") {
        if (mkdir(path.c_str(), 0755) != 0) {
            code = 1; msg = "Create dir failed";
        }
    }
    else if (cmd == "rm") {
        const std::string deletePath = normalizeAbsolutePath(path);
        if (deletePath.empty() || deletePath == "/" || !removePathRecursively(deletePath)) {
            code = 1; msg = "Delete failed";
        }
    }
    else if (cmd == "mv" || cmd == "rename") {
        JSValue newPathVal = JS_GetPropertyStr(ctx, params, "newPath");
        if (JS_IsUndefined(newPathVal)) {
            JS_FreeValue(ctx, newPathVal);
            newPathVal = JS_GetPropertyStr(ctx, params, "to");
        }
        const char* newPathC = JS_ToCString(ctx, newPathVal);
        std::string newPath = newPathC ? newPathC : "";
        JS_FreeCString(ctx, newPathC);
        JS_FreeValue(ctx, newPathVal);

        if (newPath.empty()) {
            code = 1; msg = "Missing newPath";
        } else if (rename(path.c_str(), newPath.c_str()) != 0) {
            const int res = runCommandNoShell({"mv", "-f", "--", path, newPath});
            if (res != 0) { code = 1; msg = "Move failed"; }
        }
    }
    else if (cmd == "cp") {
        JSValue newPathVal = JS_GetPropertyStr(ctx, params, "newPath");
        const char* newPathC = JS_ToCString(ctx, newPathVal);
        std::string newPath = newPathC ? newPathC : "";
        JS_FreeCString(ctx, newPathC);
        JS_FreeValue(ctx, newPathVal);

        if (newPath.empty()) {
            code = 1; msg = "Missing newPath";
        } else {
            const int res = runCommandNoShell({"cp", "-rf", "--", path, newPath});
            if (res != 0) { code = 1; msg = "Copy failed"; }
        }
    }
    else if (cmd == "write") {
        JSValue dataVal = JS_GetPropertyStr(ctx, params, "data");
        size_t bufLen = 0;
        uint8_t* buf = JS_GetArrayBuffer(ctx, &bufLen, dataVal);
        bool ok = false;

        std::ofstream out(path, std::ios::binary);
        if (out.good()) {
            if (buf) {
                out.write(reinterpret_cast<const char*>(buf), static_cast<std::streamsize>(bufLen));
                ok = out.good();
            } else {
                size_t strLen = 0;
                const char* str = JS_ToCStringLen(ctx, &strLen, dataVal);
                if (str) {
                    out.write(str, static_cast<std::streamsize>(strLen));
                    ok = out.good();
                    JS_FreeCString(ctx, str);
                }
            }
            out.close();
        }

        JS_FreeValue(ctx, dataVal);

        if (!ok) { code = 1; msg = "Write failed"; }
    }
    else {
        code = 2; msg = "Unknown command";
    }

    JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, code));
    JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, msg.c_str()));
    
    info.GetReturnValue().Set(ret);
}

// 在 txt阅读器 中实现
void FilesBridge::readFile(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue ret = JS_NewObject(ctx);
    
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Invalid path"));
        JS_SetPropertyStr(ctx, ret, "content", JS_NewString(ctx, ""));
        info.GetReturnValue().Set(ret);
        return;
    }

    const char* pathC = JS_ToCString(ctx, info[0]);
    std::string path = pathC;
    JS_FreeCString(ctx, pathC);

    std::ifstream file(path, std::ios::binary);
    if (!file.is_open()) {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 1));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Cannot open file"));
        JS_SetPropertyStr(ctx, ret, "content", JS_NewString(ctx, ""));
        info.GetReturnValue().Set(ret);
        return;
    }

    std::stringstream buffer;
    buffer << file.rdbuf();
    std::string content = buffer.str();
    file.close();

    JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Success"));
    JS_SetPropertyStr(ctx, ret, "content", JS_NewString(ctx, content.c_str()));
    
    info.GetReturnValue().Set(ret);
}

void FilesBridge::getFileIndexStatusAsync(JQUTIL_NS::JQAsyncInfo &info) {
    JQUTIL_NS::Bson::object result;
    result["version"] = kFileIndexSchemaVersion;
    result["status"] = "missing";
    result["entryCount"] = 0;
    result["builtAt"] = 0;
    result["buildDurationMs"] = 0;

    if (access(kFileIndexPath, F_OK) != 0) {
        info.post(JQUTIL_NS::Bson(result));
        return;
    }

    sqlite3* db = NULL;
    if (sqlite3_open_v2(kFileIndexPath, &db, SQLITE_OPEN_READONLY, NULL) != SQLITE_OK || !db) {
        if (db) sqlite3_close(db);
        result["status"] = "incompatible";
        info.post(JQUTIL_NS::Bson(result));
        return;
    }

    std::map<std::string, std::string> metadata;
    bool valid = readIndexMetadata(db, metadata) &&
                 metadataInt(metadata, "schema_version", -1) == kFileIndexSchemaVersion &&
                 hasMetadata(metadata, "entry_count") &&
                 hasMetadata(metadata, "built_at") &&
                 hasMetadata(metadata, "build_duration_ms");
    if (valid) {
        result["status"] = "ready";
        result["entryCount"] = metadataInt(metadata, "entry_count", 0);
        result["builtAt"] = metadataDouble(metadata, "built_at", 0);
        result["buildDurationMs"] = metadataDouble(metadata, "build_duration_ms", 0);
    } else {
        result["status"] = "incompatible";
    }
    sqlite3_close(db);
    info.post(JQUTIL_NS::Bson(result));
}

void FilesBridge::buildFileIndexAsync(JQUTIL_NS::JQAsyncInfo &info) {
    // 全盘扫描+sqlite 写入是重 CPU/IO：降优先级（对齐 Spell 初始化的做法），
    // 建索引期间不拖慢音频与渲染
    ::setpriority(PRIO_PROCESS, 0, 10);
    std::lock_guard<std::mutex> lock(fileIndexBuildMutex());
    const int64_t startedElapsedAt = fileIndexElapsedMs();

    if (!ensureDirectory(kFileIndexDir)) {
        info.postError("Cannot create file index directory");
        return;
    }
    std::remove(kFileIndexTempPath);

    sqlite3* db = NULL;
    if (sqlite3_open_v2(kFileIndexTempPath, &db, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE, NULL) != SQLITE_OK || !db) {
        if (db) sqlite3_close(db);
        std::remove(kFileIndexTempPath);
        info.postError("Cannot create file index database");
        return;
    }

    std::string error;
    const bool schemaReady =
        sqliteExec(db, "PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;", &error) &&
        sqliteExec(db, "CREATE TABLE entries (path TEXT PRIMARY KEY, parent_path TEXT NOT NULL, name TEXT NOT NULL, name_fold TEXT NOT NULL, path_fold TEXT NOT NULL, type TEXT NOT NULL, size_bytes INTEGER NOT NULL, is_dir INTEGER NOT NULL, is_symlink INTEGER NOT NULL);", &error) &&
        sqliteExec(db, "CREATE INDEX idx_file_index_is_dir ON entries(is_dir);", &error) &&
        sqliteExec(db, "CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);", &error);
    if (!schemaReady || !sqliteExec(db, "BEGIN TRANSACTION;", &error)) {
        sqlite3_close(db);
        std::remove(kFileIndexTempPath);
        info.postError(error.empty() ? "Cannot initialize file index database" : error);
        return;
    }

    sqlite3_stmt* insertStmt = NULL;
    const char* insertSql = "INSERT INTO entries(path,parent_path,name,name_fold,path_fold,type,size_bytes,is_dir,is_symlink) VALUES(?,?,?,?,?,?,?,?,?)";
    if (sqlite3_prepare_v2(db, insertSql, -1, &insertStmt, NULL) != SQLITE_OK) {
        sqliteExec(db, "ROLLBACK;", NULL);
        sqlite3_close(db);
        std::remove(kFileIndexTempPath);
        info.postError("Cannot prepare file index database");
        return;
    }

    std::vector<std::string> pending;
    pending.push_back("/");
    int entryCount = 0;
    int skippedCount = 0;
    bool failed = false;
    while (!pending.empty() && !failed) {
        std::string directory = pending.back();
        pending.pop_back();
        if (shouldSkipIndexPath(directory)) continue;

        DIR* dir = opendir(directory.c_str());
        if (!dir) {
            ++skippedCount;
            continue;
        }
        struct dirent* ent;
        while ((ent = readdir(dir)) != NULL) {
            std::string name = ent->d_name;
            if (name == "." || name == "..") continue;
            std::string path = directory == "/" ? "/" + name : directory + "/" + name;
            if (shouldSkipIndexPath(path)) continue;

            struct stat st;
            if (lstat(path.c_str(), &st) != 0) {
                ++skippedCount;
                continue;
            }

            const bool isSymlink = S_ISLNK(st.st_mode);
            const bool isDir = S_ISDIR(st.st_mode) && !isSymlink;
            const uint64_t sizeBytes = isDir ? 0 : static_cast<uint64_t>(st.st_size);
            const std::string type = getFileType(isDir, name);
            const std::string parent = directory == "/" ? "/" : directory;

            sqlite3_reset(insertStmt);
            sqlite3_clear_bindings(insertStmt);
            sqlite3_bind_text(insertStmt, 1, path.c_str(), -1, SQLITE_TRANSIENT);
            sqlite3_bind_text(insertStmt, 2, parent.c_str(), -1, SQLITE_TRANSIENT);
            sqlite3_bind_text(insertStmt, 3, name.c_str(), -1, SQLITE_TRANSIENT);
            const std::string foldedName = asciiFold(name);
            const std::string foldedPath = asciiFold(path);
            sqlite3_bind_text(insertStmt, 4, foldedName.c_str(), -1, SQLITE_TRANSIENT);
            sqlite3_bind_text(insertStmt, 5, foldedPath.c_str(), -1, SQLITE_TRANSIENT);
            sqlite3_bind_text(insertStmt, 6, type.c_str(), -1, SQLITE_TRANSIENT);
            sqlite3_bind_int64(insertStmt, 7, static_cast<sqlite3_int64>(sizeBytes));
            sqlite3_bind_int(insertStmt, 8, isDir ? 1 : 0);
            sqlite3_bind_int(insertStmt, 9, isSymlink ? 1 : 0);
            if (sqlite3_step(insertStmt) != SQLITE_DONE) {
                failed = true;
                break;
            }
            ++entryCount;
            if (isDir) pending.push_back(path);
        }
        closedir(dir);
    }
    sqlite3_finalize(insertStmt);

    const int64_t finishedAt = fileIndexNowMs();
    const int64_t buildDurationMs = fileIndexElapsedMs() - startedElapsedAt;
    if (failed || !sqliteExec(db, "DELETE FROM metadata;", &error)) {
        sqliteExec(db, "ROLLBACK;", NULL);
        sqlite3_close(db);
        std::remove(kFileIndexTempPath);
        info.postError(error.empty() ? "Failed to build file index" : error);
        return;
    }

    sqlite3_stmt* metadataStmt = NULL;
    if (sqlite3_prepare_v2(db, "INSERT INTO metadata(key,value) VALUES(?,?)", -1, &metadataStmt, NULL) != SQLITE_OK) {
        sqliteExec(db, "ROLLBACK;", NULL);
        sqlite3_close(db);
        std::remove(kFileIndexTempPath);
        info.postError("Cannot write file index metadata");
        return;
    }
    const std::vector<std::pair<std::string, std::string> > metadata = {
        {"schema_version", std::to_string(kFileIndexSchemaVersion)},
        {"entry_count", std::to_string(entryCount)},
        {"skipped_count", std::to_string(skippedCount)},
        {"built_at", std::to_string(finishedAt)},
        {"build_duration_ms", std::to_string(buildDurationMs)}
    };
    for (size_t i = 0; i < metadata.size(); ++i) {
        sqlite3_reset(metadataStmt);
        sqlite3_clear_bindings(metadataStmt);
        sqlite3_bind_text(metadataStmt, 1, metadata[i].first.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(metadataStmt, 2, metadata[i].second.c_str(), -1, SQLITE_TRANSIENT);
        if (sqlite3_step(metadataStmt) != SQLITE_DONE) {
            sqlite3_finalize(metadataStmt);
            sqliteExec(db, "ROLLBACK;", NULL);
            sqlite3_close(db);
            std::remove(kFileIndexTempPath);
            info.postError("Cannot commit file index metadata");
            return;
        }
    }
    sqlite3_finalize(metadataStmt);

    if (!sqliteExec(db, "COMMIT;", &error)) {
        sqlite3_close(db);
        std::remove(kFileIndexTempPath);
        info.postError(error.empty() ? "Cannot commit file index" : error);
        return;
    }
    sqlite3_close(db);

    if (std::rename(kFileIndexTempPath, kFileIndexPath) != 0) {
        std::remove(kFileIndexTempPath);
        info.postError("Cannot replace file index");
        return;
    }

    JQUTIL_NS::Bson::object result;
    result["status"] = "ready";
    result["version"] = kFileIndexSchemaVersion;
    result["entryCount"] = entryCount;
    result["skippedCount"] = skippedCount;
    result["builtAt"] = static_cast<double>(finishedAt);
    result["buildDurationMs"] = static_cast<double>(buildDurationMs);
    info.post(JQUTIL_NS::Bson(result));
}

void FilesBridge::searchFileIndexAsync(JQUTIL_NS::JQAsyncInfo &info) {
    const int64_t startedAt = fileIndexElapsedMs();
    if (info.Length() < 1 || !info[0].is_object()) {
        info.postError("Search options must be an object");
        return;
    }
    const JQUTIL_NS::Bson options = info[0];
    const std::string query = options["query"].string_value();
    const std::string root = normalizeAbsolutePath(options["root"].string_value());
    const std::string type = options["type"].string_value().empty() ? "all" : options["type"].string_value();
    int maxResults = options["maxResults"].is_number() ? options["maxResults"].int_value() : kDefaultFileIndexLimit;
    maxResults = std::max(1, std::min(kMaxFileIndexLimit, maxResults));
    const double minSizeNumber = options["minSizeBytes"].is_number() ? options["minSizeBytes"].number_value() : 0;
    const double maxSizeNumber = options["maxSizeBytes"].is_number() ? options["maxSizeBytes"].number_value() : -1;
    const sqlite3_int64 minSizeBytes = minSizeNumber > 0 ? static_cast<sqlite3_int64>(minSizeNumber) : 0;
    const sqlite3_int64 maxSizeBytes = maxSizeNumber >= 0 ? static_cast<sqlite3_int64>(maxSizeNumber) : -1;

    if (query.empty()) { info.postError("Search keyword cannot be empty"); return; }
    if (root.empty()) { info.postError("Search root must be an absolute path"); return; }
    if (type != "all" && type != "file" && type != "directory") { info.postError("Unknown search type"); return; }
    if (maxSizeBytes >= 0 && maxSizeBytes < minSizeBytes) { info.postError("Invalid file size range"); return; }
    if (shouldSkipIndexPath(root)) { info.postError("This path is not included in the file index"); return; }

    sqlite3* db = NULL;
    if (sqlite3_open_v2(kFileIndexPath, &db, SQLITE_OPEN_READONLY, NULL) != SQLITE_OK || !db) {
        if (db) sqlite3_close(db);
        info.postError("File index is not ready");
        return;
    }
    std::map<std::string, std::string> metadata;
    if (!readIndexMetadata(db, metadata) || metadataInt(metadata, "schema_version", -1) != kFileIndexSchemaVersion) {
        sqlite3_close(db);
        info.postError("File index needs to be rebuilt");
        return;
    }

    const std::string foldedQuery = asciiFold(query);
    std::string fromSql =
        " FROM entries WHERE path != ? AND (? = '/' OR substr(path,1,length(?) + 1) = ? || '/')"
        " AND (instr(name_fold, ?) > 0 OR instr(path_fold, ?) > 0)"
        " AND (? < 0 OR size_bytes >= ?)"
        " AND (? < 0 OR size_bytes <= ?)";
    if (type == "file") fromSql += " AND is_dir = 0";
    if (type == "directory") fromSql += " AND is_dir = 1";

    sqlite3_stmt* countStmt = NULL;
    int matchedCount = 0;
    if (sqlite3_prepare_v2(db, ("SELECT count(*)" + fromSql).c_str(), -1, &countStmt, NULL) == SQLITE_OK) {
        sqlite3_bind_text(countStmt, 1, root.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(countStmt, 2, root.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(countStmt, 3, root.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(countStmt, 4, root.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(countStmt, 5, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(countStmt, 6, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_int64(countStmt, 7, minSizeBytes);
        sqlite3_bind_int64(countStmt, 8, minSizeBytes);
        sqlite3_bind_int64(countStmt, 9, maxSizeBytes);
        sqlite3_bind_int64(countStmt, 10, maxSizeBytes);
        if (sqlite3_step(countStmt) == SQLITE_ROW) matchedCount = sqlite3_column_int(countStmt, 0);
        sqlite3_finalize(countStmt);
    }

    const std::string resultSql =
        "SELECT name,path,parent_path,type,size_bytes,is_dir,is_symlink,"
        "CASE WHEN name_fold = ? THEN 0 WHEN instr(name_fold, ?) = 1 THEN 1 WHEN instr(name_fold, ?) > 0 THEN 2 ELSE 3 END AS rank" +
        fromSql + " ORDER BY rank ASC,is_dir DESC,path_fold ASC LIMIT ?";
    sqlite3_stmt* resultStmt = NULL;
    if (sqlite3_prepare_v2(db, resultSql.c_str(), -1, &resultStmt, NULL) != SQLITE_OK) {
        sqlite3_close(db);
        info.postError("Cannot query file index");
        return;
    }
    sqlite3_bind_text(resultStmt, 1, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 2, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 3, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 4, root.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 5, root.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 6, root.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 7, root.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 8, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(resultStmt, 9, foldedQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int64(resultStmt, 10, minSizeBytes);
    sqlite3_bind_int64(resultStmt, 11, minSizeBytes);
    sqlite3_bind_int64(resultStmt, 12, maxSizeBytes);
    sqlite3_bind_int64(resultStmt, 13, maxSizeBytes);
    sqlite3_bind_int(resultStmt, 14, maxResults);

    JQUTIL_NS::Bson::array results;
    while (sqlite3_step(resultStmt) == SQLITE_ROW) {
        JQUTIL_NS::Bson::object item;
        const unsigned char* name = sqlite3_column_text(resultStmt, 0);
        const unsigned char* path = sqlite3_column_text(resultStmt, 1);
        const unsigned char* parent = sqlite3_column_text(resultStmt, 2);
        const unsigned char* typeText = sqlite3_column_text(resultStmt, 3);
        const sqlite3_int64 sizeBytes = sqlite3_column_int64(resultStmt, 4);
        const bool isDir = sqlite3_column_int(resultStmt, 5) != 0;
        const bool isSymlink = sqlite3_column_int(resultStmt, 6) != 0;
        item["name"] = name ? reinterpret_cast<const char*>(name) : "";
        item["path"] = path ? reinterpret_cast<const char*>(path) : "";
        item["parentPath"] = parent ? reinterpret_cast<const char*>(parent) : "/";
        item["type"] = typeText ? reinterpret_cast<const char*>(typeText) : "file";
        item["sizeBytes"] = static_cast<double>(sizeBytes);
        item["size"] = isDir ? "-" : formatSize(static_cast<uint64_t>(sizeBytes));
        item["isDir"] = isDir;
        item["isSymlink"] = isSymlink;
        results.push_back(JQUTIL_NS::Bson(item));
    }
    sqlite3_finalize(resultStmt);
    sqlite3_close(db);

    JQUTIL_NS::Bson::object response;
    response["status"] = "ready";
    response["results"] = JQUTIL_NS::Bson(results);
    response["matchedCount"] = matchedCount;
    response["truncated"] = matchedCount > maxResults;
    response["elapsedMs"] = static_cast<double>(fileIndexElapsedMs() - startedAt);
    info.post(JQUTIL_NS::Bson(response));
}

// 一键替换蓝牙音频服务为最高音质
void FilesBridge::patchBluetoothAudio(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue ret = JS_NewObject(ctx);

    // 组合 Shell 命令
    // 1. 确保目录存在
    // 2. 将 /usr/bin 挂载到 /data/bin (如果已挂载则忽略报错)
    // 3. 写入伪装脚本，指向真正的 /data/bin/bluealsa 并加上 quality=2
    // 4. 赋予执行权限
    // 5. 卸载可能已经存在的挂载 (防止多次点击叠加)
    // 6. 挂载伪装脚本到 /usr/bin/bluealsa
    // 7. 杀掉进程让守护进程重启
    const char* script = 
        "mkdir -p /data/bin && "
        "mount --bind /usr/bin /data/bin 2>/dev/null; " 
        "echo '#!/bin/sh\nexec /data/bin/bluealsa --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=2' > /data/my_bluealsa && "
        "chmod +x /data/my_bluealsa && "
        "umount /usr/bin/bluealsa 2>/dev/null; " 
        "mount --bind /data/my_bluealsa /usr/bin/bluealsa && "
        "killall -9 bluealsa";

    // 执行系统命令
    int res = system(script);

    // 检查执行结果
    if (res == -1 || WEXITSTATUS(res) != 0) {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 1));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Failed to patch Bluetooth audio"));
    } else {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 0));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Success"));
    }

    info.GetReturnValue().Set(ret);
}

// 注册类
JSValue FilesBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Files");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new FilesBridge();
    });

    // 绑定 JS 方法名到 C++ 实现
    tpl->SetProtoMethod("getSystemInfo", &FilesBridge::getSystemInfo);
    tpl->SetProtoMethod("listFiles", &FilesBridge::listFiles);
    tpl->SetProtoMethod("fsAction", &FilesBridge::fsAction);
    tpl->SetProtoMethod("readFile", &FilesBridge::readFile);
    tpl->SetProtoMethodPromise("getFileIndexStatusAsync", &FilesBridge::getFileIndexStatusAsync);
    tpl->SetProtoMethodPromise("buildFileIndexAsync", &FilesBridge::buildFileIndexAsync);
    tpl->SetProtoMethodPromise("searchFileIndexAsync", &FilesBridge::searchFileIndexAsync);
    
    // 注册我们新增的蓝牙音质破解方法
    tpl->SetProtoMethod("patchBluetoothAudio", &FilesBridge::patchBluetoothAudio);

    return tpl->CallConstructor();
}
