<template>
  <div class="z-page">
    <div class="z-page-bg"></div>
    <div v-if="title" class="z-nav">
      <div class="z-nav-left">
        <div class="z-brand-dot"></div>
        <text class="z-nav-title">{{ title }}</text>
      </div>
      <text v-if="subtitle" class="z-nav-sub">{{ subtitle }}</text>
      <div class="z-nav-right"><slot name="nav-right"></slot></div>
    </div>
    <div class="z-body"><slot></slot></div>
  </div>
</template>

<script>
export default {
  name: 'ZPage',
  props: {
    title: { type: String, default: '' },
    subtitle: { type: String, default: '' }
  }
};
</script>

<style scoped>
.z-page { width: 100%; height: 100%; flex-direction: column; background-color: #070B14; position: relative; }
.z-page-bg {
  position: absolute; left: 0; right: 0; top: 0; bottom: 0;
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.z-nav {
  height: 46px; flex-direction: row; align-items: center;
  padding-left: 18px; padding-right: 18px; z-index: 2;
  border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.12);
}
.z-nav-left { flex-direction: row; align-items: center; }
.z-brand-dot { width: 8px; height: 8px; border-radius: 4px; background-color: #2BD4B0; margin-right: 10px; }
.z-nav-title { color: #E6EEFC; font-size: 17px; font-weight: bold; letter-spacing: 2px; }
.z-nav-sub { color: #8C9AB4; font-size: 11px; margin-left: 12px; letter-spacing: 1px; }
.z-nav-right { flex: 1; flex-direction: row; justify-content: flex-end; align-items: center; }
.z-body { flex: 1; z-index: 1; }
</style>
