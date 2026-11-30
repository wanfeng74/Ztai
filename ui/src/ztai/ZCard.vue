<template>
  <div class="z-card" :class="['z-card-pad-' + pad, glow ? 'z-card-glow' : '', accent ? 'z-card-accent' : '']">
    <slot></slot>
  </div>
</template>

<script>
export default {
  name: 'ZCard',
  props: {
    pad: { type: String, default: 'md' },
    glow: { type: Boolean, default: false },
    accent: { type: Boolean, default: false }
  }
};
</script>

<style scoped>
.z-card {
  background-color: #121A2E;
  background-image: linear-gradient(150deg, #121A2E 0%, #16203A 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
  border-radius: 18px;
}
.z-card-pad-sm { padding: 10px; }
.z-card-pad-md { padding: 16px; }
.z-card-pad-lg { padding: 22px; }
.z-card-accent { border-color: rgba(157, 242, 218, 0.32); }
.z-card-glow { border-color: rgba(43, 212, 176, 0.45); }
</style>
