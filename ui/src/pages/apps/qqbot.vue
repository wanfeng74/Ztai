<template>
  <div class="app">
    <!-- 启动动画罩子：背后完成初始化后淡出 -->
    <div v-if="showCover" class="startup-cover" @click="forceHideCover" :style="{ opacity: coverOpacity }">
      <image class="startup-icon" :src="require('../../res/desktop/qq2.png')" :style="{ transform: 'scale(' + iconScale + ')' }"></image>
    </div>

    <div :class="['sidebar', sideCollapsed ? 'sidebar-collapsed' : '']">
      <!-- 左侧竖列导航 -->
      <div class="nav-rail">
        <div class="rail-av-wrap" @click="openProfilePage">
          <image class="avatar-img-s" v-if="selfId" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=140'"></image>
          <div class="avatar-small" v-else>
            <text class="av-char">?</text>
          </div>
          <div :class="['status-dot', wsConnected ? 'status-online' : 'status-offline']"></div>
        </div>

        <div :class="['rail-item', activeTab === 'chats' ? 'rail-active' : '']" @click="onRailTabTap('chats')">
          <image :class="['rail-icon', activeTab === 'chats' ? 'rail-icon-active' : '']" :src="require('../../res/tabs/tab_msg.png')" resize="contain"></image>
        </div>
        <div :class="['rail-item', activeTab === 'groups' ? 'rail-active' : '']" @click="onRailTabTap('groups')">
          <image :class="['rail-icon', activeTab === 'groups' ? 'rail-icon-active' : '']" :src="require('../../res/tabs/tab_group.png')" resize="contain"></image>
        </div>
        <div :class="['rail-item', activeTab === 'contacts' ? 'rail-active' : '']" @click="onRailTabTap('contacts')">
          <image :class="['rail-icon', activeTab === 'contacts' ? 'rail-icon-active' : '']" :src="require('../../res/tabs/tab_contact.png')" resize="contain"></image>
        </div>

        <div class="rail-spacer"></div>

        <div class="rail-item rail-set-btn" @click="openSettings">
          <image class="rail-set-icon" :src="require('../../res/svg/setting.png')"></image>
        </div>
      </div>

      <div class="side-main" v-if="!sideCollapsed">
        <!-- ===== Ztai v2 品牌条 ===== -->
        <div class="zt-brandbar">
          <text class="zt-brand">Ztai</text>
          <div class="zt-brand-sp"></div>
          <text class="zt-brand-page">笔上 QQ</text>
        </div>
        <!-- 顶部搜索栏 -->
        <div class="search-topbar">
          <div class="search-box" @click="openSearchKeyboard">
            <text :class="['search-box-txt', searchText ? 'search-box-txt-active' : '']">{{ searchText || '搜索' }}</text>
          </div>
          <div class="search-add-btn" @click="onAddBtnTap">
            <text class="search-add-txt">{{ searchText ? '×' : '+' }}</text>
          </div>
        </div>

        <scroller class="contact-scroller" @loadmore="onContactListLoadMore" loadmoreoffset="300">
        <div v-if="activeTab === 'chats'">
          <div v-if="pendingAddRequestCount > 0 && !searchText" class="c-item" @click="openRequestPanel">
            <div class="c-av-wrap">
              <div class="req-entry-av"><text class="req-entry-av-txt">!</text></div>
            </div>
            <div class="c-body">
              <text class="c-name">好友 / 入群申请</text>
              <text class="c-preview">{{ pendingAddRequestCount + ' 条待处理' }}</text>
            </div>
            <div class="badge">
              <text class="badge-t">{{ pendingAddRequestCount > 99 ? '99+' : pendingAddRequestCount }}</text>
            </div>
          </div>
          <div v-for="(c, i) in renderChatList" :key="'chat_' + c.type + '_' + c.id"
               :class="['c-item', isCurrent(c) ? 'c-active' : '']"
               @click="selectChat(c)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="getAvatarUrl(c.type, c.id)"></image>
              <div class="c-push-off-dot" v-if="isRelayPushOff(c.type, c.id)"></div>
            </div>
            <div class="c-body">
              <div class="c-row1">
                <text class="c-name">{{ c.name }}</text>
                <text class="c-time">{{ fmtTime(c.lastTime) }}</text>
              </div>
              <text class="c-preview">{{ c.lastMsg || ' ' }}</text>
            </div>
            <div class="badge" v-if="c.unread > 0">
              <text class="badge-t">{{ c.unread > 99 ? '99+' : c.unread }}</text>
            </div>
          </div>
          <div v-if="filteredChatList.length === 0" class="empty-hint">
            <text class="empty-t">{{ loadingHistory ? '加载中...' : (searchText ? '没有匹配的会话' : '暂无会话') }}</text>
          </div>
        </div>

        <div v-if="activeTab === 'groups'">
          <div v-for="(g, i) in renderGroupList" :key="'group_' + g.group_id" class="c-item" @click="openGroup(g)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="'https://p.qlogo.cn/gh/' + g.group_id + '/' + g.group_id + '/140/'"></image>
            </div>
            <div class="c-body">
              <text class="c-name">{{ g.group_name || g.group_id }}</text>
              <text class="c-preview">{{ g.member_count ? g.member_count + ' 位成员' : '' }} · {{ g.group_id }}</text>
            </div>
          </div>
          <div v-if="filteredGroupList.length === 0" class="empty-hint">
            <text class="empty-t">{{ searchText ? '没有匹配的群组' : '暂无群组' }}</text>
          </div>
        </div>

        <div v-if="activeTab === 'contacts'">
          <div v-if="!searchText" class="c-item" @click="openRequestPanel">
            <div class="c-av-wrap">
              <div class="req-entry-av"><text class="req-entry-av-txt">!</text></div>
            </div>
            <div class="c-body">
              <text class="c-name">新的朋友</text>
              <text class="c-preview">{{ pendingAddRequestCount > 0 ? (pendingAddRequestCount + ' 条待处理') : '好友 / 入群申请' }}</text>
            </div>
            <div class="badge" v-if="pendingAddRequestCount > 0">
              <text class="badge-t">{{ pendingAddRequestCount > 99 ? '99+' : pendingAddRequestCount }}</text>
            </div>
          </div>
          <div v-for="(f, i) in renderFriendList" :key="'friend_' + f.user_id" class="c-item" @click="openFriend(f)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + f.user_id + '&s=140'"></image>
            </div>
            <div class="c-body">
              <text class="c-name">{{ f.remark || f.nickname || f.user_id }}</text>
              <text class="c-preview">{{ f.user_id }}</text>
            </div>
          </div>
          <div v-if="filteredFriendList.length === 0" class="empty-hint">
            <text class="empty-t">{{ searchText ? '没有匹配的好友' : '暂无联系人' }}</text>
          </div>
        </div>
        <div v-if="contactListMoreCount > 0" class="c-item" @click="onContactListLoadMore">
          <div class="c-body">
            <text class="c-preview">{{ '上拉或点击加载更多（还有 ' + contactListMoreCount + ' 项）' }}</text>
          </div>
        </div>
        </scroller>
      </div>
    </div>

    <div class="chat-zone">
      <!-- 2026-09-25 主人要求：拉未读时**全屏**显示「正在获取未读消息，共 X 条，已获取 Y 条」。
           原来只是列表里的一行，容易被忽略；现在盖住整个会话区，收口或 8 秒兜底后消失。 -->
      <div v-if="unreadOverlayVisible" class="unread-overlay">
        <text class="unread-overlay-txt">{{ unreadOverlayText() }}</text>
      </div>
      <div v-if="currentChat" class="chat-main">
        <scroller class="msg-scroll" ref="msgScroller" @scroll="onMsgScroll">
          <!-- 列表头部**恒定占一行高度**（2026-09-24「滑动中跳一下」修复）：
               原先未读进度 / 补拉提示 / 加载更多是各自 v-if，一出现或消失就把下面的
               消息整体顶动约 50px —— 用户正滚在顶部附近时就是肉眼可见的"跳一下"。
               现在只保留一个 wrapper（高度固定），里面的按钮互斥切换，高度不再变化。 -->
          <div class="load-more-wrap">
            <div v-if="unreadProgress" class="load-more-btn">
              <text class="load-more-txt">{{ unreadProgress }}</text>
            </div>
            <div v-else-if="syncGapWarning" class="load-more-btn" @click="onSyncGapTap">
              <text class="load-more-txt">{{ syncGapWarning }}</text>
            </div>
            <div v-else-if="hasMoreMessages" class="load-more-btn" @click="loadMoreMessages">
              <text class="load-more-txt">加载更多 ({{ messages.length - displayCount }})</text>
            </div>
            <div v-else-if="currentChat && !historyNoMore" class="load-more-btn" @click="pullOlderHistory">
              <text class="load-more-txt">{{ historyPulling ? '正在同步...' : '同步更早消息' }}</text>
            </div>
            <div v-else-if="currentChat && historyPulling" class="load-more-btn">
              <text class="load-more-txt">正在同步...</text>
            </div>
          </div>

                    <div v-for="(m, i) in displayedMessages" :key="messageRenderKey(m, i)">
            <!-- 未读分界线：进会话时按本地已读游标定位，明确标出「以下为未读」，不依赖瞬时进度 -->
            <div v-if="showUnreadDivider(i)" class="msg-unread-divider">
              <text class="msg-unread-divider-txt">{{ unreadDividerText }}</text>
            </div>
            <div v-if="shouldShowTimeSeparator(m, i)" class="msg-time-separator">
              <text class="msg-time-separator-text">{{ fmtTime(m.time) }}</text>
            </div>
            <!-- notice 提示条：居中灰字（戳一戳/撤回/进出群/禁言等） -->
            <div v-if="m.isTip" class="msg-tip-row">
              <text class="msg-tip-txt">{{ m.text }}</text>
            </div>
            <div v-if="!m.isTip" :class="['msg-wrapper', m.isSelf ? 'msg-self' : 'msg-other', isMessageGroupContinuation(m, i) ? 'msg-group-continuation' : '', isMessageGroupContinuation(displayedMessages[i + 1], i + 1) ? 'msg-group-previous' : '']">
            <div class="msg-av-wrap" v-if="!m.isSelf" :class="isMessageGroupContinuation(m, i) ? 'msg-av-hidden' : ''" @click="openMemberCard(m)">
              <!-- v-if 而不是 opacity:0：连续消息的头像不必再去下 640px 的图；
                   s=140 已经远超 32px 显示框所需（原来 640 是 21 倍面积的解码）。 -->
              <image v-if="!isMessageGroupContinuation(m, i)" class="msg-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + m.senderId + '&s=140'"></image>
            </div>
            <div :class="['msg-content', m.isSelf ? 'msg-content-self' : 'msg-content-other']">
              <div class="msg-sender-row" v-if="!m.isSelf && currentChat.type === 'group' && !isMessageGroupContinuation(m, i)">
                <text class="msg-sender">{{ m.senderName }}</text>
                <text v-if="msgRoleBadge(m)" :class="['msg-role-badge', msgRoleBadge(m).cls]">{{ msgRoleBadge(m).text }}</text>
                <text v-if="msgTitleChip(m)" class="msg-title-chip">{{ msgTitleChip(m) }}</text>
              </div>
              
              <div :class="[
                    'msg-bubble', 
                    isOnlyImage(m) ? 'bubble-image-only' : (m.isSelf ? 'bubble-self' : 'bubble-other'), 
                    (messageContextMenu.visible && messageContextMenu.msg === m) ? 'bubble-selected' : '',
                    isMessageGroupContinuation(displayedMessages[i + 1], i + 1) ? (m.isSelf ? 'bubble-self-cont' : 'bubble-other-cont') : ''
                  ]"
                  @longpress="openMessageMenu($event, m)"
                  @click="onBubbleTap($event, m)">
                
                <template v-for="(p, pi) in getReplyParts(m)" :key="'reply_'+pi">
                  <div class="msg-reply-box" @click.stop="openReplyPreview(p)">
                    <text class="msg-reply-txt">↪ {{ getReplyText(p) }}</text>
                  </div>
                </template>

                <!-- 撤回：原消息照常显示，只多一个「已撤回」角标 -->
                <text v-if="isMessageRecalled(m)" class="msg-recall-chip">{{ recallChipText(m) }}</text>

                <div v-if="getBodyParts(m).length > 0" class="msg-bubble-body">
                  <template v-for="(p, pi) in getBodyParts(m)" :key="'body_'+pi">
                    <text v-if="p.type === 'at'" class="msg-at-txt">@{{ atNameOf(p) }} </text>
                    <template v-if="p.type === 'text'">
                      <text :class="['msg-text', m.isSelf ? 'msg-text-self' : 'msg-text-other']" :style="textClampStyleOf(p, m, pi)" @longpress.stop="openMessageMenu($event, m)">{{ displayTextOf(p, m, pi) }}</text>
                    </template>
                    <template v-if="p.type === 'image'">
                      <image v-if="!isImageFailed(m, pi)" class="msg-image" :src="imageThumbSrc(p, m, pi)" resize="cover" @load="onMsgImageLoaded(p, m, pi)" @error="onMsgImageError(p, m, pi)" @click.stop="openImageViewer(imageViewerSrc(p, m, pi), p, m, pi)" @longpress.stop="openMessageMenu($event, m)"></image>
                      <div v-else class="msg-image msg-image-failed" @click.stop="retryImage(p, m, pi)" @longpress.stop="openMessageMenu($event, m)">
                        <text class="msg-image-failed-txt">{{ imagePlaceholderText(m, pi) }}</text>
                        <!-- 2026-09-24 主人要求：失败时旁边给一个可点的「重新下载」按钮。
                             点它会先向 NapCat 换一次不过期的新地址（get_image → 控制面转发），
                             换到了就用新地址重下；换不到才退回原直链重试。 -->
                        <div class="msg-image-retry-btn" @click.stop="retryImage(p, m, pi)">
                          <text class="msg-image-retry-txt">重新下载</text>
                        </div>
                      </div>
                    </template>
                    <template v-if="p.type === 'mface' && p.src">
                      <image v-if="!isImageFailed(m, pi)" class="msg-meme" :src="imageThumbSrc(p, m, pi)" resize="cover" @load="onMsgImageLoaded(p, m, pi)" @error="onMsgImageError(p, m, pi)" @click.stop="openImageViewer(imageViewerSrc(p, m, pi), p, m, pi)" @longpress.stop="openMessageMenu($event, m)"></image>
                      <div v-else class="msg-meme msg-image-failed" @click.stop="retryImage(p, m, pi)" @longpress.stop="openMessageMenu($event, m)">
                        <text class="msg-image-failed-txt">{{ imagePlaceholderText(m, pi) }}</text>
                      </div>
                    </template>
                    <div v-if="p.type === 'record'" :class="['msg-record', isPlayingRecordPart(p) ? 'msg-record-playing' : '', isLoadingRecordPart(p) ? 'msg-record-loading' : '']" @click.stop="toggleRecordPartPlayback(p)">
                      <text class="msg-record-icon">{{ isLoadingRecordPart(p) ? '…' : (isPlayingRecordPart(p) ? '■' : '▶') }}</text>
                      <div class="msg-record-main">
                        <text class="msg-record-title">{{ p.name || '语音消息' }}</text>
                        <text class="msg-record-meta">{{ formatMediaDuration(p.durationMs) }}</text>
                      </div>
                    </div>
                    <div v-if="p.type === 'file'" class="msg-file" @click.stop="downloadFilePart(p)">
                      <div class="msg-file-main">
                        <text class="msg-file-name">{{ p.name || '文件' }}</text>
                        <text class="msg-file-meta">{{ formatFileMeta(p) }}</text>
                        <div v-if="isDownloadingFilePart(p)" class="msg-file-progress-box">
                          <text class="msg-file-progress-text">{{ getFileDownloadStatusText() }}</text>
                          <div class="msg-file-progress-track">
                            <div class="msg-file-progress-bar" :style="{ width: fileDownloadProgress + '%' }"></div>
                          </div>
                        </div>
                      </div>
                      <text class="msg-file-action">{{ getFileActionText(p) }}</text>
                    </div>
                    <div v-if="p.type === 'forward'" class="msg-forward" @click.stop="openForwardViewer(p)">
                      <div class="msg-forward-main">
                        <text class="msg-forward-title">{{ p.title || '转发聊天记录' }}</text>
                        <text class="msg-forward-meta">{{ getForwardSummaryText(p) }}</text>
                      </div>
                      <text class="msg-forward-action">{{ isLoadingForwardPart(p) ? '...' : '查看' }}</text>
                    </div>

                    <div v-if="p.type === 'video'" class="msg-video" @click.stop="openVideoPart(p, m, pi)" @longpress.stop="openMessageMenu($event, m)">
                      <!-- 首帧缩略图：优先本地 ffmpeg 生成的首帧，其次 QQ 给的 thumbnail/cover -->
                      <image v-if="videoThumbSrc(p, m, pi)" class="msg-video-thumb" :src="videoThumbSrc(p, m, pi)" resize="cover"></image>
                      <text class="msg-video-play">▶</text>
                      <text class="msg-video-txt">{{ videoLabelText(p) }}</text>
                      <text v-if="videoCoverHint(p, m, pi)" class="msg-video-cover-hint">{{ videoCoverHint(p, m, pi) }}</text>
                    </div>
                  </template>
                </div>

              </div>
              <text v-if="m.isSelf && (m.sendStatus === 'sending' || m.sendStatus === 'failed')"
                    :class="['msg-send-status', m.sendStatus === 'failed' ? 'msg-send-failed' : '']"
                    @click.stop="retrySendMessage(m)">{{ m.sendStatus === 'failed' ? '发送失败 · 点击重试' : '发送中…' }}</text>
            </div>
            <div class="msg-av-wrap" v-if="m.isSelf" :class="isMessageGroupContinuation(m, i) ? 'msg-av-hidden' : ''" @click="recallImageMessage(m)">
              <image class="msg-av-img" :src="selfId ? 'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=140' : ''"></image>
            </div>
            </div>
          </div>

          <div v-if="displayedMessages.length === 0" class="empty-hint" style="margin-top:80px;">
            <text class="empty-t">暂无消息</text>
          </div>
          <text ref="msgBottomAnchor" style="height: 1px; font-size: 1px; line-height: 1px; color: transparent;"> </text>
        </scroller>
        <div class="fab-container">
          <div class="img-pending-row-fab" v-if="pendingImages.length > 0">
            <div v-for="(img, ii) in pendingImages" :key="'pimg-f-'+ii" class="img-pending-item-fab">
              <image class="img-pending-thumb-fab" :src="img"></image>
              <div class="img-pending-del-fab" @click="removePendingImage(ii)">
                <text class="img-pending-del-t-fab">×</text>
              </div>
            </div>
            <div class="fab-clear-images" @click="pendingImages = []">
              <text class="fab-clear-images-txt">清空</text>
            </div>
          </div>
          <div class="fab-row">
            <div class="chat-info-capsule" :style="{ width: getCurrentChatCapsuleWidth(currentChat) + 'px' }" @click="openChatSettings">
              <div class="chat-info-capsule-text">
                <text class="chat-info-capsule-title">{{ currentChat.name }}</text>
                <text class="chat-info-capsule-sub">{{ formatCurrentChatSubtext(currentChat) }}</text>
              </div>
              <div class="chat-info-capsule-btn" @click="openChatSettings">
                <image class="chat-info-capsule-icon" :src="require('../../res/svg/setting.png')"></image>
              </div>
            </div>
            <div class="fab-btn fab-meme-icon" @click="openMemePicker">
              <image class="fab-icon fab-icon-meme" resize="contain" :src="require('./chaty/face.png')"></image>
            </div>
            <div class="fab-btn-wrap" @click="openGallery">
              <div class="fab-btn fab-img-icon"><image class="fab-icon fab-icon-image" :src="require('../../res/svg/image.png')"></image></div>
            </div>
            <div class="fab-btn-wrap" @click="handleSendClick">
              <div class="fab-btn fab-send-icon">
                <image class="fab-icon-send" :src="require('../../res/svg/telegram.png')"></image>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="chat-empty">
        <text class="empty-logo">QQ</text>
        <text class="empty-title">OneBot IM</text>
        <text class="empty-desc">{{ wsConnected ? '选择一个会话开始聊天' : '请先配置 NapCat 直连' }}</text>
        <div class="empty-action" @click="openSettings" v-if="!wsConnected">
          <text class="empty-action-txt">配置连接</text>
        </div>
      </div>
    </div>

    <!-- 消息悬浮菜单 -->
    <div v-if="messageContextMenu.visible" class="msg-menu-layer" @click="closeMessageMenu">
      <div class="msg-menu-box" :style="{ left: messageContextMenu.left + 'px', top: messageContextMenu.top + 'px' }" @click.stop="">
        <div class="msg-menu-grid">
          <div class="msg-menu-item" @click="doMsgCopy"><image class="msg-menu-icon" :src="require('./chaty/copy.png')"></image><text class="msg-menu-txt">复制</text></div>
          <div class="msg-menu-item" @click="doMsgQuote"><image class="msg-menu-icon" :src="require('./chaty/reply.png')"></image><text class="msg-menu-txt">引用</text></div>
          <div class="msg-menu-item" @click="doMsgAt"><image class="msg-menu-icon" :src="require('./chaty/at.png')"></image><text class="msg-menu-txt">At</text></div>
          <!-- 展开全文/收起：原来挂在文字上点击无效，改到长按任务栏里 -->
          <div v-if="canExpandContextMessage" class="msg-menu-item" @click="doMsgToggleExpand">
            <text class="msg-menu-txt">{{ contextMessageExpanded ? '收起' : '展开全文' }}</text>
          </div>
          <div v-if="canRecallContextMessage" class="msg-menu-item" @click="doMsgRecall"><image class="msg-menu-icon" :src="require('./chaty/trash.png')"></image><text class="msg-menu-txt">撤回</text></div>
        </div>
      </div>
    </div>

    <!-- 全局设置弹窗 -->
    <div v-if="showSettings" class="modal-overlay" @click="closeActiveModal">
      <div class="modal-box modal-box-scroll" @click.stop="" :style="{ height: modalCardH + 'px' }">
        <text class="modal-title">设置</text>
        <scroller class="modal-body-scroll">

        <!-- NapCat 直连（2026-10-08：原 7 个跳转子页删除，配置压进设置卡，只存本地） -->
        <div class="modal-field">
          <text class="field-label">NapCat 直连</text>
          <div class="field-input" @click="editDirectEndpoint">
            <text class="field-input-txt">{{ directEndpoint || '地址：点击输入，例如 ws://1.2.3.4:3001' }}</text>
          </div>
          <div class="field-input" @click="editDirectToken">
            <text class="field-input-txt">{{ directToken ? '令牌：已填写（点击修改）' : '令牌：NapCat 的 accessToken' }}</text>
          </div>
          <div class="field-input" @click="saveDirectConfig">
            <text class="field-input-txt">{{ directBusy ? '正在保存…' : (directSaveText || '保存并连接') }}</text>
          </div>
          <div class="field-input" @click="removeDirectConfig">
            <text class="field-input-txt">{{ directRemoveConfirm ? '再点一次确认删除' : '删除直连配置' }}</text>
          </div>
          <text class="field-hint">NapCat 网络配置开启正向 WebSocket（监听 0.0.0.0），地址填 ws://IP:端口；令牌=accessToken，两边一致才能连上。</text>
        </div>

        <div class="modal-field">
          <text class="field-label">后台运行模式</text>
          <div class="field-input bg-toggle-row" @click="toggleBackgroundMode">
            <text class="field-input-txt">{{ backgroundMode ? '已开启 (退出保持)' : '已关闭 (退出断开)' }}</text>
            <div class="bg-toggle" :style="{ backgroundColor: backgroundMode ? '#3FD98B' : '#39393d' }">
              <div class="bg-toggle-thumb" :style="{ transform: backgroundMode ? 'translateX(14px)' : 'translateX(0px)' }"></div>
            </div>
          </div>
          <text class="field-hint">开启后由桌面后台引擎维持连接，退出笔上QQ 也能收消息。</text>
        </div>

        <div class="modal-field">
          <text class="field-label">灵动岛消息提示</text>
          <div class="field-input bg-toggle-row" @click="togglePopupNotice">
            <text class="field-input-txt">{{ popupNoticeEnabled ? '已开启 (仍需逐会话手动开启)' : '已关闭 (全部会话不提示)' }}</text>
            <div class="bg-toggle" :style="{ backgroundColor: popupNoticeEnabled ? '#3FD98B' : '#39393d' }">
              <div class="bg-toggle-thumb" :style="{ transform: popupNoticeEnabled ? 'translateX(14px)' : 'translateX(0px)' }"></div>
            </div>
          </div>
        </div>

        <!-- 阶段 5：QQ 空间发动态（NapCat 侧标 worker_required，不支持时如实报错） -->
        <div class="modal-field">
          <text class="field-label">QQ 空间</text>
          <div class="field-input" @click="editQzoneContent">
            <text class="field-input-txt">{{ qzoneContent || '点这里写说说内容' }}</text>
          </div>
          <div class="field-input" @click="cycleQzoneUgcRight">
            <text class="field-input-txt">查看权限：{{ qzoneStatusText() }}（点一下切换）</text>
          </div>
          <div class="field-input" @click="editQzoneTargets">
            <text class="field-input-txt">{{ qzoneTargetUins ? ('指定好友：' + qzoneTargetUins) : '指定好友（仅「部分好友」权限需要）' }}</text>
          </div>
          <div class="field-input" @click="publishQzonePost">
            <text class="field-input-txt">{{ qzoneResultText || '发表说说' }}</text>
          </div>
        </div>
        </scroller>

          <div class="modal-btns">
            <div class="modal-btn modal-btn-primary" @click="connectWS">
              <text class="modal-btn-txt modal-btn-t-solid">{{ wsConnected ? '重新连接' : '连接' }}</text>
            </div>
            <div class="modal-btn modal-btn-danger" @click="disconnectWS">
              <text class="modal-btn-txt">断开</text>
            </div>
            <div class="modal-btn modal-btn-secondary" @click="showSettings = false">
              <text class="modal-btn-txt">关闭</text>
            </div>
          </div>
        </div>
    </div>
    <!-- 会话设置 -->
    <div v-if="showChatSettings && currentChat" class="modal-overlay" @click="closeActiveModal">
      <div class="modal-box modal-box-small modal-box-scroll" :style="{ height: modalCardH + 'px' }" @click.stop="">
        <text class="modal-title">会话设置</text>
        <scroller class="modal-body-scroll">
        <div class="modal-field">
          <text class="field-label">当前会话</text>
          <div class="field-input">
            <text class="field-input-txt">{{ currentChat ? currentChat.name : '' }}</text>
          </div>
        </div>
        <div class="modal-field">
          <text class="field-label">聊天记录</text>
          <div class="field-input" @click="toggleHistoryChatPicker">
            <text class="field-input-txt">{{ historyPulling ? ('正在拉取，稍候…' + (histPullNote ? ' ' + histPullNote : '')) : (histPullStatus || '指定会话拉取历史记录') }}</text>
          </div>
          <scroller v-if="showHistoryChatPicker" class="hist-pick-scroll" show-scrollbar="false">
            <div v-for="c in historyPickChats" :key="'hp' + c.type + '_' + c.id" class="hist-pick-row" @click="pullHistoryForPickedChat(c)">
              <text class="hist-pick-tag" :style="{ color: c.type === 'group' ? '#5e9bff' : '#3FD98B' }">{{ c.type === 'group' ? '群' : '友' }}</text>
              <text class="hist-pick-name">{{ c.name }}</text>
              <text class="hist-pick-state">{{ histPickRowState(c) }}</text>
            </div>
            <div v-if="!historyPickChats.length" class="hist-pick-empty">
              <text class="hist-pick-empty-txt">暂无会话</text>
            </div>
          </scroller>
        </div>
        <div class="modal-field" v-if="currentChat && currentChat.type === 'group'">
          <text class="field-label">群成员</text>
          <div class="field-input" @click="openGroupMemberList">
            <text class="field-input-txt">{{ groupMembersLoading ? '正在获取成员...' : '查看群成员（角色 / 头衔）' }}</text>
          </div>
        </div>
        <div class="modal-field">
          <text class="field-label">会话</text>
          <div class="field-input" @click="closeCurrentChat">
            <text class="field-input-txt">关闭会话（收到新消息自动恢复）</text>
          </div>
        </div>
        <template v-if="currentChat && currentChat.type === 'group'">
          <div class="modal-field">
            <text class="field-label">群签到</text>
            <div class="field-input" @click="signCurrentGroup">
              <text class="field-input-txt">{{ groupSignText || '点击签到' }}</text>
            </div>
          </div>
          <div class="modal-field">
            <text class="field-label">群公告</text>
            <div class="field-input" @click="loadGroupNotice">
              <text class="field-input-txt">{{ groupNoticeText || '点击读取最新群公告' }}</text>
            </div>
          </div>
          <div class="modal-field">
            <text class="field-label">群精华</text>
            <div class="field-input" @click="loadGroupEssence">
              <text class="field-input-txt">{{ groupEssenceText || '点击读取群精华' }}</text>
            </div>
          </div>
          <div class="modal-field">
            <text class="field-label">群相册</text>
            <div class="field-input" @click="loadGroupAlbumList">
              <text class="field-input-txt">{{ groupAlbumText || '点击读取群相册列表' }}</text>
            </div>
            <div class="field-input" @click="loadGroupAlbumMedia">
              <text class="field-input-txt">查看第一个相册的内容</text>
            </div>
          </div>
        </template>
        <div class="modal-field">
          <text class="field-label">灵动岛消息提示</text>
          <div class="field-input bg-toggle-row" @click="toggleCurrentChatNotice">
            <text class="field-input-txt">{{ getCurrentChatNoticeText() }}</text>
            <div class="bg-toggle" :style="{ backgroundColor: isCurrentChatNoticeEnabled() ? '#3FD98B' : '#39393d' }">
              <div class="bg-toggle-thumb" :style="{ transform: isCurrentChatNoticeEnabled() ? 'translateX(14px)' : 'translateX(0px)' }"></div>
            </div>
          </div>
        </div>
        <div class="modal-field" v-if="isRelayWsUrl()">
          <text class="field-label">服务器推送（自有服务器）</text>
          <div class="field-input bg-toggle-row" @click="toggleCurrentChatRelayPush">
            <text class="field-input-txt">{{ getCurrentChatRelayPushText() }}</text>
            <div class="bg-toggle" :style="{ backgroundColor: !isCurrentChatRelayPushOff() ? '#3FD98B' : '#39393d' }">
              <div class="bg-toggle-thumb" :style="{ transform: !isCurrentChatRelayPushOff() ? 'translateX(14px)' : 'translateX(0px)' }"></div>
            </div>
          </div>
        </div>
        <div class="status-row">
          <div :class="['status-indicator', popupNoticeEnabled ? 'status-connected' : 'status-disconnected']"></div>
          <text class="status-text">{{ popupNoticeEnabled ? '总开关已开启，当前按会话设置生效' : '总开关已关闭，当前会话即使开启也不会提示' }}</text>
        </div>
        </scroller>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeChatSettings">
            <text class="modal-btn-txt">关闭</text>
          </div>
        </div>
      </div>
    </div>
    <!-- 群成员列表 -->
    <div v-if="showMemberList && currentChat" class="modal-overlay" @click="closeActiveModal">
      <div class="modal-box member-list-modal" :style="{ height: modalCardH + 'px' }" @click.stop="">
        <text class="modal-title">{{ currentChat ? currentChat.name : '' }} · 群成员</text>
        <div class="member-tabs">
          <div :class="['member-tab', memberListFilter === 'all' ? 'member-tab-active' : '']" @click="memberListFilter = 'all'">
            <text :class="['member-tab-txt', memberListFilter === 'all' ? 'member-tab-txt-active' : '']">全部</text>
          </div>
          <div :class="['member-tab', memberListFilter === 'owner' ? 'member-tab-active' : '']" @click="memberListFilter = 'owner'">
            <text :class="['member-tab-txt', memberListFilter === 'owner' ? 'member-tab-txt-active' : '']">群主</text>
          </div>
          <div :class="['member-tab', memberListFilter === 'admin' ? 'member-tab-active' : '']" @click="memberListFilter = 'admin'">
            <text :class="['member-tab-txt', memberListFilter === 'admin' ? 'member-tab-txt-active' : '']">管理</text>
          </div>
          <div class="member-tab-spacer"></div>
          <div class="member-refresh" @click="refreshGroupMembers">
            <text class="member-refresh-txt">{{ groupMembersLoading ? '...' : '刷新' }}</text>
          </div>
        </div>
        <scroller class="member-list-scroll">
          <div v-for="u in memberRows" :key="'mem_' + u.user_id" class="member-row" @click="openMemberCardByUser(u)">
            <image class="member-av" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + u.user_id + '&s=140'"></image>
            <div class="member-main">
              <text class="member-name">{{ u.card || u.nickname || u.user_id }}</text>
              <text class="member-sub">{{ u.user_id + (u.title ? ' · ' + u.title : '') }}</text>
            </div>
            <text v-if="u.role === 'owner'" class="member-role member-role-owner">群主</text>
            <text v-else-if="u.role === 'admin'" class="member-role member-role-admin">管理</text>
          </div>
          <div v-if="memberRows.length === 0" class="empty-hint">
            <text class="empty-t">{{ groupMembersLoading ? '正在获取成员...' : '暂无成员数据' }}</text>
          </div>
        </scroller>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeGroupMemberList">
            <text class="modal-btn-txt">关闭</text>
          </div>
        </div>
      </div>
    </div>
    <!-- 成员卡片 -->
    <div v-if="selectedMember" class="modal-overlay" @click="closeActiveModal">
      <div class="modal-box modal-box-small" @click.stop="">
        <template v-if="selectedMember">
        <div class="memcard-head">
          <image class="memcard-av" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + selectedMember.userId + '&s=140'"></image>
          <div class="memcard-head-main">
            <text class="memcard-name">{{ selectedMember.name }}</text>
            <text class="memcard-sub">QQ {{ selectedMember.userId }} · {{ memberRoleText(selectedMember.role) + (selectedMember.title ? ' · ' + selectedMember.title : '') }}</text>
          </div>
        </div>
        <div class="memcard-grid">
          <!-- 拍一拍：从会话设置移到这里，点对方头像弹出的卡片里（主人 2026-09-20 要求） -->
          <div class="memcard-btn" v-if="!selectedMember.isSelf && currentChat && currentChat.type === 'group'" @click="memberCardPoke">
            <text class="memcard-btn-txt">拍一拍</text>
          </div>
          <div class="memcard-btn" @click="memberCardAt">
            <text class="memcard-btn-txt">@Ta</text>
          </div>
          <div class="memcard-btn" v-if="!selectedMember.isSelf" @click="memberCardPrivate">
            <text class="memcard-btn-txt">私聊</text>
          </div>
          <div class="memcard-btn" v-if="selectedMember.canSetCard" @click="memberCardCard">
            <text class="memcard-btn-txt">改名片</text>
          </div>
          <div class="memcard-btn" v-if="selectedMember.canSetTitle" @click="memberCardTitle">
            <text class="memcard-btn-txt">设头衔</text>
          </div>
        </div>
        <div class="memcard-grid" v-if="selectedMember.canOperate">
          <text class="memcard-sec-label">禁言</text>
          <div class="memcard-btn" @click="memberCardMute(600)"><text class="memcard-btn-txt">10分钟</text></div>
          <div class="memcard-btn" @click="memberCardMute(3600)"><text class="memcard-btn-txt">1小时</text></div>
          <div class="memcard-btn" @click="memberCardMute(86400)"><text class="memcard-btn-txt">1天</text></div>
          <div :class="['memcard-btn', memberCardConfirmKick ? 'memcard-btn-danger' : '']" @click="memberCardKick">
            <text class="memcard-btn-txt">{{ memberCardConfirmKick ? '确认踢出?' : '踢出' }}</text>
          </div>
        </div>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeMemberCard">
            <text class="modal-btn-txt">关闭</text>
          </div>
        </div>
        </template>
      </div>
    </div>
    <!-- 加好友 / 加群 -->
    <div v-if="showAddCard" class="modal-overlay" @click="closeActiveModal">
      <!-- add -->
      <div class="modal-box modal-box-small" @click.stop="noop">
        <text class="modal-title">添加</text>
        <div class="add-card-row">
          <div class="add-card-btn" @click="promptAddFriend">
            <text class="add-card-txt">加好友</text>
            <text class="add-card-sub">按 QQ 号发送好友请求</text>
          </div>
          <div class="add-card-btn" @click="promptAddGroup">
            <text class="add-card-txt">加群</text>
            <text class="add-card-sub">按群号申请加入</text>
          </div>
        </div>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeAddCard">
            <text class="modal-btn-txt">关闭</text>
          </div>
    </div>
      </div>
    </div>
    <!-- 表情选择器 -->
    <div v-if="showMemePicker" class="modal-overlay" @click="closeActiveModal">
      <!-- meme -->
      <div class="modal-box meme-picker-modal" :style="{ height: modalCardH + 'px' }" @click.stop="">
        <div class="meme-picker-tabs">
          <div :class="['meme-tab', memePickerTab === 'custom' ? 'meme-tab-active' : '']" @click="memePickerTab = 'custom'">
            <text :class="['meme-tab-txt', memePickerTab === 'custom' ? 'meme-tab-txt-active' : '']">收藏表情</text>
          </div>
          <div :class="['meme-tab', memePickerTab === 'face' ? 'meme-tab-active' : '']" @click="memePickerTab = 'face'">
            <text :class="['meme-tab-txt', memePickerTab === 'face' ? 'meme-tab-txt-active' : '']">系统表情</text>
          </div>
          <div class="meme-tab-spacer"></div>
          <div v-if="memePickerTab === 'custom'" class="meme-tab-refresh" @click="refreshMemePicker">
            <text class="meme-tab-refresh-txt">刷新</text>
          </div>
        </div>

        <div v-if="memePickerTab === 'face'" class="meme-picker-scroll-box">
          <scroller class="meme-picker-scroll">
            <div class="face-picker-grid">
              <div v-for="f in classicFacePicks" :key="'face_' + f.id" class="face-picker-item" @click="sendFace(f)">
                <text class="face-picker-emoji">{{ classicFaceEmoji(f.id) }}</text>
                <text class="face-picker-name">{{ f.name }}</text>
              </div>
            </div>
          </scroller>
        </div>

        <div v-else-if="memePickerLoading && memeList.length === 0" class="empty-hint">
          <text class="empty-t">正在获取收藏表情...</text>
        </div>
        <div v-else-if="memePickerError && memeList.length === 0" class="empty-hint">
          <text class="empty-t">{{ memePickerError }}</text>
        </div>
        <scroller v-else class="meme-picker-scroll">
          <div class="meme-picker-grid">
            <div v-for="meme in memeList" :key="'meme_' + meme.id" class="meme-picker-item" @click="sendMeme(meme)">
              <image class="meme-picker-image" :src="meme.src" resize="cover"></image>
              <text class="meme-picker-label">{{ meme.label }}</text>
              <text class="meme-picker-id">{{ meme.id }}</text>
            </div>
          </div>
        </scroller>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeMemePicker">
            <text class="modal-btn-txt">关闭</text>
          </div>
    </div>
      </div>
    </div>
    <!-- 引用全文 -->
    <div v-if="replyPreviewVisible" class="modal-overlay" @click="closeActiveModal">
      <!-- reply -->
      <div class="modal-box reply-preview-modal" @click.stop="">
        <text class="modal-title">引用全文</text>
        <scroller class="reply-preview-scroll">
          <text class="reply-preview-text">{{ replyPreviewText }}</text>
        </scroller>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeReplyPreview">
            <text class="modal-btn-txt">关闭</text>
          </div>
    </div>
      </div>
    </div>
    <!-- 转发记录 -->
    <div v-if="forwardPreviewVisible" class="modal-overlay" @click="closeActiveModal">
      <!-- forward -->
      <div class="modal-box forward-preview-modal" @click.stop="">
        <text class="modal-title">{{ forwardPreviewTitle || '转发聊天记录' }}</text>
        <div v-if="forwardPreviewLoading" class="empty-hint">
          <text class="empty-t">正在获取转发聊天记录...</text>
        </div>
        <div v-else-if="forwardPreviewError" class="empty-hint">
          <text class="empty-t">{{ forwardPreviewError }}</text>
        </div>
        <scroller v-else class="forward-preview-scroll">
          <div v-for="(item, index) in forwardPreviewItems" :key="'forward_item_' + index" class="forward-item">
            <div class="forward-item-head">
              <text class="forward-item-sender">{{ item.senderName || item.senderId || '未知用户' }}</text>
              <text class="forward-item-time">{{ item.timeText }}</text>
            </div>
            <template v-for="(p, pi) in getForwardItemReplyParts(item)" :key="'forward_reply_' + index + '_' + pi">
              <div class="msg-reply-box forward-item-reply" @click.stop="openForwardReplyPreview(p)">
                <text class="msg-reply-txt">{{ getForwardReplyText(p) }}</text>
              </div>
            </template>
            <div v-if="getForwardItemBodyParts(item).length > 0" class="forward-item-body">
              <template v-for="(p, pi) in getForwardItemBodyParts(item)" :key="'forward_body_' + index + '_' + pi">
                <text v-if="p.type === 'at'" class="msg-at-txt">@{{ p.name || getAtName(p.qq) }} </text>
                <text v-if="p.type === 'text'" class="msg-text msg-text-other forward-item-text-part">{{ p.text }}</text>
                <template v-if="p.type === 'image'">
                  <image v-if="!isImageFailed(item, pi, 'fwd_' + index)" class="msg-image" :src="imageThumbSrc(p, item, pi, 'fwd_' + index)" resize="cover" @error="onMsgImageError(p, item, pi, 'fwd_' + index)" @click="openImageViewer(imageViewerSrc(p, item, pi, 'fwd_' + index))"></image>
                  <div v-else class="msg-image msg-image-failed" @click="retryImage(p, item, pi, 'fwd_' + index)">
                    <text class="msg-image-failed-txt">{{ imagePlaceholderText(item, pi, 'fwd_' + index) }}</text>
                  </div>
                </template>
                <template v-if="p.type === 'mface' && p.src">
                  <image v-if="!isImageFailed(item, pi, 'fwd_' + index)" class="msg-meme" :src="imageThumbSrc(p, item, pi, 'fwd_' + index)" resize="cover" @error="onMsgImageError(p, item, pi, 'fwd_' + index)" @click="openImageViewer(imageViewerSrc(p, item, pi, 'fwd_' + index))"></image>
                  <div v-else class="msg-meme msg-image-failed" @click="retryImage(p, item, pi, 'fwd_' + index)">
                    <text class="msg-image-failed-txt">{{ imagePlaceholderText(item, pi, 'fwd_' + index) }}</text>
                  </div>
                </template>
                <div v-if="p.type === 'record'" :class="['msg-record', isPlayingRecordPart(p) ? 'msg-record-playing' : '', isLoadingRecordPart(p) ? 'msg-record-loading' : '']" @click.stop="toggleRecordPartPlayback(p)">
                  <text class="msg-record-icon">{{ isLoadingRecordPart(p) ? '…' : (isPlayingRecordPart(p) ? '■' : '▶') }}</text>
                  <div class="msg-record-main">
                    <text class="msg-record-title">{{ p.name || '语音消息' }}</text>
                    <text class="msg-record-meta">{{ formatMediaDuration(p.durationMs) }}</text>
                  </div>
                </div>
                  <div v-if="p.type === 'file'" class="msg-file" @click.stop="downloadFilePart(p)">
                  <div class="msg-file-main">
                    <text class="msg-file-name">{{ p.name || '文件' }}</text>
                    <text class="msg-file-meta">{{ formatFileMeta(p) }}</text>
                    <div v-if="isDownloadingFilePart(p)" class="msg-file-progress-box">
                      <text class="msg-file-progress-text">{{ getFileDownloadStatusText() }}</text>
                      <div class="msg-file-progress-track">
                        <div class="msg-file-progress-bar" :style="{ width: fileDownloadProgress + '%' }"></div>
                      </div>
                    </div>
                  </div>
                  <text class="msg-file-action">{{ getFileActionText(p) }}</text>
                </div>
                <div v-if="p.type === 'forward'" class="msg-forward" @click.stop="openForwardViewer(p)">
                  <div class="msg-forward-main">
                    <text class="msg-forward-title">{{ p.title || '转发聊天记录' }}</text>
                    <text class="msg-forward-meta">{{ getForwardSummaryText(p) }}</text>
                  </div>
                  <text class="msg-forward-action">{{ isLoadingForwardPart(p) ? '...' : '查看' }}</text>
                </div>
                <div v-if="p.type === 'video'" class="msg-video" @click="openVideoViewer(p.src)">
                  <image v-if="p.thumb" class="msg-video-thumb" :src="p.thumb" resize="cover" @error="onMsgImageError(p, item, pi, 'fwd_' + index)"></image>
                  <text class="msg-video-play">▶</text>
                  <text class="msg-video-txt">{{ videoLabelText(p) }}</text>
                </div>
              </template>
            </div>
            <text v-else class="forward-item-text">{{ item.previewText }}</text>
          </div>
        </scroller>
        <div class="modal-btns">
          <div class="modal-btn modal-btn-secondary" @click="closeForwardPreview">
            <text class="modal-btn-txt">关闭</text>
          </div>
    </div>
      </div>
    </div>

    <!-- 全屏图片查看器 -->
    <div v-if="viewerVisible" class="image-viewer-overlay">
      <div class="iv-bg-layer"></div>
      <div class="iv-preview-area" :style="viewerViewportStyle">
        <scroller
          class="iv-preview-scroll"
          scroll-direction="vertical"
          show-scrollbar="false"
          :style="viewerScrollerStyle"
          @click="eatImageViewerEvent"
          @tap="eatImageViewerEvent"
        >
          <div class="iv-preview-canvas" :style="viewerCanvasStyle" @click="eatImageViewerEvent" @tap="eatImageViewerEvent">
            <image class="image-viewer-img" :style="viewerImageStyle" :src="viewerImageUrl" resize="contain"></image>
          </div>
        </scroller>
      </div>
      <div class="iv-controls-left">
        <div class="iv-zoom-btn" @click="closeImageViewer" @tap="closeImageViewer">
          <image class="iv-btn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
        </div>
        <div class="iv-zoom-btn" @click="zoomInViewer" @tap="zoomInViewer">
          <image class="iv-btn-icon" :src="require('../../res/svg/big.png')" resize="contain"></image>
        </div>
        <div class="iv-zoom-btn" @click="zoomOutViewer" @tap="zoomOutViewer">
          <image class="iv-btn-icon" :src="require('../../res/svg/small.png')" resize="contain"></image>
        </div>
      </div>
      <div class="iv-save-btn" @click="saveViewerImage" @tap="saveViewerImage">
        <text class="iv-save-txt">保存到相册</text>
      </div>
    </div>

    <div v-if="profileOpen" class="profile-page">
      <div class="profile-side">
        <div class="profile-side-head">
          <image class="profile-side-av" v-if="selfId" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=140'"></image>
          <div class="avatar-small" v-else><text class="av-char">?</text></div>
          <text class="profile-side-name">{{ selfNick || selfId || '未登录' }}</text>
        </div>
        <div :class="['profile-menu-item', profileTab === 'profile' ? 'profile-menu-active' : '']" @click="profileTab = 'profile'">
          <text :class="['profile-menu-txt', profileTab === 'profile' ? 'profile-menu-txt-active' : '']">个人资料</text>
        </div>
        <div :class="['profile-menu-item', profileTab === 'requests' ? 'profile-menu-active' : '']" @click="openProfileRequests">
          <text :class="['profile-menu-txt', profileTab === 'requests' ? 'profile-menu-txt-active' : '']">{{ pendingAddRequestCount > 0 ? ('好友申请 (' + pendingAddRequestCount + ')') : '好友申请' }}</text>
        </div>
        <div class="profile-menu-item" @click="openSettings">
          <text class="profile-menu-txt">设置</text>
        </div>
        <div class="profile-side-spacer"></div>
        <div class="profile-menu-item" @click="closeProfilePage">
          <text class="profile-menu-txt">返回</text>
        </div>
      </div>
      <div class="profile-content">
        <!-- 个人资料 -->
        <scroller v-if="profileTab === 'profile'" class="profile-scroll">
          <image class="profile-big-av" v-if="selfId" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=140'"></image>
          <div class="modal-field">
            <text class="field-label">昵称</text>
            <div class="field-input" @click="editSelfNick">
              <text class="field-input-txt">{{ selfNick || '点击设置' }}</text>
            </div>
          </div>
          <div class="modal-field">
            <text class="field-label">QQ 号</text>
            <div class="field-input">
              <text class="field-input-txt">{{ selfId || '未知（连接后自动获取）' }}</text>
            </div>
          </div>
          <div class="modal-field">
            <text class="field-label">连接状态</text>
            <div class="field-input">
              <text class="field-input-txt">{{ wsStatusText + (backgroundMode ? '（后台模式）' : '') }}</text>
            </div>
          </div>
        </scroller>
        <!-- 好友申请 -->
        <scroller v-else-if="profileTab === 'requests'" class="profile-scroll">
          <div v-for="r in addRequests" :key="'preq_' + r.id" class="req-row">
            <image class="req-av" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + r.userId + '&s=140'"></image>
            <div class="req-main">
              <text class="req-title">{{ (r.userName || r.userId) + ' · ' + requestKindText(r) }}</text>
              <text class="req-sub">{{ requestTargetText(r) }}</text>
              <text class="req-comment">{{ (r.comment ? r.comment : '无验证信息') + ' · ' + fmtTime(r.time) }}</text>
              <text v-if="requestStatusText(r)" :class="['req-status', r.status === 'accepted' ? 'req-status-ok' : 'req-status-dim']">{{ requestStatusText(r) }}</text>
              <div v-else class="req-actions">
                <div :class="['req-btn', 'req-btn-accept', addReqOpBusy ? 'req-btn-disabled' : '']" @click="respondAddRequest(r, true)">
                  <text class="req-btn-txt">同意</text>
                </div>
                <div :class="['req-btn', 'req-btn-reject', addReqOpBusy ? 'req-btn-disabled' : '']" @click="respondAddRequest(r, false)">
                  <text class="req-btn-txt">拒绝</text>
                </div>
              </div>
            </div>
          </div>
          <div v-if="addRequests.length === 0" class="empty-hint">
            <text class="empty-t">暂无申请</text>
          </div>
          <div v-if="addRequests.length > 0 && pendingAddRequestCount === 0" class="profile-clear-btn" @click="clearProcessedAddRequests">
            <text class="profile-clear-txt">清除已处理</text>
          </div>
        </scroller>
      </div>
    </div>

  </div>
