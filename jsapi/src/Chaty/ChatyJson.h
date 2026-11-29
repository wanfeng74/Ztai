#ifndef CHATY_JSON_H
#define CHATY_JSON_H

#include <string>
#include <vector>
#include <utility>
#include <cstdlib>
#include <cstdio>
#include <cstring>

namespace chaty {

// ============================================================
// 迷你 JSON 库：仅供 Chaty 引擎在 native 线程解析/构造协议包。
// 保持字段插入顺序，方便忠实转发服务器下发的原始结构。
// ============================================================
class Json {
public:
    enum Type { NUL, BOOL, NUM, STR, ARR, OBJ };

    Type type = NUL;
    bool boolVal = false;
    double numVal = 0;
    bool numIsInt = false;
    std::string strVal;
    std::vector<Json> arr;
    std::vector<std::pair<std::string, Json> > obj;

    Json() {}
    static Json null() { return Json(); }
    static Json ofBool(bool v) { Json j; j.type = BOOL; j.boolVal = v; return j; }
    static Json ofNum(double v) { Json j; j.type = NUM; j.numVal = v; j.numIsInt = (v == (double)(long long)v); return j; }
    static Json ofInt(long long v) { Json j; j.type = NUM; j.numVal = (double)v; j.numIsInt = true; return j; }
    static Json ofStr(const std::string& v) { Json j; j.type = STR; j.strVal = v; return j; }
    static Json ofArr() { Json j; j.type = ARR; return j; }
    static Json ofObj() { Json j; j.type = OBJ; return j; }

    bool isNull() const { return type == NUL; }
    bool isObj() const { return type == OBJ; }
    bool isArr() const { return type == ARR; }
    bool isStr() const { return type == STR; }
    bool isNum() const { return type == NUM; }
    bool isBool() const { return type == BOOL; }

    const Json* get(const char* key) const {
        if (type != OBJ) return nullptr;
        for (size_t i = 0; i < obj.size(); i++) {
            if (obj[i].first == key) return &obj[i].second;
        }
        return nullptr;
    }

    bool has(const char* key) const { return get(key) != nullptr; }

    std::string getString(const char* key, const std::string& def = "") const {
        const Json* v = get(key);
        if (!v || v->type != STR) return def;
        return v->strVal;
    }

    double getNumber(const char* key, double def = 0) const {
        const Json* v = get(key);
        if (!v || v->type != NUM) return def;
        return v->numVal;
    }

    bool getBool(const char* key, bool def = false) const {
        const Json* v = get(key);
        if (!v) return def;
        if (v->type == BOOL) return v->boolVal;
        if (v->type == NUM) return v->numVal != 0;
        return def;
    }

    void set(const std::string& key, const Json& v) {
        if (type != OBJ) { type = OBJ; obj.clear(); }
        for (size_t i = 0; i < obj.size(); i++) {
            if (obj[i].first == key) { obj[i].second = v; return; }
        }
        obj.push_back(std::make_pair(key, v));
    }

    void push(const Json& v) {
        if (type != ARR) { type = ARR; arr.clear(); }
        arr.push_back(v);
    }

    std::string dump() const {
        std::string out;
        out.reserve(256);
        dumpTo(out);
        return out;
    }

    static bool parse(const std::string& text, Json& out) {
        const char* p = text.c_str();
        const char* end = p + text.size();
        skipWs(p, end);
        if (p >= end) return false;
        if (!parseValue(p, end, out)) return false;
        skipWs(p, end);
        return p == end;
    }

    static void escapeInto(const std::string& s, std::string& out) {
        out += '"';
        for (size_t i = 0; i < s.size(); i++) {
            unsigned char c = (unsigned char)s[i];
            switch (c) {
                case '"':  out += "\\\""; break;
                case '\\': out += "\\\\"; break;
                case '\b': out += "\\b"; break;
                case '\f': out += "\\f"; break;
                case '\n': out += "\\n"; break;
                case '\r': out += "\\r"; break;
                case '\t': out += "\\t"; break;
                default:
                    if (c < 0x20) {
                        char buf[8];
                        snprintf(buf, sizeof(buf), "\\u%04x", c);
                        out += buf;
                    } else {
                        out += (char)c;
                    }
            }
        }
        out += '"';
    }

private:
    void dumpTo(std::string& out) const {
        char buf[64];
        switch (type) {
            case NUL: out += "null"; break;
            case BOOL: out += boolVal ? "true" : "false"; break;
            case NUM:
                if (numIsInt) {
                    snprintf(buf, sizeof(buf), "%lld", (long long)numVal);
                } else {
                    snprintf(buf, sizeof(buf), "%.17g", numVal);
                }
                out += buf;
                break;
            case STR: escapeInto(strVal, out); break;
            case ARR:
                out += '[';
                for (size_t i = 0; i < arr.size(); i++) {
                    if (i) out += ',';
                    arr[i].dumpTo(out);
                }
                out += ']';
                break;
            case OBJ:
                out += '{';
                for (size_t i = 0; i < obj.size(); i++) {
                    if (i) out += ',';
                    escapeInto(obj[i].first, out);
                    out += ':';
                    obj[i].second.dumpTo(out);
                }
                out += '}';
                break;
        }
    }

