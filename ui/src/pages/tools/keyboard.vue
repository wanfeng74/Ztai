<template>
  <div class="wrapper" :class="[keyboardLayout.compact ? 'keyboard-compact' : '']">
    <!-- 左侧：显示与导航区 -->
    <div class="left-panel" :style="leftPanelStyle" :class="!darkTheme ? 't-light-leftpanel' : ''">
      <!-- 顶部操作栏 -->
      <div class="action-bar" :class="!darkTheme ? 't-light-actionbar' : ''">
        <div class="action-btn cancel" @click="cancelAndReturn">
          <text class="action-btn-text cancel-text">Cancel</text>
        </div>
        <div class="action-bar-spacer">
          <text class="action-count-text" v-if="(content || '').length > 20">{{ (content || '').length }}</text>
        </div>
        <div class="action-btn confirm" @click="confirmAndReturn">
          <text class="action-btn-text confirm-text">Done</text>
        </div>
      </div>

      <!-- 系统键盘模式：此处仅显示等待状态 -->
      <div v-if="useSysKb" class="sys-kb-area">
        <text class="sys-kb-hint">系统键盘输入中...</text>
        <text class="sys-kb-preview">{{ displayContent }}</text>
      </div>

      <!-- 改用 scroller 组件恢复文本滚动能力 -->
      <scroller v-if="!useSysKb" ref="displayScroller" class="display-screen" :class="!darkTheme ? 't-light-displayscreen' : ''" scroll-direction="vertical" :show-scrollbar="displayOverflow ? 'true' : 'false'">
        <div ref="displayInner" class="display-inner" @click="onDisplayTap">
          <div
            v-for="(line, lineIndex) in renderLines"
            :key="'line-' + lineIndex"
            class="display-line"
          >
            <div
              v-for="item in line"
              :key="item.type + '-' + item.pos"
              class="char-box"
              :class="[item.isSelect ? 'bg-select' : '']"
              @click="onCharTap(item)"
            >
              <div v-if="item.type === 'cursor' && cursorVisible" class="cursor-caret"></div>
              <text v-else-if="item.type === 'marker'" class="marker-text">{{ item.char }}</text>
              <text v-else-if="item.type === 'text'" class="char-text" :class="[item.isSelect ? 'text-white' : '', !darkTheme ? 't-light-char-text' : '']">{{ item.char }}</text>
            </div>
          </div>
        </div>
      </scroller>

      <!-- 隐藏测量行：20 个半角 '0'，用于实测每字符真实渲染宽度（设计坐标），动态算换行列数 -->
      <div v-if="!useSysKb" ref="charMeasureLine" class="char-measure-line">00000000000000000000</div>

      <div v-if="!useSysKb" class="nav-toolbar" :class="!darkTheme ? 't-light-navtb' : ''">
        <div class="nav-btn nav-btn-dim" :class="!darkTheme ? 't-light-navbtn-dim' : ''" @click="moveCursor('start')"><text class="nav-icon" :class="!darkTheme ? 't-light-navicon' : ''">|<</text></div>
        <div class="nav-btn nav-btn-dim" :class="!darkTheme ? 't-light-navbtn-dim' : ''" @click="moveCursor('left')"><text class="nav-icon" :class="!darkTheme ? 't-light-navicon' : ''"><</text></div>
        <div class="nav-btn nav-btn-dim" :class="!darkTheme ? 't-light-navbtn-dim' : ''" @click="moveCursor('right')"><text class="nav-icon" :class="!darkTheme ? 't-light-navicon' : ''">></text></div>
        <div class="nav-btn nav-btn-dim" :class="!darkTheme ? 't-light-navbtn-dim' : ''" @click="moveCursor('end')"><text class="nav-icon" :class="!darkTheme ? 't-light-navicon' : ''">>|</text></div>
        <div class="nav-btn" :class="!darkTheme ? 't-light-navbtn' : ''" @click="toggleTheme"><text class="nav-icon" :class="!darkTheme ? 't-light-navicon' : ''">{{ darkTheme ? '亮' : '暗' }}</text></div>
      </div>
    </div>

    <!-- 右侧：键盘区 -->
    <div v-if="!useSysKb" class="keyboard-panel" :class="darkTheme ? 't-dark-panel' : ''" :style="keyboardPanelStyle">
      <div class="top-bar-container" :class="darkTheme ? 't-dark-topbar' : ''">
        <div class="tabs">
          <div 
            v-for="tab in tabs" 
            :key="tab.id"
            class="tab-item" 
            :class="[currentLayout === tab.id ? 'tab-active' : '', darkTheme ? (currentLayout === tab.id ? 't-dark-tab-active' : 't-dark-tab') : '']"
            @click="switchLayout(tab.id)"
          >
            <text class="tab-text" :class="[currentLayout === tab.id ? 'tab-text-active' : '', darkTheme ? (currentLayout === tab.id ? 't-dark-tab-text-active' : 't-dark-tab-text') : '']">{{ tab.name }}</text>
          </div>
        </div>

        <!-- 候选词遮罩 -->
        <div class="candidate-box" :class="darkTheme ? 't-dark-cand' : ''" v-if="displayPinyinBuffer.length > 0 || predictionList.length > 0">
          <div class="pinyin-preview" :class="darkTheme ? 't-dark-cand' : ''" v-if="displayPinyinBuffer.length > 0">
            <text class="pinyin-text" :class="darkTheme ? 't-dark-cand-text' : ''">{{ displayPinyinBuffer }}</text>
          </div>
          <scroller class="candidate-scroll" scroll-direction="horizontal" show-scrollbar="false">
            <div class="candidate-inner">
              <div
                  v-for="candidate in candidates"
                  :key="candidate.word"
                  class="candidate-word"
                  :class="[darkTheme ? 't-dark-cand-word' : '', isKeyPressed('candidate-' + candidate.rimeIndex + '-' + candidate.word) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']"
                  @touchstart="onCandidateTouch('down', candidate, $event)"
                  @touchmove="onCandidateTouch('move', candidate, $event)"
                  @touchend="onCandidateTouch('up', candidate, $event)"
                  @touchcancel="onCandidateTouch('cancel', candidate, $event)"
                  @click="onCandidateTap($event, candidate)"
                >
                <text class="candidate-text" :class="darkTheme ? 't-dark-cand-text' : ''">{{ candidate.word }}</text>
              </div>
            </div>
          </scroller>
          <div class="close-candidate" :class="darkTheme ? 't-dark-close' : ''" @click="resetPinyinState()">
            <text class="close-icon" :class="darkTheme ? 't-dark-close-icon' : ''">×</text>
          </div>
        </div>
        <div class="rime-status-box" :class="darkTheme ? 't-dark-cand' : ''" v-else-if="isChineseLayout && rimeEngineState !== 'ready'">
          <text class="rime-status-text" :class="darkTheme ? 't-dark-rime-text' : ''">{{ rimeStatusText }}</text>
          <div v-if="rimeEngineState === 'error'" class="rime-retry" @click="retryRime"><text class="rime-retry-text">重试</text></div>
        </div>
      </div>

      <div class="keys-container" :class="darkTheme ? 't-dark-keys' : ''">

        <!-- 英文键盘 -->
        <div class="keys-area" v-if="currentLayout === 'en'">
          <div class="flex-row">
            <div class="key" v-for="char in keysRow1" :key="char" :class="[darkTheme ? 't-dark' : '', isKeyPressed('en-' + char) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchmove="onVirtualKeyTouch('move', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchend="onVirtualKeyTouch('up', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @click="onVirtualKeyClick('en-' + char, 'insert', getCase(char))">
              <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ getCase(char) }}</text>
            </div>
          </div>
          <div class="flex-row row-padded">
            <div class="key" v-for="char in keysRow2" :key="char" :class="[darkTheme ? 't-dark' : '', isKeyPressed('en-' + char) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchmove="onVirtualKeyTouch('move', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchend="onVirtualKeyTouch('up', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @click="onVirtualKeyClick('en-' + char, 'insert', getCase(char))">
              <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ getCase(char) }}</text>
            </div>
          </div>
          <div class="flex-row">
            <div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-en-tab')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-en-tab', '', 'insert', '    ', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-en-tab', '', 'insert', '    ', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-en-tab', '', 'insert', '    ', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-en-tab', '', 'insert', '    ', $event, false)" @click="onVirtualKeyClick('sp-en-tab', 'insert', '    ')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">Tab</text></div>
            <div class="key" v-for="char in keysRow3" :key="char" :class="[darkTheme ? 't-dark' : '', isKeyPressed('en-' + char) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchmove="onVirtualKeyTouch('move', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchend="onVirtualKeyTouch('up', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @click="onVirtualKeyClick('en-' + char, 'insert', getCase(char))">
              <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ getCase(char) }}</text>
            </div>
            <div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-en-del')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-en-del', '', 'backspace', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-en-del', '', 'backspace', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-en-del', '', 'backspace', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-en-del', '', 'backspace', '', $event, false)" @click="onVirtualKeyClick('sp-en-del', 'backspace', '')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">DEL</text></div>
          </div>
          <div class="flex-row">
            <div class="key special" :class="[isShifted ? 'toggle-active' : '', (!isShifted && darkTheme) ? 't-dark-sp' : '', (!isShifted && darkTheme && isKeyPressed('sp-en-shift')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-en-shift', '', 'shift', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-en-shift', '', 'shift', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-en-shift', '', 'shift', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-en-shift', '', 'shift', '', $event, false)" @click="onVirtualKeyClick('sp-en-shift', 'shift', '')">
              <text class="special-text" :class="[isShifted ? 'text-white' : '', (!isShifted && darkTheme) ? 't-dark-sp-text' : '']">Shift</text>
            </div>
            <div class="key space" :class="[darkTheme ? 't-dark' : '', (darkTheme && isKeyPressed('sp-en-space')) ? 't-key-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-en-space', '', 'insert', ' ', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-en-space', '', 'insert', ' ', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-en-space', '', 'insert', ' ', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-en-space', '', 'insert', ' ', $event, false)" @click="onVirtualKeyClick('sp-en-space', 'insert', ' ')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">Space</text></div>
            <div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-en-dot')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-en-dot', '', 'insert', '.', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-en-dot', '', 'insert', '.', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-en-dot', '', 'insert', '.', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-en-dot', '', 'insert', '.', $event, false)" @click="onVirtualKeyClick('sp-en-dot', 'insert', '.')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">.</text></div>
            <div class="key action" :class="[darkTheme ? 't-dark-action' : '', (darkTheme && isKeyPressed('sp-en-enter')) ? 't-action-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-en-enter', '', 'insert', '\n', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-en-enter', '', 'insert', '\n', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-en-enter', '', 'insert', '\n', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-en-enter', '', 'insert', '\n', $event, false)" @click="onVirtualKeyClick('sp-en-enter', 'insert', '\n')"><text class="action-text">Enter</text></div>
          </div>
        </div>

        <!-- 中文键盘 -->
        <div class="keys-area" v-if="currentLayout === 'cn'">
          <div class="flex-row">
            <div class="key cn-key" v-for="char in keysRow1" :key="char" :class="[darkTheme ? 't-dark' : '', isKeyPressed('cn-' + char) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchmove="onVirtualKeyTouch('move', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchend="onVirtualKeyTouch('up', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'cn-' + char, char, 'pinyin', char, $event, true)" @click="onVirtualKeyClick('cn-' + char, 'pinyin', char)">
              <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ char }}</text>
            </div>
          </div>
          <div class="flex-row row-padded">
            <div class="key cn-key" v-for="char in keysRow2" :key="char" :class="[darkTheme ? 't-dark' : '', isKeyPressed('cn-' + char) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchmove="onVirtualKeyTouch('move', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchend="onVirtualKeyTouch('up', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'cn-' + char, char, 'pinyin', char, $event, true)" @click="onVirtualKeyClick('cn-' + char, 'pinyin', char)">
              <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ char }}</text>
            </div>
          </div>
          <div class="flex-row">
            <div class="key special" :class="[isFilterOn ? 'toggle-active' : '', (!isFilterOn && darkTheme) ? 't-dark-sp' : '', (!isFilterOn && darkTheme && isKeyPressed('sp-cn-filter')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-cn-filter', '', 'filter', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-cn-filter', '', 'filter', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-cn-filter', '', 'filter', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-cn-filter', '', 'filter', '', $event, false)" @click="onVirtualKeyClick('sp-cn-filter', 'filter', '')">
              <text class="special-text" :class="[isFilterOn ? 'text-white' : '', (!isFilterOn && darkTheme) ? 't-dark-sp-text' : '']">Filter</text>
            </div>
            <div class="key cn-key" v-for="char in keysRow3" :key="char" :class="[darkTheme ? 't-dark' : '', isKeyPressed('cn-' + char) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchmove="onVirtualKeyTouch('move', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchend="onVirtualKeyTouch('up', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'cn-' + char, char, 'pinyin', char, $event, true)" @click="onVirtualKeyClick('cn-' + char, 'pinyin', char)">
              <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ char }}</text>
            </div>
            <div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-cn-del')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-cn-del', '', 'cnBack', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-cn-del', '', 'cnBack', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-cn-del', '', 'cnBack', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-cn-del', '', 'cnBack', '', $event, false)" @click="onVirtualKeyClick('sp-cn-del', 'cnBack', '')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">DEL</text></div>
          </div>
          <div class="flex-row">
            <div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-cn-comma')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-cn-comma', '', 'insert', '，', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-cn-comma', '', 'insert', '，', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-cn-comma', '', 'insert', '，', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-cn-comma', '', 'insert', '，', $event, false)" @click="onVirtualKeyClick('sp-cn-comma', 'insert', '，')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">，</text></div>
            <div class="key space" :class="[darkTheme ? 't-dark' : '', (darkTheme && isKeyPressed('sp-cn-space')) ? 't-key-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-cn-space', '', 'space', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-cn-space', '', 'space', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-cn-space', '', 'space', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-cn-space', '', 'space', '', $event, false)" @click="onVirtualKeyClick('sp-cn-space', 'space', '')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">拼音/Space</text></div>
            <div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-cn-period')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-cn-period', '', 'insert', '。', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-cn-period', '', 'insert', '。', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-cn-period', '', 'insert', '。', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-cn-period', '', 'insert', '。', $event, false)" @click="onVirtualKeyClick('sp-cn-period', 'insert', '。')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">。</text></div>
            <div class="key action" :class="[darkTheme ? 't-dark-action' : '', (darkTheme && isKeyPressed('sp-cn-enter')) ? 't-action-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-cn-enter', '', 'enter', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-cn-enter', '', 'enter', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-cn-enter', '', 'enter', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-cn-enter', '', 'enter', '', $event, false)" @click="onVirtualKeyClick('sp-cn-enter', 'enter', '')"><text class="action-text">换行</text></div>
          </div>
        </div>

        <!-- 九键 -->
        <div class="keys-area" v-if="currentLayout === '9'">
          <div class="flex-row">
             <div class="key-wrapper w-25">
                <div class="key special-dark" :class="[darkTheme ? 't-dark-sp' : '', !darkTheme ? 't-light-special-dark' : '', (darkTheme && isKeyPressed('sp-t9-del')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-t9-del', '', 'cnBack', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-t9-del', '', 'cnBack', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-t9-del', '', 'cnBack', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-t9-del', '', 'cnBack', '', $event, false)" @click="onVirtualKeyClick('sp-t9-del', 'cnBack', '')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">DEL</text></div>
             </div>
             <div class="key-wrapper w-25">
                <div class="key special-dark" :class="[darkTheme ? 't-dark-sp' : '', !darkTheme ? 't-light-special-dark' : '', (darkTheme && isKeyPressed('sp-t9-retry')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-t9-retry', '', 'reset', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-t9-retry', '', 'reset', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-t9-retry', '', 'reset', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-t9-retry', '', 'reset', '', $event, false)" @click="onVirtualKeyClick('sp-t9-retry', 'reset', '')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">重输</text></div>
             </div>
             <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice1" :key="i">
                <div class="key t9-key" :class="[darkTheme ? 't-dark' : '', isKeyPressed('t9-' + k.num) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchmove="onVirtualKeyTouch('move', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchend="onVirtualKeyTouch('up', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @click="onVirtualKeyClick('t9-' + k.num, 'pinyin', k.char)">
                  <text class="t9-sub" :class="darkTheme ? 't-dark-t9-sub' : ''">{{ k.num }}</text><text class="t9-main" :class="darkTheme ? 't-dark-key-text' : ''">{{ k.main }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row">
             <div class="key-wrapper w-25">
                <div class="key special-dark" :class="[darkTheme ? 't-dark-sp' : '', !darkTheme ? 't-light-special-dark' : '', (darkTheme && isKeyPressed('sp-t9-comma')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-t9-comma', '', 'insert', '，', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-t9-comma', '', 'insert', '，', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-t9-comma', '', 'insert', '，', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-t9-comma', '', 'insert', '，', $event, false)" @click="onVirtualKeyClick('sp-t9-comma', 'insert', '，')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">，</text></div>
             </div>
             <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice2" :key="i">
                <div class="key t9-key" :class="[darkTheme ? 't-dark' : '', isKeyPressed('t9-' + k.num) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchmove="onVirtualKeyTouch('move', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchend="onVirtualKeyTouch('up', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @click="onVirtualKeyClick('t9-' + k.num, 'pinyin', k.char)">
                  <text class="t9-sub" :class="darkTheme ? 't-dark-t9-sub' : ''">{{ k.num }}</text><text class="t9-main" :class="darkTheme ? 't-dark-key-text' : ''">{{ k.main }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row">
             <div class="key-wrapper w-25">
                <div class="key special-dark" :class="[darkTheme ? 't-dark-sp' : '', !darkTheme ? 't-light-special-dark' : '', (darkTheme && isKeyPressed('sp-t9-period')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-t9-period', '', 'insert', '。', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-t9-period', '', 'insert', '。', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-t9-period', '', 'insert', '。', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-t9-period', '', 'insert', '。', $event, false)" @click="onVirtualKeyClick('sp-t9-period', 'insert', '。')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">。</text></div>
             </div>
             <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice3" :key="i">
                <div class="key t9-key" :class="[darkTheme ? 't-dark' : '', isKeyPressed('t9-' + k.num) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchmove="onVirtualKeyTouch('move', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchend="onVirtualKeyTouch('up', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 't9-' + k.num, k.num, 'pinyin', k.char, $event, true)" @click="onVirtualKeyClick('t9-' + k.num, 'pinyin', k.char)">
                  <text class="t9-sub" :class="darkTheme ? 't-dark-t9-sub' : ''">{{ k.num }}</text><text class="t9-main" :class="darkTheme ? 't-dark-key-text' : ''">{{ k.main }}</text>
                </div>
             </div>
          </div>
        </div>

        <!-- 数字键盘 -->
        <div class="keys-area" v-if="currentLayout === 'num'">
          <div class="flex-row" v-for="(row, rIndex) in numPadRows" :key="rIndex">
             <div class="key-wrapper w-20" v-for="(item, cIndex) in row" :key="cIndex">
                <div class="key" :class="[item.cls || '', darkTheme ? (item.cls === 'special' ? 't-dark-sp' : (item.cls === 'action' ? 't-dark-action' : 't-dark')) : '', isKeyPressed('num-' + item.label) ? (darkTheme ? (item.cls === 'action' ? 't-action-pressed-dark' : (item.cls === 'special' ? 't-sp-pressed-dark' : 't-key-pressed-dark')) : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @touchmove="onVirtualKeyTouch('move', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @touchend="onVirtualKeyTouch('up', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @touchcancel="onVirtualKeyTouch('cancel', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @click="onVirtualKeyClick('num-' + item.label, 'generic', item)">
                   <text :class="[item.cls === 'action' ? 'action-text' : (item.cls === 'special' ? 'special-text' : 'key-text'), darkTheme ? (item.cls === 'action' ? '' : (item.cls === 'special' ? 't-dark-sp-text' : 't-dark-key-text')) : '']">{{ item.label }}</text>
                </div>
             </div>
          </div>
        </div>

        <!-- 符号键盘 -->
        <div class="keys-area" v-if="currentLayout === 'sym'">
          <div class="flex-row" v-for="(row, rIndex) in symRows" :key="rIndex">
             <div class="key-wrapper w-20" v-for="(sym, cIndex) in row" :key="cIndex">
                <div class="key" :class="[darkTheme ? 't-dark' : '', isKeyPressed('sym-' + sym) ? (darkTheme ? 't-key-pressed-dark' : 'key-pressed') : '']" @touchstart="onVirtualKeyTouch('down', 'sym-' + sym, sym, 'insert', sym, $event, true)" @touchmove="onVirtualKeyTouch('move', 'sym-' + sym, sym, 'insert', sym, $event, true)" @touchend="onVirtualKeyTouch('up', 'sym-' + sym, sym, 'insert', sym, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'sym-' + sym, sym, 'insert', sym, $event, true)" @click="onVirtualKeyClick('sym-' + sym, 'insert', sym)">
                   <text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">{{ sym }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-20"><div class="key special" :class="[isSymEn ? 'toggle-active' : '', (!isSymEn && darkTheme) ? 't-dark-sp' : '', (!isSymEn && darkTheme && isKeyPressed('sp-sym-mode')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-sym-mode', '', 'symMode', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-sym-mode', '', 'symMode', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-sym-mode', '', 'symMode', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-sym-mode', '', 'symMode', '', $event, false)" @click="onVirtualKeyClick('sp-sym-mode', 'symMode', '')"><text class="special-text" :class="[isSymEn?'text-white':'', (!isSymEn && darkTheme) ? 't-dark-sp-text' : '']">中/英</text></div></div>
            <div class="key-wrapper w-20"><div class="key" :class="[darkTheme ? 't-dark' : '', (darkTheme && isKeyPressed('sp-sym-hash')) ? 't-key-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-sym-hash', '', 'insert', '#', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-sym-hash', '', 'insert', '#', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-sym-hash', '', 'insert', '#', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-sym-hash', '', 'insert', '#', $event, false)" @click="onVirtualKeyClick('sp-sym-hash', 'insert', '#')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">#</text></div></div>
            <div class="key-wrapper w-20"><div class="key" :class="[darkTheme ? 't-dark' : '', (darkTheme && isKeyPressed('sp-sym-amp')) ? 't-key-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-sym-amp', '', 'insert', '&', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-sym-amp', '', 'insert', '&', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-sym-amp', '', 'insert', '&', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-sym-amp', '', 'insert', '&', $event, false)" @click="onVirtualKeyClick('sp-sym-amp', 'insert', '&')"><text class="key-text" :class="darkTheme ? 't-dark-key-text' : ''">&</text></div></div>
            <div class="key-wrapper w-20"><div class="key special" :class="[darkTheme ? 't-dark-sp' : '', (darkTheme && isKeyPressed('sp-sym-del')) ? 't-sp-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-sym-del', '', 'backspace', '', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-sym-del', '', 'backspace', '', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-sym-del', '', 'backspace', '', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-sym-del', '', 'backspace', '', $event, false)" @click="onVirtualKeyClick('sp-sym-del', 'backspace', '')"><text class="special-text" :class="darkTheme ? 't-dark-sp-text' : ''">DEL</text></div></div>
            <div class="key-wrapper w-20"><div class="key action" :class="[darkTheme ? 't-dark-action' : '', (darkTheme && isKeyPressed('sp-sym-enter')) ? 't-action-pressed-dark' : '']" @touchstart="onVirtualKeyTouch('down', 'sp-sym-enter', '', 'insert', '\n', $event, false)" @touchmove="onVirtualKeyTouch('move', 'sp-sym-enter', '', 'insert', '\n', $event, false)" @touchend="onVirtualKeyTouch('up', 'sp-sym-enter', '', 'insert', '\n', $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 'sp-sym-enter', '', 'insert', '\n', $event, false)" @click="onVirtualKeyClick('sp-sym-enter', 'insert', '\n')"><text class="action-text">Enter</text></div></div>
          </div>
        </div>

        <!-- 编辑键盘 -->
        <div class="keys-area" v-if="currentLayout === 'edit'">
           <div class="flex-row" v-for="(row, rIndex) in editRows" :key="rIndex">
             <div class="key-wrapper w-20" v-for="(item, cIndex) in row" :key="cIndex">
                <div 
                  class="key edit-key" 
                  :class="[
                     item.highlight ? 'edit-highlight' : '', 
                     (item.action === 'select' && selectionActive) ? 'toggle-active' : '',
                     darkTheme ? (item.highlight ? 't-dark-edit-highlight' : (item.action === 'select' && selectionActive ? '' : 't-dark-edit')) : ''
                  ]" 
                  @click="handleEditAction(item)"
                >
                   <text 
                     class="small-text" 
                     :class="[
                       item.highlight ? 'text-white' : '',
                       (item.action === 'select' && selectionActive) ? 'text-white' : '',
                       (!item.highlight && !(item.action === 'select' && selectionActive) && darkTheme) ? 't-dark-small-text' : ''
                     ]"
                   >{{ item.label }}</text>
                </div>
             </div>
           </div>
        </div>

        <!-- 粘贴板键盘 -->
        <div class="keys-area clip-area" v-if="currentLayout === 'clip'">
          <div class="clip-header-row" :class="darkTheme ? 't-dark-clip-head' : ''">
            <text class="clip-header-text" :class="darkTheme ? 't-dark-clip-head-text' : ''">粘贴板历史（点击条目插入）</text>
            <div class="clip-clear-btn" @click="clearClipboardHistory">
              <text class="clip-clear-text">清空</text>
            </div>
          </div>
          <scroller class="clip-list-scroll" scroll-direction="vertical" show-scrollbar="true">
            <div v-if="clipboardHistory.length === 0" class="clip-empty-row">
              <text class="clip-empty-text">暂无记录，复制内容后自动添加</text>
            </div>
            <div 
              v-for="(item, index) in clipboardHistory" 
              :key="index"
              class="clip-item"
              :class="darkTheme ? 't-dark-clip-item' : ''"
              @click="pasteFromHistory(index)"
            >
              <div class="clip-item-left">
                <text class="clip-index-text">{{ index + 1 }}</text>
                <text class="clip-item-text" :class="darkTheme ? 't-dark-clip-text' : ''" :lines="2">{{ clipPreview(item) }}</text>
              </div>
              <div class="clip-item-del" @click.stop="removeClipItem(index)">
                <text class="clip-del-icon">×</text>
              </div>
            </div>
          </scroller>
        </div>

        <!-- 扫词键盘 -->
        <div class="keys-area scan-area" v-if="currentLayout === 'scan'">
          <scroller class="scan-result-scroll" :class="darkTheme ? 't-dark-scan-scroll' : ''" scroll-direction="vertical" show-scrollbar="true">
            <text class="scan-result-text" :class="[darkTheme ? 't-dark-scan-text' : '', scanErrorHint ? 'scan-error-text' : '']">{{ scanHint || scanText || '把笔头对准文字，按下笔尖扫描' }}</text>
          </scroller>
          <div class="scan-insert-row">
            <div class="scan-toggle-btn" :class="[scanSwitchOn ? 'scan-toggle-btn-on' : '', (!scanSwitchOn && darkTheme) ? 't-dark-scan-btn' : '']" @click="toggleScan">
              <text class="scan-toggle-text" :class="darkTheme ? 't-dark-scan-btn-text' : ''">{{ scanSwitchOn ? '扫描开' : '扫描关' }}</text>
            </div>
            <div class="scan-multiline-btn" :class="[scanMethodActive === SCAN_METHOD_MULTI_LINE ? 'scan-multiline-btn-on' : '', darkTheme ? 't-dark-scan-btn' : '']" @click="startMultiLineScan">
              <text class="scan-multiline-text" :class="darkTheme ? 't-dark-scan-btn-text' : ''">{{ scanMethodActive === SCAN_METHOD_MULTI_LINE ? '多行扫描中' : '多行扫描' }}</text>
            </div>
            <div class="scan-insert-btn" :class="darkTheme ? 't-dark-scan-btn' : ''" @click="insertScanText">
              <text class="scan-insert-text" :class="darkTheme ? 't-dark-scan-btn-text' : ''">插入</text>
            </div>
            <div class="scan-clear-btn" :class="darkTheme ? 't-dark-scan-btn' : ''" @click="clearScanText">
              <text class="scan-clear-text" :class="darkTheme ? 't-dark-scan-btn-text' : ''">清空</text>
            </div>
          </div>
        </div>

      </div>

      <!-- 万象词库下载遮罩：盖住选项卡与键盘区，未完成前禁止一切输入 -->
      <div class="dict-download-mask" v-if="dictDownloading" @click="onDictMaskTap">
        <div class="dict-download-card">
          <text class="dict-download-title">正在下载词库{{ dictProgressLabel }}</text>
          <div class="dict-progress-track">
            <div class="dict-progress-fill" :style="{ width: dictProgress >= 0 ? dictProgress + '%' : '30%' }"></div>
          </div>
          <text class="dict-download-hint">首次下载约 30MB，完成后即可输入</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { createScans, SCAN_METHOD_WORD, SCAN_METHOD_MULTI_LINE } from '../../res/scans.js';
import {
  normalizeKeyboardInputMode,
  chooseKeyboardLayout,
  calculateKeyboardLayout,
  normalizeKeyboardScreen,
  beginKeyPress,
  moveKeyPress,
  finishKeyPress,
  extractKeyboardTouchId,
  moveCursorByVisualLine,
  trimFrequencyMap
} from '../../res/keyboard_core.js';
import { normalizeRimeState, isRimeGenerationCurrent } from '../../res/rime_keyboard_core.js';
import { ensureKeyboardHttpResultService, pushDesktopNotification, registerChunkBridge } from '../../res/base.js';

// 模块级单例，避免每次调用重复构造
var PY_TABLE = {
  a:"啊阿吖嗄腌锕",ai:"爱艾挨矮唉碍癌哀蔼隘哎暧皑嫒碍",an:"安案按暗岸俺鞍黯氨谙庵桉鹌",ang:"昂肮盎",ao:"奥傲澳熬凹袄敖翱鳌懊坳嗷鏖",
  ba:"把八吧爸巴拔罢霸坝叭芭靶疤笆跋耙",bai:"百白败摆拜柏伯掰佰稗",ban:"办半版般班扮搬板斑伴颁瓣拌扳绊阪",bang:"帮邦棒绑榜傍磅膀谤蚌梆",bao:"报包保宝暴抱爆薄胞堡饱剥鲍褒雹豹曝",bei:"被北备背悲杯辈碑贝卑倍蓓惫悖钡",ben:"本奔笨苯夯畚坌",beng:"蹦崩绷泵迸甭蚌",bi:"比笔必避壁毕逼鼻彼闭臂币碧蔽弊泌璧庇敝鄙陛弼匕俾",bian:"变便边编遍辩鞭辨贬卞扁汴辫砭匾",biao:"表标彪膘飙镖裱鳔",bie:"别憋鳖瘪蹩",bin:"宾滨彬斌濒殡缤槟摈",bing:"并病兵冰饼丙秉柄炳屏禀",bo:"波播伯博薄拨驳泊勃剥搏柏帛铂舶箔膊钵",bu:"不部步布补捕卜堡哺埠怖簿",
  ca:"擦嚓礤",cai:"才采财材彩菜裁猜踩蔡睬",can:"参残餐惨灿惭蚕璨粲",cang:"藏仓沧舱苍",cao:"草操曹槽糙嘈漕",ce:"策测侧册厕恻",cen:"岑参涔",ceng:"曾层蹭噌",cha:"查差察茶插刹叉诧岔茬碴喳",chai:"差拆柴豺钗侪",chan:"产阐缠颤蝉铲潺蟾婵谄廛",chang:"长常场唱厂尝昌肠倡偿猖敞畅怅嫦",chao:"超朝潮抄吵炒巢嘲钞绰剿",che:"车彻撤扯掣澈坼",chen:"陈称沉晨臣尘辰衬趁琛忱",cheng:"成城程称承呈诚盛乘惩撑澄秤逞骋",chi:"吃持迟尺赤池耻翅驰痴炽侈嗤斥弛",chong:"重冲充崇宠虫憧铳舂",chou:"抽仇愁丑筹酬稠臭绸畴踌惆",chu:"出处初除楚础触储畜橱锄雏搐矗",chuai:"揣踹嘬搋",chuan:"传穿川船串喘舛遄钏",chuang:"创窗床闯幢疮怆",chui:"吹垂锤炊捶椎槌",chun:"春纯唇淳醇椿蝽",chuo:"戳绰啜辍龊",ci:"此次词辞刺磁慈雌瓷赐伺疵",cong:"从丛聪匆葱囱淙骢",cou:"凑辏腠",cu:"促粗醋簇猝蹴蹙",cuan:"窜篡蹿撺汆",cui:"催脆翠崔摧萃璀淬悴",cun:"存村寸忖皴",cuo:"错措挫搓撮磋蹉痤",
  da:"大打达答搭哒嗒沓鞑",dai:"大代带待袋戴呆贷逮歹殆怠傣",dan:"但单蛋担弹淡胆丹旦诞惮耽郸",dang:"当党档荡挡裆宕凼",dao:"到道导倒刀岛盗稻悼蹈捣祷",de:"的地得德底",dei:"得",den:"扥",deng:"等登灯邓凳瞪蹬澄噔",di:"的地第低敌底帝抵弟堤滴递笛缔涤蒂",dian:"点电店典垫殿淀颠甸奠滇碘掂巅佃",diao:"调掉雕吊钓刁貂碉铫",die:"跌叠爹碟谍蝶迭耋牒",ding:"定订顶丁鼎叮盯钉锭啶",diu:"丢铥",dong:"动东冬洞懂董栋冻侗恫胴",dou:"都斗豆抖逗兜陡窦蔻蚪",du:"都度读独杜堵渡督毒肚赌睹妒镀",duan:"段断短端锻缎煅椴",dui:"对队堆兑碓憝",dun:"吨顿盾蹲敦钝墩囤遁",duo:"多夺朵躲堕舵惰剁踱垛",
  e:"额鹅俄恶饿扼遏鄂阿讹厄愕蛾噩",ei:"诶",en:"恩摁蒽",eng:"鞥",er:"而二儿尔耳贰迩洱饵",
  fa:"发法罚阀伐筏乏砝",fan:"反范饭翻犯泛凡烦番繁贩藩帆樊",fang:"方放房访防仿妨芳纺坊肪舫",fei:"非飞费废肥匪妃肺绯诽斐扉霏",fen:"分份纷奋粉芬愤坟氛焚粪酚",feng:"风封丰峰锋疯冯凤逢缝奉枫烽",fo:"佛",fou:"否缶",fu:"父服夫复福府副富付妇附负幅扶伏覆符腐辅甫肤赴赋抚拂釜咐俯孵",
  ga:"嘎尬咖轧尕",gai:"该改盖概钙溉丐赅垓",gan:"干感敢赶甘肝竿赣尴柑淦",gang:"刚岗钢港纲杠缸冈罡",gao:"高告搞稿糕膏羔睾诰镐",ge:"个歌格各革戈割阁葛隔咯搁疙膈",gei:"给",gen:"根跟亘艮茛",geng:"更耕庚梗羹哽赓",gong:"工公共供功攻宫巩贡恭拱龚躬",gou:"够狗沟构购勾苟钩篝垢佝",gu:"古故股鼓骨顾谷姑雇估孤菇辜箍",gua:"挂瓜刮寡褂卦呱剐",guai:"怪乖拐掴",guan:"关观管官馆惯冠灌贯棺纶莞",guang:"光广逛犷胱咣",gui:"归贵鬼桂规轨柜硅龟诡跪闺瑰",gun:"滚棍辊衮磙",guo:"过果国郭锅裹帼椁聒",
  ha:"哈蛤铪",hai:"还海害孩亥骇嗨骸",han:"汉韩喊含寒汗函憾翰罕旱涵捍悍憨酣鼾",hang:"行航杭夯吭巷沆",hao:"好号毫豪浩耗皓嚎壕濠蒿",he:"和合河何贺核喝赫荷吓褐壑鹤阖",hei:"黑嘿",hen:"很恨狠痕",heng:"横衡恒哼亨珩桁",hong:"红宏洪轰虹鸿弘哄泓烘",hou:"后候厚侯猴吼喉逅篌",hu:"护互户呼湖虎忽胡糊壶核唬狐沪冱",hua:"化花华划话画哗滑桦猾铧",huai:"坏怀淮徊槐踝",huan:"换还环欢患缓幻唤焕桓宦涣痪鬟",huang:"黄皇慌荒煌晃恍簧凰惶徨潢",hui:"会回灰慧辉汇惠毁恢挥徽讳诲晦贿烩",hun:"混婚魂浑昏荤馄诨",huo:"或活火伙获货惑霍祸豁夥",
  ji:"机几记计及基即技己际集极济纪级击急既寄激积迹绩继寂饥肌饥讥姬缉",jia:"家加价假佳嘉甲架驾嫁夹颊贾稼钾",jian:"见间建件健简坚减检渐剑践键鉴荐箭舰笺俭碱拣",jiang:"讲将降奖江疆蒋浆匠僵姜酱绛",jiao:"教交较角叫脚焦郊觉骄娇浇绞缴矫搅",jie:"接结节解界姐借介届戒阶揭洁截杰竭劫",jin:"进金近今紧仅尽锦禁劲津谨筋襟晋",jing:"经京精景竟静井警镜竞净境敬径睛靖",jiong:"窘炯迥扃炅",jiu:"就九旧久救酒纠舅究韭咎灸臼",ju:"具局举据剧句巨距聚拒俱菊拘驹鞠矩",juan:"卷捐圈眷倦绢隽鹃镌",jue:"觉决绝角掘爵诀崛倔撅獗",jun:"军均俊君峻菌竣钧骏",
  ka:"卡咖喀咔咯",kai:"开凯慨楷恺揩铠",kan:"看刊堪砍侃坎槛瞰龛",kang:"抗康扛慷亢糠炕伉",kao:"考靠烤拷犒铐",ke:"可科课刻客颗渴壳柯棵克呵恪珂",ken:"肯恳垦啃龈裉",keng:"坑吭铿",kong:"空控孔恐倥崆",kou:"口扣寇叩蔻铐筘",ku:"苦库哭酷裤窟枯骷",kua:"跨夸垮挎胯侉",kuai:"快块筷会侩脍蒯",kuan:"款宽髋",kuang:"况矿框狂旷眶匡筐邝",kui:"亏魁溃愧馈奎葵窥盔睽",kun:"困昆坤捆琨锟",kuo:"扩括阔廓蛞",
  la:"拉啦辣蜡腊喇剌垃砬",lai:"来莱赖睐癞籁徕",lan:"兰蓝栏览懒烂篮拦澜缆滥榄斓",lang:"浪朗郎狼廊琅螂榔啷",lao:"老劳牢捞姥佬涝唠烙酪",le:"了乐勒仂叻",lei:"类累雷泪磊肋蕾擂镭儡",leng:"冷愣楞棱",li:"力里理利立李历离礼例丽粒历励黎梨篱狸漓",lia:"俩",lian:"连联脸练炼莲廉恋链帘镰怜涟",liang:"两量亮良粮凉辆梁晾谅粱踉",liao:"了料聊疗辽撩廖僚燎寥镣",lie:"列烈裂猎劣咧冽趔",lin:"林临邻琳淋霖麟凛磷躏吝",ling:"领另令灵零凌玲龄铃陵菱伶羚",liu:"六留流刘柳溜瘤硫浏碌馏",long:"龙隆笼拢聋胧珑窿陇",lou:"楼漏露喽搂陋篓镂",lu:"路陆录露鲁炉鹿芦庐卢碌虏赂",lv:"旅绿率律吕铝履氯侣虑缕捋",luan:"乱卵峦挛孪栾銮",lve:"略掠锊",lun:"论轮伦沦仑抡囵",luo:"落罗洛络骡螺锣裸骆逻荦",
  ma:"吗妈马嘛麻骂码抹玛蚂蟆",mai:"买卖麦迈埋脉霾劢",man:"满慢漫曼蛮馒瞒蔓幔谩",mang:"忙盲芒茫氓莽邙硭",mao:"毛猫冒贸帽矛茅貌锚卯髦",me:"么麽",mei:"每没美妹梅媒眉煤霉玫枚昧魅",men:"们门闷扪懑焖",meng:"梦猛蒙孟萌盟朦锰懵勐",mi:"米密秘迷蜜觅弥泌靡谜糜",mian:"面免棉眠绵缅冕勉娩腼",miao:"妙描秒庙苗渺瞄藐淼",mie:"灭蔑乜咩篾",min:"民敏闵闽泯皿悯珉",ming:"明名命鸣冥铭茗酩瞑",miu:"谬缪",mo:"末莫摸磨默墨模魔漠沫抹寞摹",mou:"某谋牟眸缪蛑",mu:"目母木幕牧墓慕穆姆亩暮拇睦",
  na:"那拿哪纳呐娜捺钠",nai:"乃奶奈耐氖艿鼐",nan:"难南男楠喃囡赧腩",nang:"囊囔馕攮",nao:"脑闹恼挠瑙淖孬",ne:"呢讷",nei:"内馁",nen:"嫩恁",neng:"能",ni:"你泥尼拟逆倪匿腻妮霓昵",nian:"年念碾黏捻廿撵",niang:"娘酿",niao:"鸟尿袅脲",nie:"捏涅聂镍孽蹑啮嗫",nin:"您恁",ning:"凝宁拧狞泞咛甯",niu:"牛纽扭钮妞忸",nong:"农浓弄脓侬哝",nou:"耨",nu:"努力怒奴弩驽",nv:"女钕恧",nuan:"暖",nve:"虐疟",nuo:"诺糯挪懦喏傩",
  o:"哦噢嚄",ou:"偶欧殴呕藕鸥瓯",
  pa:"怕爬帕趴琶啪葩耙",pai:"排派牌拍徘湃俳",pan:"判盘盼叛攀潘畔磐蹒蟠",pang:"旁胖庞乓膀彷滂",pao:"跑炮泡抛刨袍疱咆哮",pei:"配陪培赔佩沛裴胚霈",pen:"喷盆湓",peng:"朋碰捧棚膨鹏蓬彭澎烹抨",pi:"批皮否匹辟脾劈疲僻痞劈啤琵",pian:"片便篇偏骗翩骈",piao:"票飘漂瓢朴瞟缥",pie:"撇瞥丿苤",pin:"品频拼贫聘姘嫔",ping:"平评瓶凭萍屏苹坪乒",po:"破迫颇泼坡婆泊魄粕叵",pou:"剖裒掊",pu:"普铺朴葡扑浦仆曝瀑圃菩",
  qi:"起其七气期器奇齐企汽妻弃棋旗欺凄戚",qia:"恰洽掐髂袷",qian:"前千钱签浅迁潜谦欠乾遣歉铅牵嵌黔",qiang:"强枪墙抢腔呛跄锵羌",qiao:"桥巧瞧敲悄俏壳翘窍橇锹",qie:"且切窃怯妾砌茄锲",qin:"亲勤侵秦琴钦寝擒芹沁禽",qing:"情请清青轻倾庆晴氢卿擎",qiong:"穷琼穹邛茕銎",qiu:"求球秋邱丘酋裘虬遒",qu:"去取曲区趣渠屈驱娶趋蛆",quan:"全权圈泉拳劝券犬诠痊",que:"却确缺雀瘸鹊榷阙",qun:"群裙逡",
  ran:"然染燃冉髯苒",rang:"让壤攘嚷禳瓤",rao:"扰绕饶娆桡",re:"热惹喏",ren:"人认任忍仁刃韧纫妊",reng:"仍扔",ri:"日",rong:"容融荣溶绒蓉熔戎茸冗",rou:"肉柔揉糅鞣",ru:"如入辱儒乳汝褥濡蠕",ruan:"软阮朊",rui:"瑞锐睿蕊",run:"润闰",ruo:"若弱偌箬",
  sa:"洒萨撒飒仨卅",sai:"赛塞腮鳃噻",san:"三散伞叁馓毵",sang:"桑丧嗓搡磉",sao:"扫嫂骚臊缫搔",se:"色塞涩瑟啬穑",sen:"森",seng:"僧",sha:"沙杀纱傻啥刹莎砂厦煞鲨",shai:"晒筛酾",shan:"山善闪衫珊陕扇删煽杉讪",shang:"上商伤赏尚裳殇觞晌",shao:"少绍稍烧勺邵哨韶芍捎",she:"社设射涉摄舍蛇奢赦舌",shei:"谁",shen:"身深什神审参甚申沈慎渗肾绅砷",sheng:"生声省升圣胜盛绳剩牲甥笙",shi:"是时十事市世实使史识示始士式势失师诗释施食适室石拾逝湿驶矢",shou:"手受首收守授售瘦寿兽狩",shu:"书数术属树输述熟束署鼠舒竖薯蔬暑曙",shua:"刷耍唰",shuai:"衰摔甩帅蟀",shuan:"栓拴涮闩",shuang:"双爽霜孀",shui:"水谁睡税说",shun:"顺瞬舜吮",shuo:"说硕烁朔铄妁",si:"四思死丝司似私斯寺饲肆嗣伺嘶撕",song:"送颂宋松诵耸讼淞忪",sou:"搜艘擞馊叟薮",su:"素速苏诉俗塑宿肃溯酥粟",suan:"算酸蒜狻",sui:"随岁虽碎遂隋穗绥祟",sun:"孙损笋荪隼",suo:"所锁缩索梭琐嗦唆",
  ta:"他她它踏塔榻塌沓遢獭",tai:"太台态抬泰胎汰苔钛邰",tan:"谈弹坦探叹碳坛摊贪潭毯檀",tang:"堂唐躺汤糖趟塘棠烫膛倘",tao:"套讨逃桃陶涛淘萄掏韬滔",te:"特忑忒慝",teng:"腾疼藤誊",ti:"提体题替踢梯剃啼蹄剔屉",tian:"天田填甜添恬舔腆",tiao:"条调跳挑眺迢粜窕",tie:"铁贴帖餮萜",ting:"听停庭厅廷亭挺艇婷霆",tong:"同通统痛铜童筒捅桐彤瞳",tou:"头投透偷骰",tu:"土突图途涂屠徒兔凸秃",tuan:"团湍抟彖",tui:"推退腿颓褪煺",tun:"吞屯臀囤饨",tuo:"托脱拖妥拓陀驼椭沱",
  wa:"瓦挖哇蛙洼娃袜娲",wai:"外歪崴",wan:"万完晚湾玩碗弯挽顽腕婉惋",wang:"王望往网忘亡汪旺枉罔惘",wei:"为位未委微围唯威伟维味卫危谓违魏慰畏胃韦",wen:"文问温闻稳纹吻蚊雯紊",weng:"翁嗡瓮蓊",wo:"我握窝卧涡蜗斡倭",wu:"五无物武务午误屋舞污雾悟吾乌巫侮梧芜勿",
  xi:"西系喜希细息习席吸析溪洗惜戏锡袭牺熄",xia:"下夏吓狭峡厦虾侠霞匣暇黠",xian:"先现线县显险限献鲜宪贤纤掀嫌咸衔娴",xiang:"想向象相像响项享箱乡祥巷湘橡翔",xiao:"小笑效消校销晓肖宵潇啸萧削",xie:"写些谢协鞋血械歇斜泄卸蟹邪谐",xin:"新心信薪欣辛芯馨锌忻",xing:"行性星形兴型幸醒姓杏刑腥",xiong:"兄胸凶雄熊匈汹",xiu:"修秀休袖绣宿臭嗅朽锈",xu:"需须许续徐虚绪蓄叙吁旭畜酗",xuan:"选宣悬旋玄轩喧绚炫癣",xue:"学雪血穴薛削靴谑",xun:"迅询训寻巡讯熏旬循殉逊",
  ya:"压牙雅呀押鸭芽崖哑涯衙",yan:"眼言演研严验烟沿掩延颜盐岩燕宴厌艳砚焰",yang:"样阳养央洋扬杨羊仰殃漾鸯",yao:"要药摇腰咬耀邀遥姚瑶尧舀",ye:"也业夜叶野爷页液椰冶噎掖",yi:"一以已意义议易依衣艺益亿忆疑宜移异遗仪翼医役译溢毅亦裔抑逸矣",yin:"因音引银印饮隐阴瘾茵吟殷淫胤",ying:"应英影营迎赢硬映婴鹰莹荧蝇",yo:"哟唷",yong:"用永拥勇涌泳庸雍踊俑壅",you:"有又由友游右油优邮忧尤犹幽悠",yu:"于与语育鱼余预域欲遇雨玉愈誉御娱寓豫宇羽狱裕",yuan:"远员原院源元愿圆缘援怨冤渊袁",yue:"月越约阅乐跃悦岳粤曰",yun:"运云允韵孕匀蕴酝晕筠",
  za:"杂砸咋匝咂",zai:"在再载灾仔宰哉崽",zan:"赞咱攒暂簪昝",zang:"脏葬赃臧驵",zao:"早造枣遭糟灶燥凿澡躁",ze:"则责择泽咋仄啧箦",zei:"贼",zen:"怎谮",zeng:"增赠憎曾综缯",zha:"炸扎诈渣闸栅札轧铡咋咤",zhai:"摘宅窄寨债斋翟",zhan:"战站展占斩蘸崭辗湛栈",zhang:"长张章丈掌涨障帐彰樟杖账",zhao:"找照招赵兆罩召沼肇诏钊",zhe:"这者着折哲遮浙蔗辙蛰",zhei:"这",zhen:"真阵镇针振震珍诊枕侦斟甄",zheng:"正整政证争征郑症挣蒸拯铮",zhi:"之只知制至指直值质志治支职植止致织枝殖址旨智",zhong:"中重种众钟终忠仲肿衷踵",zhou:"周州洲轴舟皱骤肘帚咒纣",zhu:"主住注助著逐诸竹珠筑朱祝驻柱株铸蛛",zhua:"抓爪",zhuai:"拽转",zhuan:"转专砖赚撰篆馔",zhuang:"装状壮庄撞妆幢桩",zhui:"追坠缀锥赘惴",zhun:"准谆迍",zhuo:"捉桌着拙灼卓酌浊琢镯",zi:"子自字资紫姿滋籽咨孜渍",zong:"总纵宗综踪棕粽鬃",zou:"走奏邹揍诹",zu:"组族足祖租阻卒诅俎",zuan:"钻纂攥",zui:"最罪醉嘴",zun:"尊遵樽鳟",zuo:"做作坐左座昨佐琢撮柞"
};
var VALID_PINYIN = {};
var PY_PREFIXES = {};
(function () {
  for (var k in PY_TABLE) {
    if (!Object.prototype.hasOwnProperty.call(PY_TABLE, k)) continue;
    VALID_PINYIN[k] = true;
    // 与 ime.js 一致：前缀集合包含完整拼音自身（i <= len）
    for (var i = 1; i <= k.length; i++) {
      PY_PREFIXES[k.slice(0, i)] = true;
    }
  }
})();
var _gm = null;
function getGlobalModule() {
  if (_gm) return _gm;
  try {
    var mod = require('global');
    _gm = new mod.Global();
  } catch (e) {}
  return _gm;
}

// ---- Rime 万象词库下载（无词库资源时进入键盘页触发）----
// 模块级状态：页面销毁后下载继续，重进页面通过 listener 续显进度。
// 安装包只带小清单，30MB+ 词库独立下载到 /userdisk 持久分区，
// C++ 侧（Spell 内化的 Rime 引擎）启动时按清单校验 size/sha256 后解压。
// 2026-09-25：随分发站搬迁改到 kashic（旧站 sq.loliyo.cc/a/posc 即将过期）。
// 该文件在两家站上 sha256 完全一致（a7c5a9ec…），C++ 侧按清单校验的 size/sha256 不受影响。
var RIME_DICT_URL = 'https://sq.loliyc.com/a/posc/wanxiang-pure-17.2.5+loli.1.zip';
var RIME_DICT_PATH = '/userdisk/loliapp/rime/packages/wanxiang-pure-17.2.5+loli.1.zip';
var RIME_DICT_TMP = RIME_DICT_PATH + '.tmp';
var RIME_DICT_MIN_BYTES = 30 * 1024 * 1024;
var rimeDictState = { started: false, active: false, progress: 0, timer: null, listener: null };

function rimeDictNotify() {
  if (rimeDictState.listener) {
    try { rimeDictState.listener(rimeDictState.active, rimeDictState.progress); } catch (e) {}
  }
}

function rimeDictExec(Shell, cmd) {
  if (Shell && typeof Shell.execAsync === 'function') {
    return Shell.execAsync(cmd).then(function (r) { return (typeof r === 'object' ? r.output : r) || ''; });
  }
  return new Promise(function (resolve) {
    var out = '';
    try {
      var r = Shell.exec(cmd);
      out = (typeof r === 'object' ? r.output : r) || '';
    } catch (e) {}
    resolve(out);
  });
}

function installRimeDict(Shell, Spell) {
  return rimeDictExec(Shell, 'wc -c < "' + RIME_DICT_TMP + '"')
    .then(function (out) {
      var size = parseInt(String(out).trim(), 10);
      if (!size || size < RIME_DICT_MIN_BYTES) {
        return rimeDictExec(Shell, 'rm -f "' + RIME_DICT_TMP + '"');
      }
      return rimeDictExec(Shell, 'cmp -s "' + RIME_DICT_TMP + '" "' + RIME_DICT_PATH + '" && echo SAME')
        .then(function (same) {
          if (String(same).indexOf('SAME') !== -1) {
            return rimeDictExec(Shell, 'rm -f "' + RIME_DICT_TMP + '"');
          }
          return rimeDictExec(Shell, 'mkdir -p /userdisk/loliapp/rime/packages')
            .then(function () { return rimeDictExec(Shell, 'mv -f "' + RIME_DICT_TMP + '" "' + RIME_DICT_PATH + '"'); })
            .then(function () {
              // 清除引擎可能因词库缺失而遗留的错误状态，下次搜索时懒启动并加载新词库
              try { if (Spell && typeof Spell.reload === 'function') Spell.reload(); } catch (e) {}
              // 预热：触发 Rime 懒启动（后台线程初始化，不阻塞 JS），用户开始打字时就绪
              try { if (Spell && typeof Spell.search === 'function') Spell.search('a'); } catch (e) {}
              // RimeIme 引擎在词库下载完成前可能已启动失败，下载完成后触发重试
              try {
                var _keyboardVue = rimeDictState.vm;
                if (_keyboardVue && typeof _keyboardVue.retryRime === 'function') _keyboardVue.retryRime();
              } catch (e) {}
            });
        });
    })
    .catch(function () { rimeDictExec(Shell, 'rm -f "' + RIME_DICT_TMP + '"').catch(function () {}); });
}

function startRimeDictDownload(Fetch, Shell, Spell) {
  rimeDictState.started = true;
  rimeDictState.active = true;
  rimeDictState.progress = 0;
  rimeDictNotify();
  var handle = null;
  try { handle = Fetch.downloadFile(RIME_DICT_URL, RIME_DICT_TMP, { timeout: 600, verifySSL: false }); } catch (e) {}
  if (handle && typeof handle.poll === 'function') {
    var ticks = 0;
    rimeDictState.timer = setInterval(function () {
      ticks++;
      var events = [];
      try { events = handle.poll() || []; } catch (e) { events = [{ type: 'error' }]; }
      var done = false;
      var hasErr = false;
      for (var i = 0; i < events.length; i++) {
        var ev = events[i] || {};
        if (ev.type === 'progress') {
          if (ev.total > 0) {
            var pct = Math.floor((ev.downloaded / ev.total) * 100);
            if (pct > rimeDictState.progress) rimeDictState.progress = pct;
          }
        } else if (ev.type === 'done') { done = true; }
        else if (ev.type === 'error') { done = true; hasErr = true; }
      }
      rimeDictNotify();
      if (!done && ticks < 1200) return; // 500ms * 1200 = 600s 兜底（30MB+ 词库）
      clearInterval(rimeDictState.timer);
      rimeDictState.timer = null;
      rimeDictState.active = false;
      if (hasErr) {
        // 失败可重试：下次进入键盘页重新检查并下载
        rimeDictState.started = false;
        rimeDictNotify();
        rimeDictExec(Shell, 'rm -f "' + RIME_DICT_TMP + '"').catch(function () {});
        return;
      }
      rimeDictNotify();
      installRimeDict(Shell, Spell);
    }, 500);
  } else if (Shell) {
    // curl 兜底：无进度事件，progress 置 -1 显示省略号
    rimeDictState.progress = -1;
    rimeDictNotify();
    rimeDictExec(Shell, 'curl -k -L --max-time 570 -o "' + RIME_DICT_TMP + '" "' + RIME_DICT_URL + '"')
      .then(function () { return installRimeDict(Shell, Spell); })
      .catch(function () {})
      .then(function () {
        rimeDictState.active = false;
        rimeDictNotify();
      });
  } else {
    rimeDictState.active = false;
    rimeDictState.started = false;
    rimeDictNotify();
  }
}

function checkRimeDict(bridge) {
  if (rimeDictState.started) return;
  var Shell = bridge && (bridge.Shell || (bridge.default && bridge.default.Shell));
  if (!Shell) return;
  var Fetch = bridge && (bridge.Fetch || (bridge.default && bridge.default.Fetch));
  var Spell = bridge && (bridge.Spell || (bridge.default && bridge.default.Spell));
  rimeDictExec(Shell, 'mkdir -p /userdisk/loliapp/rime/packages; wc -c < "' + RIME_DICT_PATH + '" 2>/dev/null')
    .then(function (out) {
      var size = parseInt(String(out).trim(), 10);
      if (size >= RIME_DICT_MIN_BYTES) return;
      startRimeDictDownload(Fetch, Shell, Spell);
    })
    .catch(function () {});
}

export default {
  name: 'UltraWideKeyboardReal',
  
  props: {
    pageData: {
      type: Object,
      default: () => ({})
    },
    // v1.22.8 悬浮键盘模式：作为 desktop.vue 的子组件挂在灵动岛同款置顶弹层里，
    // 跨应用调用不再 navTo 跳页——悬浮层浮在调用方应用上方，零应用切换。
    // floating=true 时：startSession 只吃 pageData、不动 setSupportTopPanel、
    // 完成/取消 $emit('done') 由宿主隐藏弹层（绝不可 $page.finish——宿主是桌面页）。
    floating: {
      type: Boolean,
      default: false
    },
    // 宿主页面作用域拿到的 bridge（组件代码可能被打进共享 chunk，
    // 那里 require('bridge') 拿不到原生模块——老教训，显式传入最稳）
    pageBridge: {
      type: Object,
      default: null
    }
  },
  
  data() {
    return {
      content: "",
      cursorIdx: 0,
      cursorVisible: true,
      cursorBlinkTimer: null,
      clipboard: "",
      Dbase: null,
      clipboardHistory: [],
      clipMaxHistory: 50,
      clipboardSaveTimer: null,
      maxRenderChars: 360,
      userWordFreq: {},
      userBigramFreq: {},
      lastCommittedWord: '',
      userWordDict: [],
      clearConfirmTimer: null,
      freqSaveTimer: null,
      userWordDictSaveTimer: null,
      candidateTimer: null,
      candidateEnrichTimer: null,
      candidateGeneration: 0,
      candidatePerfBuffer: [],
      candidatePerfTimer: null,
      dictDownloading: false,
      dictProgress: 0,
      _sessionOptions: null,
      _sessionSettled: false,
      sessionGeneration: 0,
      _candidateTouch: null,
      _suppressedClicks: {},

      inputMode: 'text',
      sessionPlaceholder: '请输入内容',
      keyboardPreferences: { lastTextLayout: 'cn', darkTheme: true },
      screenWidth: 960,
      screenHeight: 266,
      displayScrollerH: 0,
      charWidth: 12.8, // 每字符实测渲染宽度（设计坐标，已换算 960 视口），measureCharWidth 测量成功后覆盖
      // 按键高亮的最小响应式状态：按下中的键 id + 是否已滑出取消。
      // 完整触摸轨迹放非响应式 this._keyPressPool（按 key id 分槽，move 事件 60Hz 原地改，不触发整键盘重渲染）
      pressedKeyId: '',
      pressedCancelled: false,
      userWordIndex: { cn: {}, t9: {} },

      composingOriginalBuffer: "",
      composingCommittedText: "",
      composingSegments: [],

      // 键盘模式
      useSysKb: false,
      darkTheme: true,
      sysKbUuid: null,
      _sysKbHandler: null,
      adaptationConfigs: {
        nativeSoftKeyboard: false
      },

      shell: null,
      bridgeModule: null,
      bridgeReady: false,
      shellReady: false,

      rime: null,
      rimeEngineState: 'idle',
      rimeErrorCategory: '',
      rimeDataVersion: '',
      rimeResourceState: 'checking',
      rimeResourceProgress: 0,
      rimeRepairReason: '',
      rimeSessionId: '',
      rimeSessionSchema: '',
      rimeStatusTimer: null,
      rimeMigrationStarted: false,

      selectionActive: false,
      selectionAnchor: -1,

      currentLayout: 'en',
      
      pinyinBuffer: "",
      // T9 乐观预览（null=未启用；串=本地拼接的数字预览，worker 追平后清空）
      t9Optimistic: null,
      candidateList: [],
      predictionList: [],

      tabs: [
        { id: 'en', name: '英' },
        { id: 'cn', name: '中' },
        { id: '9', name: '九' },
        { id: 'num', name: '数' },
        { id: 'sym', name: '符' },
        { id: 'edit', name: '编' },
        { id: 'clip', name: '贴' },
        { id: 'scan', name: '扫' }
      ],

      scans: null,
      scanSwitchOn: false,
      scanEnabled: false,
      scanning: false,
      scanText: "",
      scanHint: "",
      scanMethodActive: null,
      lastScanMethod: null,
      SCAN_METHOD_WORD: SCAN_METHOD_WORD,
      SCAN_METHOD_MULTI_LINE: SCAN_METHOD_MULTI_LINE,

      isShifted: false,
      isFilterOn: false,
      isSymEn: false,

      keysRow1: ['q','w','e','r','t','y','u','i','o','p'],
      keysRow2: ['a','s','d','f','g','h','j','k','l'],
      keysRow3: ['z','x','c','v','b','n','m'],

      t9AllKeys: [
        {char: 'a', num: '2', main: 'ABC'}, {char: 'd', num: '3', main: 'DEF'},
        {char: 'g', num: '4', main: 'GHI'}, {char: 'j', num: '5', main: 'JKL'},
        {char: 'm', num: '6', main: 'MNO'}, {char: 'p', num: '7', main: 'PQRS'},
        {char: 't', num: '8', main: 'TUV'}, {char: 'w', num: '9', main: 'WXYZ'}
      ],

      cnSyms: ["，","。","？","！","…","：","、","\"","\"","~","（","）","《","》","@","—","·","【","】","_"],
      enSyms: [",", ".", "?", "!", "^", ":", ";", "\"", "'", "`", "(", ")", "<", ">", "@", "_", "-", "=", "[", "]"],
      
      numPadRows: [
        [{label: '1', val: '1'}, {label: '2', val: '2'}, {label: '3', val: '3'}, {label: '+', val: '+'}, {label: '-', val: '-'}],
        [{label: '4', val: '4'}, {label: '5', val: '5'}, {label: '6', val: '6'}, {label: '*', val: '*'}, {label: '/', val: '/'}],
        [{label: '7', val: '7'}, {label: '8', val: '8'}, {label: '9', val: '9'}, {label: '=', val: '='}, {label: '%', val: '%'}],
        [{label: '∞', val: '∞', cls:'special'}, {label: '0', val: '0'}, {label: '.', val: '.'}, {label: 'DEL', type:'back', cls:'special'}, {label: 'Enter', type:'enter', cls:'action'}]
      ],

      editRows: [
        [{label: 'Copy', action: 'copy'}, {label: '↑', action: 'up', highlight: true}, {label: 'Paste', action: 'paste'}, {label: 'Clear', action: 'clear'}, {label: '清除学习', action: 'clearLearning'}],
        [{label: '←', action: 'left', highlight: true}, {label: '↓', action: 'down', highlight: true}, {label: '→', action: 'right', highlight: true}, {label: 'Enter', action: 'enter', highlight: true}, {label: '系统键盘', action: 'sysKeyboard'}],
        [{label: '|◀', action: 'start'}, {label: '▶|', action: 'end'}, {label: 'Select', action: 'select'}, {label: 'DEL', action: 'backspace', highlight: true}, {label: '主题', action: 'theme'}],
      ],

    };
  },
  
  computed: {
    scanErrorHint() {
      var h = this.scanHint || '';
      return h.indexOf('异常') >= 0 || h.indexOf('请先') >= 0 || h.indexOf('失败') >= 0;
    },
    dictProgressLabel() {
      return this.dictProgress >= 0 ? ' ' + this.dictProgress + '%' : '…';
    },
    keyboardLayout() {
      return calculateKeyboardLayout(this.screenWidth);
    },
    leftPanelStyle() {
      return { width: this.keyboardLayout.styleLeftWidth + 'px' };
    },
    keyboardPanelStyle() {
      return { width: this.keyboardLayout.styleKeyboardWidth + 'px' };
    },
    displayContent() {
      if (this.inputMode !== 'password') return this.content || '';
      return new Array((this.content || '').length + 1).join('•');
    },
    candidates() {
      return this.displayPinyinBuffer.length > 0 ? this.candidateList : this.predictionList;
    },
    displayPinyinBuffer() {
      var opt = this.t9Optimistic;
      return opt !== null && opt !== undefined ? opt : this.pinyinBuffer;
    },
    isChineseLayout() {
      return this.currentLayout === 'cn' || this.currentLayout === '9';
    },
    rimeStatusText() {
      if (this.rimeEngineState === 'error') return '万象拼音资源不可用';
      if (this.rimeResourceState === 'checking' || this.rimeResourceState === 'validating') return '正在检查万象拼音';
      if (this.rimeResourceState === 'extracting' || this.rimeResourceState === 'activating') {
        var prefix = this.rimeRepairReason === 'corrupt' ? '正在修复万象拼音' : '正在安装万象拼音';
        return prefix + (this.rimeResourceProgress > 0 ? ' ' + this.rimeResourceProgress + '%' : '');
      }
      return '正在准备万象拼音';
    },

    renderLines() {
      var lines = [];
      var currentLine = [];
      var content = this.displayContent || "";
      var totalLen = content.length;
      var sliceStart = 0;
      if (totalLen > this.maxRenderChars) {
        sliceStart = Math.max(0, this.cursorIdx - Math.floor(this.maxRenderChars / 2));
        sliceStart = Math.min(sliceStart, totalLen - this.maxRenderChars);
      }
      var sliceEnd = Math.min(totalLen, sliceStart + this.maxRenderChars);
      var viewContent = content.slice(sliceStart, sliceEnd);
      var len = viewContent.length;
      var cursorPos = Math.max(sliceStart, Math.min(totalLen, this.cursorIdx)) - sliceStart;
      
      var selectStart = -1;
      var selectEnd = -1;
      if (this.selectionActive) {
        selectStart = Math.min(this.selectionAnchor, this.cursorIdx);
        selectEnd = Math.max(this.selectionAnchor, this.cursorIdx);
      }

      if (sliceStart > 0) {
        currentLine.push({ type: 'marker', char: '...', pos: -1, isSelect: false });
      }
      
      var columns = Math.max(8, Math.floor((this.keyboardLayout.styleLeftWidth - 32) / (this.charWidth || 12.8)));
      var pendingText = '';
      var pendingStart = -1;
      var pendingSelected = false;
      var lineWidth = 0;
      var isWideChar = function (ch) { return ch.charCodeAt(0) > 0xFF; };
      var flushPending = function () {
        if (!pendingText) return;
        currentLine.push({ type: 'text', char: pendingText, isSelect: pendingSelected, pos: pendingStart + pendingText.length });
        pendingText = '';
        pendingStart = -1;
      };
      for (var i = 0; i < len; i++) {
        var ch = viewContent[i];
        var isNewline = ch === '\n';
        if (!isNewline) {
          var w = isWideChar(ch) ? 2 : 1;
          if (lineWidth > 0 && lineWidth + w > columns) {
            flushPending();
            lines.push(currentLine);
            currentLine = [];
            lineWidth = 0;
          }
          lineWidth += w;
        }
        if (i === cursorPos) {
          flushPending();
          currentLine.push({ type: 'cursor', pos: sliceStart + i, isSelect: false });
        }
        var absolutePos = sliceStart + i;
        var isSelect = this.selectionActive && absolutePos >= selectStart && absolutePos < selectEnd;
        
        if (isNewline) {
          flushPending();
          lines.push(currentLine);
          currentLine = [];
          lineWidth = 0;
        } else {
          if (pendingText && (pendingSelected !== isSelect || pendingText.length >= 24)) flushPending();
          if (!pendingText) { pendingStart = absolutePos; pendingSelected = isSelect; }
          pendingText += ch;
        }
      }
      flushPending();
      
      if (cursorPos >= len) {
        currentLine.push({ type: 'cursor', pos: sliceEnd, isSelect: false });
      }
      if (sliceEnd < totalLen) {
        currentLine.push({ type: 'marker', char: '...', pos: -1, isSelect: false });
      }
      lines.push(currentLine);
      
      return lines;
    },
    
    safeDisplayText() {
      var c = this.content || "";
      var len = c.length;
      if (this.selectionActive) {
        var start = this.selectionAnchor;
        var end = this.cursorIdx;
        if (start > end) { var tmp = start; start = end; end = tmp; }
        start = Math.max(0, start);
        end = Math.min(len, end);
        return c.substring(0, start) + "【 " + c.substring(start, end) + " 】" + c.substring(end);
      }
      var idx = Math.max(0, Math.min(len, this.cursorIdx));
      return c.slice(0, idx) + "┃" + c.slice(idx);
    },
    
    selectionRange() {
      if (!this.selectionActive) return [this.cursorIdx, this.cursorIdx];
      var s = Math.min(this.selectionAnchor, this.cursorIdx);
      var e = Math.max(this.selectionAnchor, this.cursorIdx);
      return [s, e];
    },
    selectionLength() { var r = this.selectionRange; return r[1] - r[0]; },
    
    t9KeysSlice1() { return this.t9AllKeys.slice(0, 2); },
    t9KeysSlice2() { return this.t9AllKeys.slice(2, 5); },
    t9KeysSlice3() { return this.t9AllKeys.slice(5, 8); },
    currentSymbolSet() { return this.isSymEn ? this.enSyms : this.cnSyms; },
    symRows() { var all = this.currentSymbolSet; var rows = []; for (var i = 0; i < all.length; i += 5) { rows.push(all.slice(i, i + 5)); } return rows; },
    displayOverflow() {
      var h = this.displayScrollerH || 132;
      return (this.renderLines || []).length * 22 > h;
    },

  },

  mounted() {
    try {
      if (!this.floating && this.$page && this.$page.$npage && typeof this.$page.$npage.setSupportTopPanel === 'function') {
        this.$page.$npage.setSupportTopPanel(!1);
      }
    } catch(e) {}
    // v1.22.10 埋点：排「第二次点不开键盘」用，定位后下版本摘
    if (this.floating) this.kbTrace('kbcomp mounted');
    this.init();
    var bootOptions = this.floating
      ? (this.pageData || {})
      : (this.$page && this.$page.loadOptions ? this.$page.loadOptions : this.pageData);
    this.startSession(bootOptions);
    this.loadClipboardHistory();
    this.startCursorBlink();
  },

  onNewOptions(options) {
    var signature = this.sessionOptionsSignature(options || {});
    if (!this._sessionSettled && signature === this._lastSessionSignature
        && Date.now() - this._sessionStartedAt < 350) return;
    this.startSession(options || {});
  },

  onShow() {
    this.loadClipboardHistory();
    if (this.scanEnabled && this.scans) {
      this.scans.refresh();
    }
    this.startCursorBlink();
    this.measureDisplayScroller();
    this.measureCharWidth();
  },

  beforeDestroy() {
    if (this.floating) this.kbTrace('kbcomp destroy settled=' + (this._sessionSettled ? 1 : 0));
    if (this.cursorBlinkTimer) {
      clearInterval(this.cursorBlinkTimer);
      this.cursorBlinkTimer = null;
    }
    try {
      if (!this.floating && this.$page && this.$page.$npage && typeof this.$page.$npage.setSupportTopPanel === 'function') {
        this.$page.$npage.setSupportTopPanel(!0);
      }
    } catch(e) {}
    // 解绑词库下载进度监听（模块级下载继续，重进页面续显）
    rimeDictState.listener = null;
    if (this.clipboardSaveTimer) {
      clearTimeout(this.clipboardSaveTimer);
      this.clipboardSaveTimer = null;
    }
    if (this.candidateTimer) clearTimeout(this.candidateTimer);
    if (this.candidateEnrichTimer) clearTimeout(this.candidateEnrichTimer);
    if (this._rimePushTimer) { clearTimeout(this._rimePushTimer); this._rimePushTimer = null; this._rimePushPending = null; }
    if (this._rimeAckTimer) { clearTimeout(this._rimeAckTimer); this._rimeAckTimer = null; }
    this._rimePendingKeys = [];
    this._rimeBridgeActive = false;
    this._rimeSessionDirty = false;
    if (this.candidatePerfTimer) clearTimeout(this.candidatePerfTimer);
    this.clearPendingClickFallbacks();
    this.candidateGeneration++;
      if (this.freqSaveTimer) {
        clearTimeout(this.freqSaveTimer);
        this.freqSaveTimer = null;
      }
      if (this.userWordDictSaveTimer) {
        clearTimeout(this.userWordDictSaveTimer);
        this.userWordDictSaveTimer = null;
      }
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('tools_keyboard_user_freq', this.userWordFreq);
          this.Dbase.write('tools_keyboard_bigram_freq', this.userBigramFreq);
          this.Dbase.write('tools_keyboard_user_dict', this.userWordDict);
        }
      } catch(e) {}
    this.flushCandidatePerf();
    this.destroyRimeSession(true);
    if (this.rimeStatusTimer) {
      clearTimeout(this.rimeStatusTimer);
      this.rimeStatusTimer = null;
    }
    this.clearKeyPress();
    this.closeSysKeyboard();
    this.releaseScans();
  },

  methods: {
    // 光标闪烁：首次进入（mounted）和每次重新显示（onShow）都启动，避免只 onShow 时首屏不闪
    // 注意：必须在 methods 内——放成顶层自定义选项不会被挂到 this 上，
    // mounted/onShow 调 this.startCursorBlink() 会抛 not a function，
    // 且 onShow 里排在它后面的 measureDisplayScroller/measureCharWidth 会整段被跳过。
    startCursorBlink() {
      var self = this;
      if (this.cursorBlinkTimer) clearInterval(this.cursorBlinkTimer);
      this.cursorVisible = true;
      this.cursorBlinkTimer = setInterval(function () {
        // 打字高峰期暂停闪烁：blink 每 500ms 翻转响应式字段 = 整页重渲染，
        // 与按键渲染叠加会把弱机 JS 线程持续打满（连击死机的放大器）。
        // 击键后 1.2s 内光标保持常亮，停手后恢复闪烁。
        if (Date.now() - (self._lastTypeAt || 0) < 1200) {
          if (!self.cursorVisible) self.cursorVisible = true;
          return;
        }
        self.cursorVisible = !self.cursorVisible;
      }, 500);
    },
    // v1.22.10 埋点：排「第二次点不开键盘」用，定位后下版本摘（与桌面宿主同文件共时间线）
    kbTrace(msg) {
      try {
        if (this.Dbase && typeof this.Dbase.appendLog === 'function') {
          this.Dbase.appendLog('kb_host', Date.now() + ' ' + msg);
        }
      } catch (e) {}
    },
    sessionOptionsSignature(options) {
      var source = options && typeof options === 'object' ? options : {};
      return [
        String(source.eventName || 'tools_keyboard'),
        String(source.inputMode || 'text'),
        String(source.placeholder || ''),
        source.data === undefined || source.data === null ? '' : String(source.data)
      ].join('\u0001');
    },
    startSession(options) {
      this.closeSysKeyboard();
      if (this.candidateTimer) clearTimeout(this.candidateTimer);
      if (this.candidateEnrichTimer) clearTimeout(this.candidateEnrichTimer);
      this.candidateTimer = null;
      this.candidateEnrichTimer = null;
      this.candidateGeneration++;
      var sessionGeneration = ++this.sessionGeneration;
      // Vue 2 deliberately does not proxy data keys beginning with `_`.
      // Create these private maps on the component instance for every session
      // before a Falcon touch/click pair can arrive.
      this._suppressedClicks = {};
      this.clearPendingClickFallbacks();
      this._lastClickFallbackAt = {};
      this._candidateTouch = null;
      // v2.0.44 看门狗状态随会话重置（降级计时保留，2 分钟 TTL 到点自动重试 Rime）
      this._rimePendingKeys = [];
      if (this._rimeAckTimer) { clearTimeout(this._rimeAckTimer); this._rimeAckTimer = null; }
      this._rimeBridgeActive = false;
      this._rimeSessionDirty = false;
      this._rimeStallTotal = 0;
      this.clearKeyPress();
      this._sessionOptions = options && typeof options === 'object' ? options : {};
      this._lastSessionSignature = this.sessionOptionsSignature(this._sessionOptions);
      this._sessionStartedAt = Date.now();
      this._sessionSettled = false;
      this.inputMode = normalizeKeyboardInputMode(this._sessionOptions.inputMode || 'text');
      this.sessionPlaceholder = String(this._sessionOptions.placeholder || '请输入内容');
      this.content = this._sessionOptions.data === undefined || this._sessionOptions.data === null
        ? '' : String(this._sessionOptions.data);
      this.cursorIdx = this.content.length;
      this.selectionActive = false;
      this.selectionAnchor = -1;
      this.currentLayout = chooseKeyboardLayout(this.inputMode, this.keyboardPreferences.lastTextLayout);
      this.lastCommittedWord = '';
      this.resetPinyinState(false);
      this.ensureRimeSessionForLayout();
      this.closeScan();
      if (this.adaptationConfigs.nativeSoftKeyboard) {
        this.useSysKb = true;
        var self = this;
        setTimeout(function () {
          if (!self._sessionSettled && sessionGeneration === self.sessionGeneration) self.openSysKeyboard();
        }, 50);
      } else {
        this.useSysKb = false;
      }
      if (this.rimeEngineState === 'starting') this.scheduleRimeStatusPoll();
    },
    getLoadOption(key, fallbackValue) {
      if (this.floating) {
        if (this.pageData && this.pageData[key] !== undefined) return this.pageData[key];
        return fallbackValue;
      }
      if (this._sessionOptions && this._sessionOptions[key] !== undefined) return this._sessionOptions[key];
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions[key] !== undefined) {
        return this.$page.loadOptions[key];
      }
      if (this.pageData && this.pageData[key] !== undefined) {
        return this.pageData[key];
      }
      return fallbackValue;
    },

    persistKeyboardPreferences() {
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('tools_keyboard_preferences_v1', this.keyboardPreferences);
        }
      } catch(e) {}
    },
    clearKeyPress() {
      // 全量复位（布局切换/页面隐藏/选区退出时调用）：清整池，对应图库
      // onPreviewTouchCancel 的全池复位语义
      this._keyPressPool = {};
      this.pressedKeyId = '';
      this.pressedCancelled = false;
      this._candidateTouch = null;
    },
    clearPendingClickFallbacks() {
      var pending = this._pendingClickFallbacks || {};
      for (var id in pending) {
        if (!Object.prototype.hasOwnProperty.call(pending, id)) continue;
        try { clearTimeout(pending[id]); } catch(e) {}
      }
      this._pendingClickFallbacks = {};
    },
    cancelPendingClickFallback(id) {
      var key = String(id || '');
      var pending = this._pendingClickFallbacks || {};
      if (!pending[key]) return;
      try { clearTimeout(pending[key]); } catch(e) {}
      delete pending[key];
    },
    scheduleClickFallback(id, callback) {
      var key = String(id || '');
      var now = Date.now();
      if (!key || Number((this._suppressedClicks || {})[key]) > now) return;
      if (!this._pendingClickFallbacks) this._pendingClickFallbacks = {};
      if (this._pendingClickFallbacks[key]) return;
      var self = this;
      this._pendingClickFallbacks[key] = setTimeout(function () {
        delete self._pendingClickFallbacks[key];
        var firedAt = Date.now();
        if (Number((self._suppressedClicks || {})[key]) > firedAt) return;
        if (firedAt - Number((self._lastClickFallbackAt || {})[key] || 0) < 80) return;
        if (!self._lastClickFallbackAt) self._lastClickFallbackAt = {};
        self._lastClickFallbackAt[key] = firedAt;
        callback();
      }, 140);
    },
    isKeyPressed(id) {
      return this.pressedKeyId === String(id || '') && !this.pressedCancelled;
    },
    performVirtualKeyAction(kind, value) {
      this._lastTypeAt = Date.now();
      if (kind === 'insert') this.insert(String(value === undefined ? '' : value));
      else if (kind === 'pinyin') this.handlePinyinInput(String(value || ''));
      else if (kind === 'generic') this.handleGenericInput(value || {});
      else if (kind === 'back') this.deleteLogic();
      else if (kind === 'backspace') this.backspace();
      else if (kind === 'cnBack') this.handleCNBackspace();
      else if (kind === 'space') this.handleCNSpace();
      else if (kind === 'enter') this.handleCNEnter();
      else if (kind === 'shift') this.toggleShift();
      else if (kind === 'filter') this.toggleFilter();
      else if (kind === 'symMode') this.toggleSymMode();
      else if (kind === 'reset') this.resetPinyinState();
      else if (kind === 'layout') this.switchLayout(String(value || 'en'));
    },
    onVirtualKeyTouch(phase, id, label, kind, value, event, character) {
      var key = String(id || '');
      if (!this._keyPressPool) this._keyPressPool = {};
      if (phase === 'down') {
        this.cancelPendingClickFallback(key);
        // 触点池按 key id 分槽、槽内按 identifier 排队（touch 事件按起始元素
        // 路由，key id 即触点通道，同图库 _pvTouches identifier 池语义）。
        // 单槽 _keyPress 时代，快速打字两指交叠（指1未抬指2已落），后落手指
        // 顶掉前指轨迹，前指 touchend 对不上号被丢弃，多指场景宿主又不补发
        // 合成 click → 丢键；双指交替打同一个键（hello 的 ll）还要靠
        // identifier 区分同键两条轨迹
        var kpDown = beginKeyPress(key, label, character === true, event, Date.now());
        kpDown.tid = extractKeyboardTouchId(event);
        if (!this._keyPressPool[key]) this._keyPressPool[key] = [];
        this._keyPressPool[key].push(kpDown);
        this.pressedKeyId = key;
        this.pressedCancelled = false;
        return;
      }
      var queue = this._keyPressPool[key];
      if (!queue || !queue.length) return;
      // 配对：优先 identifier 精确匹配；配不到（事件形态缺 identifier）退
      // 最旧一条 FIFO 结算——同一键值相同，先结哪条不影响正确性
      var tid = extractKeyboardTouchId(event);
      var idx = queue.length - 1;
      if (tid) {
        idx = 0;
        for (var q = 0; q < queue.length; q++) {
          if (queue[q].tid === tid) { idx = q; break; }
        }
      }
      var kp = queue[idx];
      if (phase === 'move') {
        // 原地更新非响应式轨迹；仅 cancelled 翻转才动响应式字段（一次重渲染），
        // 不再每帧换对象触发整键盘 isKeyPressed 重算
        var next = moveKeyPress(kp, event, 34);
        var flipped = next.cancelled !== kp.cancelled;
        kp.x = next.x; kp.y = next.y; kp.cancelled = next.cancelled;
        if (flipped && this.pressedKeyId === key) this.pressedCancelled = next.cancelled;
        return;
      }
      var finished = finishKeyPress(kp, phase === 'cancel');
      queue.splice(idx, 1);
      if (!queue.length) delete this._keyPressPool[key];
      this.cancelPendingClickFallback(finished.id);
      // 只在确认提交后压制紧随其后的合成 click（防双击入）；滑出取消/未提交的
      // 不压制——那种情况下 click 兜底必须放行，否则按键被吞
      if (finished.commit) this._suppressedClicks[finished.id] = Date.now() + 420;
      if (this.pressedKeyId === key && !queue.length) { this.pressedKeyId = ''; this.pressedCancelled = false; }
      if (finished.commit) this.performVirtualKeyAction(kind, value);
    },
    onVirtualKeyClick(id, kind, value) {
      var key = String(id || '');
      var self = this;
      this.scheduleClickFallback(key, function () {
        self.performVirtualKeyAction(kind, value);
      });
    },
    onCandidateTouch(phase, candidate, event) {
      var word = candidate && candidate.word ? candidate.word : '';
      var id = 'candidate-' + String(candidate && candidate.rimeIndex !== undefined ? candidate.rimeIndex : '') + '-' + word;
      if (!this._keyPressPool) this._keyPressPool = {};
      if (phase === 'down') {
        this.cancelPendingClickFallback(id);
        this._candidateTouch = candidate;
        // 候选与字符键共用触点池：候选按下期间另一指落键不再顶掉候选轨迹；
        // 槽内按 identifier 排队（同 onVirtualKeyTouch）
        var kpDown = beginKeyPress(id, word, true, event, Date.now());
        kpDown.tid = extractKeyboardTouchId(event);
        kpDown.candidate = candidate;
        if (!this._keyPressPool[id]) this._keyPressPool[id] = [];
        this._keyPressPool[id].push(kpDown);
        this.pressedKeyId = id;
        this.pressedCancelled = false;
        return;
      }
      var queue = this._keyPressPool[id];
      if (!queue || !queue.length) return;
      var tid = extractKeyboardTouchId(event);
      var idx = queue.length - 1;
      if (tid) {
        idx = 0;
        for (var q = 0; q < queue.length; q++) {
          if (queue[q].tid === tid) { idx = q; break; }
        }
      }
      var kp = queue[idx];
      if (phase === 'move') {
        var next = moveKeyPress(kp, event, 38);
        var flipped = next.cancelled !== kp.cancelled;
        kp.x = next.x; kp.y = next.y; kp.cancelled = next.cancelled;
        if (flipped && this.pressedKeyId === id) this.pressedCancelled = next.cancelled;
        return;
      }
      var finished = finishKeyPress(kp, phase === 'cancel');
      queue.splice(idx, 1);
      if (!queue.length) delete this._keyPressPool[id];
      this.cancelPendingClickFallback(finished.id);
      if (finished.commit) this._suppressedClicks[id] = Date.now() + 420;
      // 候选对象随触点轨迹走（不读共享 _candidateTouch 槽），两指交叠点
      // 两个候选时各自提交各自按下的词
      var selected = kp.candidate || this._candidateTouch;
      if (this.pressedKeyId === id && !queue.length) { this.pressedKeyId = ''; this.pressedCancelled = false; }
      if (finished.commit) this.selectCandidate(selected);
    },

    rebuildUserWordIndexes() {
      var index = { cn: {}, t9: {} };
      var add = function (target, key, item, type) {
        if (!key) return;
        for (var len = 1; len <= key.length; len++) {
          var prefix = key.slice(0, len);
          if (!target[prefix]) target[prefix] = [];
          if (target[prefix].length < 80) target[prefix].push({ item: item, key: key, type: type });
        }
      };
      for (var i = 0; i < this.userWordDict.length; i++) {
        var item = this.userWordDict[i];
        add(index.cn, item.pinyin, item, 'full');
        add(index.cn, item.initials, item, 'initials');
        add(index.t9, item.t9, item, 'full');
        add(index.t9, item.t9Initials, item, 'initials');
      }
      this.userWordIndex = index;
      // 用户词典/词频变化会影响候选结果，作废候选缓存
      this.clearCandidateCache();
    },
    getCandidateCache(key) {
      // 非响应式存储（LRU 96 条），避免 data 里 96 组候选数组被 observe 的开销
      if (!this._candCache) { this._candCache = {}; this._candCacheOrder = []; }
      if (!Object.prototype.hasOwnProperty.call(this._candCache, key)) return null;
      var idx = this._candCacheOrder.indexOf(key);
      if (idx >= 0) this._candCacheOrder.splice(idx, 1);
      this._candCacheOrder.push(key);
      return this._candCache[key];
    },
    setCandidateCache(key, value) {
      if (!this._candCache) { this._candCache = {}; this._candCacheOrder = []; }
      this._candCache[key] = (value || []).slice(0, 30);
      var idx = this._candCacheOrder.indexOf(key);
      if (idx >= 0) this._candCacheOrder.splice(idx, 1);
      this._candCacheOrder.push(key);
      while (this._candCacheOrder.length > 96) {
        var oldest = this._candCacheOrder.shift();
        delete this._candCache[oldest];
      }
    },
    clearCandidateCache() {
      this._candCache = {};
      this._candCacheOrder = [];
    },
    flushCandidatePerf() {
      if (!this.candidatePerfBuffer.length || !this.Dbase || typeof this.Dbase.write !== 'function') return;
      try {
        var oldRecords = this.Dbase.read('tools_keyboard_perf');
        if (!Array.isArray(oldRecords)) oldRecords = [];
        this.Dbase.write('tools_keyboard_perf', oldRecords.concat(this.candidatePerfBuffer).slice(-80));
        this.candidatePerfBuffer = [];
      } catch(e) {}
    },
    startRimeEngine() {
      if (!this.rime) { console.error('[RimeDBG] no rime'); return; }
      try {
        // 注册原生异步状态回调：打字热路径的 Rime 全量切分转到后台线程，
        // 结果经此回调推送，JS 线程不阻塞（参考 Chaty 事件模型）。
        // 每次都注册（原生侧幂等覆盖）：一次性标志挡住重注册的话，回调
        // 一旦丢失（注册异常/引擎重载）键盘就永久退化成同步逐键模式，
        // T9 每键全量切分直接卡死 JS 线程。失败不置位，ready 时自愈重试。
        try {
          this.rime.setStateCallback(this.onRimeStatePush.bind(this));
          this._rimeStateCbRegistered = true;
        } catch(cbErr) {
          this._rimeStateCbRegistered = false;
        }
        var status = this.rime.start({ fullSchema: 'loli_wanxiang_pure', t9Schema: 'loli_wanxiang_t9' }) || {};
        console.error('[RimeDBG] start status=' + JSON.stringify(status));
        this.applyRimeEngineStatus(status);
      } catch(e) {
        console.error('[RimeDBG] start exc=' + (e && e.message));
        this.rimeEngineState = 'error';
        this.rimeErrorCategory = 'start_failed';
      }
      this.scheduleRimeStatusPoll();
    },
    retryRime() {
      this.destroyRimeSession(false);
      this.rimeEngineState = 'starting';
      this.rimeErrorCategory = '';
      this.startRimeEngine();
    },
    applyRimeEngineStatus(status) {
      status = status && typeof status === 'object' ? status : {};
      this.rimeEngineState = String(status.state || 'starting');
      console.error('[RimeDBG] apply state=' + this.rimeEngineState + ' raw=' + JSON.stringify(status));
      this.rimeDataVersion = String(status.dataVersion || '');
      this.rimeResourceState = String(status.resourceState || 'checking');
      this.rimeResourceProgress = Math.max(0, Math.min(100, Number(status.resourceProgress || 0)));
      this.rimeRepairReason = String(status.repairReason || '');
      this.rimeErrorCategory = String(status.errorCategory || '');
      if (this.rimeEngineState === 'ready') {
        // 自愈：回调注册曾失败（或引擎重载丢回调的旧版本 .so）时补注册
        if (!this._rimeStateCbRegistered && this.rime) {
          try {
            this.rime.setStateCallback(this.onRimeStatePush.bind(this));
            this._rimeStateCbRegistered = true;
          } catch (healErr) {}
        }
        this.ensureRimeSessionForLayout();
        this.migrateLegacyWordsOnce();
      }
    },
    scheduleRimeStatusPoll() {
      if (this.rimeStatusTimer) clearTimeout(this.rimeStatusTimer);
      if (!this.rime || this.rimeEngineState === 'ready') return;
      var self = this;
      var generation = this.sessionGeneration;
      this.rimeStatusTimer = setTimeout(function () {
        self.rimeStatusTimer = null;
        if (!self.rime || generation !== self.sessionGeneration) return;
        try { self.applyRimeEngineStatus(self.rime.getStatus() || {}); }
        catch(e) { console.error('[RimeDBG] poll exc=' + (e && e.message)); self.rimeEngineState = 'error'; self.rimeErrorCategory = 'status_failed'; }
        if (self.rimeEngineState === 'starting') self.scheduleRimeStatusPoll();
      }, 120);
    },
    destroyRimeSession(sync) {
      var sessionId = this.rimeSessionId;
      this.rimeSessionId = '';
      this.rimeSessionSchema = '';
      if (!this.rime) return;
      if (sessionId) {
        try { this.rime.destroySession(sessionId); } catch(e) {}
      }
      if (sync === true) {
        try { this.rime.syncUserData(); } catch(e) {}
      }
    },
    ensureRimeSessionForLayout() {
      if (!this.isChineseLayout) {
        this.destroyRimeSession(false);
        return false;
      }
      if (!this.rime || this.rimeEngineState !== 'ready') return false;
      var schema = this.currentLayout === '9' ? 't9' : 'full';
      if (this.rimeSessionId && this.rimeSessionSchema === schema) return true;
      this.destroyRimeSession(false);
      try {
        var created = this.rime.createSession({ schema: schema }) || {};
        if (created.ok && created.sessionId) {
          this.rimeSessionId = String(created.sessionId);
          this.rimeSessionSchema = schema;
          this._t9SentKeys = 0;   // kc 对账从新会话重新起数
          return true;
        }
        this.rimeEngineState = String(created.state || 'error');
        this.rimeErrorCategory = String(created.errorCategory || 'session_failed');
      } catch(e) {
        this.rimeEngineState = 'error';
        this.rimeErrorCategory = 'session_failed';
      }
      return false;
    },
    applyRimeState(state, generation) {
      if (!isRimeGenerationCurrent(generation, this.sessionGeneration)) return;
      var normalized = normalizeRimeState(state);
      if (normalized.partial) {
        // 追赶期 commit-only 轻帧：只上屏文字，不动 composition/候选显示
        //（显示由乐观预览或上一帧真实态继续顶着，追平帧会修正）
        if (normalized.commit) {
          this.insertLogic(normalized.commit);
          this.recordWordFrequency(normalized.commit);
        }
        return;
      }
      if (normalized.errorCategory && normalized.errorCategory !== 'page_boundary') {
        this.rimeErrorCategory = normalized.errorCategory;
      }
      // T9 乐观预览对账：帧的 kc（rime 侧已处理按键数）追上提交数、或带上
      // 屏/无计数（旧 .so、同步路径、会话失效帧）时真实态接管；kc 落后说明
      // 是追赶中间帧，乐观值继续显示（候选照常刷新，拼音串用本地拼接）
      if (this.t9Optimistic !== null
          && (normalized.kc < 0 || normalized.commit || normalized.kc >= (this._t9SentKeys || 0))) {
        this.t9Optimistic = null;
      }
      this.pinyinBuffer = normalized.composition;
      // 非响应式跟踪：rime 侧是否还有组合串。空 buffer 时 resetPinyinState
      // 不必发原生 clearComposition（同步调用要等 worker 的 Rime 串行锁）
      this._rimeHadComposition = !!normalized.composition;
      // 候选数组每次都是新对象，直接赋值必触发整页重渲染；词序列没变就跳过，
      // 连击时大量推送的候选首页与上一帧完全相同，这一步省掉一半渲染
      var nextCands = normalized.candidates;
      var prevCands = this.candidateList;
      var same = prevCands.length === nextCands.length;
      if (same) {
        for (var ci = 0; ci < nextCands.length; ci++) {
          if (prevCands[ci].word !== nextCands[ci].word || prevCands[ci].rimeIndex !== nextCands[ci].rimeIndex) { same = false; break; }
        }
      }
      if (!same) this.candidateList = nextCands;
      if (normalized.commit) {
        var committed = normalized.commit;
        this.insertLogic(committed);
        this.recordWordFrequency(committed);
        this.predictionList = this.buildNextWordPredictions(committed);
      } else if (this.pinyinBuffer && this.predictionList.length) {
        this.predictionList = [];
      }
    },
    processRimeKey(keyCode, modifiers, hintChar) {
      // v2.0.44 桥接期：组合已结束则趁入口重建会话回归 Rime；仍在组合中则
      // 返回 false，调用方落到本地引擎路径（打字零延迟，不再等失速的 worker）
      if (this._rimeBridgeActive) {
        this.maybeRimeSessionResync();
        if (this._rimeBridgeActive) return false;
      }
      if (Date.now() < (this._rimeDegradeUntil || 0)) return false;   // 降级期：纯本地
      if (!this.ensureRimeSessionForLayout()) return false;
      var generation = this.sessionGeneration;
      try {
        // 非响应式计数（挂 data 里的话每次按键多一次整页重渲染）
        this._candidateNativeCalls = (Number(this._candidateNativeCalls) || 0) + 1;
        var st = this.rime.processKey(this.rimeSessionId, keyCode, modifiers || 0);
        // 异步模式（原生 setStateCallback 已注册）：重切分在后台线程，
        // 返回占位 {async:true}，真实候选经 onRimeStatePush 回调更新，
        // JS 线程不被 Rime 全量切分阻塞。
        if (st && st.async === true) {
          // kc 对账计数：与原生 worker 侧每次 process_key 的 ++ 一一对应
          this._t9SentKeys = (Number(this._t9SentKeys) || 0) + 1;
          this._armRimeAck(hintChar);
          return true;
        }
        this._clearRimeAck();
        this.applyRimeState(st || {}, generation);
        this.t9Optimistic = null;   // 同步回退路径的帧无 kc，乐观值无法对账
        return true;
      } catch(e) {
        this.rimeErrorCategory = 'process_failed';
        this.t9Optimistic = null;
        this._clearRimeAck();
        return false;
      }
    },
    // ---- v2.0.44 回推看门狗：Rime worker 失速（1GB 机器低内存下 worker 页被
    // 换出/线程饿死）时按键「有 UI 反馈但不进拼音」。每个异步键登记进
    // _rimePendingKeys（带发送时的 kcBefore），回推帧按 kc 对账移出；900ms
    // 仍无帧 → 本地接管当前组合（乐观上屏+本地候选），迟到帧整体丢弃，
    // 组合结束重建会话自动回归 Rime；连续失速则整体降本地 2 分钟。
    _armRimeAck(hintChar) {
      if (!Array.isArray(this._rimePendingKeys)) this._rimePendingKeys = [];
      this._rimePendingKeys.push({
        at: Date.now(),
        ch: (typeof hintChar === 'string' && hintChar) || '',
        kcBefore: Number(this._t9SentKeys) || 0
      });
      this._scheduleRimeAckWatch();
    },
    _scheduleRimeAckWatch() {
      if (this._rimeAckTimer) clearTimeout(this._rimeAckTimer);
      var self = this;
      this._rimeAckTimer = setTimeout(function () {
        self._rimeAckTimer = null;
        self.onRimeAckStall();
      }, 900);
    },
    _clearRimeAck() {
      this._rimePendingKeys = [];
      if (this._rimeAckTimer) { clearTimeout(this._rimeAckTimer); this._rimeAckTimer = null; }
    },
    onRimeAckStall() {
      if (!Array.isArray(this._rimePendingKeys) || !this._rimePendingKeys.length) return;
      var pend = this._rimePendingKeys;
      this._rimePendingKeys = [];
      this._rimeStallTotal = (Number(this._rimeStallTotal) || 0) + 1;
      var chars = '';
      for (var i = 0; i < pend.length; i++) chars += pend[i].ch || '';
      try {
        this.recordCandidatePerf((this.pinyinBuffer || '').length, this.candidateList.length,
          Date.now() - 900, false, 'rime+stall');
      } catch (e0) {}
      if (this.currentLayout === '9') {
        // T9：乐观数字串本就实时显示了全部按键——采纳为本地权威 buffer
        if (this.t9Optimistic !== null) { this.pinyinBuffer = this.t9Optimistic; this.t9Optimistic = null; }
      } else if (chars && /^[a-z]+$/.test(chars)) {
        // 全拼：把未回执的字母直接画上（权威回推若复活会整体覆盖，不会重复）
        this.pinyinBuffer = (this.pinyinBuffer || '') + chars;
      }
      this._rimeBridgeActive = true;   // 本地接管当前组合
      this._rimeSessionDirty = true;   // rime 侧组合已与本地分叉，组合结束须重建会话
      try { this.updateCandidates(); } catch (e1) {}   // 本地引擎顶住候选区
      if (this._rimeStallTotal >= 3) {
        // 连续失速=引擎恶化：整体降本地 2 分钟（首键零等待），到期自动重试 Rime
        this._rimeDegradeUntil = Date.now() + 120000;
        try { this.recordCandidatePerf(0, 0, 0, false, 'rime+degrade'); } catch (e2) {}
      }
    },
    maybeRimeSessionResync() {
      if (!this._rimeBridgeActive) return;
      // 组合还在进行（buffer 非空/乐观数字串在）就不动，等组合结束
      if ((this.pinyinBuffer || '') !== '' || this.t9Optimistic !== null) return;
      this._rimeBridgeActive = false;
      this._rimeSessionDirty = false;
      if (this.rime && this.rimeEngineState === 'ready') {
        // rime 侧还挂着分叉的旧组合串，销毁重建最干净（与切布局同款路径）
        this.destroyRimeSession(false);
        this.ensureRimeSessionForLayout();
      }
    },
    onRimeStatePush(states) {
      if (!Array.isArray(states) || !states.length) return;
      // v2.0.44 看门狗对账：任何会话帧到达=worker 活着。按帧携带的 kc 移出
      // 已回执的键（kcBefore <= maxKc），还有键在途就再等一拍；全部回执则
      // 撤掉看门狗、清零失速计数。慢帧（>=150ms）顺手记进性能台账。
      if (Array.isArray(this._rimePendingKeys) && this._rimePendingKeys.length) {
        var oldestAt = this._rimePendingKeys[0].at;
        var maxKc = -1;
        for (var pk = 0; pk < states.length; pk++) {
          var s0 = states[pk];
          if (s0 && s0.sid === this.rimeSessionId && typeof s0.kc === 'number' && s0.kc > maxKc) maxKc = s0.kc;
        }
        var survivors = [];
        for (var pk2 = 0; pk2 < this._rimePendingKeys.length; pk2++) {
          if (this._rimePendingKeys[pk2].kcBefore > maxKc) survivors.push(this._rimePendingKeys[pk2]);
        }
        this._rimePendingKeys = survivors;
        this._rimeStallTotal = 0;
        if (survivors.length) {
          this._scheduleRimeAckWatch();
        } else if (this._rimeAckTimer) {
          clearTimeout(this._rimeAckTimer);
          this._rimeAckTimer = null;
        }
        var rimeLat = Date.now() - oldestAt;
        if (rimeLat >= 150) {
          try { this.recordCandidatePerf((this.pinyinBuffer || '').length, this.candidateList.length, Date.now() - rimeLat, false, 'rime'); } catch (ePk) {}
        }
      }
      // 桥接期本地已接管：迟到帧（含中间态/搜索帧）整体丢弃，防组合串被旧态覆盖
      if (this._rimeBridgeActive) return;
      var self = this;
      var gen = this.sessionGeneration;
      // 同 sid 状态压缩：一批里只有最后一条需要整体应用（中间态必然被
      // 覆盖），高速连击时把 N 次 applyRimeState + N 次候选区重渲染压成
      // 1 次。中间态携带的 commit 不能丢（后续状态可能已无 commit），滚入最终态。
      var latest = {};
      var order = [];
      for (var i = 0; i < states.length; i++) {
        var st = states[i];
        if (!st || !st.sid) continue;
        // 异步 search 结果（T9/全拼系统候选）：合并进候选列表
        if (st.kind === 'search') {
          if (self.currentLayout === '9' || self.currentLayout === 'cn') {
            self.mergeAsyncSearchResults(st);
          }
          continue;
        }
        if (!self.rimeSessionId || st.sid !== self.rimeSessionId) continue;
        var prev = latest[st.sid];
        if (!prev) {
          latest[st.sid] = st;
          order.push(st.sid);
          continue;
        }
        var prevCommit = prev.commit || '';
        var nextCommit = st.commit || '';
        if (prevCommit && nextCommit !== prevCommit) {
          // 两次不同提交都要保留，按序拼接（同串重复上报才去重）；
          // next 为空说明提交发生在中间态、最终态已无 commit，前滚补上
          var merged = {};
          for (var k in st) merged[k] = st[k];
          merged.commit = prevCommit + nextCommit;
          st = merged;
        }
        latest[st.sid] = st;
      }
      if (!order.length) return;
      // 渲染节流：连击时推送可能每秒十几条，每条 applyRimeState 都是整页重渲染，
      // 弱机 JS 线程会被持续打满（死机根因之一）。带 commit 的（文字上屏）立即
      // 应用不延迟；纯候选刷新按 70ms 合并，定时器只留最新一帧。
      // 注意：commit 路径会把挂起的旧候选帧丢弃——原生按序产出，commit 帧必然
      // 比挂起帧新，旧的纯候选帧已无价值。
      var hasCommit = false;
      for (var hc = 0; hc < order.length; hc++) {
        if (latest[order[hc]].commit) { hasCommit = true; break; }
      }
      if (hasCommit) {
        if (this._rimePushTimer) { clearTimeout(this._rimePushTimer); this._rimePushTimer = null; }
        this._rimePushPending = null;
        this._rimePushAt = Date.now();
        for (var j = 0; j < order.length; j++) {
          self.applyRimeState(latest[order[j]], gen);
        }
        return;
      }
      var elapsed = Date.now() - (this._rimePushAt || 0);
      if (elapsed >= 70) {
        // 距上次应用超过 70ms（非连击期）：立即应用，不加定时器延迟
        this._rimePushPending = null;
        this._rimePushAt = Date.now();
        for (var j0 = 0; j0 < order.length; j0++) {
          self.applyRimeState(latest[order[j0]], gen);
        }
        return;
      }
      this._rimePushPending = { latest: latest, order: order };
      if (this._rimePushTimer) return;
      var wait = 70 - elapsed;
      this._rimePushTimer = setTimeout(function () {
        self._rimePushTimer = null;
        self._rimePushAt = Date.now();
        var p = self._rimePushPending;
        self._rimePushPending = null;
        if (!p) return;
        for (var j2 = 0; j2 < p.order.length; j2++) {
          self.applyRimeState(p.latest[p.order[j2]], gen);
        }
      }, wait);
    },
    mergeAsyncSearchResults(st) {
      if (!st || !Array.isArray(st.candidates) || !st.candidates.length) return;
      var query = st.query || '';
      if (!query) return;
      // 用当前 pinyinBuffer 前缀匹配，确保结果仍相关
      var buffer = this.pinyinBuffer || '';
      if (buffer.indexOf(query) !== 0 && query.indexOf(buffer) !== 0) return;
      var existing = {};
      for (var i = 0; i < this.candidateList.length; i++) {
        var w = this.candidateList[i] && this.candidateList[i].word;
        if (w) existing[w] = true;
      }
      var added = [];
      var len = query.length;
      for (var j = 0; j < st.candidates.length; j++) {
        var word = st.candidates[j];
        if (!word || existing[word]) continue;
        existing[word] = true;
        var freq = this.userWordFreq[word] || 0;
        var rank = len * 100 + Math.max(0, 30 - j) + Math.min(200, freq * 5);
        added.push({ word: word, source: 'system', rank: rank, consumeLength: len });
      }
      if (!added.length) return;
      this.candidateList = this.candidateList.concat(added);
      this.candidateList.sort(function (a, b) { return b.rank - a.rank; });
      // 24 上限：候选 chips 逐个渲染，长列表在弱机上是纯负担
      this.candidateList = this.candidateList.slice(0, 24);
    },
    migrateLegacyWordsOnce() {
      if (this.rimeMigrationStarted || !this.rime || this.rimeEngineState !== 'ready') return;
      this.rimeMigrationStarted = true;
      var entries = [];
      var source = Array.isArray(this.userWordDict) ? this.userWordDict : [];
      for (var i = 0; i < source.length && entries.length < 500; i++) {
        var item = source[i] || {};
        if (!item.word || !item.pinyin || /^\d+$/.test(String(item.pinyin))) continue;
        entries.push({
          text: String(item.word),
          code: String(item.pinyin).toLowerCase(),
          weight: Math.max(1, Number(item.frequency || this.userWordFreq[item.word] || 1))
        });
      }
      var self = this;
      setTimeout(function () {
        try {
          var result = self.rime.importLegacyWords({ migrationId: 'rime_legacy_import_v1', entries: entries }) || {};
          if (result.ok && self.Dbase && typeof self.Dbase.write === 'function') {
            self.Dbase.write('rime_legacy_import_v1', {
              state: 'success', imported: Number(result.imported || 0), skipped: Number(result.skipped || 0)
            });
          }
        } catch(e) {
          self.rimeMigrationStarted = false;
        }
      }, 0);
    },
    clearLocalLearning() {
      this.destroyRimeSession(false);
      var rimeCleared = false;
      try {
        var clearResult = this.rime && this.rime.clearLearning ? this.rime.clearLearning() : null;
        rimeCleared = !!(clearResult && clearResult.ok);
      } catch(e) {}
      this.userWordFreq = {};
      this.userBigramFreq = {};
      this.userWordDict = [];
      this.rebuildUserWordIndexes();
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('tools_keyboard_user_freq', {});
          this.Dbase.write('tools_keyboard_bigram_freq', {});
          this.Dbase.write('tools_keyboard_user_dict', []);
          this.Dbase.write('rime_legacy_import_v1', { state: 'user_cleared', rimeCleared: rimeCleared });
        }
      } catch(e) {}
      this.rimeMigrationStarted = true;
      this.ensureRimeSessionForLayout();
    },

    emitKeyboardResult(value, cancelled) {
      if (this._sessionSettled) return;
      this._sessionSettled = true;
      if (this.floating) this.kbTrace('kbcomp emit cancelled=' + (cancelled === true ? 1 : 0) + ' len=' + (typeof value === 'string' ? value.length : -1));
      var eventName = this.getLoadOption('eventName', 'tools_keyboard');
      if (!this.floating && this.$falcon && typeof this.$falcon.trigger === 'function') {
        this.$falcon.trigger(eventName, {
          data: value,
          cancelled: cancelled === true
        });
      }
      // 跨应用键盘调用（如 LoliMedio → falcon://8001687764241341/tools_keyboard?kbReq=xxx）：
      // $falcon 自定义事件仅限当前应用（官方文档），结果改写 Datas 共享存储
      // （bridge Datas 落盘 /userdisk/loli/datas/，全应用同目录），调用方按键名轮询。
      // v1.22.4 起同时保证本地 HTTP 服务在跑：结果文件落盘的同时即可被其他应用
      // GET http://127.0.0.1:1808x/@file//userdisk/loli/datas/kb_ext_result_<kbReq>.db
      // 取走（/@file/ 旁路与端口占用者无关），调用方无需 Shell/Datas。
      var kbReq = this.getLoadOption('kbReq', '');
      if (kbReq) {
        try { registerChunkBridge(this.bridgeModule); } catch (e00) {}
        try { ensureKeyboardHttpResultService(this.bridgeModule); } catch (e0) {}
        try {
          if (this.Dbase && typeof this.Dbase.write === 'function') {
            this.Dbase.write('kb_ext_result_' + String(kbReq), {
              value: typeof value === 'string' ? value : '',
              cancelled: cancelled === true,
              ts: Date.now()
            });
          }
        } catch (e) {}
        // 桌面灵动岛置顶提示（实测可跨应用悬浮），_mergeKey 合并连续调用计数；
        // 悬浮键盘模式下弹层消失本身就是反馈，不再叠一个岛
        if (!this.floating) {
          try {
            pushDesktopNotification({ $Dbase: this.Dbase }, {
              title: '软键盘',
              desc: cancelled === true ? '已取消输入，已回传调用方' : '输入已完成，已回传调用方',
              color: '#60a5fa',
              route: '',
              _mergeKey: 'kb_ext_result'
            });
          } catch (e2) {}
        }
      }
      // 悬浮模式：通知宿主（desktop.vue）隐藏键盘弹层；结果随事件带上，
      // 宿主 jsapi httpserver 通道直接把它回给挂起等待的调用方
      if (this.floating) {
        try {
          this.$emit('done', {
            value: typeof value === 'string' ? value : '',
            cancelled: cancelled === true
          });
        } catch (e3) {}
      }
    },

    init() {
      try {
        var M = this.pageBridge || null;
        if (!M) { try { M = require('bridge'); } catch(e){} }
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          this.bridgeModule = M; // 页面作用域 bridge（共享 chunk 里 require 不可用，emitKeyboardResult 显式传入）
          // Spell 内部已合并 Rime 引擎：session API + 旧 search API 都在 Spell 上
          this.rime = M.Spell || (M.default && M.default.Spell);
          if (this.rime) {
            this.bridgeReady = true;
            this.startRimeEngine();
          } else {
            this.rimeEngineState = 'error';
            this.rimeErrorCategory = 'bridge_unavailable';
            this.content = "找不到 Spell";
          }
          if (M.Shell) {
            this.shell = M.Shell;
            this.shellReady = !!M.Shell.exec;
          } else {
            this.shellReady = false;
          }
          if (M.Video) {
            this.player = M.Video;
          }
          if (M.Datas) {
            this.Dbase = M.Datas;
          } else if (M.Dbase) {
            this.Dbase = M.Dbase;
          }
          
          try {
            if (this.Dbase && typeof this.Dbase.read === 'function') {
              let configs = this.Dbase.read('sys_adaptation_configs');
              if (configs && typeof configs === 'object') {
                this.adaptationConfigs = Object.assign({}, this.adaptationConfigs, configs);
              }
              this.userWordFreq = this.Dbase.read('tools_keyboard_user_freq') || {};
              this.userBigramFreq = this.Dbase.read('tools_keyboard_bigram_freq') || {};
              this.userWordDict = this.normalizeUserWordDict(this.Dbase.read('tools_keyboard_user_dict'));
              var preferences = this.Dbase.read('tools_keyboard_preferences_v1');
              if (preferences && typeof preferences === 'object') {
                this.keyboardPreferences = Object.assign({}, this.keyboardPreferences, preferences);
                if (typeof this.keyboardPreferences.darkTheme === 'boolean') {
                  this.darkTheme = this.keyboardPreferences.darkTheme;
                }
              }
              this.rebuildUserWordIndexes();
            }
          } catch(e) {}
          try {
            if (M.Shell && typeof M.Shell.getScreenSize === 'function') {
              var screen = M.Shell.getScreenSize() || {};
              var logicalScreen = normalizeKeyboardScreen(screen.width, screen.height, screen.rotation);
              this.screenWidth = logicalScreen.width;
              this.screenHeight = logicalScreen.height;
            }
          } catch(e) {}
          // 万象词库：挂载进度监听并检查本地资源（缺失则在选项卡上方显示下载进度）
          this.attachRimeDictWatcher();
          checkRimeDict(M);
        }
      } catch(e) {
        this.content = "Err: " + e.message;
      }
    },

    attachRimeDictWatcher() {
      rimeDictState.listener = (active, progress) => {
        this.dictDownloading = active;
        this.dictProgress = progress;
      };
      rimeDictState.vm = this;
      this.dictDownloading = rimeDictState.active;
      this.dictProgress = rimeDictState.progress;
    },

    // 遮罩点击事件仅用于吞掉穿透，下载完成前不做任何事
    onDictMaskTap() {},

    // ── 系统键盘切换 ─────────────────────────────────────────
    toggleSysKeyboard() {
      this.adaptationConfigs.nativeSoftKeyboard = !this.useSysKb;
      this.useSysKb = this.adaptationConfigs.nativeSoftKeyboard;
      
      //if (this.Dbase) {
      //  try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      //}
      
      if (this.useSysKb) {
        this.openSysKeyboard();
      } else {
        this.closeSysKeyboard();
      }
    },

    // ── 亮/暗主题切换 ─────────────────────────────────────────
    toggleTheme() {
      this.darkTheme = !this.darkTheme;
      this.keyboardPreferences.darkTheme = this.darkTheme;
      this.persistKeyboardPreferences();
    },

    openSysKeyboard() {
      var self = this;
      var g = getGlobalModule();
      if (!g || typeof g.startTextEdit !== 'function') {
        self.useSysKb = false;
        return;
      }
      self.closeSysKeyboard();
      var generation = self.sessionGeneration;
      // startTextEdit 的默认 config，JSON.stringify 传给 native
      self.sysKbUuid = g.startTextEdit(JSON.stringify({
        text: self.content || '',
        placeholder: self.sessionPlaceholder || '请输入内容',
        placeholderColor: '#8C9AB4',
        autofocus: true,
        maxlength: -1,
        showCursor: true,
        cursorColor: '#9DF2DA',
        cursorSize: 3,
        confirmButtonDisabledOnTextEmpty: false,
        inputType: 'ZhCNPreferred',
        multiLinesEditVisible: true,
        capsLockSwitchOn: false,
        enterButtonText: '确认',
      }));
      // handler 里 uuid 比对，确认后 off + closeTextEdit
      self._sysKbHandler = function(uuid, jsonData) {
        if (uuid !== self.sysKbUuid || generation !== self.sessionGeneration || self._sessionSettled) return;
        // 先注销，防止任何重复触发
        try { g.textEditFinished.off(self._sysKbHandler); } catch(e) {}
        self._sysKbHandler = null;
        try {
          var result = JSON.parse(jsonData);
          if (result.editConfirmed) {
            self.content = result.text !== undefined ? result.text : self.content;
            self.cursorIdx = (self.content || '').length;
          }
        } catch(e) {}
        try { g.closeTextEdit && g.closeTextEdit(self.sysKbUuid); } catch(e) {}
        self.sysKbUuid = '';
        // 回传结果并关闭页面（悬浮模式只 emit，由宿主隐藏弹层）
        self.emitKeyboardResult(self.content, false);
        if (!self.floating) self.finishKeyboardPage();
      };
      if (g.textEditFinished && typeof g.textEditFinished.on === 'function') {
        g.textEditFinished.on(self._sysKbHandler);
      }
    },

    closeSysKeyboard() {
      var g = getGlobalModule();
      if (!g) return;
      if (this._sysKbHandler && g.textEditFinished && g.textEditFinished.off) {
        try { g.textEditFinished.off(this._sysKbHandler); } catch(e) {}
        this._sysKbHandler = null;
      }
      if (typeof g.closeTextEdit === 'function' && this.sysKbUuid) {
        try { g.closeTextEdit(this.sysKbUuid); } catch(e) {}
        this.sysKbUuid = '';
      }
    },

    execCmd(cmd) {
      if (!this.shell || !this.shell.exec) return '';
      var res = this.shell.exec(cmd);
      if (res && typeof res === 'object' && typeof res.output === 'string') {
        return res.output;
      }
      return res ? String(res) : '';
    },

    handlePinyinInput(char) {
      if (this.selectionActive) this.exitSelectionMode();
      // 空数组重复赋值也是响应式写，会触发整页重渲染；有内容才清
      if (this.predictionList.length) this.predictionList = [];
      char = char.toLowerCase();
      // RimeIme 就绪：每次按键一次原生调用（持久会话），不再循环 spell.search
      if (this.rimeEngineState === 'ready') {
        if (this.currentLayout === '9') {
          var digit = this.charToT9Digit(char);
          // T9 乐观预览：composition 就是数字串，按键瞬间本地拼给用户看，
          // worker 追平后由真实 composition 按 kc 无缝接管——连击时拼音串
          // 实时增长，不再跟着候选一起「卡一会再追上来」
          var base = this.t9Optimistic !== null ? this.t9Optimistic
            : (this.pinyinBuffer || '').replace(/[^0-9]/g, '');
          this.t9Optimistic = base + digit;
          if (this.processRimeKey(digit.charCodeAt(0), 0, digit)) return;
          this.t9Optimistic = null;   // 投递失败：回退真实态
        } else if (char && char.length === 1) {
          if (this.processRimeKey(char.charCodeAt(0), 0, char)) return;
        }
      }
      // 兜底：RimeIme 不可用或按键处理失败时保持原有本地候选逻辑
      if (this.currentLayout === '9') {
        var digitFallback = this.charToT9Digit(char);
        this.pinyinBuffer += digitFallback;
        this.updateCandidates();
        return;
      }
      if (this.isFilterOn) {
        if (this.pinyinBuffer.length > 0 && this.pinyinBuffer.slice(-1) === char) {
          if (!['a','e','i','o','u','n','g'].includes(char)) return;
        }
      }
      this.pinyinBuffer += char;
      this.updateCandidates();
    },

    normalizePinyinInput(input, allowDigits) {
      if (!input) return '';
      var out = '';
      for (var i = 0; i < input.length; i++) {
        var c = input[i];
        var code = c.charCodeAt(0);
        if (code >= 65 && code <= 90) out += String.fromCharCode(code + 32);
        else if (code >= 97 && code <= 122) out += c;
        else if (allowDigits && code >= 48 && code <= 57) out += c;
      }
      return out;
    },
    derivePinyinInitials(pinyin, word) {
      var normalized = this.normalizePinyinInput(pinyin, false);
      if (!normalized || !word) return '';
      var segResults = this.segPinyinFull(normalized);
      var best = null;
      var bestScore = -1;
      for (var i = 0; i < segResults.length; i++) {
        var result = segResults[i];
        if (!result.complete || !result.segs || result.segs.length !== word.length) continue;
        var score = this.scoreSeg(result);
        if (score > bestScore) {
          best = result.segs;
          bestScore = score;
        }
      }
      if (!best) return '';
      var initials = '';
      for (var j = 0; j < best.length; j++) initials += best[j].slice(0, 1);
      return initials;
    },
    normalizeUserWordDict(rawList) {
      var list = Array.isArray(rawList) ? rawList : [];
      var normalized = [];
      var seen = {};
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        var word = typeof item.word === 'string' ? item.word : '';
        var pinyin = this.normalizePinyinInput(item.pinyin, true);
        var initials = this.normalizePinyinInput(item.initials, true);
        if (!word || !pinyin) continue;
        var isT9 = /^\d+$/.test(pinyin);
        if (!isT9) initials = this.derivePinyinInitials(pinyin, word) || initials;
        if (!initials) initials = pinyin.slice(0, 1);
        var key = word + '\u0000' + pinyin;
        if (seen[key]) continue;
        seen[key] = true;
        normalized.push({
          word: word,
          pinyin: pinyin,
          initials: initials,
          t9: isT9 ? pinyin : this.convertToT9Key(pinyin),
          t9Initials: isT9 ? initials : this.convertToT9Key(initials)
        });
      }
      return normalized;
    },
    convertToT9Key(input) {
      var normalized = this.normalizePinyinInput(input, false);
      var out = '';
      for (var i = 0; i < normalized.length; i++) {
        out += this.charToT9Digit(normalized[i]);
      }
      return out;
    },
    clearCompositionSession() {
      this.composingOriginalBuffer = "";
      this.composingCommittedText = "";
      this.composingSegments = [];
    },
    appendCompositionSegment(word, consumedKey, originalBuffer) {
      if (!word || !consumedKey) return;
      if (!this.composingOriginalBuffer) {
        this.composingOriginalBuffer = originalBuffer || consumedKey;
      }
      this.composingCommittedText += word;
      this.composingSegments.push({
        word: word,
        pinyin: consumedKey
      });
    },
    finalizeCompositionSession() {
      if (!this.composingSegments || this.composingSegments.length === 0) {
        this.clearCompositionSession();
        return;
      }
      var isT9 = this.currentLayout === '9';
      var fullWord = this.composingCommittedText;
      var fullPinyin = '';
      var initials = '';
      for (var i = 0; i < this.composingSegments.length; i++) {
        var seg = this.composingSegments[i];
        var pinyin = this.normalizePinyinInput(seg && seg.pinyin, isT9);
        if (!pinyin) continue;
        fullPinyin += pinyin;
        initials += pinyin.slice(0, 1);
      }
      if (!isT9) initials = this.derivePinyinInitials(fullPinyin, fullWord) || initials;
      if (fullWord && fullWord.length >= 1 && fullWord.length <= 6 && fullPinyin.length >= 1) {
        this.recordUserWord(fullWord, fullPinyin, initials);
      }
      this.clearCompositionSession();
    },
    scheduleUserWordDictSave() {
      var self = this;
      if (self.userWordDictSaveTimer) clearTimeout(self.userWordDictSaveTimer);
      self.userWordDictSaveTimer = setTimeout(function() {
        try {
          if (self.Dbase && typeof self.Dbase.write === 'function') {
            self.Dbase.write('tools_keyboard_user_dict', self.userWordDict);
          }
        } catch(e) {}
      }, 1000);
    },
    recordUserWord(word, pinyin, initials) {
      var isT9 = /^\d+$/.test(pinyin || '');
      var normalizedPinyin = this.normalizePinyinInput(pinyin, isT9);
      var normalizedInitials = this.normalizePinyinInput(initials, isT9);
      if (!word || normalizedPinyin.length < 1) return;
      if (!normalizedInitials) normalizedInitials = normalizedPinyin.slice(0, 1);
      var existing = null;
      for (var i = 0; i < this.userWordDict.length; i++) {
        var item = this.userWordDict[i];
        if (item.word === word && item.pinyin === normalizedPinyin) {
          existing = item;
          break;
        }
      }
      if (existing) {
        existing.initials = normalizedInitials;
        existing.t9 = isT9 ? normalizedPinyin : this.convertToT9Key(normalizedPinyin);
        existing.t9Initials = isT9 ? normalizedInitials : this.convertToT9Key(normalizedInitials);
      } else {
        this.userWordDict.unshift({
          word: word,
          pinyin: normalizedPinyin,
          initials: normalizedInitials,
          t9: isT9 ? normalizedPinyin : this.convertToT9Key(normalizedPinyin),
          t9Initials: isT9 ? normalizedInitials : this.convertToT9Key(normalizedInitials)
        });
        if (this.userWordDict.length > 500) {
          this.userWordDict = this.userWordDict.slice(0, 500);
        }
      }
      this.rebuildUserWordIndexes();
      this.scheduleUserWordDictSave();
    },
    buildUserCandidates(buffer) {
      var query = this.normalizePinyinInput(buffer, this.currentLayout === '9');
      if (!query) return [];
      var resultMap = {};
      for (var i = 0; i < this.userWordDict.length; i++) {
        var item = this.userWordDict[i];
        var keys = this.currentLayout === '9'
          ? [
              { value: item.t9, type: 'full' },
              { value: item.t9Initials, type: 'initials' }
            ]
          : [
              { value: item.pinyin, type: 'full' },
              { value: item.initials, type: 'initials' }
            ];
        for (var j = 0; j < keys.length; j++) {
          var keyInfo = keys[j];
          var keyValue = keyInfo.value || '';
          if (keyInfo.type === 'initials' && item.word.length > 1 && keyValue.length < 2) continue;
          var isMatch = false;
          var matchLength = 0;
          var isExact = keyValue === query;
          var isPrefix = keyValue.indexOf(query) === 0;
          if (isPrefix && !isExact && item.word.length > 1 && query.length < 2) continue;
          if (keyValue.indexOf(query) === 0) {
            isMatch = true;
            matchLength = query.length;
          } else if (keyValue.length >= 2 && query.indexOf(keyValue) === 0) {
            isMatch = true;
            matchLength = keyValue.length;
          }
          if (!keyValue || !isMatch) continue;
          var rank = 0;
          var baseRank = 0;
          if (keyValue === query) {
            baseRank = query.length * 100 + 50;
          } else if (query.indexOf(keyValue) === 0) {
            baseRank = keyValue.length * 100 + 40;
          } else if (keyValue.indexOf(query) === 0) {
            baseRank = query.length * 100 + 30;
          }
          if (keyInfo.type === 'full') baseRank += 20;
          
          var freqMultiplier = isExact ? 10 : 2;
          var freqScore = Math.min(isExact ? 200 : 40, (this.userWordFreq[item.word] || 0) * freqMultiplier);
          rank = baseRank + freqScore;
          
          var prev = resultMap[item.word];
          if (!prev || rank > prev.rank) {
            resultMap[item.word] = {
              word: item.word,
              source: 'user',
              matchType: keyInfo.type,
              consumeLength: matchLength,
              order: i,
              rank: rank
            };
          }
        }
      }
      var list = [];
      for (var word in resultMap) {
        list.push(resultMap[word]);
      }
      list.sort((a, b) => {
        if (a.rank !== b.rank) return b.rank - a.rank;
        return a.order - b.order;
      });
      return list.slice(0, 30);
    },
    charCands(py) {
      var txt = PY_TABLE[py];
      if (!txt) return [];
      var out = [];
      for (var i = 0; i < txt.length; i++) {
        out.push({ text: txt[i], weight: 200 - i * 4 });
      }
      return out;
    },
    buildCombos(pys) {
      // 逐字组合：每音节取前 3 字做笛卡尔积
      var lists = [];
      for (var i = 0; i < pys.length; i++) {
        var cc = this.charCands(pys[i]).slice(0, 3);
        if (!cc.length) return [];
        lists.push(cc.map(function (c) { return c.text; }));
      }
      var results = [];
      var build = function (depth, cur) {
        if (depth === lists.length) { results.push(cur); return; }
        for (var i = 0; i < lists[depth].length; i++) {
          build(depth + 1, cur + lists[depth][i]);
        }
      };
      build(0, '');
      return results;
    },
    buildSystemCandidates(buffer) {
      if (!this.spell) return [];
      var query = this.normalizePinyinInput(buffer, this.currentLayout === '9');
      if (!query) return [];
      var searchFunc = this.currentLayout === '9' ? this.spell.searchT9.bind(this.spell) : this.spell.search.bind(this.spell);
      
      var list = [];
      var seenSystem = {};
      
      for (var len = query.length; len >= 1; len--) {
        var partial = query.slice(0, len);
        var partialList = searchFunc(partial);
        if (!partialList || partialList.length === 0) continue;
        
        var limit = len === query.length ? partialList.length : Math.min(15, partialList.length);
        
        for (var i = 0; i < limit; i++) {
          var word = partialList[i];
          if (seenSystem[word]) continue;
          seenSystem[word] = true;
          
          var freq = this.userWordFreq[word] || 0;
          var lengthScore = len * 100;
          var orderScore = Math.max(0, 30 - i);
          var freqScore = Math.min(200, freq * 5);
          
          var rank = lengthScore + orderScore + freqScore;
          
          list.push({
            word: word,
            source: 'system',
            order: list.length,
            rank: rank,
            consumeLength: len
          });
        }
      }
      
      list.sort((a, b) => b.rank - a.rank);
      return list.slice(0, 60);
    },
    genCandidatesLocal(pys) {
      // 本地候选：native 全拼词 + 单字 + 逐字组合 + 用户词（参考 ime.js genCandidates）
      var joined = pys.join('');
      var results = [];
      var seenTxt = {};
      var i, w, item;
      // 1) native 全拼词（WD2 替代）
      if (this.spell && this.spell.search) {
        var sysList = this.spell.search(joined);
        if (sysList && sysList.length) {
          var take = Math.min(sysList.length, 20);
          for (i = 0; i < take; i++) {
            w = sysList[i];
            if (!w || seenTxt[w]) continue;
            seenTxt[w] = true;
            var sysFreqScore = Math.min(200, (this.userWordFreq[w] || 0) * 10);
            results.push({ word: w, rank: 420 - i + sysFreqScore, source: 'system', matchType: 'full' });
          }
        }
      }
      // 2) 用户词（全拼精确）
      for (i = 0; i < this.userWordDict.length; i++) {
        item = this.userWordDict[i];
        if (!item || item.pinyin !== joined) continue;
        if (seenTxt[item.word]) continue;
        seenTxt[item.word] = true;
        var freqScore = Math.min(500, (this.userWordFreq[item.word] || 0) * 10);
        results.push({ word: item.word, rank: 260 + freqScore, source: 'user', matchType: 'full' });
      }
      // 3) 单字
      if (pys.length === 1) {
        var cc = this.charCands(pys[0]);
        for (i = 0; i < cc.length; i++) {
          if (seenTxt[cc[i].text]) continue;
          seenTxt[cc[i].text] = true;
          results.push({ word: cc[i].text, rank: cc[i].weight, source: 'char', matchType: 'char' });
        }
      }
      // 4) 逐字组合（2~4 音节）
      if (pys.length >= 2 && pys.length <= 4) {
        var combos = this.buildCombos(pys);
        for (i = 0; i < combos.length; i++) {
          if (seenTxt[combos[i]]) continue;
          seenTxt[combos[i]] = true;
          results.push({ word: combos[i], rank: 70 - i * 2, source: 'combo', matchType: 'combo' });
        }
      }
      results.sort(function (a, b) { return b.rank - a.rank; });
      return results.slice(0, 24);
    },
    expandAbbrevLight(raw) {
      // 简拼/混合展开（参考 ime.js expandAbbrev + mixedAbbrevExpand，精简控制调用次数）
      var out = [];
      var seenKey = {};
      var n = raw.length;
      if (n < 2 || n > 12) return out;
      var vkeys = [];
      for (var k in PY_TABLE) { if (Object.prototype.hasOwnProperty.call(PY_TABLE, k)) vkeys.push(k); }
      var matchesFor = function (part) {
        var m = [];
        for (var vi = 0; vi < vkeys.length; vi++) {
          if (vkeys[vi].indexOf(part) === 0) m.push(vkeys[vi]);
        }
        m.sort(function (a, b) { return PY_TABLE[b].length - PY_TABLE[a].length; });
        return m.slice(0, 8);
      };
      var emit = function (pys, weight) {
        var key = pys.join('|');
        if (seenKey[key]) return;
        seenKey[key] = true;
        out.push({ pys: pys, weight: weight });
      };

      // A) 混合输入：前缀简拼 + 完整拼音后缀（对应 ime.js mixedAbbrevExpand，仅取最长后缀）
      var bestSuffix = "";
      var bestPrefix = "";
      for (var i = 0; i < n; i++) {
        var maxJ = Math.min(i + 6, n);
        for (var j = i + 1; j <= maxJ; j++) {
          var sub = raw.slice(i, j);
          if (!VALID_PINYIN[sub]) continue;
          var prefix = raw.slice(0, i);
          if (!prefix.length || !this.isAllPrefixes(prefix)) continue;
          if (sub.length > bestSuffix.length) {
            bestSuffix = sub;
            bestPrefix = prefix;
          }
        }
      }
      if (bestSuffix) {
        var perPos = [];
        for (var p = 0; p < bestPrefix.length; p++) {
          perPos.push(matchesFor(bestPrefix[p]));
        }
        perPos.push([bestSuffix]);
        var combos = [''];
        for (var c = 0; c < perPos.length; c++) {
          var next = [];
          for (var ri = 0; ri < combos.length; ri++) {
            for (var mi = 0; mi < perPos[c].length; mi++) {
              next.push(combos[ri] + perPos[c][mi]);
              if (next.length > 60) break;
            }
            if (next.length > 60) break;
          }
          combos = next.slice(0, 60);
        }
        for (var ci = 0; ci < Math.min(combos.length, 24); ci++) {
          var fullStr = combos[ci];
          var segs = this.segPinyinFull(fullStr);
          for (var si = 0; si < Math.min(segs.length, 2); si++) {
            var sr = segs[si];
            if (sr.complete && sr.segs.length === perPos.length) emit(sr.segs, this.scoreSeg(sr) + 120);
          }
        }
      }

      // B) 纯简拼：每个字符是一个音节的声母/前缀
      if (out.length === 0 && this.isAllPrefixes(raw)) {
        var parts = [];
        for (var ch = 0; ch < n; ch++) parts.push(raw[ch]);
        var perPos2 = [];
        for (var pp = 0; pp < parts.length; pp++) {
          perPos2.push(matchesFor(parts[pp]));
        }
        var combos2 = [''];
        for (var c2 = 0; c2 < perPos2.length; c2++) {
          var next2 = [];
          for (var ri2 = 0; ri2 < combos2.length; ri2++) {
            for (var mi2 = 0; mi2 < perPos2[c2].length; mi2++) {
              next2.push(combos2[ri2] + perPos2[c2][mi2]);
              if (next2.length > 100) break;
            }
            if (next2.length > 100) break;
          }
          combos2 = next2.slice(0, 100);
        }
        for (var ci2 = 0; ci2 < Math.min(combos2.length, 40); ci2++) {
          var fullStr2 = combos2[ci2];
          var segs2 = this.segPinyinFull(fullStr2);
          for (var si2 = 0; si2 < Math.min(segs2.length, 2); si2++) {
            var sr2 = segs2[si2];
            if (sr2.complete && sr2.segs.length === parts.length) {
              emit(sr2.segs, Math.floor(this.scoreSeg(sr2) / parts.length) + 50);
            }
          }
        }
      }

      out.sort(function (a, b) { return b.weight - a.weight; });
      return out.slice(0, 24);
    },
    isAllPrefixes(str) {
      // 与 ime.js 一致：逐字符判断，每个字母都是合法声母/前缀（简拼判断）
      if (!str) return false;
      for (var i = 0; i < str.length; i++) {
        if (!PY_PREFIXES[str[i]]) return false;
      }
      return true;
    },
    segPinyinFull(pystr) {
      // DP 切分（参考 spell/ime.js），返回 {segs, tail, complete}
      var n = pystr.length;
      var dp = new Array(n + 1);
      dp[0] = [[]];
      for (var i = 0; i < n; i++) {
        if (!dp[i]) continue;
        var maxJ = Math.min(i + 6, n);
        for (var j = i + 1; j <= maxJ; j++) {
          var sub = pystr.slice(i, j);
          if (!VALID_PINYIN[sub]) continue;
          if (!dp[j]) dp[j] = [];
          for (var k = 0; k < dp[i].length && dp[j].length < 80; k++) {
            dp[j].push(dp[i][k].concat([sub]));
          }
        }
      }
      var results = [];
      if (dp[n]) {
        for (var k = 0; k < dp[n].length; k++) {
          results.push({ segs: dp[n][k], tail: '', complete: true });
        }
      }
      // 尾部不完整音节（tail 是某拼音的前缀，含完整拼音，如 "ha"→可预测 "hao"）
      for (var t = n - 1; t >= 0 && results.length < 60; t--) {
        if (!dp[t]) continue;
        var tail = pystr.slice(t);
        if (tail.length > 0 && PY_PREFIXES[tail]) {
          for (var k = 0; k < dp[t].length && results.length < 60; k++) {
            results.push({ segs: dp[t][k], tail: tail, complete: false });
          }
        }
      }
      return results;
    },
    scoreSeg(sr) {
      // 与 ime.js 一致：完整 +200；每音节按常用字数量 min(PY[py].length, 20)；音节数 *5；不完整按尾部扣分
      var score = 0;
      if (sr.complete) score += 200;
      for (var i = 0; i < sr.segs.length; i++) {
        var py = sr.segs[i];
        var pyLen = (PY_TABLE[py] || '').length;
        score += Math.min(pyLen, 20);
        if (py.length === 1) score += 4; // 单字母音节（简拼）略加分
      }
      score += sr.segs.length * 5;
      if (sr.tail) score -= 30 + sr.tail.length * 2;
      return score;
    },
    updateCandidates() {
      if (!this.pinyinBuffer) { this.candidateList = []; return; }
      // 候选缓存：相同输入直接复用上次结果。缓存条目只读共享（candidateList
      // 从不原地修改），词典变化时由 rebuildUserWordIndexes 整体作废。
      var cacheKey = this.currentLayout === '9' ? '9:' + this.pinyinBuffer : this.pinyinBuffer.toLowerCase();
      var cached = this.getCandidateCache(cacheKey);
      if (cached) { this.candidateList = cached; return; }
      if (this.currentLayout === '9') {
        // 九键：rime 已接管时系统候选由异步 search 推送（避免同步 create_session 卡死）
        // rime 未就绪时才走同步 searchT9 兜底
        var mergedOld = [];
        var seenOld = {};
        var userOld = this.buildUserCandidates(this.pinyinBuffer);
        var systemOld = [];
        if (!(this.rimeEngineState === 'ready' && this.rimeSessionId)) {
          systemOld = this.buildSystemCandidates(this.pinyinBuffer);
        }
        var allOld = userOld.concat(systemOld);
        allOld.sort(function (a, b) { return b.rank - a.rank; });
        for (var oi = 0; oi < allOld.length; oi++) {
          var oiItem = allOld[oi];
          if (!oiItem || seenOld[oiItem.word]) continue;
          seenOld[oiItem.word] = true;
          mergedOld.push(oiItem);
        }
        this.setCandidateCache(cacheKey, mergedOld);
        this.candidateList = mergedOld;
        return;
      }

      // 26 键：拼音切分 + 单字/组合/简拼（移植 spell/ime.js）
      var merged = [];
      var mergedByWord = {};
      var raw = this.pinyinBuffer.toLowerCase();
      var self = this;
      var pushCands = function (cands, extra) {
        var offset = (extra && extra.rankOffset) ? extra.rankOffset : 0;
        for (var i = 0; i < cands.length; i++) {
          var c = cands[i];
          if (!c || !c.word) continue;
          var copy = {
            word: c.word,
            source: c.source || 'sys',
            rank: c.rank + offset,
            consumeLength: extra && extra.consumeLength ? extra.consumeLength : (c.consumeLength || raw.length)
          };
          if (extra && extra.matchType) copy.matchType = extra.matchType;
          var prev = mergedByWord[copy.word];
          if (!prev || copy.rank > prev.rank) mergedByWord[copy.word] = copy;
        }
      };

      // 1) 用户候选（简拼/全拼前缀）
      var userCandidates = this.buildUserCandidates(raw);
      pushCands(userCandidates);

      // 2) 拼音切分候选
      var segResults = this.segPinyinFull(raw);
      segResults.sort(function (a, b) { return self.scoreSeg(b) - self.scoreSeg(a); });
      var segLimit = Math.min(segResults.length, 6);
      var hasCompleteSeg = false;
      for (var sri = 0; sri < segLimit; sri++) {
        var sr = segResults[sri];
        if (!sr.segs || !sr.segs.length) continue;
        if (sr.complete) hasCompleteSeg = true;
        var consumeLen = 0;
        for (var si = 0; si < sr.segs.length; si++) consumeLen += sr.segs[si].length;
        var cands = this.genCandidatesLocal(sr.segs);
        pushCands(cands, { consumeLength: consumeLen });
      }

      // 2.5) 不完整尾部：提示字 + 多字预测（对应 ime.js sr.tail 逻辑）
      //      单字母如 "w" 时给出以 w 开头的提示字；"niha" 时预测 "ha"→"hao" 出 "你好"
      for (var sri2 = 0; sri2 < segLimit; sri2++) {
        var sr2 = segResults[sri2];
        if (!sr2 || !sr2.tail) continue;
        var hintSeen = {};
        var extMatches = [];
        for (var kk in PY_TABLE) {
          if (!Object.prototype.hasOwnProperty.call(PY_TABLE, kk)) continue;
          if (kk.indexOf(sr2.tail) === 0 && kk !== sr2.tail) {
            var firstCh = PY_TABLE[kk][0];
            if (!hintSeen[firstCh] && !mergedByWord[firstCh]) {
              hintSeen[firstCh] = true;
              pushCands([{ word: firstCh, source: 'hint', rank: 15 }], { consumeLength: raw.length });
            }
            extMatches.push(kk);
          }
        }
        // 多字预测：tail 补全为更长拼音，生成后续词
        if (sr2.segs && sr2.segs.length > 0 && extMatches.length > 0) {
          extMatches.sort(function (a, b) { return PY_TABLE[b].length - PY_TABLE[a].length; });
          var extLimit = Math.min(extMatches.length, 5);
          for (var ei3 = 0; ei3 < extLimit; ei3++) {
            var extSegs = sr2.segs.concat([extMatches[ei3]]);
            var pcands = this.genCandidatesLocal(extSegs);
            var cLen = 0;
            for (var pi3 = 0; pi3 < extSegs.length; pi3++) cLen += extSegs[pi3].length;
            for (var pi4 = 0; pi4 < Math.min(pcands.length, 3); pi4++) {
              var pc = pcands[pi4];
              pushCands([{
                word: pc.word,
                source: 'predict',
                rank: pc.rank - 50
              }], { consumeLength: cLen });
            }
          }
        }
      }

      // 3) 无完整切分时做简拼/混合展开
      if (!hasCompleteSeg && raw.length >= 2 && this.isAllPrefixes(raw)) {
        var expanded = this.expandAbbrevLight(raw);
        for (var ei = 0; ei < Math.min(expanded.length, 24); ei++) {
          var ep = expanded[ei];
          var consumeLen2 = 0;
          for (var ei2 = 0; ei2 < ep.pys.length; ei2++) consumeLen2 += ep.pys[ei2].length;
          var ec = this.genCandidatesLocal(ep.pys);
          // 展开权重（混合分支 ~350 / 纯简拼分支 ~120）转成 rank 偏移，
          // 避免 B 分支的低质组合（如 "你和啊哦"）与 A 分支好词并列
          var rankOffset = Math.floor(ep.weight / 2);
          pushCands(ec, { consumeLength: consumeLen2, matchType: 'abbrev', rankOffset: rankOffset });
        }
      }

      for (var mergedWord in mergedByWord) {
        merged.push(mergedByWord[mergedWord]);
      }
      merged.sort(function (a, b) { return b.rank - a.rank; });
      var finalList = merged.slice(0, 30);
      this.setCandidateCache(cacheKey, finalList);
      this.candidateList = finalList;
    },
    recordCandidatePerf(inputLength, candidateCount, startedAt, cacheHit, kind) {
      // v2.0.44：kind 标记记录来源——缺省=本地路径（旧格式不带字段），
      // 'rime'=异步回推延迟、'rime+stall'/'rime+degrade'=看门狗失速事件，
      // 真机拉 tools_keyboard_perf 即可还原 Rime 路径健康度（此前为盲区）
      var rec = {
          inputLength: Math.max(0, Number(inputLength) || 0),
          candidateCount: Math.max(0, Number(candidateCount) || 0),
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0,
          cacheHit: cacheHit === true,
          nativeCalls: Math.max(0, Number(this._candidateNativeCalls) || 0)
      };
      if (kind) rec.kind = String(kind);
      this.candidatePerfBuffer.push(rec);
      if (this.candidatePerfBuffer.length > 24) this.candidatePerfBuffer = this.candidatePerfBuffer.slice(-24);
      if (this.candidatePerfTimer) return;
      var self = this;
      this.candidatePerfTimer = setTimeout(function () {
        self.candidatePerfTimer = null;
        self.flushCandidatePerf();
      }, 3000);
    },

    charToT9Digit(c) {
      if (['a','b','c'].includes(c)) return '2'; if (['d','e','f'].includes(c)) return '3';
      if (['g','h','i'].includes(c)) return '4'; if (['j','k','l'].includes(c)) return '5';
      if (['m','n','o'].includes(c)) return '6'; if (['p','q','r','s'].includes(c)) return '7';
      if (['t','u','v'].includes(c)) return '8'; if (['w','x','y','z'].includes(c)) return '9'; return '0';
    },

    handleCNBackspace() {
      // 用乐观显示值判空：追赶期 pinyinBuffer 还停在旧帧，第一键后立刻按
      // 退格会误判「无组合串」而删掉正文
      var displayBuf = this.t9Optimistic !== null ? this.t9Optimistic : this.pinyinBuffer;
      if (displayBuf.length > 0) {
        if (this.rimeEngineState === 'ready') {
          // v2.0.44：投递失败（桥接/降级期）落到本地删一位，退格永不丢
          if (this.processRimeKey(0xff08, 0)) {
            // T9 backspace 在 preedit 非空时就是删末位，乐观值同步回退
            if (this.t9Optimistic !== null) this.t9Optimistic = this.t9Optimistic.slice(0, -1);
            return;
          }
          this.t9Optimistic = null;
        }
        if (this.composingSegments.length > 0) this.clearCompositionSession();
        this.pinyinBuffer = this.pinyinBuffer.slice(0, -1);
        this.updateCandidates();
      } else { this.deleteLogic(); }
    },

    estimateSystemConsumeLength(word, buffer) { return buffer ? buffer.length : 0; },
    resolveCandidateConsumeLength(candidate, buffer) {
      if (!candidate || !buffer) return 0;
      if (candidate.consumeLength) return candidate.consumeLength;
      if (candidate.source === 'system') {
        return this.estimateSystemConsumeLength(candidate.word, buffer);
      }
      return buffer.length;
    },
    selectCandidate(candidate) {
      if (!candidate) return;
      var item = typeof candidate === 'string' ? { word: candidate, source: 'system' } : candidate;
      var word = item.word;
      if (item.prediction === true) {
        this.insertLogic(word);
        this.recordWordFrequency(word);
        this.predictionList = this.buildNextWordPredictions(word);
        return;
      }
      // RimeIme 候选：直接走持久会话的 selectCandidate（一次原生调用）
      if (word && this.rimeSessionId && item.source === 'rime') {
        var generation = this.sessionGeneration;
        try {
          var st = this.rime.selectCandidate(this.rimeSessionId, Number(item.rimeIndex || 0));
          // 异步模式：返回空对象，真实结果经 onRimeStatePush 回调推送
          if (st && st.async === true) return;
          this.applyRimeState(st || {}, generation);
        } catch(e) { this.rimeErrorCategory = 'candidate_failed'; }
        return;
      }
      var originalBuffer = this.pinyinBuffer;
      if (!word || !originalBuffer) return;
      var consumeLength = this.resolveCandidateConsumeLength(item, originalBuffer);
      consumeLength = Math.max(1, Math.min(consumeLength, originalBuffer.length));
      var consumedKey = originalBuffer.slice(0, consumeLength);
      var remainingBuffer = originalBuffer.slice(consumeLength);
      this.insertLogic(word);
      this.recordWordFrequency(word);
      this.appendCompositionSegment(word, consumedKey, originalBuffer);
      if (remainingBuffer.length > 0) {
        this.pinyinBuffer = remainingBuffer;
        this.updateCandidates();
      } else {
        this.resetPinyinState(true);
      }
    },
    buildNextWordPredictions(word) {
      var map = {
        '你': ['好', '们', '的'], '你好': ['啊', '，', '！'], '我': ['们', '的', '是'],
        '我们': ['一起', '可以', '去'], '中国': ['人', '的', '文化'], '今天': ['天气', '晚上', '可以'],
        '谢谢': ['你', '大家', '！'], '可以': ['的', '吗', '了'], '好的': ['，', '谢谢', '。']
      };
      var list = [];
      var learned = [];
      var prefix = String(word || '') + '\u0001';
      for (var bigramKey in this.userBigramFreq) {
        if (!Object.prototype.hasOwnProperty.call(this.userBigramFreq, bigramKey) || bigramKey.indexOf(prefix) !== 0) continue;
        learned.push({ word: bigramKey.slice(prefix.length), count: Number(this.userBigramFreq[bigramKey]) || 0 });
      }
      learned.sort(function (a, b) { return b.count - a.count; });
      for (var learnedIdx = 0; learnedIdx < Math.min(learned.length, 5); learnedIdx++) list.push(learned[learnedIdx].word);
      list = list.concat(map[word] || []);
      var out = [];
      var seen = {};
      for (var i = 0; i < list.length && out.length < 8; i++) {
        if (!list[i] || seen[list[i]]) continue;
        seen[list[i]] = true;
        out.push({ word: list[i], prediction: true, rank: 100 - out.length });
      }
      return out;
    },
    recordWordFrequency(word) {
      if (this.inputMode === 'password' || this.inputMode === 'number') return;
      this.userWordFreq[word] = (this.userWordFreq[word] || 0) + 1;
      if (this.lastCommittedWord && word) {
        var bigramKey = this.lastCommittedWord + '\u0001' + word;
        this.userBigramFreq[bigramKey] = (this.userBigramFreq[bigramKey] || 0) + 1;
      }
      this.lastCommittedWord = word || '';
      
      if (this.freqSaveTimer) clearTimeout(this.freqSaveTimer);
      this.freqSaveTimer = setTimeout(() => {
        try {
          let keys = Object.keys(this.userWordFreq);
          if (keys.length > 1000) {
            let entries = keys.map(k => ({w: k, f: this.userWordFreq[k]}));
            entries.sort((a, b) => b.f - a.f);
            entries = entries.slice(0, 800);
            let newFreq = {};
            entries.forEach(e => newFreq[e.w] = e.f);
              this.userWordFreq = newFreq;
          }
          let bigramKeys = Object.keys(this.userBigramFreq);
          if (bigramKeys.length > 400) {
            let bigrams = bigramKeys.map(k => ({ k: k, f: this.userBigramFreq[k] }));
            bigrams.sort((a, b) => b.f - a.f);
            let nextBigrams = {};
            bigrams.slice(0, 300).forEach(e => nextBigrams[e.k] = e.f);
            this.userBigramFreq = nextBigrams;
          }
          if (this.Dbase && typeof this.Dbase.write === 'function') {
            this.Dbase.write('tools_keyboard_user_freq', this.userWordFreq);
            this.Dbase.write('tools_keyboard_bigram_freq', this.userBigramFreq);
          }
        } catch(e) {}
      }, 1000);
    },
    resetPinyinState(shouldLearnCurrentWord) {
      // 只在 rime 侧确有组合串时才发原生清组合：clearComposition 是同步
      // 调用，worker 忙于 T9 重切分时这次锁往返可能等上一键的耗时——
      // 「重输」/空 buffer 场景直接省掉。
      // v2.0.44：桥接期 rime 侧组合已与本地分叉，这次同步调用可能正卡在
      // 失速 worker 的锁上——跳过，会话在组合结束时整体重建
      if (!this._rimeBridgeActive && this._rimeHadComposition && this.rime && this.rimeSessionId) {
        try { this.rime.clearComposition(this.rimeSessionId); } catch(e) {}
      }
      this._rimeHadComposition = false;
      this.t9Optimistic = null;
      this.pinyinBuffer = "";
      this.candidateList = [];
      this.predictionList = [];
      if (shouldLearnCurrentWord === true) this.finalizeCompositionSession();
      else this.clearCompositionSession();
      // 组合已结束：桥接期趁机重建 Rime 会话，下一组合回归 Rime 路径
      this.maybeRimeSessionResync();
    },
    onCandidateTap(event, candidate) {
      var id = 'candidate-' + String(candidate && candidate.rimeIndex !== undefined ? candidate.rimeIndex : '') + '-' + (candidate && candidate.word ? candidate.word : '');
      var self = this;
      this.scheduleClickFallback(id, function () {
        self.selectCandidate(candidate);
      });
    },
    handleCNSpace() {
      var displayBuf = this.t9Optimistic !== null ? this.t9Optimistic : this.pinyinBuffer;
      if (displayBuf.length > 0) {
        // v2.0.44：投递失败（桥接/降级期返回 false）落到本地首候选提交
        if (this.rimeEngineState === 'ready' && this.processRimeKey(0x20, 0)) return;
        if (this.candidates.length > 0) { this.selectCandidate(this.candidates[0]); return; }
      }
      this.insert(' ');
    },
    handleCNEnter() {
      var displayBuf = this.t9Optimistic !== null ? this.t9Optimistic : this.pinyinBuffer;
      if (displayBuf.length > 0) {
        if (this.rimeEngineState === 'ready' && this.processRimeKey(0xff0d, 0)) {
          // rime 提交经异步回推上屏
        } else if (this.candidates.length > 0) {
          this.selectCandidate(this.candidates[0]);
        } else {
          this.insertLogic(this.pinyinBuffer);
          this.pinyinBuffer = "";
          this.clearCompositionSession();
        }
        if (this.rimeEngineState !== 'ready' || this._rimeBridgeActive) this.updateCandidates();
      }
      this.insert('\n');
    },

    switchLayout(id) {
      this.clearPendingClickFallbacks();
      this.clearKeyPress();
      this.resetPinyinState(); this.destroyRimeSession(false); this.exitSelectionMode();
      if (this.currentLayout === 'scan' && id !== 'scan') this.closeScan();
      this.currentLayout = id;
      this.ensureRimeSessionForLayout();
      if (this.inputMode === 'text' && ['cn', '9', 'en'].indexOf(id) >= 0) {
        this.keyboardPreferences.lastTextLayout = id;
        this.persistKeyboardPreferences();
      }
      if (id === 'scan' && this.scanSwitchOn && !this.scanEnabled) {
        if (this.lastScanMethod === SCAN_METHOD_MULTI_LINE) this.startMultiLineScan();
        else this.startWordScan();
      }
    },

    ensureScans() {
      if (this.scans) return this.scans;
      var s = createScans();
      if (!s.available()) {
        this.scanHint = 'global 模块不可用，无法扫词';
        return null;
      }
      var self = this;
      s.on('ocrStart', function () {
        self.scanning = true;
        self.scanHint = '';
      });
      // OCR 原文优先，查词结果只在没拿到原文时兜底
      s.on('ocrResult', function (text) {
        self.scanning = false;
        self.scanText = text;
        self.scanHint = '';
      });
      s.on('wordResult', function (text) {
        self.scanning = false;
        if (!self.scanText) self.scanText = text;
      });
      s.on('error', function (msg) {
        self.scanning = false;
        self.scanHint = '扫描异常: ' + msg;
      });
      this.scans = s;
      return s;
    },

    toggleScan() {
      this.scanSwitchOn = !this.scanSwitchOn;
      if (this.scanSwitchOn) {
        this.startWordScan();
      } else {
        this.closeScan();
      }
    },
    startScanWith(scanMethod) {
      if (!this.scanSwitchOn) {
        this.scanHint = '请先开启扫描';
        return;
      }
      var s = this.ensureScans();
      if (!s) return;
      this.scanText = "";
      this.scanHint = '';
      if (!s.start(scanMethod)) {
        this.scanEnabled = false;
        if (!this.scanHint) this.scanHint = '启用扫词失败';
        return;
      }
      this.scanEnabled = true;
      this.scanning = true;
      this.scanMethodActive = scanMethod;
      this.lastScanMethod = scanMethod;
    },

    startWordScan() { this.startScanWith(SCAN_METHOD_WORD); },
    startMultiLineScan() { this.startScanWith(SCAN_METHOD_MULTI_LINE); },

    closeScan() {
      if (this.scans) this.scans.disable();
      this.scanEnabled = false;
      this.scanning = false;
      this.scanHint = '';
      this.scanMethodActive = null;
    },

    insertScanText() {
      if (!this.scanText) return;
      this.insertLogic(this.scanText);
      this.scanText = "";
    },

    clearScanText() {
      this.scanText = "";
      this.scanHint = '';
    },

    releaseScans() {
      if (!this.scans) return;
      try { this.scans.release(); } catch(e) {}
      this.scans = null;
      this.scanEnabled = false;
      this.scanning = false;
    },

    loadClipboardHistory() {
      try {
        if (this.Dbase) {
          var arr = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(arr)) this.clipboardHistory = arr.slice(0, this.clipMaxHistory);
        }
      } catch(e) {}
    },
    saveClipboardHistory() { try { if (this.Dbase) this.Dbase.write('tools_clipboard_history', this.clipboardHistory); } catch(e) {} },
    scheduleClipboardSave() {
      var self = this;
      if (self.clipboardSaveTimer) clearTimeout(self.clipboardSaveTimer);
      self.clipboardSaveTimer = setTimeout(function() { self.saveClipboardHistory(); }, 200);
    },

    addToClipboardHistory(text) {
      if (!text || text.length === 0) return;
      var idx = this.clipboardHistory.indexOf(text);
      if (idx >= 0) this.clipboardHistory.splice(idx, 1);
      this.clipboardHistory.unshift(text);
      if (this.clipboardHistory.length > this.clipMaxHistory) this.clipboardHistory = this.clipboardHistory.slice(0, this.clipMaxHistory);
      this.scheduleClipboardSave();
    },

    pasteFromHistory(index) { var text = this.clipboardHistory[index]; if (text) this.insertLogic(text); },
    removeClipItem(index) { this.clipboardHistory.splice(index, 1); this.scheduleClipboardSave(); },
    clearClipboardHistory() { this.clipboardHistory = []; this.clipboard = ""; this.scheduleClipboardSave(); },
    clipPreview(text) {
      if (!text) return ''; var preview = text.replace(/\n/g, '↵'); 
      if (preview.length > 60) return preview.substring(0, 60) + '...'; return preview;
    },

    deleteLogic() {
      if (this.selectionActive && this.selectionLength > 0) {
        var r = this.selectionRange; this.content = this.content.slice(0, r[0]) + this.content.slice(r[1]); 
        this.cursorIdx = r[0]; this.exitSelectionMode(); 
      } else { this.backspace(); }
    },
    insertLogic(text) {
      if (!text) return; var startPos = this.cursorIdx;
      if (this.selectionActive && this.selectionLength > 0) {
        var r = this.selectionRange; this.content = this.content.slice(0, r[0]) + this.content.slice(r[1]);
        startPos = r[0]; this.exitSelectionMode(); 
      }
      this.content = this.content.slice(0, startPos) + text + this.content.slice(startPos);
      this.cursorIdx = startPos + text.length;
    },
    insert(char) { this.insertLogic(char); },
    backspace() {
      if (this.cursorIdx > 0) { this.content = this.content.slice(0, this.cursorIdx - 1) + this.content.slice(this.cursorIdx); this.cursorIdx--; }
    },
    clear() { this.content = ""; this.cursorIdx = 0; this.exitSelectionMode(); },
    measureDisplayScroller() {
      try {
        var dom = weex.requireModule('dom');
        var self = this;
        if (dom && dom.getComponentRect) {
          dom.getComponentRect(this.$refs.displayScroller, function (res) {
            if (res && res.result && res.size) {
              self.displayScrollerH = res.size.height;
            }
          });
        }
      } catch (e) { this.displayScrollerH = 0; }
    },
    // 实测每字符宽度（纯比例方案）：同时量「测量行」（20 个半角 '0'）与「整行容器 display-inner」的
    // 物理宽，取比值后乘 display-inner 的已知设计宽（styleLeftWidth - 左右 margin 20px），即得设计坐标下的
    // 单字符宽度。两元素同一坐标系量取，比值自动消掉单位，不依赖 960/screenWidth 等任何缩放假设。
    // font 16px monospace 下所有半角字符等宽，中文仍按 isWideChar 2 单位（逻辑不变）。
    measureCharWidth() {
      var self = this;
      try {
        var dom = weex.requireModule('dom');
        if (dom && dom.getComponentRect && this.$refs.charMeasureLine && this.$refs.displayInner) {
          var got = 0, lineW = 0, innerW = 0;
          var done = function () {
            if (got >= 2 && lineW > 0 && innerW > 0) {
              var slw = (self.keyboardLayout && self.keyboardLayout.styleLeftWidth) || 260;
              var innerDesignW = Math.max(1, slw - 20); // display-screen margin 左右各 10
              self.charWidth = (lineW / innerW) * innerDesignW / 20;
            }
          };
          dom.getComponentRect(this.$refs.charMeasureLine, function (res) {
            got++;
            if (res && res.result && res.size && res.size.width > 0) lineW = res.size.width;
            done();
          });
          dom.getComponentRect(this.$refs.displayInner, function (res) {
            got++;
            if (res && res.result && res.size && res.size.width > 0) innerW = res.size.width;
            done();
          });
        }
      } catch (e) {}
    },
    getCase(char) { return this.isShifted ? char.toUpperCase() : char.toLowerCase(); },
    toggleShift() { this.isShifted = !this.isShifted; },
    toggleSelectionMode() { this.selectionActive = !this.selectionActive; this.selectionAnchor = this.selectionActive ? this.cursorIdx : -1; },
    exitSelectionMode() { this.selectionActive = false; this.selectionAnchor = -1; },
    moveCursor(direction) {
      var len = this.content.length;
      if (direction === 'left') { if (this.cursorIdx > 0) this.cursorIdx--; } else if (direction === 'right') { if (this.cursorIdx < len) this.cursorIdx++; }
      else if (direction === 'start') { this.cursorIdx = 0; } else if (direction === 'end') { this.cursorIdx = len; }
      else if (direction === 'up' || direction === 'down') {
         var columns = Math.max(8, Math.floor((this.keyboardLayout.styleLeftWidth - 32) / (this.charWidth || 12.8)));
         this.cursorIdx = moveCursorByVisualLine(this.content, this.cursorIdx, direction, columns);
      }
    },
    focusEnd() { this.cursorIdx = this.content.length; this.exitSelectionMode(); },
    toggleFilter() { this.isFilterOn = !this.isFilterOn; },
    toggleSymMode() { this.isSymEn = !this.isSymEn; },
    handleGenericInput(item) {
      if (item.type === 'back') this.deleteLogic(); else if (item.type === 'enter') this.insertLogic('\n'); else this.insertLogic(item.val);
    },
    handleEditAction(item) {
      if (item.action !== 'clear' && this.clearConfirmTimer) {
        clearTimeout(this.clearConfirmTimer);
        this.clearConfirmTimer = null;
        this.editRows[0][3].label = 'Clear';
        this.editRows[0][3].highlight = false;
      }
      switch(item.action) {
        case 'select': this.toggleSelectionMode(); break;
        case 'copy': 
          if (this.selectionActive) { var r = this.selectionRange; if(r[0]!==r[1]) { this.clipboard = this.content.substring(r[0], r[1]); this.addToClipboardHistory(this.clipboard); } } 
          else { this.clipboard = this.content; this.addToClipboardHistory(this.clipboard); } break;
        case 'paste': if (this.clipboardHistory.length > 0) { this.insertLogic(this.clipboardHistory[0]); } else if (this.clipboard) { this.insertLogic(this.clipboard); } break;
        case 'clear': 
          if (item.label === 'Clear') {
            item.label = '确认清空';
            item.highlight = true;
            this.clearConfirmTimer = setTimeout(() => {
              item.label = 'Clear';
              item.highlight = false;
              this.clearConfirmTimer = null;
            }, 2000);
          } else {
            this.clear(); 
            item.label = 'Clear';
            item.highlight = false;
            if (this.clearConfirmTimer) { clearTimeout(this.clearConfirmTimer); this.clearConfirmTimer = null; }
          }
          break;
        case 'up': this.moveCursor('up'); break; case 'down': this.moveCursor('down'); break;
        case 'left': this.moveCursor('left'); break; case 'right': this.moveCursor('right'); break;
        case 'enter': this.insertLogic('\n'); break; case 'start': this.moveCursor('start'); break;
        case 'end': this.moveCursor('end'); break; case 'backspace': this.deleteLogic(); break;
        case 'clearLearning':
          if (item.label === '清除学习') {
            item.label = '再次确认';
            var self = this;
            setTimeout(function () { if (item.label === '再次确认') item.label = '清除学习'; }, 1800);
          } else {
            this.clearLocalLearning();
            item.label = '清除学习';
          }
          break;
        case 'sysKeyboard': this.toggleSysKeyboard(); break;
        case 'theme': this.toggleTheme(); break;
        case 'noop': break;
      }
    },

    // 跨应用调用（kbReq）收尾：finish 只会回到本应用桌面（调用发生时本应用原本就在
    // 栈里），调用方应用被压在应用栈下方。am.moveToBack() 把本应用整体下移（仍在
    // 栈中、桌面页保活灵动岛），栈下方调用方回到前台——用户回到发起输入的页面。
    // ★ v1.22.7：不再 require('am')——原生模块名会登记进页面 bundle 模块表，设备 runtime
    //   若未实现该模块，加载页面时直接崩掉黑屏（1.22.6 实测）。改为只走 $falcon.am 全局
    //   通道（$falcon 全应用可达，官方示例 am 即挂在 $falcon.$am / $falcon 下），拿不到
    //   就退回普通 finish。
    finishKeyboardPage() {
      var self = this;
      if (this.getLoadOption('kbReq', '')) {
        try {
          var amApi = null;
          try { if (typeof $falcon !== 'undefined' && $falcon && $falcon.am) amApi = $falcon.am; } catch (e1) {}
          try { if (!amApi && typeof $falcon !== 'undefined' && $falcon && $falcon.$am) amApi = $falcon.$am; } catch (e2) {}
          if (amApi && typeof amApi.moveToBack === 'function') {
            try { amApi.moveToBack(); } catch (e4) {}
            setTimeout(function () {
              try { if (self.$page && typeof self.$page.finish === 'function') self.$page.finish(); } catch (e5) {}
            }, 300);
            return;
          }
          // am 全局通道都没有：退回 $falcon.navTo 应用间跳转把调用方拉回前台
          // （跨应用调用本身就是 navTo 发起的，该通道铁定可用），再关掉本键盘页。
          var caller = this.getLoadOption('kbCaller', '');
          if (caller && typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
            try { $falcon.navTo(caller, {}); } catch (e6) {}
            setTimeout(function () {
              try { if (self.$page && typeof self.$page.finish === 'function') self.$page.finish(); } catch (e7) {}
            }, 300);
            return;
          }
        } catch (e0) {}
      }
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    },

    confirmAndReturn() {
      this.flushCandidatePerf();
      this.closeSysKeyboard();
      this.emitKeyboardResult(this.content, false);
      if (this.floating) return; // emitKeyboardResult 已 $emit('done')，宿主隐藏弹层
      this.finishKeyboardPage();
    },

    cancelAndReturn() {
      this.flushCandidatePerf();
      this.closeSysKeyboard();
      this.emitKeyboardResult('', true);
      if (this.floating) return;
      this.finishKeyboardPage();
    },

    onCharTap(item) {
      if (item.type === 'cursor') {
        this._charTapped = true;
        return;
      }
      if (typeof item.pos !== 'number' || item.pos < 0) return;
      
      this._charTapped = true;
      
      if (this.selectionActive) {
        this.cursorIdx = item.pos;
      } else {
        this.cursorIdx = item.pos;
      }
    },

    onDisplayTap() {
      if (this._charTapped) {
        this._charTapped = false;
        return;
      }
      this.cursorIdx = this.content.length;
      this.exitSelectionMode();
      this.measureDisplayScroller();
    }
  }
}
</script>

