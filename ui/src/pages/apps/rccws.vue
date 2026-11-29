<template>
  <div class="app">
    <!-- ===== 左侧导航栏 ===== -->
    <div class="nav-rail">
      <div class="rail-item-wrap" @click="toggleSessionList">
        <div class="rail-item" :class="sessionListOpen ? 'rail-active' : ''">
          <text class="rail-txt">CC</text>
        </div>
        <!-- 全局活动角标（chaty 同款结构：方形 wrap 不裁剪，圆角视觉在内层）：
             任一会话有轮在跑 = 绿点；有跑完未看的 = 红点带完成数（打开即清零） -->
        <div v-if="railUnread > 0" class="rail-badge">
          <text class="rail-badge-txt">{{ railUnread > 99 ? '99+' : railUnread }}</text>
        </div>
        <div v-else-if="railRunning" class="rail-dot"></div>
      </div>
      <!-- 卡西（kx.chat 代理形态）：与 CC 同一条桥连接；角标 = 没看到的
           卡西回复/触发/系统条目（进视图即清零） -->
      <div class="rail-item-wrap" @click="toggleKxView">
        <div class="rail-item" :class="kxViewActive ? 'rail-active' : ''">
          <text class="rail-txt">卡</text>
        </div>
        <div v-if="kxUnread > 0 && !kxViewActive" class="rail-badge">
          <text class="rail-badge-txt">{{ kxUnread > 99 ? '99+' : kxUnread }}</text>
        </div>
      </div>
      <!-- v2.0.54：裸 item 默认无下边距（wrap 自带 10px），补回同款间距，
           四个选项钮间隔一致（原 设→传 间距 0 导致一长一短） -->
      <div class="rail-item rail-item-gap" @click="toggleSettings">
        <text class="rail-txt">设</text>
      </div>
      <!-- 发图/发文件入口合并为「传」钮（CC 视图专用）：点出二级菜单选 图片 / 文件，
           选完挂底部待发栏。v2.0.53 合并自原 rail-item-tight 的 图/附 两钮 -->
      <div class="rail-item rail-item-tight" v-if="!kxViewActive" @click="onPickRcAttach">
        <text class="rail-txt">传</text>
      </div>
      <!-- 二级菜单 v2.0.56 移至模板根末尾（chaty modal-overlay / msg-menu-layer 同款）：
           原先声明在 nav-rail 内，菜单 absolute 弹出到 rail 右侧被后声明的 chat-wrap
           整层盖住 + 超出 rail 宽度被裁剪，真机永远显示不出来 -->
      <div class="rail-spacer"></div>
      <!-- 发送/停止：左下角，chaty 同款纸飞机图标；卡西视图忙时换省略号 -->
      <div class="rail-fab rail-fab-tight" :class="fabIsStop ? 'rail-fab-stop' : ''" @click="onFabClick">
        <image v-if="!fabIsStop && !fabIsBusy" class="rail-fab-img" :src="require('../../res/svg/telegram.png')"></image>
        <text v-else-if="fabIsStop" class="rail-fab-stop-txt">■</text>
        <text v-else class="rail-fab-busy-txt">…</text>
      </div>
    </div>

    <!-- ===== 聊天区容器（抽屉悬浮在其上）===== -->
    <div class="chat-wrap">
    <!-- ===== Ztai v2 品牌条 ===== -->
    <div class="zt-brandbar">
      <text class="zt-brand">Ztai</text>
      <div class="zt-brand-sp"></div>
      <text class="zt-brand-page">CC 远程</text>
    </div>
    <!-- ===== 聊天区 ===== -->
    <div class="chat-zone">
      <!-- ===== 卡西视图（统一流水：user/kx/trigger/tool/sys + 思考态）===== -->
      <scroller v-if="kxViewActive" class="msg-scroll" ref="kxScroller" :style="msgPadStyle">
        <div v-for="e in kxLog" :key="e.eid">
          <!-- 主人发言：右侧气泡（CC 视图同款样式） -->
          <div v-if="e.role === 'user'" class="row-user">
            <div class="user-bubble" @click="openMsgMenu(e.text, $event)">
              <text class="user-text">{{ e.text }}</text>
            </div>
          </div>

          <!-- 设备触发（闹钟/计时/盯梢唤醒）：琥珀色触发行 -->
          <div v-else-if="e.role === 'trigger'" class="kx-trig-row">
            <text class="kx-trig-txt">{{ e.text }}</text>
          </div>

          <!-- 工具步：桥端流水带 🔧 前缀（设备字体不稳，剥掉换几何符号） -->
          <div v-else-if="e.role === 'tool'" :class="rcUiToolFrame ? 'tool-block' : 'tool-block tool-block-plain'">
            <text v-if="rcUiToolFrame" class="tool-glyph">{{ toolGlyphOf(kxToolText(e)) }}</text>
            <text class="tool-line">{{ kxToolText(e) }}</text>
          </div>

          <!-- 系统行 -->
          <div v-else-if="e.role === 'sys'" class="sys-row">
            <text class="sys-dot">·</text>
            <text class="sys-txt">{{ e.text }}</text>
          </div>

          <!-- 卡西回复：全宽块（CC 终端风格），meta = 思考量估算 -->
          <div v-else class="kx-block">
            <div class="kx-head">
              <text class="kx-glyph">●</text>
              <text class="kx-name">卡西</text>
            </div>
            <div class="cc-body">
              <div class="md-wrap">
                <template v-for="(blk, bi) in mdBlocksOf(e)">
                  <div v-if="blk.type === 'line'" :key="'kb' + blk.k"
                       :class="['md-line', blk.variant === 'quote' ? 'md-line-quote' : '']"
                       :style="blk.indent ? 'padding-left: ' + (blk.indent * 16) + 'px;' : ''">
                    <text v-if="blk.prefix" :class="['md-' + blk.variant, 'md-prefix']">{{ blk.prefix }}</text>
                    <text v-for="(seg, si) in blk.segments" :key="'ks' + si"
                          :class="['md-' + blk.variant, segCls(seg)]"
                          @click="onMdSegClick(seg, $event)">{{ seg.text }}</text>
                  </div>
                  <div v-else-if="blk.type === 'code'" :key="'kc' + blk.k" class="md-codeblock"
                       @click="openMsgMenu(blk.text, $event)">
                    <text class="md-codeblock-txt">{{ blk.text }}</text>
                  </div>
                  <div v-else-if="blk.type === 'hr'" :key="'kh' + blk.k" class="md-hr"></div>
                  <div v-else-if="blk.type === 'spacer'" :key="'ksp' + blk.k" class="md-spacer"></div>
                </template>
              </div>
              <text v-if="e.tok" class="cc-meta">≈ {{ fmtTokens(e.tok) }} tokens</text>
            </div>
          </div>
        </div>

        <!-- 思考态：回合进行中（elapsed 秒 + 桥端 kx_step 当前步） -->
        <div v-if="kxBusy" class="kx-block">
          <div class="kx-head">
            <text class="kx-glyph">●</text>
            <text class="kx-name">卡西</text>
            <text class="cc-state">思考中</text>
          </div>
          <div class="think-row">
            <text class="think-glyph">●</text>
            <text class="think-txt">{{ kxBusyText() }}</text>
          </div>
        </div>

        <div v-if="kxLog.length === 0 && !kxBusy" class="empty-hint">
          <text class="empty-glyph">●</text>
          <text class="empty-t">{{ kxEmptyText }}</text>
        </div>
        <text class="anchor" ref="kxBottomAnchor"></text>
      </scroller>

      <scroller v-if="!kxViewActive" class="msg-scroll" ref="msgScroller" :style="msgPadStyle">
        <div v-if="msgHasOlder" class="load-more-wrap" @click="onLoadOlderMessages">
          <div class="load-more-btn">
            <text class="load-more-txt">加载更早消息</text>
          </div>
        </div>
        <div v-if="msgs.length > msgRenderLimit" class="load-more-wrap" @click="showMoreRenderMsgs">
          <div class="load-more-btn">
            <text class="load-more-txt">再往前显示 60 条（已载 {{ msgs.length }}）</text>
          </div>
        </div>

        <div v-for="(m, i) in renderMsgs" :key="m.id">
          <!-- 我方消息：右侧暖灰气泡；点击弹出复制选项框。图片/附件随气泡
               展示（imgs 存本地 file:// 路径，重开会话仍在；其他端发的图只有
               文本占位 [图片 ×N]，与网页端一致） -->
          <div v-if="m.role === 'user'" class="row-user">
            <div class="user-bubble" @click="openMsgMenu(m.text, $event)">
              <image v-for="(uim, ui2) in m.imgs" :key="'uimg' + ui2" class="user-img" :src="uim" resize="cover"></image>
              <div v-for="(uat, uai) in m.atts" :key="'uatt' + uai" class="user-att">
                <text class="user-att-txt">▪ {{ uat.name }}</text>
              </div>
              <text v-if="m.text" class="user-text">{{ m.text }}</text>
            </div>
          </div>

          <!-- 工作过程分割线：折叠一轮的工具/中间分析，点击展开（元素在分割线上方） -->
          <div v-else-if="m.role === 'workdiv'" class="work-div" @click="toggleWorkdiv(m)">
            <div class="work-div-line"></div>
            <text class="work-div-txt">{{ workDivLabel(m) }}</text>
            <div class="work-div-line"></div>
          </div>

          <!-- Claude 回复：全宽会话块（CC 终端风格，无气泡）；被折叠的中间块不渲染 -->
          <div v-else-if="m.role === 'cc' && !m._collapsed" class="cc-block">
            <div class="cc-head">
              <text class="cc-glyph">●</text>
              <text class="cc-name">Claude</text>
              <text class="cc-state" v-if="m.state === 'streaming'">生成中</text>
              <text class="cc-state cc-state-err" v-else-if="m.state === 'error'">出错</text>
            </div>
            <div class="cc-body">
              <div v-if="m.text" class="md-wrap">
                <template v-for="(blk, bi) in mdBlocksOf(m)">
                  <div v-if="blk.type === 'line'" :key="'b' + blk.k"
                       :class="['md-line', blk.variant === 'quote' ? 'md-line-quote' : '']"
                       :style="blk.indent ? 'padding-left: ' + (blk.indent * 16) + 'px;' : ''"
                       @click="onMdLineTap(m, blk)">
                    <text v-if="blk.prefix" :class="['md-' + blk.variant, 'md-prefix']">{{ blk.prefix }}</text>
                    <text v-for="(seg, si) in blk.segments" :key="'s' + si"
                          :class="['md-' + blk.variant, segCls(seg)]"
                          @click="onMdSegClick(seg, $event)">{{ seg.text }}</text>
                  </div>
                  <div v-else-if="blk.type === 'code'" :key="'c' + blk.k" class="md-codeblock"
                       @click="openMsgMenu(blk.text, $event)">
                    <text class="md-codeblock-txt">{{ blk.text }}</text>
                  </div>
                  <div v-else-if="blk.type === 'hr'" :key="'h' + blk.k" class="md-hr"></div>
                  <div v-else-if="blk.type === 'spacer'" :key="'sp' + blk.k" class="md-spacer"></div>
                </template>
              </div>
              <!-- 思考态：● 思考中 · N tokens -->
              <div v-else-if="m.state === 'thinking'" class="think-row">
                <text class="think-glyph">●</text>
                <text class="think-txt">思考中{{ m.thinkTokens ? ' · ' + fmtTokens(m.thinkTokens) + ' tokens' : '' }}…</text>
              </div>
              <text v-else-if="m.state === 'loading'" class="cc-text cc-text-dim">…</text>
            </div>
            <text class="cc-meta" v-if="m.meta">{{ m.meta }}</text>
          </div>

          <!-- 工具调用：左对齐工具条（名称 · 摘要，单行截断）；折叠时不渲染；
               UI 设置可关掉边框底色，只留灰色文本（图标一并隐藏） -->
          <div v-else-if="m.role === 'tool' && !m._collapsed" :class="rcUiToolFrame ? 'tool-block' : 'tool-block tool-block-plain'">
            <text v-if="rcUiToolFrame" class="tool-glyph">{{ toolGlyphOf(m.text) }}</text>
            <text class="tool-line">{{ m.text }}</text>
          </div>

          <!-- 系统事件：左对齐弱化行 -->
          <div v-else-if="m.role === 'sys'" class="sys-row">
            <text class="sys-dot">·</text>
            <text class="sys-txt">{{ m.text }}</text>
          </div>

          <!-- 提问卡片（ask） -->
          <div v-else-if="m.role === 'ask'" class="ask-card">
            <div class="ask-head">
              <text class="ask-title">{{ m.kind === 'question' ? '? Claude 提问' : '⚠ 权限请求' }}</text>
              <div class="ask-tool-chip" v-if="m.toolName">
                <text class="ask-tool-txt">{{ m.toolName }}</text>
              </div>
            </div>
            <text class="ask-input" v-if="m.inputSummary">{{ m.inputSummary }}</text>

            <!-- permission：允许/拒绝 -->
            <div v-if="m.kind === 'permission' && !m.answered" class="ask-btns">
              <div class="ask-btn ask-allow" @click="onAskReply(m, 'allow')">
                <text class="ask-btn-txt">允许</text>
              </div>
              <div class="ask-btn ask-deny" @click="onAskReply(m, 'deny')">
                <text class="ask-btn-txt">拒绝</text>
              </div>
            </div>

            <!-- question：逐题选项 -->
            <div v-if="m.kind === 'question' && !m.answered">
              <div v-for="(q, qi) in m.questions" :key="'q'+qi" class="ask-q-block">
                <text class="ask-q-text">{{ q.header ? q.header + '：' : '' }}{{ q.question }}</text>
                <div v-for="(opt, oi) in q.options" :key="'o'+oi" class="ask-opt" @click="onPickOption(m, qi, opt.label)">
                  <text class="ask-opt-txt">{{ opt.label }}</text>
                  <text class="ask-opt-desc" v-if="opt.description">{{ opt.description }}</text>
                </div>
              </div>
            </div>

            <text class="ask-answered" v-if="m.answered">✓ 已答复：{{ m.answeredLabel }}</text>
          </div>
        </div>

        <div v-if="msgs.length === 0 && rcLoadingSession" class="empty-hint">
          <text class="empty-glyph empty-glyph-spin">◇</text>
          <text class="empty-t">正在加载会话记录…</text>
        </div>
        <div v-else-if="msgs.length === 0" class="empty-hint">
          <text class="empty-glyph">●</text>
          <text class="empty-t">{{ emptyHintText }}</text>
        </div>
        <text class="anchor" ref="msgBottomAnchor"></text>
      </scroller>
      <!-- 待发附件栏：图片缩略图 + 文件名 chip，点 × 移除；「发送」= 附件
           立即上路（文案可为空），或走 FAB 补一句文案一起发 -->
      <div v-if="!kxViewActive && rcPendingCount > 0" class="pend-bar">
        <scroller class="pend-scroll" scroll-direction="horizontal" show-scrollbar="false">
          <div class="pend-row">
            <div v-for="(pim, pi) in pendingRcImgs" :key="'pimg' + pi" class="pend-thumb-wrap">
              <image class="pend-thumb" :src="pim.src" resize="cover"></image>
              <div class="pend-x" @click="rcRemovePendingImg(pi)">
                <text class="pend-x-txt">×</text>
              </div>
            </div>
            <div v-for="(pfl, pfi) in pendingRcFiles" :key="'pfile' + pfi" class="pend-chip" @click="rcRemovePendingFile(pfi)">
              <text class="pend-chip-txt" lines="1">▪ {{ pfl.name }}（{{ rcFmtBytes(pfl.size) }}）</text>
            </div>
          </div>
        </scroller>
        <div class="pend-send" @click="onSendText('')">
          <text class="pend-send-txt">发送</text>
        </div>
      </div>
      <!-- 云端补拉提示：浮层而非滚动流内元素——流内出现/消失会顶动底部，
           切换会话时肉眼可见的滚动跳动就来自这里 -->
      <div v-if="!kxViewActive && rcLoadingSession && msgs.length > 0" class="sync-float">
        <text class="sync-txt">◇ 正在同步云端记录…</text>
      </div>
    </div>

    <!-- ===== 会话抽屉（悬浮展开，点遮罩收起）===== -->
    <div v-if="sessionListOpen" class="drawer-mask" @click="sessionListOpen = false"></div>
    <div class="side-drawer" v-if="sessionListOpen">
      <div class="side-top">
        <div class="side-btn side-btn-primary" @click="onNewSessionClick">
          <text class="side-btn-txt">＋ 新会话</text>
        </div>
        <div class="side-btn side-btn-ghost" @click="onRefreshSessions">
          <text class="side-btn-txt">{{ rcSessionsLoading ? '拉取…' : '刷新' }}</text>
        </div>
        <!-- 一键全读：清掉所有会话的未读角标（v2.0.53） -->
        <div class="side-btn side-btn-ghost" @click="onReadAllSessions">
          <text class="side-btn-txt">全读</text>
        </div>
      </div>
      <scroller class="session-scroller">
        <div v-for="(h, i) in orderedSessionHistory" :key="'s'+i"
             :class="['c-item', h === rcSessionId ? 'c-active' : '']"
             @click="onPickSession(h)">
          <div class="c-body">
            <div class="c-name-row">
              <text v-if="sessTop(h)" class="c-pin">▲</text>
              <text class="c-name">{{ sessTitle(h) }}</text>
              <div v-if="sessUnread(h) > 0" class="c-badge">
                <text class="c-badge-txt">{{ sessUnread(h) > 99 ? '99+' : sessUnread(h) }}</text>
              </div>
              <text v-else-if="sessTime(h)" class="c-time">{{ sessTime(h) }}</text>
            </div>
            <div class="c-sum-row">
              <text class="c-summary">{{ sessSummary(h) }}</text>
              <div class="c-pin-btn" @click="onToggleSessTop(h)">
                <text class="c-pin-btn-txt">{{ sessTop(h) ? '取消置顶' : '置顶' }}</text>
              </div>
              <text v-if="sessRunning(h)" class="c-run">● 运行中</text>
            </div>
          </div>
        </div>
        <div v-if="rcSessionHistory.length === 0" class="sess-empty">
          <text class="sess-empty-txt">暂无历史会话</text>
        </div>
      </scroller>
    </div>
    </div><!-- /chat-wrap -->

    <!-- ===== 设置弹窗（左侧分栏：连接 / UI 设置 / 渠道设置；全高直角面板）===== -->
    <div v-if="showSettings" class="modal-overlay" @click="showSettings = false">
      <div class="modal-box" @click.stop="">
        <div class="set-nav">
          <div :class="['set-nav-item', setTab === 'conn' ? 'set-nav-active' : '']" @click="setTab = 'conn'">
            <text :class="['set-nav-txt', setTab === 'conn' ? 'set-nav-txt-on' : '']">连接</text>
          </div>
          <div :class="['set-nav-item', setTab === 'ui' ? 'set-nav-active' : '']" @click="setTab = 'ui'">
            <text :class="['set-nav-txt', setTab === 'ui' ? 'set-nav-txt-on' : '']">UI 设置</text>
          </div>
          <div :class="['set-nav-item', setTab === 'channel' ? 'set-nav-active' : '']" @click="setTab = 'channel'; refreshChannels()">
            <text :class="['set-nav-txt', setTab === 'channel' ? 'set-nav-txt-on' : '']">渠道设置</text>
          </div>
        </div>

        <div class="set-body">
          <scroller v-if="setTab === 'conn'" class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">连接</text>

              <div class="modal-field">
                <text class="field-label">服务器地址</text>
                <div class="field-input" @click="editField('rcWsUrl')">
                  <text class="field-input-txt">{{ rcWsUrl || 'wss://…' }}</text>
                </div>
              </div>

              <div class="modal-field">
                <text class="field-label">Token</text>
                <div class="field-input" @click="editField('rcToken')">
                  <text class="field-input-txt">{{ rcToken ? '••••••••' : '未填写' }}</text>
                </div>
              </div>

              <div class="modal-field">
                <text class="field-label">权限</text>
                <div class="field-input field-input-row" @click="toggleAutoAllow">
                  <text class="field-input-txt">{{ autoAllowPermissions ? '完全允许（CLI 直接放行，零延迟）' : '每次询问' }}</text>
                  <text class="field-input-switch">{{ autoAllowPermissions ? '开' : '关' }}</text>
                </div>
              </div>

              <div class="modal-field">
                <text class="field-label">退出后保持连接</text>
                <div class="field-input bg-toggle-row" @click="toggleBackgroundMode">
                  <text class="field-input-txt">{{ backgroundMode ? '开启（退出页面任务继续跑，完成推送通知）' : '关闭（退出页面即断开连接）' }}</text>
                  <div class="bg-toggle" :style="{ backgroundColor: backgroundMode ? '#3FD98B' : '#39393d' }">
                    <div class="bg-toggle-thumb" :style="{ transform: backgroundMode ? 'translateX(14px)' : 'translateX(0px)' }"></div>
                  </div>
                </div>
              </div>

              <text class="set-hint" v-if="rcStatusMessage">{{ rcStatusMessage }}</text>

              <div class="modal-btns">
                <div class="modal-btn modal-btn-primary" @click="onConnectClick">
                  <text class="modal-btn-txt modal-btn-t-solid">{{ rcWsConnected ? '重连' : '连接' }}</text>
                </div>
                <div class="modal-btn modal-btn-danger" @click="onDisconnectClick">
                  <text class="modal-btn-txt">断开</text>
                </div>
                <div class="modal-btn modal-btn-secondary" @click="showSettings = false">
                  <text class="modal-btn-txt">关闭</text>
                </div>
              </div>

              <div class="modal-danger-line" @click="onDropSessionClick">
                <text class="modal-danger-txt">销毁当前会话</text>
              </div>
              <div class="modal-danger-line" @click="onRebuildLocalClick">
                <text class="modal-danger-txt">重建本地记录（清污染后全量重拉）</text>
              </div>
            </div>
          </scroller>

          <scroller v-else-if="setTab === 'channel'" class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">渠道设置</text>

              <!-- 渠道列表：机器默认 + 服务端配置的上游。点行切换，行内「编辑」
                   改端点/Key（@click.stop 防触发切换）；下面可新增/删除渠道 -->
              <text class="field-label">模型渠道（点击切换）</text>
              <div class="chan-item" @click="applyChannel('')">
                <text class="chan-name">机器默认（继承服务端）</text>
                <text v-if="!rcChannel" class="chan-mark">● 当前</text>
              </div>
              <div v-for="ch in rcChannels" :key="'ch-' + ch.name" class="chan-item" @click="applyChannel(ch.name)">
                <text class="chan-name">{{ ch.label }}{{ ch.key_tail ? ' ····' + ch.key_tail : '' }}</text>
                <text class="chan-edit" @click.stop="editChannel(ch.name)">编辑</text>
                <text v-if="rcChannel === ch.name" class="chan-mark">● 当前</text>
              </div>
              <div v-if="!rcChannels.length" class="chan-refresh" @click="refreshChannels">
                <text class="chan-refresh-txt">{{ rcWsConnected ? '拉取渠道列表' : '未连接，连上后可拉取' }}</text>
              </div>
              <div class="chan-refresh" @click="addChannel">
                <text class="chan-refresh-txt">＋ 新增渠道（上游端点 + API Key）</text>
              </div>
              <div class="chan-refresh" @click="deleteCurrentChannel">
                <text class="chan-refresh-txt">{{ rcChannel ? '删除当前渠道（' + rcChannel + '）' : '删除渠道：先选中一个' }}</text>
              </div>

              <!-- 拉取模型：服务端代访问上游 GET /v1/models（密钥不出服务器） -->
              <div class="modal-field">
                <text class="field-label">上游模型（先选渠道，再拉取）</text>
                <div class="field-input field-input-row" @click="pullModels">
                  <text class="field-input-txt">{{ modelsStatusLabel }}</text>
                  <text class="field-input-switch">{{ rcModelsLoading ? '…' : '拉取' }}</text>
                </div>
              </div>

              <!-- 模型列表：点行 = 绑定到 CC 并立即切换（空闲时重启 CLI，--resume 保历史） -->
              <div v-for="m in currentModelList" :key="'md-' + m" class="chan-item" @click="applyBoundModel(m)">
                <text class="chan-name">{{ m }}</text>
                <text v-if="channelBoundModel(rcChannel) === m" class="chan-mark">● 绑定</text>
              </div>

              <!-- 手动输入：上游列表之外的自定义模型名 -->
              <div class="chan-refresh" @click="bindModel">
                <text class="chan-refresh-txt">手动输入模型名…</text>
              </div>

              <!-- 测试模型：服务端代发最小请求，不占会话不重启 CLI -->
              <div class="modal-field">
                <text class="field-label">测试模型</text>
                <div class="field-input field-input-row" @click="testModel">
                  <text class="field-input-txt">{{ channelTesting ? '测试中…' : '最小请求验证渠道端点与模型可用性' }}</text>
                  <text class="field-input-switch">{{ channelTesting ? '…' : '测试' }}</text>
                </div>
                <text v-if="channelTestResult" :class="['test-result', channelTestOk ? 'test-ok' : 'test-err']">{{ channelTestResult }}</text>
              </div>

              <text class="set-hint">显式渠道经 --settings 下发端点与模型，切换空闲时即时重启 CLI 生效（--resume 保留历史）；「机器默认」= 继承服务端现状</text>
            </div>
          </scroller>

          <scroller v-else class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">UI 设置</text>

              <!-- 消息区左右内边距：键盘输入，16–120px 夹紧，立即生效 -->
              <div class="modal-field">
                <text class="field-label">消息区左右边距</text>
                <div class="field-input field-input-row" @click="editMsgPad">
                  <text class="field-input-txt">{{ rcUiPadX }}px（可输 16–120）</text>
                  <text class="field-input-switch">调整</text>
                </div>
              </div>

              <!-- 工具行样式：开 = 边框+底色（现有样式）；关 = 仅灰色文本 -->
              <div class="modal-field">
                <text class="field-label">工具行边框</text>
                <div class="field-input field-input-row" @click="toggleToolFrame">
                  <text class="field-input-txt">{{ rcUiToolFrame ? '边框 + 底色' : '仅灰色文本（无边框无底色）' }}</text>
                  <text class="field-input-switch">{{ rcUiToolFrame ? '开' : '关' }}</text>
                </div>
              </div>

              <text class="set-hint">改动立即生效并保存</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <!-- ===== 启动画面（参考哔哩：最短展示 + 连接状态确认后过渡进主界面，
         盖住初始化期间设置弹窗/空界面的闪现）===== -->
    <div v-if="splashShow" class="splash">
      <div class="splash-logo">
        <image class="splash-logo-img" :src="require('../../res/svg/telegram.png')"></image>
      </div>
      <text class="splash-title">Claude Bridge</text>
      <text v-if="splashStatus === 'checking'" class="splash-spin">{{ splashSpin }}</text>
      <text class="splash-status" :class="['splash-st-' + splashStatus]">{{ splashStatusText }}</text>
    </div>

    <!-- ===== 消息复制菜单（参考 chaty.vue：点击消息/代码块/行内代码弹出，点遮罩关闭）===== -->
    <div v-if="msgMenu.visible" class="msg-menu-layer" @click="closeMsgMenu">
      <div class="msg-menu-box" :style="{ left: msgMenu.left + 'px', top: msgMenu.top + 'px' }" @click.stop="">
        <div class="msg-menu-item" @click="doMsgMenuCopy">
          <image class="msg-menu-icon" :src="require('./chaty/copy.png')"></image>
          <text class="msg-menu-txt">复制</text>
        </div>
      </div>
    </div>

    <!-- ===== 传钮二级菜单（v2.0.56 从 nav-rail 内移到根末尾）：全屏遮罩 + 盒子
         挂遮罩内 absolute，声明序压过 chat-wrap/msg-menu-layer 之前的一切兄弟 ===== -->
    <div v-if="rcAttachMenuOpen" class="attach-menu-mask" @click="rcAttachMenuOpen = false">
      <div class="attach-menu">
        <div class="attach-menu-item" @click="onPickRcImage">
          <text class="attach-menu-txt">图片</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import {
  rccwsMixin,
  rcString,
  rcShortId,
  rcSummarizeInput,
  rcNormalizeQuestions,
  rcBuildQuestionAnswers,
  rcNormalizeMsgForStore,
  rcMsgReadWindow,
  rcMsgAppend,
  rcMsgReplaceByIds,
  rcMsgClear,
  rcLiveNew,
  rcLiveSeen,
  rcLiveRecordFrame,
  rcLiveRecordAux,
  rcLiveFlush,
  rcLiveFlushAll,
  rcReadAskAns,
  rcWriteAskAns,
  RCCWS_DB_KEY,
  RCCWS_SESS_STATE_KEY
} from '../../rccws.js';
import { rckxMixin } from '../../rckx.js';
import { openKeyboard } from '../../res/base.js';

let msgSeq = 0;

// ===== 流式渲染预算（v2.0.87）=====
// 主人报「流式一跑起来整机卡死」：长回复每次冲刷都全文 split+逐行正则+重建
// 全部 md 块，回复越长单次越贵（QuickJS 单线程，O(n²) 累计）；代码块更是
// 一个 text 节点塞几千字，每次冲刷都整块重排。这里给流式解析/渲染加上硬预算，
// 让每次冲刷的成本与回复总长解耦：
//   RC_MD_STREAM_WINDOW  —— 流式只解析尾部这么多字符（换行对齐、续围栏）
//   RC_MD_STREAM_BLOCKS  —— 流式最多渲染这么多块
//   RC_MD_BLOCK_CHARS    —— 单块（尤其代码块）最多渲染这么多字，超出只出尾部
const RC_MD_STREAM_WINDOW = 4000;
const RC_MD_STREAM_BLOCKS = 40;
const RC_MD_BLOCK_CHARS = 2400;
const RC_MD_SEG_RE = /\*\*([^\n]+?)\*\*|\*([^\n]+?)\*|`([^`\n]+?)`|\[([^\]]+)\]\(([^)]+)\)/g;

// 前缀里 ``` 出现奇数次 = 尾部窗口起始处仍在代码块内
function rcUnclosedFence(str) {
  var n = 0, i = -1;
  while ((i = str.indexOf('```', i + 1)) >= 0) n++;
  return (n % 2) === 1;
}

