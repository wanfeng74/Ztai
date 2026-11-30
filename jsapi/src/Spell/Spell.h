#ifndef SPELL_H
#define SPELL_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <vector>

// 桥接类：内部使用 Rime 引擎（万象词库），保留 Spell 名称兼容 JS 层
class SpellBridge : public JQUTIL_NS::JQBaseObject {
public:
    // ---- 旧 API（兼容）----
    void init(JQUTIL_NS::JQFunctionInfo &info);
    void search(JQUTIL_NS::JQFunctionInfo &info);
    void searchT9(JQUTIL_NS::JQFunctionInfo &info);
    void debug(JQUTIL_NS::JQFunctionInfo &info);
    void dumpDict(JQUTIL_NS::JQFunctionInfo &info);
    void reload(JQUTIL_NS::JQFunctionInfo &info);

    // ---- Rime session API（原 RimeIme）----
    void start(JQUTIL_NS::JQFunctionInfo &info);
    void getStatus(JQUTIL_NS::JQFunctionInfo &info);
    void createSession(JQUTIL_NS::JQFunctionInfo &info);
    void processKey(JQUTIL_NS::JQFunctionInfo &info);
    void selectCandidate(JQUTIL_NS::JQFunctionInfo &info);
    void changePage(JQUTIL_NS::JQFunctionInfo &info);
    void clearComposition(JQUTIL_NS::JQFunctionInfo &info);
    void destroySession(JQUTIL_NS::JQFunctionInfo &info);
    void syncUserData(JQUTIL_NS::JQFunctionInfo &info);
    void importLegacyWords(JQUTIL_NS::JQFunctionInfo &info);
    void clearLearning(JQUTIL_NS::JQFunctionInfo &info);

    // ---- Rime 异步状态回调（参考 Chaty 事件模型）----
    // 注册后 processKey/selectCandidate/changePage/clearComposition 的重逻辑
    // 转入后台 worker 线程执行，JS 线程不再同步阻塞；结果统一经此回调推送。
    void setStateCallback(JQUTIL_NS::JQFunctionInfo &info);

    static void ForceReleaseAll();
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif