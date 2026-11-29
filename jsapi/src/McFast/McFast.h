#ifndef MC_FAST_H
#define MC_FAST_H

#include "jqutil_v2/jqutil.h"
#include <JQuickContext.h>
#include <cstdint>
#include <map>
#include <set>
#include <vector>

// ============================================================
// McFast：2D 我的世界（appid …350）整帧地形渲染原生化。
//
// 动机：笔端 QuickJS 羸弱，地形渲染每帧 500+ 次 fillRect/putImageData
// 跨 JS→C 边界，真机实测 render 段 36~44ms（超 33ms 帧预算），是帧耗
// 第一大头。本模块把 天空渐变+星点+tile 贴图+光照压暗 整个地形层一次
// 合成进 JS 提供的帧缓冲（canvas getImageData 的 RGBA buffer），JS 每帧
// 只剩 renderFrame ×1 + putImageData ×1，跨界调用从 ~1200 次降到 2 次。
//
// 绘制语义逐位对齐 JS 旧路径（index.vue render 地形段）：
//   · 全缓冲先填天空色；
//   · 星点：入夜确定性 LCG（种子 97531+day*7919，整夜不闪）70 颗，
//     白色按 sa 权重 alpha 混合（只在天空上，先画再盖地形）；
//   · 地形：vis 区内 b==0 空气格跳过（不画也不压暗，与 JS 一致），
//     有纹理贴纹理（边界裁剪），无纹理用 setColor 兜底纯色；
//   · 光照压暗：lv 0-15 → si=floor((300-20*lv)/15) 档（等价 JS
//     (1-lv/15)*20 向下取整），手持火把曼哈顿半径 9 动态增亮
//     （boost=14-d，与 _shade 一致），si>0 则 dst=dst*(20-si)/20。
//   夜色全屏压暗/火把光圈/生物/玩家/特效仍在 JS 画布层，调用少不动。
//
// JS API：
//   McFast.setTile(id, arrayBuffer, ts)   上传一个方块纹理 ts×ts×4 RGBA
//   McFast.setColor(id, r, g, b)          无纹理方块兜底纯色
//   McFast.clearTiles()
//   McFast.renderFrame({world,worldW,worldH,camX,camY,out,outW,outH,ts,
//                       skyR,skyG,skyB,light,heldTorch,ptx,pty,starA,day})
//   McFast.drawSprite(id, x, y, w, h, flip)
//       在最近一次 renderFrame 的帧缓冲上叠画精灵（最近邻缩放+翻转+alpha），
//       须在 JS putImageData 之前调用；每只生物 1 次跨界调用。
//   McFast.setSprite(id, arrayBuffer, sw, sh)  上传精灵 sw×sh×4 RGBA
//   McFast.getVersion() → 2
// ============================================================

class McFastBridge : public JQUTIL_NS::JQBaseObject {
public:
    McFastBridge() = default;

    void setTile(JQUTIL_NS::JQFunctionInfo &info);
    void setColor(JQUTIL_NS::JQFunctionInfo &info);
    void clearTiles(JQUTIL_NS::JQFunctionInfo &info);
    void setSprite(JQUTIL_NS::JQFunctionInfo &info);
    void drawSprite(JQUTIL_NS::JQFunctionInfo &info);
    void renderFrame(JQUTIL_NS::JQFunctionInfo &info);
    void getVersion(JQUTIL_NS::JQFunctionInfo &info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    // 无线程/句柄资源，仅内存表；app 销毁随 context 回收
    static void ForceReleaseAll() {}

private:
    struct Sprite {
        int w = 0, h = 0;
        std::vector<uint8_t> px;                 // w*h*4 RGBA
    };
    std::map<int, std::vector<uint8_t>> tiles_;  // id → ts*ts*4 RGBA
    std::map<int, uint32_t> colors_;             // id → 0xRRGGBB 兜底
    std::set<int> alphaIds_;                     // 含 alpha=0 像素的 tile（火把等镂空素材）
    int tileTs_ = 0;                             // 最近一次 setTile 的 ts
    std::map<int, Sprite> sprites_;              // 精灵图（生物正面帧）
    // 最近一次 renderFrame 的帧缓冲（drawSprite 直接叠画，putImageData 前有效）
    uint8_t* out_ = nullptr;
    int outW_ = 0, outH_ = 0;
};

#endif // MC_FAST_H