</template>

<script>
import {
  qqbotMixin,
  normalizeMessageParts,
  normalizeForwardResponse,
  normalizeCustomFaceResponse,
  buildCustomFaceSendSegment,
  isOneBotSuccess,
  isOneBotParameterError,
  oneBotMessageFingerprint,
  qqFaceEmoji,
  QQ_CLASSIC_FACE_PICKS,
  qqPersistChatMessages
} from '../../res/qqbot.js';
import {
  clearCustomDirect,
  ensureCustomDirectReadable,
  flushStored,
  isOwnServerUrl,
  isStoreErrorEnvelope,
  loadHostModules,
  readConnectionConfig,
  readCustomDirect,
  readDirectChannelFile,
  readStored,
  writeCustomDirect,
} from '../../res/qq-account.js';
import { openGallery, openKeyboard, registerChunkBridge } from '../../res/base.js';
import { MEDIA_CACHE_DIR, mediaCacheFileName, videoThumbPathFromOrigin, mediaOriginalSiblingPath, mediaInstanceFileUrl } from '../../res/qq-media.js';

const ALBUM_DIR = '/userdisk/Pictures';
const QQBOT_DOWNLOAD_DIR = '/userdisk/Favorite/Down';
const QQBOT_AUDIO_CACHE_DIR = QQBOT_DOWNLOAD_DIR + '/QQBotAudio';
const QQBOT_DB_KEY_POPUP_NOTICE = 'ob_popup_notice_enabled';
const QQBOT_DB_KEY_SIDE_COLLAPSED = 'ob_side_collapsed';
const DEFAULT_SCREEN_WIDTH = 960;
// 侧栏列表渐进渲染：初始 30 行，@loadmore 每次追加 40 行
const QQBOT_CONTACT_RENDER_STEP = 30;
const QQBOT_CONTACT_LOAD_MORE_STEP = 40;
const DEFAULT_SCREEN_HEIGHT = 266;
const VIEWER_SCALE_STEP = 0.5;
const VIEWER_SCALE_MIN = 1;
const VIEWER_SCALE_MAX = 3;

