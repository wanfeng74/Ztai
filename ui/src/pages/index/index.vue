<template>
  <ZPage title="Ztai" subtitle="CALCULATOR">
    <div class="calc">
      <div v-if="loading" class="boot">
        <text class="boot-text">正在准备运算模块…</text>
      </div>
      <template v-else>
        <div class="screen">
          <div class="expr-row">
            <text class="expr-text">{{ exprText || 'ZTAI ENGINE · READY' }}</text>
          </div>
          <ZCard class="result-card" pad="sm" glow="true">
            <text :style="{ color: textColor }" :class="['result-text', display.length > 12 ? 'result-text-sm' : '']">{{ display }}</text>
          </ZCard>
        </div>
        <div class="keypad">
          <div class="pad-row" v-for="(row, rowIndex) in padRows" :key="'r' + rowIndex">
            <ZKey
              v-for="(key, keyIndex) in row"
              :key="'k' + rowIndex + '-' + keyIndex"
              :text="key.text"
              :kind="key.kind"
              :flex-grow="key.flex || 1"
              :style="{ height: '14vh' }"
              @tap="onKey(key)"
            />
          </div>
        </div>
        <div class="foot">
          <text class="foot-text">{{ footerText }}</text>
          <text class="foot-text foot-dim">ZTAI · v2.2.1</text>
        </div>
      </template>
    </div>
  </ZPage>
</template>

<script>
import ZPage from '../../ztai/ZPage.vue';
import ZCard from '../../ztai/ZCard.vue';
import ZKey from '../../ztai/ZKey.vue';
import CalculatorCore from './calculator/core';
import { defaultKeyMap, invKeyMap } from './calculator/key-map';

const textColors = {
  normal: '#E6EEFC',
  suc: '#3FD98B',
  err: '#FF6B61'
};

const DIGITS = '0123456789.';
const OP_TEXT = ['+', '-', '×', '÷', '^', 'xⁿ', '!', '(', ')'];

