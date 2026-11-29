#ifndef DATAS_H
#define DATAS_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <vector>

// 桥接类：数据存储后端
// 允许js中调用他来长期保存数据，核心逻辑为在/userdisk/loli/datas/本地目录中写入.db文件
class DatasBridge : public JQUTIL_NS::JQBaseObject {
public:
    // 1. 写入数据
    // JS: Dbase.write(tableName, data)
    // tableName: string, data: object/string/number/etc
    void write(JQUTIL_NS::JQFunctionInfo &info);

    // 2. 读取数据
    // JS: Dbase.read(tableName)
    // Returns: data (object/string/etc) or undefined if not found
    void read(JQUTIL_NS::JQFunctionInfo &info);

    // 3. 删除数据
    // JS: Dbase.remove(tableName)
    void remove(JQUTIL_NS::JQFunctionInfo &info);

    // 4. 列出所有数据表
    // JS: Dbase.list()
    // Returns: [tableName1, tableName2, ...]
    void list(JQUTIL_NS::JQFunctionInfo &info);

    // 5. 追加日志
    // JS: Dbase.appendLog(channel, message)
    // Returns: current log file path
    void appendLog(JQUTIL_NS::JQFunctionInfo &info);

    // 静态工厂方法：用于注册到 JS 环境
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

    // App 销毁时调用，立即落盘所有脏缓存数据
    static void ForceReleaseAll();

private:
    std::string getFilePath(const std::string& tableName);
    std::string getLogFilePath(const std::string& channel);
    const std::string baseDir = "/userdisk/loli/datas/";
    const std::string logBaseDir = "/userdisk/loli/logs/";
};

#endif // DATAS_H