export default {
  name: 'rccws',
  mixins: [rccwsMixin, rckxMixin],
    data() {
    return {
      // 启动画面：盖住初始化（bridge 就绪/读取配置/建连）期间的界面闪现
      splashShow: true,
      splashStatus: 'checking', // checking | ok | fail
      splashSpin: '◐',
      showSettings: true,
      sessionListOpen: false,
      rcChannels: [],
      // 消息复制菜单（参考 chaty.vue）：text = 待复制内容，left/top = 弹出位置
      msgMenu: { visible: false, text: '', left: 240, top: 120 },
      // 上游模型拉取（channel.models）进行中标记
      rcModelsLoading: false,
      // 渠道/模型测试（channel.test）：进行中标记 + 结果展示
      channelTesting: false,
      channelTestOk: null,
      channelTestResult: '',
      // 会话状态（后台引擎持久化 + 本页维护）：{ [sid]: { running, unread, lastText, lastTime } }
      rcSessState: {},
      msgs: [],
      // 渲染窗口：msgs 是数据全集（本地窗 200 条），DOM 只出尾部窗口——
      // 全量渲染 200 条 × 每条 cc 的 md 块 = 数千节点一次建/拆，打开和
      // 退出页面都严重卡顿（DOM>100 即卡铁律）
      msgRenderLimit: 30,
      turnRunning: false,
      streamingMsg: null,
      rcLoadingSession: false, // 切会话/重连后云端补拉中：给显式等待提示
      rcSessionsLoading: false,
      rcModal: null,
      setTab: 'conn', // 设置面板左侧分栏：conn 连接 | ui UI 设置 | channel 渠道设置
      askMap: {},
      selChoices: [],
      // 本地历史翻页状态：当前会话已加载的 shard 游标
      msgHasOlder: false,
      msgStartShard: 0,
      msgEndShard: -1,
      // 待发附件（v2.0.52）：图片 {src(file:// 预览), path, media_type, data(base64)}
      // 走桥 images 通道（仅 claude 后端，≤3 张 ≤6MB）；文件 {name, size, path, data}
      // 走桥 uploads 落盘通道（任何后端，≤3 个 ≤15MB）。base64 选图/选文件时
      // 就地读好暂存，发送时不再碰 shell
      pendingRcImgs: [],
      pendingRcFiles: [],
      // 传钮二级菜单开关：点遮罩或选完一项即关
      rcAttachMenuOpen: false,
      // 置顶会话 id 列表（v2.0.53）：持久化到 RCCWS_DB_KEY，orderedSessionHistory 排前
      rcSessTopList: [],
      _msgSaveTimer: null
    };
  },
  computed: {
    // 渲染窗口切片：只渲染尾部 msgRenderLimit 条，点「再往前显示」扩窗
    renderMsgs: function () {
      var all = this.msgs;
      if (all.length <= this.msgRenderLimit) return all;
      return all.slice(all.length - this.msgRenderLimit);
    },
    // CC 图标全局活动状态（数据源 rcSessState：本页帧同步 + 抽屉轮询都会更新，
    // 抽屉关着时后台会话的 final/delta 广播帧也走 syncSessStateFromFrame 实时进状态）
    railRunning: function () {
      var st = this.rcSessState || {};
      for (var k in st) {
        if (st[k] && st[k].running) return true;
      }
      return false;
    },
    railUnread: function () {
      var st = this.rcSessState || {};
      var n = 0;
      for (var k in st) {
        n += (parseInt(st[k] && st[k].unread, 10) || 0);
      }
      return n;
    },
    emptyHintText: function () {
      if (!this.rcToken) return '先点「设置」填写 Token';
      if (!this.rcWsConnected) return '未连接服务器';
      return '新建会话后开始对话';
    },
    // 当前渠道显示名：机器默认 / 服务端渠道 label（model）
    channelLabel: function () {
      var ch = this.channelOf(this.rcChannel);
      if (ch) return rcString(ch.label) + (ch.model ? '（' + rcString(ch.model) + '）' : '');
      return this.rcChannel || '机器默认（不指定）';
    },
    // 当前渠道的模型候选：绑定 > 上游拉取 > 渠道静态配置（去重）
    currentModelList: function () {
      return this.channelModelList(this.rcChannel);
    },
    // 拉取行状态文案
    modelsStatusLabel: function () {
      if (!this.rcChannel) return '机器默认无上游端点，先选具体渠道';
      if (this.rcModelsLoading) return '正在拉取…';
      var pulled = this.rcModelLists ? this.rcModelLists[this.rcChannel] : null;
      if (pulled && pulled.length) return '已拉取 ' + pulled.length + ' 个（再点刷新）';
      return '从上游拉取可用模型列表';
    },
    splashStatusText: function () {
      if (this.splashStatus === 'ok') return '✓ 连接正常';
      if (this.splashStatus === 'fail') return '⚠ 未连接';
      return '正在确认连接…';
    },
    // 消息区左右内边距（UI 设置可调，覆盖 .msg-scroll 的类默认值）
    msgPadStyle: function () {
      return 'padding: 14px ' + (parseInt(this.rcUiPadX, 10) || 50) + 'px;';
    },
    // FAB 三态：CC 视图轮次进行中=停止；卡西视图回合中=省略号（点击提示等待）
    fabIsStop: function () { return this.turnRunning && !this.kxViewActive; },
    fabIsBusy: function () { return this.kxViewActive && this.kxBusy; },
    rcPendingCount: function () {
      return (this.pendingRcImgs ? this.pendingRcImgs.length : 0)
        + (this.pendingRcFiles ? this.pendingRcFiles.length : 0);
    },
    // 会话列表排序（v2.0.53）：置顶（按置顶先后，后置顶的在前）> 非置顶保持原序
    orderedSessionHistory: function () {
      var arr = (this.rcSessionHistory || []).slice(0);
      var tops = this.rcSessTopList || [];
      arr.sort(function (a, b) {
        var ia = tops.indexOf(a);
        var ib = tops.indexOf(b);
        var ta = ia >= 0 ? ia : -1;
        var tb = ib >= 0 ? ib : -1;
        if (ta !== tb) {
          if (ta < 0) return 1;
          if (tb < 0) return -1;
          return ta - tb;
        }
        return 0;
      });
      return arr;
    },
    kxEmptyText: function () {
      if (!this.rcToken) return '先点「设置」填写 Token';
      if (!this.rcWsConnected) return '未连接服务器';
      return '和卡西说点什么——她管桥上的会话、闹钟和备忘';
    }
  },
  mounted: function () {
    try { this.rcModal = weex.requireModule('modal'); } catch (e) {}
    var self = this;
    // 应用级前后台：整个 App 被切到后台（打游戏/切别的应用）时页面收不到
    // 页面栈 onHide，只有 app.js 的 App.onHide 会触发。注册全局钩子后，后台
    // 期间流式帧只记账不渲染，回前台再一次性从本地仓恢复（v2.0.88）。
    this._rcAppHidden = false;
    this._rcHiddenTail = '';
    this._rcHiddenDirty = false;
    this._rcFgHook = function (visible) { try { self._onAppVisibility(visible); } catch (e) {} };
    try {
      if (typeof globalThis !== 'undefined') {
        if (!globalThis.__loliAppFgHooks) globalThis.__loliAppFgHooks = [];
        globalThis.__loliAppFgHooks.push(this._rcFgHook);
        if (globalThis.__loliAppFg === undefined) globalThis.__loliAppFg = true;
        // 挂载瞬间应用就在后台（极少见）：直接进入降级态
        if (globalThis.__loliAppFg === false) this._rcAppHidden = true;
      }
    } catch (e) {}
    var initialize = function (attempt) {
      if (self._rccwsBridgeReady) return;
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      var actualM = M && M.default ? M.default : M;
      if ((!actualM || !actualM.Fetch || !actualM.Fetch.WebSocket) && attempt < 8) {
        self._rccwsBridgeInitTimer = setTimeout(function () { initialize(attempt + 1); }, 250);
        return;
      }
      self._rccwsBridgeInitTimer = null;
      self._rccwsBridgeReady = !!actualM;
      self.initRccwsBridge(actualM);
      self.loadRccwsSettings();
      self._rcLiveInit(); // 实时记录器（含盘上水位表读入）
      self.initKaxi();    // 卡西层：流水装载 + 角标水位 + 闹钟触发监听
      // 会话状态：后台引擎独守时写盘，这里读入展示（运行中/未读角标）
      try {
        var st = self.$rccwsDbase && self.$rccwsDbase.read(RCCWS_SESS_STATE_KEY);
        if (st && typeof st === 'object' && !Array.isArray(st)) self.rcSessState = st;
      } catch (e) {}
      // 页面重开：先把本地历史上屏（服务端 resume 的补推由 onHistory 去重合并）
      if (self.rcSessionId) {
        if (self.loadLocalMessages(self.rcSessionId)) self.scrollBottom();
      }
      if (self.rcToken && self.rcWsUrl) {
        self.showSettings = false;
        setTimeout(function () { self.rcConnect(); }, 300);
      }
      self._startSplashWatch();
    };
    setTimeout(function () { initialize(0); }, 300);
  },
  beforeDestroy: function () {
    // 摘掉应用级前后台钩子（全局数组，不摘会攒住整页实例）
    try {
      var fgHooks = (typeof globalThis !== 'undefined') ? globalThis.__loliAppFgHooks : null;
      if (fgHooks && this._rcFgHook) {
        var fgIx = fgHooks.indexOf(this._rcFgHook);
        if (fgIx >= 0) fgHooks.splice(fgIx, 1);
      }
      this._rcFgHook = null;
    } catch (e) {}
    if (this._splashTimer) { clearInterval(this._splashTimer); this._splashTimer = null; }
    if (this._rccwsBridgeInitTimer) { clearTimeout(this._rccwsBridgeInitTimer); this._rccwsBridgeInitTimer = null; }
    // 一次性选图/选文件监听：页没等到回传就退掉时不能留给全局总线
    if (this._rcGalleryHandler) { try { $falcon.off('tools_gallery', this._rcGalleryHandler); } catch (e) {} this._rcGalleryHandler = null; }
    if (this._rcFilePickHandler) { try { $falcon.off('tools_file_pick', this._rcFilePickHandler); } catch (e) {} this._rcFilePickHandler = null; }
    this.stopSessPoll(); // 抽屉轮询定时器不带走
    if (this._rcStaleTimer) { clearTimeout(this._rcStaleTimer); this._rcStaleTimer = null; }
    // 实时仓冲盘（未答缓冲 + 水位），后台引擎接手记账前不丢条目
    try { rcLiveFlushAll(this._rcLive, this.$rccwsDbase); } catch (e) {}
    // 流式缓冲立即冲屏 + 会话状态落盘去抖的挂起写立即落（防抖窗内退页不丢）
    this._flushDeltaNow();
    if (this._sessSaveTimer) { clearTimeout(this._sessSaveTimer); this._sessSaveTimer = null; }
    if (this.$rccwsDbase) { try { this.$rccwsDbase.write(RCCWS_SESS_STATE_KEY, this.rcSessState); } catch (e) {} }
    // 退出页面前把未落盘的新消息立刻冲进本地（防抖定时器可能来不及触发）
    if (this._msgSaveTimer) { clearTimeout(this._msgSaveTimer); this._msgSaveTimer = null; }
    try { this.saveLocalMessages(); } catch (e) {}
    // 后台模式下连接归桌面引擎持有，页面退出只需交还控制权
    this.kxStopKaxi(); // 卡西层：摘掉全局总线监听与心跳
    this._stopBgSync();
    if (!this.backgroundMode) this.rcDisconnect();
  },
  methods: {
    // ===== 启动画面：确认连接状态后过渡进主界面 =====
    // 最短展示 600ms（动画完整性）→ 已连接：亮「✓ 连接正常」350ms 后收起；
    // 未配置令牌/鉴权失败/超时 6s：亮「⚠ 未连接」900ms 后收起（鉴权失败顺带弹设置）
    _startSplashWatch: function () {
      var self = this;
      if (this._splashTimer) return;
      var t0 = Date.now();
      var done = false;
      var finish = function (status, hold) {
        if (done) return;
        done = true;
        self.splashStatus = status;
        clearInterval(self._splashTimer);
        self._splashTimer = null;
        setTimeout(function () {
          self.splashShow = false;
          if (status === 'fail' && self.rcWsState === 'auth_error') self.showSettings = true;
        }, hold);
      };
      this._splashTimer = setInterval(function () {
        var el = Date.now() - t0;
        // checking 期间转圈（◐◑ 交替，设备字体实测可渲染）
        if (self.splashStatus === 'checking') self.splashSpin = (el / 300) % 2 < 1 ? '◐' : '◑';
        if (el < 600) return;
        if (self.rcWsConnected) { finish('ok', 350); return; }
        if (!self.rcToken || !self.rcWsUrl) { finish('fail', 900); return; } // 没配置：不用等
        if (self.rcWsState === 'auth_error') { finish('fail', 900); return; }
        if (el > 6000) { finish('fail', 900); } // 网络差：进主界面，状态栏会继续显示重连
      }, 150);
    },

    // ===== 软键盘（笔端 openKeyboard，替代原生 input）=====
    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },
    editField: function (field) {
      var self = this;
      self.callKeyboard(rcString(self[field]), function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },
    onFabClick: function () {
      // 卡西视图：FAB = 对卡西发言（忙时提示等待；卡西回合没有「停止」语义）
      if (this.kxViewActive) { this.onKxFabClick(); return; }
      if (this.turnRunning) { this.onStopClick(); return; }
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      var self = this;
      self.callKeyboard('', function (val) {
        var text = rcString(val).trim();
        // 挂着待发附件时空文案也放行：附件本身就是这轮的正文
        if (text.length > 0 || self.rcPendingCount > 0) self.onSendText(text);
      });
    },
    onKxFabClick: function () {
      if (this.kxBusy) { this.rcToast('卡西正在回答，稍等'); return; }
      if (!this.rcWsConnected) { this.rcToast('先连接服务器'); return; }
      var self = this;
      self.callKeyboard('', function (val) {
        var text = rcString(val).trim();
        if (text.length > 0) self.kxTurn(text);
      });
    },

    // ===== 卡西视图 =====
    toggleKxView: function () {
      this.kxViewActive = !this.kxViewActive;
      this.rcAttachMenuOpen = false; // v2.0.56 菜单是全屏遮罩，切换前必须收
      if (this.kxViewActive) {
        this.sessionListOpen = false;
        this.kxMarkRead(); // 看到了：角标清零 + 水位抬到当前
        this.kxScrollBottom();
      }
    },
    // 桥端工具步流水带 🔧 前缀（设备字体对 emoji 不稳）：展示前剥掉
    kxToolText: function (e) {
      return rcString(e && e.text).replace(/^🔧\s*/, '');
    },
    onSendText: function (text) {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      // 上一轮是异常截断（底部开放分割线）：发新消息时把它折叠掉
      this.collapseOpenDivAtBottom();
      this._rcResendText = ''; // 用户主动发了新的，旧暂存作废
      // 富发（带图/带文件）：占位文本本地预拼（与桥端 startTurn 逐字一致——
      // 两头都是本仓代码，选中项已按桥的清洗规则预检，回显 user_msg 必能按
      // 文本对上本地气泡补 mid，不会双显）。注意线上只发原文：占位由桥拼，
      // 本地把占位发回去会被桥再拼一层
      var richImgs = this.pendingRcImgs;
      var richFiles = this.pendingRcFiles;
      var shownText = text;
      if (richImgs.length || richFiles.length) {
        shownText = text;
        if (richImgs.length) shownText = shownText ? shownText + '\n[图片 ×' + richImgs.length + ']' : '[图片 ×' + richImgs.length + ']';
        if (richFiles.length) shownText = shownText ? shownText + '\n[附件 ×' + richFiles.length + ']' : '[附件 ×' + richFiles.length + ']';
        this.pushMsg('user', { text: shownText,
          imgs: richImgs.map(function (p) { return p.src; }),
          atts: richFiles.map(function (p) { return { name: p.name }; }) });
        this.pendingRcImgs = [];
        this.pendingRcFiles = [];
      } else {
        this.pushMsg('user', { text: text });
      }
      this.turnRunning = true;
      // 标题 = 最后一轮对话（本条消息首行截 24 字）：每次发送都刷新，
      // forceTitle 覆盖旧标题并标记 titleLocal（本地标题优先于服务端回填）
      // （纯附件发送时原文为空，占位文本顶上，列表不至于空标题）
      var firstLine = rcString(shownText).split('\n')[0].trim();
      this.setSessState(this.rcSessionId, { running: true, title: firstLine.slice(0, 24), forceTitle: true });
      // 与直接使用 cc 一致：消息发出立刻出 Claude 状态块（思考/生成中），
      // 不用等第一条 delta；thinking 事件会把 meta 更新为 token 数。
      this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '', thinkTokens: 0 });
      var params = { session_id: this.rcSessionId, text: text, stream: true,
        permission_mode: this.permModeParam() }; // 全局开关随帧上报：revive/旧会话自愈
      if (richImgs.length) {
        params.images = richImgs.map(function (p) { return { media_type: p.media_type, data: p.data }; });
      }
      if (richFiles.length) {
        params.files = richFiles.map(function (p) { return { name: p.name, media_type: 'application/octet-stream', data: p.data }; });
      }
      var echo = this.rcSend('send', params);
      if (!echo) {
        this.turnRunning = false;
        this.streamingMsg = null;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onStopClick: function () {
      if (!this.rcSessionId) return;
      this.rcSend('stop', { session_id: this.rcSessionId });
    },

    // ===== 附件选取与暂存（v2.0.52）：图=桥 images 通道，文件=桥 uploads 落盘 =====
    // 直读 shell：不走 penShExec 的 timeout 10 包装（大文件 base64 必被杀，
    // chaty 教训），命令由下面几个方法拼、路径统一 sh -c 单引号包裹
    rcShellRaw: function (cmd) {
      var sh = this.penShShell(this.$rccwsBridge && this.$rccwsBridge.Shell);
      if (!sh) return '';
      try {
        var out = sh.exec(cmd);
        var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
        return rcString(txt).trim();
      } catch (e) { return ''; }
    },
    // v2.0.65：异步版——附件 base64/ffmpeg 压缩都是百 ms~秒级大命令，同步 exec
    // 全程冻 UI（主人报「每次执行 shell 都卡死」）；execAsync 工作线程跑，
    // 旧 .so 无 execAsync 回退同步保功能
    rcShellRawAsync: function (cmd) {
      var sh = this.penShShell(this.$rccwsBridge && this.$rccwsBridge.Shell);
      if (!sh) return Promise.resolve('');
      if (typeof sh.execAsync === 'function') {
        try {
          return sh.execAsync(cmd).then(function (out) {
            var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
            return rcString(txt).trim();
          }, function () { return ''; });
        } catch (e0) {}
      }
      return Promise.resolve(this.rcShellRaw(cmd));
    },
    // sh -c '…' 内的安全路径（与 gallery 编辑器同款：双引号裹路径）
    rcShPathOk: function (p) { return !!p && p.indexOf("'") < 0 && p.indexOf('"') < 0; },
    rcFileSize: function (path) {
      var n = parseInt(this.rcShellRaw("sh -c 'wc -c < \"" + path + "\"'"), 10);
      return isNaN(n) || n < 0 ? -1 : n;
    },
    rcBaseName: function (path) {
      var parts = String(path || '').split('/');
      return parts[parts.length - 1] || 'file';
    },
    rcFmtBytes: function (n) {
      n = Number(n) || 0;
      if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + 'MB';
      if (n >= 1024) return (n / 1024).toFixed(0) + 'KB';
      return n + 'B';
    },
    onPickRcAttach: function () {
      this.rcAttachMenuOpen = !this.rcAttachMenuOpen;
    },
    onPickRcImage: function () {
      this.rcAttachMenuOpen = false;
      if (this.pendingRcImgs.length >= 3) { this.rcToast('图片最多 3 张'); return; }
      var self = this;
      try {
        if (this._rcGalleryHandler) { try { $falcon.off('tools_gallery', this._rcGalleryHandler); } catch (e0) {} }
        this._rcGalleryHandler = function (e) {
          try { $falcon.off('tools_gallery', self._rcGalleryHandler); } catch (e1) {}
          self._rcGalleryHandler = null;
          var p = '';
          if (e && typeof e.data === 'string') p = e.data;
          else if (e && e.data && typeof e.data === 'object') p = e.data.path || e.data.file || e.data.url || '';
          if (p) self.rcAddPickedImage(p);
        };
        $falcon.on('tools_gallery', this._rcGalleryHandler);
        $falcon.navTo('tools_gallery', { from: 'apps_rccws' });
      } catch (e) { this.rcToast('打不开相册'); }
    },
    rcAddPickedImage: function (path) {
      path = String(path || '').replace(/^file:\/\//, '');
      if (!path || !this.rcShPathOk(path)) { this.rcToast('路径不可用'); return; }
      if (this.pendingRcImgs.length >= 3) { this.rcToast('图片最多 3 张'); return; }
      for (var i = 0; i < this.pendingRcImgs.length; i++) {
        if (this.pendingRcImgs[i].path === path) { this.rcToast('这张已在待发列表'); return; }
      }
      var ext = path.split('.').pop().toLowerCase();
      var mimeMap = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
      var mime = mimeMap[ext] || '';
      var self = this;
      var work = path;
      // v2.0.65：整链异步（execAsync），读图/压缩期间不再冻 UI
      var t0 = Date.now();
      this.rcToast('正在读取图片…');
      this.rcShellRawAsync("sh -c 'wc -c < \"" + work + "\"'").then(function (szTxt) {
        var size = parseInt(szTxt, 10); if (isNaN(size) || size < 0) size = -1;
        var next = function () {
          if (!mime) { self.rcToast('不支持的图片格式'); return; }
          if (size <= 0) { self.rcToast('读不到图片'); return; }
          if (size > 4500000) { self.rcToast('图片太大（超过 4.5MB）'); return; }
          self.rcShellRawAsync("sh -c 'base64 -w 0 \"" + work + "\"'").then(function (data) {
            // base64 长度 ≈ ceil(size/3)*4：差太多 = 输出被截
            if (!data || data.length < size || data.length > 6 * 1024 * 1024) { self.rcToast('图片读取失败'); return; }
            // 预览/气泡用原路径（相册盘上文件，重启仍在）；data 用（可能压缩过的）
            // 工作副本——/tmp 只是过路的
            self.pendingRcImgs.push({ src: 'file://' + path, path: path, media_type: mime, data: data });
            self.rcToast('已加入 ' + self.pendingRcImgs.length + '/3 张');
          });
        };
        // 非 whitelist 格式、或原文件太大（base64 后要过桥 6MB 单张上限）：
        // ffmpeg 压成 1280 边 JPEG 再读（gallery 编辑器同款链路）
        var maybeCompress = function () { next(); };
        if (!mime || size > 4500000) {
          self.rcShellRawAsync("sh -c 'command -v ffmpeg >/dev/null 2>&1 && echo 1 || echo 0'").then(function (hasFf) {
            if (hasFf !== '1') { next(); return; }
            var tmp = '/tmp/rccws_img_' + t0 + '.jpg';
            self.rcShellRawAsync("sh -c 'ffmpeg -y -i \"" + work + "\" -vf \"scale=1280:-2\" -q:v 5 \"" + tmp + "\" >/dev/null 2>&1'").then(function () {
              self.rcShellRawAsync("sh -c 'wc -c < \"" + tmp + "\"'").then(function (tszTxt) {
                var tsz = parseInt(tszTxt, 10);
                if (!isNaN(tsz) && tsz > 0) { work = tmp; mime = 'image/jpeg'; size = tsz; }
                next();
              });
            });
          });
        } else { maybeCompress(); }
      });
    },
    onPickRcFile: function () {
      this.rcAttachMenuOpen = false;
      // 换皮版：文件管理页（tools_files）已移除，附件选择入口暂不可用
      this.rcToast('文件管理已移除');
    },
    rcAddPickedFile: function (path) {
      path = String(path || '').replace(/^file:\/\//, '');
      if (!path || !this.rcShPathOk(path)) { this.rcToast('路径不可用'); return; }
      if (this.pendingRcFiles.length >= 3) { this.rcToast('文件最多 3 个'); return; }
      for (var i = 0; i < this.pendingRcFiles.length; i++) {
        if (this.pendingRcFiles[i].path === path) { this.rcToast('这个文件已在待发列表'); return; }
      }
      var self = this;
      // v2.0.65：异步链（execAsync），base64 大文件不再冻 UI
      this.rcToast('正在读取文件…');
      this.rcShellRawAsync("sh -c 'wc -c < \"" + path + "\"'").then(function (szTxt) {
        var size = parseInt(szTxt, 10);
        if (isNaN(size) || size <= 0) { self.rcToast('读不到文件（空文件不支持）'); return; }
        if (size > 15 * 1024 * 1024) { self.rcToast('文件超过 15MB 上限'); return; }
        self.rcShellRawAsync("sh -c 'base64 -w 0 \"" + path + "\"'").then(function (data) {
          if (!data || data.length < size) { self.rcToast('文件读取失败'); return; }
          self.pendingRcFiles.push({ name: self.rcBaseName(path), size: size, path: path, data: data });
          self.rcToast('已加入 ' + self.pendingRcFiles.length + '/3 个');
        });
      });
    },
    rcRemovePendingImg: function (i) { this.pendingRcImgs.splice(i, 1); },
    rcRemovePendingFile: function (i) { this.pendingRcFiles.splice(i, 1); },

    // ===== 渲染辅助 =====
    // 工具条图标：从 "ToolName：brief" 里取工具名映射符号
    // 只用设备字体确定能渲染的字符：ASCII + 几何图形块（U+25A0-U+25FF）+ 基础箭头/数学符
    toolGlyphOf: function (text) {
      var name = rcString(text).split('：')[0].split(':')[0].trim();
      var map = {
        Bash: '$', Read: '▤', Grep: '◎', Glob: '▦',
        Edit: '◆', Write: '◆', NotebookEdit: '◆',
        WebFetch: '↓', WebSearch: '◎', Task: '▶',
        TodoWrite: '✓', AskUserQuestion: '?'
      };
      return map[name] || '◆';
    },

    // ===== Markdown 解析（参考 assis.vue，裁剪版）=====
    // 块级：``` 代码块 / # 标题1-6 / > 引用 / - * 有序无序列表 / --- 分割线
    // 行内：**加粗** *斜体* `行内代码` [链接](url)；流式时正文尾部带 ▌ 光标
    rcMdSegments: function (text) {
      var source = String(text || '');
      var parts = [];
      // 正则提为模块常量：原来每行都新建一个 RegExp（流式长回复每冲刷
      // 几百行 = 几百次正则编译，QuickJS 上很贵）
      var regex = RC_MD_SEG_RE;
      regex.lastIndex = 0;
      var last = 0, m;
      while ((m = regex.exec(source))) {
        if (m.index > last) parts.push({ type: 'text', text: source.slice(last, m.index) });
        if (m[1]) parts.push({ type: 'bold', text: m[1] });
        else if (m[2]) parts.push({ type: 'italic', text: m[2] });
        else if (m[3]) parts.push({ type: 'code', text: m[3] });
        else if (m[4]) parts.push({ type: 'link', text: m[4], url: m[5] });
        last = regex.lastIndex;
      }
      if (last < source.length) parts.push({ type: 'text', text: source.slice(last) });
      if (!parts.length) parts.push({ type: 'text', text: source });
      return parts;
    },
    rcMdLine: function (variant, text, prefix, indent, k) {
      return { type: 'line', variant: variant, prefix: prefix || '', indent: indent || 0, k: k, segments: this.rcMdSegments(text) };
    },
    rcMdBlocks: function (text, streaming, keyBase) {
      var base = keyBase || 0;
      var source = String(text || '');
      if (streaming) source += ' ▌';
      source = source.replace(/\r\n/g, '\n');
      var blocks = [];
      var lines = source.split('\n');
      var inCode = false, codeBuf = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var fence = line.match(/^\s*```(.*)$/);
        if (fence) {
          if (!inCode) { inCode = true; codeBuf = []; }
          else {
            if (codeBuf.length) blocks.push({ type: 'code', text: codeBuf.join('\n'), k: base + i });
            inCode = false;
          }
          continue;
        }
        if (inCode) { codeBuf.push(line); continue; }
        var trimmed = line.trim();
        if (!trimmed) {
          if (blocks.length && blocks[blocks.length - 1].type !== 'spacer') blocks.push({ type: 'spacer', k: base + i });
          continue;
        }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) { blocks.push({ type: 'hr', k: base + i }); continue; }
        var h = trimmed.match(/^(#{1,6})\s+(.+)$/);
        if (h) { var lv = h[1].length > 3 ? 3 : h[1].length; blocks.push(this.rcMdLine('heading' + lv, h[2], '', 0, base + i)); continue; }
        var q = line.match(/^\s*>\s?(.*)$/);
        if (q) { blocks.push(this.rcMdLine('quote', q[1], '', Math.floor((line.length - line.replace(/^\s+/, '').length) / 2), base + i)); continue; }
        var ul = line.match(/^(\s*)[-*+]\s+(.+)$/);
        if (ul) { blocks.push(this.rcMdLine('list', ul[2], '• ', Math.floor(ul[1].length / 2), base + i)); continue; }
        var ol = line.match(/^(\s*)(\d+)[.、]\s+(.+)$/);
        if (ol) { blocks.push(this.rcMdLine('list', ol[3], ol[2] + '. ', Math.floor(ol[1].length / 2), base + i)); continue; }
        blocks.push(this.rcMdLine('paragraph', line, '', 0, base + i));
      }
      if (inCode && codeBuf.length) blocks.push({ type: 'code', text: codeBuf.join('\n'), k: base + lines.length });
      return blocks;
    },
    // 流式块裁剪：块数上限 + 单块字符上限。代码块可能一次几千字，Weex 单个
    // text 节点每次冲刷都要重排版——只留尾部，其余用省略行顶替
    _trimStreamBlocks: function (blocks, from, total) {
      var out = [];
      var chars = 0;
      for (var i = blocks.length - 1; i >= from; i--) {
        var b = blocks[i];
        var n = b.type === 'code' ? (b.text || '').length : 0;
        if (n > RC_MD_BLOCK_CHARS && !b.__trimmed) {
          var tail = b.text.slice(-RC_MD_BLOCK_CHARS);
          var omitted = b.text.length - RC_MD_BLOCK_CHARS;
          b = { type: 'code', text: '…（前方 ' + omitted + ' 字已省略）\n' + tail, k: b.k, __trimmed: true };
          n = b.text.length;
        }
        if (out.length > 0 && chars + n > RC_MD_STREAM_WINDOW) break;
        out.unshift(b);
        chars += n;
        if (out.length >= RC_MD_STREAM_BLOCKS) break;
      }
      if (out.length < blocks.length - from || total > 0) {
        var hidden = (blocks.length - from) - out.length;
        out.unshift({ type: 'line', variant: 'more', prefix: '', indent: 0, k: 'more',
          segments: [{ type: 'text', text: total > 0
            ? '▲ 前方约 ' + total + ' 行生成中，完成后显示全文'
            : '▲ 前方 ' + hidden + ' 块生成中，完成后显示全文' }] });
      }
      return out;
    },
    mdBlocksOf: function (m) {
      var streaming = m.state === 'streaming';
      // 缓存键用「长度+尾12字符+态」而非全文拼接：整页每次冲刷会对每条
      // 消息各拼一次全文（200 条长消息=几 MB 字符串搬运，纯浪费）
      var raw = m.text || '';
      var ref = raw.length + '|' + (streaming ? 's' : 'd') + '|' + raw.slice(-12);
      if (m.__mdRef === ref && m.__mdBlocks) return m.__mdBlocks;

      var source = raw;
      var keyBase = 0;
      var omittedLines = 0;
      if (streaming && source.length > RC_MD_STREAM_WINDOW) {
        // 只解析尾部字符窗口：整篇全文每 240ms 重解析会把 QuickJS 单线程
        // 吃满（回复越长单次越贵），这是「流式一跑整机卡死」的主因
        var start = source.length - RC_MD_STREAM_WINDOW;
        var nl = source.indexOf('\n', start);
        start = nl < 0 ? source.length : nl + 1;
        var prefix = source.slice(0, start);
        // 行数用 indexOf 数（原生扫描、不分配大数组）
        var li = -1;
        while ((li = prefix.indexOf('\n', li + 1)) >= 0) omittedLines++;
        keyBase = omittedLines;
        source = rcUnclosedFence(prefix) ? '```\n' + source.slice(start) : source.slice(start);
      }

      var blocks = this.rcMdBlocks(source, streaming, keyBase);
      if (streaming) {
        blocks = this._trimStreamBlocks(blocks, 0, omittedLines);
      } else if (!m.__mdFull && blocks.length > 130) {
        // 已完成消息块上限从 190 收到 120：流式期间每次冲刷整页 render 都会
        // 给窗口内每条消息重建块 VNode，几条百块长回复叠在一起就是几千个
        // VNode/次（QuickJS 上光分配就吃掉一大截 CPU）。120 块约 120 行，
        // 一屏 260px 足够；要看全文点「展开」
        var hidden = blocks.length - 120;
        blocks = blocks.slice(-120);
        blocks.unshift({ type: 'line', variant: 'more', prefix: '', indent: 0, k: 'more',
          segments: [{ type: 'text', text: '▲ 前方 ' + hidden + ' 块已折叠，点击展开全文' }] });
      }
      m.__mdRef = ref;
      m.__mdBlocks = blocks;
      return blocks;
    },
    // 「已折叠，点击展开」行：done 块放全文（__mdFull 非预置键，须 $set
    // 触发渲染；同时清块缓存让 mdBlocksOf 重算）
    onMdLineTap: function (m, blk) {
      if (!m || !blk || blk.variant !== 'more' || m.state === 'streaming') return;
      m.__mdBlocks = null;
      m.__mdRef = '';
      this.$set(m, '__mdFull', true);
    },
    segCls: function (seg) {
      if (!seg) return '';
      if (seg.type === 'bold') return 'md-bold';
      if (seg.type === 'italic') return 'md-italic';
      if (seg.type === 'code') return 'md-code';
      if (seg.type === 'link') return 'md-link';
      return '';
    },

    // ===== 消息复制（参考 chaty.vue：点击弹出选项框 → 写入剪贴板历史）=====
    // 行内片段点击：只响应行内代码（`code`），普通文本不弹
    onMdSegClick: function (seg, event) {
      if (!seg || seg.type !== 'code' || !seg.text) return;
      this.openMsgMenu(seg.text, event);
    },
    // 从事件里取触点坐标（chaty 同款兼容链：changedTouches/touches/data/detail）
    getMsgPoint: function (e) {
      var candidates = [e, e && e.changedTouches && e.changedTouches[0],
                        e && e.touches && e.touches[0], e && e.data, e && e.detail];
      for (var i = 0; i < candidates.length; i++) {
        var item = candidates[i] || {};
        var x = item.pageX, y = item.pageY;
        if (x === undefined || y === undefined) { x = item.screenX; y = item.screenY; }
        if (x === undefined || y === undefined) { x = item.x; y = item.y; }
        x = parseFloat(x); y = parseFloat(y);
        if (!isNaN(x) && !isNaN(y)) return { x: x, y: y };
      }
      return null;
    },
    // 菜单弹在触点左上侧；本机是横屏短屏（weex 约 750x415），夹紧防出界
    openMsgMenu: function (text, event) {
      var t = rcString(text); // 保留原文（代码首尾空白不动），只拦全空
      if (!t.trim()) return;
      var point = this.getMsgPoint(event);
      var left = point ? point.x - 70 : 280;
      var top = point ? point.y - 54 : 140;
      this.msgMenu = { visible: true, text: t,
                       left: Math.max(84, Math.min(560, left)),
                       top: Math.max(16, Math.min(320, top)) };
    },
    closeMsgMenu: function () {
      this.msgMenu.visible = false;
      this.msgMenu.text = '';
    },
    doMsgMenuCopy: function () {
      var text = this.msgMenu.text;
      this.closeMsgMenu();
      if (!text) return;
      this.rcToast(this.rcCopyText(text) ? '已复制' : '复制失败');
    },
    // 与 chaty/键盘工具同约定：写入 tools_clipboard_history（键盘可粘贴）
    rcCopyText: function (text) {
      var value = String(text || '');
      if (!value) return false;
      try {
        var arr = [];
        if (this.$rccwsDbase) {
          var r = this.$rccwsDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(value);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(value);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$rccwsDbase) this.$rccwsDbase.write('tools_clipboard_history', arr);
        return true;
      } catch (e) {
        return false;
      }
    },

    // ===== 顶栏/设置 =====
    toggleSettings: function () { this.rcAttachMenuOpen = false; this.showSettings = !this.showSettings; },
    // UI 设置：消息区左右边距（键盘输入数字，夹紧 16–120）
    editMsgPad: function () {
      var self = this;
      self.callKeyboard(String(self.rcUiPadX), function (val) {
        if (val === undefined || val === null) return;
        var px = parseInt(rcString(val).replace(/[^0-9]/g, ''), 10);
        if (isNaN(px)) { self.rcToast('请输入数字'); return; }
        px = Math.min(120, Math.max(16, px));
        self.rcUiPadX = px;
        self.saveRccwsSettings();
        self.rcToast('消息区左右边距：' + px + 'px');
      });
    },
    // UI 设置：工具行边框开关（关 = 仅灰色文本）
    toggleToolFrame: function () {
      this.rcUiToolFrame = !this.rcUiToolFrame;
      this.saveRccwsSettings();
    },
    toggleSessionList: function () {
      // 会话抽屉属于 CC 视图：打开即切回
      this.kxViewActive = false;
      this.rcAttachMenuOpen = false; // v2.0.56 菜单是全屏遮罩，切换前必须收
      this.sessionListOpen = !this.sessionListOpen;
      // 抽屉打开立即静默拉一次（周期轮询已随连接常驻，见 onRccwsConnected）——
      // 其它客户端的会话帧不会发到本连接，运行中/未读/备注只能靠 sessions.list 同步
      if (this.sessionListOpen) this.refreshSessionsSilent();
    },
    refreshSessionsSilent: function () {
      if (!this.rcWsConnected) return;
      this._sessListSilent = true; // onSessionsList 消费后复位：自动拉取不弹 toast
      this.rcSend('sessions.list', {});
    },
    // 页面级常驻轮询（连接期间）：抽屉关着/卡西视图下也保持列表新鲜；
    // 连接建立启动、断开与页面销毁停止（幂等）
    startSessPoll: function () {
      this.stopSessPoll();
      var self = this;
      this._sessPollTimer = setInterval(function () { self.refreshSessionsSilent(); }, 15000);
    },
    stopSessPoll: function () {
      if (this._sessPollTimer) { clearInterval(this._sessPollTimer); this._sessPollTimer = null; }
    },
    onConnectClick: function () {
      if (!rcString(this.rcToken).trim()) { this.rcToast('请先填写 Token'); return; }
      this.rcConnect();
    },
    onDisconnectClick: function () { this.rcDisconnect(); },

    // ===== 连接生命周期回调（mixin 调用）=====
    onRccwsConnected: function () {
      this._rcLiveInit();
      if (this.rcSessionId) {
        // 连接/重连不动本地消息区；万一当前是空的（页面重建后还没载入），
        // 先把本地历史补上屏，再等服务端增量同步 —— 不会清掉已有内容
        if (!this.msgs.length && this.loadLocalMessages(this.rcSessionId)) {
          this.scrollBottom();
        }
        // 断线前正在生成（流式块冻结中）：静默接管，不插「已连接」行——
        // 它会卡在续写正文中间，把消息视觉上截开
        if (!this.streamingMsg) this.pushSys('已连接，正在认领会话 ' + this.rcSessionId);
        // 连接时一次性对表（增量）：各会话只补本地水位之后的消息，attach
        // 接管当前会话（未答 ask 重发 + turn 状态）；之后全程广播实时记账，
        // 切换会话零网络往返、零补推
        this.rcSend('sessions.sync', { marks: this._rcMidMap(), attach: this.rcSessionId,
          permission_mode: this.permModeParam() }); // 旧会话无 sess.json 时的等级兜底
      } else {
        this.pushSys('已连接，点击「＋ 新会话」开始');
      }
      // 连接即静默拉一次会话列表：未读数更新 + 各会话水位实时对表
      // （落后的在 onSessionsList 里自动排后台增量补齐）
      this.refreshSessionsSilent();
      // 常驻轮询随连接启动：抽屉关着/卡西视图下列表也保持新鲜（后台模式经
      // _handleBgStateChange 边沿同样到这里）
      this.startSessPoll();
      // 卡西：全量对表统一流水（kx.history；本地多出的条目回传补报）
      this.kxOnConnected();
      // pen-sh 待投回执补投（断线竞态时 claim 已写、发送失败入队的那批）
      try { this.penShFlushPending('page'); } catch (e) {}
    },
    onRccwsDisconnected: function () {
      // 断线不立即封口/插中断线：CLI 常驻，轮大概率还在服务端继续跑，
      // 重连接管后同一流式块可无缝续写（streamingMsg 冻结待判）。
      // 真死掉的轮（服务端也结束了）由重连后 session_ready(turn_active=false)
      // 判定后再封口补中断线
      this.turnRunning = false;
      this.rcLoadingSession = false;
      this.stopSessPoll(); // 轮询随连接走，断开即停（重连后 onRccwsConnected 再起）
      this.kxOnDisconnected(); // 卡西回合诚实收口（结果若完成会进流水，重连可见）
    },
    onRccwsRequestTimeout: function (action, echo) {
      // 卡西回合超时（rcSend 兜底定时器；kx_step 不清它时由卡西层自检兜）
      if (action === 'kx.chat') { this.kxOnRequestTimeout(echo); return; }
      // 渠道测试/模型拉取有自己的结果展示位，不走消息区的系统行
      if (action === 'channel.test') {
        this.channelTesting = false;
        this.channelTestOk = false;
        this.channelTestResult = '✗ 测试超时（20s 无响应）';
        return;
      }
      if (action === 'channel.models') {
        this.rcModelsLoading = false;
        this.rcToast('拉取超时（15s 无响应）');
        return;
      }
      this.pushSys(action + ' 请求超时');
      if (action === 'send') {
        this._flushDeltaNow(); // 半截正文留在消息区：缓冲先进块落盘再收口
        this.saveLocalMessages();
        this.insertOpenWorkdiv();
        this.turnRunning = false;
        this.streamingMsg = null;
        this._dropDeltaBuf();
      }
      this.rcLoadingSession = false;
    },

    // ===== 会话管理 =====
    onNewSessionClick: function () {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      this.sessionListOpen = false; // 抽屉收起，回到对话
      // 旧会话收尾：缓冲冲进块后立即落盘（半截正文/脏块不带走也不丢），再切
      this._flushDeltaNow();
      this.saveLocalMessages();
      this._cancelPendingMsgSave();
      var sid = rcShortId(Date.now());
      this.streamingMsg = null; // 同 onPickSession：旧会话的流式块不能带进新会话
      this._dropDeltaBuf();
      this.turnRunning = false;
      this.rcLoadingSession = false; // 新会话没有拉数据过程
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this._notifyBgEngine('set_active', { sid: sid }); // 后台引擎据此判断「别的会话」事件要不要推通知
      this.rcSend('new_session', { session_id: sid, permission_mode: this.permModeParam(), channel: this.rcChannel || undefined, model: this.channelBoundModel(this.rcChannel) || undefined });
      this.msgs = [];
      this.msgRenderLimit = 30; // 新会话：渲染窗口回尾部 30 条
      this.askMap = {};
      this.selChoices = [];
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      this.scheduleMsgSave();
      this.pushSys('正在创建会话 ' + sid);
    },
    onPickSession: function (sid) {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      if (sid === this.rcSessionId) { this.sessionListOpen = false; this.kxViewActive = false; return; }
      this.sessionListOpen = false; // 选中即收抽屉
      this.kxViewActive = false;    // 选中会话即回 CC 视图
      this._rcResendText = ''; // 补发暂存属于旧会话，切走即弃
      // 先把 delta 缓冲冲进块（标脏）再落盘：缓冲里 ≤120ms 的尾巴不冲就丢
      this._flushDeltaNow();
      this.saveLocalMessages();
      this._cancelPendingMsgSave(); // 挂起的延迟落盘不能再带着旧会话的上下文跑
      // 关键：流式块/轮次状态是「当前会话」的，切走必须一起清——
      // 否则新会话的 delta 会追加进旧会话的游离消息对象，两轮正文串页
      this.streamingMsg = null;
      this._dropDeltaBuf();
      this.turnRunning = false; // 还在跑的会话由广播帧实时把 running 置回
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this._notifyBgEngine('set_active', { sid: sid }); // 同上：前台正看这个会话
      this.markSessRead(sid); // 打开会话 = 未读清零
      this.msgs = [];
      this.msgRenderLimit = 30; // 新会话：渲染窗口回尾部 30 条
      this.askMap = {};
      this.selChoices = [];
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      // QQ 式切换 = 纯本地秒开：连接期间所有会话的内容帧已实时落仓
      // （页面看别的会话时 / 后台引擎独守时都在记），零网络往返零补推；
      // 挂起的提问卡片也在仓里，切过去立即能答，不会再被补推淹没。
      // 只有本地从没有过记录（远端新建还没同步到/重建过）才拉一次兜底
      var hasLocal = this.loadLocalMessages(sid);
      if (hasLocal) {
        this.rcLoadingSession = false;
        this.scrollBottom();
        return;
      }
      this.rcLoadingSession = true;
      this.rcSend('new_session', { session_id: sid, resume: true, permission_mode: this.permModeParam() });
      this.scrollBottom();
    },
    // 修复被污染的本地记录：清空该会话本地分片 + 水位，重新 resume 全量拉取
    // （服务端 turnlog 是干净的权威源；本地旧轮如有窗口外更早内容会一并丢弃）
    onRebuildLocalClick: function () {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('无活动会话'); return; }
      if (this.turnRunning) { this.rcToast('生成中不能重建，等本轮结束'); return; }
      var sid = this.rcSessionId;
      try { rcMsgClear(this.$rccwsDbase, sid); } catch (e) {}
      this._cancelPendingMsgSave(); // 清仓后挂起的延迟落盘不能再把旧块写回来
      if (this._rcHistWm && this._rcHistWm[sid] !== undefined) {
        delete this._rcHistWm[sid];
        this._persistHistWm();
      }
      this.msgs = [];
      this.msgRenderLimit = 30; // 新会话：渲染窗口回尾部 30 条
      this.askMap = {};
      this.selChoices = [];
      this.streamingMsg = null;
      this._dropDeltaBuf();
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      this.pushSys('本地记录已清空，正在全量重拉');
      this.rcLoadingSession = true;
      this.rcSend('new_session', { session_id: sid, resume: true, permission_mode: this.permModeParam() });
    },
    onDropSessionClick: function () {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('无活动会话'); return; }
      this.rcSend('drop_session', { session_id: this.rcSessionId });
      this._flushDeltaNow(); // 销毁前同样先冲缓冲落盘，本地分片留个完整终态
      this.saveLocalMessages();
      this._cancelPendingMsgSave();
      this.streamingMsg = null;
      this._dropDeltaBuf();
      this.turnRunning = false;
      this.msgs = [];
      this.msgRenderLimit = 30; // 新会话：渲染窗口回尾部 30 条
      this.askMap = {};
      this.selChoices = [];
      this.pushSys('已请求销毁会话');
    },
    onRefreshSessions: function () {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      this.rcSessionsLoading = true;
      this.rcSend('sessions.list', {});
    },
    rememberSession: function (sid) {
      var arr = this.rcSessionHistory || [];
      // 只在首次出现（新建）时置顶；切换会话不重排，列表保持创建顺序稳定
      if (arr.indexOf(sid) >= 0) return;
      arr.unshift(sid);
      this.rcSessionHistory = arr.slice(0, 30);
      this.saveRccwsSettings();
    },

    // ===== 会话状态（列表的标题/运行中/未读标记）=====
    // Vue2 新增 key 不响应：每次整体替换对象触发重渲染
    sessUnread: function (sid) {
      var e = this.rcSessState[sid];
      return e ? (parseInt(e.unread, 10) || 0) : 0;
    },
    sessRunning: function (sid) {
      return !!(this.rcSessState[sid] && this.rcSessState[sid].running);
    },
    // 列表标题：卡西名册备注（服务端权威）> 本地/回填标题 > 短 ID
    sessTitle: function (sid) {
      var e = this.rcSessState[sid];
      if (e && e.remark) return e.remark;
      if (e && e.title) return e.title;
      var s = rcString(sid);
      return s.length > 10 ? s.slice(0, 10) + '…' : (s || '未命名');
    },
    // 摘要行：最近一条回复（后台 lastText）；空则显示会话身份
    sessSummary: function (sid) {
      var e = this.rcSessState[sid];
      if (e && e.lastText) return e.lastText;
      return sid === this.rcSessionId ? '当前会话' : '历史会话';
    },
    // 右上角时间：今天 HH:MM，更早 M月d日
    sessTime: function (sid) {
      var e = this.rcSessState[sid];
      var t = e && e.lastTime ? Number(e.lastTime) : 0;
      if (!t) return '';
      var d = new Date(t);
      var now = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
        return pad(d.getHours()) + ':' + pad(d.getMinutes());
      }
      return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    },
    saveSessState: function () {
      // 落盘去抖（1s 尾随）：流式期高频状态变更不再每帧写盘
      var self = this;
      if (this._sessSaveTimer) return;
      this._sessSaveTimer = setTimeout(function () {
        self._sessSaveTimer = null;
        if (!self.$rccwsDbase) return;
        try { self.$rccwsDbase.write(RCCWS_SESS_STATE_KEY, self.rcSessState); } catch (e) {}
      }, 1000);
    },
    setSessState: function (sid, patch, clearUnread, bumpUnread) {
      if (!sid) return;
      var cur = this.rcSessState[sid] || { running: false, unread: 0, lastText: '', lastTime: 0, title: '' };
      var e = Object.assign({}, cur);
      if (patch && patch.running !== undefined) e.running = patch.running === true;
      // 标题三级：forceTitle（本地最后一轮）覆盖并标记本地来源；
      // 无标题时回填；已有标题但非本地来源（服务端兜底的）允许随刷新更新；
      // 本地标题（titleLocal）只认 forceTitle，不被服务端回填冲掉
      if (patch && patch.title !== undefined && patch.title &&
          (patch.forceTitle || !e.title || e.titleLocal !== true)) {
        e.title = patch.title;
        if (patch.forceTitle) e.titleLocal = true;
      }
      if (patch && patch.lastText !== undefined) { e.lastText = patch.lastText; e.lastTime = Date.now(); }
      // 备注（session_remark）：服务端名册权威，sessions.list / session_remark 帧都走这里
      if (patch && patch.remark !== undefined) e.remark = rcString(patch.remark);
      if (patch && patch.lastTurn !== undefined) e.lastTurn = patch.lastTurn; // 服务端 last_turn_at（秒），跨客户端未读判据
      if (clearUnread) e.unread = 0;
      else if (bumpUnread) e.unread = (parseInt(e.unread, 10) || 0) + 1; // 非当前会话跑完/提问：涨未读
      // 等价短路：非当前会话的 delta/thinking 帧每帧都 patch {running:true}，
      // 状态没变就不换引用不落盘——否则 = 每帧整页重渲染 + 每帧写盘
      var changed = false;
      for (var ck in e) { if (e[ck] !== cur[ck]) { changed = true; break; } }
      if (!changed) return;
      var st = Object.assign({}, this.rcSessState);
      st[sid] = e;
      this.rcSessState = st;
      this.saveSessState();
    },
    markSessRead: function (sid) {
      // 读过的同时抬升 lastTurn 水位：这轮已经看过，后续 sessions.list 不再补未读
      this.setSessState(sid, { lastTurn: Math.floor(Date.now() / 1000) }, this.sessUnread(sid) > 0);
    },
    // 一键全读（v2.0.53）：清掉所有会话未读角标
    onReadAllSessions: function () {
      var st = this.rcSessState || {};
      var changed = false;
      var self = this;
      Object.keys(st).forEach(function (sid) {
        var e = st[sid];
        if (e && (parseInt(e.unread, 10) || 0) > 0) {
          var patch = Object.assign({}, e);
          patch.unread = 0;
          var next = Object.assign({}, self.rcSessState);
          next[sid] = patch;
          self.rcSessState = next;
          changed = true;
        }
      });
      if (changed) this.saveSessState();
      this.rcToast(changed ? '已清理全部未读' : '没有未读会话');
    },
    // 置顶切换（v2.0.53）：进列表头、持久化到设置
    sessTop: function (sid) {
      return (this.rcSessTopList || []).indexOf(sid) >= 0;
    },
    onToggleSessTop: function (sid) {
      var arr = (this.rcSessTopList || []).slice(0);
      var idx = arr.indexOf(sid);
      if (idx >= 0) {
        arr.splice(idx, 1);
        this.rcToast('已取消置顶');
      } else {
        arr.unshift(sid); // 新置顶排最前
        this.rcToast('已置顶');
      }
      this.rcSessTopList = arr;
      this.saveRccwsSettings();
    },

    // ===== 消息渲染辅助 =====
    pushMsg: function (role, fields) {
      msgSeq += 1;
      // _collapsed/_expanded 预置（Vue2 后加 key 不响应）：折叠状态切换要用
      var m = Object.assign({ id: 'm' + msgSeq, role: role, time: Date.now(), _collapsed: false, _expanded: false }, fields || {});
      this.msgs.push(m);
      this.scrollBottom();
      this.scheduleMsgSave();
      return m;
    },
    pushSys: function (text) { this.pushMsg('sys', { text: text }); },
    scrollBottom: function () {
      var self = this;
      if (!this.$page || !this.$page.$dom || !this.$page.$dom.scrollToElement) return;
      // 合并：一个窗口内多次调用只滚最后一次（切换会话时多条路径都触发滚动，
      // 反复 scrollToElement 在长列表上是可见的跳动；流式输出时天然节流）
      if (this._scrollTimer) { clearTimeout(this._scrollTimer); this._scrollTimer = null; }
      this.$nextTick(function () {
        if (self._scrollTimer) { clearTimeout(self._scrollTimer); self._scrollTimer = null; }
        // 50ms：等 Weex 完成 200 条级别的首帧布局再滚，否则滚到中间位置又回跳
        self._scrollTimer = setTimeout(function () {
          self._scrollTimer = null;
          try {
            var el = self.$refs.msgBottomAnchor;
            if (el) self.$page.$dom.scrollToElement(el, { offset: -12 });
          } catch (e) {}
        }, 50);
      });
    },

    // ===== 本地消息持久化（按 session 分片，参考 chaty 模式）=====
    scheduleMsgSave: function () {
      var self = this;
      // 纯尾随去抖会被流式期间 120ms 一度的 delta 冲刷无限推迟（每次都重置
      // 定时器，永远到不了点）：距上次落盘超 1.2s 就立即写——写的是尾部就地
      // 替换，量可控；否则照旧 400ms 尾随
      if (Date.now() - (this._msgSaveLastAt || 0) >= 1200) { this.saveLocalMessages(); return; }
      if (this._msgSaveTimer) clearTimeout(this._msgSaveTimer);
      this._msgSaveTimer = setTimeout(function () {
        self._msgSaveTimer = null;
        self.saveLocalMessages();
      }, 400);
    },
    saveLocalMessages: function () {
      if (!this.$rccwsDbase || !this.rcSessionId || !this.msgs) return;
      this._msgSaveLastAt = Date.now();
      // 本地为主力：新消息追加进尾部分片；已落盘但继续变化的消息（流式块
      // 首存后还在长正文/封口）按 id 就地替换。sys/workdiv 不落盘。
      var fresh = [];
      var refs = [];
      var dirty = [];
      for (var i = 0; i < this.msgs.length; i++) {
        var m = this.msgs[i];
        if (!m) continue;
        // sys 行（已连接/会话就绪/补推 N 条…）是连接过程的瞬时提示，不落盘；
        // workdiv 是本地派生的折叠分割线，重开时重新推导，也不落盘
        if (m.role === 'sys' || m.role === 'workdiv') { m._saved = true; m._dirty = false; continue; }
        if (!m._saved) {
          var s = rcNormalizeMsgForStore(m);
          if (s) {
            fresh.push(s);
            refs.push(m);
          }
          // 空 thinking 块 normalize 丢弃：不标 _saved，等正文到了按新条目存
        } else if (m._dirty) {
          var s2 = rcNormalizeMsgForStore(m);
          if (s2) dirty.push(s2);
          m._dirty = false; // 脏标记随本次保存消费（未命中扫描窗的走追加兜底）
        }
      }
      if (fresh.length === 0 && dirty.length === 0) return; // 没有新内容：零写入
      try {
        if (dirty.length) {
          var missed = rcMsgReplaceByIds(this.$rccwsDbase, this.rcSessionId,
            this.msgEndShard < 0 ? 0 : this.msgEndShard, dirty);
          for (var d = 0; d < missed.length; d++) fresh.push(missed[d]);
        }
        if (fresh.length) {
          var res = rcMsgAppend(this.$rccwsDbase, this.rcSessionId,
            this.msgEndShard < 0 ? 0 : this.msgEndShard, fresh);
          this.msgEndShard = res.shard;
          for (var r = 0; r < refs.length; r++) refs[r]._saved = true;
        }
      } catch (e) {}
    },
    // 打开/切换会话时从本地读最近窗口；返回是否读到了历史。
    // 本地为主力：首屏只读 1 个分片（最近 200 条）保证秒开，更早的走「加载更早」
    loadLocalMessages: function (sid) {
      if (!this.$rccwsDbase || !sid) return false;
      // 实时仓的防抖缓冲先冲盘：非当前会话期间记的条目要一并进窗口
      this._rcLiveInit();
      try { rcLiveFlush(this._rcLive, this.$rccwsDbase, sid); } catch (e) {}
      var win;
      try { win = rcMsgReadWindow(this.$rccwsDbase, sid, 1); } catch (e) { win = null; }
      if (!win || !win.messages || win.messages.length === 0) return false;
      this.msgStartShard = win.startShard;
      this.msgEndShard = win.endShard;
      this.msgHasOlder = win.hasOlder;
      var list = win.messages;
      // 同 id 重复条目去重：位置取首见、内容取后见——脏替换未命中扫描窗时
      // 全量条目会兜底追加（旧半截在前、新全文在后），后见为准才不读半截
      var seenIds = {};
      var uniq = [];
      for (var k = 0; k < list.length; k++) {
        var mm = list[k] || {};
        var mid = mm.id || 'x' + k;
        if (seenIds[mid] === undefined) {
          seenIds[mid] = uniq.length;
          uniq.push(mm);
        } else {
          uniq[seenIds[mid]] = mm;
        }
      }
      list = uniq;
      // 历史版本存进过 sys 提示行：载入时一并滤掉，把存量垃圾清干净
      var nonSys = [];
      for (var w = 0; w < list.length; w++) {
        if ((list[w] || {}).role === 'sys') continue;
        nonSys.push(list[w]);
      }
      list = nonSys;
      // 接缝合并（v3）：两类重复吸收——
      // A. 客户端临时半块（m+纯数字 id，切走时未封口的流式半截）：被任一
      //    更靠后的权威 cc 以前缀覆盖即丢（≥8 字）
      // B. 分段重复（v3 final 兜底推了全文条目、或历史残留的分段+全文并存）：
      //    任一条 cc 的全文被另一条更靠后的 cc 以【子串】形式完整包含即丢
      //    （≥16 字，防「好的」类短句跨轮误伤）
      var seam = [];
      for (var g = 0; g < list.length; g++) {
        var cur = list[g] || {};
        if (cur.role === 'cc' && cur.text) {
          var ct3 = rcString(cur.text);
          var clen = ct3.length;
          if (clen >= 8) {
            var covered = false;
            // 只往后扫 16 条：重复条目来自尾部追加兜底，覆盖者必在近旁；
            // 全量 O(n²)×长文 indexOf 在 200 条窗上是秒级纯 JS 卡顿
            var seamEnd = Math.min(list.length, g + 17);
            for (var h = g + 1; h < seamEnd; h++) {
              var lat = list[h] || {};
              if (lat.role !== 'cc' || !lat.text) continue;
              var lt3 = rcString(lat.text);
              if (clen >= 16) {            // 规则 B：子串包含，容器不限身份
                if (lt3.indexOf(ct3) >= 0) { covered = true; break; }
              } else if (!/^m\d+$/.test(rcString(lat.id))) {
                // 规则 A：短半块只认权威（live 补录/真 mid/历史合入）的前缀
                if (lt3.slice(0, clen) === ct3) { covered = true; break; }
              }
            }
            if (covered) continue;
          }
        }
        seam.push(cur);
      }
      list = seam;
      msgSeq += list.length;
      // 整体一次性替换而非逐条 push：切换会话时逐条进响应式数组会触发
      // 中间态渲染（长列表下肉眼可见的跳动/闪烁）
      var arr = [];
      // 提问答复映射：卡片可能是非当前时实时落仓的（落仓时未答），答复/超时
      // 状态由映射回放；卡片绑上所属会话 id（答复请求要用，不依赖当前会话）
      var ansMap = rcReadAskAns(this.$rccwsDbase);
      for (var i = 0; i < list.length; i++) {
        var m = list[i] || {};
        // _saved：这些条目本就来自本地存储，保存时跳过（追加式只写新增）
        var x = Object.assign({ id: 'm' + (msgSeq - list.length + i + 1), role: 'sys', _saved: true, _collapsed: false, _expanded: false }, m);
        if (x.role === 'ask') {
          x.sid = sid;
          var ans = rcString(ansMap[x.askId]);
          if (ans && !x.answered) {
            x.answered = true;
            x.answeredLabel = ans === 'allow' ? '允许' : (ans === 'deny' ? '拒绝' : '超时自动拒绝');
          }
        }
        arr.push(x);
      }
      this.msgs = arr;
      this.msgRenderLimit = 30; // 切会话重置渲染窗口：首屏只出尾部 30 条
      this.applyCollapseOnLoad();
      return true;
    },
    // 渲染扩窗（内存里已载的条目，不碰盘）：一次 +60，防一次全量又卡死
    showMoreRenderMsgs: function () {
      this.msgRenderLimit += 60;
    },
    onLoadOlderMessages: function () {
      if (!this.$rccwsDbase || !this.rcSessionId) return;
      var win;
      try { win = rcMsgReadWindow(this.$rccwsDbase, this.rcSessionId, 2, this.msgStartShard - 1); } catch (e) { win = null; }
      if (!win || !win.messages || win.messages.length === 0) {
        this.msgHasOlder = false;
        return;
      }
      var older = win.messages;
      var injected = [];
      for (var i = 0; i < older.length; i++) {
        var m = Object.assign({ id: 'h' + Date.now() + '_' + i, role: 'sys', _saved: true, _collapsed: false, _expanded: false }, older[i]);
        injected.push(m);
      }
      this.msgs = injected.concat(this.msgs);
      msgSeq += older.length;
      this.applyCollapseOnLoad();
      // 新载的 older 在数组头部：渲染窗口同步前移 60，让用户看到刚载的内容
      // （不全开——一次渲染整分片又是一次数千节点冻结）
      this.msgRenderLimit += 60;
      this.msgStartShard = win.startShard;
      // 注意：msgEndShard（追加尾部）不动——翻页窗口的 endShard 比尾部旧，
      // 回写会把追加位置倒退到老分片，造成覆盖写
      this.msgHasOlder = win.hasOlder;
      this.scrollBottom();
    },
    toggleAutoAllow: function () {
      this.autoAllowPermissions = !this.autoAllowPermissions;
      this.saveRccwsSettings();
      // 不再前端逐条自动审批（省一次往返延迟）：直接切 CLI 的权限等级，
      // bypassPermissions 下工具权限由 Claude Code 本地放行，permission ask 根本不来
      var mode = this.autoAllowPermissions ? 'bypassPermissions' : 'default';
      if (this.rcWsConnected && this.rcSessionId) {
        this.rcSend('set_permission', { session_id: this.rcSessionId, mode: mode });
      }
      this.rcToast(this.autoAllowPermissions ? '已切换：工具权限由 CLI 直接放行' : '已切换：恢复逐条询问');
    },
    // new_session 期望的权限等级：新会话直接按此等级拉起 CLI，省一次 set_permission
    permModeParam: function () {
      return this.autoAllowPermissions ? 'bypassPermissions' : 'default';
    },
    // ===== 模型渠道 =====
    channelOf: function (name) {
      for (var i = 0; i < this.rcChannels.length; i++) {
        if (this.rcChannels[i] && this.rcChannels[i].name === name) return this.rcChannels[i];
      }
      return null;
    },
    // 渠道列表拉取（进渠道分栏时触发；静默，无 toast）
    refreshChannels: function () {
      if (this.rcWsConnected) this.rcSend('channels.list', {});
    },
    // ===== 渠道管理（上游端点 + API Key，服务端持久化到 config.json）=====
    // 键盘逐项输入一串字段；任一步取消（键盘返回 null）即整体放弃
    promptSeries: function (fields, acc, done) {
      var self = this;
      if (!fields.length) { done(acc); return; }
      var f = fields[0];
      self.callKeyboard(rcString(f.init), function (val) {
        if (val === null || val === undefined) return;
        acc[f.key] = rcString(val);
        self.promptSeries(fields.slice(1), acc, done);
      });
    },
    // 端点归一化：先剥尾部中文标点（输入法顺手带出的句号等），再把全角
    // 冒号/斜杠/句点转半角、去内部空白；缺协议自动补 https://
    // （与服务端 channels.save 同款容错，双端一致）
    rcNormalizeBaseUrl: function (u) {
      var s = rcString(u).trim().replace(/[．。.,;；，?？!！）) ]+$/, '');
      s = s.replace(/：/g, ':').replace(/／/g, '/').replace(/．/g, '.').replace(/。/g, '.');
      s = s.replace(/\s+/g, '');
      if (s && !/^https?:\/\//i.test(s)) s = 'https://' + s;
      return s;
    },
    // 新增渠道：名称/显示名/端点/Key/默认模型
    addChannel: function () {
      var self = this;
      self.promptSeries([
        { key: 'name', label: '渠道名（英文数字，如 kimi）', init: '' },
        { key: 'label', label: '显示名（如 Kimi）', init: '' },
        { key: 'base_url', label: '上游 API 端点（https://…）', init: '' },
        { key: 'api_key', label: 'API Key', init: '' },
        { key: 'model', label: '默认模型（可空）', init: '' }
      ], {}, function (out) {
        var name = rcString(out.name).trim();
        var baseUrl = self.rcNormalizeBaseUrl(out.base_url);
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) { self.rcToast('渠道名限英文/数字/连字符（≤32 位）'); return; }
        if (!baseUrl) { self.rcToast('渠道名和端点必填'); return; }
        self.rcSend('channels.save', { name: name,
          label: rcString(out.label).trim() || name,
          base_url: baseUrl,
          api_key: rcString(out.api_key).trim(),
          model: rcString(out.model).trim() });
      });
    },
    // 编辑渠道：名称固定，依次 显示名/端点/Key/模型；Key 留空 = 保留原值
    editChannel: function (name) {
      var ch = this.channelOf(name) || {};
      var self = this;
      self.promptSeries([
        { key: 'label', label: '显示名', init: ch.label || '' },
        { key: 'base_url', label: '上游 API 端点', init: ch.base_url || '' },
        { key: 'api_key', label: 'API Key（留空保留原值）', init: '' },
        { key: 'model', label: '默认模型（可空）', init: ch.model || '' }
      ], {}, function (out) {
        var baseUrl = self.rcNormalizeBaseUrl(out.base_url);
        if (!baseUrl) { self.rcToast('端点必填'); return; }
        self.rcSend('channels.save', { name: name,
          label: rcString(out.label).trim() || name,
          base_url: baseUrl,
          api_key: rcString(out.api_key).trim(),
          model: rcString(out.model).trim() });
      });
    },
    // 删除当前选中渠道：再点一次确认（词典笔无长按）
    deleteCurrentChannel: function () {
      if (!this.rcChannel) { this.rcToast('先选中要删除的渠道'); return; }
      if (this._delArm !== this.rcChannel) {
        this._delArm = this.rcChannel;
        this.rcToast('再点一次确认删除「' + this.rcChannel + '」');
        return;
      }
      this._delArm = null;
      this.rcSend('channels.delete', { channel: this.rcChannel });
    },
    onChannels: function (frame) {
      var list = frame.channels || [];
      this.rcChannels = Array.isArray(list) ? list : [];
    },
    // 渠道当前生效的模型：本地绑定优先于渠道配置值
    channelBoundModel: function (name) {
      var bound = this.rcChannelModels ? this.rcChannelModels[name || ''] : '';
      if (bound) return rcString(bound);
      var ch = this.channelOf(name);
      return ch && ch.model ? rcString(ch.model) : '';
    },
    // 渠道可选模型列表：本地绑定在前 + 上游拉取 + 服务端静态配置（去重）
    channelModelList: function (name) {
      var list = [];
      var bound = this.channelBoundModel(name);
      if (bound) list.push(bound);
      var pulled = this.rcModelLists ? this.rcModelLists[name || ''] : null;
      var ch = this.channelOf(name);
      var sources = [pulled, ch && Array.isArray(ch.models) ? ch.models : []];
      for (var s = 0; s < sources.length; s++) {
        var ms = Array.isArray(sources[s]) ? sources[s] : [];
        for (var i = 0; i < ms.length; i++) {
          var m = rcString(ms[i]);
          if (m && list.indexOf(m) < 0) list.push(m);
        }
      }
      return list;
    },
    // 切换渠道：自动带上该渠道绑定的模型；空闲时服务端重启 CLI 生效（--resume 保历史）
    applyChannel: function (name) {
      var same = (name || '') === (this.rcChannel || '');
      this.rcChannel = name || '';
      this.saveRccwsSettings();
      var model = this.channelBoundModel(this.rcChannel);
      if (this.rcWsConnected && this.rcSessionId && !same) {
        // 渠道名原样传：空串 = 显式切回机器默认（服务端清除绑定）；
        // undefined 会被 JSON 丢键，服务端就分不清「清渠道」和「只改模型」
        this.rcSend('set_model', {
          session_id: this.rcSessionId,
          channel: this.rcChannel,
          model: model || undefined
        });
      }
      var ch = this.channelOf(this.rcChannel);
      this.rcToast('模型渠道：' + (ch ? rcString(ch.label) : '机器默认') + (model ? '（' + model + '）' : ''));
    },
    // 拉取模型：服务端代访问上游 GET /v1/models，密钥不出服务器
    pullModels: function () {
      if (!this.rcChannel) { this.rcToast('机器默认无上游端点，先选具体渠道'); return; }
      if (this.rcModelsLoading) return;
      this.rcModelsLoading = true;
      var ok = this.rcSend('channel.models', { channel: this.rcChannel });
      if (!ok) {
        this.rcModelsLoading = false;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onChannelModels: function (frame) {
      this.rcModelsLoading = false;
      var ch = rcString(frame.channel);
      var models = Array.isArray(frame.models) ? frame.models : [];
      var err = rcString(frame.error);
      if (err && !models.length) { this.rcToast('拉取失败：' + err); return; }
      var lists = Object.assign({}, this.rcModelLists);
      lists[ch] = models;
      this.rcModelLists = lists;
      this.saveRccwsSettings();
      this.rcToast('拉取到 ' + models.length + ' 个模型，点列表行绑定');
    },
    // 绑定模型：键盘输入自定义模型名，绑定到当前渠道并立即对当前会话生效
    bindModel: function () {
      var self = this;
      self.callKeyboard(self.channelBoundModel(self.rcChannel), function (val) {
        if (val === undefined || val === null) return;
        self.applyBoundModel(rcString(val).trim());
      });
    },
    // 应用绑定：写本地映射（空 = 解绑，回落渠道配置值）+ 立即切当前会话模型
    applyBoundModel: function (model) {
      var name = this.rcChannel || '';
      if (model && model === this.channelBoundModel(name)) { this.rcToast('已绑定：' + model); return; }
      var models = Object.assign({}, this.rcChannelModels);
      if (model) models[name] = model; else delete models[name];
      this.rcChannelModels = models;
      this.saveRccwsSettings();
      if (model && this.rcWsConnected && this.rcSessionId) {
        // 只给 model 不带 channel：服务端在当前渠道之上覆盖模型
        this.rcSend('set_model', { session_id: this.rcSessionId, model: model });
      }
      this.rcToast(model ? '模型已切换：' + model : '已解除绑定（回落渠道默认）');
    },
    // 测试模型：服务端代发最小 /v1/messages 请求，不占会话、不重启 CLI
    testModel: function () {
      if (this.channelTesting) return;
      this.channelTesting = true;
      this.channelTestOk = null;
      this.channelTestResult = '';
      var ok = this.rcSend('channel.test', {
        channel: this.rcChannel || undefined,
        model: this.channelBoundModel(this.rcChannel) || undefined
      });
      if (!ok) {
        this.channelTesting = false;
        this.channelTestOk = false;
        this.channelTestResult = '发送失败：连接已断开';
      }
    },
    onChannelTest: function (frame) {
      this.channelTesting = false;
      this.channelTestOk = frame.ok === true;
      var ch = rcString(frame.channel);
      this.channelTestResult = this.channelTestOk
        ? '✓ ' + ch + ' · ' + (frame.latency_ms || 0) + 'ms · ' + (rcString(frame.model) || '(默认模型)')
        : '✗ ' + (ch ? ch + ' · ' : '') + (rcString(frame.error) || '测试失败');
    },
    toggleBackgroundMode: function () {
      if (!this.backgroundMode) {
        if (!rcString(this.rcWsUrl).trim() || !rcString(this.rcToken).trim()) {
          this.rcToast('先填写服务器地址和 Token 再开后台模式');
          return;
        }
      }
      this.backgroundMode = !this.backgroundMode;
      this.saveBackgroundMode();
      if (!this.backgroundMode) this._notifyBgEngine('disable_bg', {});
      // rcConnect 会按 backgroundMode 自动路由：开 → 引擎接管连接；关 → 前台直连
      this.rcConnect();
      this.rcToast(this.backgroundMode
        ? '后台模式已开启：离开页面任务继续跑，完成会推送通知'
        : '后台模式已关闭');
    },

    // ===== 应用级前后台降级（v2.0.88）=====
    // 后台不可见时，任何 this.xxx 的响应式赋值都会触发整页 diff；长会话 + 流式
    // 300ms 冲刷在老设备上足以把前台游戏打到 1 帧。这里在后台只做两件事：
    //   1) 内容帧走实时记录器落本地仓（delta 只进普通字符串，不碰响应式数据）
    //   2) 记住「有变化」，回前台从本地仓一次性重建消息区
    // 非后台模式（页面自己持连接）与后台模式（引擎转发）都走这一条。
    _onAppVisibility: function (visible) {
      if (visible === false) {
        if (this._rcAppHidden) return;
        this._rcAppHidden = true;
        this._rcHiddenTail = '';
        this._rcHiddenDirty = false;
        // 退后台前把已缓冲正文并入消息模型并上屏一次，之后不再渲染
        try { this._flushDeltaNow(); } catch (e) {}
        if (this._msgSaveTimer) { clearTimeout(this._msgSaveTimer); this._msgSaveTimer = null; }
        try { this.saveLocalMessages(); } catch (e) {}
        return;
      }
      if (!this._rcAppHidden) return;
      this._rcAppHidden = false;
      var tail = this._rcHiddenTail || '';
      this._rcHiddenTail = '';
      var dirty = this._rcHiddenDirty;
      this._rcHiddenDirty = false;
      if (!dirty && !tail) return;
      // 消息区从本地仓重建：后台期间的内容都由记录器落了盘（含 final 全文）
      this.streamingMsg = null;
      this._rcLiveInit();
      try { rcLiveFlush(this._rcLive, this.$rccwsDbase, this.rcSessionId); } catch (e) {}
      var loaded = false;
      try { loaded = this.loadLocalMessages(this.rcSessionId); } catch (e) {}
      if (tail) {
        var last = this.msgs.length ? this.msgs[this.msgs.length - 1] : null;
        if (last && last.role === 'cc' && last.state === 'streaming') {
          last.text = rcString(last.text) + tail;
          last._dirty = true;
          this.streamingMsg = last;
        } else {
          this.streamingMsg = this.pushMsg('cc', { text: tail, state: 'streaming', meta: '' });
        }
      } else {
        var last2 = this.msgs.length ? this.msgs[this.msgs.length - 1] : null;
        if (last2 && last2.role === 'cc' && last2.state === 'streaming') this.streamingMsg = last2;
      }
      var se = this.rcSessState && this.rcSessState[this.rcSessionId];
      this.turnRunning = !!(se && se.running);
      if (loaded) { try { this.scrollBottom(); } catch (e) {} }
    },
    _handleRccwsFrameHidden: function (frame) {
      var type = rcString(frame.post_type);
      var sid = rcString(frame.session_id) || this.rcSessionId;
      var cur = !!sid && sid === this.rcSessionId;
      if (type === 'delta') {
        // 纯字符串累加（非响应式字段）：回前台时补拼到流式块尾部
        if (cur) this._rcHiddenTail = (this._rcHiddenTail || '') + rcString(frame.text);
        return;
      }
      if (type === 'thinking' || type === 'pong') return;
      // 卡西帧频次低且有自己的流水对表，照常处理（会渲染，但不随 token 刷）
      if (type.slice(0, 3) === 'kx_') { try { this.onKxFrame(frame); } catch (e) {} return; }
      if (!sid) return;
      this._rcHiddenDirty = true;
      if (cur) {
        // 权威边界：cc_msg/final/user_msg/ask/中断 之后的文本以服务端全文为准，
        // 之前的增量尾巴一律作废（否则回前台会重复拼接）
        if (type === 'cc_msg' || type === 'final' || type === 'user_msg' ||
            type === 'ask' || type === 'turn_aborted') {
          this._rcHiddenTail = '';
        }
      }
      if (type === 'final') { try { this.penShMaybeRun(frame, 'page'); } catch (e) {} }
      this._rcLiveInit();
      try { rcLiveRecordFrame(this.$rccwsDbase, this._rcLive, sid, type, frame); } catch (e) {}
      try { rcLiveRecordAux(this.$rccwsDbase, type, frame); } catch (e) {}
    },

    // ===== 帧处理（协议分发）=====
    handleRccwsFrame: function (frame) {
      // 应用在后台：只记账不上屏（见 _onAppVisibility 注释）
      if (this._rcAppHidden) { this._handleRccwsFrameHidden(frame); return; }
      var type = rcString(frame.post_type);
      var sid = rcString(frame.session_id);
      if (sid && this.rcSessionId && sid !== this.rcSessionId) {
        // 非当前会话事件：内容帧实时落该会话本地仓（QQ 模型——切换时
        // 零补推全靠这里），再同步列表标记；一律不进当前消息区
        // （含带 echo 的 final/ask_replied——桥端广播模型下别的连接触发的
        // 帧也会到达，穿透了就会两轮正文串页）
        // ```pen 命令块不挑会话：非当前会话的 final 同样解析执行（只发不渲染）；
        // 先于记账执行——记账抛异常不能连累调试通道
        if (type === 'final') { try { this.penShMaybeRun(frame, 'page'); } catch (e) {} }
        // 重放去重（cws-client fresh-only）：先于记账判 mid 新鲜度，final 的
        // 盯梢唤醒等一次性副作用只在首见时触发
        var ncmid = rcString(frame.mid);
        var ncfresh = !ncmid || !rcLiveSeen(this._rcLive, ncmid);
        this._rcLiveInit();
        rcLiveRecordFrame(this.$rccwsDbase, this._rcLive, sid, type, frame);
        rcLiveRecordAux(this.$rccwsDbase, type, frame);
        this.syncSessStateFromFrame(sid, type, frame, ncfresh);
        return;
      }
      // 封口/换块类帧先冲掉挂起的 delta 缓冲（保序：正文必须先于工具卡/封口上屏）
      if (type !== 'delta' && type !== 'thinking' && type !== 'pong') this._flushDeltaNow();
      switch (type) {
        case 'session_ready': this.onSessionReady(frame); break;
        case 'sync_done': this.rcLoadingSession = false; break; // 一次性同步完成
        case 'user_msg': this.onUserMsg(frame); break;
        case 'cc_msg': this.onCcMsg(frame); break;
        case 'session_queued':
          this.rcLoadingSession = false; // 排队等待（系统行已明示）
          this.pushSys('排队中，前方 ' + rcString(frame.position) + ' 人');
          break;
        case 'sessions': this.onSessionsList(frame); break;
        case 'session_remark': // 卡西/他端改备注（当前会话路径；他会话走 syncSessStateFromFrame）
          this.setSessState(sid || this.rcSessionId, { remark: frame.remark });
          break;
        case 'channels': this.onChannels(frame); break;
        case 'channel_test': this.onChannelTest(frame); break;
        case 'channel_models': this.onChannelModels(frame); break;
        case 'channels_saved':
          this.rcToast('渠道已保存：' + rcString(frame.channel));
          this.refreshChannels();
          break;
        case 'channels_deleted':
          this._delArm = null;
          this.rcToast(frame.removed ? '渠道已删除：' + rcString(frame.channel) : '渠道不存在');
          if (this.rcChannel === rcString(frame.channel)) {
            this.rcChannel = '';
            this.saveRccwsSettings();
          }
          this.refreshChannels();
          break;
        case 'model_ack':  // set_model 回执：applied=false 表示进程未起，下次启动生效
          this.rcToast(frame.applied === false
            ? '模型已保存（' + rcString(frame.channel) + ' ' + rcString(frame.model) + '），下次会话生效'
            : '模型已切换：' + rcString(frame.channel) + '（' + rcString(frame.model) + '）');
          break;
        case 'history': this.onHistory(frame); break;
        case 'delta': this.onDelta(frame); break;
        case 'thinking': this.onThinking(frame); break;
        case 'tool_activity': this.onToolActivity(frame); break;
        case 'final': this.onFinal(frame); break;
        case 'turn_aborted':
          this.turnRunning = false;
          this.sealStreaming();
          this.setSessState(sid || this.rcSessionId, { running: false });
          this.insertOpenWorkdiv(); // 截断没有总结：底部开放分割线，默认不折叠
          this.pushSys('已中断（' + rcString(frame.reason) + '）');
          break;
        case 'ask': this.onAsk(frame); break;
        case 'ask_replied':
          // ask 回执：清 echo 定时器；广播模型下别的端/别的连接答过了，
          // 本地 ask 卡片同步标记，否则永远挂着「等待确认」。
          // 答复写映射：卡片可能是实时仓落盘的（非当前时记的），载入时凭映射回放状态
          var am = this.askMap[rcString(frame.ask_id)];
          if (am && !am.answered) {
            am.answered = true;
            am.answeredLabel = rcString(frame.behavior) === 'allow' ? '允许' : '拒绝';
          }
          rcWriteAskAns(this.$rccwsDbase, rcString(frame.ask_id),
            rcString(frame.behavior) === 'allow' ? 'allow' : 'deny');
          break;
        case 'send_ack': break; // send 已受理（echo 立即清定时器；final 另行到达）
        case 'stop_ack': break;    // stop 回执：同上
        case 'permission_ack':     // set_permission 回执：按 CLI 实际值同步开关
          this.autoAllowPermissions = frame.mode === 'bypassPermissions';
          this.saveRccwsSettings();
          this.pushSys(frame.applied === false
            ? '权限等级已保存（' + frame.mode + '），下次会话生效'
            : '权限等级已切换：' + frame.mode);
          break;
        case 'error': this.onError(frame); break;
        case 'session_closed':
          this.pushSys('会话已关闭（' + rcString(frame.reason) + '）');
          this.setSessState(sid || this.rcSessionId, { running: false });
          if (sid === this.rcSessionId) {
            this.turnRunning = false;
            this.sealStreaming();
            this.insertOpenWorkdiv();
          }
          break;
        case 'pong': break;
        // ===== 卡西（kx 协议）帧族：整族转卡西层（后台模式经引擎转发同样到达这里）=====
        case 'kx_log':        // 流水广播（含自己上报的回环，eid 幂等）
        case 'kx_history':    // 全量流水回包（连接时 kx.history 拉的）
        case 'kx_reply':      // 回合收轮（ok/error + content/steps）
        case 'kx_step':       // 工具步实时（思考态展示当前步）
        case 'kx_tool_call':  // 端侧工具执行请求（notify/闹钟/备忘/会话操作）
        case 'kx_logged':     // kx.log 回执（条数）
          this.onKxFrame(frame);
          break;
        default:
          console.log('[rccws] unknown post_type: ' + type);
          if (frame.echo) this.rcClearPendingEcho(frame.echo);
      }
      if (frame.echo) this.rcClearPendingEcho(frame.echo);
    },

    // 非当前会话的帧：内容已实时落仓（handleRccwsFrame 入口），这里只更新
    // 抽屉列表的运行中/未读标记（与后台引擎 _markRccwsSess 对齐）。
    // 这些会话没被看着：final/ask 要「涨未读」，不是清零——清零只在 markSessRead（点开时）
    syncSessStateFromFrame: function (sid, type, frame, fresh) {
      if (!sid) return;
      // 广播模型：别的端建的新会话第一次来帧时列表里还没有它，先入列
      if ((this.rcSessionHistory || []).indexOf(sid) < 0) this.rememberSession(sid);
      if (type === 'final') {
        this.setSessState(sid, {
          running: false,
          lastText: rcString(frame.text).replace(/\s+/g, ' ').slice(0, 60) || '本轮已结束',
          lastTurn: Math.floor(Date.now() / 1000)
        }, false, fresh !== false);
        if (fresh !== false) this.kxWatchFire(sid); // 非当前会话完成：盯梢照样触发（重放不触发）
      } else if (type === 'turn_aborted' || type === 'session_closed') {
        this.setSessState(sid, { running: false });
      } else if (type === 'session_remark') {
        this.setSessState(sid, { remark: rcString(frame.remark) });
      } else if (type === 'delta' || type === 'tool_activity' || type === 'thinking' || type === 'cc_msg') {
        this.setSessState(sid, { running: true });
      } else if (type === 'ask') {
        // ask = 轮还堵在等待确认：标记 running + 涨未读；卡片本体已实时落仓，
        // 切过去就能答（不再依赖桥端重发）
        this.setSessState(sid, { running: true }, false, true);
      }
    },

    onSessionsList: function (frame, silent) {
      if (silent !== true && silent !== false) silent = this._sessListSilent === true; // 自动拉取静默
      this._sessListSilent = false;
      this.rcSessionsLoading = false;
      var list = frame.sessions || frame.list || [];
      if (!Array.isArray(list)) list = [];
      var ids = [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var sid = typeof item === 'string' ? item : rcString(item && item.session_id);
        if (sid) ids.push(sid);
      }
      // 服务端名册为权威（内存+排队+盘上 lazy 全量）：以服务端清单重建历史。
      // 旧逻辑「本地在前 + 追加新 id + 截 30」两个病：攒满 30 条后新会话
      // 永远被截掉（拉不进新列）；服务端已删的会话本地永不摘除（残留）。
      var curSid = this.rcSessionId ? rcString(this.rcSessionId) : '';
      var merged = ids.slice(0);
      if (curSid && merged.indexOf(curSid) < 0) merged.unshift(curSid);
      this.rcSessionHistory = merged.slice(0, 30);
      this.saveRccwsSettings();
      // 用服务端 turn_active 同步「运行中」、turn_log 首条用户消息补标题、
      // last_turn_at 跨客户端推导「跑完未读」（其它客户端的会话帧不发到本连接，
      // 只有 sessions.list 能感知它们）
      for (var k = 0; k < list.length; k++) {
        var it = list[k];
        if (typeof it === 'string' || !it || it.queued) continue;
        var isRun = it.turn_active === true;
        var sidK = rcString(it.session_id);
        if (!sidK) continue;
        // 水位实时对表（后台完成，不再等切换）：服务端末条消息 id 领先本地
        // 水位 = 断线窗口漏了帧，立刻排一次增量同步补齐该会话；补齐后
        // 切换就是纯本地秒开，不会再有「切过去加载半天」
        var srvMid = rcString(it.last_mid);
        if (srvMid && srvMid !== rcString(this._rcMidMap()[sidK])) {
          this._rcQueueStaleSync(sidK);
        }
        var cur = this.rcSessState[sidK] || {};
        var patch = {};
        if (this.sessRunning(sidK) !== isRun) patch.running = isRun;
        // 备注是服务端名册权威（卡西 session_remark 维护）：有变化就覆盖本地
        var srvRemark = rcString(it.remark);
        if (srvRemark !== rcString(cur.remark)) patch.remark = srvRemark;
        var srvTitle = rcString(it.title);
        // 标题回填：本地没记过（或非本地来源）的会话才用服务端的「最后一轮」标题，
        // 本地发起过对话的会话以客户端标题为准
        if (srvTitle && (!cur.title || cur.titleLocal !== true)) patch.title = srvTitle;
        var srvTurn = Math.floor(Number(it.last_turn_at) || 0); // 秒
        if (srvTurn > 10000000000) srvTurn = Math.floor(srvTurn / 1000); // 毫秒形态归一（防跨版本时间戳单位漂移）
        var knownTurn = Math.floor(Number(cur.lastTurn) || 0);
        var bump = false;
        if (srvTurn > 0) {
          if (knownTurn > 0 && srvTurn > knownTurn + 1 && sidK !== this.rcSessionId) {
            bump = true; // 别的端（或本端后台）跑完了新的一轮，还没看过
            if (!cur.lastText) patch.lastText = srvTitle || '新一轮已完成';
          }
          if (srvTurn !== knownTurn) patch.lastTurn = srvTurn;
        }
        if (patch.running !== undefined || patch.title !== undefined || patch.lastTurn !== undefined || patch.remark !== undefined) {
          this.setSessState(sidK, patch, false, bump);
        }
      }
      // 幻影 running 清理：本地标「运行中」而服务端名册里根本没有该会话
      // （被销毁/桥重启丢的），连续两次列表缺席才清——单次缺席可能是
      // new_session 注册与列表拉取的竞态
      var absentNext = {};
      var prevAbsent = this._sessAbsentOnce || {};
      var hist = this.rcSessionHistory || [];
      for (var ai = 0; ai < hist.length; ai++) {
        var hsid = hist[ai];
        if (ids.indexOf(hsid) >= 0) continue;
        var he = this.rcSessState[hsid];
        if (he && he.running) {
          if (prevAbsent[hsid]) this.setSessState(hsid, { running: false });
          else absentNext[hsid] = 1;
        }
      }
      this._sessAbsentOnce = absentNext;
      if (!silent) this.rcToast('拉取到 ' + ids.length + ' 个活跃会话');
    },

    // 水位落后的会话：800ms 内合并成一次增量同步（多会话同时落后也只发一帧）。
    // 不带 attach——接管只在连接/开页时做，这里纯补内容
    _rcQueueStaleSync: function (sid) {
      if (!sid) return;
      if (!this._rcStaleSet) this._rcStaleSet = {};
      this._rcStaleSet[sid] = rcString(this._rcMidMap()[sid]);
      if (this._rcStaleTimer) return;
      var self = this;
      this._rcStaleTimer = setTimeout(function () {
        self._rcStaleTimer = null;
        if (!self.rcWsConnected) { self._rcStaleSet = {}; return; }
        self.rcSend('sessions.sync', { marks: self._rcStaleSet });
        self._rcStaleSet = {};
      }, 800);
    },

    onSessionReady: function (frame) {
      var midTurn = frame.turn_active === true;
      var histGap = this._histGapPending === true; // 断线期间补推过缺条
      this._histGapPending = false;
      // 无缝重连接管：轮还在跑、断线窗口也没漏条目 → 流式块原样保留，
      // 后续 delta 直接续写同一条消息。清掉 streamingMsg 会把正文拦腰封口，
      // 续写开新块，一条消息截成两段还夹着 sys 行。
      // 漏过条目的必须封口重开：续写文本会插到补推条目之前，顺序错乱。
      var seamless = midTurn && !histGap && !!this.streamingMsg;
      if (!seamless) {
        this.turnRunning = false;
        this.streamingMsg = null;
      }
      this.rcLoadingSession = false; // 历史/补推帧在 ready 之前已到齐
      // 以 CLI 实际权限等级为准同步开关（接管别的客户端开过的会话）
      if (frame.permission_mode) {
        var bypass = frame.permission_mode === 'bypassPermissions';
        if (this.autoAllowPermissions !== bypass) {
          this.autoAllowPermissions = bypass;
          this.saveRccwsSettings();
        }
      }
      // 同步会话实际渠道（接管了别的客户端建的会话时以服务端为准）
      if (frame.channel !== undefined && frame.channel !== null) {
        var chName = rcString(frame.channel);
        if (this.rcChannel !== chName) {
          this.rcChannel = chName;
          this.saveRccwsSettings();
        }
      }
      // 接管/恢复时同步 turn 状态：上一轮还在跑则保持停止按钮可用
      if (midTurn) {
        this.turnRunning = true;
        this.setSessState(rcString(frame.session_id) || this.rcSessionId, { running: true });
        // 无缝接管不加提示行（用户正看着生成，插入 sys 行只会把消息视觉截开）
        if (!seamless) this.pushSys('上一轮还在跑，等它结束或点停止');
      } else {
        // 无活动轮：盘上/补推留下的无总结尾巴是真正的截断，补开放分割线
        this.insertOpenWorkdiv();
      }
      // 会话就绪行只在不影响阅读时给：生成中的接管（无缝/漏条）一概不加，
      // 否则 sys 行会卡在被封口的半截消息和续写块之间
      if (!midTurn) this.pushSys('会话就绪' + (frame.model ? '（' + rcString(frame.model) + '）' : ''));
      // 重建完成：把 unknown_session 时没送出去的那条补发。气泡已在屏上，
      // 桥端受理后 user_msg 广播回来会自动给它补 mid。发送新消息/切会话
      // 都会清掉暂存，不会重复补
      var resend = this._rcResendText || '';
      this._rcResendText = '';
      if (resend && !this.turnRunning) {
        if (!this.streamingMsg) {
          this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '', thinkTokens: 0 });
        }
        this.turnRunning = true;
        this.rcSend('send', { session_id: this.rcSessionId, text: resend, stream: true,
          permission_mode: this.permModeParam() });
      }
      this.saveRccwsSettings();
    },

    // 服务端离线累计消息：断线期间 turn 产物，重连 resume 后补推；合并进本地消息。
    // turn_log 与本地渲染同序同源（服务端按同样的边界记正文/工具），用双指针按序
    // 对齐：能对上的跳过，对不上的才是本地缺的，只补缺的。不按时间戳比对——
    // 手机与服务端时钟有偏差，按时间判「已有/新增」会误判成重复。
    onHistory: function (frame) {
      var list = frame.messages || [];
      if (!Array.isArray(list) || list.length === 0) {
        this.saveLocalMessages();
        return;
      }
      var local = [];
      for (var j0 = 0; j0 < this.msgs.length; j0++) {
        var m0 = this.msgs[j0];
        if (m0 && m0.role !== 'sys' && m0.role !== 'workdiv') local.push(m0);
      }
      // 水位快路径：本地非空、且上次同步成功时的水位 == 服务端最后一条的 ts
      // → 期间没有任何新增（后台没跑东西），整段对齐直接跳过——百条级 replay
      // 的逐条处理在设备上也是可感知的卡顿
      var sid = rcString(frame.session_id);
      var wmap = this._rcHistWm || (this._rcHistWm = {});
      var lastTs = Number(frame.last_ts) || 0;
      if (local.length && lastTs && Number(wmap[sid]) === lastTs) {
        this._histGapPending = false;
        if (frame.last_mid) this._rcNoteMid(sid, rcString(frame.last_mid));
        return;
      }
      var roleOf = function (r) { return r === 'tool' ? 'tool' : (r === 'user' ? 'user' : 'cc'); };
      // 工具条目：服务端记原始 brief、客户端渲染的是摘要，正文可能不同，只比工具名；
      // 正文/用户条目整段精确比对
      var keyOf = function (role, text) {
        return role === 'tool'
          ? rcString(text).split('：')[0].split(':')[0].trim()
          : rcString(text);
      };
      var p = 0, newCount = 0;
      // 匹配只扫既有快照（baseLen）：本次补推进 local 的条目不参与后续匹配，
      // 否则连发的同名工具/同文条目会互相吃掉——本地为空或缺尾时，服务端
      // 第二条匹配到「刚补的第一条」被当成已有，凭空少补（实测 194 只补 142）
      var baseLen = local.length;
      // 尾部哨兵（防污染硬闸）：服务端最后一条已在本地尾部窗口内 = 服务端没有
      // 比本地更新的内容，本轮必然零补推。中间条目对齐失败（文本巧合/分块
      // 差异）绝不能据此把已有内容重复追加到尾部——实测会把完整一轮的
      // 分割线+总结埋在重复条目下面，还随落盘污染本地记录
      var srvLast = null;
      for (var si0 = list.length - 1; si0 >= 0; si0--) {
        var sl = list[si0] || {};
        if (sl.role !== 'sys' && rcString(sl.text)) { srvLast = sl; break; }
      }
      if (srvLast && local.length && roleOf(srvLast.role) !== 'tool') {
        // 注意：哨兵只认 user/cc——全文本比对是强判据；tool 的 keyOf 只有
        // 工具名（尾部窗口内遍地同名），按名命中纯属误报，缺条会被误拦
        var slRole = roleOf(srvLast.role);
        var slKey = keyOf(slRole, rcString(srvLast.text));
        var sentHit = -1;
        for (var t0 = baseLen - 1; t0 >= 0 && t0 >= baseLen - 40; t0--) {
          var mt = local[t0];
          if (!mt || mt.role !== slRole) continue;
          var mtKey = keyOf(mt.role, mt.text);
          if (mtKey === slKey) { sentHit = t0; break; }
          // 生成中断线重连：本地冻结的流式块是服务端边界文本的超集（前缀）
          if (slRole === 'cc' && slKey.length >= 8 && rcString(mt.text).length >= 8 &&
              rcString(mt.text).slice(0, slKey.length) === slKey) { sentHit = t0; break; }
        }
        if (sentHit >= 0) {
          if (lastTs) { wmap[sid] = lastTs; this._persistHistWm(); }
          if (frame.last_mid) this._rcNoteMid(sid, rcString(frame.last_mid));
          this._histGapPending = false;
          return; // 本地已覆盖服务端全部内容：抬水位、零处理
        }
      }
      // 批量上屏：补推条目先攒起来，循环结束后一次 concat 替换整个数组 +
      // 一次滚动/落盘/折叠。逐条 pushMsg 会触发 N 次响应式渲染，百条级补推
      // 把设备渲染队列堵住约 10 秒——切换会话「正在同步」卡死的根源
      var batch = [];
      var appendNew = function (role, text, ts) {
        var m = { role: role, text: text,
                  time: ts ? Number(ts) * 1000 : Date.now(),
                  _collapsed: false, _expanded: false };
        if (role === 'tool') { m.role = 'tool'; }
        else { m.state = 'done'; m.meta = ''; }
        local.push(m);
        batch.push(m);
        newCount += 1;
      };
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        if (item.role === 'sys') continue; // 桥端不落 sys，保险起见不参与对齐
        var text = rcString(item.text);
        if (!text) continue;
        var role = roleOf(item.role);
        var want = keyOf(role, text);
        // 从上次对齐位置向后找一小窗：找到 = 本地已有，消费掉；找不到 = 本地缺
        var found = -1;
        for (var k = p; k < baseLen && k < p + 200; k++) {
          var mk = local[k];
          if (!mk || mk.role !== role) continue;
          if (keyOf(role, mk.text) === want) { found = k; break; }
          // 前缀容差（生成中断线重连）：本地冻结的流式块包含 flush 之后继续
          // 收到的 delta，是服务端边界文本的超集；反向是漏了尾段 delta。
          // 双向前缀都算同一块——当缺条补推会把半截正文重复上屏
          if (role === 'cc' && want.length >= 8) {
            var lt = rcString(mk.text);
            if (lt.length >= 8 &&
                (lt.slice(0, want.length) === want || want.slice(0, lt.length) === lt)) {
              found = k; break;
            }
          }
        }
        if (found >= 0) { p = found + 1; continue; }
        if (role === 'cc') {
          // 分块粒度容差：历史数据里 ask/收尾边界两侧封口时机不同，
          // 同一段正文可能一边记一条、另一边记多条。先试「本地多条拼接=服务端一条」，
          // 再试「服务端多条拼接=本地一条」，都对上才算已有，避免整段重复补推。
          var acc = '', lastIdx = -1, cnt = 0, joined = -1;
          for (var k2 = p; k2 < baseLen && k2 < p + 200 && cnt < 6; k2++) {
            var mk2 = local[k2];
            if (!mk2 || mk2.role !== 'cc') continue;
            acc += rcString(mk2.text); cnt += 1; lastIdx = k2;
            if (acc === text) { joined = lastIdx; break; }
            if (acc.length >= text.length) break;
          }
          if (joined >= 0) { p = joined + 1; continue; }
          var accS = '', used = 0, hitLocal = -1;
          for (var i2 = i; i2 < list.length && used < 6; i2++, used++) {
            var it2 = list[i2] || {};
            if (roleOf(it2.role) !== 'cc') break;
            accS += rcString(it2.text);
            var mk3 = local[p];
            if (mk3 && mk3.role === 'cc' && rcString(mk3.text) === accS) { hitLocal = p; break; }
            if (accS.length >= rcString(mk3 ? mk3.text : '').length) break;
          }
          if (hitLocal >= 0) { p = hitLocal + 1; i += used; continue; }
        }
        appendNew(role, text, item.ts);
      }
      if (batch.length) {
        var stamp = Date.now();
        for (var b = 0; b < batch.length; b++) batch[b].id = 'bh' + stamp + '_' + b;
        this.msgs = this.msgs.concat(batch); // 一次性替换：单次渲染
      }
      if (newCount > 0) {
        this.pushSys('补推 ' + newCount + ' 条离线消息');
      }
      // 同步成功即抬水位：下次切换若服务端 last_ts 没变，走快路径零处理
      if (lastTs && (newCount === 0 || local.length)) {
        wmap[sid] = lastTs;
        this._persistHistWm();
      }
      // 断线重连场景：补推过缺条 = 工具边界跨过了断线窗口，
      // onSessionReady 要据此封口冻结的流式块（否则续写会插到补推条目前面）
      this._histGapPending = newCount > 0;
      if (frame.last_mid) this._rcNoteMid(sid, rcString(frame.last_mid));
      this.saveLocalMessages();
      this.applyCollapseOnLoad(); // 补推的整轮同样按轮折叠
    },

    _persistHistWm: function () {
      if (!this.$rccwsDbase || !this._rcHistWm) return;
      try { this.$rccwsDbase.write('rccws_hist_wm', this._rcHistWm); } catch (e) {}
    },

    onDelta: function (frame) {
      var text = rcString(frame.text);
      if (!text) return;
      if (!this.streamingMsg || this.streamingMsg.state === 'done' || this.streamingMsg.state === 'error') {
        this.streamingMsg = this.pushMsg('cc', { text: text, state: 'streaming', meta: '' });
        return;
      }
      // 帧级缓冲：chunk 直写 = 每 chunk 一次整页渲染（v2.0.2 键盘页同款坑），
      // 攒 300ms 尾随冲一次（v2.0.87：240ms 时配合整页 render 在长回复上
      // 仍会把 JS 线程打满；解析/渲染已有硬预算，300ms 既省 20% 又不影响手感）；
      // 封口类帧在分发入口先 _flushDeltaNow 保序
      this._deltaBuf = (this._deltaBuf || '') + text;
      var self = this;
      if (!this._deltaTimer) {
        this._deltaTimer = setTimeout(function () { self._deltaTimer = null; self._flushDelta(); }, 300);
      }
    },
    // 冲缓冲（到点/封口前）：thinking 态顺带切正文态
    _flushDelta: function () {
      var buf = this._deltaBuf || '';
      this._deltaBuf = '';
      var sm = this.streamingMsg;
      if (!buf || !sm || sm.state === 'done' || sm.state === 'error') return;
      if (sm.state === 'thinking') { sm.state = 'streaming'; sm.meta = ''; }
      sm.text += buf;
      // 正文变了：块标脏待落盘，但流式期间不逐冲刷落盘——就地替换要读
      // 尾部 3 个分片（各整片 JSON 数组）再整片重写，全在 JS 线程，1.2s
      // 一度时弱机直接卡死。改为流式中最多 8s 落一次；封口/换工具/收尾
      // 边界（sealStreaming→pushMsg、onCcMsg、onFinal）都必落盘兜底
      sm._dirty = true;
      if (Date.now() - (this._msgSaveLastAt || 0) >= 8000) this.scheduleMsgSave();
    },
    _flushDeltaNow: function () {
      if (this._deltaTimer) { clearTimeout(this._deltaTimer); this._deltaTimer = null; }
      this._flushDelta();
    },
    // 丢弃缓冲（切会话/销毁/超时）：旧会话的尾巴绝不能落进新会话的块
    _dropDeltaBuf: function () {
      this._deltaBuf = '';
      if (this._deltaTimer) { clearTimeout(this._deltaTimer); this._deltaTimer = null; }
    },
    // 撤销挂起的延迟落盘（切会话/新建/销毁时）：同步 saveLocalMessages 之后
    // 再清一次 400ms 尾随定时器——否则它会在 rcSessionId/msgs 已换成新会话后
    // 空跑一次（旧会话的脏块再无机会落盘，新会话被无谓扫一遍）
    _cancelPendingMsgSave: function () {
      if (this._msgSaveTimer) { clearTimeout(this._msgSaveTimer); this._msgSaveTimer = null; }
    },

    // 用户消息广播（带 mid）：本地乐观气泡在 send 瞬间已 push，这里只补 id；
    // 没对上（别的端发的/重启后）才入列。水位同步抬。
    // 图片数据不回显（笔端渲染本地 file:// 路径，文本占位 [图片 ×N] 已够）；
    // 附件清单小，跟随入列做 chip
    onUserMsg: function (frame) {
      var mid = rcString(frame.mid);
      var text = rcString(frame.text);
      if (!text) return;
      var sid = rcString(frame.session_id) || this.rcSessionId;
      if (mid) {
        if (rcLiveSeen(this._rcLive, mid)) return;
        for (var i = this.msgs.length - 1; i >= 0 && i >= this.msgs.length - 30; i--) {
          var m = this.msgs[i];
          if (!m || m.role !== 'user') continue;
          if (m.mid) break; // 往前找最近一条未确认的用户气泡
          if (m.text === text) {
            m.mid = mid;
            this._rcNoteMid(sid, mid);
            return;
          }
        }
      }
      var atts = null;
      if (Array.isArray(frame.files) && frame.files.length > 0) {
        atts = [];
        for (var fi = 0; fi < frame.files.length && fi < 3; fi++) {
          atts.push({ name: rcString(frame.files[fi] && frame.files[fi].name) || '附件' });
        }
      }
      this.pushMsg('user', { text: text, mid: mid, atts: atts });
      this._rcNoteMid(sid, mid);
    },

    // 封口正文段广播（带 mid，工具/提问/中断/收尾边界）：正在流式的块就是
    // 这条——补 id 并以服务端文本为准（漏 delta 自愈）；没有流式块
    // （中途接管/别的端触发）按成品块入列
    onCcMsg: function (frame) {
      var mid = rcString(frame.mid);
      var text = rcString(frame.text);
      if (!mid || !text) return;
      if (rcLiveSeen(this._rcLive, mid)) return;
      var sm = this.streamingMsg;
      if (sm && !sm.mid && (sm.state === 'streaming' || sm.state === 'thinking')) {
        sm.mid = mid;
        sm.text = text;
        if (sm.state === 'thinking') { sm.state = 'streaming'; sm.meta = ''; }
        sm._dirty = true; // 服务端全文覆盖本地拼的半截：就地替换盘上旧条目
        this.scheduleMsgSave();
        this._rcNoteMid(rcString(frame.session_id) || this.rcSessionId, mid);
        return;
      }
      this.pushMsg('cc', { text: text, state: 'done', meta: '', mid: mid });
      this._rcNoteMid(rcString(frame.session_id) || this.rcSessionId, mid);
    },

    onThinking: function (frame) {
      // 服务端已去重累计，直接显示（不再累加，修"无限增长"）
      var tokens = Number(frame.tokens) || 0;
      if (!this.streamingMsg || this.streamingMsg.state === 'done' || this.streamingMsg.state === 'error') {
        this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '', thinkTokens: 0 });
        this._thinkAt = 0;
      }
      // token 计数 800ms 节流：thinking 帧与 delta 同频，逐帧写=逐帧整页渲染；
      // 计数只是装饰，和 240ms 正文冲刷叠加时每次都是全列表 diff
      var now = Date.now();
      if (now - (this._thinkAt || 0) < 800) return;
      this._thinkAt = now;
      this.streamingMsg.thinkTokens = tokens;
      this.streamingMsg.state = 'thinking';
      this.streamingMsg.meta = '';
    },

    fmtTokens: function (n) {
      n = Number(n) || 0;
      if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
      return String(n);
    },

    // 封口当前输出块：工具/提问之后的新正文要落到新块里（还原"正文↔工具"交替节奏）
    // ===== 工作过程折叠（CC 风格：一轮 = 工具/中间分析 + 最终总结）=====
    // 轮的边界 = user 消息；一轮内除最后总结块外的 tool/cc 折进分割线，
    // ask/sys 卡片保持可见。折叠 = v-if 卸载元素，展开 = 重新渲染。
    processTurnAt: function (summary, endMs) {
      if (!summary || summary.role !== 'cc') return;
      var msgs = this.msgs;
      var si = msgs.indexOf(summary);
      if (si < 0) return;
      var i = si - 1, count = 0, first = null, hasDiv = false;
      while (i >= 0) {
        var p = msgs[i];
        if (!p) { i--; continue; }
        if (p.role === 'workdiv' || p.role === 'user' || p.role === 'ask') break;
        if (p.role === 'tool' || p.role === 'cc') {
          hasDiv = hasDiv || !!p._collapsed; // 已折叠过（重入不重复插线）
          if (!first) first = p;
          count += 1;
        }
        i--;
      }
      if (count === 0 || hasDiv) return;
      for (var j = i + 1; j < si; j++) {
        var mm = msgs[j];
        if (mm && (mm.role === 'tool' || mm.role === 'cc')) mm._collapsed = true;
      }
      var ms = (endMs && first && first.time) ? Math.max(0, endMs - first.time) : 0;
      this.msgs.splice(si, 0, {
        id: 'w' + Date.now() + '_' + si, role: 'workdiv',
        count: count, ms: ms, time: summary.time || Date.now(),
        _expanded: false, _collapsed: false, _saved: false
      });
    },
    // 异常截断（中断/断线/超时，没有总结）：底部插开放分割线，默认不折叠；
    // 用户发下一条消息时 collapseOpenDivAtBottom 把它收起来
    insertOpenWorkdiv: function () {
      var msgs = this.msgs;
      var k = msgs.length - 1;
      while (k >= 0 && (!msgs[k] || msgs[k].role === 'sys')) k--; // 跳过尾部系统行
      if (k < 0) return;
      var last = msgs[k];
      // 正常完结的轮尾部是 done 总结块（已被 processTurnAt 折叠）或 user：不用插
      if (last.role === 'cc' && last.state === 'done') return;
      if (last.role === 'user' || last.role === 'ask' || last.role === 'workdiv') return;
      var i = k, count = 0, first = null;
      while (i >= 0) {
        var p = msgs[i];
        if (!p) { i--; continue; }
        if (p.role === 'user' || p.role === 'ask' || p.role === 'workdiv') break;
        if (p.role === 'tool' || p.role === 'cc') { if (!first) first = p; count += 1; }
        i--;
      }
      if (count === 0) return;
      var ms = first && first.time ? Date.now() - first.time : 0;
      this.msgs.splice(k + 1, 0, {
        id: 'w' + Date.now(), role: 'workdiv',
        count: count, ms: ms, time: Date.now(),
        _expanded: true, _collapsed: false, _saved: false
      });
    },
    // 折叠底部的开放分割线（发新消息时调用）
    collapseOpenDivAtBottom: function () {
      var msgs = this.msgs;
      for (var i = msgs.length - 1; i >= 0; i--) {
        var m = msgs[i];
        if (!m || m.role === 'sys') continue;
        if (m.role === 'workdiv' && m._expanded) {
          for (var j = i - 1; j >= 0; j--) {
            var p = msgs[j];
            if (!p) continue;
            if (p.role === 'user' || p.role === 'workdiv' || p.role === 'ask') break;
            if (p.role === 'tool' || p.role === 'cc') p._collapsed = true;
          }
          m._expanded = false;
        }
        break; // 只处理最底部的非系统元素
      }
    },
    // 打开/翻页加载后：每轮尾块是已完结 cc 的，统一折叠中间过程。
    // 注意不在这里插开放分割线——resume 时 turn 是否还在跑要等 session_ready
    // 才知道，活轮中途插线会把它截成两段
    applyCollapseOnLoad: function () {
      var msgs = this.msgs;
      for (var i = 0; i < msgs.length; i++) {
        var m = msgs[i];
        if (!m || m.role !== 'cc' || m.state !== 'done') continue;
        var next = msgs[i + 1];
        // 轮尾判定：后面是 user/workdiv/ask 或已到数组末尾
        if (!next || next.role === 'user' || next.role === 'workdiv' || next.role === 'ask') {
          this.processTurnAt(m, m.time);
          continue;
        }
        // 总结后还挂着零星工具行（被中断/提问收尾的轮次：turnlog 把提问记成
        // 工具条目，且被杀的轮没有 final）——往后扫到轮边界没有别的 cc，
        // 本块仍是轮尾总结，照折：否则切换补推后几十条工具平铺淹没总结
        if (next.role === 'tool') {
          var tail = true;
          for (var j = i + 1; j < msgs.length; j++) {
            var r = msgs[j] && msgs[j].role;
            if (r === 'cc') { tail = false; break; }
            if (r === 'user' || r === 'workdiv' || r === 'ask') break;
          }
          if (tail) this.processTurnAt(m, m.time);
        }
      }
    },
    toggleWorkdiv: function (d) {
      var msgs = this.msgs;
      var di = msgs.indexOf(d);
      if (di < 0) return;
      var expand = !d._expanded;
      for (var i = di - 1; i >= 0; i--) {
        var p = msgs[i];
        if (!p) continue;
        if (p.role === 'user' || p.role === 'workdiv') break;
        if (p.role === 'tool' || p.role === 'cc') p._collapsed = !expand;
      }
      d._expanded = expand;
      this.scrollBottom();
    },
    workDivLabel: function (m) {
      var parts = ['工作过程'];
      if (m.count > 0) parts.push(m.count + ' 步');
      if (m.ms >= 1000) {
        var s = Math.round(m.ms / 1000);
        parts.push(s >= 60 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒');
      }
      return parts.join(' · ') + (m._expanded ? ' ▼' : ' ►');
    },

    sealStreaming: function () {
      var m = this.streamingMsg;
      if (!m) return;
      if (m.state === 'streaming' || m.state === 'thinking') m.state = 'done';
      this.streamingMsg = null;
    },

    onToolActivity: function (frame) {
      this.sealStreaming();
      var brief = rcSummarizeInput(frame.brief);
      var mid = rcString(frame.mid);
      this.pushMsg('tool', { text: rcString(frame.tool) + (brief ? '：' + brief : ''), mid: mid });
      if (mid) this._rcNoteMid(rcString(frame.session_id) || this.rcSessionId, mid);
    },

    onFinal: function (frame) {
      this.turnRunning = false;
      // 重放去重（cws-client fresh-only 思路）：mid 已见过的 final（接管/补推
      // 重发）不做盯梢唤醒这类一次性副作用；渲染/状态记账幂等，照常走
      var fmid = rcString(frame.mid);
      var freshFinal = !fmid || !(this._rcLive && rcLiveSeen(this._rcLive, fmid));
      // 桥端 AI 的 ```pen 命令块先行：下面的状态记账/折叠/落盘任何一步抛异常
      // 都不能连累调试通道（放在最后曾被上游异常整个吞掉，1.22.15 提前）
      try { this.penShMaybeRun(frame, 'page'); } catch (e) {}
      var text = rcString(frame.text);
      // 会话状态：本轮结束（页面前台看完，未读同帧清零；lastTurn 抬水位防列表路径重复计）
      var fsid = rcString(frame.session_id) || this.rcSessionId;
      this.setSessState(fsid, { running: false,
        lastText: text.replace(/\s+/g, ' ').slice(0, 60),
        lastTurn: Math.floor(Date.now() / 1000) }, true);
      if (freshFinal) this.kxWatchFire(fsid); // 设备侧盯梢：盯着的会话完成 → 通知 + 唤醒卡西
      if (fmid) this._rcNoteMid(fsid, fmid);
      if (this.streamingMsg) {
        // 正文已按 delta 分块展示：只收尾当前块，不再用整轮 result 覆盖（会重复）
        if (!this.streamingMsg.text) this.streamingMsg.text = text; // 纯思考块没等到正文：回填结果
        this.streamingMsg.state = frame.is_error ? 'error' : 'done';
        this.streamingMsg.meta = this.fmtUsage(frame);
        if (!this.streamingMsg.mid && fmid) this.streamingMsg.mid = fmid;
        this.streamingMsg._dirty = true; // 封口（meta/state/回填正文）要落到盘上
        var summary = this.streamingMsg;
        this.streamingMsg = null;
        this.processTurnAt(summary, Date.now()); // 本轮正常结束：折叠中间过程，只留总结
      } else if (text) {
        // 全程无 delta 的轮次：整块补显
        var blk = this.pushMsg('cc', { text: text, state: frame.is_error ? 'error' : 'done', meta: this.fmtUsage(frame), mid: fmid });
        this.processTurnAt(blk, Date.now());
      }
      this.saveLocalMessages();
    },

    fmtUsage: function (frame) {
      var usage = frame && frame.usage && typeof frame.usage === 'object' ? frame.usage : null;
      var parts = [];
      if (usage && usage.output_tokens) parts.push('↑' + usage.output_tokens);
      if (usage && usage.reasoning_tokens) parts.push('●' + usage.reasoning_tokens);
      if (usage && usage.input_tokens) parts.push('↓' + usage.input_tokens);
      if (frame && frame.cost_usd) parts.push('$' + Number(frame.cost_usd).toFixed(4));
      return parts.join('  ');
    },

    onAsk: function (frame) {
      // ask 到来时思考已结束：空思考块直接清掉；已有正文的块封口，
      // 答复后的新正文落到新块（避免堆进提问前的旧块）
      if (this.streamingMsg && !this.streamingMsg.text && this.streamingMsg.state === 'thinking') {
        var idx = this.msgs.indexOf(this.streamingMsg);
        if (idx >= 0) this.msgs.splice(idx, 1);
        this.streamingMsg = null;
      } else {
        this.sealStreaming();
      }
      var askId = rcString(frame.ask_id);
      if (!askId) return;
      // 接管/重连重发去重：同一 ask 只渲染一张卡片。askMap 随切换清空，
      // 卡片本体可能还在消息区（实时仓落盘载入的）——按 askId 扫一遍
      var old = this.askMap[askId];
      if ((!old || this.msgs.indexOf(old) < 0)) {
        for (var i = this.msgs.length - 1; i >= 0; i--) {
          var q = this.msgs[i];
          if (q && q.role === 'ask' && q.askId === askId) { old = q; break; }
        }
      }
      if (old && !old.answered) { this.askMap[askId] = old; return; }
      var kind = rcString(frame.kind) || 'permission';

      // 完全允许由 CLI 侧 bypassPermissions 承担（set_permission），
      // permission ask 不会到达这里；question 仍必须人工选
      var m = this.pushMsg('ask', {
        askId: askId,
        kind: kind,
        toolName: rcString(frame.tool_name),
        inputSummary: rcSummarizeInput(frame.input),
        questions: kind === 'question' ? rcNormalizeQuestions(frame.input && frame.input.questions) : [],
        answered: false,
        answeredLabel: '',
        sid: rcString(frame.session_id) || this.rcSessionId
      });
      this.askMap[askId] = m;
      this.turnRunning = true; // ask 期间轮未结束，保持停止按钮可点
    },

    onAskReply: function (m, behavior) {
      if (m.answered) return;
      m.answered = true;
      m.answeredLabel = behavior === 'allow' ? '允许' : '拒绝';
      // 答复写映射（实时仓里的静态卡片靠它回放状态）；目标会话用卡片自己的
      rcWriteAskAns(this.$rccwsDbase, m.askId, behavior === 'allow' ? 'allow' : 'deny');
      this.rcSend('ask_reply', {
        session_id: m.sid || this.rcSessionId,
        ask_id: m.askId,
        behavior: behavior
      });
    },

    onPickOption: function (m, qi, label) {
      if (m.answered) return;
      var sel = this.selChoices.slice(0, m.questions.length);
      sel[qi] = label;
      this.selChoices = sel;
      // 多题场景：最后一题选定即提交（词典笔逐题点击）
      var complete = true;
      for (var i = 0; i < m.questions.length; i++) {
        if (!sel[i]) { complete = false; break; }
      }
      if (!complete) return;
      var answers = rcBuildQuestionAnswers(m.questions, sel);
      m.answered = true;
      m.answeredLabel = sel.filter(Boolean).join(' / ');
      this.selChoices = [];
      rcWriteAskAns(this.$rccwsDbase, m.askId, 'allow');
      this.rcSend('ask_reply', {
        session_id: m.sid || this.rcSessionId,
        ask_id: m.askId,
        behavior: 'allow',
        updatedInput: { answers: answers }
      });
    },

    onError: function (frame) {
      var code = rcString(frame.code);
      var message = rcString(frame.message);
      // 卡西回合的失败回帧走 kx_reply；这里兜的是同 echo 的 error（如引擎
      // 转发失败 bg_disconnected）：回合必须收口，不能挂 6 分钟伪超时
      if (this.kxWaitEcho && frame.echo === this.kxWaitEcho) {
        this.kxEndTurn(false, message || code || '出错了');
      }
      // 渠道操作的校验错误：直接 toast——消息区 sys 行在设置弹窗后面，
      // 用户只会看到「点了没反应」（bad_channel 实测事故：端点被服务端
      // 拒绝却毫无提示）
      if (code === 'bad_channel' || code === 'bad_channel_name') {
        this.rcToast(message || '渠道参数不合法（渠道名限英文/数字/连字符）');
        return;
      }
      // 设置面板开着时其余错误也顺带 toast（权限切换失败等同理不可见）；
      // 不 return，后续特定 code 的处理照常。已有专门分支的 code 跳过，
      // 避免双重提示
      var handledCodes = { busy: 1, bg_disconnected: 1, disconnected: 1, unknown_session: 1, ask_timeout: 1 };
      if (this.showSettings && !handledCodes[code]) this.rcToast('[' + (code || 'unknown') + '] ' + message);
      // ask 相关错误：把对应卡片标记为失效，避免按钮还挂着
      var askId = rcString(frame.ask_id);
      if (askId && this.askMap[askId] && !this.askMap[askId].answered) {
        this.askMap[askId].answered = true;
        this.askMap[askId].answeredLabel = code === 'ask_timeout' ? '超时自动拒绝' : '已失效';
      }
      if (code === 'busy') { this.rcToast('Claude 忙碌中，稍后再试'); return; }
      if (code === 'bg_disconnected') {
        // 后台引擎没把帧发出去（连接未就绪）：发送失败要当轮清干净，
        // 不能留着假 streaming 态等 6 分钟伪超时
        this.turnRunning = false;
        this.streamingMsg = null;
        this.rcToast(message || '发送失败：连接已断开');
        return;
      }
      if (code === 'disconnected') {
        // 断线释放等待器的合成帧（mixin _rcReleaseWaiters）：卡西回合在上方
        // 已按 echo 收口；在跑的 CC 轮不动——CLI 常驻，服务端大概率还在跑，
        // 重连后 session_ready(turn_active) 定夺，内容由增量同步补回。
        // 不插错误行：断线状态已有提示，重连是无感的才对
        return;
      }
      if (code === 'unknown_session') {
        // 重建后自动补发：取最后一条没补到 mid 的乐观气泡。mid 只在桥端
        // 真正受理后随 user_msg 广播回来——没 mid = 这条从没送出去过，
        // 重建分支光重建不补发，消息就丢在半路（事故 #11）
        var resend = '';
        for (var ri = this.msgs.length - 1; ri >= 0; ri--) {
          var rm = this.msgs[ri];
          if (rm && rm.role === 'user' && !rm.mid) { resend = rcString(rm.text); break; }
        }
        this._rcResendText = resend;
        this.pushSys(resend ? '会话在服务端已释放，重建后自动补发…' : '会话不存在，已重建');
        // 真重建（桥明确报 unknown_session→走创建路径）：本机渠道/模型绑定应当生效。
        // 别与 resume 兜底统一化——resume 带绑定会经 takeover 把其他端刚切的新模型打回去
        this.rcSend('new_session', { session_id: this.rcSessionId, resume: true, permission_mode: this.permModeParam(), channel: this.rcChannel || undefined, model: this.channelBoundModel(this.rcChannel) || undefined });
        return;
      }
      if (code === 'ask_timeout') {
        this.pushMsg('sys', { text: '权限请求超时未答，已自动拒绝（模型可能重试）' });
        rcWriteAskAns(this.$rccwsDbase, askId, 'timeout');
        this.turnRunning = false;
        this.streamingMsg = null;
        return;
      }
      // 发送链路失败（非 claude 后端发图被拒 / CLI 写轮被拒）：乐观气泡和
      // 思考块都已挂出，必须就地收口——否则底部挂着永远不来的「思考中」
      if (code === 'no_image_support' || code === 'send_failed') {
        this.turnRunning = false;
        this.sealStreaming();
        this.pushMsg('sys', { text: '错误 [' + code + ']：' + (message || '这轮没有发出去') });
        return;
      }
      this.pushMsg('sys', { text: '错误 [' + (code || 'unknown') + ']：' + message });
    }
  }
};
</script>

