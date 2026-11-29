<!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
> 来源：[https://docs.posc.net/#/app/event/touch](https://docs.posc.net/#/app/event/touch)
> 提取日期：2026-09-13
> 资料类型：官方文档整理（未对原厂实现另行验证）

# 左滑事件

#### 监听左滑事件

```javascript
// 禁用左滑退出
this.$page.$npage.setSupportBack(false);
// 监听backpressed（左滑事件）
let backpressed = () => {
    this.$page.finish();
};
this.$page.$npage.on("backpressed", backpressed);

// 注销
this.$page.$npage.off("backpressed", backpressed);
```