<style scoped>
.wrapper {
  background-color: #070B14; background-image: linear-gradient(160deg, #0A1224 0%, #0C2030 55%, #123A45 100%);
  width: 100%;
  height: 100%; 
  flex-direction: row;
}

.left-panel {
  width: 380px; 
  background-color: #070B14;
  flex-direction: column;
}
.t-light-leftpanel { background-color: #EEF4FF; }

.display-screen {
  flex: 1;
  margin: 2px 10px 10px 10px;
  background-color: #070B14;
  border-radius: 10px;
}
.t-light-displayscreen { background-color: #EEF4FF; }

.display-inner {
  padding: 2px 6px;
  flex-direction: column;
  min-height: 100%;
}

.display-line {
  min-height: 22px;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap; /* 允许换行，防止单行超长文本无法显示 */
}

.char-box {
  height: 22px;
  align-items: center;
  justify-content: center;
  min-width: 1px;
  flex-shrink: 0;
}

.char-text {
  color: #E6EEFC;
  font-size: 16px;
  font-family: monospace;
}
.t-light-char-text { color: #1c1c1e; }

.marker-text {
  color: #8C9AB4;
  font-size: 12px;
  padding-left: 4px;
  padding-right: 4px;
}

.bg-select { background-color: #0E5A4E; }
.text-white { color: #F7FAFF; }

.cursor-caret {
  width: 1px;
  height: 18px;
  background-color: #9DF2DA;
  margin-left: 0;
  margin-right: 0;
}

.nav-toolbar { height: 50px; background-color: #070B14; flex-direction: row; padding: 4px; }
.nav-btn { flex: 1; background-color: #1B2745; margin: 2px; border-radius: 14px; justify-content: center; align-items: center; }
.nav-icon { color: #E6EEFC; font-size: 14px; }
.nav-btn-dim { background-color: rgba(35, 36, 40, 0.45); }
.t-light-navtb { background-color: #EEF4FF; }
.t-light-navbtn { background-color: #F7FAFF; }
.t-light-navbtn-dim { background-color: rgba(255, 255, 255, 0.65); }
.t-light-navicon { color: #3a3a3c; }
.nav-btn-dim .nav-icon { color: #8C9AB4; }
.top-bar-container { height: 44px; background-color: #C7D3E6; flex-direction: row; position: relative; }
.dict-download-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.82); justify-content: center; align-items: center; z-index: 500; }
.dict-download-card { width: 460px; padding: 24px; background-color: #121A2E; border-radius: 21px; align-items: center; }
.dict-download-title { color: #E6EEFC; font-size: 18px; font-weight: bold; letter-spacing: 1px;}
.dict-progress-track { margin-top: 16px; width: 400px; height: 10px; border-radius: 10px; background-color: #1B2745; overflow: hidden; }
.dict-progress-fill { height: 10px; border-radius: 10px; background-color: #0E5A4E; }
.dict-download-hint { margin-top: 14px; color: #8C9AB4; font-size: 13px; }
.tabs { flex: 1; flex-direction: row; }
.tab-item { flex: 1; justify-content: center; align-items: center; background-color: #C7D3E6; }
.tab-active { background-color: #F7FAFF; border-radius: 14px; }
.tab-text { color: #3c3c43; font-size: 16px; }
.tab-text-active { color: #000000; font-weight: bold; }
.candidate-box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #C7D3E6; flex-direction: row; align-items: center; z-index: 100; }
.pinyin-preview { padding-left: 10px; padding-right: 10px; background-color: #C7D3E6; height: 100%; justify-content: center; }
.pinyin-text { color: #000000; font-weight: bold; font-size: 16px; }
.candidate-scroll { flex: 1; flex-direction: row; overflow: hidden; align-items: center; padding-left: 5px; height: 100%; }
.candidate-word { height: 44px; padding-left: 14px; padding-right: 14px; background-color: #F7FAFF; border-radius: 18px; margin-right: 4px; justify-content: center; align-items: center; } /* 高度与 .top-bar-container 一致：候选气泡吃满整栏，同 tab-item */
.candidate-text { color: #000000; font-size: 17px; }
.close-candidate { width: 40px; justify-content: center; align-items: center; background-color: #C7D3E6; height: 100%; }
.rime-status-box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 100; flex-direction: row; align-items: center; justify-content: center; background-color: #C7D3E6; }
.rime-status-text { color: #3c3c43; font-size: 14px; }
.rime-retry { margin-left: 12px; padding-left: 12px; padding-right: 12px; height: 28px; border-radius: 18px; align-items: center; justify-content: center; background-color: #0E5A4E; }
.rime-retry-text { color: #9DF2DA; font-size: 13px; }
.close-icon { color: #3c3c43; font-size: 20px; }

/* ========== 核心按键间距重构 ========== */
.keys-container { 
  flex: 1; 
  padding: 1px; /* 搭配 margin:3px，边缘间距将表现为 5px，非常协调 */
  flex-direction: column; 
}

.keyboard-panel { flex: 1; background-color: #C7D3E6; flex-direction: column; padding-left: 4px; }
.keys-area { flex: 1; flex-direction: column; }
.flex-row { 
  flex: 1; 
  flex-direction: row; 
  /* 移除 margin-bottom，间距全权交给按键自身的 margin 控制 */
}
.row-padded { padding-left: 15px; padding-right: 15px; }

.key { 
  flex: 1; 
  background-color: #F7FAFF; 
  border-radius: 14px; 
  margin: 1.5px; 
  justify-content: center; 
  align-items: center; 
}
.key-pressed {
  background-color: #c7c9ce;
  transform: translateY(-2px);
  transition-property: transform;
  transition-duration: 55ms;
  transition-timing-function: ease-out;
}
.key:active, .nav-btn:active, .action-btn:active, .tab-item:active {
  transform: translateY(-2px);
}

.key-wrapper { 
  flex-direction: column; 
  justify-content: flex-start; 
  /* 移除了导致错乱的 padding: 1px */
}

/* 移除 .key-wrapper .key 的覆盖样式，让内部按键直接继承上方 .key 的 margin: 3px */

.w-33 { flex: 1; } .w-20 { flex: 1; } .w-25 { flex: 1; }
.toggle-active { background-color: #0E5A4E; }
.special { background-color: #aeaeb2; }
.special-dark { background-color: #8C9AB4; }
.t-light-special-dark { background-color: #aeaeb2; }
.action { background-color: #0E5A4E; }
.space { flex: 4; }
.key-text { color: #000000; font-size: 18px; }
.special-text { color: #3c3c43; font-size: 14px; }
.action-text { color: #F7FAFF; font-size: 16px; }
.small-text { color: #3c3c43; font-size: 14px; }
.t9-key { flex-direction: column; }
.t9-main { font-size: 16px; color: #000000; font-weight: bold; }
.t9-sub { font-size: 10px; color: #636366; margin-bottom: -2px; }
.edit-key { background-color: #F7FAFF; }
.edit-highlight { background-color: #C7D3E6; }

.action-bar {
  height: 44px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 10px;
  padding-right: 10px;
  background-color: #070B14;
}
.t-light-actionbar { background-color: #EEF4FF; }

.action-bar-spacer { flex: 1; justify-content: center; align-items: center; }
.action-count-text { color: #8C9AB4; font-size: 12px; }

.action-btn {
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
}

.cancel { background-color: transparent; }
.confirm { background-color: transparent; }
.action-btn-text { font-size: 16px; color: #E6EEFC; }
.cancel-text { color: #8C9AB4; }
.confirm-text { color: #9DF2DA; font-weight: bold; }

.candidate-inner {
  flex-direction: row;
  align-items: center;
  padding-left: 5px;
  padding-right: 5px;
  height: 100%;
}

/* ========== 粘贴板样式 ========== */
.clip-area {
  flex-direction: column;
}

.clip-header-row {
  height: 40px;
  min-height: 40px;
  max-height: 40px;
  overflow: hidden; 
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 8px;
  background-color: #e5e5ea;
}

.clip-header-text {
  color: #8C9AB4;
  font-size: 13px;
  height: 20px; 
  flex: 1;
  line-height: 20px;
}

.clip-clear-btn {
  width: 56px;
  flex-shrink: 0;
  padding-left: 10px;
  padding-right: 10px;
  height: 30px; 
  background-color: rgba(255,69,58,0.12);
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.clip-clear-text {
  color: #FF6B61;
  font-size: 11px;
  line-height: 16px;
}

.clip-list-scroll {
  flex: 1;
  padding-left: 6px;
  padding-right: 6px;
  padding-top: 4px;
}

.clip-empty-row {
  height: 80px;
  justify-content: center;
  align-items: center;
}

.clip-empty-text {
  color: #8C9AB4;
  font-size: 14px;
}

.clip-item {
  flex-direction: row;
  align-items: center;
  background-color: #F7FAFF;
  border-radius: 14px;
  margin-bottom: 6px;
  padding-left: 10px;
  padding-right: 4px;
  padding-top: 10px;
  padding-bottom: 10px;
}

.clip-item-left {
  flex: 1;
  flex-direction: row;
  align-items: center;
}

.clip-index-text {
  color: #007aff;
  font-size: 14px;
  font-weight: bold;
  margin-right: 10px;
  width: 24px;
  text-align: center;
}

.clip-item-text {
  flex: 1;
  color: #3c3c43;
  font-size: 14px;
  text-overflow: ellipsis;
}

.clip-item-del {
  width: 28px;
  height: 28px;
  justify-content: center;
  align-items: center;
  border-radius: 18px;
  background-color: rgba(255,69,58,0.12);
  margin-left: 6px;
}

.clip-del-icon {
  color: #FF6B61;
  font-size: 16px;
}

.sys-kb-area {
  flex: 1;
  justify-content: center;
  align-items: center;
  padding: 12px;
  background-color: #070B14;
}
.sys-kb-hint { color: #9DF2DA; font-size: 14px; margin-bottom: 10px; text-align: center; }
.sys-kb-preview { color: #E6EEFC; font-size: 16px; text-align: center; }

/* ========== 扫词样式 ========== */
.scan-area {
  flex-direction: column;
  padding-left: 8px;
  padding-right: 8px;
  padding-top: 6px;
}

.scan-result-scroll {
  flex: 1;
  background-color: #F7FAFF;
  border-radius: 10px;
  padding: 8px;
}

.scan-result-text {
  color: #3c3c43;
  font-size: 16px;
  line-height: 24px;
}

.scan-error-text {
  color: #e5534b;
}

.scan-insert-row {
  flex-direction: row;
  height: 40px;
  min-height: 40px;
  max-height: 40px;
  margin-top: 6px;
  margin-bottom: 6px;
}

.scan-toggle-btn {
  flex: 1;
  margin-right: 6px;
  background-color: #e5e5ea;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.scan-toggle-btn-on {
  background-color: #c8e6c9;
}

.scan-toggle-btn:active {
  background-color: #C7D3E6;
}

.scan-toggle-text {
  color: #3c3c43;
  font-size: 14px;
}

.scan-toggle-btn-on .scan-toggle-text {
  color: #1f9d55;
}

.scan-multiline-btn {
  flex: 1;
  margin-right: 6px;
  background-color: #e0ebf5;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.scan-multiline-btn:active {
  background-color: #d1e2f0;
}

.scan-multiline-text {
  color: #2f6fb0;
  font-size: 14px;
}

.scan-multiline-btn-on {
  background-color: #bcd9f5;
}

.scan-multiline-btn-on .scan-multiline-text {
  color: #1f5fa0;
  font-weight: 600;
}

.scan-insert-btn {
  flex: 1;
  margin-right: 6px;
  background-color: #e0f2e3;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.scan-insert-btn:active {
  background-color: #c8e6c9;
}

.scan-insert-text {
  color: #1f9d55;
  font-size: 14px;
}

.scan-clear-btn {
  width: 80px;
  background-color: #e5e5ea;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.scan-clear-btn:active {
  background-color: #C7D3E6;
}

.scan-clear-text {
  color: #3c3c43;
  font-size: 13px;
}

/* ========== 暗色主题（亮/暗切换） ========== */
.t-dark-panel { background-color: #070B14; }
.t-dark-topbar { background-color: #070B14; }
.t-dark-tab { background-color: #070B14; }
.t-dark-tab-active { background-color: #1B2745; border-radius: 14px; }
.t-dark-tab-text { color: #8C9AB4; }
.t-dark-tab-text-active { color: #9DF2DA; font-weight: bold; }
.t-dark-cand { background-color: #070B14; }
.t-dark-cand-word { background-color: #121A2E; }
.t-dark-cand-text { color: #E6EEFC; }
.t-dark-close { background-color: #121A2E; }
.t-dark-close-icon { color: #8C9AB4; }
.t-dark-rime-text { color: #E6EEFC; }
.t-dark-keys { background-color: #070B14; }
.t-dark { background-color: #1B2745; }
.t-dark-sp { background-color: #121A2E; }
.t-dark-key-text { color: #E6EEFC; }
.t-dark-sp-text { color: #8C9AB4; }
.t-dark-t9-sub { color: #8C9AB4; }
.t-key-pressed-dark { background-color: #35363b; transform: translateY(-2px); transition-property: transform; transition-duration: 55ms; transition-timing-function: ease-out; }
.t-sp-pressed-dark { background-color: #1B2745; transform: translateY(-2px); transition-property: transform; transition-duration: 55ms; transition-timing-function: ease-out; }
.t-dark-action { background-color: #0E5A4E; }
.t-action-pressed-dark { background-color: #003a5e; transform: translateY(-2px); transition-property: transform; transition-duration: 55ms; transition-timing-function: ease-out; }
.t-dark-edit { background-color: #1B2745; }
.t-dark-edit-highlight { background-color: #35363b; }
.t-dark-small-text { color: #E6EEFC; }
.t-dark-clip-head { background-color: #121A2E; }
.t-dark-clip-head-text { color: #8C9AB4; }
.t-dark-clip-item { background-color: #1B2745; }
.t-dark-clip-text { color: #E6EEFC; }
.t-dark-scan-scroll { background-color: #121A2E; }
.t-dark-scan-text { color: #E6EEFC; }
.t-dark-scan-btn { background-color: #1B2745; }
.t-dark-scan-btn-text { color: #E6EEFC; }
.t-dark-scan-text.scan-error-text { color: #FFD9E6; }
.t-dark-scan-btn.scan-multiline-btn-on { background-color: #0E5A4E; }
.t-dark-scan-btn.scan-multiline-btn-on .scan-multiline-text { color: #F7FAFF; font-weight: 600; }

/* 隐藏测量行：absolute + opacity:0 不占布局；若个别端测不到尺寸，改回 opacity:0.01 + relative + height:22px 占位 */
.char-measure-line {
  position: absolute;
  left: 0;
  top: 0;
  font-size: 16px;
  font-family: monospace;
  opacity: 0;
  z-index: -1;
}

/* ===== Ztai 键盘皮肤 v2（纯样式覆盖，触摸/输入逻辑不动） ===== */
.wrapper {
  background-color: #070B14;
  background-image: linear-gradient(150deg, #08101F 0%, #0B1C2A 55%, #10343F 100%);
}
.left-panel {
  background-color: rgba(9, 14, 26, 0.72);
  border-right-width: 1px;
  border-right-color: rgba(157, 242, 218, 0.12);
}
.display-screen {
  background-color: #0A1222;
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.14);
  margin: 8px;
}
.char-text { color: #E6EEFC; }
.cursor-caret { background-color: #2BD4B0; }
.bg-select { background-color: rgba(157, 242, 218, 0.18); border-radius: 6px; }
.action-bar { background-color: transparent; }
.action-btn { border-radius: 15px; height: 30px; padding-left: 16px; padding-right: 16px; }
.action-btn.cancel { background-color: rgba(18, 26, 46, 0.85); border-width: 1px; border-color: rgba(157, 242, 218, 0.22); }
.action-btn.confirm { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
.cancel-text { color: #9DF2DA; }
.confirm-text { color: #06251F; }
.action-btn-text { font-size: 12px; font-weight: bold; letter-spacing: 1px; }
.nav-toolbar { height: 44px; background-color: transparent; padding: 2px 6px; }
.nav-btn { height: 34px; border-radius: 12px; background-color: #14233F; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); margin: 2px; }
.nav-btn-dim { background-color: #101A2E; }
.nav-icon { color: #9DF2DA; font-size: 13px; font-weight: bold; }
.keyboard-panel { background-color: #0A1222; padding-left: 6px; padding-right: 6px; padding-bottom: 4px; }
.top-bar-container { height: 40px; background-color: transparent; }
.tab-item { background-color: transparent; margin-right: 6px; border-radius: 12px; }
.tab-text { color: #5E6E8C; font-size: 12px; font-weight: bold; letter-spacing: 1px; }
.tab-active { background-color: rgba(43, 212, 176, 0.16); }
.tab-text-active { color: #9DF2DA; }
.candidate-box { background-color: transparent; }
.pinyin-preview { background-color: rgba(43, 212, 176, 0.10); border-radius: 10px; border-width: 1px; border-color: rgba(43, 212, 176, 0.35); }
.pinyin-text { color: #9DF2DA; font-size: 12px; }
.candidate-word { height: 32px; background-color: #14233F; border-radius: 10px; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); margin-right: 5px; }
.candidate-word:active { background-color: rgba(43, 212, 176, 0.22); }
.key { background-color: #14233F; border-radius: 9px; border-width: 1px; border-color: rgba(255, 255, 255, 0.05); margin: 2px; }
.key.special { background-color: #101A2E; border-color: rgba(157, 242, 218, 0.12); }
.key.space { background-color: #14233F; }
.key-text { color: #E6EEFC; font-size: 17px; font-weight: bold; }
.key-pressed { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-color: rgba(157, 242, 218, 0.8); }
.toggle-active { background-color: rgba(43, 212, 176, 0.22); border-color: rgba(43, 212, 176, 0.55); }

/* 键盘 v2 收尾：回车/确认按钮 */
.key.action {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-color: rgba(157, 242, 218, 0.85);
}
.key.action .key-text { color: #06251F; }
.action-btn { min-width: 58px; align-items: center; justify-content: center; }
.action-btn.confirm { background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
</style>
