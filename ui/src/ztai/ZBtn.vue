<template>
  <div class="z-btn" :class="['z-btn-' + kind, wide ? 'z-btn-wide' : '']" @click="onClick">
    <text class="z-btn-txt" :class="'z-btn-txt-' + kind">{{ text }}</text>
  </div>
</template>

<script>
// 通用按钮：solid(薄荷) / ghost(描边) / danger(红) / accent(长春花)
export default {
  name: 'ZBtn',
  props: {
    text: { type: String, default: '' },
    kind: { type: String, default: 'solid' },
    wide: { type: Boolean, default: false }
  },
  methods: {
    onClick() { this.$emit('tap'); }
  }
};
</script>

<style scoped>
.z-btn {
  height: 34px;
  padding-left: 18px;
  padding-right: 18px;
  border-radius: 17px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
}
.z-btn-wide { width: 100%; }
.z-btn-solid { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-color: rgba(157, 242, 218, 0.7); }
.z-btn-ghost { background-color: rgba(7, 11, 20, 0.4); border-color: rgba(157, 242, 218, 0.35); }
.z-btn-accent { background-color: #28305E; border-color: rgba(165, 184, 255, 0.45); }
.z-btn-danger { background-color: rgba(255, 107, 97, 0.14); border-color: rgba(255, 107, 97, 0.5); }
.z-btn-txt { font-size: 13px; font-weight: bold; letter-spacing: 1px; }
.z-btn-txt-solid { color: #06251F; }
.z-btn-txt-ghost { color: #9DF2DA; }
.z-btn-txt-accent { color: #CFF7EA; }
.z-btn-txt-danger { color: #FFB0AA; }
</style>