<style scoped>
/* ========== Claude Code 风格：暖炭黑 + 珊瑚橙 ========== */
.app { flex: 1; flex-direction: row; background-color: #1f1e1d; }

/* ===== 启动画面（盖在最上层；Weex 后声明元素在上，与抽屉同理）===== */
.splash { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #1f1e1d;
          flex-direction: column; justify-content: center; align-items: center; }
.splash-logo { width: 96px; height: 96px; border-radius: 24px; background-color: #E39A6B;
               justify-content: center; align-items: center; }
.splash-logo-img { width: 54px; height: 54px; }
.splash-title { color: #e8e4dd; font-size: 26px; font-weight: bold; margin-top: 28px; letter-spacing: 1px;}
.splash-spin { color: #E39A6B; font-size: 22px; margin-top: 20px; }
.splash-status { color: #8C9AB4; font-size: 14px; margin-top: 12px; }
.splash-st-ok { color: #7fae6f; }
.splash-st-fail { color: #E39A6B; }

/* ===== 左侧导航栏 ===== */
.nav-rail { width: 64px; height: 100%; background-color: #262524; flex-direction: column; align-items: center; padding-top: 14px; padding-bottom: 14px; flex-shrink: 0; }
.rail-item-wrap { width: 44px; height: 44px; margin-bottom: 10px; position: relative; }
.rail-item { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; background-color: #2c2a27; }
.rail-item:active { background-color: #383530; }
.rail-active { background-color: #E39A6B; }
/* 角标挂在方形 wrap 上（圆角元素自身会裁剪越界子元素），负偏移跨立图标
   边缘，描边用导航栏底色做分隔环——chaty.vue online-dot-c / fab-badge 同款 */
.rail-dot { position: absolute; bottom: -1px; right: -1px; width: 12px; height: 12px; border-radius: 10px; background-color: #7bc96f; border-width: 2px; border-color: #262524; }
.rail-badge { position: absolute; bottom: -2px; right: -2px; min-width: 18px; height: 18px; border-radius: 14px; background-color: #e0554d; justify-content: center; align-items: center; padding-left: 4px; padding-right: 4px; border-width: 1px; border-color: #262524; }
.rail-badge-txt { color: #F7FAFF; font-size: 9px; }
.rail-txt { color: #f0eee8; font-size: 13px; font-weight: 600; }
.rail-spacer { flex: 1; min-height: 0; }
/* v2.0.52 修复：rail 定高 100%，新增图/附两钮后 FAB 被挤出屏底——
   紧凑钮压边距 + FAB 上边距收紧 + spacer 可缩，竖屏 960 高度保 FAB 可见 */
.rail-item-tight { margin-bottom: 4px; }
.rail-fab-tight { margin-top: 6px; }
/* v2.0.54：无 wrap 的裸 rail-item 补 wrap 同款 10px 下边距，四钮间距一致 */
.rail-item-gap { margin-bottom: 10px; }
/* 左下角发送/停止按钮（chaty 同款纸飞机） */
.rail-fab { width: 50px; height: 50px; border-radius: 25px; justify-content: center; align-items: center; background-color: #E39A6B; margin-top: 10px; }
/* 传钮二级菜单（v2.0.53）：浮在导航栏右侧，点遮罩或选项即关；Weex 后声明元素在上 */
/* v2.0.56：mask 全屏 absolute+z-index（msg-menu-layer 同款，模板根末尾声明），
   盒子挂 mask 内 absolute——原 fixed/脱离 rail 的写法在真机被 chat-wrap 盖死 */
.attach-menu-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; background-color: rgba(6, 7, 10, 0.14); }
.attach-menu { position: absolute; left: 68px; bottom: 120px; width: 96px; background-color: #262524; border-radius: 14px; padding: 6px 0; border-width: 1px; border-color: rgba(255, 255, 255, 0.08); }
.attach-menu-item { padding: 10px 16px; }
.attach-menu-item:active { background-color: #383530; }
.attach-menu-txt { color: #f0eee8; font-size: 13px; }
.rail-fab:active { opacity: 0.85; }
.rail-fab-img { width: 22px; height: 22px; margin-right: 2px; margin-top: 2px; }
.rail-fab-stop { background-color: #d6544d; }
.rail-fab-stop-txt { color: #F7FAFF; font-size: 16px; margin-top: 2px; }

/* ===== 会话抽屉（悬浮在聊天区上）===== */
.chat-wrap { flex: 1; min-width: 0; min-height: 0; position: relative; flex-direction: column; }
.drawer-mask { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.45); }
.side-drawer { position: absolute; left: 0; top: 0; bottom: 0; width: 220px; background-color: #232220; border-right-width: 1px; border-right-color: #32302c; flex-direction: column; }
.side-top { flex-direction: row; padding: 8px; border-bottom-width: 1px; border-bottom-color: #32302c; }
.side-btn { height: 32px; border-radius: 10px; justify-content: center; align-items: center; }
.side-btn:active { opacity: 0.85; }
.side-btn-primary { flex: 1; background-color: #E39A6B; margin-right: 6px; }
.side-btn-ghost { width: 56px; background-color: #2c2a27; }
.side-btn-txt { color: #f0eee8; font-size: 12px; font-weight: 600; }
.session-scroller { flex: 1; min-height: 0; }
.c-item { flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; height: 54px; border-bottom-width: 1px; border-bottom-color: #2b2926; }
.c-item:active { background-color: #2c2a27; }
.c-active { background-color: #2c2a27; border-left-width: 3px; border-left-color: #E39A6B; }
.c-body { flex: 1; min-width: 0; }
.c-name { color: #e8e6e0; font-size: 13px; lines: 1; text-overflow: ellipsis; flex: 1; }
.c-summary { color: #8C9AB4; font-size: 11px; margin-top: 2px; lines: 1; text-overflow: ellipsis; flex: 1; }
.c-name-row { flex-direction: row; align-items: center; justify-content: space-between; }
.c-sum-row { flex-direction: row; align-items: center; justify-content: space-between; margin-top: 2px; }
.c-badge { min-width: 16px; height: 16px; border-radius: 10px; background-color: #e0554d; align-items: center; justify-content: center; padding-left: 4px; padding-right: 4px; }
.c-badge-txt { color: #F7FAFF; font-size: 9px; }
/* 置顶角标 + 切换钮（v2.0.53） */
.c-pin { color: #E39A6B; font-size: 11px; margin-right: 4px; }
.c-pin-btn { border-width: 1px; border-color: #3a3833; border-radius: 14px; padding: 2px 8px; margin-right: 6px; }
.c-pin-btn:active { background-color: #2c2a27; }
.c-pin-btn-txt { color: #8C9AB4; font-size: 10px; }
.c-run { color: #7bc96f; font-size: 10px; margin-left: 8px; }
.c-time { color: #6e6a62; font-size: 9px; margin-left: 8px; }
.sess-empty { padding: 16px 10px; align-items: center; }
.sess-empty-txt { color: #8C9AB4; font-size: 11px; }

/* ===== 聊天区 ===== */
.chat-zone { flex: 1; flex-direction: column; min-height: 0; background-color: #1f1e1d; position: relative; }

.msg-scroll { flex: 1; min-height: 0; padding: 14px 50px; }
.anchor { height: 1px; font-size: 1px; }

/* 加载/同步提示 */
.sync-float { position: absolute; left: 0; right: 0; bottom: 10px; flex-direction: row; justify-content: center; }
.sync-txt { color: #8C9AB4; font-size: 11px; }
.empty-glyph-spin { color: #8C9AB4; }

/* 待发附件栏（v2.0.52）：横滑缩略图/文件 chip + 发送钮，浮在消息区底部 */
.pend-bar { position: absolute; left: 0; right: 0; bottom: 12px; flex-direction: row; align-items: center;
            padding-left: 12px; padding-right: 12px; }
.pend-scroll { flex: 1; height: 70px; }
.pend-row { flex-direction: row; align-items: center; }
.pend-thumb-wrap { position: relative; width: 62px; height: 62px; margin-right: 10px; }
.pend-thumb { width: 62px; height: 62px; border-radius: 10px; background-color: #3a3833; }
.pend-x { position: absolute; top: -6px; right: -6px; width: 22px; height: 22px; border-radius: 14px;
          background-color: #E39A6B; justify-content: center; align-items: center; }
.pend-x:active { opacity: 0.7; }
.pend-x-txt { color: #F7FAFF; font-size: 14px; }
.pend-chip { background-color: #3a3833; border-radius: 10px; padding: 8px 12px; margin-right: 10px;
             max-width: 220px; }
.pend-chip:active { background-color: #474440; }
.pend-chip-txt { color: #f0eee8; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.pend-send { background-color: #E39A6B; border-radius: 18px; padding: 8px 16px; margin-left: 8px; }
.pend-send:active { opacity: 0.8; }
.pend-send-txt { color: #F7FAFF; font-size: 14px; }

/* 工作过程分割线（折叠一轮的工具/中间分析） */
.work-div { flex-direction: row; align-items: center; margin-top: 4px; margin-bottom: 12px; padding: 6px 0; }
.work-div:active { opacity: 0.65; }
.work-div-line { flex: 1; height: 1px; background-color: #3a3833; }
.work-div-txt { color: #8C9AB4; font-size: 11px; margin-left: 10px; margin-right: 10px; }

/* 加载更早历史 */
.load-more-wrap { flex-direction: row; justify-content: center; margin-top: 4px; margin-bottom: 12px; }
.load-more-btn { border-width: 1px; border-color: #3a3833; border-radius: 18px; padding: 5px 14px; background-color: #262524; }
.load-more-btn:active { background-color: #2c2a27; }
.load-more-txt { color: #8C9AB4; font-size: 11px; }

/* ===== 用户消息：右侧暖灰气泡 ===== */
.row-user { flex-direction: row; justify-content: flex-end; margin-top: 4px; margin-bottom: 12px; }
.user-bubble { max-width: 78%; background-color: #3a3833; border-radius: 14px; border-bottom-right-radius: 4px; padding: 9px 13px; }
.user-text { color: #f0eee8; font-size: 14px; line-height: 21px; }
/* 用户气泡里的图片/附件 chip（v2.0.52）：图 160 见方，多张纵向排 */
.user-img { width: 160px; height: 160px; border-radius: 10px; margin-bottom: 6px; }
.user-att { background-color: #2c2a27; border-radius: 10px; padding: 6px 10px; margin-top: 4px; margin-bottom: 6px; }
.user-att-txt { color: #d8d4cc; font-size: 12px; lines: 1; text-overflow: ellipsis; }

/* ===== Claude 回复：全宽会话块 ===== */
.cc-block { margin-bottom: 14px; }
.cc-head { flex-direction: row; align-items: center; margin-bottom: 6px; }
.cc-glyph { color: #E39A6B; font-size: 15px; font-weight: 700; margin-right: 6px; }
.cc-name { color: #b6b2a9; font-size: 12px; font-weight: 700; }
.cc-state { color: #E39A6B; font-size: 10px; margin-left: 8px; }
.cc-state-err { color: #d6544d; }
.cc-body { padding-left: 2px; }
.cc-text { color: #e8e6e0; font-size: 14px; line-height: 22px; }
.cc-text-dim { color: #8C9AB4; }

/* ===== Markdown 渲染（参考 assis.vue）===== */
.md-wrap { flex-direction: column; }
.md-line { flex-direction: row; flex-wrap: wrap; align-items: center; margin-bottom: 4px; }
.md-prefix { margin-right: 4px; }
.md-paragraph { color: #e8e6e0; font-size: 14px; line-height: 22px; }
.md-more { color: #6f6b62; font-size: 12px; line-height: 18px; }
.md-list { color: #e8e6e0; font-size: 14px; line-height: 22px; }
.md-quote { color: #a09c93; font-size: 13px; line-height: 20px; }
.md-heading1 { color: #f0eee8; font-size: 20px; line-height: 28px; font-weight: 700; }
.md-heading2 { color: #f0eee8; font-size: 18px; line-height: 26px; font-weight: 700; }
.md-heading3 { color: #e8e6e0; font-size: 16px; line-height: 24px; font-weight: 700; }
.md-line-quote { padding-left: 8px; border-left-width: 2px; border-left-color: #b85c3f; background-color: rgba(217, 119, 87, 0.08); border-radius: 8px; }
.md-bold { color: #f0eee8; font-weight: 700; }
.md-italic { font-style: italic; }
.md-link { color: #82b8c9; text-decoration: underline; }
.md-code { color: #9ec3a8; font-size: 13px; line-height: 20px; background-color: #262524; padding-left: 6px; padding-right: 6px; padding-top: 1px; padding-bottom: 1px; border-radius: 8px; }
.md-codeblock { background-color: #191817; border-left-width: 2px; border-left-color: #b85c3f; border-radius: 10px; padding: 10px; margin-top: 4px; margin-bottom: 8px; }
.md-codeblock-txt { color: #b6b2a9; font-size: 12px; line-height: 18px; }
/* 消息复制菜单（chaty 同款结构，暖灰配色贴合本页主题） */
.msg-menu-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; background-color: rgba(6, 7, 10, 0.14); }
.msg-menu-box { position: absolute; background-color: #2e2c29; border-radius: 14px; padding: 6px; border-width: 1px; border-color: rgba(255, 255, 255, 0.08); }
.msg-menu-item { flex-direction: row; height: 40px; padding-left: 16px; padding-right: 16px; border-radius: 10px; justify-content: center; align-items: center; background-color: rgba(255, 255, 255, 0.045); margin: 4px; }
.msg-menu-icon { width: 16px; height: 16px; margin-right: 6px; }
.msg-menu-txt { color: #f0eee8; font-size: 14px; font-weight: 600; }
.md-hr { height: 1px; background-color: #3a3833; margin-top: 8px; margin-bottom: 8px; }
.md-spacer { height: 6px; }
.think-row { flex-direction: row; align-items: center; padding-top: 2px; padding-bottom: 2px; }
.think-glyph { color: #E39A6B; font-size: 13px; margin-right: 6px; }
.think-txt { color: #a09c93; font-size: 12px; }
.cc-meta { color: #6e6a62; font-size: 10px; margin-top: 6px; margin-left: 2px; }

/* ===== 工具调用条 ===== */
.tool-block { flex-direction: row; align-items: center; background-color: #292725; border-left-width: 2px; border-left-color: #b85c3f; border-radius: 10px; padding: 6px 10px; margin-top: 2px; margin-bottom: 8px; }
.tool-glyph { color: #E39A6B; font-size: 12px; font-weight: 700; margin-right: 8px; }
.tool-line { flex: 1; color: #a09c93; font-size: 12px; lines: 1; text-overflow: ellipsis; }
/* 工具行极简态（UI 设置关掉边框）：去底色边框圆角缩进，只留灰色文本 */
.tool-block-plain { background-color: transparent; border-left-width: 0; border-left-color: transparent; border-radius: 0; padding-left: 0; padding-right: 0; padding-top: 2px; padding-bottom: 2px; }

/* ===== 系统事件行 ===== */
.sys-row { flex-direction: row; align-items: center; margin-top: 2px; margin-bottom: 8px; }
.sys-dot { color: #6e6a62; font-size: 12px; margin-right: 6px; }
.sys-txt { flex: 1; color: #8C9AB4; font-size: 11px; lines: 2; text-overflow: ellipsis; }

/* ===== ask 卡片：左侧黄条 ===== */
.ask-card { background-color: #292725; border-radius: 14px; border-left-width: 3px; border-left-color: #e0b04b; padding: 12px; margin-top: 4px; margin-bottom: 12px; }
.ask-head { flex-direction: row; align-items: center; margin-bottom: 6px; }
.ask-title { flex: 1; color: #e0b04b; font-size: 13px; font-weight: 700; letter-spacing: 1px;}
.ask-tool-chip { background-color: #1f1e1d; border-radius: 10px; padding: 3px 8px; }
.ask-tool-txt { color: #82b8c9; font-size: 11px; font-weight: 600; }
.ask-input { color: #b6b2a9; font-size: 12px; line-height: 17px; margin-bottom: 6px; }
.ask-btns { flex-direction: row; margin-top: 8px; }
.ask-btn { border-radius: 10px; height: 32px; justify-content: center; align-items: center; padding-left: 20px; padding-right: 20px; margin-right: 10px; }
.ask-btn:active { opacity: 0.85; }
.ask-allow { background-color: #3d7a52; }
.ask-deny { background-color: #a8443f; }
.ask-btn-txt { color: #F7FAFF; font-size: 13px; font-weight: 600; }
.ask-answered { color: #5bab6e; font-size: 11px; margin-top: 8px; }
.ask-q-block { margin-top: 10px; }
.ask-q-text { color: #f0eee8; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.ask-opt { background-color: #242220; border-width: 1px; border-color: #3a3833; border-radius: 10px; padding: 9px 11px; margin-bottom: 7px; }
.ask-opt:active { background-color: #332f2a; border-color: #b85c3f; }
.ask-opt-txt { color: #f0eee8; font-size: 13px; font-weight: 500; }
.ask-opt-desc { color: #8C9AB4; font-size: 11px; margin-top: 3px; }

/* ===== 卡西视图（统一流水）：紫色身份色，其余复用 CC 样式 ===== */
.kx-block { margin-bottom: 14px; }
.kx-head { flex-direction: row; align-items: center; margin-bottom: 6px; }
.kx-glyph { color: #b084d9; font-size: 15px; font-weight: 700; margin-right: 6px; }
.kx-name { color: #b6b2a9; font-size: 12px; font-weight: 700; }
.kx-trig-row { flex-direction: row; align-items: center; margin-top: 4px; margin-bottom: 10px; padding: 6px 10px; background-color: rgba(224, 176, 75, 0.10); border-left-width: 2px; border-left-color: #e0b04b; border-radius: 10px; }
.kx-trig-txt { color: #e0b04b; font-size: 12px; line-height: 17px; }
.rail-fab-busy-txt { color: #F7FAFF; font-size: 20px; font-weight: 700; }

/* ===== 空态 ===== */
.empty-hint { justify-content: center; align-items: center; padding-top: 80px; }
.empty-glyph { color: #E39A6B; font-size: 28px; font-weight: 700; margin-bottom: 12px; }
.empty-t { color: #8C9AB4; font-size: 14px; }

/* ===== 设置弹窗（全高直角分栏面板：左导航 + 右内容）===== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(4, 8, 20, 0.6); justify-content: center; align-items: center; }
/* 去圆角去内边距、加宽为 86% 屏宽；卡片上下不再留边，内容分栏自己控制留白 */
.modal-box { width: 86%; height: 100%; background-color: #292725; flex-direction: row; }
.set-nav { width: 108px; background-color: #232220; border-right-width: 1px; border-right-color: #32302c; padding-top: 10px; flex-direction: column; }
.set-nav-item { padding: 12px 10px; border-left-width: 3px; border-left-color: transparent; }
.set-nav-item:active { background-color: #2c2a27; }
.set-nav-active { background-color: #2c2a27; border-left-color: #E39A6B; }
.set-nav-txt { color: #b6b2a9; font-size: 13px; }
.set-nav-txt-on { color: #f0eee8; font-weight: 700; }
.set-body { flex: 1; flex-direction: column; }
.set-pane { padding: 14px; }
.set-empty { color: #8C9AB4; font-size: 12px; margin-top: 10px; }
/* 渠道列表行（渠道设置分栏） */
.chan-item { flex-direction: row; align-items: center; justify-content: space-between; height: 40px; background-color: #242220; border-radius: 10px; padding-left: 10px; padding-right: 10px; margin-bottom: 8px; }
.chan-item:active { background-color: #332f2a; }
.chan-name { color: #e8e6e0; font-size: 13px; lines: 1; text-overflow: ellipsis; flex: 1; margin-right: 8px; }
.chan-mark { color: #7bc96f; font-size: 11px; font-weight: 600; }
.chan-edit { color: #82b8c9; font-size: 11px; margin-left: 8px; padding-left: 10px; padding-top: 6px; padding-bottom: 6px; }
.chan-refresh { height: 36px; border-width: 1px; border-color: #3a3833; border-radius: 10px; justify-content: center; align-items: center; margin-bottom: 8px; }
.chan-refresh-txt { color: #8C9AB4; font-size: 12px; }
/* 测试结果（独立于 set-hint 的着色行） */
.test-result { font-size: 11px; margin-top: 6px; lines: 3; text-overflow: ellipsis; }
.test-ok { color: #7bc96f; }
.test-err { color: #d6544d; }
.modal-scroll { flex: 1; }
.modal-title { color: #f0eee8; font-size: 16px; font-weight: 700; margin-bottom: 12px; letter-spacing: 1px;}
.modal-field { margin-bottom: 10px; }
.field-label { color: #a09c93; font-size: 12px; margin-bottom: 4px; }
.field-input { height: 36px; background-color: #242220; border-radius: 10px; justify-content: center; padding-left: 10px; padding-right: 10px; }
.field-input:active { background-color: #332f2a; }
.field-input-txt { color: #e8e6e0; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.field-input-row { flex-direction: row; align-items: center; justify-content: space-between; }
.bg-toggle-row { flex-direction: row; justify-content: space-between; align-items: center; }
.bg-toggle { width: 32px; height: 18px; border-radius: 14px; justify-content: center; padding: 2px; }
.bg-toggle-thumb { width: 14px; height: 14px; border-radius: 10px; background-color: #F7FAFF; transition-property: transform; transition-duration: 0.2s; }
.field-input-switch { color: #e0b04b; font-size: 12px; font-weight: 600; margin-left: 10px; }
.set-hint { color: #e0b04b; font-size: 11px; margin-top: 4px; }
.modal-btns { flex-direction: row; margin-top: 12px; }
.modal-btn { flex: 1; border-radius: 10px; height: 34px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn:active { opacity: 0.85; }
.modal-btn-primary { background-color: #E39A6B; }
.modal-btn-danger { background-color: #a8443f; }
.modal-btn-secondary { background-color: #383530; }
.modal-btn-txt { color: #F7FAFF; font-size: 13px; font-weight: 600; }
.modal-danger-line { margin-top: 14px; align-items: center; }
.modal-danger-line:active { opacity: 0.7; }
.modal-danger-txt { color: #d6544d; font-size: 11px; }

/* ===== Ztai rccws v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brandbar { height: 18px; flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; flex-shrink: 0; background-color: rgba(10, 18, 36, 0.72); border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.10); }
.zt-brand { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; }
.zt-brand-sp { flex: 1; }
.zt-brand-page { color: #8C9AB4; font-size: 10px; letter-spacing: 1px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.app { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
.splash { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
.splash-logo { background-color: #0E5A4E; border-radius: 24px; }
.splash-title { color: #E6EEFC; }
.splash-spin { color: #2BD4B0; }
.splash-status { color: #8C9AB4; }
.splash-st-ok { color: #3FD98B; }
.splash-st-fail { color: #FF6B61; }
/* 左侧导航栏 */
.nav-rail { background-color: #091020; border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.08); }
.rail-item { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.rail-item:active { background-color: #1B2745; }
.rail-active { background-color: #0E5A4E; border-color: rgba(157, 242, 218, 0.40); }
.rail-txt { color: #E6EEFC; }
.rail-badge { background-color: #FF6B61; }
.rail-badge-txt { color: #2A0B09; }
.rail-dot { background-color: #FF6B61; }
.rail-fab { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.16); }
.rail-fab-stop { background-color: rgba(255, 107, 97, 0.18); border-color: rgba(255, 107, 97, 0.44); }
.rail-fab-stop-txt { color: #FF6B61; }
/* 会话抽屉 */
.side-drawer { background-color: #0A1224; border-right-color: rgba(157, 242, 218, 0.10); }
.side-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.side-btn-primary { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-color: rgba(157, 242, 218, 0.72); }
.side-btn-txt { color: #E6EEFC; }
.c-item { border-bottom-color: rgba(157, 242, 218, 0.06); }
.c-item:active { background-color: #121A2E; }
.c-active { background-color: #121A2E; border-left-width: 3px; border-left-color: #2BD4B0; }
.c-name { color: #E6EEFC; }
.c-summary { color: #8C9AB4; }
.c-time { color: #8C9AB4; }
.c-badge { background-color: #FF6B61; }
.c-badge-txt { color: #2A0B09; }
.c-run { color: #2BD4B0; }
.sess-empty-txt { color: #8C9AB4; }
/* 聊天主区 */
.chat-zone { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0A1626 60%, #0C2030 100%); }
.user-bubble { background-color: #0E5A4E; background-image: linear-gradient(135deg, #11685A 0%, #0E5A4E 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.22); }
.user-text { color: #CFF7EA; }
.cc-block { background-color: transparent; }
.cc-text { color: #E6EEFC; }
.cc-text-dim { color: #8C9AB4; }
.cc-name { color: #E6EEFC; }
.cc-state { color: #8C9AB4; }
.cc-state-err { color: #FF6B61; }
.md-paragraph { color: #E6EEFC; }
.md-heading1 { color: #E6EEFC; }
.md-heading2 { color: #E6EEFC; }
.md-heading3 { color: #E6EEFC; }
.md-quote { color: #8C9AB4; }
.md-codeblock { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.md-codeblock-txt { color: #9DF2DA; }
.md-link { color: #7C9CF5; }
.md-hr { background-color: rgba(157, 242, 218, 0.12); }
.sys-txt { color: #8C9AB4; }
.think-glyph { color: #2BD4B0; }
.think-txt { color: #8C9AB4; }
.tool-glyph { color: #A5B8FF; }
.tool-line { color: #8C9AB4; }
.ask-card { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 16px; }
.ask-title { color: #E6EEFC; }
.ask-q-text { color: #E6EEFC; }
.ask-tool-txt { color: #8C9AB4; }
.ask-input { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.ask-opt { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.ask-opt-txt { color: #E6EEFC; }
.ask-opt-desc { color: #8C9AB4; }
.ask-allow { background-color: #2BD4B0; }
.ask-deny { background-color: rgba(255, 107, 97, 0.16); border-width: 1px; border-color: rgba(255, 107, 97, 0.42); }
.ask-btn-txt { color: #E6EEFC; }
.ask-answered { color: #8C9AB4; }
.kx-block { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.kx-name { color: #E6EEFC; }
.kx-glyph { color: #2BD4B0; }
.kx-trig-txt { color: #8C9AB4; }
.empty-glyph { color: #2BD4B0; }
.empty-t { color: #8C9AB4; }
.load-more-btn { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 16px; }
.load-more-txt { color: #8C9AB4; }
.sync-txt { color: #8C9AB4; }
.pend-chip { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.pend-chip-txt { color: #8C9AB4; }
.pend-send { background-color: #2BD4B0; }
.pend-send-txt { color: #06251F; }
.work-div-txt { color: #8C9AB4; }
/* 附件菜单 */
.attach-menu { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 16px; }
.attach-menu-item:active { background-color: #1B2745; }
.attach-menu-txt { color: #E6EEFC; }
/* 弹窗 / 设置 */
.modal-overlay { background-color: rgba(4, 8, 20, 0.72); }
.modal-box { background-color: #0A1224; background-image: linear-gradient(150deg, #0A1730 0%, #0C2030 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.set-nav { background-color: #091020; border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.set-nav-item:active { background-color: #121A2E; }
.set-nav-active { background-color: #121A2E; border-left-width: 3px; border-left-color: #2BD4B0; }
.set-nav-txt { color: #8C9AB4; }
.set-nav-txt-on { color: #9DF2DA; }
.modal-title { color: #E6EEFC; letter-spacing: 2px; }
.field-label { color: #8C9AB4; }
.field-input { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.field-input-txt { color: #E6EEFC; }
.set-hint { color: #8C9AB4; }
.chan-name { color: #E6EEFC; }
.chan-mark { color: #8C9AB4; }
.chan-refresh-txt { color: #9DF2DA; }
.set-empty { color: #8C9AB4; }
.test-ok { color: #3FD98B; }
.test-err { color: #FF6B61; }
.modal-btn { border-radius: 12px; }
.modal-btn-primary { background-color: #0E5A4E; border-width: 1px; border-color: rgba(157, 242, 218, 0.38); }
.modal-btn-danger { background-color: #FF6B61; }
.modal-btn-secondary { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.modal-btn-txt { color: #E6EEFC; }
.modal-danger-line { border-width: 1px; border-color: rgba(255, 107, 97, 0.34); }
.modal-danger-txt { color: #FF6B61; }
/* 消息菜单 */
.msg-menu-layer { background-color: rgba(4, 8, 20, 0.55); }
.msg-menu-box { background-color: rgba(18, 26, 46, 0.98); border-color: rgba(157, 242, 218, 0.16); }
.msg-menu-txt { color: #E6EEFC; }
/* 补充：附件菜单遮罩 */
.attach-menu-mask { background-color: rgba(4, 8, 20, 0.55); }
.drawer-mask { background-color: rgba(4, 8, 20, 0.55); }
/* 补充：旧暖棕 / 橙色残留清理 */
.side-top { border-bottom-color: rgba(157, 242, 218, 0.10); }
.side-btn-ghost { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.c-pin-btn { border-color: rgba(157, 242, 218, 0.12); }
.c-pin-btn:active { background-color: #1B2745; }
.pend-thumb { background-color: #16203A; }
.pend-x { background-color: #FF6B61; }
.pend-x-txt { color: #2A0B09; }
.work-div-line { background-color: rgba(157, 242, 218, 0.10); }
.user-att { background-color: #16203A; }
.user-att-txt { color: #A9B8D4; }
.cc-glyph { color: #2BD4B0; }
.cc-meta { color: #8C9AB4; }
.md-list { color: #E6EEFC; }
.md-bold { color: #E6EEFC; }
.md-code { color: #9DF2DA; background-color: #0E1626; }
.md-line-quote { border-left-color: #2BD4B0; background-color: rgba(43, 212, 176, 0.08); }
.md-more { color: #8C9AB4; }
.ask-tool-chip { background-color: #16203A; }
.kx-trig-row { background-color: rgba(255, 183, 77, 0.10); border-left-color: #FFB74D; }
.chan-item { background-color: #16203A; }
.chan-item:active { background-color: #1B2745; }
.chan-edit { color: #9DF2DA; }
.chan-refresh { border-color: rgba(157, 242, 218, 0.12); }
.bg-toggle-thumb { background-color: #9DF2DA; }
.field-input-switch { color: #FFB74D; }
.sys-dot { color: #8C9AB4; }
.rail-fab-busy-txt { color: #9DF2DA; }
.splash-title { letter-spacing: 2px; }
/* 主确认键：亮薄荷渐变 + 深色字（新增 modal-btn-t-solid） */
.modal-btn-primary { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.72); }
.modal-btn-t-solid { color: #06251F; font-weight: bold; }
</style>
