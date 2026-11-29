#ifndef FILES_H
#define FILES_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <vector>

// 桥接类：文件管理器后端
class FilesBridge : public JQUTIL_NS::JQBaseObject {
public:
    // 1. 获取系统信息 (存储、内存、挂载、运行时间)
    // JS: Files.getSystemInfo()
    void getSystemInfo(JQUTIL_NS::JQFunctionInfo &info);

    // 2. 列出文件列表
    // JS: Files.listFiles("/path/to/dir")
    void listFiles(JQUTIL_NS::JQFunctionInfo &info);

    // 3. 文件操作 (新建、删除、重命名)
    // JS: Files.fsAction({cmd: "rm", path: "..."})
    void fsAction(JQUTIL_NS::JQFunctionInfo &info);

    // 4. 读取文件内容
    // JS: Files.readFile("/path/to/file")
    void readFile(JQUTIL_NS::JQFunctionInfo &info);

    // JS: Files.getFileIndexStatusAsync()
    void getFileIndexStatusAsync(JQUTIL_NS::JQAsyncInfo &info);

    // JS: Files.buildFileIndexAsync()
    void buildFileIndexAsync(JQUTIL_NS::JQAsyncInfo &info);

    // JS: Files.searchFileIndexAsync({ query, root, type, maxResults })
    void searchFileIndexAsync(JQUTIL_NS::JQAsyncInfo &info);

    // 5. 一键替换蓝牙音频服务为最高音质
    // JS: Files.patchBluetoothAudio()
    void patchBluetoothAudio(JQUTIL_NS::JQFunctionInfo &info);

    // 静态工厂方法：用于注册到 JS 环境
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // 内部辅助函数
    std::string formatSize(uint64_t bytes);
    std::string getFileType(bool isDir, const std::string& name);
    std::string getUptimeStr();
    bool isPathRW(const std::string& mountPoint);
};

#endif // FILES_H
