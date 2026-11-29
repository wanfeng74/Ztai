<template>
  <div
    class="z-key"
    :class="['z-key-' + kind, pressed ? 'z-key-pressed' : '']"
    :style="{ flex: flexGrow }"
    @touchstart="onDown"
    @touchend="onUp"
    @touchcancel="onCancel"
    @click="onClick"
  >
    <text class="z-key-text" :class="'z-key-text-' + kind">{{ text }}</text>
  </div>
</template>

<script>
// 只走 click 提交（与原版计算器 button.vue 一致的可靠路径）：
// touch 事件仅用于按压视觉反馈，绝不 emit，避免 touchend + 合成 click 双触发；
// 也避免某些 weex 版本上 touch 序列不完整导致的“按了没反应”。
export default {
  name: 'ZKey',
  props: {
    text: { type: String, default: '' },
    kind: { type: String, default: 'num' }, // num | op | func | accent | danger
    flexGrow: { type: Number, default: 1 }
  },
  data() {
    return { pressed: false };
  },
  methods: {
    onDown() { this.pressed = true; },
    onUp() { this.pressed = false; },
    onCancel() { this.pressed = false; },
    onClick() {
      this.pressed = false;
      this.$emit('tap');
    }
  }
};
</script>

<style scoped>
.z-key {
  margin: 2px;
  border-radius: 12px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.z-key-num { background-color: #14233F; border-color: rgba(255, 255, 255, 0.06); }
.z-key-op { background-color: #102A3C; border-color: rgba(43, 212, 176, 0.22); }
.z-key-func { background-color: #121A2E; border-color: rgba(122, 156, 245, 0.20); }
.z-key-accent { background-color: #28305E; border-color: rgba(165, 184, 255, 0.35); }
.z-key-danger {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-color: rgba(157, 242, 218, 0.6);
}
.z-key-pressed { opacity: 0.62; }
.z-key-text { font-size: 20px; font-weight: bold; }
.z-key-text-num { color: #E6EEFC; }
.z-key-text-op { color: #9DF2DA; }
.z-key-text-func { color: #A9B8D4; }
.z-key-text-accent { color: #CFF7EA; }
.z-key-text-danger { color: #06251F; }
</style>
