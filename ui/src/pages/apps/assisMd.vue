<template>
  <div class="msg-content">
    <template v-for="(block, bi) in blocks">
      <div v-if="block.type === 'line'" :key="'bl'+bi"
           :style="block.indent ? 'padding-left: ' + (block.indent * 16) + 'px;' : ''"
           :class="['msg-line', 'msg-line-' + block.variant, block.role === 'user' ? 'msg-line-u' : 'msg-line-a']">
        <text v-if="block.prefix"
              :class="['msg-prefix', block.role === 'user' ? 'txt-u' : 'txt-a']">{{ block.prefix }}</text>
        <template v-for="(seg, si) in block.segments">
          <text v-if="seg.type === 'text'"
                :key="'sgt'+bi+'-'+si"
                :class="['msg-seg', 'msg-seg-text', block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
          <text v-else-if="seg.type === 'bold'"
                :key="'sgb'+bi+'-'+si"
                :class="['msg-seg', 'msg-seg-bold', block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
          <text v-else-if="seg.type === 'italic'"
                :key="'sgi'+bi+'-'+si"
                :class="['msg-seg', 'msg-seg-italic', block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
          <text v-else-if="seg.type === 'strike'"
                :key="'sgs'+bi+'-'+si"
                :class="['msg-seg', 'msg-seg-strike', block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
          <text v-else-if="seg.type === 'link'"
                :key="'sglk'+bi+'-'+si"
                :class="['msg-seg', 'msg-seg-link']" @click="openLink(seg.url)">{{ seg.text }}</text>
          <text v-else-if="seg.type === 'code'"
                :key="'sgc'+bi+'-'+si"
                :class="['msg-seg', 'msg-seg-code', block.role === 'user' ? 'msg-seg-code-u' : 'msg-seg-code-a']">{{ seg.text }}</text>
          <div v-else-if="seg.type === 'latex'"
               :key="'sgl'+bi+'-'+si"
               :class="['msg-latex-wrap', seg.display === 'block' ? 'msg-latex-block' : 'msg-latex-inline']">
            <latex class="msg-latex"
                   :style="'font-size: ' + (seg.display === 'block' ? '20px' : '16px') + '; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                   :value="seg.value"></latex>
          </div>
        </template>
      </div>
      <div v-else-if="block.type === 'hr'" :key="'bh'+bi" class="msg-hr"></div>
      <div v-else-if="block.type === 'code'" :key="'bc'+bi" class="msg-code-block">
        <text :class="['msg-code-text', block.role === 'user' ? 'msg-code-text-u' : 'msg-code-text-a']">{{ block.text }}</text>
      </div>
      <div v-else-if="block.type === 'latex_block'" :key="'blx'+bi" class="msg-latex-wrap msg-latex-block">
        <latex class="msg-latex"
               :style="'font-size: 20px; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
               :value="block.value"></latex>
      </div>
      <div v-else-if="block.type === 'spacer'" :key="'bs'+bi" class="msg-block-spacer"></div>
    </template>
  </div>
</template>

<script>
export default {
  props: {
    msg: { type: Object, required: true },
    parser: { type: Function, required: true }
  },
  computed: {
    blocks: function() {
      return this.parser(this.msg);
    }
  },
  methods: {
    openLink: function(url) {
      console.log('Open link (browser removed):', url);
    }
  }
}
</script>

<style scoped>
/* 继承父组件的样式，不需要在这里重复定义复杂的样式，因为微信小程序/Weex可能不支持作用域穿透，但通常子组件可以自己定义需要的少量样式，不过最好把相关的样式放进来 */
.msg-content { flex-direction: column; }
.msg-line { flex-direction: row; flex-wrap: wrap; align-items: center; margin-bottom: 4px; }
.msg-line:last-child { margin-bottom: 0; }
.msg-line-heading1 { margin-bottom: 8px; }
.msg-line-heading2, .msg-line-heading3 { margin-bottom: 6px; }
.msg-line-heading4, .msg-line-heading5, .msg-line-heading6 { margin-bottom: 6px; }

.msg-prefix, .msg-seg { font-size: 16px; line-height: 24px; }
.msg-line-heading1 .msg-seg, .msg-line-heading1 .msg-prefix { font-size: 20px; line-height: 28px; font-weight: bold; }
.msg-line-heading2 .msg-seg, .msg-line-heading2 .msg-prefix { font-size: 18px; line-height: 26px; font-weight: bold; }
.msg-line-heading3 .msg-seg, .msg-line-heading3 .msg-prefix { font-size: 17px; line-height: 24px; font-weight: bold; }
.msg-line-heading4 .msg-seg, .msg-line-heading4 .msg-prefix { font-size: 16px; line-height: 24px; font-weight: bold; }

.txt-u { color: #e2e4e9; }
.txt-a { color: #c0c4d6; }
.msg-seg-bold { font-weight: bold; }
.msg-seg-italic { font-style: italic; }
.msg-seg-strike { text-decoration: line-through; }
.msg-seg-link { color: #448aff; text-decoration: underline; }

.msg-seg-code {
  font-family: monospace;
  font-size: 14px;
  padding-left: 4px;
  padding-right: 4px;
  border-radius: 8px;
}
.msg-seg-code-u { background-color: rgba(255,255,255,0.1); color: #e2e4e9; }
.msg-seg-code-a { background-color: rgba(0,0,0,0.2); color: #b388ff; }

.msg-latex-wrap { justify-content: center; }
.msg-latex-inline { margin-left: 2px; margin-right: 2px; align-items: center; }
.msg-latex-block { width: 100%; align-items: center; margin-top: 8px; margin-bottom: 8px; }

.msg-hr { height: 1px; background-color: rgba(255,255,255,0.1); margin-top: 8px; margin-bottom: 8px; }

.msg-code-block {
  background-color: rgba(0,0,0,0.25);
  border-radius: 10px;
  padding: 10px;
  margin-top: 6px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}
.msg-code-text { font-family: monospace; font-size: 13px; line-height: 20px; }
.msg-code-text-u { color: #e2e4e9; }
.msg-code-text-a { color: #9499b0; }

.msg-block-spacer { height: 8px; }
</style>