export default {
  name: 'qqbot',
  mixins: [qqbotMixin],
  data() {
    return {
      showSettings: false,
      searchText: '',
      showAddCard: false,
      directEndpoint: '',
      directToken: '',
      directSaveText: '',
      directBusy: false,
      directRemoveConfirm: false,
      showChatSettings: false,
      showHistoryChatPicker: false,
      viewerVisible: false,
      viewerImageUrl: '',
      screenWidth: DEFAULT_SCREEN_WIDTH,
      screenHeight: DEFAULT_SCREEN_HEIGHT,
      viewerScale: VIEWER_SCALE_MIN,
      Fetch: null,
      modal: null,
      shell: null,
      _savingViewerImage: false,
      _saveHandle: null,
      _savePollTimer: null,
      _fileDlHandle: null,
      _fileDlPollTimer: null,
      _audioDlHandle: null,
      _audioDlPollTimer: null,
      _audioStateTimer: null,
      _lastGalleryClick: 0,
      messageContextMenu: { visible: false, msg: null, left: 280, top: 120 },
      _suppressMsgMenuUntil: 0,
      popupNoticeEnabled: false,
      replyPreviewVisible: false,
      replyPreviewText: '',
      forwardPreviewVisible: false,
      forwardPreviewLoading: false,
      forwardPreviewError: '',
      forwardPreviewTitle: '',
      forwardPreviewItems: [],
      _pendingForwardEcho: '',
      _pendingForwardAltId: '',
      _pendingForwardId: '',
      _pendingForwardParam: 'message_id',
      _forwardGeneration: 0,
      _forwardAttemptKeys: {},
      _forwardTimeoutTimer: null,
      _forwardStartedAt: 0,
      loadingForwardKey: '',
      showMemePicker: false,
      memeList: [],
      memePickerTab: 'custom',
      classicFacePicks: QQ_CLASSIC_FACE_PICKS,
      memePickerLoading: false,
      memePickerError: '',
      _pendingCustomFaceEcho: '',
      _customFaceGeneration: 0,
      _customFaceTimeoutTimer: null,
      _customFaceStartedAt: 0,
      _pendingMemeSendEcho: '',
      fileDownloadKey: '',
      fileDownloadProgress: 0,
      fileDownloadName: '',
      fileDownloadStatus: '',
      _fileDlResetTimer: null,
      _fileDlLastLoggedPercent: -1,
      _pendingFileResolve: null,
      _fileResolveTriedFallback: false,
      _fileResolveSeq: 0,
      _fileResolveFallbackTimer: null,
      _fileResolveTimeoutTimer: null,
      fileExistsCache: {},
      playingRecordKey: '',
      loadingRecordKey: '',
      // 启动罩子永久禁用：它占用并可能残留一个全屏原生层名额（导致第3个
      // 悬浮视图永不绘制的疑似元凶之一），不值得为一个开机动画冒险
      showCover: false, coverOpacity: 1, iconScale: 0.5,
      // 用户是否停在消息列表底部（2026-09-24「滑动不跟手」修复）：
      // 不在底部时一律不做非强制回底，否则新消息 / 图片加载会把人反复拽回底部。
      msgAtBottom: true,
    }
  },
  watch: {
    activeTab: function () { this.resetContactRenderCounts(); },
    searchText: function () { this.resetContactRenderCounts(); }
  },
  computed: {
    // 指定会话拉取：最近活跃的 15 个会话（群/友都在）
    historyPickChats: function () {
      var list = (this.chatList || []).slice();
      list.sort(function (a, b) { return (Number(b.lastTime) || 0) - (Number(a.lastTime) || 0); });
      return list.slice(0, 15);
    },
    // 单槽位弹层：笔原生层最多同时渲染 ~2 个全屏悬浮视图，所有卡片
    // 共用一个 overlay 槽位，任何时刻只激活一张（优先级：卡片在上者）
    activeModal: function () {
      if (this.selectedMember) return 'member';
      if (this.showMemberList && this.currentChat) return 'memberList';
      if (this.replyPreviewVisible) return 'reply';
      if (this.forwardPreviewVisible) return 'forward';
      if (this.showChatSettings && this.currentChat) return 'chatSettings';
      if (this.showAddCard) return 'add';
      if (this.showMemePicker) return 'meme';
      if (this.showSettings) return 'settings';
      return null;
    },
    canRecallContextMessage: function () {
      var message = this.messageContextMenu.msg;
      if (!message || !message.isSelf || !message.msgId || message.recalled) return false;
      // QQ 撤回通常限制在 2 分钟内
      return Math.floor(Date.now() / 1000) - Number(message.time || 0) <= 120;
    },
    // 未读分界线的文字：有未读才显示（空串=不画）
    unreadDividerText: function () {
      var n = Number(this.unreadDividerCount) || 0;
      return n > 0 ? ('以下为未读消息（共 ' + n + ' 条）') : '';
    },
    // 「展开全文/收起」原来挂在文字上点不出来，现在放进长按任务栏里，
    // 所以这里要判断当前长按的这条消息是否真的有可折叠的长文本。
    contextCollapsiblePartIndex: function () {      var message = this.messageContextMenu.msg;
      if (!message || typeof this.getBodyParts !== 'function') return -1;
      var parts = this.getBodyParts(message);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (p && p.type === 'text' && typeof this.isTextCollapsible === 'function' && this.isTextCollapsible(p)) return i;
      }
      return -1;
    },
    canExpandContextMessage: function () {
      return this.contextCollapsiblePartIndex >= 0;
    },
    contextMessageExpanded: function () {
      var idx = this.contextCollapsiblePartIndex;
      if (idx < 0 || !this.messageContextMenu.msg) return false;
      return !!(this.textExpanded && this.textExpanded[this._imgKey(this.messageContextMenu.msg, idx)]);
    },
    isSearching: function () {
      return String(this.searchText || '').trim().length > 0;
    },
    filteredChatList: function () {
      var self = this;
      // 「关闭会话」只隐藏会话本身：联系人/群列表里仍能找到它，重新点开会自动恢复。
      var visible = this.chatList.filter(function (c) {
        return !(c && typeof self.isChatHidden === 'function' && self.isChatHidden(c.type, c.id));
      });
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return visible;
      return visible.filter(function (c) {
        var name = String((c && c.name) || '').toLowerCase();
        var id = String((c && c.id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    filteredGroupList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return this.groupList;
      return this.groupList.filter(function (g) {
        var name = String((g && g.group_name) || '').toLowerCase();
        var id = String((g && g.group_id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    filteredFriendList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return this.friendList;
      return this.friendList.filter(function (f) {
        var name = String((f && (f.remark || f.nickname)) || '').toLowerCase();
        var id = String((f && f.user_id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    // 渐进渲染（配合 @loadmore）：counts 为 0 时按初始步长起步，
    // 切 tab / 改搜索词时由 watcher 归零回到初始量。
    renderChatList: function () {
      var n = Math.max(Number(this.contactRenderCounts.chats) || 0, QQBOT_CONTACT_RENDER_STEP);
      var list = this.filteredChatList;
      return list.length > n ? list.slice(0, n) : list;
    },
    renderGroupList: function () {
      var n = Math.max(Number(this.contactRenderCounts.groups) || 0, QQBOT_CONTACT_RENDER_STEP);
      var list = this.filteredGroupList;
      return list.length > n ? list.slice(0, n) : list;
    },
    renderFriendList: function () {
      var n = Math.max(Number(this.contactRenderCounts.friends) || 0, QQBOT_CONTACT_RENDER_STEP);
      var list = this.filteredFriendList;
      return list.length > n ? list.slice(0, n) : list;
    },
    contactListMoreCount: function () {
      var total = this.activeTab === 'groups' ? this.filteredGroupList.length
        : this.activeTab === 'contacts' ? this.filteredFriendList.length
        : this.filteredChatList.length;
      var shown = this.activeTab === 'groups' ? this.renderGroupList.length
        : this.activeTab === 'contacts' ? this.renderFriendList.length
        : this.renderChatList.length;
      return Math.max(0, total - shown);
    },
    viewerViewportWidth: function () {
      return Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, 1);
    },
    viewerViewportHeight: function () {
      return Math.max(Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT, 1);
    },
    // 弹窗卡片统一高度上限：笔屏矮（约 266px CSS 高），不裁内容改内滚
    modalCardH: function () {
      var h = Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT;
      return Math.max(180, Math.round(h - 24));
    },
    viewerViewportStyle: function () {
      return {
        width: this.viewerViewportWidth + 'px',
        height: this.viewerViewportHeight + 'px'
      };
    },
    viewerImageWidth: function () {
      return this.viewerViewportWidth;
    },
    viewerImageHeight: function () {
      return Math.max(Math.floor(this.viewerViewportHeight * this.viewerScale), 1);
    },
    viewerCanvasHeight: function () {
      return Math.max(this.viewerViewportHeight, this.viewerImageHeight);
    },
    viewerScrollerStyle: function () {
      return {
        width: this.viewerViewportWidth + 'px',
        height: this.viewerViewportHeight + 'px'
      };
    },
    viewerCanvasStyle: function () {
      return {
        width: this.viewerViewportWidth + 'px',
        height: this.viewerCanvasHeight + 'px'
      };
    },
    viewerImageStyle: function () {
      return {
        width: this.viewerImageWidth + 'px',
        height: this.viewerImageHeight + 'px'
      };
    }
  },
  mounted: function () {
    var self = this;
    // 启动动画（参考 bilis）：图标弹出；背后继续跑初始化，完成后淡出罩子
    var bootT0 = Date.now();
    // 启动诊断：记录本页确实以新代码启动，并测量到"初始化完成"的耗时
    self.recordQQPayload('boot', 'app', { status: 'mounted', elapsed: 0 });
    setTimeout(function () { self.iconScale = 1; }, 350);
    self._coverRevealTimer = setTimeout(function () { self.queueCoverReveal(bootT0); }, 3500);
    try { self.modal = weex.requireModule('modal'); } catch (e) {}
    if (!self.modal && typeof modal !== 'undefined') self.modal = modal;
    // 2026-10-25：语音播放状态轮询不再常驻（旧实现进页就起 200ms setInterval，
    // 不播放也每秒醒 5 次）。改成 playAudioPath 时注册、停止/播完自动注销。
    setTimeout(async function () {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      // 2026-10-25：base.js 是共享 chunk，其内部 require('bridge') 拿不到原生模块
      // （见 base.js 顶部 2026-10-07 教训）——所以本页裸调 openGallery 时会拿不到
      // Shell/Fetch，在第 497 行直接 resolve(null)，相册按钮点了毫无反应。
      // 必须像 chats.vue 一样把页面作用域 bridge 显式注册给共享模块。
      if (M) { try { registerChunkBridge(M); } catch (eR) {} }

      self.initQQBridge(M);
      // 账号流程优先使用 Falcon storage/net；原生 Dbase 可能只是兼容存根。
      var accountModules = loadHostModules(self);
      self._hydrateStore = accountModules && accountModules.hydrate ? accountModules.hydrate : null;
      if (self._hydrateStore) {
        // ob_msg_cursor 一并预热：不预热时开机瞬间的存储读取会拿不到游标，
        // 导致每次进应用都从"最新 100 条"重拉一遍。
        await self._hydrateStore(['ob_ws_config', 'ob_msg_cursor', 'ob_chat_list', 'ob_custom_channel']);
      }
      // 旧版本可能把自定义地址或 [object Object] 写进配置；账号通道恢复前先丢弃运行时副本。
      self.wsUrl = '';
      self.wsToken = '';
      if (accountModules) {
        if (accountModules.Dbase) self.$qqDbase = accountModules.Dbase;
        if (accountModules.Fetch) { self.$qqFetch = accountModules.Fetch; self.Fetch = accountModules.Fetch; }
      }
      // 回迁句柄必须在这里建立：上面这一行才把 $qqDbase 换成真正的 Falcon 存储，
      // 早于它装回退读会被整个丢掉（2026-09-20 真机实测：作用域与迁移都没生效）。
      self.migrateAccountScopedStoreBack();
      // 先把 acct_<qq>_ 历史键预热完，再读会话列表/消息；否则 Falcon 同步 read
      // 看不到没 hydrate 的旧键，回退读会静默 miss（用户就"看不到旧数据"）。
      if (self._legacyHydratePromise) { try { await self._legacyHydratePromise; } catch (e) {} }
      // 兜底：宿主 WebSocket 构造器只挂在原始 bridge 的 Fetch 模块上。
      if (self.$qqFetch && !self.$qqFetch.WebSocket) {
        var rawFetchModule = M && M.Fetch;
        if (rawFetchModule && typeof rawFetchModule.WebSocket === 'function') {
          self.$qqFetch.WebSocket = rawFetchModule.WebSocket;
        }
      }
      self.applyOwnServerConnection();
      self.bootstrapOwnConnection();
      self.scheduleOwnConnectionRetry();
      if (M && M.Shell) {
        self.shell = M.Shell;
      }
      if (M && M.Fetch) {
        self.Fetch = M.Fetch;
      }
      self.loadPopupNoticeMode();
      self.loadRelayPushRule();
      self.loadSideCollapsedState();
      // 宿主存储同步读只对 hydrate 过的键可见：先把会话列表与消息键预热，
      // 否则进应用会把本地聊天记录读成空表，紧接着写短覆盖。
      self.loadAllChatsFromDB();
      try { await self.hydrateAllChatMessages(); } catch (e) {}
      try { self.reloadCurrentChatFromStore(); } catch (e) {}

      self.recordQQPayload('boot', 'app', { status: 'ready', elapsed: Date.now() - bootT0 });
      // 初始化完成 → 排队淡出启动罩子（罩子至少展示 900ms）
      self.queueCoverReveal(bootT0);
      // 存量清扫：把缓存里几十张 MB 级大图后台挨个换成屏宽显示副本。
      // 被动降采样只在图片被渲染时才发生，主人会一张张撞上「第一次打开就卡」。
      if (typeof self._startMediaDownscaleSweep === 'function') self._startMediaDownscaleSweep();
    }, 500);
  },
  onHide: function () {
    // 诊断是「内存缓冲 + 节流落盘」：离开页面时立刻落盘，保证真机上随时读得到证据。
    if (typeof this.flushQQDiag === 'function') this.flushQQDiag();
    // 离开页面停掉存量清扫（ffmpeg/批量 shell），回页面再继续
    if (typeof this._stopMediaSweep === 'function') this._stopMediaSweep();
  },
  onShow: function () {
    // 兜底：回到页面时罩子还在（任何原因卡住）立即拆除，绝不让它拦点击
    if (this.showCover) { this.showCover = false; }
    if (typeof this._resumeMediaSweep === 'function') this._resumeMediaSweep();
    // 桌面往返（onHide/onShow 保活）后原生层可能重绘丢掉滚动位置：此时没有
    // 任何数据变化、selectChat 不会跑（也无日志），这里对已打开会话补一次回底
    if (this.currentChat && this.messages && this.messages.length > 0) {
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 300);
    }
  },
  beforeDestroy: function () {
    if (this._coverRevealTimer) { clearTimeout(this._coverRevealTimer); this._coverRevealTimer = null; }
    if (this._ownConnTimer) { clearTimeout(this._ownConnTimer); this._ownConnTimer = null; }
    // 存量大图清扫要停：页面没了还在跑 ffmpeg 会白烧 CPU
    if (this._unreadOverlayTimer) { clearTimeout(this._unreadOverlayTimer); this._unreadOverlayTimer = null; }
    if (typeof this._stopMediaSweep === 'function') this._stopMediaSweep();
    this.stopAudioPlaybackWatch();
    this.cleanupFileDownload();
    this.cleanupAudioDownload();
    this.stopRecordPlayback();
    this.cleanupSaveHandle();
    this.cancelForwardRequest();
    this.cancelCustomFaceRequest();
    // 阶段 5 D6：退出页面释放会话级图片/文本缓存，别把整棵聊天数据留在内存里
    if (typeof this.releaseChatResources === 'function') this.releaseChatResources();
    // 诊断是内存缓冲：销毁前落盘一次，不让最后的证据随页面一起消失。
    if (typeof this.flushQQDiag === 'function') this.flushQQDiag();
  },

  methods: {
    // 侧栏渐进渲染：scroller @loadmore 或点提示条追加一批；
    // 切 tab / 搜索词变化时 watcher 归零（回到初始 30 行，别越滚越多常驻）。
    onContactListLoadMore: function () {
      var key = this.activeTab === 'groups' ? 'groups'
        : this.activeTab === 'contacts' ? 'friends' : 'chats';
      var cur = Math.max(Number(this.contactRenderCounts[key]) || 0, QQBOT_CONTACT_RENDER_STEP);
      this.contactRenderCounts[key] = cur + QQBOT_CONTACT_LOAD_MORE_STEP;
    },
    resetContactRenderCounts: function () {
      this.contactRenderCounts = { chats: 0, groups: 0, friends: 0 };
    },
    // 启动罩子：初始化完成后排队淡出；罩子至少展示 900ms，避免闪屏
    queueCoverReveal: function (t0) {
      var self = this;
      if (self._coverQueued || self._coverRevealed) return;
      self._coverQueued = true;
      var wait = Math.max(0, 900 - (Date.now() - (t0 || 0)));
      setTimeout(function () { self.revealCover(); }, wait);
    },
    revealCover: function () {
      var self = this;
      if (self._coverRevealed) return;
      self._coverRevealed = true;
      if (self._coverRevealTimer) { clearTimeout(self._coverRevealTimer); self._coverRevealTimer = null; }
      // 不用 CSS transition：笔端 Weex 移除“正处于过渡中的全屏视图”会留下
      // 看不见的原生残影层，继续拦截点击（设置/头像/按钮全点不动的根源）。
      // 改两步手写降透明度，随后 v-if 拆除；再叠多重冗余兜底
      self.coverOpacity = 0.5;
      setTimeout(function () { self.showCover = false; }, 130);
      setTimeout(function () { self.showCover = false; }, 1500);
      setTimeout(function () { self.showCover = false; }, 4000);
    },
    forceHideCover: function () {
      // 点罩子任意处立即拆除（当“跳过动画”用）；同时是兜底自愈入口
      this._coverQueued = true;
      this._coverRevealed = true;
      this.showCover = false;
    },
    probeLayers: function () {
      // 诊断：把所有悬浮层标志的真实状态写进剪贴板历史（toast 坏了，走剪贴板）
      try {
        var f = this;
        var on = [];
        if (f.showCover) on.push('cover');
        if (f.messageContextMenu && f.messageContextMenu.visible) on.push('menu');
        if (f.profileOpen) on.push('profile');
        if (f.showSettings) on.push('set');
        if (f.showChatSettings) on.push('chatSet');
        if (f.showMemberList) on.push('members');
        if (f.selectedMember) on.push('member');
        if (f.showAddCard) on.push('add');
        if (f.showMemePicker) on.push('meme');
        if (f.replyPreviewVisible) on.push('reply');
        if (f.forwardPreviewVisible) on.push('fwd');
        if (f.viewerVisible) on.push('viewer');
        var report = 'QQDIAG v1.13.72 骨架=chaty 命中=' + (on.length ? on.join(',') : '无') +
          ' | 槽=' + (f.activeModal || '空') +
          ' | modal=' + (f.modal ? 'ok' : 'NULL') +
          ' | chat=' + (f.currentChat ? f.currentChat.name.slice(0, 8) : '无') +
          ' | msg数=' + (f.messages ? f.messages.length : -1);
        // 复位全部
        f.showCover = false;
        f.messageContextMenu.visible = false;
        f.profileOpen = false;
        f.showSettings = false;
        f.showChatSettings = false;
        f.showMemberList = false;
        f.selectedMember = null;
        f.showAddCard = false;
        f.showMemePicker = false;
        f.replyPreviewVisible = false;
        f.forwardPreviewVisible = false;
        f.viewerVisible = false;
        try {
          var arr = [];
          if (f.$qqDbase) {
            var r = f.$qqDbase.read('tools_clipboard_history');
            if (Array.isArray(r)) arr = r;
          }
          arr.unshift(report);
          if (arr.length > 50) arr = arr.slice(0, 50);
          if (f.$qqDbase) f.$qqDbase.write('tools_clipboard_history', arr);
        } catch (e) {}
        if (f.toast) f.toast('诊断已复制');
      } catch (e) { try { this.toast('诊断崩:' + ((e && e.message) || e)); } catch (e2) {} }
    },
    quoteShellSingle: function (value) {
      return "'" + String(value || '').replace(/'/g, "'\\''") + "'";
    },
    appendLocalDebugEvent: function (payload) {
      // Production builds intentionally do not persist message or download payloads.
    },
    reportDebugEvent: function (hypothesisId, location, msg, data) {
      // Kept as a compatibility hook for old call sites; never records payload data.
    },
    recordQQPayload: function (stage, action, detail) {
      if (!this.$qqDbase) return;
      try {
        var records = this.$qqDbase.read('qqbot_payload');
        if (!Array.isArray(records)) records = [];
        var raw = detail && typeof detail === 'object' ? detail : {};
        records.push({
          stage: String(stage || '').slice(0, 32),
          action: String(action || '').slice(0, 24),
          channel: this.backgroundMode ? 'background' : 'foreground',
          status: String(raw.status === undefined ? '' : raw.status).slice(0, 16),
          code: String(raw.code === undefined ? '' : raw.code).slice(0, 16),
          error: String(raw.error || '').slice(0, 24),
          path: String(raw.path || '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48),
          input: Math.max(0, Number(raw.input) || 0),
          output: Math.max(0, Number(raw.output) || 0),
          filtered: Math.max(0, Number(raw.filtered) || 0),
          retry: Math.max(0, Number(raw.retry) || 0),
          elapsed: Math.max(0, Number(raw.elapsed) || 0)
        });
        this.$qqDbase.write('qqbot_payload', records.slice(-80));
      } catch (e) {}
    },
    getVideoModule: function () {
      if (typeof bridge !== 'undefined' && bridge && bridge.Video) return bridge.Video;
      try {
        var M = require('bridge');
        if (M && M.Video) return M.Video;
      } catch (e) {}
      return null;
    },
    updateScreenSize: function () {
      try {
        if (this.shell && this.shell.getScreenSize) {
          var size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            var w = Number(size.width) || 0;
            var h = Number(size.height) || 0;
            var r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              var t = w; w = h; h = t;
            }
            this.screenWidth = Math.max(w, h) || DEFAULT_SCREEN_WIDTH;
            this.screenHeight = Math.min(w, h) || DEFAULT_SCREEN_HEIGHT;
            return;
          }
        }
      } catch (e) {}
      this.screenWidth = DEFAULT_SCREEN_WIDTH;
      this.screenHeight = DEFAULT_SCREEN_HEIGHT;
    },
    eatImageViewerEvent: function () {},
    zoomInViewer: function () {
      this.viewerScale = Math.min(this.viewerScale + VIEWER_SCALE_STEP, VIEWER_SCALE_MAX);
    },
    zoomOutViewer: function () {
      this.viewerScale = Math.max(this.viewerScale - VIEWER_SCALE_STEP, VIEWER_SCALE_MIN);
    },
    // 消息列表滚动位置感知（2026-09-24「上下滑动不跟手」修复）。
    // 主人反馈四种表现同时存在：响应发涩、被拽回底部、滑动中跳一下、只在消息多/有图时犯。
    // 「被拽回去」的根因是原先只靠「锚点距视口 >150px」这个启发式判断用户是否在上翻，
    // 在底部附近（<150px）时任何新消息 / 图片加载都会立刻回底，群聊里就变成"拽回去"。
    // 这里用 Weex scroll 事件自带的 contentOffset/contentSize 精确判断：只做两次加法和
    // 一次比较，且只在状态**变化**时才写响应式字段，滚动过程中不产生额外重渲染。
    onMsgScroll: function (event) {
      var e = event || {};
      var offset = e.contentOffset || {};
      var size = e.contentSize || {};
      var y = Number(offset.y);
      var height = Number(size.height);
      if (!isFinite(y) || !isFinite(height) || height <= 0) return;
      var viewport = Number(this._msgViewportH) || 0;
      if (!(viewport > 0)) return; // 还没量到视口高度：保守处理，不改变跟随状态
      this._msgScrollY = y;
      this._msgContentH = height;
      var atBottom = (y + viewport) >= (height - 24);
      if (atBottom !== this.msgAtBottom) this.msgAtBottom = atBottom;
      // 滚动时浮动操作卡跟着内容跑偏，直接收起（只在可见时才碰响应式字段，零滚动开销）
      if (this.messageContextMenu.visible) this.closeMessageMenu();
    },

    // 语音播放状态只在这段时间轮询（走统一调度器），不播放时页面上没有这个任务。
    startAudioPlaybackWatch: function () {
      var self = this;
      this._qqSchedAdd('audioState', 250, function () { self.handleAudioPlaybackTick(); });
    },
    stopAudioPlaybackWatch: function () {
      if (this._qqSched) this._qqSchedRemove('audioState');
      // 兜底：极旧路径可能还留着独立 interval
      if (this._audioStateTimer) {
        clearInterval(this._audioStateTimer);
        this._audioStateTimer = null;
      }
    },
    handleAudioPlaybackTick: function () {
      if (!this.playingRecordKey) { this.stopAudioPlaybackWatch(); return; }
      var video = this.getVideoModule();
      if (!video || typeof video.isAudioPlaying !== 'function') { this.stopAudioPlaybackWatch(); return; }
      try {
        if (!video.isAudioPlaying()) {
          this.playingRecordKey = '';
          this.stopAudioPlaybackWatch();
        }
      } catch (e) {
        this.playingRecordKey = '';
        this.stopAudioPlaybackWatch();
      }
    },
    loadPopupNoticeMode: function () {
      if (!this.$qqDbase) { this.popupNoticeEnabled = false; return; }
      try {
        this.popupNoticeEnabled = (this.$qqDbase.read(QQBOT_DB_KEY_POPUP_NOTICE) === true);
      } catch (e) {
        this.popupNoticeEnabled = false;
      }
      this.loadCachedCustomFaceList();
    },
    savePopupNoticeMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write(QQBOT_DB_KEY_POPUP_NOTICE, this.popupNoticeEnabled === true); } catch (e) {}
    },
    togglePopupNotice: function () {
      this.popupNoticeEnabled = !this.popupNoticeEnabled;
      this.savePopupNoticeMode();
    },
    findChatEntry: function (chatType, chatId) {
      var type = String(chatType || '');
      var id = String(chatId || '');
      for (var i = 0; i < this.chatList.length; i++) {
        var item = this.chatList[i];
        if (!item) continue;
        if (item.type === type && String(item.id) === id) return item;
      }
      return null;
    },
    isChatNoticeEnabled: function (chatType, chatId) {
      var entry = this.findChatEntry(chatType, chatId);
      return !!(entry && entry.noticeEnabled === true);
    },
    isCurrentChatNoticeEnabled: function () {
      if (!this.currentChat) return false;
      return this.isChatNoticeEnabled(this.currentChat.type, this.currentChat.id);
    },
    getCurrentChatNoticeText: function () {
      return this.isCurrentChatNoticeEnabled() ? '已开启 (仅此会话允许灵动岛提示)' : '已关闭 (默认不提示，需要手动开启)';
    },
    toggleCurrentChatNotice: function () {
      if (!this.currentChat) return;
      var entry = this.findChatEntry(this.currentChat.type, this.currentChat.id);
      if (!entry) return;
      entry.noticeEnabled = !(entry.noticeEnabled === true);
      this.saveChatListToDB();
      this.toast(entry.noticeEnabled ? '已开启当前会话灵动岛提示' : '已关闭当前会话灵动岛提示');
    },
    isCurrentChatRelayPushOff: function () {
      if (!this.currentChat) return false;
      return this.isRelayPushOff(this.currentChat.type, this.currentChat.id);
    },
    getCurrentChatRelayPushText: function () {
      if (!this.wsConnected) return '未连接服务器';
      return this.isCurrentChatRelayPushOff() ? '已关闭 (服务器不再推送该会话)' : '已开启 (服务器正常推送)';
    },
    toggleCurrentChatRelayPush: function () {
      if (!this.currentChat) return;
      this.toggleRelayPushForChat(this.currentChat.type, this.currentChat.id);
    },
    // ===== 指定会话拉取聊天记录（点开选会话 → 服务器拉最近记录合并本地 → 自动切过去） =====
    toggleHistoryChatPicker: function () {
      if (this.historyPulling) { this.toast('正在拉取，请稍候'); return; }
      this.showHistoryChatPicker = !this.showHistoryChatPicker;
    },
    pullHistoryForPickedChat: function (c) {
      if (!c || this.historyPulling) return;
      if (!this.wsConnected) { this.histPullStatus = '当前未连接服务器'; return; }
      this.showHistoryChatPicker = false;
      var ok = this.backfillChatHistory(c.type, c.id, false);
      if (ok) this.histPullStatus = '正在拉取 ' + (c.name || c.id) + ' …';
    },
    histPickRowState: function (c) {
      var t = this._histPull && this._histPull.target;
      if (this.historyPulling && t && String(t.chatId) === String(c.id) && t.chatType === c.type) return '拉取中';
      return '';
    },
    // 群成员列表（角色 / 头衔 / 管理操作入口）
    openGroupMemberList: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.showChatSettings = false;
      this.memberListFilter = 'all';
      this.showMemberList = true;
      this.ensureGroupMembers(this.currentChat.id);
    },
    closeGroupMemberList: function () {
      this.showMemberList = false;
      this.memberListFilter = 'all';
    },
    // rail 选项卡开关：点一下打开对应列表，再点同一个收起
    onRailTabTap: function (tab) {
      this.profileOpen = false; // 个人主页与消息页同级：切导航即切走
      if (this.sideCollapsed || this.activeTab !== tab) {
        this.activeTab = tab;
        this.setSideCollapsed(false);
      } else {
        this.setSideCollapsed(true);
      }
    },
    // 展开状态持久化：下次打开恢复上一次的收起/展开
    setSideCollapsed: function (v) {
      v = v === true;
      if (this.sideCollapsed === v) return;
      this.sideCollapsed = v;
      try { if (this.$qqDbase) this.$qqDbase.write(QQBOT_DB_KEY_SIDE_COLLAPSED, v); } catch (e) {}
    },
    loadSideCollapsedState: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read(QQBOT_DB_KEY_SIDE_COLLAPSED);
        if (saved === true || saved === false) this.sideCollapsed = saved;
      } catch (e) {}
    },
    openProfilePage: function () {
      this.profileOpen = true;
      this.profileTab = 'profile';
    },
    openProfileRequests: function () {
      this.profileTab = 'requests';
      this.loadAddRequestsFromDB();
    },
    closeProfilePage: function () {
      this.profileOpen = false;
    },
    openRequestPanel: function () {
      this.showChatSettings = false;
      this.profileOpen = true;
      this.profileTab = 'requests';
      this.loadAddRequestsFromDB();
    },
    editSelfNick: function () {
      var self = this;
      self.callKeyboard(self.selfNick || '', function (val) {
        if (val === undefined || val === null) return;
        var next = String(val).trim();
        if (!next || next === self.selfNick) return;
        self.selfNick = next;
        self.saveSettings();
      });
    },
    formatCurrentChatSubtext: function (chat) {
      if (!chat) return '';
      var typeText = chat.type === 'group' ? '群聊' : '私聊';
      return typeText + ' · 灵动岛提示' + (this.isChatNoticeEnabled(chat.type, chat.id) ? '已开启' : '已关闭');
    },
    measureChatCapsuleTextUnits: function (text) {
      var s = String(text || '');
      var units = 0;
      for (var i = 0; i < s.length; i++) {
        var code = s.charCodeAt(i);
        if (code <= 127) {
          units += (s.charAt(i) === ' ' ? 0.5 : 1);
        } else {
          units += 1.8;
        }
      }
      return units;
    },
    getCurrentChatCapsuleWidth: function (chat) {
      if (!chat) return 188;
      var titleUnits = this.measureChatCapsuleTextUnits(chat.name || '');
      var subUnits = this.measureChatCapsuleTextUnits(this.formatCurrentChatSubtext(chat));
      var textWidth = Math.max(titleUnits * 8.5, subUnits * 6.2);
      var width = Math.round(68 + textWidth);
      if (width < 180) width = 180;
      if (width > 288) width = 288;
      return width;
    },
    resolveRealtimeMessageContext: function (data) {
      var isGroup = data.message_type === 'group';
      var chatType = data.relay_chat_type || (isGroup ? 'group' : 'private');
      var senderId = String(data.relay_sender_id !== undefined ? data.relay_sender_id : (data.user_id || ''));
      var senderName = data.relay_sender_name || '';
      if (!senderName && data.sender) {
        senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');
      }
      if (!senderName) senderName = senderId;

      var chatIdRaw = data.relay_chat_id;
      if (chatIdRaw === undefined || chatIdRaw === null || chatIdRaw === '') {
        chatIdRaw = isGroup ? data.group_id : data.user_id;
      }
      var chatId = String(chatIdRaw || '');

      var isSelf = data.relay_is_self;
      if (isSelf === undefined) isSelf = senderId === String(this.selfId || '');

      return {
        chatType: chatType,
        chatId: chatId,
        senderId: senderId,
        senderName: senderName,
        isSelf: !!isSelf,
        selfOrigin: String(data.relay_self_origin || '')
      };
    },
    resolveHistoryMessageContext: function (msgData) {
      var senderId = String(msgData.sender_id || '');
      var isSelf = msgData.is_self;
      if (isSelf === undefined) isSelf = senderId === String(this.selfId || '');
      return {
        chatType: msgData.chat_type,
        chatId: String(msgData.chat_id || ''),
        senderId: senderId,
        senderName: msgData.sender_name || senderId,
        isSelf: !!isSelf,
        selfOrigin: String(msgData.self_origin || '')
      };
    },
    findRecentDuplicateMessage: function (msgArray, msgObj) {
      if (!Array.isArray(msgArray) || !msgObj) return false;
      if (msgObj.msgId) {
        for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 50); i--) {
          if (msgArray[i] && msgArray[i].msgId === msgObj.msgId) return true;
        }
      }
      for (var j = msgArray.length - 1; j >= Math.max(0, msgArray.length - 20); j--) {
        var ex = msgArray[j];
        if (!ex) continue;
        var oldFingerprint = ex.fingerprint || oneBotMessageFingerprint(ex.rawMessage !== undefined ? ex.rawMessage : ex.parts);
        if (Number(ex.time || 0) === Number(msgObj.time || 0) && String(ex.senderId || '') === String(msgObj.senderId || '') && oldFingerprint === msgObj.fingerprint) return true;
      }
      return false;
    },
    buildPrivateChatName: function (chatId, senderName, isSelf) {
      var name = this.findFriendName(chatId);
      if (name && name !== String(chatId)) return name;
      if (!isSelf && senderName) return senderName;
      return String(chatId || '');
    },
    handleHistoryMessage: function (msgData) {
      try {
        var ctx = this.resolveHistoryMessageContext(msgData);
        if (!ctx.chatType || !ctx.chatId) return;
        if (ctx.isSelf && ctx.selfOrigin === 'same_client') return;

        var time = msgData.time;
        var rawMsg = msgData.message;
        var textPreview = this.extractText(rawMsg);
        var parts = this.parseMessageParts(rawMsg, msgData);

        var msgObj = {
          schemaVersion: 2,
          msgId: msgData.message_id !== undefined && msgData.message_id !== null ? String(msgData.message_id) : null,
          senderName: ctx.senderName,
          senderId: ctx.senderId,
          text: textPreview,
          parts: parts,
          time: time,
          isSelf: ctx.isSelf,
          rawMessage: rawMsg,
          rawPacket: msgData,
          fingerprint: oneBotMessageFingerprint(rawMsg)
        };

        var msgArray = this.getMessagesArray(ctx.chatType, ctx.chatId);
        if (!this.findRecentDuplicateMessage(msgArray, msgObj)) {
          msgArray.push(msgObj);
          msgArray.sort(function(a, b) { return a.time - b.time; });
          this.saveChatMessagesToDB(ctx.chatType, ctx.chatId);
          var chatName = ctx.chatType === 'group'
            ? (this.findGroupName(ctx.chatId) || ('群' + ctx.chatId))
            : this.buildPrivateChatName(ctx.chatId, ctx.senderName, ctx.isSelf);
          this.touchChatSilent(ctx.chatType, ctx.chatId, chatName, textPreview, time, ctx.isSelf);
        }

        if (this.currentChat && String(this.currentChat.id) === ctx.chatId && this.currentChat.type === ctx.chatType) {
          this.messages = msgArray;
        }
      } catch (e) {}
    },
    handleIncomingMsg: function (data) {
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) return;
        this.processedMsgIds[idKey] = true;
        var keys = Object.keys(this.processedMsgIds);
        if (keys.length > 1000) {
          for (var k = 0; k < keys.length - 500; k++) delete this.processedMsgIds[keys[k]];
        }
      }

      var ctx = this.resolveRealtimeMessageContext(data);
      if (!ctx.chatType || !ctx.chatId) return;
      if (ctx.isSelf && ctx.selfOrigin === 'same_client') return;

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var parts = this.parseMessageParts(rawMsg, data);
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        schemaVersion: 2,
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: ctx.senderName,
        senderId: ctx.senderId,
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: ctx.isSelf,
        rawMessage: rawMsg,
        rawPacket: data,
        fingerprint: oneBotMessageFingerprint(rawMsg)
      };

      var msgArray = this.getMessagesArray(ctx.chatType, ctx.chatId);
      if (!this.findRecentDuplicateMessage(msgArray, msgObj)) {
        msgArray.push(msgObj);
        this.saveChatMessagesToDB(ctx.chatType, ctx.chatId);
      }

      var chatName = ctx.chatType === 'group'
        ? (this.findGroupName(ctx.chatId) || ('群' + ctx.chatId))
        : this.buildPrivateChatName(ctx.chatId, ctx.senderName, ctx.isSelf);
      this.touchChat(ctx.chatType, ctx.chatId, chatName, textPreview, time, ctx.isSelf);

      if (this.currentChat && String(this.currentChat.id) === ctx.chatId && this.currentChat.type === ctx.chatType) {
        this.messages = msgArray;
        this.clearUnread(ctx.chatType, ctx.chatId);
        this.scrollToBottom();
      }
    },
    handleQQBgMessage: function (data) {
      var ctx = this.resolveRealtimeMessageContext(data);
      if (!ctx.chatType || !ctx.chatId) return;
      if (ctx.isSelf && ctx.selfOrigin === 'same_client') return;

      var textPreview = this.qqExtractText(data.message);
      var parts = this.qqParseMessageParts(data.message, data);
      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);

      var chatName = '';
      if (ctx.chatType === 'group') {
        try {
          var groups = this.$qqBgDbase.read('ob_bg_groups') || [];
          for (var i = 0; i < groups.length; i++) {
            if (String(groups[i].group_id) === ctx.chatId) { chatName = groups[i].group_name || ''; break; }
          }
        } catch(e) {}
        if (!chatName) chatName = '群' + ctx.chatId;
      } else {
        try {
          var friends = this.$qqBgDbase.read('ob_bg_friends') || [];
          for (var j = 0; j < friends.length; j++) {
            if (String(friends[j].user_id) === ctx.chatId) { chatName = friends[j].remark || friends[j].nickname || ''; break; }
          }
        } catch(e) {}
        if (!chatName) chatName = !ctx.isSelf && ctx.senderName ? ctx.senderName : ctx.chatId;
      }

      var msgObj = {
        schemaVersion: 2,
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: ctx.senderName,
        senderId: ctx.senderId,
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: ctx.isSelf,
        rawMessage: data.message,
        rawPacket: data,
        fingerprint: oneBotMessageFingerprint(data.message)
      };

      if (this.$qqBgDbase) {
        try {
          var msgKey = 'ob_msg_' + ctx.chatType + '_' + ctx.chatId;
          // readStored：宿主可能返回原始 JSON 字符串，按字符串处理会写空整段历史
          var msgsRaw = this.$qqBgDbase.read(msgKey);
          var msgs = readStored(this.$qqBgDbase, msgKey) || [];
          if (!Array.isArray(msgs)) msgs = [];
          var isDup = this.findRecentDuplicateMessage(msgs, msgObj);

          if (!isDup && !isStoreErrorEnvelope(msgsRaw)) {
            msgs.push(msgObj);
            // 热窗口 + 归档分页：不再丢弃 500 条以前的历史
            var compStats = qqPersistChatMessages(this.$qqBgDbase, ctx.chatType, ctx.chatId, msgs);
            this._storeDiag('write_comp', { key: ctx.chatType + '_' + ctx.chatId, n: msgs.length, rawType: typeof msgsRaw, hot: compStats && compStats.hot, archived: compStats && compStats.archived });
          } else if (!isDup) {
            // 读取失败时不落盘，避免把历史覆盖成刚收到的这一条
            this._storeDiag('write_skip_comp', { key: ctx.chatType + '_' + ctx.chatId, n: msgs.length });
          }

          var chatList = this.$qqBgDbase.read('ob_chat_list') || [];
          var found = -1;
          for (var n = 0; n < chatList.length; n++) {
            if (String(chatList[n].id) === ctx.chatId && chatList[n].type === ctx.chatType) { found = n; break; }
          }

          var unreadInc = ctx.isSelf ? 0 : 1;
          if (found >= 0) {
            chatList[found].lastMsg = textPreview;
            chatList[found].lastTime = time;
            chatList[found].name = chatName;
            chatList[found].unread = (chatList[found].unread || 0) + unreadInc;
            if (found > 0) {
              var item = chatList.splice(found, 1)[0];
              chatList.unshift(item);
            }
          } else {
            chatList.unshift({
              id: ctx.chatId,
              name: chatName,
              type: ctx.chatType,
              lastMsg: textPreview,
              lastTime: time,
              unread: unreadInc,
              noticeEnabled: false
            });
          }
          this.$qqBgDbase.write('ob_chat_list', chatList);

          if (!ctx.isSelf) this.qqBgUnread++;

          if (!isDup) {
            this._pushMsgToFg(ctx.chatType, ctx.chatId, chatName, msgObj);
          }

          var noticeDesc = ctx.chatType === 'group' ? (ctx.senderName + ': ' + textPreview) : textPreview;
          if (!ctx.isSelf) {
            this.pushDesktopNotice('💬', '#5CE0C4', chatName, noticeDesc, ctx.chatType, ctx.chatId);
          }
        } catch(e) {}
      }
    },
    noop: function () {},
    // 点遮罩关闭当前弹层（暴力复位全部卡片标志，顺带自愈卡死状态）
    closeActiveModal: function () {
      this.showSettings = false;
      this.showChatSettings = false;
      this.showHistoryChatPicker = false;
      this.showMemberList = false;
      this.selectedMember = null;
      this.showAddCard = false;
      if (this.showMemePicker) this.closeMemePicker();
      if (this.replyPreviewVisible) this.closeReplyPreview();
      if (this.forwardPreviewVisible) this.closeForwardPreview();
    },
    toast: function (msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: String(msg || ''), duration: 1.5 });
      }
    },
    // ========== 顶部搜索 / 添加 ==========
    openSearchKeyboard: function () {
      var self = this;
      self.callKeyboard(self.searchText, function (val) {
        if (val === undefined || val === null) return; // 取消则保持现状
        self.searchText = String(val).trim();
      });
    },
    clearSearchFilter: function () {
      this.searchText = '';
    },
    onAddBtnTap: function () {
      if (this.isSearching) {
        this.clearSearchFilter();
        return;
      }
      this.showAddCard = true;
    },
    closeAddCard: function () {
      this.showAddCard = false;
    },
    promptAddFriend: function () {
      var self = this;
      self.closeAddCard();
      self.callKeyboard('', function (val) {
        var id = String(val === undefined || val === null ? '' : val).trim();
        if (!id) return;
        if (!/^\d{4,11}$/.test(id)) { self.toast('请输入正确的 QQ 号'); return; }
        if (!self.wsConnected && !self.backgroundMode) { self.toast('当前未连接'); return; }
        self.wsSend({
          action: 'send_friend_add_request',
          params: { user_id: id },
          echo: 'add_req_friend_' + id
        });
        self.toast('正在发送好友请求: ' + id);
      });
    },
    promptAddGroup: function () {
      var self = this;
      self.closeAddCard();
      self.callKeyboard('', function (val) {
        var id = String(val === undefined || val === null ? '' : val).trim();
        if (!id) return;
        if (!/^\d{4,13}$/.test(id)) { self.toast('请输入正确的群号'); return; }
        if (!self.wsConnected && !self.backgroundMode) { self.toast('当前未连接'); return; }
        self.wsSend({
          action: 'join_group',
          params: { group_id: id },
          echo: 'add_req_group_' + id
        });
        self.toast('正在发送加群请求: ' + id);
      });
    },
    handleAddRequestResult: function (data) {
      var echo = String((data && data.echo) || '');
      var label = echo.indexOf('add_req_friend_') === 0 ? '好友请求' : '加群请求';
      var status = data && data.status;
      if (status === 'ok' || status === 'async') {
        this.toast(label + '已发送');
        return;
      }
      var msg = (data && (data.message || data.wording)) || '';
      this.toast(label + '发送失败' + (msg ? '：' + msg : ''));
    },
    openSettings: function () {
      this.directRemoveConfirm = false;
      this.loadDirectConfig();
      this.applyOwnServerConnection();
      this.showSettings = true;
    },
    // 会话设置卡片：开/关都走方法（内联赋值 @click="x = true" 在 falcon
    // 编译器下不可靠，且空会话时静默无声——这里明确提示）
    openChatSettings: function () {
      try {
        if (!this.currentChat) { this.toast && this.toast('请先选择会话'); return; }
        this.showChatSettings = true;
      } catch (e) {
        if (this.toast) this.toast('会话设置出错:' + ((e && e.message) || e));
      }
    },
    closeChatSettings: function () {
      this.showChatSettings = false;
    },
    isRelayWsUrl: function () {
      // 只认自有控制面：第三方中转地址不再被识别为有效连接。
      return isOwnServerUrl(this.wsUrl);
    },
    // 直连配置读取（设置卡打开时回填输入框）：原生层读不到时走五层兜底自愈
    // （hydrate / ob_ws_config.direct / 持久文件），命中即回填各层 ——
    // 与已删除的配置页同一套链路（qq-account.js ensureCustomDirectReadable）。
    loadDirectConfig: function () {
      var self = this;
      try {
        var direct = readCustomDirect(this.$qqDbase, this.$qqNative || null);
        if (direct && direct.endpoint) {
          this.directEndpoint = direct.endpoint;
          this.directToken = direct.token || '';
          return;
        }
      } catch (e) {}
      ensureCustomDirectReadable({ dbase: this.$qqDbase, nativeStore: this.$qqNative || null, hydrate: this._hydrateStore, shell: this.shell })
        .then(function (saved) {
          if (saved && saved.endpoint) {
            self.directEndpoint = saved.endpoint;
            self.directToken = saved.token || '';
          }
        })
        .catch(function () {});
    },
    editDirectField: function (initial, options, apply) {
      openKeyboard(initial || '', options || {}).then(function (value) { apply(value); }).catch(function () {});
    },
    editDirectEndpoint: function () {
      var self = this;
      this.editDirectField(this.directEndpoint, {}, function (value) {
        if (value !== null && value !== undefined) self.directEndpoint = String(value).trim();
      });
    },
    editDirectToken: function () {
      var self = this;
      this.editDirectField('', { loadOptions: { inputMode: 'password' } }, function (value) {
        if (value !== null && value !== undefined) self.directToken = String(value).trim();
      });
    },
    async saveDirectConfig() {
      var ep = String(this.directEndpoint || '').trim();
      if (!ep) { this.toast('请先填写 NapCat 地址'); return; }
      if (!/^wss?:\/\//i.test(ep)) { this.toast('地址必须以 ws:// 或 wss:// 开头'); return; }
      if (this.directBusy) return;
      this.directBusy = true;
      this.directSaveText = '';
      try {
        writeCustomDirect(this.$qqDbase, this.$qqNative || null, ep, String(this.directToken || '').trim(), this.shell);
        // 文件层写完内部会 cat 回来验证：拿不到 Shell / 只读 fs 时给一句提示，
        // 不算失败（存储各层已写），但要让用户知道持久底线没落地。
        var fileOk = readDirectChannelFile(this.shell) !== null;
        // 跨组件交接必须先 flush：宿主存储写入是异步落盘，不等落盘就重连，
        // 连接读到的可能还是旧配置（真机表现："保存了却没生效"）。
        try { await flushStored(this.$qqDbase); } catch (_) {}
        this.wsManualStop = false;
        this.applyOwnServerConnection();
        this.connectWS();
        this.showSettings = false;
        this.toast(fileOk ? '已保存并连接' : '已保存；本机持久备份没写成，更新后可能需要重配一次');
      } catch (e) {
        this.toast('保存失败，请重试');
      } finally {
        this.directBusy = false;
      }
    },
    removeDirectConfig: function () {
      var self = this;
      if (!this.directRemoveConfirm) {
        this.directRemoveConfirm = true;
        setTimeout(function () { self.directRemoveConfirm = false; }, 3000);
        return;
      }
      this.directRemoveConfirm = false;
      try { clearCustomDirect(this.$qqDbase, this.$qqNative || null, this.shell); } catch (e) {}
      this.directEndpoint = '';
      this.directToken = '';
      this._isDirectConnection = false;
      this.wsUrl = '';
      this.wsToken = '';
      // 无参调用 = 手动断开：置停重连，直到用户保存新配置为止。
      this.disconnectWS();
      this.toast('已删除直连配置');
    },
    applyOwnServerConnection: function () {
      // 只留直连（2026-10-08）：NapCat endpoint 存在即生效，
      // token 交给 connectWS 拼 access_token，不经过任何控制面。
      var direct = null;
      try { direct = readCustomDirect(this.$qqDbase, this.$qqNative || null); } catch (e) { direct = null; }
      if (direct && direct.endpoint) {
        this._isDirectConnection = true;
        this.wsUrl = direct.endpoint;
        this.wsToken = direct.token || '';
        // token 兜底（2026-10-19）：direct 配置某层副本 token 空时，ob_ws_config
        // 里同端点的旧 token 补上，别裸连吃 401。
        if (!String(this.wsToken).trim()) {
          try {
            var saved = this.$qqDbase.read('ob_ws_config');
            if (saved && String(saved.wsUrl || '').trim() === String(this.wsUrl).trim() && String(saved.wsToken || '').trim()) {
              this.wsToken = String(saved.wsToken);
            }
          } catch (e) {}
        }
        return direct.endpoint;
      }
      this._isDirectConnection = false;
      this.wsUrl = '';
      this.wsToken = '';
      return '';
    },
    async bootstrapOwnConnection() {
      if (!this.$qqDbase || !this.$qqFetch || !this.$qqFetch.WebSocket) return;
      if (this.applyOwnServerConnection()) { this.connectWS(); return; }
      // 直连配置各层副本缺失时自愈读一遍（ob_ws_config.direct / 持久文件兜底，
      // 命中即回补），不再回退任何控制面实例通道。
      try {
        var healed = await ensureCustomDirectReadable({ dbase: this.$qqDbase, nativeStore: this.$qqNative || null, hydrate: this._hydrateStore, shell: this.shell });
        if (healed && this.applyOwnServerConnection()) { this.connectWS(); return; }
      } catch (_) {}
      // 固件存储服务启动较慢时首次 hydrate 会读空；重新读取一次再决定，
      // 避免首屏直接落到“请先配置 NapCat 直连”。
      if (typeof this._hydrateStore === 'function') {
        try {
          await this._hydrateStore(['ob_ws_config', 'ob_custom_channel']);
          if (this.applyOwnServerConnection()) { this.connectWS(); return; }
        } catch (_) {}
      }
    },
    // 连接参数依赖本地会话；存储/服务就绪时间不确定，因此按退避节奏重试，
    // 直到连上或用户手动断开。
    scheduleOwnConnectionRetry: function () {
      var self = this;
      if (this._ownConnTimer) return;
      var delays = [1500, 3000, 6000, 10000, 15000, 20000];
      var index = 0;
      var tick = function () {
        self._ownConnTimer = null;
        if (self.wsConnected || self.wsManualStop || (self.backgroundMode && self._isDirectConnection !== true)) return;
        // 旧版残留配置里已经有 wsUrl，但 WebSocket 模块要等 bridge 就绪；
        // 每一轮都重新解析一次模块，不能因为 wsUrl 存在就直接放弃重试。
        if (!self.$qqFetch || !self.$qqFetch.WebSocket) {
          var refreshed = loadHostModules(self);
          if (refreshed && refreshed.Fetch) {
            self.$qqFetch = refreshed.Fetch;
            self.Fetch = refreshed.Fetch;
            if (refreshed.Dbase && !self.$qqDbase) self.$qqDbase = refreshed.Dbase;
          }
        }
        var moduleReady = !!(self.$qqFetch && self.$qqFetch.WebSocket);
        if (self.wsUrl && /^wss?:\/\//i.test(self.wsUrl) && moduleReady) {
          if (self.wsState !== 'connecting' && self.wsState !== 'reconnecting') self.connectWS();
        } else {
          self.bootstrapOwnConnection();
        }
        if (index < delays.length - 1) {
          index += 1;
          self._ownConnTimer = setTimeout(tick, delays[index]);
        }
      };
      this._ownConnTimer = setTimeout(tick, delays[0]);
    },
    getTimestampParts: function () {
      var n = new Date();
      var date = '' + n.getFullYear() + String(n.getMonth() + 1).padStart(2, '0') + String(n.getDate()).padStart(2, '0');
      var time = String(n.getHours()).padStart(2, '0') + String(n.getMinutes()).padStart(2, '0') + String(n.getSeconds()).padStart(2, '0');
      var ms = String(n.getMilliseconds()).padStart(3, '0');
      return { date: date, time: time, ms: ms };
    },
    guessImageExt: function (url) {
      var u = String(url || '');
      if (u.indexOf('data:') === 0) {
        if (u.indexOf('image/png') > -1) return '.PNG';
        if (u.indexOf('image/webp') > -1) return '.WEBP';
        if (u.indexOf('image/gif') > -1) return '.GIF';
        return '.JPG';
      }
      var q = u.indexOf('?');
      if (q >= 0) u = u.substring(0, q);
      var h = u.indexOf('#');
      if (h >= 0) u = u.substring(0, h);
      var dot = u.lastIndexOf('.');
      if (dot >= 0 && dot > u.lastIndexOf('/')) {
        var ext = u.substring(dot + 1).toLowerCase();
        if (ext === 'jpg' || ext === 'jpeg') return '.JPG';
        if (ext === 'png') return '.PNG';
        if (ext === 'gif') return '.GIF';
        if (ext === 'bmp') return '.BMP';
        if (ext === 'webp') return '.WEBP';
      }
      return '.JPG';
    },
    normalizeDownloadUrl: function (url) {
      var u = String(url || '').trim();
      if (u.indexOf('//') === 0) return 'https:' + u;
      return u;
    },
    decodePartName: function (name) {
      var s = String(name || '');
      if (!s) return '';
      try { return decodeURIComponent(s); } catch (e) {}
      return s;
    },
    getPathBaseName: function (value) {
      var s = String(value || '');
      if (!s) return '';
      s = s.replace(/[?#].*$/, '');
      var parts = s.split('/');
      var tail = parts[parts.length - 1] || '';
      if (!tail && parts.length > 1) tail = parts[parts.length - 2] || '';
      return this.decodePartName(tail);
    },
    sanitizeFileName: function (name, fallback) {
      var s = this.decodePartName(name || '').replace(/[\\/:*?"<>|]/g, '_').trim();
      if (!s) s = fallback || 'file.bin';
      return s;
    },
    guessFileExt: function (value, fallback) {
      var base = this.getPathBaseName(value || '');
      var idx = base.lastIndexOf('.');
      if (idx > -1 && idx < base.length - 1) return base.slice(idx);
      return fallback || '';
    },
    stripFilePrefix: function (url) {
      return String(url || '').replace(/^file:\/\//, '');
    },
    execShell: function (cmd) {
      if (!this.shell || !this.shell.exec) return null;
      try { return this.shell.exec(cmd); } catch (e) { return null; }
    },
    ensureDir: function (path) {
      // 2026-09-25：mkdir -p 是**同步 fork**，而下载/缩略图/抽帧都会调它 ——
      // 图片多的时候就是几十次多余 fork。同一路径只建一次。
      var p = String(path || '');
      if (!p) return;
      var done = this._dirEnsured || (this._dirEnsured = {});
      if (done[p]) return;
      done[p] = 1;
      this.execShell('mkdir -p "' + p + '"');
    },
    ensureAlbumDir: function () {
      this.execShell('mkdir -p "' + ALBUM_DIR + '"');
    },
    parseSizeValue: function (value) {
      var n = parseInt(value, 10);
      return isNaN(n) || n < 0 ? 0 : n;
    },
    formatFileSize: function (bytes) {
      var size = this.parseSizeValue(bytes);
      if (!size) return '未知大小';
      if (size < 1024) return size + ' B';
      if (size < 1024 * 1024) return (size / 1024).toFixed(size < 10 * 1024 ? 1 : 0) + ' KB';
      if (size < 1024 * 1024 * 1024) return (size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
      return (size / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
    },
    formatMediaDuration: function (ms) {
      var totalMs = Math.max(0, parseInt(ms || 0, 10));
      if (!totalMs) return '未知时长';
      var totalSeconds = Math.floor(totalMs / 1000);
      var minutes = Math.floor(totalSeconds / 60);
      var seconds = totalSeconds % 60;
      return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
    },
    stopSavePoll: function () {
      if (this._savePollTimer) { clearInterval(this._savePollTimer); this._savePollTimer = null; }
      if (this._qqSched) this._qqSchedRemove('savePoll');
    },
    cleanupSaveHandle: function () {
      if (this._saveHandle) {
        try { this._saveHandle.destroy(); } catch (e) {}
        this._saveHandle = null;
      }
      this.stopSavePoll();
    },
    stopFileDownloadPoll: function () {
      if (this._fileDlPollTimer) { clearInterval(this._fileDlPollTimer); this._fileDlPollTimer = null; }
      if (this._qqSched) this._qqSchedRemove('fileDl');
    },
    cleanupFileDownload: function () {
      // #region debug-point C:file-download-cleanup
      this.reportDebugEvent('C', 'qqbot.vue:cleanupFileDownload', 'cleanup file download state', {
        fileDownloadKey: this.fileDownloadKey,
        fileDownloadName: this.fileDownloadName,
        fileDownloadProgress: this.fileDownloadProgress,
        hasHandle: !!this._fileDlHandle
      });
      // #endregion
      if (this._fileDlResetTimer) {
        clearTimeout(this._fileDlResetTimer);
        this._fileDlResetTimer = null;
      }
      if (this._fileDlHandle) {
        try { this._fileDlHandle.destroy(); } catch (e) {}
        this._fileDlHandle = null;
      }
      this.stopFileDownloadPoll();
      if (this._fileResolveFallbackTimer) {
        clearTimeout(this._fileResolveFallbackTimer);
        this._fileResolveFallbackTimer = null;
      }
      if (this._fileResolveTimeoutTimer) {
        clearTimeout(this._fileResolveTimeoutTimer);
        this._fileResolveTimeoutTimer = null;
      }
      this._pendingFileResolve = null;
      this._fileResolveTriedFallback = false;
      this.fileDownloadKey = '';
      this.fileDownloadProgress = 0;
      this.fileDownloadName = '';
      this.fileDownloadStatus = '';
      this._fileDlLastLoggedPercent = -1;
    },
    finishFileDownloadFailure: function (reason) {
      var self = this;
      self.stopFileDownloadPoll();
      if (self._fileDlHandle) {
        try { self._fileDlHandle.destroy(); } catch (e) {}
        self._fileDlHandle = null;
      }
      self.fileDownloadStatus = 'failed';
      if (self._fileDlResetTimer) {
        clearTimeout(self._fileDlResetTimer);
        self._fileDlResetTimer = null;
      }
      self._fileDlResetTimer = setTimeout(function () {
        self.cleanupFileDownload();
      }, 1200);
      self.toast(reason || '文件下载失败');
    },
    finishFileDownloadSuccess: function (savePath) {
      var self = this;
      self.stopFileDownloadPoll();
      if (self._fileDlHandle) {
        try { self._fileDlHandle.destroy(); } catch (e) {}
        self._fileDlHandle = null;
      }
      self.fileDownloadStatus = 'done';
      self.fileDownloadProgress = 100;
      if (savePath) self.fileExistsCache[savePath] = true;
      if (self._fileDlResetTimer) {
        clearTimeout(self._fileDlResetTimer);
        self._fileDlResetTimer = null;
      }
      // #region debug-point C:file-download-success
      self.reportDebugEvent('C', 'qqbot.vue:finishFileDownloadSuccess', 'file download finished', {
        savePath: savePath,
        fileDownloadKey: self.fileDownloadKey,
        fileDownloadName: self.fileDownloadName
      });
      // #endregion
      self._fileDlResetTimer = setTimeout(function () {
        self.cleanupFileDownload();
      }, 1200);
      self.toast('文件已保存到 ' + savePath);
    },
    stopAudioDownloadPoll: function () {
      if (this._audioDlPollTimer) { clearInterval(this._audioDlPollTimer); this._audioDlPollTimer = null; }
      if (this._qqSched) this._qqSchedRemove('audioDl');
    },
    cleanupAudioDownload: function () {
      if (this._audioDlHandle) {
        try { this._audioDlHandle.destroy(); } catch (e) {}
        this._audioDlHandle = null;
      }
      this.stopAudioDownloadPoll();
      this.loadingRecordKey = '';
    },
    stopRecordPlayback: function () {
      var video = this.getVideoModule();
      var shouldStop = false;
      // 只在 qqbot 自己正在播放录音时才停全局播放器，
      // 避免退出页面/断开时误停桌面播放器正在播放的音乐（bridge.Video 是全局共享对象）。
      if (this.playingRecordKey) {
        if (video && typeof video.isAudioPlaying === 'function') {
          try { shouldStop = !!video.isAudioPlaying(); } catch (e) { shouldStop = true; }
        } else {
          shouldStop = true;
        }
      }
      if (shouldStop && video && typeof video.stopAudio === 'function') {
        try { video.stopAudio(); } catch (e) {}
      }
      this.playingRecordKey = '';
      this.stopAudioPlaybackWatch();
    },
    getRecordPartKey: function (part) {
      if (!part) return '';
      return String(part.src || '') + '|' + String(part.name || '');
    },
    getFilePartKey: function (part) {
      if (!part) return '';
      return [part.name || '', part.size || 0, part.src || '', part.fileId || ''].join('|');
    },
    isPlayingRecordPart: function (part) {
      return this.getRecordPartKey(part) === this.playingRecordKey;
    },
    isLoadingRecordPart: function (part) {
      return this.getRecordPartKey(part) === this.loadingRecordKey;
    },
    isDownloadingFilePart: function (part) {
      return this.getFilePartKey(part) === this.fileDownloadKey;
    },
    getFileDownloadStatusText: function () {
      if (this.fileDownloadStatus === 'failed') return '下载失败';
      if (this.fileDownloadStatus === 'pending') return '准备下载...';
      if (this.fileDownloadStatus === 'done') return '下载完成 100%';
      return '下载中 ' + this.fileDownloadProgress + '%';
    },
    getFileDownloadActionText: function () {
      if (this.fileDownloadStatus === 'failed') return '失败';
      if (this.fileDownloadStatus === 'done') return '完成';
      return '...';
    },
    getFileSavePath: function (part) {
      if (!part) return '';
      var fileName = this.sanitizeFileName(part.name, '文件' + this.guessFileExt(part.src, '.bin'));
      return QQBOT_DOWNLOAD_DIR + '/' + fileName;
    },
    fileExistsOnDevice: function (path) {
      if (!path) return false;
      if (this.fileExistsCache[path] !== undefined) return this.fileExistsCache[path];
      var r = this.execShell('test -f "' + String(path).replace(/"/g, '\\"') + '" && echo 1 || echo 0');
      var exists = String(r || '').indexOf('1') === 0;
      this.fileExistsCache[path] = exists;
      return exists;
    },
    getFileActionText: function (part) {
      if (!part) return '下载';
      if (this.isDownloadingFilePart(part)) return this.getFileDownloadActionText();
      var savePath = this.getFileSavePath(part);
      if (savePath && this.fileExistsOnDevice(savePath)) return '重下';
      return '下载';
    },
    formatFileMeta: function (part) {
      var meta = [];
      if (part && part.size) meta.push(this.formatFileSize(part.size));
      else meta.push('未知大小');
      if (part && part.src && (String(part.src).indexOf('file://') === 0 || String(part.src).indexOf('/userdisk/') === 0)) {
        meta.push('本地文件');
      }
      return meta.join(' · ');
    },
    getForwardPartKey: function (part) {
      if (!part) return '';
      return String(part.forwardId || '') + '|' + String(part.title || '');
    },
    isLoadingForwardPart: function (part) {
      return this.getForwardPartKey(part) === this.loadingForwardKey;
    },
    decodeXmlText: function (value) {
      var text = String(value || '');
      return text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
    },
    extractXmlAttrValue: function (text, attr) {
      var src = String(text || '');
      var key = String(attr || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!src || !key) return '';
      var re = new RegExp(key + '="([^"]+)"');
      var m = src.match(re);
      return m && m[1] ? this.decodeXmlText(m[1]) : '';
    },
    extractForwardXmlMeta: function (xml) {
      var text = String(xml || '');
      var meta = {
        title: '',
        previewText: '',
        sourceName: '',
        resId: ''
      };
      if (!text) return meta;
      meta.resId = this.extractXmlAttrValue(text, 'm_resid') || this.extractXmlAttrValue(text, 'resid') || '';
      meta.sourceName = this.extractXmlAttrValue(text, 'name') || '';
      var titles = [];
      var titleRe = /<title\b[^>]*>([\s\S]*?)<\/title>/g;
      var tm;
      while ((tm = titleRe.exec(text)) !== null) {
        var line = this.decodeXmlText(String(tm[1] || '').replace(/<[^>]+>/g, '').trim());
        if (line) titles.push(line);
      }
      if (titles.length > 0) meta.title = titles[0];
      if (titles.length > 1) meta.previewText = titles.slice(1, 4).join(' ');
      if (!meta.previewText) {
        var sm = text.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/);
        if (sm && sm[1]) meta.previewText = this.decodeXmlText(String(sm[1]).replace(/<[^>]+>/g, '').trim());
      }
      return meta;
    },
    extractForwardRawMeta: function (packet) {
      var empty = { title: '', previewText: '', sourceName: '', resId: '', fileName: '' };
      var root = packet && typeof packet === 'object' ? packet : null;
      if (!root) return empty;
      var raw = root.raw && typeof root.raw === 'object' ? root.raw : root;
      var elements = Array.isArray(raw.elements) ? raw.elements : [];
      for (var i = 0; i < elements.length; i++) {
        var item = elements[i] || {};
        var mf = item.multiForwardMsgElement || item.forwardMsgElement || item.structLongMsgElement || null;
        if (!mf) continue;
        var meta = this.extractForwardXmlMeta(mf.xmlContent || '');
        return {
          title: meta.title || '',
          previewText: meta.previewText || '',
          sourceName: meta.sourceName || '',
          resId: String(mf.resId || mf.resid || meta.resId || ''),
          fileName: String(mf.fileName || mf.filename || '')
        };
      }
      return empty;
    },
    createForwardPart: function (data, packet) {
      var parts = normalizeMessageParts([{ type: 'forward', data: data || {} }], packet || null);
      return parts[0] || { type: 'text', text: '[转发记录解析失败]' };
    },
    getForwardSummaryText: function (part) {
      if (!part) return '点击查看聊天记录';
      var preview = String(part.previewText || '').trim();
      if (preview) return preview;
      return '点击查看聊天记录';
    },
    normalizeForwardMessageTime: function (value) {
      var n = parseInt(value, 10);
      if (isNaN(n) || n <= 0) return '';
      if (n > 9999999999) n = Math.floor(n / 1000);
      return this.fmtMessageDate(n) + ' ' + this.fmtTime(n);
    },
    normalizeForwardItem: function (item, index) {
      var result = normalizeForwardResponse([item]);
      var normalized = result.items[0] || { msgId: null, senderName: '', senderId: '', text: '[消息解析失败]', parts: [{ type: 'text', text: '[消息解析失败]' }], time: 0 };
      normalized.timeText = this.normalizeForwardMessageTime(normalized.time);
      normalized.previewText = normalized.text || '[消息]';
      normalized.index = index;
      return normalized;
    },
    normalizeForwardItems: function (data) {
      var result = normalizeForwardResponse(data);
      for (var i = 0; i < result.items.length; i++) {
        result.items[i].timeText = this.normalizeForwardMessageTime(result.items[i].time);
        result.items[i].previewText = result.items[i].text || '[消息]';
        result.items[i].index = i;
      }
      return result.items;
    },
    handleForwardResult: function (packet) {
      if (!packet) return;
      if (!this._pendingForwardEcho || String(packet.echo || '') !== String(this._pendingForwardEcho)) return;
      if (this._forwardTimeoutTimer) {
        clearTimeout(this._forwardTimeoutTimer);
        this._forwardTimeoutTimer = null;
      }
      var ok = isOneBotSuccess(packet);
      var parsed = ok ? normalizeForwardResponse(packet.data) : { valid: false, path: 'none', inputCount: 0, filteredCount: 0, items: [] };
      this.recordQQPayload('response', 'forward', {
        status: packet.status,
        code: packet.retcode !== undefined ? packet.retcode : packet.code,
        error: ok ? '' : (isOneBotParameterError(packet) ? 'parameter' : 'business'),
        path: parsed.path,
        input: parsed.inputCount,
        output: parsed.items.length,
        filtered: parsed.filteredCount,
        retry: Object.keys(this._forwardAttemptKeys || {}).length - 1,
        elapsed: Date.now() - this._forwardStartedAt
      });
      if (!ok && isOneBotParameterError(packet) && this._pendingForwardParam === 'message_id') {
        if (this.sendForwardAttempt(this._pendingForwardId, 'id')) return;
      }
      if ((!ok || !parsed.valid || parsed.items.length === 0) && this._pendingForwardAltId && String(this._pendingForwardAltId) !== String(this._pendingForwardId)) {
        var alt = this._pendingForwardAltId;
        this._pendingForwardAltId = '';
        if (this.sendForwardAttempt(alt, 'message_id')) return;
      }
      this._pendingForwardEcho = '';
      this.forwardPreviewLoading = false;
      this.loadingForwardKey = '';
      if (!ok) {
        this.forwardPreviewItems = [];
        var code = packet.retcode !== undefined ? packet.retcode : packet.code;
        this.forwardPreviewError = '获取转发聊天记录失败' + (code !== undefined ? '（状态 ' + code + '）' : '');
        return;
      }
      if (!parsed.valid) {
        this.forwardPreviewItems = [];
        this.forwardPreviewError = '转发聊天记录结构暂不支持';
        return;
      }
      for (var i = 0; i < parsed.items.length; i++) {
        parsed.items[i].timeText = this.normalizeForwardMessageTime(parsed.items[i].time);
        parsed.items[i].previewText = parsed.items[i].text || '[消息]';
        parsed.items[i].index = i;
      }
      this.forwardPreviewItems = parsed.items;
      this.forwardPreviewError = parsed.items.length ? '' : '当前转发聊天记录为空';
    },
    sendForwardAttempt: function (forwardId, paramName) {
      var id = String(forwardId || '');
      var param = paramName === 'id' ? 'id' : 'message_id';
      if (!id || !this.forwardPreviewVisible) return false;
      var attemptKey = param + '\u0001' + id;
      if (this._forwardAttemptKeys[attemptKey]) return false;
      this._forwardAttemptKeys[attemptKey] = true;
      var generation = this._forwardGeneration;
      var echo = 'forward_msgs_' + generation + '_' + (++this.echoCounter);
      this._pendingForwardEcho = echo;
      this._pendingForwardId = id;
      this._pendingForwardParam = param;
      var params = {};
      params[param] = id;
      this.wsSend({ action: 'get_forward_msg', params: params, echo: echo });
      var self = this;
      if (this._forwardTimeoutTimer) clearTimeout(this._forwardTimeoutTimer);
      this._forwardTimeoutTimer = setTimeout(function () {
        if (self._forwardGeneration !== generation || self._pendingForwardEcho !== echo) return;
        self._forwardTimeoutTimer = null;
        self._pendingForwardEcho = '';
        self.forwardPreviewLoading = false;
        self.loadingForwardKey = '';
        self.forwardPreviewItems = [];
        self.forwardPreviewError = '获取转发聊天记录超时';
        self.recordQQPayload('timeout', 'forward', {
          error: 'timeout', retry: Object.keys(self._forwardAttemptKeys || {}).length - 1,
          elapsed: Date.now() - self._forwardStartedAt
        });
      }, 10000);
      return true;
    },
    cancelForwardRequest: function () {
      this._forwardGeneration += 1;
      if (this._forwardTimeoutTimer) clearTimeout(this._forwardTimeoutTimer);
      this._forwardTimeoutTimer = null;
      this._pendingForwardEcho = '';
      this._pendingForwardId = '';
      this._pendingForwardAltId = '';
      this._pendingForwardParam = 'message_id';
      this._forwardAttemptKeys = {};
    },
    openForwardViewer: function (part) {
      if (!part || !part.forwardId) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      this.cancelForwardRequest();
      this.forwardPreviewVisible = true;
      this.forwardPreviewLoading = true;
      this.forwardPreviewError = '';
      this.forwardPreviewItems = [];
      this.forwardPreviewTitle = part.title || '转发聊天记录';
      this.loadingForwardKey = this.getForwardPartKey(part);
      this._pendingForwardAltId = part.altForwardId || '';
      this._forwardStartedAt = Date.now();
      this.sendForwardAttempt(part.forwardId, 'message_id');
    },
    closeForwardPreview: function () {
      this.cancelForwardRequest();
      this.forwardPreviewVisible = false;
      this.forwardPreviewLoading = false;
      this.forwardPreviewError = '';
      this.forwardPreviewItems = [];
      this.forwardPreviewTitle = '';
      this.loadingForwardKey = '';
    },
    getForwardItemReplyParts: function (item) {
      var parts = item && Array.isArray(item.parts) ? item.parts : [];
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (parts[i] && parts[i].type === 'reply') out.push(parts[i]);
      }
      return out;
    },
    getForwardItemBodyParts: function (item) {
      var parts = item && Array.isArray(item.parts) ? item.parts : [];
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i] || parts[i].type === 'reply') continue;
        out.push(parts[i]);
      }
      return out;
    },
    findForwardMessageById: function (replyId) {
      var targetId = String(replyId || '');
      if (!targetId) return null;
      for (var i = this.forwardPreviewItems.length - 1; i >= 0; i--) {
        var item = this.forwardPreviewItems[i];
        if (item && String(item.msgId || '') === targetId) return item;
      }
      return null;
    },
    resolveForwardReplyFullText: function (p) {
      if (!p) return '回复消息';
      var original = this.findForwardMessageById(p.id);
      if (original) {
        var sender = original.senderName || original.senderId || '用户';
        return sender + ':\n' + this.getReplyMessageContent(original);
      }
      if (p.text) return String(p.text);
      return '回复消息';
    },
    getForwardReplyText: function (p) {
      var full = this.resolveForwardReplyFullText(p);
      return String(full || '').replace(/\r?\n/g, ' ');
    },
    openForwardReplyPreview: function (p) {
      this.replyPreviewText = this.resolveForwardReplyFullText(p);
      this.replyPreviewVisible = true;
    },
    createRecordPart: function (data) {
      var raw = data && typeof data === 'object' ? data : {};
      var src = raw.url || raw.file || raw.path || raw.record || raw.audio || raw.src || '';
      var duration = raw.duration_ms;
      if (duration === undefined || duration === null || duration === '') duration = raw.durationMs;
      if (duration === undefined || duration === null || duration === '') duration = raw.length;
      if (duration === undefined || duration === null || duration === '') duration = raw.time;
      duration = this.parseSizeValue(duration);
      if (duration > 0 && duration < 1000) duration = duration * 1000;
      var name = raw.name || raw.title || '语音消息';
      if (!src) return { type: 'text', text: '[语音]' };
      return {
        type: 'record',
        src: this.cleanMediaUrl(src),
        durationMs: duration,
        name: String(name || '语音消息')
      };
    },
    pickDownloadUrl: function (candidates) {
      // NapCat/后端可能把直链放在 url/downloadUrl 等不同字段；容器内路径(file://、/app/...)
      // 设备无法直接访问，所以 http(s) 直链必须优先于本地路径字段。
      var httpVal = '';
      var base64Val = '';
      var fallback = '';
      var i;
      for (i = 0; i < candidates.length; i++) {
        var v = this.cleanMediaUrl(candidates[i]);
        if (!v) continue;
        if (!fallback) fallback = v;
        if (v.indexOf('http://') === 0 || v.indexOf('https://') === 0) {
          if (!httpVal) httpVal = v;
        } else if (v.indexOf('base64://') === 0) {
          if (!base64Val) base64Val = v;
        }
      }
      return httpVal || base64Val || fallback;
    },
    createFilePart: function (data, packet) {
      var raw = data && typeof data === 'object' ? data : {};
      var src = this.pickDownloadUrl([raw.url, raw.download_url, raw.downloadUrl, raw.file_url, raw.fileUrl, raw.file, raw.path, raw.src]);
      // 文件名优先取消息自带的 file（真实文件名），群文件事件 url 的 fname= 常为空、从 url 提取不到名称
      var name = raw.name || raw.file_name || raw.fileName || raw.filename || this.getPathBaseName(raw.file || raw.path || src) || '文件';
      var size = raw.size;
      if (size === undefined || size === null || size === '') size = raw.file_size;
      if (size === undefined || size === null || size === '') size = raw.fileSize;
      if (size === undefined || size === null || size === '') size = raw.filesize;
      // NapCat 文件事件通常只有 file_id（+ file 文件名），无 url 直链；
      // 保存 file_id/群号/QQ号/busid，下载时可用 get_group_file_url / get_private_file_url / get_file 换取 CDN 直链。
      var fileId = raw.file_id || raw.fileId || '';
      var busid = raw.busid !== undefined && raw.busid !== null ? String(raw.busid) : '';
      var groupId = '';
      var userId = '';
      if (packet && typeof packet === 'object') {
        if (packet.group_id !== undefined && packet.group_id !== null) groupId = String(packet.group_id);
        var uid = packet.user_id !== undefined && packet.user_id !== null ? String(packet.user_id) : '';
        // 私聊中 bot 自己发送的消息：对端在 target_id，而非 user_id(self)
        if (packet.target_id !== undefined && packet.target_id !== null && String(packet.target_id) !== '' && uid === String(packet.self_id || '')) {
          uid = String(packet.target_id);
        }
        userId = uid;
      }
      return {
        type: 'file',
        src: this.cleanMediaUrl(src),
        name: this.sanitizeFileName(name, '文件'),
        size: this.parseSizeValue(size),
        fileId: fileId,
        busid: busid,
        groupId: groupId,
        userId: userId
      };
    },
    startFileDownloadPoll: function (savePath) {
      var self = this;
      self.stopFileDownloadPoll();
      self._fileDlLastUiAt = 0;
      // 统一调度器：文件下载期间也只有一条宿主定时器在跑
      self._qqSchedAdd('fileDl', 200, function () {
        if (!self._fileDlHandle) {
          self.finishFileDownloadFailure('文件下载失败');
          return;
        }
        var done = false;
        var hasErr = false;
        var errorMessage = '';
        try {
          var events = self._fileDlHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var e = events[i] || {};
            if (e.type === 'progress') {
              if (e.total > 0) {
                self.fileDownloadStatus = 'running';
                var pct = Math.round((e.downloaded / e.total) * 100);
                // UI 节流：fileDownloadProgress 被消息列表模板引用，每次写都会
                // 触发整列表重渲染；下载期间按 >=300ms 间隔更新（0/100 直通），
                // 避免每个进度事件（200ms 轮询批量到达）都重渲染 50 条消息。
                var nowMs = Date.now();
                if (pct !== self.fileDownloadProgress && (pct === 0 || pct === 100 || !self._fileDlLastUiAt || nowMs - self._fileDlLastUiAt >= 300)) {
                  self._fileDlLastUiAt = nowMs;
                  self.fileDownloadProgress = pct;
                }
              }
              if (self.fileDownloadProgress !== self._fileDlLastLoggedPercent && (self.fileDownloadProgress === 0 || self.fileDownloadProgress === 100 || self.fileDownloadProgress % 25 === 0)) {
                self._fileDlLastLoggedPercent = self.fileDownloadProgress;
                // #region debug-point C:file-download-progress
                self.reportDebugEvent('C', 'qqbot.vue:startFileDownloadPoll', 'file download progress', {
                  savePath: savePath,
                  progress: self.fileDownloadProgress,
                  downloaded: e.downloaded,
                  total: e.total
                });
                // #endregion
              }
            } else if (e.type === 'done') {
              done = true;
              // #region debug-point C:file-download-done-event
              self.reportDebugEvent('C', 'qqbot.vue:startFileDownloadPoll', 'file download done event', {
                savePath: savePath,
                progress: self.fileDownloadProgress
              });
              // #endregion
            } else if (e.type === 'error') {
              done = true;
              hasErr = true;
              errorMessage = String(e.error || e.message || '');
              // #region debug-point D:file-download-error-event
              self.reportDebugEvent('D', 'qqbot.vue:startFileDownloadPoll', 'file download error event', {
                savePath: savePath,
                progress: self.fileDownloadProgress,
                error: errorMessage
              });
              // #endregion
            }
          }
          if (self._fileDlHandle.isFinished && self._fileDlHandle.isFinished()) done = true;
        } catch (e2) {
          done = true;
          hasErr = true;
          errorMessage = String((e2 && e2.message) || e2 || '');
          // #region debug-point D:file-download-poll-exception
          self.reportDebugEvent('D', 'qqbot.vue:startFileDownloadPoll', 'file download poll exception', {
            savePath: savePath,
            error: errorMessage
          });
          // #endregion
        }
        if (!done) return;
        if (hasErr) {
          self.finishFileDownloadFailure(errorMessage ? ('文件下载失败: ' + errorMessage) : '文件下载失败');
          return;
        }
        self.finishFileDownloadSuccess(savePath);
      });
    },
    downloadFilePart: function (part) {
      if (!part || (!part.src && !part.fileId)) {
        this.toast('这个文件暂时无法下载');
        return;
      }
      var key = this.getFilePartKey(part);
      if (this.fileDownloadKey && this.fileDownloadKey === key) return;
      this.ensureDir('/userdisk/Favorite');
      this.ensureDir(QQBOT_DOWNLOAD_DIR);
      var fileName = this.sanitizeFileName(part.name, '文件' + this.guessFileExt(part.src, '.bin'));
      var savePath = QQBOT_DOWNLOAD_DIR + '/' + fileName;
      var src = String(part.src || '');
      // #region debug-point D:file-download-start
      this.reportDebugEvent('D', 'qqbot.vue:downloadFilePart', 'start file download', {
        src: src,
        savePath: savePath,
        fileName: fileName,
        fileId: part.fileId,
        groupId: part.groupId,
        userId: part.userId,
        isLocalFile: src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0
      });
      // #endregion
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        var realPath = this.stripFilePrefix(src);
        if (realPath === savePath) {
          this.toast('文件已在目标目录');
          return;
        }
        this.execShell('cp -f "' + realPath + '" "' + savePath + '"');
        this.fileDownloadKey = key;
        this.fileDownloadName = fileName;
        this.fileDownloadProgress = 100;
        this.finishFileDownloadSuccess(savePath);
        return;
      }
      // http(s)/base64 直链：直接下载
      if (src.indexOf('http://') === 0 || src.indexOf('https://') === 0 || src.indexOf('base64://') === 0) {
        this.startFetchFileDownload(src, savePath, key, fileName);
        return;
      }
      // 仅有 file_id（NapCat 容器内文件，事件无 url 直链）：先换取 CDN 直链再下载
      if (part.fileId) {
        this.resolveFileDirectUrl(part, savePath, key, fileName);
        return;
      }
      this.toast('这个文件暂时无法下载');
    },
    startFetchFileDownload: function (src, savePath, key, fileName) {
      if (!this.Fetch || !this.Fetch.downloadFile) {
        this.toast('当前环境不支持下载文件');
        return;
      }
      this.cleanupFileDownload();
      this.fileDownloadKey = key;
      this.fileDownloadName = fileName;
      this.fileDownloadStatus = 'pending';
      this.fileDownloadProgress = 0;
      try {
        this._fileDlHandle = this.Fetch.downloadFile(this.normalizeDownloadUrl(src), savePath, { timeout: 600 });
      } catch (e) {
        // #region debug-point D:file-download-create-exception
        this.reportDebugEvent('D', 'qqbot.vue:startFetchFileDownload', 'create download handle failed', {
          src: src,
          savePath: savePath,
          error: String((e && e.message) || e || '')
        });
        // #endregion
        this.finishFileDownloadFailure('文件下载失败');
        return;
      }
      this.startFileDownloadPoll(savePath);
    },
    resolveFileDirectUrl: function (part, savePath, key, fileName) {
      var self = this;
      if (!this.wsConnected) {
        this.toast('未连接 WebSocket，无法获取文件直链');
        return;
      }
      this.cleanupFileDownload();
      this.fileDownloadKey = key;
      this.fileDownloadName = fileName;
      this.fileDownloadStatus = 'pending';
      this.fileDownloadProgress = 0;
      this._pendingFileResolve = { savePath: savePath, key: key, fileName: fileName, fileId: part.fileId };
      this._fileResolveTriedFallback = false;
      this._fileResolveSeq = (this._fileResolveSeq || 0) + 1;
      var echo = 'file_url_' + this._fileResolveSeq + '_' + Date.now();
      // #region debug-point D:file-resolve-url-request
      this.reportDebugEvent('D', 'qqbot.vue:resolveFileDirectUrl', 'request file CDN url', {
        fileId: part.fileId,
        groupId: part.groupId,
        userId: part.userId,
        busid: part.busid,
        savePath: savePath
      });
      // #endregion
      if (part.groupId) {
        this.wsSend({ action: 'get_group_file_url', params: { group_id: String(part.groupId), file_id: part.fileId, busid: Number(part.busid || 0) }, echo: echo });
      } else {
        this.wsSend({ action: 'get_private_file_url', params: { user_id: String(part.userId || ''), file_id: part.fileId }, echo: echo });
      }
      // 主接口超时后兜底 get_file
      if (this._fileResolveFallbackTimer) { clearTimeout(this._fileResolveFallbackTimer); this._fileResolveFallbackTimer = null; }
      this._fileResolveFallbackTimer = setTimeout(function () {
        if (!self._pendingFileResolve || self._fileResolveTriedFallback) return;
        self._fileResolveTriedFallback = true;
        self.wsSend({ action: 'get_file', params: { file_id: self._pendingFileResolve.fileId }, echo: 'file_url_fb_' + Date.now() });
      }, 8000);
      // 总超时
      if (this._fileResolveTimeoutTimer) { clearTimeout(this._fileResolveTimeoutTimer); this._fileResolveTimeoutTimer = null; }
      this._fileResolveTimeoutTimer = setTimeout(function () {
        if (!self._pendingFileResolve) return;
        self._pendingFileResolve = null;
        self.finishFileDownloadFailure('获取文件直链超时');
      }, 25000);
    },
    handleFileUrlResult: function (data) {
      var pending = this._pendingFileResolve;
      if (!pending) return;
      var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
      if (data.retcode !== undefined && data.retcode !== 0) ok = false;
      var url = '';
      if (ok && data.data) {
        // 严格只接受 http(s) 直链：get_file 对群文件返回的 url 是容器内路径(/app/...)，设备无法访问，不能当作下载地址
        var u0 = data.data.url || data.data.download_url || data.data.file_url || data.data.fileUrl || '';
        u0 = this.cleanMediaUrl(u0);
        if (u0.indexOf('http://') === 0 || u0.indexOf('https://') === 0) url = u0;
      }
      if (url) {
        this._pendingFileResolve = null;
        if (this._fileResolveFallbackTimer) { clearTimeout(this._fileResolveFallbackTimer); this._fileResolveFallbackTimer = null; }
        if (this._fileResolveTimeoutTimer) { clearTimeout(this._fileResolveTimeoutTimer); this._fileResolveTimeoutTimer = null; }
        this.startFetchFileDownload(url, pending.savePath, pending.key, pending.fileName);
        return;
      }
      if (this._fileResolveTriedFallback) {
        this._pendingFileResolve = null;
        if (this._fileResolveTimeoutTimer) { clearTimeout(this._fileResolveTimeoutTimer); this._fileResolveTimeoutTimer = null; }
        this.finishFileDownloadFailure('获取文件直链失败');
        return;
      }
      // 主接口无直链/失败 → 用 get_file 兜底
      this._fileResolveTriedFallback = true;
      this.wsSend({ action: 'get_file', params: { file_id: pending.fileId }, echo: 'file_url_fb_' + Date.now() });
    },
    playAudioPath: function (path, partKey) {
      var video = this.getVideoModule();
      if (!video || typeof video.playAudio !== 'function') {
        this.toast('播放模块不可用');
        return;
      }
      this.stopRecordPlayback();
      try {
        video.playAudio(path);
      } catch (e) {
        this.toast(e && e.message ? e.message : '语音播放失败');
        return;
      }
      this.playingRecordKey = partKey;
      this.loadingRecordKey = '';
      this.startAudioPlaybackWatch();
    },
    startAudioDownloadPoll: function (savePath, partKey) {
      var self = this;
      self.stopAudioDownloadPoll();
      self._qqSchedAdd('audioDl', 200, function () {
        if (!self._audioDlHandle) {
          self.cleanupAudioDownload();
          return;
        }
        var done = false;
        var hasErr = false;
        try {
          var events = self._audioDlHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var e = events[i] || {};
            if (e.type === 'done') done = true;
            else if (e.type === 'error') {
              done = true;
              hasErr = true;
            }
          }
          if (self._audioDlHandle.isFinished && self._audioDlHandle.isFinished()) done = true;
        } catch (e2) {
          done = true;
          hasErr = true;
        }
        if (!done) return;
        self.cleanupAudioDownload();
        if (hasErr) {
          self.toast('语音下载失败');
          return;
        }
        self.playAudioPath(savePath, partKey);
      });
    },
    toggleRecordPartPlayback: function (part) {
      if (!part || !part.src) {
        this.toast('这个语音暂时无法播放');
        return;
      }
      var key = this.getRecordPartKey(part);
      if (this.playingRecordKey === key) {
        this.stopRecordPlayback();
        return;
      }
      var src = String(part.src || '');
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        this.playAudioPath(this.stripFilePrefix(src), key);
        return;
      }
      if (!this.Fetch || !this.Fetch.downloadFile) {
        this.toast('当前环境不支持语音播放');
        return;
      }
      this.ensureDir(QQBOT_AUDIO_CACHE_DIR);
      this.cleanupAudioDownload();
      this.loadingRecordKey = key;
      var ext = this.guessFileExt(src, '.amr');
      var ts = this.getTimestampParts();
      var savePath = QQBOT_AUDIO_CACHE_DIR + '/VOICE_' + ts.date + '_' + ts.time + '_' + ts.ms + ext;
      try {
        this._audioDlHandle = this.Fetch.downloadFile(this.normalizeDownloadUrl(src), savePath, { timeout: 120 });
      } catch (e) {
        this.cleanupAudioDownload();
        this.toast('语音下载失败');
        return;
      }
      this.startAudioDownloadPoll(savePath, key);
    },
    saveViewerImage: function () {
      var self = this;
      if (self._savingViewerImage) return;
      var src = String(self.viewerImageUrl || '').trim();
      if (!src) return;
      if (src.indexOf('data:') === 0) { self.toast('该图片格式不支持保存'); return; }

      self._savingViewerImage = true;
      self.ensureAlbumDir();
      self.cleanupSaveHandle();

      var ts = self.getTimestampParts();
      var ext = self.guessImageExt(src);
      var fileName = 'IMG_' + ts.date + '_' + ts.time + '_' + ts.ms + '_QQBOT' + ext;
      var savePath = ALBUM_DIR + '/' + fileName;

      // 本地文件复制
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        var realPath = self.stripFilePrefix(src);
        // 大图渲染用的是降采样显示副本（<名>.orig.<ext> 才是原图）：保存到相册优先给原图，
        // 避免"保存下来变成 936 宽"（2026-09-24 大图卡顿修复）。
        var origSibling = mediaOriginalSiblingPath(realPath);
        if (origSibling && origSibling !== realPath
          && typeof self.fileExistsOnDevice === 'function' && self.fileExistsOnDevice(origSibling)) {
          realPath = origSibling;
        }
        if (realPath.indexOf(ALBUM_DIR + '/') === 0) {
          self.toast('已在相册中');
          self._savingViewerImage = false;
          return;
        }
        self.execShell('cp -f "' + realPath + '" "' + savePath + '"');
        self.toast('已保存到相册');
        self._savingViewerImage = false;
        return;
      }

      // 网络图片下载
      var url = self.normalizeDownloadUrl(src);
      if (!self.Fetch || !self.Fetch.downloadFile) {
        self.toast('不支持下载');
        self._savingViewerImage = false;
        return;
      }

      self.toast('正在保存...');

      try {
        // ★ 修复1：去掉 followRedirects，与 Bilibili 页面保持一致
        self._saveHandle = self.Fetch.downloadFile(url, savePath, { timeout: 60 });
      } catch (e) {
        self.toast('下载失败: ' + (e.message || ''));
        self._savingViewerImage = false;
        return;
      }

      // ★ 修复2：完全参照 Bilibili 的 poll 模式（定时器走页面统一调度器）
      self._qqSchedAdd('savePoll', 200, function () {
        if (!self._saveHandle) {
          self.stopSavePoll();
          self._savingViewerImage = false;
          return;
        }

        var isDone = false;
        var isError = false;

        // poll 事件
        try {
          var events = self._saveHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') { isDone = true; }
            if (ev.type === 'error') { isError = true; }
          }
        } catch (e) {}

        // ★ 修复3：兜底 isFinished 检查（与 Bilibili 一致）
        if (!isDone && !isError) {
          try {
            if (self._saveHandle.isFinished && self._saveHandle.isFinished()) {
              isDone = true;
            }
          } catch (e) {}
        }

        if (isDone) {
          self.cleanupSaveHandle();
          self.toast('已保存到相册');
          self._savingViewerImage = false;
        } else if (isError) {
          self.cleanupSaveHandle();
          self.toast('保存失败');
          self._savingViewerImage = false;
        }
      });
    },

    // 相册选图走 LoliAPP 跨应用 API（本应用相册页 v1.21.24 起已删）
    openGallery: function() {
      var self = this;
      if (!this.currentChat) return;

      var now = Date.now();
      if (this._lastGalleryClick && (now - this._lastGalleryClick < 1500)) return;
      this._lastGalleryClick = now;

      openGallery('falcon://8001687764241341/apps/qqbot').then(function(path) {
        if (path) self.uploadImageToPending(path);
      });
    },
    loadCachedCustomFaceList: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_custom_face_list');
        var parsed = normalizeCustomFaceResponse(saved);
        if (parsed.valid && parsed.items.length > 0) {
          this.memeList = parsed.items;
        }
      } catch (e) {}
    },
    saveCustomFaceList: function (list) {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('ob_custom_face_list', Array.isArray(list) ? list : []); } catch (e) {}
    },
    normalizeCustomFaceItem: function (item, index) {
      var parsed = normalizeCustomFaceResponse([item]);
      return parsed.items[0] || null;
    },
    normalizeCustomFaceList: function (rawData) {
      return normalizeCustomFaceResponse(rawData).items;
    },
    handleCustomFaceListResult: function (packet) {
      if (!packet) return;
      if (!this._pendingCustomFaceEcho || String(packet.echo || '') !== String(this._pendingCustomFaceEcho)) return;
      if (this._customFaceTimeoutTimer) clearTimeout(this._customFaceTimeoutTimer);
      this._customFaceTimeoutTimer = null;
      this._pendingCustomFaceEcho = '';
      this.memePickerLoading = false;

      var ok = isOneBotSuccess(packet);
      var parsed = ok ? normalizeCustomFaceResponse(packet.data) : { valid: false, path: 'none', inputCount: 0, filteredCount: 0, items: [] };
      this.recordQQPayload('response', 'custom_face', {
        status: packet.status,
        code: packet.retcode !== undefined ? packet.retcode : packet.code,
        error: ok ? '' : 'business',
        path: parsed.path,
        input: parsed.inputCount,
        output: parsed.items.length,
        filtered: parsed.filteredCount,
        elapsed: Date.now() - this._customFaceStartedAt
      });
      if (ok && parsed.valid && parsed.items.length > 0) {
        this.memeList = parsed.items;
        this.memePickerError = '';
        this.saveCustomFaceList(parsed.items);
        return;
      }
      if (!ok) {
        this.memePickerError = '收藏表情刷新失败，请重试';
      } else if (!parsed.valid || parsed.inputCount > 0) {
        this.memePickerError = '收藏表情返回结构暂不支持';
      } else {
        this.memeList = [];
        this.saveCustomFaceList([]);
        this.memePickerError = '当前账号没有可用的收藏表情';
      }
    },
    createCustomFacePreviewSrc: function (raw) {
      if (!raw || typeof raw !== 'object') return '';
      var src = (
        raw.url ||
        raw.image ||
        raw.imageUrl ||
        raw.thumb ||
        raw.thumbUrl ||
        raw.thumbnail ||
        raw.thumbnailUrl ||
        raw.preview ||
        raw.previewUrl ||
        raw.download_url ||
        raw.downloadUrl ||
        raw.path ||
        raw.file ||
        raw.pic ||
        ''
      );
      if (!src && raw.file_info && typeof raw.file_info === 'object') {
        src = raw.file_info.url || raw.file_info.thumb || raw.file_info.preview || '';
      }
      if (!src && raw.img && typeof raw.img === 'object') {
        src = raw.img.url || raw.img.src || '';
      }
      return String(src || '');
    },
    createCustomFaceSummary: function (raw) {
      if (!raw || typeof raw !== 'object') return '表情包';
      return String(
        raw.summary ||
        raw.name ||
        raw.label ||
        raw.face_name ||
        raw.faceName ||
        raw.emoji_name ||
        raw.emojiName ||
        raw.brief ||
        raw.text ||
        '表情包'
      );
    },
    createCustomFaceIds: function (raw) {
      var data = raw && typeof raw === 'object' ? raw : {};
      var packageId = data.emoji_package_id;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.emojiPackageId;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.package_id;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.packageId;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.tab_id;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.tabId;

      var emojiId = data.emoji_id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.emojiId;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.face_id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.faceId;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.emoticon_id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.emoticonId;

      var key = data.key;
      if (key === undefined || key === null || key === '') key = data.download_key;
      if (key === undefined || key === null || key === '') key = data.file_id;
      if (key === undefined || key === null || key === '') key = data.fileId;
      if (key === undefined || key === null || key === '') key = data.file_key;
      if (key === undefined || key === null || key === '') key = data.fileKey;
      if (key === undefined || key === null || key === '') key = data.md5;

      return {
        packageId: packageId,
        emojiId: emojiId,
        key: key
      };
    },
    requestCustomFaceList: function (forceRefresh) {
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.memePickerLoading = false;
        this.memePickerError = '当前未连接';
        this.toast('当前未连接');
        return;
      }
      if (!forceRefresh && this.memeList.length > 0) {
        this.memePickerError = '';
      }
      this.memePickerLoading = true;
      this.memePickerError = '';
      this.cancelCustomFaceRequest();
      this.memePickerLoading = true;
      var generation = this._customFaceGeneration;
      var echo = 'custom_faces_' + generation + '_' + (++this.echoCounter);
      this._pendingCustomFaceEcho = echo;
      this._customFaceStartedAt = Date.now();
      this.wsSend({
        action: 'fetch_custom_face',
        params: { count: 150 },
        echo: echo
      });
      var self = this;
      this._customFaceTimeoutTimer = setTimeout(function () {
        if (self._customFaceGeneration !== generation || self._pendingCustomFaceEcho !== echo) return;
        self._customFaceTimeoutTimer = null;
        self._pendingCustomFaceEcho = '';
        self.memePickerLoading = false;
        self.memePickerError = '收藏表情刷新超时，请重试';
        self.recordQQPayload('timeout', 'custom_face', { error: 'timeout', elapsed: Date.now() - self._customFaceStartedAt });
      }, 10000);
    },
    openMemePicker: function () {
      if (!this.currentChat) return;
      if (this.memeList.length === 0) this.loadCachedCustomFaceList();
      this.showMemePicker = true;
      this.requestCustomFaceList(false);
    },
    refreshMemePicker: function () {
      this.requestCustomFaceList(true);
    },
    closeMemePicker: function () {
      this.cancelCustomFaceRequest();
      this.showMemePicker = false;
      this.memePickerLoading = false;
    },
    cancelCustomFaceRequest: function () {
      this._customFaceGeneration += 1;
      if (this._customFaceTimeoutTimer) clearTimeout(this._customFaceTimeoutTimer);
      this._customFaceTimeoutTimer = null;
      this._pendingCustomFaceEcho = '';
    },
    buildCustomFaceMessageSegment: function (meme) {
      return buildCustomFaceSendSegment(meme);
    },
    sendMeme: function (meme) {
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      var segment = this.buildCustomFaceMessageSegment(meme);
      if (!segment) {
        this.toast('这个表情缺少必要字段，暂时不能发送');
        return;
      }
      this.showMemePicker = false;
      this.memePickerError = '';
      this._pendingMemeSendEcho = this.doSend([segment]) || '';
    },

    // 系统表情（经典 face 段）直发
    classicFaceEmoji: function (id) {
      return qqFaceEmoji(id) || '😀';
    },
    sendFace: function (face) {
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      this.showMemePicker = false;
      this.doSend([{ type: 'face', data: { id: face.id } }]);
    },

    uploadImageToPending: function(localPath) {
      var self = this;
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;

      // 路径查重，避免重复添加
      var fullPath = 'file://' + path;
      for (var i = 0; i < self.pendingImages.length; i++) {
        if (self.pendingImages[i] === fullPath || self.pendingImages[i].indexOf(path) > -1) {
          return;
        }
      }

      if (this.shell && this.shell.exec) {
        try {
          var cmd = 'base64 -w 0 "' + path + '"';
          var r = this.shell.exec(cmd);
          var base64Data = '';
          if (r && typeof r === 'object' && typeof r.output === 'string') {
            base64Data = r.output.trim();
          } else if (r && typeof r === 'string') {
            base64Data = r.trim();
          }
          if (base64Data && base64Data.length > 0) {
            var ext = path.split('.').pop().toLowerCase();
            var mime = 'image/jpeg';
            if (ext === 'png') mime = 'image/png';
            else if (ext === 'gif') mime = 'image/gif';
            else if (ext === 'webp') mime = 'image/webp';
            var base64Url = 'data:' + mime + ';base64,' + base64Data;
            self.pendingImages.push(base64Url);
            return;
          }
        } catch(e) {}
      }
      self.pendingImages.push('file://' + path);
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },
    recallImageMessage: function(m) {
      if (!this.isOnlyImage(m)) return;
      this.selectedMsg = m;
      this.recallSelectedMessage();
    },
    canRecallMessage: function(msg) {
      return !!(msg && msg.isSelf && msg.msgId && !msg.isRecalled);
    },
    recallSelectedMessage: function() {
      if (!this.currentChat || !this.selectedMsg) return;
      if (!this.canRecallMessage(this.selectedMsg)) {
        this.toast('仅支持撤回自己已发送且已有消息 ID 的消息');
        return;
      }
      if (!this.wsConnected && !this.backgroundMode) {
        this.toast('当前未连接');
        return;
      }

      var msgId = String(this.selectedMsg.msgId || '');
      var payload = {
        action: 'delete_msg',
        params: { message_id: msgId },
        echo: 'delete_' + (++this.echoCounter)
      };
      this.wsSend(payload);
      this.markMessageRecalled(this.currentChat.type, this.currentChat.id, msgId);
      this.toast('已撤回');
      this.selectedMsg = null;
    },

    handleSendClick: function() {
      if (this.pendingImages && this.pendingImages.length > 0) {
        // 如果有选中的图片，直接发送图片（不弹出键盘）
        this.sendWithImages('');
      } else {
        // 否则正常弹出键盘
        this.openInputKB();
      }
    },

    openInputKB: function () {
      if (!this.currentChat) { this.toast('请先选择会话'); return; }

      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0 || self.pendingImages.length > 0) {
          self.sendWithImages(text);
        }
      });
    },

    sendWithImages: function(text) {
      var msg = text || '';
      if (this.pendingImages && this.pendingImages.length > 0) {
        for (var i = 0; i < this.pendingImages.length; i++) {
          var img = this.pendingImages[i];
          var fileVal = img;
          if (img.indexOf('data:') === 0) {
            fileVal = 'base64://' + img.split(',')[1];
          }
          msg += '[CQ:image,file=' + fileVal + ']';
        }
      }
      if (msg) {
        var echo = this.doSend(msg);
        // 本地失败气泡已保留完整内容并可重试；只有根本没建起消息时才留下待发送图。
        if (echo) this.pendingImages = [];
      }
    },

    toggleBackgroundMode: function () {
      var wasBgMode = this.backgroundMode;
      this.backgroundMode = !this.backgroundMode;
      this.saveBackgroundMode();

      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('qqbot_bg_command', {
          action: this.backgroundMode ? 'enable_bg' : 'disable_bg'
        });
      }

      if (this.backgroundMode && !wasBgMode) {
        if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
        // 走调度器后 wsTimer 恒为 null，必须显式摘掉轮询任务，否则后台模式下
        // 还会每 80ms 空跑一次 pollWS。
        if (this._qqSched) this._qqSchedRemove('wsPoll');
        this._wsPollMs = 0;
        this._wsIdleTicks = 0;
        if (this.ws) {
          try { this.ws.close(); } catch(e) {}
          try { this.ws.destroy(); } catch(e) {}
          this.ws = null;
        }
        this._startBgSync();
      } else if (!this.backgroundMode && wasBgMode) {
        this._stopBgSync();
        if (this.wsUrl) {
          var self = this;
          setTimeout(function() { self.connectWS(); }, 300);
        }
      }
    },

    openImageViewer: function (url) {
      if (!url) return;
      // 图片查看器与卡片弹层互斥：先关掉卡片，保证任何时刻 ≤2 个全屏原生层
      this.closeActiveModal();
      this.updateScreenSize();
      this.viewerScale = VIEWER_SCALE_MIN;
      this.viewerImageUrl = url;
      this.viewerVisible = true;
    },

    cleanMediaUrl: function (u) {
      var s = String(u || '');
      s = s.replace(/&amp;/g, '&');
      s = s.replace(/[\r\n]/g, ' ');
      s = s.trim();
      if (!s) return '';
      s = s.replace(/^\s*[`'"]+/, '').replace(/[`'"]+\s*$/, '');
      s = s.trim();
      return s;
    },

    normalizeVideoPath: function (path) {
      var p = this.cleanMediaUrl(path);
      if (!p) return '';
      if (p.indexOf('file://') === 0) p = p.replace(/^file:\/\//, '');
      return p;
    },

    openVideoViewer: function (path) {
      var p = this.normalizeVideoPath(path);
      if (!p) return;
      this._suppressMsgMenuUntil = Date.now() + 500;
      if (typeof $falcon !== 'undefined' && $falcon.navTo) {
        var title = '';
        if (this.currentChat && this.currentChat.name) title = String(this.currentChat.name) + ' 视频';
        $falcon.navTo('tools_video', { path: p, title: title });
        return;
      }
      this.toast('不支持播放视频');
    },

    // ---- 视频（2026-09-20 修 C5）----
    // NapCat 的 video 段 url 是**容器内本地路径**（/app/.config/QQ/...），设备访问不到；
    // 控制面新增的 /api/v1/media/instance-file 会把它转发成 https。
    // 首帧封面用设备自带的 ffmpeg 从下载下来的视频里抽（gallery.vue 同款命令）。
    connectionConfigSafe: function () {
      try { return readConnectionConfig(this.$qqDbase) || null; } catch (e) { return null; }
    },

    videoSourceUrl: function (p) {
      if (!p) return '';
      var raw = String(p.src || '');
      if (/^https?:\/\//i.test(raw) || raw.indexOf('file://') === 0) return raw;
      // 容器内路径 → 控制面 instance-file（图片/视频共用 mediaInstanceFileUrl 一份实现）
      var containerPath = String(p.containerPath || raw || '');
      var cfg = this.connectionConfigSafe();
      if (!cfg || !cfg.baseUrl || !cfg.instanceId || !cfg.deviceToken) return '';
      return mediaInstanceFileUrl(cfg.baseUrl, cfg.instanceId, cfg.deviceToken, containerPath);
    },

    _videoKey: function (m, pi) {
      return String(this._imgKey(m, pi)) + ':v';
    },

    // 真机取证（2026-09-20）：QQ 会把视频首帧存成 PNG，
    //   .../nt_data/Video/<YYYY-MM>/Ori/<md5>.mp4  →  .../nt_data/Video/<YYYY-MM>/Thumb/<md5>_0.png
    // 路径推导在 qq-media.js 里（纯函数，有据可查）。封面直接取这张小图，
    // 不用下载整个视频，也不用在笔上跑 ffmpeg。
    videoThumbSourceUrl: function (p) {
      if (!p) return '';
      var thumbPath = videoThumbPathFromOrigin(String(p.containerPath || ''));
      if (thumbPath) {
        var cfg = this.connectionConfigSafe();
        if (cfg && cfg.baseUrl && cfg.instanceId && cfg.deviceToken) {
          return String(cfg.baseUrl).replace(/\/+$/, '') + '/api/v1/media/instance-file'
            + '?instanceId=' + encodeURIComponent(cfg.instanceId)
            + '&path=' + encodeURIComponent(thumbPath)
            + '&access_token=' + encodeURIComponent(cfg.deviceToken);
        }
      }
      var thumb = String((p && p.thumb) || '');
      if (/^https?:\/\//i.test(thumb)) return thumb;
      return '';
    },

    videoLocalPath: function (m, pi) {
      var key = this._videoKey(m, pi);
      return String((this.videoLocal && this.videoLocal[key]) || '');
    },

    videoThumbSrc: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      var local = String((this.videoThumbLocal && this.videoThumbLocal[key]) || '');
      if (local) return 'file://' + local;
      // 没有现成封面就顺手取一张（只取小图，不下载视频）
      this.ensureVideoCover(p, m, pi);
      return '';
    },

    videoCoverHint: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      if (this.videoThumbBusy && this.videoThumbBusy[key]) return '正在取封面…';
      return '';
    },

    ensureVideoCover: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      if (!this.videoThumbBusy) this.videoThumbBusy = {};
      if (this.videoThumbBusy[key]) return;
      if (this.videoThumbLocal && this.videoThumbLocal[key]) return;
      var url = this.videoThumbSourceUrl(p);
      if (!url) return;
      var self = this;
      if (typeof this.$set === 'function') this.$set(this.videoThumbBusy, key, true);
      else this.videoThumbBusy[key] = true;
      var thumbPath = MEDIA_CACHE_DIR + '/' + mediaCacheFileName(key + '_thumb', '.png', '.png');
      this.fetchToFile(url, thumbPath, function (ok) {
        self._setImgState('videoThumbBusy', key, false);
        if (!ok) { self._syncDiag('video_cover_failed', {}); return; }
        self._setImgState('videoThumbLocal', key, thumbPath);
        self._syncDiag('video_cover_ok', {});
      });
    },

    _videoCachePath: function (key) {
      return MEDIA_CACHE_DIR + '/' + mediaCacheFileName(key, '.mp4', '.mp4');
    },

    // 兜底：确实没有 Thumb 小图、但用户点开过视频（本地已有文件）时，用设备自带
    // ffmpeg 抽首帧当封面（与 gallery.vue 同款命令）。
    _extractVideoCover: function (key, videoPath) {
      var self = this;
      var thumbPath = String(videoPath).replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
      this.execShell('sh -c \'test -s "' + thumbPath + '" || ffmpeg -y -ss 00:00:00 -i "' + videoPath + '" -frames:v 1 -q:v 6 "' + thumbPath + '" >/dev/null 2>&1\'');
      setTimeout(function () {
        var out = String(self._shellExecText('test -s "' + thumbPath + '" && echo yes || echo no') || '').trim();
        if (out === 'yes') self._setImgState('videoThumbLocal', key, thumbPath);
        else self._syncDiag('video_cover_extract_failed', {});
      }, 1500);
    },

    openVideoPart: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      var local = this.videoLocalPath(m, pi);
      if (local) { this.openVideoViewer(local); return; }
      // 已经换到的新地址优先（经控制面转发，不会过期）
      var fresh = String((this.mediaFreshUrl && this.mediaFreshUrl[key]) || '');
      if (fresh) {
        this._suppressMsgMenuUntil = Date.now() + 500;
        this.openVideoViewer(fresh);
        this.refreshVideoUrl(p, m, pi);
        return;
      }
      var url = this.videoSourceUrl(p);
      var self = this;
      // 2026-09-25（主人：「视频和图片都不稳定，经常看不了」）：QQ 直链的 rkey 会过期，
      // 第一次点就用它 → 经常播不出来（第二次才对）。现在对**直链**先用最多 2.5 秒换一次
      // 不过期的地址（get_file 动作链 → 控制面 instance-file 转发）：换到就播新地址，
      // 换不到退回原直链。容器路径本来就不过期，直接播。
      var needsRefresh = !!url && !(p && p.containerPath);
      if (needsRefresh) {
        this.toast('正在取播放地址…');
        this._suppressMsgMenuUntil = Date.now() + 500;
        var settled = false;
        var fallback = setTimeout(function () {
          if (settled) return;
          settled = true;
          self.openVideoViewer(url);
        }, 2500);
        this.refreshMediaUrl(p, 'video', function (freshUrl) {
          if (freshUrl) {
            if (!self.mediaFreshUrl) self.mediaFreshUrl = {};
            if (typeof self.$set === 'function') self.$set(self.mediaFreshUrl, key, freshUrl);
            else self.mediaFreshUrl[key] = freshUrl;
          }
          if (settled) return; // 兜底已经先播了原直链
          settled = true;
          clearTimeout(fallback);
          self.openVideoViewer(freshUrl || url);
        });
        return;
      }
      if (!url) {
        // 一条地址都拼不出来：给出可操作的反馈，并顺手换一次地址（下次点就能用）
        this.toast('这个视频拿不到可播放的地址');
        this.refreshVideoUrl(p, m, pi);
        return;
      }
      // 2026-09-24 主人要求「视频要以秒级速度打开」：**不再先把整包下完再播**。
      // video.vue 的 preparePlaybackPath() 会把非本地路径交给原生 Video.getProxyUrl()
      // 做本地代理，播放器边下边播 —— 20MB 的 mp4 以前要等整包（十几秒甚至几分钟），
      // 现在点开 1 秒级出画面。本地已有缓存时仍优先用本地，避免白耗流量。
      this._suppressMsgMenuUntil = Date.now() + 500;
      this.openVideoViewer(url);
      // 后台再换一次不过期的新地址：这次直链若播不出来/过期，下次点开就用新地址。
      this.refreshVideoUrl(p, m, pi);
    },

    // 视频换新地址（get_file 链）——拿到就记在 mediaFreshUrl[key]，供下一次点开使用
    refreshVideoUrl: function (p, m, pi) {
      var self = this;
      var key = this._videoKey(m, pi);
      if (!p || !p.src && !p.containerPath) return;
      if (this.videoUrlBusy && this.videoUrlBusy[key]) return;
      if (this.mediaFreshUrl && this.mediaFreshUrl[key]) return;
      if (!this.videoUrlBusy) this.videoUrlBusy = {};
      if (typeof this.$set === 'function') this.$set(this.videoUrlBusy, key, true);
      else this.videoUrlBusy[key] = true;
      this.refreshMediaUrl(p, 'video', function (fresh) {
        self._setImgState('videoUrlBusy', key, false);
        if (fresh) {
          if (!self.mediaFreshUrl) self.mediaFreshUrl = {};
          if (typeof self.$set === 'function') self.$set(self.mediaFreshUrl, key, fresh);
          else self.mediaFreshUrl[key] = fresh;
        }
      });
    },

    // 通用「下载到本地文件」，独立于文件下载的界面状态机
    fetchToFile: function (url, savePath, cb) {
      var self = this;
      var done = typeof cb === 'function' ? cb : function () {};
      if (!this.Fetch || typeof this.Fetch.downloadFile !== 'function') { done(false, 'no-fetch'); return; }
      this.ensureDir(MEDIA_CACHE_DIR);
      var handle = null;
      try { handle = this.Fetch.downloadFile(this.normalizeDownloadUrl(url), savePath, { timeout: 300 }); }
      catch (e) { done(false, String((e && e.message) || e)); return; }
      var ticks = 0;
      var pollName = 'fetchFile_' + (this._qqSchedEnsure().seq += 1);
      var stopPoll = function () { self._qqSchedRemove(pollName); };
      this._qqSchedAdd(pollName, 250, function () {
        ticks += 1;
        var finished = false;
        var failed = false;
        try {
          var events = (handle && typeof handle.poll === 'function') ? (handle.poll() || []) : [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') finished = true;
            else if (ev.type === 'error') failed = true;
          }
          if (!handle) failed = true;
        } catch (e) { failed = true; }
        if (!finished && !failed && ticks < 1200) return;
        stopPoll();
        try { if (handle && typeof handle.destroy === 'function') handle.destroy(); } catch (e) {}
        done(finished && !failed, finished ? '' : 'download-failed');
      });
    },
    
    closeImageViewer: function() {
      this.viewerScale = VIEWER_SCALE_MIN;
      this.viewerVisible = false;
      this.viewerImageUrl = '';
    },
    fmtMessageDate: function(ts) {
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var y = d.getFullYear();
      var m = d.getMonth() + 1;
      var day = d.getDate();
      return y + '/' + (m < 10 ? '0' : '') + m + '/' + (day < 10 ? '0' : '') + day;
    },

    // ========== 新增：获取 @ 对象的昵称 ==========
    getAtName: function(qq) {
      if (!qq) return '用户';
      if (String(qq) === 'all') return '全体成员';
      // 群里优先用群名片/群昵称：只看好友列表时，非好友群成员会退化成裸 QQ 号。
      var memberName = (this.currentChat && this.currentChat.type === 'group') ? this.groupMemberNameOf(this.currentChat.id, qq) : '';
      var name = memberName || this.findFriendName(qq);
      if (name && name !== String(qq)) return name;
      return qq; // 如果找不到昵称，返回 QQ 号兜底
    },

    // ========== 新增：获取被回复消息的真实内容 ==========
    getReplyText: function(p) {
      // 一行摘要 + 超长截断；原文没加载时给说明，不留空白引用框。
      return this.replyTextOf(this.resolveReplyFullText(p));
    },
    // 稳定渲染 key：新消息到达时 displayedMessages 整体后移，索引 key 会让
    // Vue 把所有行当新节点全量重建；按 msgId/localId 复用旧行（与 chaty 一致）
    messageRenderKey: function (m, i) {
      if (m && m.msgId) return 'msg_' + m.msgId;
      if (m && m.localId) return 'local_' + m.localId;
      return 'fallback_' + [m && m.senderId ? m.senderId : 'u', m && m.time ? m.time : 0, i].join('_');
    },
    // getReplyParts / getBodyParts 定义在 qqbotMixin（res/qqbot.js）：
    // 它们只依赖 getMsgParts，放 mixin 里能用真行为单测缓存，也避免同一函数两份实现。

    shouldShowTimeSeparator: function (m, i) {
      if (!m || !m.time) return false;
      if (i <= 0) return true;
      var prev = this.displayedMessages[i - 1];
      if (!prev || !prev.time) return true;
      // 与上一条消息间隔超过 5 分钟才显示时间分隔
      return (Number(m.time) - Number(prev.time)) >= 300;
    },

    isMessageGroupContinuation: function (m, index) {
      if (!m || index <= 0) return false;
      var previous = this.displayedMessages[index - 1];
      if (!previous) return false;
      // 渲染热路径 memo（2026-10-19 卡顿优化）：模板里一行消息要问 5 次
      // 「是否连续消息」（wrapper×2/头像/发送行/气泡各一次），每次都完整跑
      // canGroupMessages → 两遍 getBodyParts 过滤。消息对象稳定，按「上一条
      // 身份 + 双方撤回态」缓存结论即可；撤回态可变所以进 key。
      var key = (previous.isRecalled || previous.recalled ? 2 : 0)
        + (m.isRecalled || m.recalled ? 1 : 0);
      if (m._grpPrev === previous && m._grpKey === key && m._grpVal !== undefined) return m._grpVal;
      var v = this.canGroupMessages(previous, m) === true;
      try { m._grpPrev = previous; m._grpKey = key; m._grpVal = v; } catch (e) {}
      return v;
    },

    canGroupMessages: function (previous, current) {
      if (!previous || !current) return false;
      if (previous.isTip || current.isTip) return false;
      if (previous.isRecalled || current.isRecalled || previous.recalled || current.recalled) return false;
      if (!!previous.isSelf !== !!current.isSelf) return false;
      if (String(previous.senderId || '') !== String(current.senderId || '')) return false;
      if (!previous.senderId || !current.senderId) return false;
      // 与上一条间隔超过 5 分钟（会显示时间分隔条）视为新一组
      if (previous.time && current.time && (Number(current.time) - Number(previous.time)) >= 300) return false;
      var previousParts = this.getBodyParts(previous);
      var currentParts = this.getBodyParts(current);
      if (!Array.isArray(previousParts) || !Array.isArray(currentParts)) return false;
      if (previousParts.length === 0 || currentParts.length === 0) return false;
      // 仅纯文本消息参与分组（图片/语音/文件/转发/视频等不分组）
      for (var i = 0; i < previousParts.length; i++) {
        if (previousParts[i] && previousParts[i].type !== 'text') return false;
      }
      for (var j = 0; j < currentParts.length; j++) {
        if (currentParts[j] && currentParts[j].type !== 'text') return false;
      }
      return true;
    },
    getReplySourceMessages: function () {
      var source = this.messages || [];
      if (this.currentChat) {
        source = this.getMessagesArray(this.currentChat.type, this.currentChat.id) || source;
      }
      return Array.isArray(source) ? source : [];
    },
    findReplyMessageById: function (replyId) {
      var targetId = String(replyId || '');
      if (!targetId) return null;
      var source = this.getReplySourceMessages();
      for (var i = source.length - 1; i >= 0; i--) {
        var item = source[i];
        if (item && String(item.msgId || '') === targetId) return item;
      }
      return null;
    },
    getReplyMessageContent: function (message) {
      if (!message) return '';
      if (message.text) return String(message.text);
      var parts = Array.isArray(message.parts) ? message.parts : [];
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i] || {};
        if (part.type === 'text') out.push(part.text || '');
        else if (part.type === 'at') out.push('@' + (part.name || this.getAtName(part.qq) || part.qq || '用户'));
        else if (part.type === 'image') out.push('[图片]');
        else if (part.type === 'mface') out.push('[表情包]');
        else if (part.type === 'record') out.push('[语音]');
        else if (part.type === 'file') out.push('[文件]');
        else if (part.type === 'forward') out.push('[转发聊天记录]');
        else if (part.type === 'video') out.push('[视频]');
        else if (part.type === 'reply') out.push('[引用消息]');
      }
      var text = out.join('');
      return text || '[多媒体消息]';
    },
    resolveReplyFullText: function (p) {
      if (!p) return '回复消息';
      var original = this.findReplyMessageById(p.id);
      if (original) {
        var sender = original.senderName || original.senderId || '用户';
        return sender + ':\n' + this.getReplyMessageContent(original);
      }
      if (p.text) return String(p.text);
      return '回复消息';
    },
    openReplyPreview: function (p) {
      this.replyPreviewText = this.resolveReplyFullText(p);
      this.replyPreviewVisible = true;
    },
    closeReplyPreview: function () {
      this.replyPreviewVisible = false;
      this.replyPreviewText = '';
    },
    createMfacePart: function (data) {
      var parts = normalizeMessageParts([{ type: 'mface', data: data || {} }], null);
      return parts[0] || { type: 'text', text: '[表情包解析失败]' };
    },

    parseMessageParts: function(message, packet) {
      return normalizeMessageParts(message, packet || null);
    },

    parseTextParts: function(s, packet) {
      return normalizeMessageParts(String(s || ''), packet || null);
    },

    qqParseMessageParts: function (message) {
      return this.parseMessageParts(message);
    },

    // 点气泡=弹操作卡（2026-10-19：真机 longpress 经常不出卡，主人「点击气泡没有弹出卡片」
    // —— 改为点击直接弹，长按保留双通道）。同一张卡再点一下气泡=收起。
    onBubbleTap: function(e, m) {
      if (!m) return;
      if (this.messageContextMenu.visible && this.messageContextMenu.msg === m) {
        this.closeMessageMenu();
        return;
      }
      this.openMessageMenu(e, m);
    },
    openMessageMenu: function(e, m) {
      if (!m) return;
      if (this._suppressMsgMenuUntil && Date.now() < this._suppressMsgMenuUntil) return;
      var x = 280;
      var y = 120;

      // 坐标候选按优先级：Weex click 事件顶层 pageX → e.data.pageX → changedTouches
      // （笔真机触点常挂在 changedTouches 上，见键盘触点池经验）
      if (e && (e.pageX || e.pageY)) {
        x = e.pageX || x;
        y = e.pageY || y;
      } else if (e && e.data) {
        x = e.data.pageX || x;
        y = e.data.pageY || y;
      } else if (e && e.changedTouches && e.changedTouches[0]) {
        x = e.changedTouches[0].pageX || x;
        y = e.changedTouches[0].pageY || y;
      }

      // 避免菜单超出屏幕右侧
      if (x > 450) x = 450;
      // 避免菜单超出屏幕底部
      if (y > 400) y = 400;

      this.messageContextMenu = {
        visible: true,
        msg: m,
        left: x,
        top: y
      };
    },
    closeMessageMenu: function() {
      this.messageContextMenu.visible = false;
      this.messageContextMenu.msg = null;
    },
    doMsgCopy: function() {
      var m = this.messageContextMenu.msg;
      if (m) {
        this.selectedMsg = m;
        this.copyMessage();
        this.toast('已复制文本');
      }
      this.closeMessageMenu();
    },
    doMsgQuote: function() {
      var m = this.messageContextMenu.msg;
      if (m) {
        this.selectedMsg = m;
        this.quoteMessage();
      }
      this.closeMessageMenu();
    },
    doMsgAt: function() {
      var m = this.messageContextMenu.msg;
      if (m && !m.isSelf) {
        this.selectedMsg = m;
        this.atUser();
      }
      this.closeMessageMenu();
    },
    doMsgRecall: function() {
      var m = this.messageContextMenu.msg;
      if (m) {
        this.selectedMsg = m;
        this.recallSelectedMessage();
      }
      this.closeMessageMenu();
    },
    // 长按任务栏里的「展开全文/收起」：作用于当前消息里第一个可折叠的文本段
    doMsgToggleExpand: function() {
      var m = this.messageContextMenu.msg;
      var idx = this.contextCollapsiblePartIndex;
      if (m && idx >= 0) {
        var parts = this.getBodyParts(m);
        this.toggleTextExpand(parts[idx], m, idx);
      }
      this.closeMessageMenu();
    },
  }
};
</script>

