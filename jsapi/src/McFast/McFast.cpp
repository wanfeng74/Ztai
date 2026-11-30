#include "McFast.h"

#include <string.h>
#include <stdlib.h>

namespace {

// opts 对象取整数属性（缺省 d）
int32_t OptInt(JSContext* ctx, JSValueConst o, const char* key, int32_t d) {
    JSValue v = JS_GetPropertyStr(ctx, o, key);
    int32_t x = d;
    if (JS_IsNumber(v)) JS_ToInt32(ctx, &x, v);
    JS_FreeValue(ctx, v);
    return x;
}

// opts 对象取 ArrayBuffer 属性（不存在/非 buffer 返回 nullptr）
uint8_t* OptBuf(JSContext* ctx, JSValueConst o, const char* key, size_t& len) {
    len = 0;
    JSValue v = JS_GetPropertyStr(ctx, o, key);
    uint8_t* p = nullptr;
    if (JS_IsObject(v)) p = JS_GetArrayBuffer(ctx, &len, v);
    JS_FreeValue(ctx, v);
    return p;
}

} // namespace

void McFastBridge::setTile(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_FALSE);
    if (info.Length() < 3) return;
    int32_t id = 0, ts = 0;
    JS_ToInt32(ctx, &id, info[0]);
    JS_ToInt32(ctx, &ts, info[2]);
    size_t len = 0;
    uint8_t* buf = JS_GetArrayBuffer(ctx, &len, info[1]);
    if (!buf || ts <= 0 || len < (size_t)ts * ts * 4) return;
    std::vector<uint8_t> t((size_t)ts * ts * 4);
    memcpy(t.data(), buf, t.size());
    // 记录是否镂空（火把/图标）：透明像素贴图时保留背景，且该格不做光照压暗
    bool hasAlpha = false;
    for (size_t i = 3; i < t.size(); i += 4) { if (t[i] == 0) { hasAlpha = true; break; } }
    if (hasAlpha) alphaIds_.insert(id); else alphaIds_.erase(id);
    tiles_[id] = std::move(t);
    tileTs_ = ts;
    info.GetReturnValue().Set(JS_TRUE);
}

void McFastBridge::setColor(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 4) return;
    int32_t id = 0, r = 0, g = 0, b = 0;
    JS_ToInt32(ctx, &id, info[0]);
    JS_ToInt32(ctx, &r, info[1]);
    JS_ToInt32(ctx, &g, info[2]);
    JS_ToInt32(ctx, &b, info[3]);
    colors_[id] = ((uint32_t)(r & 0xff) << 16) | ((uint32_t)(g & 0xff) << 8) | (uint32_t)(b & 0xff);
}

void McFastBridge::clearTiles(JQUTIL_NS::JQFunctionInfo &info) {
    tiles_.clear();
    colors_.clear();
    alphaIds_.clear();
    tileTs_ = 0;
}

void McFastBridge::setSprite(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_FALSE);
    if (info.Length() < 4) return;
    int32_t id = 0, sw = 0, sh = 0;
    JS_ToInt32(ctx, &id, info[0]);
    JS_ToInt32(ctx, &sw, info[2]);
    JS_ToInt32(ctx, &sh, info[3]);
    size_t len = 0;
    uint8_t* buf = JS_GetArrayBuffer(ctx, &len, info[1]);
    if (!buf || sw <= 0 || sh <= 0 || len < (size_t)sw * sh * 4) return;
    Sprite s;
    s.w = sw;
    s.h = sh;
    s.px.assign(buf, buf + (size_t)sw * sh * 4);
    sprites_[id] = std::move(s);
    info.GetReturnValue().Set(JS_TRUE);
}

void McFastBridge::drawSprite(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 6 || !out_) return;
    int32_t id = 0, x = 0, y = 0, w = 0, h = 0, flip = 0;
    JS_ToInt32(ctx, &id, info[0]);
    JS_ToInt32(ctx, &x, info[1]);
    JS_ToInt32(ctx, &y, info[2]);
    JS_ToInt32(ctx, &w, info[3]);
    JS_ToInt32(ctx, &h, info[4]);
    JS_ToInt32(ctx, &flip, info[5]);
    auto it = sprites_.find(id);
    if (it == sprites_.end() || w <= 0 || h <= 0) return;
    const Sprite& s = it->second;

    int x0 = x < 0 ? 0 : x;
    int y0 = y < 0 ? 0 : y;
    int x1 = x + w; if (x1 > outW_) x1 = outW_;
    int y1 = y + h; if (y1 > outH_) y1 = outH_;
    if (x0 >= x1 || y0 >= y1) return;

    for (int py = y0; py < y1; py++) {
        const int sy = (py - y) * s.h / h;
        if (sy < 0 || sy >= s.h) continue;
        const uint8_t* srow = s.px.data() + (size_t)sy * s.w * 4;
        uint8_t* drow = out_ + ((size_t)py * outW_) * 4;
        for (int px = x0; px < x1; px++) {
            int sx = (px - x) * s.w / w;
            if (flip) sx = s.w - 1 - sx;
            if (sx < 0 || sx >= s.w) continue;
            const uint8_t* src = srow + (size_t)sx * 4;
            const int a = src[3];
            if (!a) continue;
            uint8_t* dst = drow + (size_t)px * 4;
            if (a == 255) {
                dst[0] = src[0]; dst[1] = src[1]; dst[2] = src[2]; dst[3] = 255;
            } else {
                const int ia = 255 - a;
                dst[0] = (uint8_t)((src[0] * a + dst[0] * ia) / 255);
                dst[1] = (uint8_t)((src[1] * a + dst[1] * ia) / 255);
                dst[2] = (uint8_t)((src[2] * a + dst[2] * ia) / 255);
                dst[3] = 255;
            }
        }
    }
}