export default {
  name: 'calculator',
  components: { ZPage, ZCard, ZKey },
  data() {
    return {
      loading: true,
      didWarmUp: false,
      textColor: textColors.normal,
      core: new CalculatorCore(),
      Dbase: null,
      desktopEntrySecret: '1999',
      pageTestSecretEnabled: true,
      exprText: '',
      pressedCount: 0,
    };
  },
  computed: {
    keyMap() {
      const base = this.core.isInv ? invKeyMap : defaultKeyMap;
      const unitText = this.core.unit === 'rad' ? 'deg' : 'rad';
      return {
        line1: base.line1,
        line2: [{ ...base.line2[0], text: unitText }, ...base.line2.slice(1)],
        line3: base.line3,
      };
    },
    padRows() {
      const map = this.keyMap;
      const rows = [map.line1, map.line2, map.line3].map(row => row.map(k => ({
        text: k.text,
        expr: k.expr,
        kind: this.keyKind(k.text),
        flex: 1,
      })));
      // 第三行末尾补 "="（占 2 格，与其余 11 键对齐）
      rows[2].push({ text: '=', expr: null, kind: 'danger', flex: 2 });
      return rows;
    },
    display() {
      const v = this.core.getDisplay();
      return v === undefined || v === null || v === '' ? '0' : String(v);
    },
    footerText() {
      return this.core.isInv ? 'INV · 科学函数已反转' : 'RAD · 标准科学计算';
    },
  },
  mounted() {
    this.onShow();
  },
  methods: {
    keyKind(text) {
      const t = String(text || '');
      if (t === '=') return 'danger';
      if (t === 'AC') return 'accent';
      if (t === 'Del' || t === '<unit>') return 'accent';
      if (t === 'deg' || t === 'rad') return 'accent';
      if (DIGITS.indexOf(t) >= 0) return 'num';
      if (OP_TEXT.indexOf(t) >= 0) return 'op';
      return 'func';
    },
    loadDesktopEntrySecret() {
      try {
        if (!this.Dbase) {
          let M = null;
          try { M = require('bridge'); } catch (e) {}
          if (!M && typeof bridge !== 'undefined') M = bridge;
          if (M) {
            this.Dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
          }
        }
        if (!this.Dbase || typeof this.Dbase.read !== 'function') return;
        const configs = this.Dbase.read('sys_adaptation_configs');
        let secret = configs && typeof configs === 'object' ? configs.desktopEntrySecret : null;
        if (secret === undefined || secret === null) secret = '';
        secret = String(secret).replace(/[^0-9]/g, '').trim();
        this.desktopEntrySecret = secret || '1999';

        let enabled = configs && typeof configs === 'object' ? configs.pageTestSecretEnabled : undefined;
        if (enabled === undefined || enabled === null) enabled = true;
        this.pageTestSecretEnabled = !!enabled;
      } catch (e) {
        this.desktopEntrySecret = '1999';
        this.pageTestSecretEnabled = true;
      }
    },
    checkSecret(val) {
      const s = String(val || '').trim();
      if (s === String(this.desktopEntrySecret || '1999')) {
        $falcon.navTo('desktop', { from: 'index' });
        return;
      }
      if (s === '985211') {
        $falcon.navTo('safemod', { from: 'index' });
        return;
      }
      if (!this.pageTestSecretEnabled) return;
      if (s === '1998') {
        $falcon.navTo('tools_settings', { from: 'index' });
      } else if (s === '1996') {
        $falcon.navTo('tools_video', { from: 'index' });
      } else if (s === '19950000') {
        $falcon.navTo('apps_webui', { from: 'index' });
      } else if (s === '1994') {
        $falcon.navTo('tools_keyboard', { from: 'index' });
      } else if (s === '1981') {
        $falcon.navTo('apps_qqbot', { from: 'index' });
      } else if (s === '19910000') {
        $falcon.navTo('apps_webui', { from: 'index' });
      } else if (s === '114514') {
        $falcon.navTo('apps_widthtest', { from: 'index' });
      }
    },
    onKey(key) {
      const t = String(key.text || '');
      // 同键 160ms 去抖：防个别宿主把一次点击派发两次（双触发 bug）
      const now = Date.now();
      if (this._lastTapText === t && now - (this._lastTapAt || 0) < 160) return;
      this._lastTapText = t;
      this._lastTapAt = now;
      this.textColor = textColors.normal;
      this.pressedCount += 1;
      if (t === 'AC') {
        this.core.clearExprs();
        this.exprText = '';
        return;
      }
      if (t === 'Del') {
        this.core.rmExpr();
        this.exprText = this.exprText.slice(0, Math.max(0, this.exprText.length - 1));
        return;
      }
      if (t === 'deg' || t === 'rad') {
        this.core.toggleUnit();
        return;
      }
      if (t === '=') {
        const ok = this.core.evaluate();
        if (ok === true) {
          this.textColor = textColors.suc;
          this.checkSecret(this.display);
        } else if (ok === false) {
          this.textColor = textColors.err;
        }
        return;
      }
      if (key.expr) this.core.input(key.expr);
      // 表达式面板：只记录可读符号，最大 40 字符
      const piece = (t === '<unit>' || t === 'inv') ? '' : t;
      if (piece) this.exprText = (this.exprText + piece).slice(-40);
    },
    onShow() {
      this.loadDesktopEntrySecret();
      this.textColor = textColors.normal;
      this.exprText = '';
      this.core.clearExprs();
      this.core.result = null;

      if (this.didWarmUp) {
        this.loading = false;
        return;
      }
      this.loading = true;
      setTimeout(() => {
        this.core.warmUp();
        this.didWarmUp = true;
        this.loading = false;
      }, 100);
    },
  }
};
</script>

<style lang="less" scoped>
.calc {
  flex: 1;
  flex-direction: column;
  padding: 6px 12px 6px 12px;
}
.boot {
  flex: 1;
  justify-content: center;
  align-items: center;
}
.boot-text {
  color: #8C9AB4;
  font-size: 18px;
  letter-spacing: 1px;
}
.screen {
  flex-direction: column;
}
.expr-row {
  height: 14px;
  justify-content: flex-end;
  padding-right: 6px;
}
.expr-text {
  color: #8C9AB4;
  font-size: 11px;
  letter-spacing: 1px;
}
.result-card {
  margin-top: 3px;
  height: 44px;
  justify-content: center;
  padding-left: 14px;
  padding-right: 14px;
}
.result-text {
  font-size: 22px;
  font-weight: bold;
  letter-spacing: 1px;
  lines: 1;
}
.result-text-sm {
  font-size: 19px;
}
.keypad {
  margin-top: 5px;
  flex-direction: column;
}
.pad-row {
  height: 16vh;
  flex-direction: row;
}
.foot {
  height: 12px;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-left: 4px;
  padding-right: 4px;
}
.foot-text {
  color: #5E6E8C;
  font-size: 10px;
  letter-spacing: 1px;
}
.foot-dim {
  color: #33415C;
}
</style>