<style scoped>
/* ========== QQ9 Dark Theme ========== */
.app { flex: 1; height: 100%; background-color: #15171b; flex-direction: row; }
.startup-cover { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #15171b; z-index: 9999; justify-content: center; align-items: center; }
.startup-icon { width: 96px; height: 96px; }

/* ========== Sidebar ========== */
.sidebar { width: 300px; height: 100%; background-color: #16203A; flex-direction: row; border-right-width: 0px; border-right-color: transparent; }
/* 列表收起：侧栏只留 rail，消息区占满剩余宽度 */
.sidebar-collapsed { width: 64px; }
/* 个人主页：左侧选项 + 右侧内容，覆盖列表与消息区 */
.profile-page { position: absolute; top: 0; left: 64px; right: 0; bottom: 0; background-color: #14161a; flex-direction: row; z-index: 900; }
.profile-side { width: 220px; height: 100%; background-color: #16203A; border-right-width: 1px; border-right-color: #1B2745; padding-top: 20px; padding-left: 12px; padding-right: 12px; }
.profile-side-head { flex-direction: row; align-items: center; margin-bottom: 18px; }
.profile-side-av { width: 40px; height: 40px; border-radius: 20px; margin-right: 10px; }
.profile-side-name { color: #e8eaed; font-size: 15px; font-weight: 600; flex: 1; lines: 1; text-overflow: ellipsis; }
.profile-menu-item { height: 44px; border-radius: 10px; justify-content: center; padding-left: 14px; margin-bottom: 4px; background-color: transparent; }
.profile-menu-active { background-color: #22304F; }
.profile-menu-txt { color: #A9B8D4; font-size: 14px; }
.profile-menu-txt-active { color: #F7FAFF; font-weight: 600; }
.profile-side-spacer { flex: 1; }
.profile-content { flex: 1; height: 100%; }
.profile-scroll { flex: 1; padding-top: 24px; padding-left: 24px; padding-right: 24px; }
.profile-big-av { width: 84px; height: 84px; border-radius: 42px; margin-bottom: 20px; }
.avatar-profile-fallback { width: 84px; height: 84px; border-radius: 42px; background-color: #3c82f6; justify-content: center; align-items: center; margin-bottom: 20px; }
.side-header { height: 50px; flex-direction: row; align-items: center; justify-content: space-between; padding-left: 12px; padding-right: 12px; border-bottom-width: 0px; border-bottom-color: transparent; flex-shrink: 0; background-color: #202329; }
.user-row { flex-direction: row; align-items: center; flex: 1; }
.avatar-wrap { width: 32px; height: 32px; margin-right: 10px; position: relative; }
.avatar-img-s { width: 32px; height: 32px; border-radius: 18px; }
.avatar-small { width: 32px; height: 32px; border-radius: 18px; background-color: #3c82f6; justify-content: center; align-items: center; }
.av-char { color: #F7FAFF; font-size: 16px; font-weight: 600; }
.status-dot { width: 10px; height: 10px; border-radius: 10px; position: absolute; bottom: 0px; right: 0px; border-width: 0px; border-color: transparent; }
.status-online { background-color: #22c55e; }
.status-offline { background-color: #f97316; }

.nav-rail { width: 64px; height: 100%; background-color: #202329; flex-direction: column; align-items: center; padding-top: 14px; padding-bottom: 14px; flex-shrink: 0; }
.rail-av-wrap { width: 32px; height: 32px; position: relative; margin-bottom: 18px; }
.rail-item { width: 56px; height: 40px; border-radius: 10px; justify-content: center; align-items: center; margin-top: 2px; }
.rail-active { background-color: #252930; }
.rail-icon { width: 18px; height: 18px; opacity: 0.8; }
.rail-icon-active { opacity: 1; }
.rail-txt { color: #8C9AB4; font-size: 14px; font-weight: 500; }
.rail-txt-active { color: #3c82f6; font-weight: 600; }
.rail-spacer { flex: 1; }
.rail-set-btn { margin-top: 0px; }
.rail-set-icon { width: 20px; height: 20px; opacity: 0.6; }

.side-main { flex: 1; flex-direction: column; }
.search-topbar { flex-direction: row; align-items: center; padding-top: 10px; padding-bottom: 8px; padding-left: 10px; padding-right: 10px; }
.search-box { flex: 1; height: 32px; background-color: #26292f; border-radius: 10px; justify-content: center; padding-left: 12px; padding-right: 12px; }
.search-box-txt { color: #7f858f; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.search-box-txt-active { color: #EEF4FF; }
.search-add-btn { width: 32px; height: 32px; border-radius: 10px; background-color: #2BD4B0; justify-content: center; align-items: center; margin-left: 8px; flex-shrink: 0; }
.search-add-btn:active { background-color: #2a5fc5; }
.search-add-txt { color: #F7FAFF; font-size: 20px; font-weight: 600; }
.nick-text { color: #EEF4FF; font-size: 15px; font-weight: 600; width: 100px; lines: 1; text-overflow: ellipsis; }

.hdr-btns { flex-direction: row; }
.hdr-btn { width: 32px; height: 32px; border-radius: 18px; background-color: #2a2d33; justify-content: center; align-items: center; margin-left: 6px; }
.hdr-btn-t { color: #d7d9de; font-size: 16px; font-weight: 500; }
.hdr-btn-icon { width: 18px; height: 18px; opacity: 0.5; }

.tabs { height: 40px; flex-direction: row; border-bottom-width: 0px; border-bottom-color: transparent; flex-shrink: 0; background-color: #1d2025; }
.tabs-bottom { background-color: #202329; }
.tab-item { flex: 1; justify-content: center; align-items: center; border-bottom-width: 2px; border-bottom-color: transparent; }
.tab-active { border-bottom-color: #3c82f6; background-color: #252930; }
.tab-txt { color: #8C9AB4; font-size: 14px; font-weight: 500; }
.tab-txt-active { color: #EEF4FF; font-weight: 600; }

.contact-scroller { flex: 1; background-color: #16203A; }
.online-count-bar { height: 32px; background-color: #252930; justify-content: center; align-items: center; border-bottom-width: 0px; border-bottom-color: transparent; }
.online-count-text { color: #3FD98B; font-size: 13px; font-weight: 500; }
.group-op-bar { flex-direction: row; padding-top: 8px; padding-bottom: 8px; padding-left: 10px; padding-right: 10px; background-color: #1c1e22; }
.group-op-btn { flex: 1; background-color: #2c2f36; border-radius: 10px; margin-left: 4px; margin-right: 4px; padding-top: 9px; padding-bottom: 9px; justify-content: center; align-items: center; }
.group-op-btn:active { background-color: #3a3e47; }
.group-op-btn-txt { font-size: 14px; color: #2BD4B0; font-weight: bold; }
.add-card-row { flex-direction: row; margin-bottom: 4px; }
.add-card-btn { flex: 1; background-color: #22304F; border-radius: 14px; padding-top: 14px; padding-bottom: 14px; padding-left: 8px; padding-right: 8px; margin-left: 6px; margin-right: 6px; align-items: center; }
.add-card-btn:active { background-color: #34383f; }
.add-card-txt { color: #EEF4FF; font-size: 15px; font-weight: 600; }
.add-card-sub { color: #8C9AB4; font-size: 11px; margin-top: 5px; }
.c-item { flex-direction: row; align-items: center; padding-top: 10px; padding-bottom: 10px; padding-left: 12px; padding-right: 12px; border-bottom-width: 0px; border-bottom-color: transparent; background-color: #16203A; }
.c-active { background-color: #252930; }
.c-av-wrap { width: 40px; height: 40px; margin-right: 12px; flex-shrink: 0; position: relative; }
.c-av-img { width: 40px; height: 40px; border-radius: 20px; }
.c-av-placeholder { width: 40px; height: 40px; border-radius: 20px; background-color: #343943; justify-content: center; align-items: center; }
.c-av-placeholder-text { color: #EEF4FF; font-size: 17px; font-weight: 600; }
.device-tag { background-color: #3f4753; border-radius: 8px; padding-left: 5px; padding-right: 5px; padding-top: 1px; padding-bottom: 1px; color: #cbd2dc; font-size: 10px; line-height: 14px; margin-right: 6px; }
.sysnotice-readonly-txt { color: #8a919c; font-size: 12px; padding-top: 10px; padding-bottom: 10px; padding-left: 14px; padding-right: 14px; }
.online-dot-c { position: absolute; bottom: -1px; right: -1px; width: 12px; height: 12px; border-radius: 10px; background-color: #22c55e; border-width: 2px; border-color: #16203A; }
.c-body { flex: 1; justify-content: center; }
.c-row1 { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.c-name { color: #EEF4FF; font-size: 15px; font-weight: 500; flex: 1; lines: 1; text-overflow: ellipsis; }
.c-time { color: #7f858f; font-size: 12px; }
.c-preview { color: #969ca6; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.badge { background-color: #ff5b57; border-radius: 14px; padding-left: 6px; padding-right: 6px; height: 20px; justify-content: center; align-items: center; margin-left: 6px; min-width: 20px; }
.badge-t { color: #F7FAFF; font-size: 12px; font-weight: 600; }
.empty-hint { justify-content: center; align-items: center; padding-top: 40px; }
.empty-t { color: #7f858f; font-size: 14px; }

/* ========== Chat Zone ========== */
.chat-zone { flex: 1; height: 100%; flex-direction: column; background-color: #14161a; }
.chat-main { flex: 1; flex-direction: column; position: relative; min-height: 0; }
.unread-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 9000;
  background-color: rgba(10, 12, 16, 0.92); justify-content: center; align-items: center; }
.unread-overlay-txt { color: #e8eaed; font-size: 14px; text-align: center; padding-left: 24px; padding-right: 24px; }
.msg-scroll { flex: 1; min-height: 0; padding-top: 72px; padding-bottom: 12px; padding-left: 16px; padding-right: 16px; }

.load-more-wrap { justify-content: center; align-items: center; padding-top: 6px; padding-bottom: 12px; height: 50px; }
/* 未读分界线：明确标出「以下为未读」，进会话即显示，不依赖瞬时进度文案 */
.msg-unread-divider { flex-direction: row; align-items: center; justify-content: center; margin-top: 12px; margin-bottom: 10px; }
.msg-unread-divider-txt { color: #ffb020; font-size: 11px; background-color: transparent; }
.load-more-btn { background-color: #1B2745; border-width: 0px; border-color: transparent; border-radius: 18px; padding-left: 16px; padding-right: 16px; height: 32px; justify-content: center; align-items: center; }
.load-more-txt { color: #A9B8D4; font-size: 13px; font-weight: 500; }

.msg-wrapper { flex-direction: row; margin-bottom: 12px; }
.msg-group-continuation { margin-bottom: 2px; }
.msg-group-previous { margin-bottom: 2px; }
.msg-self { justify-content: flex-end; align-items: flex-start; }
.msg-other { align-items: flex-start; }
.msg-av-wrap { width: 32px; height: 32px; border-radius: 18px; margin-top: 4px; flex-shrink: 0; overflow: hidden; }
.msg-av-hidden { opacity: 0; }
.msg-av-img { width: 32px; height: 32px; border-radius: 18px; }
.msg-av-placeholder { width: 32px; height: 32px; border-radius: 18px; background-color: #343943; justify-content: center; align-items: center; }
.msg-av-placeholder-text { color: #EEF4FF; font-size: 14px; font-weight: 600; }
.msg-content { margin-left: 8px; margin-right: 8px; max-width: 72%; }
.msg-content-self { align-items: flex-end; }
.msg-content-other { align-items: flex-start; }
.msg-send-status { margin-top: 3px; color: #8c929c; font-size: 11px; line-height: 15px; }
.msg-send-failed { color: #ff8a80; }
.msg-sender-row { flex-direction: row; align-items: center; margin-bottom: 4px; }
.msg-sender { color: #8c929c; font-size: 12px; }

.msg-bubble { padding-top: 8px; padding-bottom: 8px; padding-left: 12px; padding-right: 12px; border-width: 0px; border-color: transparent; flex-direction: column; align-items: stretch; }
.bubble-other { background-color: #26292f; border-top-left-radius: 0px; border-top-right-radius: 18px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-self { background-color: #2BD4B0; border-top-left-radius: 18px; border-top-right-radius: 0px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-selected { background-color: #353942; }
.bubble-image-only { background-color: transparent; border-width: 0px; padding: 0px; }
.msg-bubble-body { max-width: 100%; flex-direction: row; flex-wrap: wrap; align-items: center; align-self: flex-start; }

.msg-text { color: #EEF4FF; font-size: 15px; line-height: 20px; max-width: 100%; flex-wrap: wrap; }
.msg-recall-chip { align-self: flex-start; margin-bottom: 4px; padding-left: 6px; padding-right: 6px; border-radius: 8px; background-color: rgba(255,255,255,0.14); color: #c4cad3; font-size: 11px; }
.msg-text-other { color: #EEF4FF; }
.msg-text-self { color: #F7FAFF; }

.msg-reply-box { max-width: 100%; align-self: stretch; background-color: rgba(255,255,255,0.08); border-radius: 10px; padding: 6px; margin-bottom: 6px; border-left-width: 0px; border-left-color: transparent; }
.msg-reply-txt { max-width: 100%; width: 100%; color: #c4cad3; font-size: 12px; line-height: 16px; flex-wrap: wrap; }
.msg-at-txt { color: #facc15; font-size: 15px; font-weight: bold; margin-right: 4px; }

.msg-image { width: 160px; height: 160px; border-radius: 10px; margin-top: 6px; margin-bottom: 6px; background-color: #1B2745; }
.msg-meme { width: 108px; height: 108px; border-radius: 14px; margin-top: 6px; margin-bottom: 6px; background-color: #1B2745; }
.msg-image-failed { justify-content: center; align-items: center; flex-direction: column; background-color: #2b2f36; border-width: 1px; border-color: #2A3B5C; border-style: dashed; }
.msg-image-failed-txt { color: #9aa1ab; font-size: 11px; text-align: center; padding-left: 8px; padding-right: 8px; }
.msg-image-retry-btn { margin-top: 6px; height: 26px; padding-left: 12px; padding-right: 12px; border-radius: 18px; background-color: #3a4048; justify-content: center; align-items: center; }
.msg-image-retry-txt { color: #e8eaed; font-size: 12px; }
.msg-time { color: #818791; font-size: 11px; margin-top: 4px; }
.msg-time-separator { flex-direction: row; align-items: center; justify-content: center; margin-top: 12px; margin-bottom: 12px; }
.msg-time-separator-text { color: #8c929c; font-size: 11px; background-color: transparent; }
.msg-system-row { flex-direction: row; align-items: center; justify-content: center; margin-top: 10px; margin-bottom: 10px; }
.msg-system-text { color: #8c929c; font-size: 12px; background-color: transparent; }
.bubble-other-cont { border-bottom-left-radius: 0px; }
.bubble-self-cont { border-bottom-right-radius: 0px; }

.chat-empty { flex: 1; justify-content: center; align-items: center; background-color: #14161a; }
.empty-logo { font-size: 26px; margin-bottom: 12px; color: #A9B8D4; }
.empty-title { color: #EEF4FF; font-size: 20px; font-weight: 700; margin-bottom: 8px; letter-spacing: 1px;}
.empty-desc { color: #888e98; font-size: 14px; margin-bottom: 20px; }
.empty-action { padding-left: 24px; padding-right: 24px; height: 36px; background-color: #2BD4B0; border-radius: 18px; justify-content: center; align-items: center; }
.empty-action-txt { color: #F7FAFF; font-size: 15px; font-weight: 600; }

.fab-container { position: absolute; top: 10px; right: 16px; z-index: 20; flex-direction: column; align-items: flex-end; }
.fab-row { flex-direction: row; align-items: center; justify-content: flex-end; }
.fab-btn-wrap { position: relative; margin-left: 8px; }
.fab-btn { width: 50px; height: 50px; border-radius: 25px; justify-content: center; align-items: center; background-color: #2a2d33; }
.fab-meme-icon { margin-left: 8px; }
.fab-img-icon { margin-left: 8px; }
.fab-send-icon { background-color: #2BD4B0; }
.fab-icon { width: 24px; height: 24px; }
.fab-icon-image { width: 24px; height: 24px; }
.fab-icon-send { width: 22px; height: 22px; margin-right: 2px; margin-top: 2px; }
.fab-badge { position: absolute; top: 0px; right: 0px; width: 18px; height: 18px; border-radius: 14px; background-color: #ef4444; justify-content: center; align-items: center; border-width: 1px; border-color: #14161a; }
.fab-badge-txt { color: #F7FAFF; font-size: 10px; font-weight: bold; }
.img-pending-row-fab { flex-direction: row; flex-wrap: wrap; justify-content: flex-end; margin-bottom: 8px; max-width: 220px; }
.img-pending-item-fab { width: 36px; height: 36px; margin-left: 8px; position: relative; }
.img-pending-thumb-fab { width: 36px; height: 36px; border-radius: 8px; background-color: #2a2d33; }
.img-pending-del-fab { position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 14px; background-color: #ef4444; justify-content: center; align-items: center; }
.img-pending-del-t-fab { color: #F7FAFF; font-size: 12px; font-weight: bold; }
.fab-clear-images { height: 22px; margin-left: 8px; padding-left: 8px; padding-right: 8px; border-radius: 14px; background-color: #2A3B5C; justify-content: center; align-items: center; }
.fab-clear-images-txt { color: #d7d9de; font-size: 12px; }
.msg-menu-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; background-color: rgba(6, 7, 10, 0.14); }
.msg-menu-box { position: absolute; background-color: rgba(35, 38, 46, 0.98); border-radius: 18px; padding: 6px; border-width: 1px; border-color: rgba(255,255,255,0.08); }
.msg-menu-grid { flex-direction: row; align-items: center; }
.msg-menu-item { flex-direction: row; height: 38px; padding-left: 12px; padding-right: 12px; border-radius: 10px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.045); margin: 4px; }
.msg-menu-icon { width: 16px; height: 16px; margin-right: 6px; }
.msg-menu-txt { color: #f4f7fb; font-size: 13px; font-weight: 600; }
.quick-card { position: absolute; right: 24px; top: 16px; max-width: 320px; padding: 10px; border-radius: 14px; background-color: #2b2d31; border-width: 1px; border-color: rgba(255,255,255,0.08); z-index: 20; }
.quick-card-title { color: #EEF4FF; font-size: 13px; margin-bottom: 8px; lines: 1; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.quick-card-actions { flex-direction: row; }
.quick-card-btn { height: 30px; min-width: 52px; margin-right: 6px; padding-left: 10px; padding-right: 10px; border-radius: 10px; background-color: #2A3B5C; justify-content: center; align-items: center; }
.quick-card-btn-txt { color: #EEF4FF; font-size: 13px; font-weight: 600; }
.chat-info-capsule { height: 50px; border-radius: 25px; background-color: rgba(42, 45, 51, 0.92); flex-direction: row; align-items: center; padding-left: 16px; padding-right: 10px; margin-right: 0px; flex-shrink: 0; }
.chat-info-capsule-text { flex: 1; flex-direction: column; justify-content: center; align-items: flex-start; margin-right: 8px; overflow: hidden; }
.chat-info-capsule-title { width: 100%; color: #EEF4FF; font-size: 14px; font-weight: 600; text-overflow: ellipsis; lines: 1; letter-spacing: 1px;}
.chat-info-capsule-sub { width: 100%; color: #A9B8D4; font-size: 11px; margin-top: 2px; text-overflow: ellipsis; lines: 1; }
.chat-info-capsule-btn { width: 28px; height: 28px; border-radius: 18px; background-color: #2A3B5C; justify-content: center; align-items: center; flex-shrink: 0; }
.chat-info-capsule-icon { width: 14px; height: 14px; opacity: 0.8; }

/* ========== Settings Modal ========== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(7, 8, 11, 0.62); justify-content: center; align-items: center; z-index: 999; }
.modal-box { width: 560px; background-color: #1B2745; border-radius: 14px; border-width: 0px; border-color: transparent; padding: 16px; }
.modal-box-small { width: 340px; padding: 20px; }
.modal-box-scroll { flex-direction: column; }
.modal-body-scroll { flex: 1; min-height: 0; }
.modal-title { color: #EEF4FF; font-size: 16px; font-weight: 700; margin-bottom: 12px; text-align: center; letter-spacing: 1px;}

.modal-columns { flex-direction: row; justify-content: space-between; }
.modal-col { flex: 1; margin-left: 6px; margin-right: 6px; }

.modal-field { margin-bottom: 10px; }
.field-label { color: #9197a1; font-size: 12px; margin-bottom: 4px; font-weight: 500; }
.field-input { height: 32px; background-color: #22304F; border-radius: 10px; justify-content: center; padding-left: 10px; padding-right: 10px; }

/* 指定会话拉取聊天记录：会话选择列表（嵌在会话设置滚动区内） */
.hist-pick-scroll { width: 100%; height: 180px; margin-top: 6px; background-color: #1d1d21; border-radius: 10px; }
.hist-pick-row { flex-direction: row; align-items: center; height: 44px; padding-left: 12px; padding-right: 12px; border-bottom-width: 1px; border-bottom-color: #2a2a2e; }
.hist-pick-row:active { background-color: #2a2a30; }
.hist-pick-tag { font-size: 11px; margin-right: 10px; }
.hist-pick-name { flex: 1; color: #e8e8ea; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.hist-pick-state { color: #f5b50a; font-size: 11px; }
.hist-pick-empty { height: 60px; justify-content: center; align-items: center; }
.hist-pick-empty-txt { color: #8C9AB4; font-size: 12px; }
.field-input-txt { color: #EEF4FF; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.field-hint { margin-top: 5px; color: #8C9AB4; font-size: 11px; line-height: 15px; }

.bg-toggle-row { flex-direction: row; justify-content: space-between; align-items: center; }
.bg-toggle { width: 32px; height: 18px; border-radius: 14px; justify-content: center; padding: 2px; }
.bg-toggle-thumb { width: 14px; height: 14px; border-radius: 10px; background-color: #F7FAFF; transition-property: transform; transition-duration: 0.2s; }

.status-row { flex-direction: row; align-items: center; margin-top: 8px; padding: 8px; background-color: #22304F; border-radius: 10px; }
.status-indicator { width: 8px; height: 8px; border-radius: 8px; margin-right: 8px; }
.status-connected { background-color: #22c55e; }
.status-disconnected { background-color: #f97316; }
.status-text { color: #EEF4FF; font-size: 13px; font-weight: 500; }
.chat-settings-block { margin-bottom: 12px; }
.modal-divider { height: 1px; background-color: rgba(255,255,255,0.06); margin-top: 16px; margin-bottom: 4px; }
.chat-settings-row { flex-direction: row; margin-top: 8px; }
.chat-settings-action { flex: 1; height: 30px; margin-left: 6px; margin-right: 6px; border-radius: 10px; background-color: #2A3B5C; justify-content: center; align-items: center; }
.chat-settings-action-danger { background-color: #653334; }
.chat-settings-action-txt { color: #EEF4FF; font-size: 12px; font-weight: 600; }

.modal-btns { flex-direction: row; margin-top: 12px; height: 36px; padding-left: 6px; padding-right: 6px; }
.modal-btn { flex: 1; border-radius: 10px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn-primary { background-color: #2BD4B0; }
.modal-btn-danger { background-color: #ef4444; }
.modal-btn-secondary { background-color: #2A3B5C; margin-right: 0; }
.modal-btn-txt { color: #F7FAFF; font-size: 14px; font-weight: 600; }
.meme-picker-modal { width: 456px; height: 100%; max-height: 100%; padding: 18px; flex-direction: column; }
.meme-picker-scroll { flex: 1; min-height: 0; width: 100%; }
.meme-picker-grid { flex-direction: row; flex-wrap: wrap; }
.meme-picker-item { width: 120px; margin: 8px; padding: 8px; border-radius: 14px; background-color: #22304F; align-items: center; }
.meme-picker-image { width: 96px; height: 96px; border-radius: 10px; background-color: #1B2745; }
.meme-picker-label { color: #EEF4FF; font-size: 12px; font-weight: 600; margin-top: 8px; lines: 1; text-overflow: ellipsis; }
.meme-picker-id { color: #8C9AB4; font-size: 10px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.fab-icon-meme { width: 34px; height: 18px; }
.reply-preview-modal { width: 420px; padding: 18px; }
.reply-preview-scroll { max-height: 260px; background-color: #22304F; border-radius: 10px; padding: 12px; }
.reply-preview-text { color: #EEF4FF; font-size: 13px; line-height: 20px; flex-wrap: wrap; }

/* ========== Image Viewer ========== */
.image-viewer-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; z-index: 9999; }
.iv-preview-area { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 10; justify-content: center; align-items: center; }
.iv-preview-scroll { justify-content: flex-start; align-items: center; }
.iv-preview-canvas { justify-content: flex-start; align-items: center; }
.image-viewer-img { background-color: transparent; }
.iv-controls-left { position: absolute; top: 0; bottom: 0; left: 8px; width: 64px; z-index: 20; flex-direction: column; align-items: center; justify-content: flex-start; padding-top: 14px; }
.iv-zoom-btn { width: 48px; height: 48px; border-radius: 14px; justify-content: center; align-items: center; margin-top: 8px; margin-bottom: 8px; background-color: #121A2E; }
.iv-btn-icon { width: 22px; height: 22px; }
.iv-save-btn { position: absolute; right: 40px; bottom: 40px; height: 32px; background-color: #22304F; padding-left: 14px; padding-right: 14px; border-radius: 10px; justify-content: center; align-items: center; z-index: 20; }
.iv-save-txt { color: #EEF4FF; font-size: 12px; }
.iv-bg-layer {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  background-color: rgba(10, 11, 14, 0.94);
}
<
/* ========== qqbot 独有 ========== */
.c-push-off-dot { position: absolute; bottom: -1px; right: -1px; width: 12px; height: 12px; border-radius: 10px; background-color: #9aa0a8; border-width: 2px; border-color: #16203A; }
.msg-role-badge { font-size: 9px; padding: 1px 5px; border-radius: 10px; margin-left: 5px; font-weight: 600; }
.msg-role-owner { color: #422006; background-color: #f59e0b; }
.msg-role-admin { color: #052e16; background-color: #4ade80; }
.msg-title-chip { font-size: 9px; padding: 1px 5px; border-radius: 10px; margin-left: 4px; color: #e9d5ff; background-color: rgba(147, 51, 234, 0.35); lines: 1; text-overflow: ellipsis; max-width: 120px; font-weight: bold; letter-spacing: 1px;}

/* 群成员列表弹窗 */
.member-list-modal { width: 420px; height: 100%; max-height: 100%; flex-direction: column; }
.member-tabs { flex-direction: row; align-items: center; margin-bottom: 8px; }
.member-tab { padding-left: 12px; padding-right: 12px; height: 28px; border-radius: 10px; justify-content: center; align-items: center; background-color: #22304F; margin-right: 6px; }
.member-tab-active { background-color: #2BD4B0; }
.member-tab-txt { color: #c4cad3; font-size: 12px; font-weight: 600; }
.member-tab-txt-active { color: #F7FAFF; }
.member-tab-spacer { flex: 1; }
.member-refresh { padding-left: 10px; padding-right: 10px; height: 28px; border-radius: 10px; justify-content: center; align-items: center; border-width: 1px; border-color: #2A3B5C; }
.member-refresh-txt { color: #8C9AB4; font-size: 11px; }
.member-list-scroll { flex: 1; min-height: 0; }
.member-row { flex-direction: row; align-items: center; padding: 8px; border-radius: 10px; margin-bottom: 2px; }
.member-av { width: 34px; height: 34px; border-radius: 18px; margin-right: 10px; background-color: #22304F; }
.member-main { flex: 1; }
.member-name { color: #EEF4FF; font-size: 13px; font-weight: 500; lines: 1; text-overflow: ellipsis; }
.member-sub { color: #7f858f; font-size: 10px; margin-top: 2px; lines: 1; text-overflow: ellipsis; }
.member-role { font-size: 9px; padding: 1px 5px; border-radius: 10px; font-weight: 600; }
.member-role-owner { color: #422006; background-color: #f59e0b; }
.member-role-admin { color: #052e16; background-color: #4ade80; }

/* 成员卡片 */
/* 好友/入群申请 */
/* 个人主页：左侧选项 + 右侧内容，覆盖列表与消息区 */
.profile-clear-btn { margin-top: 16px; height: 40px; border-radius: 14px; background-color: #1B2745; justify-content: center; align-items: center; }
.profile-clear-txt { color: #A9B8D4; font-size: 14px; }
.req-entry-av { width: 40px; height: 40px; border-radius: 20px; background-color: #5CE0C4; justify-content: center; align-items: center; }
.req-entry-av-txt { color: #F7FAFF; font-size: 20px; font-weight: 700; }
.req-row { flex-direction: row; padding-top: 10px; padding-bottom: 10px; border-bottom-width: 1px; border-bottom-color: #1B2745; }
.req-av { width: 40px; height: 40px; border-radius: 20px; margin-right: 10px; }
.req-main { flex: 1; min-width: 0; }
.req-title { color: #e8eaed; font-size: 14px; font-weight: 600; letter-spacing: 1px;}
.req-sub { color: #A9B8D4; font-size: 12px; margin-top: 2px; }
.req-comment { color: #8a9099; font-size: 12px; margin-top: 2px; lines: 2; text-overflow: ellipsis; }
.req-status { font-size: 12px; margin-top: 6px; }
.req-status-ok { color: #4ade80; }
.req-status-dim { color: #8a9099; }
.req-actions { flex-direction: row; margin-top: 8px; }
.req-btn { border-radius: 18px; height: 28px; padding-left: 18px; padding-right: 18px; justify-content: center; align-items: center; margin-right: 10px; }
.req-btn-accept { background-color: #2563eb; }
.req-btn-reject { background-color: #1B2745; }
.req-btn-disabled { opacity: 0.5; }
.req-btn-txt { color: #F7FAFF; font-size: 13px; }
.memcard-head { flex-direction: row; align-items: center; margin-bottom: 12px; }
.memcard-av { width: 44px; height: 44px; border-radius: 22px; margin-right: 12px; background-color: #22304F; }
.memcard-head-main { flex: 1; }
.memcard-name { color: #EEF4FF; font-size: 15px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.memcard-sub { color: #8C9AB4; font-size: 11px; margin-top: 3px; lines: 1; text-overflow: ellipsis; }
.memcard-grid { flex-direction: row; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
.memcard-sec-label { color: #7f858f; font-size: 11px; width: 100%; margin-bottom: 4px; }
.memcard-btn { min-width: 72px; height: 32px; border-radius: 10px; background-color: #22304F; justify-content: center; align-items: center; margin: 3px; padding-left: 10px; padding-right: 10px; }
.memcard-btn-danger { background-color: #7f1d1d; }
.memcard-btn-txt { color: #EEF4FF; font-size: 12px; font-weight: 600; }

/* 气泡布局 */
.msg-record { min-width: 156px; max-width: 260px; height: 52px; border-radius: 14px; padding-left: 12px; padding-right: 12px; margin-top: 6px; margin-bottom: 6px; background-color: rgba(255,255,255,0.10); flex-direction: row; align-items: center; }
.msg-record-playing { background-color: rgba(56, 189, 248, 0.22); }
.msg-record-loading { opacity: 0.8; }
.msg-record-icon { color: #F7FAFF; font-size: 16px; width: 18px; margin-right: 10px; text-align: center; }
.msg-record-main { flex: 1; }
.msg-record-title { color: #EEF4FF; font-size: 14px; font-weight: 600; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.msg-record-meta { color: #A9B8D4; font-size: 11px; margin-top: 4px; }
.msg-file { min-width: 188px; max-width: 320px; border-radius: 14px; padding: 12px; margin-top: 6px; margin-bottom: 6px; background-color: rgba(255,255,255,0.10); flex-direction: row; align-items: center; }
.msg-file-main { flex: 1; }
.msg-file-name { color: #EEF4FF; font-size: 14px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.msg-file-meta { color: #A9B8D4; font-size: 11px; margin-top: 4px; }
.msg-file-action { color: #7dd3fc; font-size: 13px; font-weight: 600; margin-left: 12px; }
.msg-file-progress-box { margin-top: 8px; width: 100%; }
.msg-file-progress-text { color: #dbeafe; font-size: 11px; margin-bottom: 4px; }
.msg-file-progress-track { width: 100%; height: 6px; background-color: rgba(0,0,0,0.3); border-radius: 8px; overflow: hidden; }
.msg-file-progress-bar { height: 6px; background-color: #5CE0C4; border-radius: 8px; }
.msg-forward { min-width: 188px; max-width: 320px; border-radius: 14px; padding: 12px; margin-top: 6px; margin-bottom: 6px; background-color: rgba(255,255,255,0.10); flex-direction: row; align-items: center; }
.msg-forward-main { flex: 1; }
.msg-forward-title { color: #EEF4FF; font-size: 14px; font-weight: 600; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.msg-forward-meta { color: #A9B8D4; font-size: 11px; margin-top: 4px; lines: 2; text-overflow: ellipsis; }
.msg-forward-action { color: #7dd3fc; font-size: 13px; font-weight: 600; margin-left: 12px; }
.msg-video { flex-direction: row; align-items: center; justify-content: center; height: 110px; width: 160px; border-radius: 14px; margin-top: 6px; margin-bottom: 6px; background-color: rgba(255,255,255,0.10); position: relative; overflow: hidden; }
.msg-video-thumb { position: absolute; top: 0; left: 0; width: 160px; height: 110px; }
.msg-video-play { color: #F7FAFF; font-size: 22px; margin-right: 8px; }
.msg-video-txt { color: #EEF4FF; font-size: 12px; font-weight: 600; }
.msg-video-cover-hint { position: absolute; left: 0; right: 0; bottom: 4px; text-align: center; color: #c4cad3; font-size: 10px; }
.meme-picker-tabs { flex-direction: row; align-items: center; margin-bottom: 12px; }
.meme-tab { padding-left: 12px; padding-right: 12px; height: 30px; border-radius: 10px; justify-content: center; align-items: center; background-color: #22304F; margin-right: 8px; }
.meme-tab-active { background-color: #2BD4B0; }
.meme-tab-txt { color: #c4cad3; font-size: 12px; font-weight: 600; }
.meme-tab-txt-active { color: #F7FAFF; }
.meme-tab-spacer { flex: 1; }
.meme-tab-refresh { padding-left: 10px; padding-right: 10px; height: 30px; border-radius: 10px; justify-content: center; align-items: center; border-width: 1px; border-color: #2A3B5C; }
.meme-tab-refresh-txt { color: #8C9AB4; font-size: 11px; }
.meme-picker-scroll-box { flex: 1; min-height: 0; width: 100%; }

/* 系统表情网格 */
.face-picker-grid { flex-direction: row; flex-wrap: wrap; }
.face-picker-item { width: 96px; margin: 6px; padding: 8px; border-radius: 14px; background-color: #22304F; align-items: center; }
.face-picker-item:active { background-color: #2A3B5C; }
.face-picker-emoji { font-size: 30px; line-height: 36px; }
.face-picker-name { color: #8C9AB4; font-size: 10px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }

/* notice 提示条：居中灰字 */
.msg-tip-row { flex-direction: row; justify-content: center; align-items: center; margin-top: 8px; margin-bottom: 8px; }
.msg-tip-txt { color: #6f7681; font-size: 11px; background-color: #202329; border-radius: 14px; padding: 3px 10px; lines: 3; text-overflow: ellipsis; }
.reply-preview-modal { width: 420px; padding: 18px; }
.reply-preview-scroll { max-height: 260px; background-color: #22304F; border-radius: 10px; padding: 12px; }
.reply-preview-text { color: #EEF4FF; font-size: 13px; line-height: 20px; flex-wrap: wrap; }
.forward-preview-modal { width: 460px; height: 240px; padding: 18px; flex-direction: column; }
.forward-preview-scroll { flex: 1; min-height: 0; max-height: 360px; }
.forward-item { background-color: #22304F; border-radius: 14px; padding: 12px; margin-bottom: 10px; }
.forward-item-head { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.forward-item-sender { color: #EEF4FF; font-size: 13px; font-weight: 600; flex: 1; lines: 1; text-overflow: ellipsis; }
.forward-item-time { color: #9da3ad; font-size: 11px; margin-left: 12px; }
.forward-item-reply { margin-top: 2px; margin-bottom: 8px; }
.forward-item-body { max-width: 100%; flex-direction: row; flex-wrap: wrap; align-items: center; }
.forward-item-text-part { line-height: 20px; margin-top: 2px; margin-bottom: 2px; }
.forward-item-text { color: #d7d9de; font-size: 12px; line-height: 18px; flex-wrap: wrap; }

/* ========== 全屏图片查看器 ========== */
.modal-tabs { flex-direction: row; margin-bottom: 12px; background-color: #22304F; border-radius: 10px; padding: 3px; }
.modal-tab { flex: 1; height: 30px; justify-content: center; align-items: center; border-radius: 10px; }
.modal-tab-active { background-color: #2BD4B0; }
.modal-tab-txt { color: #8C9AB4; font-size: 13px; font-weight: 600; }
.modal-tab-txt-active { color: #F7FAFF; }
.relay-card { background-color: #22304F; border-radius: 10px; padding: 12px; }
.relay-desc { color: #b6bcc6; font-size: 12px; line-height: 18px; flex-wrap: wrap; }
.relay-open-btn { height: 34px; background-color: #2BD4B0; border-radius: 10px; justify-content: center; align-items: center; margin-top: 10px; }
.relay-open-btn-txt { color: #F7FAFF; font-size: 13px; font-weight: 600; }
.relay-hint { flex-direction: row; align-items: center; margin-top: 10px; padding: 8px; padding-left: 10px; padding-right: 10px; background-color: #1B2745; border-radius: 10px; border-left-width: 3px; border-left-color: #8C9AB4; }
.relay-hint-txt { color: #b6bcc6; font-size: 12px; flex-wrap: wrap; }
.relay-actions { flex-direction: row; margin-top: 12px; height: 36px; padding-left: 6px; padding-right: 6px; }

/* ===== Ztai qqbot v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brandbar { height: 18px; flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; flex-shrink: 0; background-color: rgba(10, 18, 36, 0.72); border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.10); }
.zt-brand { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; }
.zt-brand-sp { flex: 1; }
.zt-brand-page { color: #8C9AB4; font-size: 10px; letter-spacing: 1px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.app { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
.sidebar { background-color: #0A1224; border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.nav-rail { background-color: #091020; border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.08); }
.rail-item { border-radius: 12px; }
.rail-active { background-color: rgba(43, 212, 176, 0.16); }
.rail-txt { color: #8C9AB4; }
.rail-txt-active { color: #9DF2DA; }
.side-header { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.search-topbar { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.06); }
.search-box { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 12px; }
.search-box-txt { color: #5E6E8C; }
.search-box-txt-active { color: #E6EEFC; }
.hdr-btn { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.hdr-btn-t { color: #A9B8D4; }
.tabs { background-color: #0A1224; border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.tabs-bottom { background-color: #0A1224; }
.tab-active { border-bottom-color: #2BD4B0; background-color: rgba(43, 212, 176, 0.08); }
.tab-txt { color: #8C9AB4; }
.tab-txt-active { color: #9DF2DA; }
.c-item { background-color: transparent; border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.05); }
.c-active { background-color: #121A2E; border-left-width: 3px; border-left-color: #2BD4B0; }
.c-name { color: #E6EEFC; }
.c-time { color: #8C9AB4; }
.c-preview { color: #8C9AB4; }
.badge { background-color: #FF6B61; }
.badge-t { color: #2A0B09; }
.empty-hint { justify-content: center; align-items: center; }
.empty-t { color: #8C9AB4; }
/* 聊天主区 */
.chat-zone { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0A1626 60%, #0C2030 100%); }
.empty-title { color: #E6EEFC; letter-spacing: 2px; }
.empty-desc { color: #8C9AB4; }
.empty-action { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.72); }
.empty-action-txt { color: #06251F; font-weight: bold; }
.bubble-other { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.bubble-self { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
.msg-text-other { color: #E6EEFC; }
.msg-text-self { color: #06251F; }
.msg-time { color: #8C9AB4; }
.msg-time-separator-text { color: #8C9AB4; }
.msg-system-text { color: #8C9AB4; }
.msg-send-status { color: #8C9AB4; }
.msg-sender { color: #8C9AB4; }
.load-more-btn { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 16px; }
.load-more-txt { color: #8C9AB4; }
.msg-unread-divider { border-top-color: rgba(157, 242, 218, 0.14); }
.msg-unread-divider-txt { color: #8C9AB4; }
.fab-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.16); }
.fab-badge { background-color: #FF6B61; border-color: #070B14; }
.fab-badge-txt { color: #2A0B09; }
.chat-info-capsule { background-color: rgba(18, 26, 46, 0.94); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.chat-info-capsule-title { color: #E6EEFC; }
.chat-info-capsule-sub { color: #8C9AB4; }
.chat-info-capsule-btn { background-color: #1B2745; }
/* 消息卡片（语音 / 文件 / 转发 / 视频） */
.msg-record { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.msg-record-playing { background-color: rgba(43, 212, 176, 0.18); border-color: rgba(43, 212, 176, 0.40); }
.msg-record-title { color: #E6EEFC; }
.msg-record-meta { color: #8C9AB4; }
.msg-file { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.msg-file-name { color: #E6EEFC; }
.msg-file-meta { color: #8C9AB4; }
.msg-file-action { color: #9DF2DA; }
.msg-file-progress-text { color: #8C9AB4; }
.msg-file-progress-track { background-color: rgba(255, 255, 255, 0.10); }
.msg-file-progress-bar { background-color: #2BD4B0; }
.msg-forward-title { color: #E6EEFC; }
.msg-forward-meta { color: #8C9AB4; }
.msg-video-txt { color: #E6EEFC; }
.msg-image-failed-txt { color: #8C9AB4; }
.msg-image-retry-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(255, 107, 97, 0.42); }
.msg-image-retry-txt { color: #FF6B61; }
/* 浮层 / 弹窗 */
.msg-menu-layer { background-color: rgba(4, 8, 20, 0.55); }
.msg-menu-box { background-color: rgba(18, 26, 46, 0.98); border-color: rgba(157, 242, 218, 0.16); }
.msg-menu-txt { color: #E6EEFC; }
.quick-card { background-color: #121A2E; border-color: rgba(157, 242, 218, 0.16); }
.quick-card-title { color: #E6EEFC; }
.quick-card-btn { background-color: #1B2745; }
.quick-card-btn-txt { color: #E6EEFC; }
.modal-overlay { background-color: rgba(4, 8, 20, 0.72); }
.modal-box { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.modal-title { color: #E6EEFC; letter-spacing: 2px; }
.field-label { color: #8C9AB4; }
.field-input { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.field-input-txt { color: #E6EEFC; }
.modal-divider { background-color: rgba(157, 242, 218, 0.10); }
.chat-settings-block { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.chat-settings-action-txt { color: #E6EEFC; }
.chat-settings-action-danger { background-color: rgba(255, 107, 97, 0.12); border-color: rgba(255, 107, 97, 0.42); }
.modal-btn { border-radius: 12px; }
.modal-btn-primary { background-color: #0E5A4E; border-width: 1px; border-color: rgba(157, 242, 218, 0.38); }
.modal-btn-danger { background-color: #FF6B61; }
.modal-btn-secondary { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.modal-btn-txt { color: #E6EEFC; font-weight: bold; }
/* 成员 / 申请 / 名片 */
.member-tab-active { background-color: #2BD4B0; }
.member-tab-txt-active { color: #06251F; }
.member-row { border-bottom-color: rgba(157, 242, 218, 0.08); }
.member-name { color: #E6EEFC; }
.member-sub { color: #8C9AB4; }
.member-refresh-txt { color: #9DF2DA; }
.req-title { color: #E6EEFC; }
.req-sub { color: #8C9AB4; }
.req-comment { color: #8C9AB4; }
.req-status { color: #3FD98B; }
.req-status-dim { color: #8C9AB4; }
.req-btn-accept { background-color: #0E5A4E; border-width: 1px; border-color: rgba(157, 242, 218, 0.38); }
.req-btn-reject { background-color: rgba(255, 107, 97, 0.16); border-width: 1px; border-color: rgba(255, 107, 97, 0.42); }
.req-btn-txt { color: #E6EEFC; }
.memcard-name { color: #E6EEFC; }
.memcard-sub { color: #8C9AB4; }
.memcard-sec-label { color: #8C9AB4; }
.memcard-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.memcard-btn-danger { background-color: rgba(255, 107, 97, 0.14); border-color: rgba(255, 107, 97, 0.42); }
.memcard-btn-txt { color: #E6EEFC; }
.relay-card { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.relay-desc { color: #8C9AB4; }
.relay-hint-txt { color: #8C9AB4; }
.relay-open-btn { background-color: #2BD4B0; }
.relay-open-btn-txt { color: #06251F; }
.modal-tabs { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.modal-tab-active { background-color: #2BD4B0; }
.modal-tab-txt { color: #8C9AB4; }
.modal-tab-txt-active { color: #06251F; }
.meme-tab-active { background-color: #2BD4B0; }
.meme-tab-txt { color: #8C9AB4; }
.meme-tab-txt-active { color: #06251F; }
.face-picker-name { color: #8C9AB4; }
.hist-pick-empty-txt { color: #8C9AB4; }
/* 图片查看器 / 表情 / 转发预览 */
.image-viewer-overlay { background-color: rgba(4, 8, 20, 0.96); }
.meme-picker-modal { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.meme-picker-label { color: #E6EEFC; }
.meme-picker-id { color: #8C9AB4; }
.forward-preview-modal { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.forward-item-sender { color: #E6EEFC; }
.forward-item-time { color: #8C9AB4; }
.forward-item-text { color: #E6EEFC; }
.reply-preview-modal { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.reply-preview-text { color: #E6EEFC; }
/* 启动罩子 */
.startup-cover { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
/* 补充：启动罩 / 通讯录底色 / 个人页 */
.startup-cover { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
.contact-scroller { background-color: #0A1224; }
.profile-page { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
.profile-side { background-color: #0A1224; border-right-color: rgba(157, 242, 218, 0.10); }
.profile-menu-active { background-color: #121A2E; }
.profile-menu-txt { color: #A9B8D4; }
.profile-menu-txt-active { color: #9DF2DA; }
.profile-side-name { color: #E6EEFC; }
.avatar-small { background-color: #16203A; }
.av-char { color: #9DF2DA; }
.chat-empty { background-color: transparent; }
.unread-overlay { background-color: rgba(43, 212, 176, 0.12); border-width: 1px; border-color: rgba(43, 212, 176, 0.40); }
.unread-overlay-txt { color: #9DF2DA; }
/* 补充：旧灰蓝色残留清理 + 标题字号 */
.avatar-profile-fallback { background-color: #0E5A4E; }
.search-add-btn:active { background-color: #24B99A; }
.online-count-bar { background-color: #0E1626; border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.group-op-bar { background-color: #0E1626; }
.group-op-btn { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.group-op-btn:active { background-color: #1B2745; }
.add-card-btn:active { background-color: #2A3B5C; }
.add-card-txt { color: #E6EEFC; }
.c-av-placeholder { background-color: #16203A; }
.c-av-placeholder-text { color: #9DF2DA; }
.msg-av-placeholder { background-color: #16203A; }
.msg-av-placeholder-text { color: #9DF2DA; }
.device-tag { background-color: rgba(124, 156, 245, 0.16); color: #A5B8FF; }
.bubble-selected { border-width: 1px; border-color: rgba(157, 242, 218, 0.45); }
.msg-sender { color: #8C9AB4; }
.msg-reply-txt { color: #8C9AB4; }
.msg-at-txt { color: #A5B8FF; }
.nick-text { color: #E6EEFC; }
.status-text { color: #E6EEFC; }
.sysnotice-readonly-txt { color: #8C9AB4; }
.chat-settings-action { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.chat-settings-action-danger { background-color: rgba(255, 107, 97, 0.12); border-color: rgba(255, 107, 97, 0.42); }
.member-tab-txt { color: #8C9AB4; }
.member-refresh { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.meme-tab-refresh { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.face-picker-item { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.hist-pick-row { background-color: #16203A; }
.hist-pick-name { color: #E6EEFC; }
.hist-pick-state { color: #FFB74D; }
.msg-image-failed { background-color: #1B2745; }
.msg-forward-action { color: #9DF2DA; }
.msg-recall-chip { color: #8C9AB4; }
.msg-record-icon { color: #E6EEFC; }
.msg-video-play { color: #9DF2DA; }
.msg-video-cover-hint { color: #8C9AB4; }
.msg-tip-txt { color: #8C9AB4; }
.msg-title-chip { background-color: rgba(124, 156, 245, 0.18); color: #A5B8FF; }
.msg-role-owner { background-color: rgba(255, 183, 77, 0.18); color: #FFB74D; }
.msg-role-admin { background-color: rgba(63, 217, 139, 0.16); color: #3FD98B; }
.member-role-owner { background-color: rgba(255, 183, 77, 0.18); color: #FFB74D; }
.member-role-admin { background-color: rgba(63, 217, 139, 0.16); color: #3FD98B; }
.req-entry-av-txt { color: #E6EEFC; }
.req-status-ok { color: #3FD98B; }
.msg-send-failed { color: #FF6B61; }
.fab-clear-images { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.fab-clear-images-txt { color: #8C9AB4; }
.img-pending-thumb-fab { background-color: #16203A; }
.img-pending-del-fab { background-color: #FF6B61; }
.img-pending-del-t-fab { color: #2A0B09; }
.bg-toggle-thumb { background-color: #9DF2DA; }
.empty-title { font-size: 18px; }
/* 补充：在线/离线语义色对齐 Ztai 色板 */
.status-online { color: #3FD98B; }
.status-offline { color: #FFB74D; }
.status-connected { color: #3FD98B; }
.status-disconnected { color: #FFB74D; }
.online-dot-c { background-color: #3FD98B; }
.search-add-txt { color: #06251F; }
.iv-save-txt { color: #06251F; }
/* 主确认键：亮薄荷渐变 + 深色字（新增 modal-btn-t-solid） */
.modal-btn-primary { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.72); }
.modal-btn-t-solid { color: #06251F; font-weight: bold; }
</style>