    static void skipWs(const char*& p, const char* end) {
        while (p < end && (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r')) p++;
    }

    static bool parseValue(const char*& p, const char* end, Json& out) {
        skipWs(p, end);
        if (p >= end) return false;
        char c = *p;
        if (c == '{') return parseObj(p, end, out);
        if (c == '[') return parseArr(p, end, out);
        if (c == '"') {
            out.type = STR;
            out.strVal.clear();
            if (!parseString(p, end, out.strVal)) return false;
            return true;
        }
        if (c == 't' || c == 'f') {
            if (end - p >= 4 && strncmp(p, "true", 4) == 0) {
                out.type = BOOL; out.boolVal = true; p += 4; return true;
            }
            if (end - p >= 5 && strncmp(p, "false", 5) == 0) {
                out.type = BOOL; out.boolVal = false; p += 5; return true;
            }
            return false;
        }
        if (c == 'n') {
            if (end - p >= 4 && strncmp(p, "null", 4) == 0) {
                out.type = NUL; p += 4; return true;
            }
            return false;
        }
        {
            const char* start = p;
            if (*p == '-' || *p == '+') p++;
            bool isInt = true;
            while (p < end) {
                char d = *p;
                if (d >= '0' && d <= '9') { p++; continue; }
                if (d == '.' || d == 'e' || d == 'E' || d == '-' || d == '+') {
                    if (d == '.' || d == 'e' || d == 'E') isInt = false;
                    if (p == start) return false;
                    p++;
                    continue;
                }
                break;
            }
            if (p == start) return false;
            std::string numText(start, p - start);
            out.type = NUM;
            out.numVal = strtod(numText.c_str(), nullptr);
            out.numIsInt = isInt;
            return true;
        }
    }

    static bool parseString(const char*& p, const char* end, std::string& out) {
        if (*p != '"') return false;
        p++;
        while (p < end) {
            unsigned char c = (unsigned char)*p;
            if (c == '"') { p++; return true; }
            if (c == '\\') {
                p++;
                if (p >= end) return false;
                char e = *p++;
                switch (e) {
                    case '"': out += '"'; break;
                    case '\\': out += '\\'; break;
                    case '/': out += '/'; break;
                    case 'b': out += '\b'; break;
                    case 'f': out += '\f'; break;
                    case 'n': out += '\n'; break;
                    case 'r': out += '\r'; break;
                    case 't': out += '\t'; break;
                    case 'u': {
                        if (end - p < 4) return false;
                        unsigned int cp = 0;
                        for (int i = 0; i < 4; i++) {
                            char h = *p++;
                            cp <<= 4;
                            if (h >= '0' && h <= '9') cp |= (h - '0');
                            else if (h >= 'a' && h <= 'f') cp |= (h - 'a' + 10);
                            else if (h >= 'A' && h <= 'F') cp |= (h - 'A' + 10);
                            else return false;
                        }
                        if (cp < 0x80) {
                            out += (char)cp;
                        } else if (cp < 0x800) {
                            out += (char)(0xC0 | (cp >> 6));
                            out += (char)(0x80 | (cp & 0x3F));
                        } else {
                            out += (char)(0xE0 | (cp >> 12));
                            out += (char)(0x80 | ((cp >> 6) & 0x3F));
                            out += (char)(0x80 | (cp & 0x3F));
                        }
                        break;
                    }
                    default: return false;
                }
                continue;
            }
            out += (char)c;
            p++;
        }
        return false;
    }

    static bool parseObj(const char*& p, const char* end, Json& out) {
        p++;
        out.type = OBJ;
        out.obj.clear();
        skipWs(p, end);
        if (p < end && *p == '}') { p++; return true; }
        while (p < end) {
            skipWs(p, end);
            if (p >= end || *p != '"') return false;
            std::string key;
            if (!parseString(p, end, key)) return false;
            skipWs(p, end);
            if (p >= end || *p != ':') return false;
            p++;
            Json val;
            if (!parseValue(p, end, val)) return false;
            out.obj.push_back(std::make_pair(key, val));
            skipWs(p, end);
            if (p >= end) return false;
            if (*p == ',') { p++; continue; }
            if (*p == '}') { p++; return true; }
            return false;
        }
        return false;
    }

    static bool parseArr(const char*& p, const char* end, Json& out) {
        p++;
        out.type = ARR;
        out.arr.clear();
        skipWs(p, end);
        if (p < end && *p == ']') { p++; return true; }
        while (p < end) {
            Json val;
            if (!parseValue(p, end, val)) return false;
            out.arr.push_back(val);
            skipWs(p, end);
            if (p >= end) return false;
            if (*p == ',') { p++; continue; }
            if (*p == ']') { p++; return true; }
            return false;
        }
        return false;
    }
};

} // namespace chaty

#endif