void McFastBridge::getVersion(JQUTIL_NS::JQFunctionInfo &info) {
    info.GetReturnValue().Set(JS_NewInt32(info.GetContext(), 2));
}

void McFastBridge::renderFrame(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) return;
    JSValueConst o = info[0];

    size_t worldLen = 0, lightLen = 0, outLen = 0;
    const uint8_t* world = OptBuf(ctx, o, "world", worldLen);
    const uint8_t* light = OptBuf(ctx, o, "light", lightLen);
    uint8_t* out = OptBuf(ctx, o, "out", outLen);
    const int32_t worldW = OptInt(ctx, o, "worldW", 0);
    const int32_t worldH = OptInt(ctx, o, "worldH", 0);
    const int32_t camX = OptInt(ctx, o, "camX", 0);
    const int32_t camY = OptInt(ctx, o, "camY", 0);
    const int32_t W = OptInt(ctx, o, "outW", 0);
    const int32_t H = OptInt(ctx, o, "outH", 0);
    const int32_t ts = OptInt(ctx, o, "ts", 0);
    const int32_t skyR = OptInt(ctx, o, "skyR", 126);
    const int32_t skyG = OptInt(ctx, o, "skyG", 192);
    const int32_t skyB = OptInt(ctx, o, "skyB", 238);
    const int32_t heldTorch = OptInt(ctx, o, "heldTorch", 0);
    const int32_t ptx = OptInt(ctx, o, "ptx", 0);
    const int32_t pty = OptInt(ctx, o, "pty", 0);
    const int32_t starA = OptInt(ctx, o, "starA", 0); // sa*1000，0=不画星
    const int32_t day = OptInt(ctx, o, "day", 1);

    if (!world || !out || worldW <= 0 || worldH <= 0 || W <= 0 || H <= 0 || ts <= 0) return;
    if (worldLen < (size_t)worldW * worldH) return;
    if (outLen < (size_t)W * H * 4) return;
    const bool hasLight = light && lightLen >= (size_t)worldW * worldH;
    // 记录帧缓冲，供随后 drawSprite 叠画精灵（putImageData 前）
    out_ = out;
    outW_ = W;
    outH_ = H;

    // 1) 天空：RGBA 小端打包整幅填充
    const uint32_t sky = (uint32_t)skyR | ((uint32_t)skyG << 8) | ((uint32_t)skyB << 16) | 0xff000000u;
    {
        uint32_t* p = reinterpret_cast<uint32_t*>(out);
        const size_t n = (size_t)W * H;
        for (size_t i = 0; i < n; i++) p[i] = sky;
    }

    // 2) 星点：入夜确定性 LCG（与 JS 公式逐位一致）
    if (starA > 0) {
        const double sa = starA / 1000.0;
        uint32_t sd = (uint32_t)(97531 + day * 7919);
        auto rnd = [&sd]() -> double {
            sd = sd * 1664525u + 1013904223u;
            return sd / 4294967296.0;
        };
        for (int i = 0; i < 70; i++) {
            const int sx = (int)(rnd() * W);
            const int sy = (int)(rnd() * H * 0.75);
            const bool big = rnd() > 0.85;
            const double a = sa * (big ? 0.95 : 0.55 + rnd() * 0.3);
            const int ai = (int)(a * 256 + 0.5);
            if (ai <= 0) continue;
            const int sz = big ? 2 : 1;
            for (int dy = 0; dy < sz; dy++) {
                const int y = sy + dy;
                if (y < 0 || y >= H) continue;
                for (int dx = 0; dx < sz; dx++) {
                    const int x = sx + dx;
                    if (x < 0 || x >= W) continue;
                    uint8_t* px = out + ((size_t)y * W + x) * 4;
                    px[0] = (uint8_t)((px[0] * (256 - ai) + 255 * ai) >> 8);
                    px[1] = (uint8_t)((px[1] * (256 - ai) + 255 * ai) >> 8);
                    px[2] = (uint8_t)((px[2] * (256 - ai) + 255 * ai) >> 8);
                }
            }
        }
    }

    // 3) 地形 + 光照压暗（vis 区，空气格整格跳过，与 JS 一致）
    const int startTx = camX / ts - (camX % ts != 0 && camX < 0 ? 1 : 0) - 1;
    const int startTy = camY / ts - (camY % ts != 0 && camY < 0 ? 1 : 0) - 1;
    const int endTx = (camX + W) / ts + 1;
    const int endTy = (camY + H) / ts + 1;

    for (int ty = startTy; ty <= endTy; ty++) {
        const int by = ty * ts - camY;
        if (by + ts <= 0 || by >= H) continue;
        // 垂直裁剪一次算好
        int py0 = 0, py1 = ts;
        if (by < 0) py0 = -by;
        if (by + ts > H) py1 = H - by;
        if (py0 >= py1) continue;

        for (int tx = startTx; tx <= endTx; tx++) {
            const int bx = tx * ts - camX;
            if (bx + ts <= 0 || bx >= W) continue;
            if (tx < 0 || tx >= worldW || ty < 0 || ty >= worldH) continue;
            const uint8_t b = world[(size_t)ty * worldW + tx];
            if (b == 0) continue;

            int px0 = 0, px1 = ts;
            if (bx < 0) px0 = -bx;
            if (bx + ts > W) px1 = W - bx;
            if (px0 >= px1) continue;
            const int copyW = px1 - px0;

            auto tit = tiles_.find(b);
            if (tit != tiles_.end() && tileTs_ == ts) {
                const uint8_t* tex = tit->second.data();
                if (alphaIds_.count(b)) {
                    // 镂空素材（火把）：alpha=0 像素保留背景，不覆盖
                    for (int py = py0; py < py1; py++) {
                        uint8_t* dst = out + ((size_t)(by + py) * W + (bx + px0)) * 4;
                        const uint8_t* src = tex + ((size_t)py * ts + px0) * 4;
                        for (int x = 0; x < copyW; x++) {
                            if (src[3]) { dst[0] = src[0]; dst[1] = src[1]; dst[2] = src[2]; dst[3] = src[3]; }
                            dst += 4; src += 4;
                        }
                    }
                } else {
                    for (int py = py0; py < py1; py++) {
                        uint8_t* dst = out + ((size_t)(by + py) * W + (bx + px0)) * 4;
                        const uint8_t* src = tex + ((size_t)py * ts + px0) * 4;
                        memcpy(dst, src, (size_t)copyW * 4);
                    }
                }
            } else {
                auto cit = colors_.find(b);
                const uint32_t c = cit != colors_.end() ? cit->second : 0x888888u;
                const uint8_t cr = (c >> 16) & 0xff, cg = (c >> 8) & 0xff, cb = c & 0xff;
                for (int py = py0; py < py1; py++) {
                    uint8_t* dst = out + ((size_t)(by + py) * W + (bx + px0)) * 4;
                    for (int x = 0; x < copyW; x++) {
                        dst[0] = cr; dst[1] = cg; dst[2] = cb; dst[3] = 0xff;
                        dst += 4;
                    }
                }
            }

            // 光照压暗：si 档量化（等价 JS (1-lv/15)*20 取整）
            int lv = hasLight ? light[(size_t)ty * worldW + tx] : 15;
            if (heldTorch) {
                const int dx = tx - ptx, dy = ty - pty;
                const int d = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
                const int boost = 14 - d;
                if (boost > lv) lv = boost;
            }
            if (lv >= 15) continue;
            // 镂空格（火把）本身是光源，压暗会把透明处的背景压出黑块
            if (alphaIds_.count(b)) continue;
            const int si = (300 - 20 * lv) / 15; // 1..20
            if (si <= 0) continue;
            const int f = 20 - si;
            for (int py = py0; py < py1; py++) {
                uint8_t* dst = out + ((size_t)(by + py) * W + (bx + px0)) * 4;
                for (int x = 0; x < copyW; x++) {
                    dst[0] = (uint8_t)(dst[0] * f / 20);
                    dst[1] = (uint8_t)(dst[1] * f / 20);
                    dst[2] = (uint8_t)(dst[2] * f / 20);
                    dst += 4;
                }
            }
        }
    }
}

JSValue McFastBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "McFast");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new McFastBridge();
    });
    tpl->SetProtoMethod("setTile", &McFastBridge::setTile);
    tpl->SetProtoMethod("setColor", &McFastBridge::setColor);
    tpl->SetProtoMethod("clearTiles", &McFastBridge::clearTiles);
    tpl->SetProtoMethod("setSprite", &McFastBridge::setSprite);
    tpl->SetProtoMethod("drawSprite", &McFastBridge::drawSprite);
    tpl->SetProtoMethod("renderFrame", &McFastBridge::renderFrame);
    tpl->SetProtoMethod("getVersion", &McFastBridge::getVersion);
    return tpl->CallConstructor();
}
