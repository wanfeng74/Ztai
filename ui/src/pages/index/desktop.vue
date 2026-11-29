<template>
  <div class="wrapper">
    <div v-if="showStartupCover" class="startup-cover" :style="{ opacity: startupCoverOpacity }">
      <image class="startup-icon" :src="require('./src/res/desktop/ztai_logo.png')" :style="{ transform: 'scale(' + startupIconScale + ')' }"></image>
      <text class="startup-text">{{ startupStatusText }}</text>
    </div>
    <image v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg" :src="desktopImageBgSrc" resize="cover" />
    <div v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg-overlay"></div>
    <slider class="desktop-slider" vertical="true" infinite="false" :index="sliderIndex" auto-play="false" :scrollable="!lockDesktop" show-indicators="false">
      
      <!-- 第 1 页 -->
      <div class="page">
        <div class="home-head">
          <div class="home-brand-wrap">
            <text class="home-brand">Ztai</text>
            <text class="home-sub">v{{ appVersion }}</text>
          </div>
          <div class="home-head-spacer"></div>
          <text class="home-clock">{{ time }}</text>
          <div class="head-pill" v-if="updateStep === 'idle' || updateStep === 'ready'" @click="checkUpdate(false)">
            <text class="head-pill-txt">检查更新</text>
          </div>
          <div class="head-pill" v-if="updateStep === 'checking'">
            <text class="head-pill-txt">检查中…</text>
          </div>
          <div class="head-progress" v-if="updateStep === 'downloading'">
            <text class="head-progress-txt">下载 {{ updateProgress }}%</text>
          </div>
        </div>
        <div class="home-grid">
            <div class="h-app-item" @click="openApp('qq')">
              <image class="app-icon" :src="require('./src/res/desktop/qq2.png')" />
              <div class="app-label-chip"><text class="app-label">笔上 QQ</text></div>
            </div>
            <div class="h-app-item" @click="openApp('chaty')">
              <image class="app-icon" :src="require('./src/res/desktop/chaty1.png')" />
              <div class="app-label-chip"><text class="app-label">Chaty</text></div>
            </div>
            <div class="h-app-item" @click="openApp('bilibili')">
              <image class="app-icon" :src="require('./src/res/desktop/bili5.png')" />
              <div class="app-label-chip"><text class="app-label">哔哩</text></div>
            </div>
            <div v-if="enableFoods" class="h-app-item" @click="openApp('foods')">
              <image class="app-icon" :src="require('./src/res/desktop/meituan.icon.png')" />
              <div class="app-label-chip"><text class="app-label">外卖</text></div>
            </div>
            <div class="h-app-item" @click="openApp('rccws')">
              <image class="app-icon" :src="require('./src/res/desktop/yuanchengkongzhi.icon.png')" />
              <div class="app-label-chip"><text class="app-label">CC 远程</text></div>
            </div>
            <div class="h-app-item" @click="openApp('timetable')">
              <image class="app-icon" :src="require('./src/res/desktop/timetable1.png')" />
              <div class="app-label-chip"><text class="app-label">课程表</text></div>
            </div>
            <div class="h-app-item" @click="openApp('assis')">
              <image class="app-icon" :src="require('./src/res/desktop/assis0.png')" />
              <div class="app-label-chip"><text class="app-label">笔上 Ai</text></div>
            </div>
            <div class="h-app-item" @click="openApp('tools')">
              <image class="app-icon" :src="require('./src/res/desktop/tools0.png')" />
              <div class="app-label-chip"><text class="app-label">工具箱</text></div>
            </div>
            <div class="h-app-item" @click="openApp('camera')">
              <image class="app-icon" :src="require('./src/res/desktop/xj1.png')" />
              <div class="app-label-chip"><text class="app-label">拍照</text></div>
            </div>
            <div class="h-app-item" @click="openApp('gallery')">
              <image class="app-icon" :src="require('./src/res/desktop/xc1.png')" />
              <div class="app-label-chip"><text class="app-label">相册</text></div>
            </div>
            <div class="h-app-item" @click="openApp('settings')">
              <image class="app-icon" :src="require('./src/res/desktop/settings1.png')" />
              <div class="app-label-chip"><text class="app-label">设置</text></div>
            </div>
            <div v-if="loliMediaInstalled" class="h-app-item" @click="openApp('lolimedia')">
              <image class="app-icon" :src="require('./src/res/desktop/lolimedia.png')" />
              <div v-if="hasStoreUpdate('lolimedia')" class="app-badge"></div>
              <div class="app-label-chip"><text class="app-label">LoliMedio</text></div>
            </div>
            <div v-for="a in deskApps" :key="'dsk_' + a.id" class="h-app-item" @click="openDeskApp(a)">
              <image v-if="a.icon" class="app-icon" :src="a.icon" resize="cover"></image>
              <div v-else class="app-icon desk-app-fb"><text class="desk-app-fb-txt">{{ a.fallback }}</text></div>
              <div v-if="storeUpdateMap[a.id]" class="app-badge"></div>
              <div class="app-label-chip"><text class="app-label">{{ a.name }}</text></div>
            </div>
        </div>
        <div class="home-foot">
          <text class="home-foot-txt">上滑进入消息 · 点图标打开应用</text>
        </div>
      </div>

      <!-- 第 2 页 -->
      <div class="page">
        <div class="screen2-container">
          <div class="messages-section">
            <scroller class="msg-list" over-scroll="20" over-fling="20" @touchstart.stop @touchmove.stop @touchend.stop>
              <div class="msg-item" v-for="(msg, index) in desktopMessages" :key="index" @click="handleMessageClick(msg, index)">
                <div class="msg-icon-box" v-if="!msg.avatarUrl" :style="{ backgroundColor: msg.color }"><text class="msg-icon-txt">{{ msg.icon }}</text></div>
                <image class="msg-avatar" v-if="msg.avatarUrl" :src="msg.avatarUrl"></image>
                <div class="msg-content">
                  <div class="msg-title-row"><text class="msg-title">{{ msg.title }}</text><text class="msg-time">{{ msg.time }}</text></div>
                  <text class="msg-desc">{{ msg.desc }}</text>
                </div>
                <div class="msg-count-dot" v-if="msg.count && msg.count > 1"><text class="msg-count-txt">{{ msg.count > 99 ? '99+' : msg.count }}</text></div>
              </div>
            </scroller>
          </div>
          <div class="clock-section">
            <div class="clock-widget">
              <text class="time-text">{{ time }}</text>
              <div class="date-row">
                  <image v-if="chatyBgRunning" class="qq-status-icon" :src="require('./src/res/desktop/chaty1.png')" @click="openApp('chaty')" />
                <image v-if="qqBgRunning" class="qq-status-icon" :src="require('./src/res/desktop/qq2.png')" @click="openApp('qq')" />
                <image v-if="rccwsBgRunning" class="qq-status-icon" :src="require('./src/res/desktop/yuanchengkongzhi.icon.png')" @click="openApp('rccws')" />
                <text class="date-text">{{ date }}</text>
                <text v-if="nextClassText" class="next-class-text" @click="openApp('timetable')">{{ nextClassText }}</text>
              </div>
              <!-- ★ 正太云账户状态（自 settings 迁移，进入桌面自动验证登录） -->
              <div class="account-status-row" @click="openAccountPage">
                <image v-if="isLoggedIn && userInfo.avatar" class="account-status-avatar" :src="userInfo.avatar"></image>
                <div class="account-status-avatar account-status-avatar-fallback" v-else>
                  <text v-if="isLoggedIn" class="account-status-avatar-txt">{{ (userInfo.nick || '?')[0] }}</text>
                  <image v-else class="account-status-cloud" :src="require('./src/res/imgs/ztai_cloud.png')"></image>
                </div>
                <text class="account-status-name">{{ isLoggedIn ? (userInfo.nick || '已登录') : '未登录' }}</text>
                <text class="account-status-money" v-if="isLoggedIn">{{ userInfo.money || 0 }}g</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 第 3 页：播控中心 -->
      <div class="page">
        <div class="media-card">
          <image class="bg-image" resize="cover" :src="blurredBgImage" />
          <div class="bg-overlay"></div>
          <div class="media-content">
            <div class="media-left">
              <div class="info-area">
                <image class="cover" :src="nowPlaying.cover || 'https://img.icons8.com/color/96/music-record.png'" @click="onCoverClick" />
                <div class="text-area">
                  <text class="song-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
                  <text class="song-subtitle">{{ nowPlaying.singer_text || 'QQ音乐 - 桌面播控' }}</text>
                </div>
              </div>
              <div class="progress-area">
                <seekbar class="audio-seekbar" :min="0" :max="normalizedAudioDuration" :value="currentDisplayAudioTime"
                  active-color="#9DF2DA" background-color="rgba(255, 255, 255, 0.1)"
                  :track-size="6" :handle-size="16" handle-color="#F7FAFF"
                  @changing="onAudioSeekChanging" @change="onAudioSeekChange" />
                <div class="time-text-box"><text class="time-text-small">{{ formatMs(currentDisplayAudioTime) }}</text><text class="time-text-small">{{ formatMs(normalizedAudioDuration) }}</text></div>
              </div>
              <div class="control-area">
                <div class="btn-text-group">
                  <text class="btn-text" @click="togglePlayMode">{{ playModeText }}</text>
                  <text class="btn-text btn-speed" @click="cycleSpeed">{{ speedLabel }}</text>
                </div>
                <div class="btn-icon" @click="playPrev">
                  <image class="btn-icon-img" :src="require('./src/res/svg/front.png')" mode="aspectFit" />
                </div>
                <div class="btn-play" @click="togglePlayPause">
                  <image class="btn-play-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" mode="aspectFit" />
                </div>
                <div class="btn-icon" @click="playNext">
              <image class="btn-icon-img btn-icon-img-next" :src="require('./src/res/svg/front.png')" mode="aspectFit" />
            </div>
            <text class="btn-text" @click="openQueueDrawer">列表</text>
            <text class="btn-text" @click="openPlaylistDrawer">歌单</text>
          </div>
        </div>
        <div class="media-right">
              <div v-if="parsedLyrics.length === 0" class="lyric-mask empty-lyric">
                <text class="lyric-line">上滑/下滑切换桌面</text>
                <text class="lyric-line lyric-active" :style="statusStyle">{{ statusText }}</text>
                <text class="lyric-line">桌面后台播放引擎已就绪</text>
              </div>
              <div v-else class="lyric-mask">
                <div class="lyric-wrapper" :style="lyricTransform">
                  <text v-for="(line, index) in parsedLyrics" :key="index" class="lyric-line" :class="[index === currentLyricIndex ? 'lyric-active' : '']">{{ line.text || ' ' }}</text>
                </div>
              </div>
            </div>
          </div>
          <div v-if="showQueue" class="queue-overlay" :class="{'queue-overlay-show': drawerVisible}" @click="closeQueueDrawer">
            <div class="queue-drawer" :class="{'queue-drawer-show': drawerVisible}" @click.stop="">
              <div class="queue-header">
                <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
                <div class="queue-header-actions">
                  <text class="queue-clear" @click="clearDesktopQueue">清空</text>
                </div>
              </div>
              <scroller ref="queueScroller" class="queue-scroll">
                <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空，请去音乐 App 添加</text></div>
                <div
                  v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
                  :key="'q' + qi"
                  :ref="queueItemRef(qi)"
                  class="queue-item"
                  :class="{ 'queue-item-active': qi === playQueueIdx }"
                  @click="jumpToQueue(qi)"
                >
                  <div class="queue-item-main">
                    <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#9DF2DA', fontWeight: 'bold' } : {}">{{ qs.title || '未知歌曲' }}</text>
                    <text class="queue-item-sub">{{ qs.singer_text || '未知歌手' }}</text>
                  </div>
                  <div class="queue-remove-btn" @click.stop="removeDesktopQueueItem(qi)">
                    <text class="queue-remove-txt">移除</text>
                  </div>
                </div>
              </scroller>
            </div>
          </div>
          <div v-if="showPlaylistDrawer" class="pl-overlay" :class="{'pl-overlay-show': playlistDrawerVisible}" @click="closePlaylistDrawer">
            <div class="pl-drawer" :class="{'pl-drawer-show': playlistDrawerVisible}" @click.stop="">
              <!-- 歌单列表视图 -->
              <div v-if="playlistViewMode === 'list'" class="pl-view">
                <div class="pl-header">
                  <text class="pl-title">本地歌单 ({{ playlists.length }})</text>
                  <div class="pl-header-actions">
                    <text class="pl-create" @click="createPlaylistByInput">新建</text>
                  </div>
                </div>
                <scroller class="pl-scroll">
                  <div v-if="playlists.length === 0" class="pl-empty"><text class="pl-empty-txt">暂无歌单，点右上角「新建」</text></div>
                  <div v-for="(pl, pi) in playlists" :key="'pl' + pi" class="pl-item" @click="openPlaylistDetail(pl.id)">
                    <div class="pl-item-main">
                      <text class="pl-item-name">{{ pl.name || '未命名歌单' }}</text>
                      <text class="pl-item-sub">{{ totalPlaylistSongs(pl) }} 首歌曲</text>
                    </div>
                    <div class="pl-item-actions">
                      <text class="pl-mng-btn" @click.stop="managePlaylist(pl.id)">管理</text>
                    </div>
                  </div>
                </scroller>
              </div>
              <!-- 歌单详情视图 -->
              <div v-else class="pl-view">
                <div class="pl-header">
                  <text class="pl-back" @click="closePlaylistDetail">‹ 返回</text>
                  <text class="pl-title pl-title-detail">{{ activePlaylistName }}</text>
                  <div class="pl-header-actions">
                    <text class="pl-create" @click="playPlaylist(activePlaylistId, 0)">播放全部</text>
                  </div>
                </div>
                <scroller class="pl-scroll">
                  <div v-if="activePlaylistSongs.length === 0" class="pl-empty"><text class="pl-empty-txt">暂无歌曲，去音乐 App 添加</text></div>
                  <div v-for="(s, si) in activePlaylistSongs" :key="'s' + si" class="pl-song" @click="playPlaylistSong(activePlaylistId, si)">
                    <div class="pl-song-main">
                      <text class="pl-song-title">{{ s.title || '未知歌曲' }}</text>
                      <text class="pl-song-sub">{{ s.singer_text || '未知歌手' }} · {{ formatMs(s.duration_ms || s.duration || 0) }}</text>
                    </div>
                    <div class="pl-song-actions">
                      <text class="pl-song-move" @click.stop="movePlaylistSong(si, -1)">上移</text>
                      <text class="pl-song-move" @click.stop="movePlaylistSong(si, 1)">下移</text>
                      <text class="pl-song-remove" @click.stop="removePlaylistSong(si)">移除</text>
                    </div>
                  </div>
                </scroller>
              </div>
            </div>
          </div>
        </div>
      </div>

    </slider>

    <div v-if="showLockDialog" class="update-popup-overlay" @click="cancelLockDesktop">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">是否锁定在播控页面？</text>
        <text class="popup-desc">锁定后将禁止轮番图滚动，始终停留在播控页面。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="cancelLockDesktop">取消</text>
          <text class="popup-btn btn-now" @click="confirmLockDesktop">确定</text>
        </div>
      </div>
    </div>

    <!-- 歌单管理弹窗 -->
    <div v-if="showPlaylistManageDialog" class="update-popup-overlay" @click="closePlaylistManageDialog">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">管理歌单</text>
        <text class="popup-desc">{{ playlistManageTargetName }}</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="renamePlaylistByInput">重命名</text>
          <text class="popup-btn btn-now" @click="askDeletePlaylist">删除</text>
        </div>
      </div>
    </div>

    <!-- 删除歌单确认弹窗 -->
    <div v-if="showPlaylistDeleteDialog" class="update-popup-overlay" @click="cancelDeletePlaylist">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">删除歌单</text>
        <text class="popup-desc">确定删除「{{ playlistManageTargetName }}」？删除后不可恢复。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="cancelDeletePlaylist">取消</text>
          <text class="popup-btn btn-now" @click="doDeletePlaylist">删除</text>
        </div>
      </div>
    </div>

    <div v-if="showBetaDialog" class="update-popup-overlay" @click="showBetaDialog = false">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">提示</text>
        <text class="popup-desc">非内测账户无法使用</text>
        <div class="popup-actions">
          <text class="popup-btn btn-now" @click="showBetaDialog = false">确定</text>
        </div>
      </div>
    </div>

    <div v-if="showUpdatePopup" class="update-popup-overlay update-popup-overlay-topmost">
      <div class="update-popup-card">
        <text class="popup-title">发现新版本 v{{ latestVersion }}</text>
        <text class="popup-desc">新版本已自动下载完成，是否立即重启软件以完成更新？</text>
        <div class="popup-actions">
          <text class="popup-btn btn-now" @click="installNow">立即重启</text>
        </div>
      </div>
    </div>

    <!-- 悬浮小球被删除 -->

    <!-- 控制中心下拉面板 -->
    <modal
      v-if="showControlPanel"
      class="cp-modal"
      :floating="true"
      :focusable="true"
      :cancelable="false"
      :touch-through="false"
      @dismiss="closeControlPanel"
    >
      <div class="cp-overlay" @click="closeControlPanel">
        <div class="cp-panel" :class="controlPanelAnimClass" @click.stop="">
          <div class="cp-content">
            <!-- 左侧：消息列表 -->
            <div class="cp-left">
              <text class="cp-section-title">通知中心</text>
              <scroller class="cp-msg-list" show-scrollbar="false">
                <div v-if="desktopMessages.length === 0" class="cp-empty-msg">
                  <text class="cp-empty-txt">暂无通知</text>
                </div>
                <div class="cp-msg-item" v-for="(msg, index) in desktopMessages" :key="index" @click="handleMessageClick(msg, index)">
                  <div class="cp-msg-icon-box" v-if="!msg.avatarUrl" :style="{ backgroundColor: msg.color }"><text class="cp-msg-icon-txt">{{ msg.icon }}</text></div>
                  <image class="cp-msg-avatar" v-if="msg.avatarUrl" :src="msg.avatarUrl"></image>
                  <div class="cp-msg-content">
                    <div class="cp-msg-title-row"><text class="cp-msg-title">{{ msg.title }}</text><text class="cp-msg-time">{{ msg.time }}</text></div>
                    <text class="cp-msg-desc">{{ msg.desc }}</text>
                  </div>
                  <div class="cp-msg-count-dot" v-if="msg.count && msg.count > 1"><text class="cp-msg-count-txt">{{ msg.count > 99 ? '99+' : msg.count }}</text></div>
                </div>
              </scroller>
            </div>
            <!-- 右侧：控制按钮 -->
            <div class="cp-right">
              <text class="cp-section-title">控制中心</text>
              <div class="cp-grid">
                <div class="cp-btn" @click="doScreenshot">
                  <image class="cp-btn-icon" :src="require('./src/res/desktop/settings1.png')" />
                  <text class="cp-btn-txt">截屏</text>
                </div>
                <div class="cp-btn" @click="doCamera">
                  <image class="cp-btn-icon" :src="require('./src/res/desktop/xj1.png')" />
                  <text class="cp-btn-txt">相机</text>
                </div>
                <div class="cp-btn cp-btn-active" @click="doPlayPause">
                  <image class="cp-btn-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" />
                  <text class="cp-btn-txt">{{ audioPlaying ? '暂停' : '播放' }}</text>
                </div>
                <div class="cp-btn" @click="doNext">
                  <image class="cp-btn-icon" :src="require('./src/res/svg/front.png')" style="transform: rotate(180deg);" />
                  <text class="cp-btn-txt">下一首</text>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </modal>

    <modal
      v-if="globalNotificationVisible"
      class="chaty-popup-modal"
      :floating="true"
      :focusable="true"
      :cancelable="true"
      :touch-through="false"
      @dismiss="dismissGlobalNotification"
    >
      <div class="chaty-popup-overlay" :class="[globalNotificationClosing ? 'chaty-popup-overlay-closing' : '']" @click="dismissGlobalNotification"></div>
      <div class="chaty-popup-stage">
        <div class="chaty-popup-card" :class="[globalNotificationClosing ? 'chaty-popup-card-closing' : '', globalNotificationExpanded ? 'chaty-popup-card-expanded' : 'chaty-popup-card-compact', globalNotificationData.image ? 'chaty-popup-card-shot' : '']">
          
          <!-- 胶囊模式 -->
          <div v-if="!globalNotificationExpanded" class="chaty-popup-compact" @click="expandGlobalNotification">
            <image class="chaty-popup-compact-icon" :src="getIslandIcon(globalNotificationData)" />
            <text class="chaty-popup-compact-text">{{ shortNotificationText }}</text>
          </div>

          <!-- 展开模式 -->
          <div v-if="globalNotificationExpanded" class="chaty-popup-expanded">
            <div class="chaty-popup-head">
              <image class="chaty-popup-icon" :src="getIslandIcon(globalNotificationData)" />
              <text class="chaty-popup-app">{{ globalNotificationData.title || '系统通知' }}</text>
            </div>
            <text class="chaty-popup-title">{{ globalNotificationData.desc || '你有一条新的消息' }}</text>
            <image v-if="globalNotificationData.image" class="chaty-popup-shot" :src="globalNotificationData.image" resize="cover" @click="openGlobalNotification"></image>
            <text class="chaty-popup-desc" v-if="globalNotificationData.count > 1">共 {{ globalNotificationData.count }} 条未读</text>
            <div class="chaty-popup-actions">
              <text class="chaty-popup-btn chaty-popup-btn-secondary" @click="dismissGlobalNotification">稍后</text>
              <text class="chaty-popup-btn chaty-popup-btn-primary" @click="openGlobalNotification">立即查看</text>
            </div>
          </div>

        </div>
      </div>
    </modal>

    <!-- 长按 HOME 后台面板（v2.0.57 改版，原简易多任务页）：左列=迷你播控+消息
         列表（chaty 会话，未读置顶预览），右列=后台进程，LoliAPP 入口置顶常驻。
         灵动岛同款 floating modal 置顶；进程点击原地 navTo 切换——目标进程不结束、
         本会话播放/状态原样保留。长按 1.2s 到点即显（守护 curl /mt，v2.0.47 起
         按下即起看门狗，不再等松开）。 -->
    <modal
      v-if="mtVisible"
      class="chaty-popup-modal"
      :floating="true"
      :focusable="true"
      :cancelable="true"
      :touch-through="false"
      @dismiss="dismissMultitask"
    >
      <div class="chaty-popup-overlay" @click="dismissMultitask"></div>
      <div class="chaty-popup-stage">
        <div class="chaty-popup-card chaty-popup-card-expanded mt-card">
          <div class="chaty-popup-head">
            <text class="chaty-popup-app">后台面板</text>
          </div>
          <div class="mt-body">
            <!-- 左列：迷你播控 + 消息列表 -->
            <div class="mt-side">
              <!-- v2.0.63：LoliMedia 在播时播控整组切换到媒体引擎（lmc_ext_state
                   跨应用通道），标题/副题/按钮全走 mtPlayerView 视图模型 -->
              <div class="mt-player">
                <text class="mt-player-title">{{ mtPlayerView.title || '未在播放' }}</text>
                <text class="mt-player-sub">{{ mtPlayerView.sub }}</text>
                <div class="mt-ctrl">
                  <div class="mt-ctrl-btn" @click="mtCtrl('prev')">
                    <image class="mt-ctrl-img mt-ctrl-flip" :src="require('./src/res/svg/front.png')"></image>
                  </div>
                  <div class="mt-ctrl-btn mt-ctrl-main" @click="mtCtrl('toggle')">
                    <image class="mt-ctrl-img" :src="mtPlayerView.playing ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')"></image>
                  </div>
                  <div class="mt-ctrl-btn" @click="mtCtrl('next')">
                    <image class="mt-ctrl-img" :src="require('./src/res/svg/front.png')"></image>
                  </div>
                </div>
              </div>
              <div class="mt-msgs">
                <text class="mt-sec">消息</text>
                <div v-for="c in mtMessages" :key="c.type + '_' + c.id" class="mt-msg" @click="mtOpenChaty">
                  <div class="mt-msg-main">
                    <text class="mt-msg-name">{{ c.name || '会话' }}</text>
                    <text class="mt-msg-last">{{ c.lastMsg || '（无内容）' }}</text>
                  </div>
                  <text v-if="c.unread > 0" class="mt-msg-badge">{{ c.unread > 99 ? '99+' : c.unread }}</text>
                </div>
                <text v-if="!mtMessages.length" class="mt-msg-none">暂无会话</text>
              </div>
            </div>
            <!-- 右列：后台进程；LoliAPP 置顶常驻（不受桌面是否被盖影响，点了
                 已在前台就只收面板，不做自导航防重入 onShow） -->
            <div class="mt-procs">
              <div class="mt-proc mt-proc-pin" @click="mtGoHome">
                <image class="mt-proc-icon" :src="require('./src/res/desktop/settings1.png')"></image>
                <div class="mt-proc-info">
                  <text class="mt-proc-name">Ztai</text>
                  <text class="mt-proc-desc">主程序 · 置顶常驻</text>
                </div>
              </div>
              <div v-for="task in mtTasks" :key="task.key" class="mt-proc" @click="mtSwitchTo(task)">
                <image class="mt-proc-icon" :src="task.icon"></image>
                <div class="mt-proc-info">
                  <text class="mt-proc-name">{{ task.name }}</text>
                  <text class="mt-proc-desc">{{ task.desc }}</text>
                </div>
              </div>
              <text v-if="!mtTasks.length" class="mt-msg-none">无其他后台进程</text>
            </div>
          </div>
          <!-- v2.0.61：取消按钮删了——点遮罩/再按 HOME 即可收板，按钮占高度白费 -->
        </div>
      </div>
    </modal>

    <!-- 双键截屏·手机风格预览（v2.0.20）：截图落地后全屏显示，先快后慢缩 10%
         露出白色边框，再整体淡出（灵动岛同款悬浮合成通道，跨应用置顶）。
         点击任意处进图库查看。 -->
    <modal
      v-if="dualkeyPreviewVisible"
      class="shot-preview-modal"
      :floating="true"
      :focusable="false"
      :cancelable="false"
      :touch-through="false"
    >
      <div class="shot-preview-root" @click="openDualkeyPreview">
        <div class="shot-preview-frame"></div>
        <image class="shot-preview-img" :src="dualkeyPreviewPath" resize="cover"></image>
      </div>
    </modal>

    <!-- 悬浮键盘（v1.22.8）：跨应用键盘请求不再 navTo 跳页——本桌面页后台轮询
         Datas 键 kb_ext_pending，发现请求即点亮此 modal（灵动岛同款置顶合成通道，
         浮在调用方应用上方），输入完成写 kb_ext_result_<kbReq> 后关闭。
         全程零应用切换，调用方页面原地不动。 -->
    <modal
      v-if="floatingKbVisible"
      class="floating-kb-modal"
      :floating="true"
      :focusable="true"
      :cancelable="false"
      :touch-through="false"
    >
      <keyboard-comp
        :page-data="floatingKbOptions"
        :page-bridge="desktopBridge"
        :floating="true"
        @done="onFloatingKbDone"
      ></keyboard-comp>
    </modal>

    <!-- 悬浮相册（v2.0.61）：跨应用选图不再 navTo 跳页——与悬浮键盘同构，
         置顶弹层盖在调用方应用上方，选完/取消经 HTTP /gl 响应回传。
         Datas 键 gl_ext_pending 轮询是旧版调用方（Shell printf）的兜底通道。 -->
    <modal
      v-if="floatingGalleryVisible"
      class="floating-gl-modal"
      :floating="true"
      :focusable="true"
      :cancelable="false"
      :touch-through="false"
    >
      <gallery-comp
        :page-data="floatingGlOptions"
        :page-bridge="desktopBridge"
        :floating="true"
        @done="onFloatingGalleryDone"
      ></gallery-comp>
    </modal>


  </div>
</template>

<script>
import { musicMixin } from '../../res/music.js';
import { qqBgMixin } from '../../res/qqbot.js';
import { chatyBgMixin } from '../../res/chaty.js';
import { rccBgMixin } from '../../rccws.js';
import { rckxBgMixin } from '../../rckx.js';
import { otherMixin, readLocalApps } from '../../res/other.js';
import { playlistMixin } from '../../res/playlist.js';
import {
  clearDesktopActivity,
  markDesktopActivity,
  readDesktopActivity,
  writeDesktopRuntimeStatus
} from '../../res/activity-status.js';
import { APP_VERSION2_URL, AUTH_GET_URL, AUTH_LOGIN_URL, createAppDownloadUrl, openKeyboard, pushDesktopNotification, SHOP_LIST_URL } from '../../res/base.js';
import { nowVersion, isCvi, isRka } from '../../res/version.js';
import { dualkeyStart, dualkeyStop } from '../../res/dualkey.js';
import { TT_DB_KEY, ttNormalize, ttDesktopText } from '../../res/timetable.js';
import KeyboardComp from '../tools/keyboard.vue';
import GalleryComp from '../tools/gallery.vue';

// Dbase.appendLog 是同步落盘（ensure_directory + fopen/fwrite/fclose），排查启动耗时才打开
const DESKTOP_TRACE = false;

export default {
  name: 'desktop',
  components: { KeyboardComp, GalleryComp },
  mixins: [musicMixin, qqBgMixin, chatyBgMixin, rccBgMixin, rckxBgMixin, otherMixin, playlistMixin],
  
  data() {
    return {
      appVersion: nowVersion || 'V1.2.0',
      // rccws 通知头像：.js 模块里 require png 打包器不解析（rccws.js 里
      // 曾静默失败 → 桌面消息橙色色块 / 灵动岛设置图标），页面注入给 mixin
      rcIconUrl: require('./src/res/desktop/yuanchengkongzhi.icon.png'),
      desktopMessages: [],
      time: '12:00', 
      date: '10 月 24 日 星期四', 
      timer: null,
      Shell: null,
      desktopLyricOffsetSeconds: 2,
      desktopImageBgEnabled: true,
      desktopImageBgPath: '',
      enableShell: false,
      loliMediaInstalled: false,
      deskApps: [],
      // 商店应用更新表：{appid: {id,name,version,devVersion,url}}——桌面图标红点数据源
      storeUpdateMap: {},
      enableFoods: false,
      // ★ 常驻 Chaty 引擎持有者：退出桌面页不停引擎（原生 Stop 只置 enabled=false
      //   但引擎线程仍活着，重进 Start 会 join 死锁 -> 系统死机），保持常驻
      keepChatyEngineAlive: true,

      latestVersion: '',
      nextClassText: '',
      updateStep: 'idle',
      updateProgress: 0,
      dlHandle: null,
      dlPollTimer: null,
      dlShellPid: '',
      downloadSavedPath: '',
      showUpdatePopup: false,
      showStartupCover: true,
      startupCoverOpacity: 1,
      startupIconScale: 0.5,
      startupStatusText: '正在启动...',
      startupScaleTimer: null,
      startupCheckTimer: null,
      startupFadeTimer: null,

      coverClickCount: 0,
      lockDesktop: false,
      showLockDialog: false,
      showBetaDialog: false,
      displayQueueLimit: 20,
      drawerVisible: false,
      showPlaylistDrawer: false,
      playlistDrawerVisible: false,
      playlistViewMode: 'list',
      activePlaylistId: '',
      showPlaylistManageDialog: false,
      showPlaylistDeleteDialog: false,
      playlistManageTargetId: '',
      desktopStatusMonitorTimer: null,
      lastDesktopRuntimeStatusStr: '',

      isAudioDragging: false,
      dragAudioTime: 0,

      // 悬浮键盘（跨应用输入，灵动岛同款置顶弹层）
      desktopBridge: null,
      floatingKbVisible: false,
      floatingKbOptions: {},
      floatingKbPollTimer: null,
      floatingKbLastTs: 0,
      floatingKbLastHeartbeatAt: 0,
      floatingKbOpenedAt: 0,

      // 悬浮相册（跨应用选图，v2.0.61）：与悬浮键盘同构的置顶弹层 + HTTP /gl
      floatingGalleryVisible: false,
      floatingGlOptions: {},
      floatingGlLastTs: 0,
      floatingGlOpenedAt: 0,
      glHttpPending: null,

      // 双键截屏·手机风格全屏预览（v2.0.20）：全屏显示→先快后慢缩 10% 露白边→淡出
      dualkeyPreviewVisible: false,
      dualkeyPreviewPath: '',

      // 简易多任务页（v2.0.45）：长按 HOME 由 loli_dualkey.sh curl /mt 触发
      // （v2.0.47 到点即显不等松开），灵动岛同款置顶 modal，横排卡片列出后台
      // 存活应用，点击原地 navTo 切换不杀会话
      mtVisible: false,
      mtTasks: [],
      // v2.0.63：LoliMedia 媒体引擎跨应用播控快照（lmc_ext_state，null=媒体不在播）
      mtExtPlayer: null,

      // jsapi httpserver 通道（v1.22.9）：原生模块存在则请求/结果全程 HTTP 长轮询，
      // kb_ext_pending 文件轮询退为旧版调用方兜底。模块名与原生侧注册名必须一致。
      kbHttpServer: null,
      kbHttpPending: null,

      globalNotificationVisible: false,
      globalNotificationClosing: false,
      globalNotificationExpanded: false,
      globalNotificationExpandAnimating: false,
      globalNotificationData: {},

      showControlPanel: false,
      controlPanelAnimClass: '',
      desktopTraceStartAt: 0,
      desktopTraceLastAt: 0,
      desktopTraceSeq: 0,
      desktopTraceBuffer: [],
      desktopLogFilePath: '',

      // ===== 正太云账户系统（自 settings.vue 迁移，进入桌面自动验证登录）=====
      isLoggedIn: false,
      loginRefreshLoading: false,
      userInfo: {
        id: '',
        chaty_id: '',
        nick: '',
        avatar: '',
        money: 0,
        point: 0,
        power: 0,
        powerText: '普通用户',
        cookie: '',
        pw: '' // 保存密码用于自动刷新 cookie
      },
      lastAuthVerifyAt: 0 // 自动验证节流时间戳（30s 内不重复请求）
    }
  },

  computed: {
    // v2.0.57 长按 HOME 面板：左列消息列表=chaty 会话按最后时间倒序取前 4，
    // 带未读角标（chatList 来自 chatyBgMixin，_syncChatListFromDB 落最新）
    mtMessages() {
      var list = Array.isArray(this.chatList) ? this.chatList.slice() : [];
      list.sort(function (a, b) { return (b && b.lastTime || 0) - (a && a.lastTime || 0); });
      return list.slice(0, 4);
    },
    // 迷你播控副标题：状态文本与桌面播放器 statusText 同款口径（v2.0.63 起
    // 媒体引擎在播时由 mtPlayerView 整组接管，本 computed 只剩本应用引擎分支）
    mtPlayerSub() {
      var np = this.nowPlaying || {};
      if (np.quality === 'loading') return '正在解析音频…';
      if (np.quality === 'error') return '播放失败，已跳过';
      if (this.audioPlaying) return np.singer_text || '正在播放';
      if (this.audioPaused) return '已暂停';
      return 'QQ音乐 · 桌面播控';
    },
    // v2.0.63 面板迷你播控视图模型：LoliMedia 媒体引擎在播（lmc_ext_state 新鲜
    // 且有歌）→ 整组用媒体状态；本应用引擎在播 → 原口径；否则未在播放
    mtPlayerView() {
      var ext = this.mtExtPlayer;
      if (ext && ext.title) {
        return {
          title: ext.title,
          sub: ext.playing ? (ext.singer || '正在播放') : '已暂停',
          playing: !!ext.playing,
          ext: true
        };
      }
      return {
        title: (this.nowPlaying && this.nowPlaying.title) || '',
        sub: this.mtPlayerSub,
        playing: !!this.audioPlaying,
        ext: false
      };
    },
    currentDisplayAudioTime() {
      var time = this.isAudioDragging ? this.dragAudioTime : this.audioPosition;
      var duration = this.normalizedAudioDuration;
      if (duration > 0 && time > duration) return duration;
      return time;
    },
    normalizedAudioDuration() {
      if (typeof this.normalizeDurationToMs === 'function') {
        return this.normalizeDurationToMs(this.audioDuration);
      }
      return this.audioDuration || 0;
    },
    shortNotificationText() {
      var desc = this.globalNotificationData.desc || '';
      var title = this.globalNotificationData.title || '';
      var route = this.globalNotificationData.route || '';
      if (route === 'bilibili' || title.indexOf('哔哩') !== -1 || route === 'assis' || title.indexOf('AI ') === 0) {
        return desc || title || '应用通知';
      }
      if (desc.indexOf('群') !== -1 || desc.indexOf('@') !== -1) {
        return title + ' 收到一条群聊@';
      } else if (desc.indexOf('私信') !== -1 || desc.indexOf('好友') !== -1) {
        return title + ' 收到一条私信';
      } else {
        return title + ' 收到一条新消息';
      }
    },
    // ★ 修复1：用 mixin 的实际连接状态判断，而不是硬编码
    qqBgRunning() {
      // 必须后台模式开启 + 实际连接成功 + 桌面有QQ相关消息
      return this.qqBgEnabled === true && this.qqBgConnected === true;
    },
    chatyBgRunning() {
      return this.chatyBgEnabled === true && this.chatyBgConnected === true;
    },
    // CC 远程后台引擎在跑：桌面时钟旁挂图标，点击直达
    rccwsBgRunning() {
      return this.rcBgEnabled === true && this.rcBgConnected === true;
    },
    blurredBgImage() {
      var cover = this.nowPlaying.cover || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=1000&auto=format&fit=crop';
      return 'https://api.loliyc.com/blur?radius=200&url=' + encodeURIComponent(cover);
    },

    sliderIndex() {
      return this.lockDesktop ? 2 : 1;
    },

    desktopImageBgSrc() {
      var p = String(this.desktopImageBgPath || '').trim();
      if (!p) return require('./src/res/desktop/ztai_wallpaper.png');
      if (/^https?:\/\//i.test(p)) return p;
      if (/^file:\/\//i.test(p)) return p;
      return 'file://' + p;
    },
    activePlaylistSongs() {
      var pl = this.playlistById(this.activePlaylistId);
      return pl && Array.isArray(pl.songs) ? pl.songs : [];
    },
    activePlaylistName() {
      var pl = this.playlistById(this.activePlaylistId);
      return pl ? (pl.name || '未命名歌单') : '';
    },
    playlistManageTargetName() {
      var pl = this.playlistById(this.playlistManageTargetId);
      return pl ? (pl.name || '未命名歌单') : '';
    }
  },

  watch: {
    // 监听移除，接管显示隐藏
  },

  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },

  mounted() {
    this.resetDesktopTraceSession('desktop mounted');
    this.$nextTick(() => {
      this.logDesktopTrace('mounted_next_tick');
      var M = null;
      try { M = require('bridge'); } catch(e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      this.desktopBridge = M; // 悬浮键盘组件用（组件可能进共享 chunk，那里 require 拿不到）
      this.logDesktopTrace('bridge_resolved', 'hasBridge=' + (!!M));
      this.startFloatingKbPoll();
      this.startKbHttpServer();
      this.scheduleDualkeyDaemonEnsure();

      var self = this;
      this.startStartupSequence(function() {
        self.logDesktopTrace('startup_sequence_done');
        setTimeout(function() {
          self.logDesktopTrace('initDesktop_call_begin');
          self.initDesktop(M);
          self.logDesktopTrace('initDesktop_call_end');
          setTimeout(function() {
            self.logDesktopTrace('runStartupVersionFlow_call_begin');
            self.runStartupVersionFlow();
            self.logDesktopTrace('runStartupVersionFlow_call_end');
          }, 30);
        }, 30);
      });
    });
  },
  
    beforeDestroy() {
    if (this._lmRetryTimer) { clearTimeout(this._lmRetryTimer); this._lmRetryTimer = null; }
    if (this.floatingKbPollTimer) { clearTimeout(this.floatingKbPollTimer); this.floatingKbPollTimer = null; }
    if (this._dualkeyPreviewTimer) { clearTimeout(this._dualkeyPreviewTimer); this._dualkeyPreviewTimer = null; }
    if (this._dualkeyEnsureTimer) { clearTimeout(this._dualkeyEnsureTimer); this._dualkeyEnsureTimer = null; }
    if (this._shopInstallBound && this._shopInstallHandler) {
      try { $falcon.off('shop_app_installed', this._shopInstallHandler); } catch (e) {}
    }
    if (this.timer) clearInterval(this.timer);
    if (this.updateTimer) clearInterval(this.updateTimer);
    if (this.audioInfoTimer) clearInterval(this.audioInfoTimer);
    this.stopDlPoll();
    this.clearStartupTimers();
    this.stopDesktopStatusMonitor();
    
    if (typeof $falcon !== 'undefined') {
      if (this._musicCommandBound) $falcon.off('music_command', this._musicCommandBound);
      if (this._notificationPushedBound) $falcon.off('desktop_notification_pushed', this._notificationPushedBound);
      if (this._globalNotificationBound) $falcon.off('show_global_notification_modal', this._globalNotificationBound);
    }

    writeDesktopRuntimeStatus(this, null);
  },
  
  methods: {
    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },
    onAudioSeekChanging(e) {
      var val = this.getEventValue(e); if (val < 0) return;
      this.isAudioDragging = true;
      this.dragAudioTime = val;
    },
    onAudioSeekChange(e) {
      var val = this.getEventValue(e);
      this.isAudioDragging = false;
      if (val < 0) return;
      if (this.$videoPlayer && typeof this.$videoPlayer.seekAudio === 'function') {
        try { this.$videoPlayer.seekAudio(val); } catch(err) {}
      }
      this.audioPosition = val;
    },
    // ---- 双键截屏（v2.0.17 引入）----
    // v2.0.23 摘除 2s 文件名轮询兜底通道，通知只走守护 curl 18090/shot
    // （onKbHttpEvent /shot 分支）。轮询是唯一会被图库删图触发的假弹来源
    // （ls 尾名回退），还让桌面页每 2s 白跑一次 shell；HTTP 通道已稳定一版，
    // 兜底撤了——HTTP 不在的窗口（页面没起来）轮询同样不在，本就兜不到。
    showDualkeyShotPopup(path) {
      // 手机截图风格预览（v2.0.20）：全屏显示 → 先快后慢缩到 90% 露出白边 → 淡出。
      // 1650ms 与 CSS 动画总时长（缩放 550 + 停留 700 + 淡出 300）对齐后留 100ms 余量
      if (this._dualkeyPreviewTimer) { clearTimeout(this._dualkeyPreviewTimer); this._dualkeyPreviewTimer = null; }
      var self = this;
      var apply = function (p) {
        self.dualkeyPreviewPath = 'file://' + p;
        self.dualkeyPreviewVisible = true;
        self._dualkeyPreviewTimer = setTimeout(function () {
          self._dualkeyPreviewTimer = null;
          self.dualkeyPreviewVisible = false;
          self.dualkeyPreviewPath = '';
        }, 1650);
      };
      if (this.dualkeyPreviewVisible) {
        // 连拍：先摘掉再重建，强制 CSS 动画从头播（元素复用不会重启 animation）
        this.dualkeyPreviewVisible = false;
        setTimeout(function () { apply(path); }, 30);
      } else apply(path);
    },
    openDualkeyPreview() {
      if (this._dualkeyPreviewTimer) { clearTimeout(this._dualkeyPreviewTimer); this._dualkeyPreviewTimer = null; }
      this.dualkeyPreviewVisible = false;
      this.dualkeyPreviewPath = '';
      this.openApp('gallery');
    },

    // ---- 双键截屏守护·应用侧拉起（v2.0.19）----
    // 2026-10-10 真机定案：app.js onLaunch 作用域解析的桥拿不到可用 Shell
    // （loli_dk_launch.log 恒空、no-shell 路径无痕），守护全靠手动部署在撑；
    // 页面级桥（mounted 里 require('bridge')）是悬浮键盘/截屏轮询反复验证过的
    // 铁证通道，改在这里兜底拉起——商店新用户的组合键不再依赖手动部署。
    // 幂等：脚本重写 + pidfile 判活，对在跑守护无副作用；onShow 重复拉起
    // 还兼任守护死亡自愈（进程被杀后下次亮屏自动复活）。
    scheduleDualkeyDaemonEnsure() {
      if (this._dualkeyEnsureTimer) return;
      var self = this;
      this._dualkeyEnsureTimer = setTimeout(function () {
        self._dualkeyEnsureTimer = null;
        self.ensureDualkeyDaemon(0);
      }, 2500);
    },
    ensureDualkeyDaemon(attempt) {
      // Shell 解析：initDesktop 赋的 this.Shell 优先，回落 mounted 存的
      // desktopBridge（后者不依赖 startup sequence 完成，挂载早期就可用）
      var sh = this.Shell;
      if ((!sh || typeof sh.exec !== 'function') && this.desktopBridge) {
        var M = this.desktopBridge.default ? this.desktopBridge.default : this.desktopBridge;
        sh = M.Shell || this.desktopBridge.Shell;
      }
      if (!sh || typeof sh.exec !== 'function') {
        // Shell 还没就绪（initDesktop 未跑完）——5s 后再试，最多 4 次
        if (attempt < 3) {
          var self0 = this;
          setTimeout(function () { self0.ensureDualkeyDaemon(attempt + 1); }, 5000);
        } else {
          this.logDesktopTrace('dualkey_ensure', 'no-shell');
        }
        return;
      }
      try {
        // ★ v2.0.33：双键截屏默认关闭，显式 dualkeyShot===true 才拉起守护劫持按键
        //   （旧语义 false 才停=undefined/缺键也启动）。开关优先 $Dbase（权威缓存），
        //   未就绪则 Shell cat 直读落盘文件（v1.22.12 教训：mounted 早期 $Dbase 可能还没挂上）
        var on = false;
        var dbase = this.$Dbase;
        if (dbase && typeof dbase.read === 'function') {
          var cfg = dbase.read('sys_adaptation_configs');
          if (cfg && typeof cfg === 'object') {
            // 一次性迁移：旧版默认 true 且整对象固化过，未迁移过的存量设备归 false
            // （与 settings.vue loadAdaptationConfigs 同标记互认，幂等）
            if (!cfg.dualkeyShotMigrated) {
              cfg.dualkeyShot = false;
              cfg.dualkeyShotMigrated = true;
              try { dbase.write('sys_adaptation_configs', cfg); } catch (e2) {}
            }
            on = cfg.dualkeyShot === true;
          }
        } else {
          var out = sh.exec('cat /userdisk/loli/datas/sys_adaptation_configs.db 2>/dev/null');
          var txt = out && typeof out === 'object' ? String(out.output || '') : String(out || '');
          // 未迁移标记的存量配置（旧版固化 true）保守视为关，等 $Dbase 就绪后迁移写回
          on = /"dualkeyShot"\s*:\s*true/.test(txt) && /"dualkeyShotMigrated"\s*:\s*true/.test(txt);
        }
        var ok = on ? dualkeyStart(sh) : dualkeyStop(sh);
        this.logDesktopTrace('dualkey_ensure', (on ? 'start' : 'off') + '=' + ok);
      } catch (e) {
        this.logDesktopTrace('dualkey_ensure', 'err');
      }
    },

    // ---- 悬浮键盘（v1.22.8）：后台轮询跨应用键盘请求 ----
    // 调用方（LoliMedia 等）把请求写进本应用 Datas 键 kb_ext_pending
    // （{kbReq, data, placeholder, inputMode, ts}，落盘 /userdisk/loli/datas/），
    // 本页轮询发现新 ts 即点亮置顶键盘弹层；心跳键 kb_ext_heartbeat
    // 让调用方判断悬浮通道是否可用（不新鲜则退回 navTo 页面链路）。
    // 后台存活已由灵动岛/chaty 后台收消息证明（桌面页在后台 JS 持续执行）。
    // v2.0.44：固定 600ms → 分档退避。Shell cat 兜底每次 fork+exec，空转时
    // ~1.7 次/秒是与键盘/前台争调度争 IO 的常驻底噪（1GB 机器实测 loadavg 居高
    // 不下的成分之一）。键盘弹层可见或刚处理过请求 = 热档 600ms 原样；
    // 空闲 90s 退 1.5s、5 分钟退 3s（最坏首开延迟 3s，换空闲底噪 ~4 倍下降）。
    startFloatingKbPoll() {
      if (this.floatingKbPollTimer) return;
      var self = this;
      this._kbHotUntil = Date.now() + 60000;
      this._kbWarmUntil = Date.now() + 300000;
      var schedule = function () {
        var delay = 600;
        var t = Date.now();
        if (!self.floatingKbVisible && t > (self._kbHotUntil || 0)) {
          delay = t > (self._kbWarmUntil || 0) ? 3000 : 1500;
        }
        self.floatingKbPollTimer = setTimeout(function () {
          try { self.pollFloatingKb(); } catch (e0) {}
          schedule();
        }, delay);
      };
      schedule();
    },
    pollFloatingKb() {
      var dbase = this.$Dbase;
      if (!dbase || typeof dbase.read !== 'function') return;
      this._kbPollSeq = (this._kbPollSeq || 0) + 1;
      // ★ v2.0.34 播控兜底通道：借本定时器第 3 拍轮询 mc_ext_pending，
      // 不另起定时器（Shell cat 有进程开销，音乐控制的延迟容忍也远高于键盘）
      this._mcPollCount = (this._mcPollCount || 0) + 1;
      if (this._mcPollCount % 3 === 0) this.pollMcPending();
      // v2.0.56 剪贴板兜底通道：错开 mc 一拍（%3===1），Shell cat 不叠峰
      if (this._mcPollCount % 3 === 1) this.pollClipPending();
      // v2.0.61 悬浮相册兜底通道：再错开一拍（%3===2）
      if (this._mcPollCount % 3 === 2) this.pollFloatingGl();
      // 心跳（10s 节流）：调用方据此判断本应用桌面页是否后台存活
      var now = Date.now();
      if (now - this.floatingKbLastHeartbeatAt > 10000) {
        this.floatingKbLastHeartbeatAt = now;
        try { dbase.write('kb_ext_heartbeat', { ts: now, v: '1.22.13' }); } catch (e0) {}
        // 播控 API 心跳 + 协议自描述清单（一次/会话；1808x /@file/ 可取）
        try { dbase.write('mc_ext_heartbeat', { ts: now, v: this.appVersion }); } catch (em0) {}
        // 悬浮相册可用性心跳（v2.0.61）：调用方据此决定走 HTTP/悬浮还是 navTo
        try { dbase.write('gl_ext_heartbeat', { ts: now, v: this.appVersion }); } catch (eg0) {}
        if (!this._mcApiInfoWritten) {
          this._mcApiInfoWritten = true;
          try {
            dbase.write('mc_api_info', {
              api: 'loli-mc', version: 1, appid: '8001687764241341',
              http: 'http://127.0.0.1:18090/mc',
              staticBase: 'http://127.0.0.1:18080',
              stateKey: 'desktop_player_state', queueKey: 'desktop_play_queue',
              songKey: 'system_current_song', pendingKey: 'mc_ext_pending',
              heartbeatKey: 'mc_ext_heartbeat', ts: now,
              // v2.0.56 剪贴板 API 自描述（同服务进程的另一端点）
              clip: { http: 'http://127.0.0.1:18090/clip', db: 'tools_clipboard_history', pendingKey: 'clip_ext_pending' },
              // v2.0.61 悬浮相册 API 自描述（长轮询，选完即回）
              gallery: { http: 'http://127.0.0.1:18090/gl', pendingKey: 'gl_ext_pending',
                heartbeatKey: 'gl_ext_heartbeat', resultKeyPrefix: 'gl_ext_result_' },
              // v2.0.66 反向播控自描述（HTTP 通道）：LoliMedia ≥1.21.57 在 18093
              // 起服务——GET /lmc 播放快照、GET /lmc/cmd?a= 执行命令
              mediaPlayer: { http: 'http://127.0.0.1:18093/lmc',
                cmdHttp: 'http://127.0.0.1:18093/lmc/cmd?a=toggle|next|prev',
                actions: ['toggle', 'next', 'prev'] }
            });
          } catch (em1) {}
        }
        // v1.22.12：自愈驱动——探针没成过或 start 没成过都在这重试（10s 一拍）
        if (!this.kbHttpServer || !this._kbStartOk) this.startKbHttpServer();
        // 诊断快照（write 通道，appendLog 实测在桌面页写不出来）
        this.kbDbg({ k: 'tick', vis: this.floatingKbVisible ? 1 : 0,
          pend: this.kbHttpPending ? this.kbHttpPending.id : 0,
          st: this._kbStartOk ? 1 : 0,
          gs: (this.kbHttpServer && typeof this.kbHttpServer.getState === 'function') ? 1 : 0,
          lastTs: this.floatingKbLastTs || 0,
          srv: this.kbState() });
      }
      var req = null;
      try { req = dbase.read('kb_ext_pending'); } catch (e1) {}
      if (!req || typeof req !== 'object' || !req.kbReq || !req.ts) {
        // v1.22.12：调用方（LoliMedia）是 Shell printf 直写文件，DatasCacheManager
        // 的读缓存可能永远看不到——Shell cat 直读兜底，兼作缓存不同步的诊断信号。
        // v2.0.44：弹层可见=用户正在打字，cat fork 是纯噪音——降到 1/4 拍；
        // 空闲退避档位由 startFloatingKbPoll 的分档调度控制
        if (this.floatingKbVisible && this._kbPollSeq % 4 !== 0) return;
        var sh = this.Shell;
        if (typeof sh === 'function') { try { sh = new sh(); } catch (e5) { sh = null; } }
        if (sh && typeof sh.exec === 'function') {
          try {
            var out = sh.exec('cat /userdisk/loli/datas/kb_ext_pending.db 2>/dev/null');
            var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
            txt = txt ? String(txt).trim() : '';
            if (txt && txt.charAt(0) === '{') {
              var fres = null;
              try { fres = JSON.parse(txt); } catch (e6) {}
              if (fres && fres.kbReq && fres.ts) {
                req = fres;
                this._kbShellMiss = (this._kbShellMiss || 0) + 1;
                if (this._kbShellMiss <= 3) this.kbDbg({ k: 'cachemiss', kbReq: String(fres.kbReq) });
              }
            }
          } catch (e7) {}
        }
      }
      if (this.floatingKbVisible) {
        // 僵尸弹层自愈：弹层可见超 90s 且调用方又发来新请求——用户停在键盘上输入时
        // 调用方不在前台发不了新请求，新请求+超时并存 = 上一次弹层已死（done 没触发
        // 或弹层根本没渲染），直接顶掉重开，不再永久卡死
        if (req && req.kbReq && req.ts > (this.floatingKbLastTs || 0)
            && now - (this.floatingKbOpenedAt || 0) > 90000) {
          this.kbDbg({ k: 'heal', kbReq: String(req.kbReq),
            ago: now - (this.floatingKbOpenedAt || 0) });
          this.floatingKbVisible = false;
          this.kbHttpPending = null;
          // 落到下面按新请求正常消费
        } else {
          return; // 一次只服务一个请求
        }
      }
      if (!req || typeof req !== 'object' || !req.kbReq || !req.ts) return;
      if (req.ts <= (this.floatingKbLastTs || 0)) return;
      this.floatingKbLastTs = req.ts;
      // v2.0.44：拿到新请求 = 键盘使用期开始，热度续满（弹层期恒 600ms 热档）
      this._kbHotUntil = Date.now() + 120000;
      this._kbWarmUntil = Date.now() + 300000;
      // 过期请求（30s 前）不响应——应用不在时积压的，调用方早已超时
      if (now - req.ts > 30000) return;
      this.kbLog('legacyKb kbReq=' + req.kbReq);
      this.openFloatingKeyboard(req);
    },
    openFloatingKeyboard(req) {
      this.kbLog('openKb kbReq=' + req.kbReq);
      this.kbDbg({ k: 'open', kbReq: String(req.kbReq) });
      this.floatingKbOptions = {
        data: typeof req.data === 'string' ? req.data : '',
        kbReq: String(req.kbReq),
        placeholder: typeof req.placeholder === 'string' ? req.placeholder : '请输入内容',
        inputMode: typeof req.inputMode === 'string' ? req.inputMode : 'text'
      };
      this.floatingKbVisible = true;
      this.floatingKbOpenedAt = Date.now();
      // 立即消费请求：调用方 20s 未消费回退检查时看 pending 是否还在，
      // 清掉 = 已点亮弹层，用户在键盘上停留再久也不会被回退 navTo 打扰
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('kb_ext_pending', {});
      } catch (e) {}
    },
    onFloatingKbDone(result) {
      this.floatingKbVisible = false;
      // jsapi httpserver 通道：调用方正挂着长轮询等结果，直接回响应
      var pend = this.kbHttpPending;
      this.kbHttpPending = null;
      this.kbLog('kbDone cancelled=' + (!result || result.cancelled === true ? 1 : 0)
        + ' len=' + (result && typeof result.value === 'string' ? result.value.length : -1)
        + ' pendId=' + (pend ? pend.id : 0));
      this.kbDbg({ k: 'done', cancelled: !result || result.cancelled === true ? 1 : 0,
        len: result && typeof result.value === 'string' ? result.value.length : -1,
        id: pend ? pend.id : 0 });
      if (pend) {
        this.kbHttpRespond(pend.id, 200, {
          value: result && typeof result.value === 'string' ? result.value : '',
          cancelled: !result || result.cancelled === true,
          ts: Date.now()
        });
      }
      // 清掉已消费的请求，防重读
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('kb_ext_pending', {});
      } catch (e) {}
    },

    // ---- 悬浮相册（v2.0.61）：18090 动态服务的 /gl 端点（长轮询）----
    // 与 /kb 同构：调用方 GET /gl?glReq=&glCaller= 挂起，用户在置顶相册弹层里
    // 选完/取消即随响应返回 {value,cancelled,ts}；同一 glReq 重挂幂等（顶旧连接）。
    // 桌面页在后台 JS 持续执行（悬浮键盘/灵动岛同理），浮层盖在调用方应用上方，
    // 调用方页面原地不动——相册不再 navTo 跳页。
    handleGlHttp(evt, q) {
      var glReq = typeof q.glReq === 'string' && q.glReq ? q.glReq : ('g' + evt.id);
      if (this.floatingGalleryVisible) {
        // 同一 glReq 重挂（长轮询 hold 超时后重连）：顶掉旧连接，同一次选择继续等
        if (this.glHttpPending && this.glHttpPending.glReq === glReq) {
          var oldId = this.glHttpPending.id;
          this.glHttpPending.id = evt.id;
          this.kbHttpRespond(oldId, 409, { error: 'replaced' });
          return;
        }
        // 僵尸弹层自愈：可见超 90s 还来新请求 = 上次弹层已死，顶掉重开
        if (Date.now() - (this.floatingGlOpenedAt || 0) > 90000) {
          this.floatingGalleryVisible = false;
          this.glHttpPending = null;
        } else {
          this.kbHttpRespond(evt.id, 409, { error: 'busy' });
          return;
        }
      }
      this.glHttpPending = { id: evt.id, glReq: glReq };
      this.openFloatingGallery({
        glReq: glReq,
        glCaller: typeof q.glCaller === 'string' ? q.glCaller : ''
      });
    },

    // 旧版调用方兜底通道：Shell printf /userdisk/loli/datas/gl_ext_pending.db
    // （{glReq,glCaller,ts}），本页轮询吸收后点亮同一个悬浮相册。
    pollFloatingGl() {
      if (this.floatingGalleryVisible) return;
      var dbase = this.$Dbase;
      if (!dbase || typeof dbase.read !== 'function') return;
      var req = null;
      try { req = dbase.read('gl_ext_pending'); } catch (e1) {}
      if (!req || typeof req !== 'object' || !req.glReq || !req.ts) {
        // Datas 读缓存可能看不到 Shell 直写文件 → cat 兜底（与 kb/mc 同款）
        var sh = this.Shell;
        if (typeof sh === 'function') { try { sh = new sh(); } catch (e5) { sh = null; } }
        if (sh && typeof sh.exec === 'function') {
          try {
            var out = sh.exec('cat /userdisk/loli/datas/gl_ext_pending.db 2>/dev/null');
            var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
            txt = txt ? String(txt).trim() : '';
            if (txt && txt.charAt(0) === '{') {
              try { req = JSON.parse(txt); } catch (e6) { req = null; }
            }
          } catch (e7) {}
        }
      }
      if (!req || typeof req !== 'object' || !req.glReq || !req.ts) return;
      if (req.ts <= (this.floatingGlLastTs || 0)) return;
      this.floatingGlLastTs = req.ts;
      // 30s 前的积压请求不响应——调用方早已超时
      if (Date.now() - req.ts > 30000) return;
      this.openFloatingGallery({
        glReq: String(req.glReq),
        glCaller: typeof req.glCaller === 'string' ? req.glCaller : ''
      });
    },

    openFloatingGallery(req) {
      this.floatingGlOptions = {
        glReq: String((req && req.glReq) || ''),
        glCaller: String((req && req.glCaller) || '')
      };
      this.floatingGalleryVisible = true;
      this.floatingGlOpenedAt = Date.now();
      // 立即消费请求，防轮询重复点亮
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('gl_ext_pending', {});
      } catch (e) {}
    },

    onFloatingGalleryDone(result) {
      this.floatingGalleryVisible = false;
      var glReq = String((result && result.glReq)
        || (this.floatingGlOptions && this.floatingGlOptions.glReq) || '');
      var value = result && typeof result.value === 'string' ? result.value : '';
      var cancelled = !result || result.cancelled === true;
      var pend = this.glHttpPending;
      this.glHttpPending = null;
      // 文件/Shell 通道调用方：结果照旧落 gl_ext_result_<glReq>（HTTP /@file/ 或 cat）
      if (glReq) {
        try {
          if (this.$Dbase && typeof this.$Dbase.write === 'function') {
            this.$Dbase.write('gl_ext_result_' + glReq, { value: value, cancelled: cancelled, ts: Date.now() });
          }
        } catch (e0) {}
        try {
          if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('gl_ext_pending', {});
        } catch (e1) {}
      }
      // HTTP 通道调用方：直接回挂起的响应
      if (pend) {
        this.kbHttpRespond(pend.id, 200, { value: value, cancelled: cancelled, ts: Date.now() });
      }
    },

    // v1.22.10 埋点：排「第二次点不开键盘」用，定位后下版本摘
    kbLog(msg) {
      try {
        if (this.$Dbase && typeof this.$Dbase.appendLog === 'function') {
          this.$Dbase.appendLog('kb_host', Date.now() + ' ' + msg);
        }
      } catch (e) {}
    },
    // v1.22.11 诊断主通道：appendLog 在桌面页实测写不出（kb_host 目录从未创建），
    // 而 $Dbase.write 实证可用（心跳就是它写的）——滚动数组进 kb_dbg 键，
    // cat /userdisk/loli/datas/kb_dbg.db 即得全程时间线
    kbDbg(o) {
      try {
        if (!this.$Dbase || typeof this.$Dbase.write !== 'function') return;
        var arr = null;
        try { arr = this.$Dbase.read('kb_dbg'); } catch (e1) {}
        if (!Array.isArray(arr)) arr = [];
        o.t = Date.now();
        arr.push(o);
        if (arr.length > 40) arr = arr.slice(-40);
        this.$Dbase.write('kb_dbg', arr);
      } catch (e) {}
    },
    kbState() {
      try {
        var srv = this.kbHttpServer;
        if (srv && typeof srv.getState === 'function') return JSON.stringify(srv.getState());
      } catch (e) {}
      return '';
    },

    // ---- jsapi HttpServer 键盘通道（v1.22.9）----
    // 原生 HttpServer 模块（$falcon.jsapi.HttpServer，运行时探测，绝不 require——
    // 页面 require 未实现的原生模块会登记进模块表，加载即黑屏）在本应用起 18090
    // 动态 HTTP 服务；LoliMedia 等调用方 GET /kb 挂起等待，键盘完成即随响应返回，
    // 全程零文件零轮询。模块不存在（旧固件/未烧入）时静默退回文件轮询通道。
    startKbHttpServer() {
      // v1.22.12：tick 驱动的自愈版——句柄已有但 start 没成过 → 重试（残留进程
      // 释放端口后自动接管）；句柄还没有 → 重探（jsapi 晚就绪也能补上）
      if (this.kbHttpServer) {
        if (this._kbStartOk) return;
        var r2 = null;
        try { r2 = this.kbHttpServer.start({ port: 18090, bind: '127.0.0.1' }); } catch (e1) { r2 = null; }
        if (r2 !== false) {
          this._kbStartOk = true;
          // 2.0.99：retry 也要重挂回调——回调是进程级全局唯一，被别人 setEventCallback
          // 顶掉后再重新 start 不会自动恢复，/shot /mt 会静默 404。
          var selfR = this;
          try {
            this.kbHttpServer.setEventCallback(function (events) {
              try {
                for (var i = 0; i < (events ? events.length : 0); i++) selfR.onKbHttpEvent(events[i]);
              } catch (e2) {}
            });
          } catch (e4) {}
          this.kbDbg({ k: 'startok', via: 'retry' });
        } else {
          this._kbStartFails = (this._kbStartFails || 0) + 1;
          if (this._kbStartFails <= 12) this.kbDbg({ k: 'startfail', n: this._kbStartFails });
        }
        return;
      }
      var srv = null;
      try {
        if (typeof $falcon !== 'undefined' && $falcon && $falcon.jsapi) {
          // bridge 导出名 PascalCase（与 Shell/Fetch/Chaty 同批），小写形态兜底
          srv = $falcon.jsapi.HttpServer || $falcon.jsapi.httpserver || null;
        }
      } catch (e) {}
      var via = 'jsapi';
      if (!srv) {
        // v1.22.13：$falcon.jsapi 实测可能不透出自研模块（kb_dbg 28 tick 无 init，
        // 探测从未成功+18090 无监听）。bridge 是铁证可 require 模块，exportList 里
        // HttpServer 与 Shell 同批导出——直接取 bridge 模块导出兜底
        var M2 = this.desktopBridge;
        if (!M2) { try { M2 = require('bridge'); } catch (e8) {} }
        if (!M2) { try { M2 = (typeof bridge !== 'undefined') ? bridge : null; } catch (e9) {} }
        if (M2 && M2.default) M2 = M2.default;
        srv = M2 ? (M2.HttpServer || M2.httpserver || null) : null;
        via = srv ? 'bridge' : 'none';
      }
      // 某些 jsapi 形态给的是构造器而非实例：实例化失败必须退回原对象，不能丢弃
      if (typeof srv === 'function') {
        var inst = null;
        try { inst = new srv(); } catch (e0) {}
        if (inst && typeof inst.start === 'function') srv = inst;
      }
      if (!srv || typeof srv.start !== 'function' || typeof srv.setEventCallback !== 'function') {
        // 模块还没就绪/不存在：按分钟打点一次（每 tick 重探），别刷屏
        this._kbProbeFails = (this._kbProbeFails || 0) + 1;
        if (this._kbProbeFails % 6 === 1) this.kbDbg({ k: 'probefail', n: this._kbProbeFails });
        return;
      }
      this.kbHttpServer = srv;
      this.lmcHttpServer = srv;   // 2026-11-07：原生 HttpServer 单例，/lmc* 并入同一服务
      var started = null;
      try { started = srv.start({ port: 18090, bind: '127.0.0.1' }); } catch (e1) { started = null; }
      this._kbStartOk = started !== false;
      var self = this;
      try {
        srv.setEventCallback(function (events) {
          try {
            for (var i = 0; i < (events ? events.length : 0); i++) self.onKbHttpEvent(events[i]);
          } catch (e2) {}
        });
      } catch (e3) {}
      this.kbDbg({ k: 'init', via: via, start: this._kbStartOk ? 'ok' : 'false',
        gs: typeof srv.getState === 'function' ? 1 : 0 });
    },
    onKbHttpEvent(evt) {
      if (!evt || typeof evt !== 'object') return;
      this.kbLog('evt ' + evt.type + ' path=' + (evt.path || '-') + ' id=' + evt.id
        + ' visible=' + (this.floatingKbVisible ? 1 : 0)
        + ' pend=' + (this.kbHttpPending ? this.kbHttpPending.id : 0));
      this.kbDbg({ k: 'evt', type: evt.type, path: evt.path || '',
        id: evt.id, vis: this.floatingKbVisible ? 1 : 0 });
      if (evt.type === 'abort') {
        // 调用方断连（放弃/超时）且正是当前挂起请求 → 键盘留着没意义，收起
        if (this.kbHttpPending && this.kbHttpPending.id === evt.id) {
          this.kbHttpPending = null;
          this.floatingKbVisible = false;
        }
        if (this.glHttpPending && this.glHttpPending.id === evt.id) {
          this.glHttpPending = null;
          this.floatingGalleryVisible = false;
        }
        return;
      }
      if (evt.type !== 'request') return;
      var path = typeof evt.path === 'string' ? evt.path : '';
      var q = evt.query && typeof evt.query === 'object' ? evt.query : {};
      if (path === '/ping') {
        this.kbHttpRespond(evt.id, 200, { ok: 1, v: '1.22.13' });
        return;
      }
      if (path === '/shot') {
        // v2.0.18 双键截屏即时上报：守护 curl 到 18090（同键盘 /kb 通道），即答即回
        // 不挂起。v2.0.23 起轮询兜底已摘除，这里是通知唯一入口；
        // _dualkeyLastShot 去重同图重复上报（守护重投/连拍防抖）
        this.kbHttpRespond(evt.id, 200, { ok: 1 });
        var sp = typeof q.p === 'string' ? q.p : '';
        if (sp.indexOf('/userdisk/Pictures/shot_') === 0 && sp.indexOf('..') < 0 && sp.indexOf('.png') > 0) {
          var sn = sp.slice(sp.lastIndexOf('/') + 1);
          this.logDesktopTrace('dualkey_shot_http', sp);
          if (sn !== this._dualkeyLastShot) {
            this._dualkeyLastShot = sn;
            this.showDualkeyShotPopup(sp);
          }
        }
        return;
      }
      if (path === '/mc') {
        // ★ v2.0.34 播控中心跨应用 API：命令即答即回（与 /kb 挂起等输入不同）
        this.handleMcHttp(evt, q);
        return;
      }
      if (path === '/mt') {
        // ★ v2.0.46 长按 HOME 多任务入口：双键守护 curl 即答即回（与 /mc 同通道，
        // 后台页照收——弹层浮在当前前台应用之上）。已开时重刷任务列表。
        // v2.0.45 漏了本分支：守护打 /mt 落 404，长按实际无效。
        this.kbHttpRespond(evt.id, 200, { ok: 1 });
        this.showMultitask();
        return;
      }
      if (path === '/clip') {
        // ★ v2.0.56 跨应用剪贴板 API：与 /mc 同语义（命令即答即回）
        this.handleClipHttp(evt, q);
        return;
      }
      if (path === '/gl') {
        // ★ v2.0.61 跨应用相册选图 API：与 /kb 同语义（长轮询挂起到选择完成），
        // 但弹层是整块相册 UI，浮在调用方应用上方，零应用切换
        this.handleGlHttp(evt, q);
        return;
      }
      if (path === '/lmc' || path === '/lmc/cmd' || path === '/lmc/queue') {
        // ★ 2026-11-07 播控路由并入统一 18090 服务：原生 HttpServerEngine 是
        // 进程级单例，第二个 start(18093) 会把 18090 顶掉（见 startLmcHttpServer）
        this.onLmcHttpEvent(evt);
        return;
      }
      if (path !== '/kb') {
        this.kbHttpRespond(evt.id, 404, { error: 'not_found' });
        return;
      }
      var kbReq = typeof q.kbReq === 'string' && q.kbReq ? q.kbReq : ('h' + evt.id);
      // 同一 kbReq 重挂（调用方长轮询超时后重连）：顶掉旧连接，同一次输入继续等
      if (this.floatingKbVisible && this.kbHttpPending && this.kbHttpPending.kbReq === kbReq) {
        var oldId = this.kbHttpPending.id;
        this.kbHttpPending.id = evt.id;
        this.kbHttpRespond(oldId, 409, { error: 'replaced' });
        return;
      }
      if (this.floatingKbVisible) {
        // 僵尸弹层自愈（与 legacy 轮询同判定）：弹层可见超 90s 还来新请求 =
        // 上一次弹层已死，顶掉重开；90s 内的新请求仍按 busy 拒绝防误顶
        if (Date.now() - (this.floatingKbOpenedAt || 0) > 90000) {
          this.kbDbg({ k: 'healjs', id: evt.id, kbReq: kbReq,
            ago: Date.now() - (this.floatingKbOpenedAt || 0) });
          this.floatingKbVisible = false;
          this.kbHttpPending = null;
        } else {
          this.kbLog('kb 409 busy');
          this.kbDbg({ k: 'busy', id: evt.id,
            ago: Date.now() - (this.floatingKbOpenedAt || 0) });
          this.kbHttpRespond(evt.id, 409, { error: 'busy' });
          return;
        }
      }
      this.kbHttpPending = { id: evt.id, kbReq: kbReq };
      this.openFloatingKeyboard({
        kbReq: kbReq,
        data: typeof q.data === 'string' ? q.data : '',
        placeholder: typeof q.placeholder === 'string' ? q.placeholder : '请输入内容',
        inputMode: typeof q.inputMode === 'string' ? q.inputMode : 'text'
      });
    },
    kbHttpRespond(id, status, obj) {
      var srv = this.kbHttpServer;
      if (!srv || typeof srv.respond !== 'function') return;
      var ok = false;
      try { ok = srv.respond(id, status, JSON.stringify(obj || {}), 'application/json'); } catch (e) {}
      if (ok === false) {
        this.kbLog('resp false id=' + id + ' status=' + status);
        this.kbDbg({ k: 'respfalse', id: id, status: status });
      }
    },

    // ---- 播控中心跨应用 API（v2.0.34）：18090 动态服务的 /mc 端点 ----
    // 与软键盘 /kb 同一服务进程，语义不同：命令即答即回（不挂起），播放引擎
    // 就是本页 musicMixin（与歌单抽屉、$falcon music_command 同一协议面）。
    // 读动作 state/queue 回组件实时值；写动作经 handleMusicCommand 分发。
    // 载荷三形态：?data=<urlencoded JSON>（GET 小载荷）/ POST body JSON（大歌单，
    // 原生侧 body 上限 1MB、请求头含 URL 上限 16KB）/ ?cmd=next&index=3 简写。
    handleMcHttp(evt, q) {
      var payload = null;
      var raw = '';
      if (typeof q.data === 'string' && q.data) raw = q.data;
      else if (typeof evt.body === 'string' && evt.body) raw = evt.body;
      if (raw) {
        try { payload = JSON.parse(raw); } catch (e1) { payload = null; }
        if (!payload || typeof payload !== 'object') {
          this.kbHttpRespond(evt.id, 400, { ok: 0, error: 'bad_json' });
          return;
        }
      } else if (typeof q.cmd === 'string' && q.cmd) {
        payload = { action: q.cmd };
        if (q.index !== undefined) payload.index = parseInt(q.index, 10);
        if (q.position !== undefined) payload.position = Number(q.position);
        if (q.value !== undefined) payload.value = Number(q.value);
      }
      if (!payload || typeof payload.action !== 'string' || !payload.action) {
        this.kbHttpRespond(evt.id, 400, { ok: 0, error: 'no_action' });
        return;
      }
      var action = payload.action;
      if (action === 'state') {
        this.kbHttpRespond(evt.id, 200, {
          ok: 1, v: this.appVersion,
          data: typeof this.getMusicStateSnapshot === 'function' ? this.getMusicStateSnapshot() : {}
        });
        return;
      }
      if (action === 'queue') {
        this.kbHttpRespond(evt.id, 200, {
          ok: 1, v: this.appVersion,
          data: { queue: this.playQueue || [], queueIdx: this.playQueueIdx, ts: Date.now() }
        });
        return;
      }
      if (!this.isMcAction(action)) {
        this.kbHttpRespond(evt.id, 400, { ok: 0, error: 'unknown_action', action: action });
        return;
      }
      this.mcNotifyExternalPlay(payload);
      try { this.handleMusicCommand({ data: payload }); } catch (e2) {}
      this.kbHttpRespond(evt.id, 200, { ok: 1, accepted: action });
    },
    isMcAction(a) {
      return a === 'play_song' || a === 'play_list' || a === 'play_list_at'
        || a === 'toggle' || a === 'next' || a === 'prev'
        || a === 'toggle_mode' || a === 'vol_up' || a === 'vol_down'
        || a === 'cycle_speed' || a === 'clear_queue' || a === 'remove_queue_item'
        || a === 'jump' || a === 'seek' || a === 'set_volume' || a === 'set_speed';
    },
    // 外部提交播放请求时灵动岛提示（跨应用置顶合成；_mergeKey 合并防刷）。
    // 只提示 play_* 三动作——纯控制（next/volume）有听感反馈，不刷岛
    mcNotifyExternalPlay(payload) {
      if (!payload) return;
      var a = payload.action;
      if (a !== 'play_song' && a !== 'play_list' && a !== 'play_list_at') return;
      var title = '';
      if (a === 'play_song' && payload.song && payload.song.title) title = payload.song.title;
      else if (payload.list && payload.list.length && payload.list[0] && payload.list[0].title) title = payload.list[0].title;
      try {
        pushDesktopNotification(this, {
          title: '播控中心',
          desc: title ? ('已接收播放：' + title) : '已接收外部播放请求',
          _mergeKey: 'mc_ext_play'
        });
      } catch (e) {}
    },

    // ---- 简易多任务页（v2.0.45）：长按 HOME（loli_dualkey.sh curl 18090 /mt）触发。
    // 灵动岛同款置顶 modal，卡片列出后台存活应用；点击原地 navTo 切换——目标
    // 应用进程不结束、在播会话/状态原样保留。核心场景=LoliMedia 后台放视频
    // 时回 LoliAPP 办事再原地返回（短按 HOME 强制切走再 start 会重启 LoliAPP）。
    // 桌面是常驻页（onHide 只是被覆盖）：桌面正可见时不给「主应用」条目（点了白屏），
    // 弹层只在「媒体在播、桌面被盖住」的切换场景给出主应用入口。
    showMultitask() {
      this.refreshMultitaskTasks();
      // v2.0.57：左列消息列表开面板时刷一次聊天会话表（后台 mixin 周期同步，
      // 这里强制落最新，未读角标/末条预览不滞后）
      try { this._syncChatListFromDB(); } catch (e) {}
      this.mtVisible = true;
      this.refreshMtExtPlayer();
      // v2.0.63：面板开着期间 2s 刷一次媒体引擎播控快照（标题/播放态跟进）
      if (!this._mtExtTimer) {
        var self = this;
        this._mtExtTimer = setInterval(function () {
          if (!self.mtVisible) return;
          self.refreshMtExtPlayer();
        }, 2000);
      }
      this._kbHotUntil = Date.now() + 120000;   // 键盘轮询回热档，modal 期感知新请求
    },
    refreshMultitaskTasks() {
      // v2.0.57：右列只列 LoliAPP 之外的后台进程——LoliAPP 入口改由模板里
      // 置顶常驻的 mt-proc-pin 承担（不再按「桌面是否被盖」条件显隐）
      var tasks = [];
      // 媒体应用：音乐引擎在播（本应用 musicMixin 状态）或后台听视频进行中
      var playing = this.audioPlaying && this.nowPlaying && (this.nowPlaying.title || this.nowPlaying.song_mid);
      var mediaActive = !!playing || this.loliMediaInstalled;
      var mediaDesc = playing
        ? '正在播放：' + String(this.nowPlaying.title || '媒体')
        : (this.loliMediaInstalled ? '后台驻留（后台听视频/音乐）' : '未检测到运行');
      if (mediaActive) {
        tasks.push({ key: 'lolimedia', name: '媒体', desc: mediaDesc,
          route: 'falcon://8001687764241349/index',
          icon: require('./src/res/desktop/bili5.png') });
      }
      this.mtTasks = tasks;
    },
    dismissMultitask() {
      this.mtVisible = false;
      this.mtTasks = [];
      if (this._mtExtTimer) { clearInterval(this._mtExtTimer); this._mtExtTimer = null; }
    },
    // v2.0.63：跨应用播控（LoliMedia HOME 面板迷你播控）。
    // ★ v2.0.66 改 HTTP 通道（主人定规矩：跨应用不走文件/Dbase，走 HTTP）：
    // LoliMedia ≥1.21.57 在 18093 起 jsapi HttpServer——GET /lmc 回播放快照
    // （请求即心跳），GET /lmc/cmd?a=toggle|next|prev 即答即回执行。
    // 对端不可达/老版本时恒 null，面板回落本应用引擎口径，零影响。
    mtExtHttpGet(path) {
      var F = this.$Fetch;
      if (!F || typeof F.fetch !== 'function') return Promise.resolve(null);
      try {
        return F.fetch('http://127.0.0.1:18093' + path, { method: 'GET', timeout: 3 })
          .then(function (res) {
            var text = '';
            try { text = res && res.text ? res.text() : ((res && (res.body || res._body)) || ''); } catch (e1) {}
            var status = res && typeof res.status === 'number' ? res.status : (res && res.ok ? 200 : 0);
            if (status !== 200 || !text) return null;
            try { return JSON.parse(String(text).trim()); } catch (e2) { return null; }
          }, function () { return null; });
      } catch (e0) { return Promise.resolve(null); }
    },
    refreshMtExtPlayer() {
      var self = this;
      this.mtExtHttpGet('/lmc').then(function (st) {
        var now = Date.now();
        if (!st || now - (Number(st.ts) || 0) > 30000) { self.mtExtPlayer = null; return; }
        var np = st.nowPlaying || {};
        // 本应用引擎在播优先自家（媒体快照可能是暂停残留）
        if (self.audioPlaying) { self.mtExtPlayer = null; return; }
        self.mtExtPlayer = {
          playing: !!st.playing,
          title: String(np.title || ''),
          singer: String(np.singer_text || np.singer || ''),
          ts: st.ts
        };
      });
    },
    // v2.0.63：面板播控按钮分发——媒体引擎在播走 /lmc/cmd，否则本应用引擎原路径
    mtCtrl(what) {
      if (this.mtExtPlayer) {
        this.mtExtHttpGet('/lmc/cmd?a=' + encodeURIComponent(what));
        // 乐观翻转：面板 2s 刷新追平，先给即时反馈
        if (what === 'toggle' && this.mtExtPlayer) this.mtExtPlayer.playing = !this.mtExtPlayer.playing;
        return;
      }
      if (what === 'prev') this.playPrev();
      else if (what === 'next') this.playNext();
      else this.togglePlayPause();
    },
    // v2.0.57：LoliAPP 置顶常驻入口——桌面被盖住时 falcon 自寻址拉回前台
    // （v2.0.46 同款格式，跨应用已验证）；桌面已在前台则只收面板，不自导航。
    // ★ v2.0.63 修真机报「在 media 里切不回主程序」：旧判定读共享键
    // desktop_activity_status——LoliMedia 页面在前台时它恒有值 → 永远只收面板。
    // 改用本页 onShow/onHide 维护的前台标记（_loliDeskFront）。
    mtGoHome() {
      this.dismissMultitask();
      if (this._loliDeskFront !== false) return;
      try { $falcon.navTo('falcon://8001687764241341/desktop'); } catch (e) {}
    },
    // v2.0.57：消息列表点击 → 进 chaty（会话列表页，未读已在面板看到预览）
    mtOpenChaty() {
      this.dismissMultitask();
      try { $falcon.navTo('apps_chaty'); } catch (e) {}
    },
    mtSwitchTo(task) {
      this.dismissMultitask();
      if (!task || !task.route) return;   // 主应用=已在前台的桌面页，无需切换
      // 通知对端桌面页「是多任务切回来的」：对端 onShow 据此把用户导航回驻留页
      if (task.key === 'lolimedia' && this.$Dbase && typeof this.$Dbase.write === 'function') {
        try {
          this.$Dbase.write('desktop_activity_status', {
            pageKey: 'apps_bilis', scene: 'bilibili', label: '哔哩ing',
            priority: 112, kind: 'software', active: true,
            mt: 1, from: 'loliapp', ts: Date.now()
          });
        } catch (e0) {}
      }
      try { $falcon.navTo(task.route); } catch (e) {}
    },

    // ---- 播控中心文件兜底通道（v2.0.34）：18090 不可用时的命令写入路径 ----
    // 与 kb_ext_pending 同构：调用方（任意 app，需 Shell）printf JSON 直写
    // /userdisk/loli/datas/mc_ext_pending.db，本方法消费后清空；ts 去重 +
    // 30s 过期同款。命令即发即忘；状态读取走 1808x /@file/ 或 Shell cat
    // （desktop_player_state / desktop_play_queue / system_current_song 本来就在）。
    pollMcPending() {
      var dbase = this.$Dbase;
      if (!dbase || typeof dbase.read !== 'function') return;
      var req = null;
      try { req = dbase.read('mc_ext_pending'); } catch (e1) {}
      if (!req || typeof req !== 'object' || !req.ts) {
        // 调用方是 Shell printf 直写文件，Datas 读缓存可能看不到——cat 直读兜底
        var sh = this.Shell;
        if (typeof sh === 'function') { try { sh = new sh(); } catch (e5) { sh = null; } }
        if (sh && typeof sh.exec === 'function') {
          try {
            var out = sh.exec('cat /userdisk/loli/datas/mc_ext_pending.db 2>/dev/null');
            var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
            txt = txt ? String(txt).trim() : '';
            if (txt && txt.charAt(0) === '{') {
              try { req = JSON.parse(txt); } catch (e6) {}
            }
          } catch (e7) {}
        }
      }
      if (!req || typeof req !== 'object' || !req.ts) return;
      if (req.ts <= (this._mcLastTs || 0)) return;
      this._mcLastTs = req.ts;
      // 过期请求（30s 前）不响应——应用不在时积压的，调用方早已超时
      if (Date.now() - req.ts > 30000) return;
      var payload = (req.data && typeof req.data === 'object' && req.data.action) ? req.data
        : (req.action ? req : null);
      if (payload && this.isMcAction(payload.action)) {
        this.mcNotifyExternalPlay(payload);
        try { this.handleMusicCommand({ data: payload }); } catch (e8) {}
      }
      try { dbase.write('mc_ext_pending', {}); } catch (e9) {}
    },

    // ---- 跨应用剪贴板 API（v2.0.56）：18090 动态服务的 /clip 端点 ----
    // 与 /mc 同语义（命令即答即回，不挂起）。剪贴板实体=键盘页的
    // tools_clipboard_history（字符串数组，新→旧；键盘「粘贴」取第一条）。
    // 读：op=read 返回整表快照；写：op=write 按键盘 addToClipboardHistory
    // 同款语义去重置顶（上限 50=键盘 clipMaxHistory）。键盘页每次 onShow
    // 重读该键，外部写入在下一次打开键盘时即可粘贴。
    // 载荷三形态与 /mc 一致：?data=<urlencoded JSON> / POST body JSON /
    // ?op=write&text=… 简写。
    handleClipHttp(evt, q) {
      var payload = null;
      var raw = '';
      if (typeof q.data === 'string' && q.data) raw = q.data;
      else if (typeof evt.body === 'string' && evt.body) raw = evt.body;
      if (raw) {
        try { payload = JSON.parse(raw); } catch (e1) { payload = null; }
        if (!payload || typeof payload !== 'object') {
          this.kbHttpRespond(evt.id, 400, { ok: 0, error: 'bad_json' });
          return;
        }
      } else {
        payload = { op: (typeof q.op === 'string' && q.op) ? q.op : 'read' };
        if (typeof q.text === 'string') payload.text = q.text;
      }
      var op = String(payload.op || 'read');
      if (op === 'read') {
        this.kbHttpRespond(evt.id, 200, {
          ok: 1, v: this.appVersion,
          list: this.clipReadHistory(), ts: Date.now()
        });
        return;
      }
      if (op === 'write') {
        var text = typeof payload.text === 'string' ? payload.text : '';
        if (!text) {
          this.kbHttpRespond(evt.id, 400, { ok: 0, error: 'no_text' });
          return;
        }
        var next = this.clipMergeHistory(this.clipReadHistory(), text);
        this.clipWriteHistory(next);
        this.kbHttpRespond(evt.id, 200, { ok: 1, len: next.length });
        return;
      }
      this.kbHttpRespond(evt.id, 400, { ok: 0, error: 'unknown_op', op: op });
    },
    clipReadHistory() {
      try {
        var arr = this.$Dbase && typeof this.$Dbase.read === 'function'
          ? this.$Dbase.read('tools_clipboard_history') : null;
        if (Array.isArray(arr)) return this.clipFilterStrings(arr);
      } catch (e1) {}
      // Shell printf 直写文件 Datas 读缓存看不到——cat 直读兜底（与 pollMcPending 同款）
      var v = this.clipShellReadJson('/userdisk/loli/datas/tools_clipboard_history.db');
      return (v && Array.isArray(v)) ? this.clipFilterStrings(v) : [];
    },
    clipFilterStrings(arr) {
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        if (typeof arr[i] === 'string') out.push(arr[i]);
      }
      return out;
    },
    clipMergeHistory(list, text) {
      // 键盘 addToClipboardHistory 同款：已有同文先移除再置顶，超 50 截断
      var next = this.clipFilterStrings(list || []);
      var idx = next.indexOf(text);
      if (idx >= 0) next.splice(idx, 1);
      next.unshift(text);
      if (next.length > 50) next = next.slice(0, 50);
      return next;
    },
    clipWriteHistory(next) {
      // 首选 Dbase：与键盘页同一读写面（缓存一致）；Datas 不可用才 printf
      // 直写文件保底（键盘页 Datas.read 读不到该形态，仅保文件态最新）
      var wrote = false;
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          this.$Dbase.write('tools_clipboard_history', next);
          wrote = true;
        }
      } catch (e1) {}
      if (wrote) return;
      try {
        var sh = this.Shell;
        if (typeof sh === 'function') { try { sh = new sh(); } catch (e2) { sh = null; } }
        if (sh && typeof sh.exec === 'function') {
          var safe = JSON.stringify(next).replace(/'/g, "'\\''");
          sh.exec("printf '%s' '" + safe + "' > /userdisk/loli/datas/tools_clipboard_history.db");
        }
      } catch (e3) {}
    },
    clipShellReadJson(path) {
      try {
        var sh = this.Shell;
        if (typeof sh === 'function') { try { sh = new sh(); } catch (e0) { sh = null; } }
        if (sh && typeof sh.exec === 'function') {
          var out = sh.exec('cat "' + path + '" 2>/dev/null');
          var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
          txt = txt ? String(txt).trim() : '';
          // 括号开头才算 JSON（charCode 比较，防字面花括号晃倒配平类工具）
          var c0 = txt ? txt.charCodeAt(0) : 0;
          if (c0 === 0x5b || c0 === 0x7b) {
            try { return JSON.parse(txt); } catch (e1) {}
          }
        }
      } catch (e2) {}
      return null;
    },

    // ---- 剪贴板文件兜底通道（v2.0.56）：18090 不可用时的写入路径 ----
    // 与 mc_ext_pending 同构：调用方（任意 app，需 Shell）printf
    // {op:'write',text,ts} 直写 clip_ext_pending.db，本页轮询吸收——必须
    // 经本页 dbase.write 回写 tools_clipboard_history 才能被键盘页的 Datas
    // 读缓存看到（直写历史文件键盘读不到）。ts 去重 + 30s 过期同款；
    // 读侧无兜底需求（历史文件本来就在，调用方可 1808x /@file/ 或 cat 直读）。
    pollClipPending() {
      var dbase = this.$Dbase;
      if (!dbase || typeof dbase.read !== 'function') return;
      var req = null;
      try { req = dbase.read('clip_ext_pending'); } catch (e1) {}
      if (!req || typeof req !== 'object' || !req.ts) {
        req = this.clipShellReadJson('/userdisk/loli/datas/clip_ext_pending.db');
      }
      if (!req || typeof req !== 'object' || !req.ts) return;
      if (req.ts <= (this._clipLastTs || 0)) return;
      this._clipLastTs = req.ts;
      // 过期请求（30s 前）不响应——应用不在时积压的，调用方早已超时
      if (Date.now() - req.ts > 30000) return;
      if (req.op === 'write' && typeof req.text === 'string' && req.text) {
        this.clipWriteHistory(this.clipMergeHistory(this.clipReadHistory(), req.text));
      }
      try { dbase.write('clip_ext_pending', {}); } catch (e2) {}
    },
    getIslandIcon(data) {
      if (!data) return require('./src/res/desktop/settings1.png');
      var avatarUrl = typeof data.avatarUrl === 'string' ? data.avatarUrl.trim() : '';
      var iconUrl = typeof data.icon === 'string' ? data.icon.trim() : '';
      var route = typeof data.route === 'string' ? data.route.trim() : '';
      if (avatarUrl) return avatarUrl;
      if (/^(https?:\/\/|file:\/\/|data:image\/)/i.test(iconUrl)) return iconUrl;
      if (route === 'chaty') return require('./src/res/desktop/chaty1.png');
      if (route === 'qq') return require('./src/res/desktop/qq2.png');
      // rccws1.png 实为 QQ 企鹅图（复制错的历史文件）：CC 远程用本 App 图标
      if (route === 'rccws') return require('./src/res/desktop/yuanchengkongzhi.icon.png');
      if (route === 'bilibili') return require('./src/res/desktop/bili5.png');
      return require('./src/res/desktop/settings1.png');
    },
    onShow() {
      this.logDesktopTrace('page_on_show');
      this._loliDeskFront = true;   // v2.0.63：mtGoHome 前台判定（共享活动键会被 LoliMedia 写真）
      this.scheduleDualkeyDaemonEnsure();
      clearDesktopActivity(this);
      // 课程表改完回桌面立即刷新「下一节课」徽标（不等分钟翻转）
      if (typeof this.refreshNextClass === 'function') {
        this._ttMinuteKey = null;
        this.refreshNextClass(new Date());
      }
      // A directly opened Chaty page may temporarily own the singleton native
      // engine. Rebind the normal desktop background controller when returning.
      if (this.chatyBgEnabled && !this.chatyBgConnected && !this._chatyBgConnecting && this.initChatyBackground) {
        this.initChatyBackground(null);
      }
      if (typeof this.restoreState === 'function') {
        this.restoreState();
      }
      this.syncDesktopRuntimeStatus();
      this.loadEnableShell();
      this.ensureShopInstallListener();
      this.detectLoliMedia();
      this.checkStoreUpdates();
      // ★ 回到桌面自动同步登录态并验证（cookie 过期会自动刷新）
      this.syncLoginState();
      this.verifyLogin();
    },
    onHide() {
      this._loliDeskFront = false;   // v2.0.63：被盖住（含 LoliMedia 在前台）——mtGoHome 据此放行拉回
      // 远程 PTY 已全程由原生引擎管理（remote_pty_* 不再进 JS），熄屏无需 JS 侧清理
    },
    resetDesktopTraceSession(reason) {
      var now = Date.now();
      this.desktopTraceStartAt = now;
      this.desktopTraceLastAt = now;
      this.desktopTraceSeq = 0;
      this.desktopTraceBuffer = [];
      this.logDesktopTrace('session_start', reason || '');
    },
    flushDesktopTraceBuffer() {
      if (!this.$Dbase || typeof this.$Dbase.appendLog !== 'function') return;
      if (!Array.isArray(this.desktopTraceBuffer) || this.desktopTraceBuffer.length === 0) return;
      while (this.desktopTraceBuffer.length > 0) {
        var line = this.desktopTraceBuffer.shift();
        try {
          var filePath = this.$Dbase.appendLog('desktop', line);
          if (filePath) this.desktopLogFilePath = String(filePath);
        } catch (e) {
          this.desktopTraceBuffer.unshift(line);
          break;
        }
      }
    },
    logDesktopTrace(step, detail) {
      if (!DESKTOP_TRACE) return;
      try {
        var now = Date.now();
        if (!this.desktopTraceStartAt) this.desktopTraceStartAt = now;
        var delta = this.desktopTraceLastAt ? (now - this.desktopTraceLastAt) : 0;
        var total = now - this.desktopTraceStartAt;
        this.desktopTraceLastAt = now;
        this.desktopTraceSeq = (this.desktopTraceSeq || 0) + 1;
        var line = '#' + this.desktopTraceSeq + ' +' + delta + 'ms total=' + total + 'ms ' + String(step || 'unknown');
        if (detail) line += ' | ' + String(detail);
        if (!Array.isArray(this.desktopTraceBuffer)) this.desktopTraceBuffer = [];
        this.desktopTraceBuffer.push(line);
        if (this.desktopTraceBuffer.length > 400) this.desktopTraceBuffer.shift();
        this.flushDesktopTraceBuffer();
      } catch (e) {}
    },
    clearStartupTimers() {
      if (this.startupScaleTimer) {
        clearTimeout(this.startupScaleTimer);
        this.startupScaleTimer = null;
      }
      if (this.startupCheckTimer) {
        clearTimeout(this.startupCheckTimer);
        this.startupCheckTimer = null;
      }
      if (this.startupFadeTimer) {
        clearInterval(this.startupFadeTimer);
        this.startupFadeTimer = null;
      }
    },

    startStartupSequence(onDone) {
      var self = this;
      this.logDesktopTrace('startup_sequence_begin');
      this.clearStartupTimers();
      this.showStartupCover = true;
      this.startupCoverOpacity = 1;
      this.startupIconScale = 0.5;
      this.startupStatusText = '正在启动...';

      this.startupScaleTimer = setTimeout(function() {
        self.startupIconScale = 1;
        self.logDesktopTrace('startup_icon_scaled');
      }, 350);

      this.startupCheckTimer = setTimeout(function() {
        self.logDesktopTrace('startup_cover_fade_begin');
        self.fadeStartupCover(function() {
          self.logDesktopTrace('startup_cover_fade_end');
          if (typeof onDone === 'function') onDone();
        });
      }, 1150);
    },

    runStartupVersionFlow() {
      this.logDesktopTrace('startup_version_flow_begin');
      this.checkPendingUpdate({
        onLatest: function() {},
        onError: function() {},
        onUpdateFound: function() {},
        onReady: function() {}
      });
    },

    fadeStartupCover(onDone) {
      if (!this.showStartupCover) {
        if (typeof onDone === 'function') onDone();
        return;
      }
      var self = this;
      if (this.startupFadeTimer) clearInterval(this.startupFadeTimer);
      this.startupFadeTimer = setInterval(function() {
        self.startupCoverOpacity -= 0.05;
        if (self.startupCoverOpacity <= 0) {
          self.startupCoverOpacity = 0;
          clearInterval(self.startupFadeTimer);
          self.startupFadeTimer = null;
          self.showStartupCover = false;
          if (typeof onDone === 'function') onDone();
        }
      }, 30);
    },

    handleStartupUpdateFound() {
      this.startupStatusText = '正在下载更新...';
    },

    handleStartupUpdateReady() {
      this.startupStatusText = '更新已就绪';
    },

    updateTime() {
      var now = new Date();
      // 分钟位没变就不赋值：time/date 是响应式的，每秒无条件赋值会让
      // 2000+ 行的桌面模板整页 diff 一秒一次（弱设备上持续底噪卡顿）
      var timeText = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      var minuteKey = now.getHours() * 60 + now.getMinutes();
      if (this._lastMinuteKey === minuteKey) return;
      this._lastMinuteKey = minuteKey;
      this.time = timeText;
      var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      this.date = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + weekDays[now.getDay()];
      // 课程表徽标：时钟每秒跑，徽标分钟级才变——按分钟节流，读库也只在分钟翻转时做
      this.refreshNextClass(now);
    },

    /** 桌面「下一节课」徽标（与课程表 app 共享 Dbase 数据） */
    refreshNextClass(now) {
      var raw = null;
      try {
        if (this.$Dbase && typeof this.$Dbase.read === 'function') raw = this.$Dbase.read(TT_DB_KEY);
      } catch (e) {}
      if (!raw || typeof raw !== 'object') { this.nextClassText = ''; return; }
      try {
        this.nextClassText = ttDesktopText(ttNormalize(raw), now || new Date());
      } catch (e) { this.nextClassText = ''; }
    },

    onCoverClick() {
      this.coverClickCount++;
      if (this.coverClickCount >= 5) {
        this.coverClickCount = 0;
        this.showLockDialog = true;
      }
    },

    confirmLockDesktop() {
      this.lockDesktop = true;
      this.showLockDialog = false;
      this.coverClickCount = 0;
    },

    cancelLockDesktop() {
      this.showLockDialog = false;
      this.coverClickCount = 0;
    },

    queueItemRef(index) {
      return 'queueItem' + index;
    },

    openQueueDrawer() {
      this.showQueue = true;
      this.displayQueueLimit = 20;
      let self = this;
      setTimeout(() => {
        self.drawerVisible = true;
        setTimeout(() => {
          self.displayQueueLimit = 9999;
          self.scrollQueueToCurrent();
        }, 350);
      }, 30);
    },

    closeQueueDrawer() {
      this.drawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showQueue = false;
      }, 300);
    },

    // ===== 本地歌单抽屉 =====
    openPlaylistDrawer() {
      this.loadPlaylists();
      this.playlistViewMode = 'list';
      this.showPlaylistDrawer = true;
      let self = this;
      setTimeout(() => {
        self.playlistDrawerVisible = true;
      }, 30);
    },

    closePlaylistDrawer() {
      this.playlistDrawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showPlaylistDrawer = false;
      }, 300);
    },

    async createPlaylistByInput() {
      var input = await openKeyboard('新建歌单');
      var name = String(input || '').trim();
      if (!name) return;
      var id = this.createPlaylist(name);
      this.playlistViewMode = 'detail';
      this.activePlaylistId = id;
    },

    openPlaylistDetail(plId) {
      if (!plId) return;
      this.activePlaylistId = plId;
      this.playlistViewMode = 'detail';
    },

    closePlaylistDetail() {
      this.playlistViewMode = 'list';
      this.activePlaylistId = '';
    },

    movePlaylistSong(index, dir) {
      var to = index + dir;
      var total = this.activePlaylistSongs.length;
      if (to < 0 || to >= total) return;
      this.moveSongInPlaylist(this.activePlaylistId, index, to);
    },

    removePlaylistSong(index) {
      this.removeSongFromPlaylist(this.activePlaylistId, index);
    },

    managePlaylist(plId) {
      if (!plId) return;
      this.playlistManageTargetId = plId;
      this.showPlaylistManageDialog = true;
    },

    closePlaylistManageDialog() {
      this.showPlaylistManageDialog = false;
      this.playlistManageTargetId = '';
    },

    async renamePlaylistByInput() {
      var pl = this.playlistById(this.playlistManageTargetId);
      if (!pl) return;
      var input = await openKeyboard(pl.name || '');
      var name = String(input || '').trim();
      if (!name) return;
      this.renamePlaylist(this.playlistManageTargetId, name);
      this.showPlaylistManageDialog = false;
      this.playlistManageTargetId = '';
    },

    askDeletePlaylist() {
      this.showPlaylistManageDialog = false;
      this.showPlaylistDeleteDialog = true;
    },

    cancelDeletePlaylist() {
      this.showPlaylistDeleteDialog = false;
    },

    doDeletePlaylist() {
      var plId = this.playlistManageTargetId;
      this.deletePlaylist(plId);
      if (this.activePlaylistId === plId) {
        this.playlistViewMode = 'list';
        this.activePlaylistId = '';
      }
      this.showPlaylistDeleteDialog = false;
      this.playlistManageTargetId = '';
    },

    scrollQueueToCurrent() {
      if (this.playQueueIdx < 0) return;
      var self = this;
      var run = function() {
        try {
          var scroller = self.$refs.queueScroller;
          var refs = self.$refs[self.queueItemRef(self.playQueueIdx)];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (scroller && el && scroller.scrollToElement) {
            scroller.scrollToElement(el, { animated: true });
          } else if (self.$page && self.$page.$dom && self.$page.$dom.scrollToElement && el) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() {
          setTimeout(run, 30);
          setTimeout(run, 90);
        });
      } else {
        setTimeout(run, 60);
      }
    },

    clearDesktopQueue() {
      this.clearQueue();
    },

    removeDesktopQueueItem(index) {
      this.removeQueueItem(index);
    },

    // 检测设备是否安装了 LoliMedio（appid 尾9），装了就在桌面显示入口。
    // 两个坑都堵上：① 桌面刚启动时页面 Shell 可能还没初始化（readLocalApps 现在自带
    // bridge 兜底）；② miniapp_cli install 是后台异步的，回到桌面时 packages.json
    // 可能还没写入新应用——所以未命中时按 1.5s/3s/5s/8s/12s 重试，直到扫到为止
    detectLoliMedia() {
      this.loliMediaInstalled = this._scanLoliMedia();
      this._scheduleLoliMediaRetry();
      this.scanDeskApps();
    },
    // ===== 桌面动态应用入口：只铺「商店在架（shops.json appid 白名单）∩ 已安装」的第三方应用 =====
    // 系统内置应用（rom 自带）与来源不明的本地包一律不上桌面。白名单未拉取到时宁可空着也不乱放。
    // 白名单双源：内存 _shopIds（本次会话拉过）→ Dbase 缓存 desk_shop_map（上次拉的，回桌面秒出不联网等）；
    // checkStoreUpdates 拉到新表后回写缓存并重扫。LoliMedia 卡走本地扫描即时出现，本缓存让其余应用与它同拍。
    scanDeskApps() {
      var mainId = '8001687764241341';
      var mediaId = '8001687764241349';
      var shopIds = this._shopIds || {};
      var hasShop = false;
      for (var k in shopIds) { if (shopIds[k]) { hasShop = true; break; } }
      if (!hasShop) {
        // 首选内存，其次 Dbase 缓存（上次成功拉的商店表）
        try {
          var cached = this.$Dbase && this.$Dbase.read ? this.$Dbase.read('desk_shop_map') : null;
          if (cached && typeof cached === 'object' && !Array.isArray(cached)) {
            var n = 0;
            for (var ck in cached) { if (cached[ck]) n++; }
            if (n > 0) { shopIds = cached; hasShop = true; }
          }
        } catch (e) {}
      }
      if (!hasShop) { this.deskApps = []; return; }
      var apps = [];
      try { apps = readLocalApps(this) || []; } catch (e) {}
      var list = [];
      for (var i = 0; i < apps.length; i++) {
        var item = apps[i] || {};
        var id = String(item.appid || item.appId || item.id || '').trim();
        if (!/^[0-9]{6,20}$/.test(id) || id === mainId || id === mediaId) continue;
        var shop = shopIds[id];
        if (!shop) continue;
        // 图标/名称一律用商店在架数据（主人定：不用设备 app 图标）
        var name = String(shop.name || '').trim() || String(item.name || '').trim() || ('应用 ' + id.slice(-4));
        list.push({
          id: id,
          name: name,
          fallback: name.charAt(0).toUpperCase(),
          icon: String(shop.img || '').trim()
        });
      }
      // 去重（同 appid 只留首个）并保持稳定顺序
      var seen = {};
      var out = [];
      for (var j = 0; j < list.length; j++) {
        if (seen[list[j].id]) continue;
        seen[list[j].id] = true;
        out.push(list[j]);
      }
      this.deskApps = out;
    },
    openDeskApp(a) {
      if (!a || !a.id) return;
      try { if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('ob_boot_trace', { stage: 'tap_deskapp_' + a.id, at: Date.now() }); } catch (e) {}
      // 与 LoliMedia 卡同款更新门：商店有新版先问更新，忽略/取消才进应用
      var upd = (this.storeUpdateMap || {})[a.id];
      if (upd) { this.askStoreUpdate(upd); return; }
      try { $falcon.navTo('falcon://' + a.id + '/index'); } catch (e) {}
    },
    _scanLoliMedia() {
      try {
        var apps = readLocalApps(this) || [];
        for (var i = 0; i < apps.length; i++) {
          var id = String((apps[i] && (apps[i].appid || apps[i].appId || apps[i].id)) || '').trim();
          if (id === '8001687764241349') return true;
        }
      } catch (e) {}
      return false;
    },
    _scheduleLoliMediaRetry() {
      var self = this;
      if (this._lmRetryTimer) { clearTimeout(this._lmRetryTimer); this._lmRetryTimer = null; }
      if (this.loliMediaInstalled) return;
      var delays = [1500, 3000, 5000, 8000, 12000];
      var idx = 0;
      var step = function () {
        if (self.loliMediaInstalled || idx >= delays.length) return;
        var d = delays[idx++];
        self._lmRetryTimer = setTimeout(function () {
          self._lmRetryTimer = null;
          if (self._scanLoliMedia()) { self.loliMediaInstalled = true; return; }
          step();
        }, d);
      };
      step();
    },
    // ===== 商店应用更新检查（桌面红点）=====
    // 桌面图标类型 → 本地应用 appid（ store 安装的应用才有商店更新可言）
    storeUpdateAppId: function (type) {
      var map = { lolimedia: '8001687764241349' };
      return map[type] || '';
    },
    hasStoreUpdate: function (type) {
      var id = this.storeUpdateAppId(type);
      return !!(id && this.storeUpdateMap[id]);
    },
    storeUpdateIgnoreMap: function () {
      try {
        var v = this.$Dbase && this.$Dbase.read ? this.$Dbase.read('desktop_upd_ignore') : null;
        return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
      } catch (e) { return {}; }
    },
    saveStoreUpdateIgnore: function (id, version) {
      try {
        var m = this.storeUpdateIgnoreMap();
        m[String(id)] = String(version);
        if (this.$Dbase && this.$Dbase.write) this.$Dbase.write('desktop_upd_ignore', m);
      } catch (e) {}
    },
    checkStoreUpdates: function () {
      var self = this;
      if (this._storeUpdateBusy) return;
      if (!this.$Fetch || !this.$Fetch.fetch) return; // 网络模块未就绪，下轮 onShow 再试
      this._storeUpdateBusy = true;
      this.$Fetch.fetch(SHOP_LIST_URL, { method: 'GET', timeout: 6000 })
        .then(function (res) {
          var raw = '';
          if (res && (res.ok || res.body || res.data)) {
            raw = res.body || res.data || '';
            if (!raw && typeof res.text === 'function') { try { raw = res.text(); } catch (e) {} }
          }
          if (!raw) throw new Error('empty');
          var json = null;
          try { json = JSON.parse(raw); } catch (e) { json = null; }
          if (!Array.isArray(json)) throw new Error('bad');
          // 桌面动态应用入口数据源：商店在架 appid → {name, img}（名称/图标一律用商店数据）
          var sidMap = {};
          for (var si = 0; si < json.length; si++) {
            var sapp = json[si] || {};
            var sid = String(sapp.appId || sapp.appid || sapp.id || '').trim();
            if (sid) sidMap[sid] = { name: String(sapp.name || ''), img: String(sapp.img || '') };
          }
          self._shopIds = sidMap;
          // 白名单落缓存：下次回桌面 scanDeskApps 直接用，不必等联网（LoliMedia 卡同拍出现）
          try {
            if (self.$Dbase && typeof self.$Dbase.write === 'function') self.$Dbase.write('desk_shop_map', sidMap);
          } catch (e) {}
          self.scanDeskApps();
          var ignore = self.storeUpdateIgnoreMap();
          var installed = readLocalApps(self) || [];
          var map = {};
          for (var i = 0; i < installed.length; i++) {
            var dev = installed[i] || {};
            var id = String(dev.appid || dev.appId || dev.id || '').trim();
            if (!id) continue;
            var shop = null;
            for (var j = 0; j < json.length; j++) {
              var cand = json[j] || {};
              var cid = String(cand.appid || cand.appId || cand.id || '').trim();
              if (cid === id) { shop = cand; break; }
            }
            if (!shop) continue;
            var shopV = String(shop.version || '').trim();
            var devV = String(dev.version || '').trim();
            if (!shopV || !devV) continue;
            if (!self.isNewerVersion(shopV, devV)) continue;
            if (String(ignore[id] || '') === shopV) continue; // 用户已选择忽略这一版
            var chs = Array.isArray(shop.urls) ? shop.urls : [];
            var url = '';
            for (var c = 0; c < chs.length; c++) {
              var u = String((chs[c] && (chs[c].url || chs[c].href || chs[c].link)) || '').trim();
              if (u) { url = u; break; }
            }
            if (!url) continue;
            map[id] = { id: id, name: String(shop.name || dev.name || '应用').trim() || '应用', version: shopV, devVersion: devV, url: url };
          }
          self.storeUpdateMap = map;
        })
        .catch(function () { /* 网络失败静默：不打断桌面，下次 onShow 再试 */ })
        .then(function () { self._storeUpdateBusy = false; });
    },
    // v2.0.59：$falcon.toast 在部分宿主构建上不存在（本仓其他页面全都 typeof 守卫过，
    // 这里旧代码裸调 → TypeError → runStoreUpdate 中途炸掉，_storeUpdateDlBusy 已置位
    // 无人复位 → 之后每次点红点图标都在 busy 闸上静默返回＝「点图标没反应」）。
    // 统一走 modal.toast → $falcon.toast → console 三级兜底，绝不抛。
    deskToast: function (msg) {
      try {
        if (!this._desktopModal) {
          try { this._desktopModal = weex.requireModule('modal'); } catch (e0) { this._desktopModal = null; }
        }
        if (this._desktopModal && typeof this._desktopModal.toast === 'function') {
          this._desktopModal.toast({ message: String(msg), duration: 2.5 });
          return;
        }
      } catch (e1) {}
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
          $falcon.toast(String(msg));
          return;
        }
      } catch (e2) {}
      try { console.log('[DESK] ' + msg); } catch (e3) {}
    },
    askStoreUpdate: function (upd) {
      var self = this;
      try {
      if (!this._desktopModal) {
        try { this._desktopModal = weex.requireModule('modal'); } catch (e) { this._desktopModal = null; }
      }
      var msg = upd.name + ' 有新版本 ' + upd.version + '（当前 ' + upd.devVersion + '），是否立即更新？';
      if (this._desktopModal && this._desktopModal.confirm) {
        this._desktopModal.confirm({
          message: msg,
          okTitle: '立即更新',
          cancelTitle: '忽略此版本',
        }, function (ok) {
          if (ok) self.runStoreUpdate(upd);
          else {
            self.saveStoreUpdateIgnore(upd.id, upd.version);
            var m = {};
            for (var k in self.storeUpdateMap) m[k] = self.storeUpdateMap[k];
            delete m[upd.id];
            self.storeUpdateMap = m;
            self.deskToast('已忽略 ' + upd.name + ' ' + upd.version);
          }
        });
      } else {
        // modal 不可用时保守直接更新（不替用户做决定忽略）
        self.runStoreUpdate(upd);
      }
      } catch (e) {
        // confirm 本身炸（宿主 modal 异常）：别让点图标彻底没反应，直接走更新
        self.runStoreUpdate(upd);
      }
    },
    // 下载并安装商店应用更新：curl 落盘 → miniapp_cli install（与商店页同链路，宿主不重启）
    runStoreUpdate: function (upd) {
      if (!this.Shell || !this.Shell.exec) {
        this.deskToast('Shell 不可用，请手动更新');
        return;
      }
      if (this._storeUpdateDlBusy) return;
      this._storeUpdateDlBusy = true;
      var self = this;
      // v2.0.59：busy 闸必须任何路径都放（含同步异常），否则一次异常后点图标永久没反应
      var done = function () { self._storeUpdateDlBusy = false; };
      try {
      var fileName = 'upd_' + upd.id + '_' + upd.version + '.amr';
      var savedPath = '/userdisk/Favorite/' + fileName;
      this.deskToast('开始下载 ' + upd.name + ' ' + upd.version + '…');
      try { this.Shell.exec('rm -f "' + savedPath + '"'); } catch (e) {}
      var cmd = 'curl -k -L --connect-timeout 8 -m 580 "' + this.escapeShellDoubleQuoted(upd.url) + '" -o "' + savedPath + '" && echo DL_OK || echo DL_FAIL';
      this.Shell.execAsync(cmd).then(function (r) {
        var out = (typeof r === 'object' ? (r.output || r.stdout || '') : r) || '';
        if (String(out).indexOf('DL_OK') === -1) {
          done();
          try { self.Shell.exec('rm -f "' + savedPath + '"'); } catch (e) {}
          self.deskToast('下载失败，请检查网络');
          return;
        }
        self.deskToast('下载完成，正在安装…');
        setTimeout(function () {
          try {
            self.Shell.exec('sh -c \'miniapp_cli install "' + self.escapeShellDoubleQuoted(savedPath) + '" && rm -f "' + self.escapeShellDoubleQuoted(savedPath) + '"\' > /dev/null 2>&1 &');
          } catch (e) {}
          done();
          // 装完触发一次重查（版本已变，红点自然消失；packages.json 写入有延迟，靠 shop_app_installed 再刷）
          setTimeout(function () { self.checkStoreUpdates(); }, 2500);
        }, 300);
      }).catch(function () {
        done();
        self.deskToast('下载失败，请检查网络');
      });
      } catch (e) {
        done(); // 同步异常也放闸，并给出可见反馈
        this.deskToast('更新失败：' + (e && e.message ? e.message : '未知错误'));
      }
    },
    // 商店装完应用会 $falcon.trigger('shop_app_installed')（同应用内事件可达），
    // 桌面监听它即时刷新联动入口，不等重试节奏
    ensureShopInstallListener() {
      if (this._shopInstallBound) return;
      this._shopInstallBound = true;
      var self = this;
      try {
        if (typeof $falcon !== 'undefined' && typeof $falcon.on === 'function') {
          this._shopInstallHandler = function () { self.detectLoliMedia(); self.checkStoreUpdates(); };
          $falcon.on('shop_app_installed', this._shopInstallHandler);
        }
      } catch (e) {}
    },

    openApp(type, payload) {
      if (type === 'lolimedia') {
        try { if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('ob_boot_trace', { stage: 'tap_lolimedia' + (this.storeUpdateMap['8001687764241349'] ? '_upd' : ''), at: Date.now() }); } catch (e) {}
        // 商店有更新先问：立即更新 / 忽略此版本
        var upd = this.storeUpdateMap['8001687764241349'];
        if (upd) { this.askStoreUpdate(upd); return; }
        // LoliMedio（appid 尾9）已独立安装，走应用间跳转
        try { $falcon.navTo('falcon://8001687764241349/index'); } catch (e) {}
        return;
      }
      if (type === 'browser') {
        this.showBetaDialog = true;
        return;
      }
      markDesktopActivity(this, type);
      try { if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('ob_boot_trace', { stage: 'tap_' + String(type), at: Date.now() }); } catch (e) {}
      var routes = { 
        'qq': 'apps_qqbot', 'claude': 'apps_chats', 'chaty': 'apps_chaty', 
        'camera': 'tools_camera', 
        'browser': 'apps_webui', 'assis': 'apps_assis',
        'gallery': 'tools_gallery', 'settings': 'tools_settings',
        'tools': 'apps_tools', 'onion': 'apps_onion',
        'rccws': 'apps_rccws', 'foods': 'apps_foods', 'timetable': 'apps_timetable',
        'bilibili': 'apps_bilis'
      };
      if (routes[type] && typeof $falcon !== 'undefined') {
        if (type === 'qq' && this.clearQQDesktopMessages) {
          this.clearQQDesktopMessages();
        }
        if (type === 'chaty' && this.clearChatyDesktopMessages) {
          this.clearChatyDesktopMessages();
        }
        if (type === 'rccws' && this.clearRccwsDesktopMessages) {
          this.clearRccwsDesktopMessages();
        }
        var navPayload = { from: 'desktop' };
        if (payload && payload._aiChatId) navPayload.chatId = String(payload._aiChatId);
        $falcon.navTo(routes[type], navPayload);
      }
    },

    // ==========================================
    // 正太云账户系统（自 settings.vue 迁移，进入桌面自动验证登录）
    // ==========================================

    /** 点击桌面账户状态条：跳转设置页（settings 内可登录/退出） */
    openAccountPage() {
      this.openApp('settings');
    },

    /** 从本地数据库同步登录态（settings 登录/退出后回桌面即时刷新状态） */
    syncLoginState() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return;
      try {
        var saved = this.$Dbase.read('sys_login_session');
        if (saved && saved.id && saved.cookie) {
          if (!this.isLoggedIn || this.userInfo.id !== saved.id) {
            this.userInfo = Object.assign({}, this.userInfo, saved);
          }
          this.isLoggedIn = true;
        } else {
          this.isLoggedIn = false;
        }
        // ★ 登录/退出后同步 chaty 登录账号（cookie 变化则更新 wsToken 并重连）
        if (typeof this.refreshChatyBgCookie === 'function') {
          this.refreshChatyBgCookie();
        }
      } catch (e) {}
    },

    /** 从本地数据库恢复登录态并自动验证 */
    loadSavedLogin() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return;
      try {
        var saved = this.$Dbase.read('sys_login_session');
        if (saved && saved.id && saved.cookie) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.isLoggedIn = true;
          this.logDesktopTrace('login', '已恢复登录: ' + saved.id);
          // 恢复后静默验证登录态（cookie 过期会自动刷新）
          var self = this;
          setTimeout(function() { self.verifyLogin(); }, 800);
        } else if (saved && saved.id && saved.pw) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.logDesktopTrace('login', '检测到本地账号密码，正在恢复登录...');
          var self2 = this;
          setTimeout(async function() {
            var r = await self2.refreshCookieBySavedLogin();
            self2.loginRefreshLoading = false;
            if (r && r.ok) self2.fetchUserInfo(true);
          }, 800);
        }
      } catch (e) {}
    },

    /** 自动验证登录：每次回到桌面都拉取最新用户信息，避免显示旧缓存；cookie 过期内部自动刷新 */
    verifyLogin() {
      if (!this.isLoggedIn || !this.userInfo.cookie) return;
      this.fetchUserInfo();
    },

    /** 保存登录态到本地数据库 */
    saveLoginSession() {
      if (!this.$Dbase || typeof this.$Dbase.write !== 'function') return;
      try {
        this.$Dbase.write('sys_login_session', {
          id: this.userInfo.id,
          chaty_id: this.userInfo.chaty_id,
          nick: this.userInfo.nick,
          avatar: this.userInfo.avatar,
          money: this.userInfo.money,
          point: this.userInfo.point,
          power: this.userInfo.power,
          powerText: this.userInfo.powerText,
          cookie: this.userInfo.cookie,
          pw: this.userInfo.pw
        });
      } catch (e) {}
    },

    /** 清除本地登录态 */
    clearLoginSession() {
      if (!this.$Dbase || typeof this.$Dbase.write !== 'function') return;
      try {
        this.$Dbase.write('sys_login_session', null);
      } catch (e) {}
    },

    /** 退出登录：清除登录态与账户信息（cookie 过期且无法刷新时调用） */
    executeLogout() {
      this.isLoggedIn = false;
      this.userInfo = {
        id: '', nick: '', avatar: '',
        money: 0, point: 0, power: 0,
        powerText: '普通用户', cookie: '', pw: ''
      };
      this.clearLoginSession();
      this.logDesktopTrace('login', '已退出登录');
    },

    /** 使用本地保存的账号密码刷新 cookie
     *  返回 { ok, cookie, reason, msg }：reason='auth'=服务器明确拒绝（才允许自动退出登录）；
     *  'network'=网络异常/响应不可读/桥不可用；'nocred'=本地无保存凭证；'busy'=已在刷新中
     */
    async refreshCookieBySavedLogin() {
      if (this.loginRefreshLoading) return { ok: false, reason: 'busy' };
      if (!this.$Fetch || typeof this.$Fetch.fetch !== 'function') return { ok: false, reason: 'network' };

      var session = null;
      if (this.$Dbase && typeof this.$Dbase.read === 'function') {
        try { session = this.$Dbase.read('sys_login_session'); } catch (e) {}
      }

      var savedId = '';
      var savedPw = '';

      if (session && session.id && session.pw) {
        savedId = String(session.id || '');
        savedPw = String(session.pw || '');
      } else if (this.userInfo.id && this.userInfo.pw) {
        savedId = String(this.userInfo.id || '');
        savedPw = String(this.userInfo.pw || '');
      }

      if (!savedId || !savedPw) {
        this.logDesktopTrace('login', '本地未找到可用账号密码，无法自动刷新登录');
        return { ok: false, reason: 'nocred' };
      }

      var account = savedId.replace('@qq.com', '').trim();
      if (!account) return { ok: false, reason: 'nocred' };

      this.loginRefreshLoading = true;
      this.logDesktopTrace('login', '检测到登录过期，正在自动刷新 cookie...');

      try {
        var res = await this.$Fetch.fetch(
          AUTH_LOGIN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: account, pw: savedPw }),
            timeout: 15,
            verifySSL: false
          }
        );

        var data = null;
        try { data = res.json(); } catch (e) {
          try { data = JSON.parse(res.text()); } catch (e2) {}
        }

        if (data && data.code === 1 && data.cookie) {
          this.userInfo.id = savedId;
          if (data.chaty_id) this.userInfo.chaty_id = data.chaty_id;
          this.userInfo.pw = savedPw;
          this.userInfo.cookie = data.cookie;
          this.isLoggedIn = true;
          this.saveLoginSession();
          this.logDesktopTrace('login', 'cookie 已自动刷新');
          return { ok: true, cookie: data.cookie };
        }

        if (data) {
          // 服务器有响应且明确拒绝 → 真正的登录失败
          this.loginRefreshLoading = false;
          this.logDesktopTrace('login', '自动刷新 cookie 失败: ' + ((data && data.msg) || '账号或密码错误'));
          return { ok: false, reason: 'auth', msg: (data && data.msg) || '账号或密码错误' };
        }

        // 有响应但读不出内容（网关错误页等）→ 视为网络问题，不算登录失败
        this.loginRefreshLoading = false;
        this.logDesktopTrace('login', '自动刷新 cookie 响应异常（无法解析服务器返回），保留登录状态');
        return { ok: false, reason: 'network' };
      } catch (e) {
        this.loginRefreshLoading = false;
        this.logDesktopTrace('login', '自动刷新 cookie 异常: ' + (e && e.message ? e.message : e));
        return { ok: false, reason: 'network' };
      }
    },

    /** 拉取用户信息；cookie 过期时自动刷新并重试 */
    async fetchUserInfo(retriedAfterRefresh) {
      if (!this.$Fetch || typeof this.$Fetch.fetch !== 'function' || !this.userInfo.cookie) return;

      this.logDesktopTrace('login', '正在获取用户信息...');

      this.$Fetch.fetch(
        AUTH_GET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: this.userInfo.cookie }),
          timeout: 10,
          verifySSL: false
        }
      ).then(async res => {
        var result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }

        if (result && result.code === 1 && result.data) {
          var d = result.data;

          this.userInfo.nick = d.nick || this.userInfo.nick;
          // 对外展示/续登一律用 chaty号；d.id 是手机号，不写进会话（避免泄露）
          if (d.chaty_id) {
            this.userInfo.chaty_id = String(d.chaty_id);
            this.userInfo.id = String(d.chaty_id);
          }
          this.userInfo.money = d.money !== undefined ? d.money : this.userInfo.money;
          this.userInfo.point = d.point !== undefined ? d.point : this.userInfo.point;
          this.userInfo.power = d.power !== undefined ? d.power : this.userInfo.power;
          this.userInfo.powerText = ['普通用户', '管理员'][parseInt(this.userInfo.power)] || '普通用户';

          // 头像只认 auth 返回的（自定义或随机兜底），不再拼 QQ 头像
          if (d.avatar) {
            this.userInfo.avatar = d.avatar;
          }

          this.saveLoginSession();
          this.loginRefreshLoading = false;
        } else if (result && result.code === 0) {
          // 凭证失效（新 API 返回"请登录"/"登录已过期"等）→ 用本地账号密码自动刷新
          if (retriedAfterRefresh) {
            this.loginRefreshLoading = false;
            this.logDesktopTrace('login', 'cookie 刷新后仍获取失败，请重新登录');
            return;
          }

          var r = await this.refreshCookieBySavedLogin();
          this.loginRefreshLoading = false;
          if (r && r.ok) {
            this.fetchUserInfo(true);
            return;
          }

          if (r && r.reason === 'auth') {
            // 只有服务器明确拒绝凭证（账号或密码错误等）才自动退出登录
            this.logDesktopTrace('login', '登录凭证已被服务器拒绝（' + (r.msg || '账号或密码错误') + '），自动退出登录');
            this.executeLogout();
            return;
          }

          // 网络异常 / 无本地凭证 / 刷新进行中：不退出，保留登录态等待下次重试
          this.logDesktopTrace('login', '自动刷新登录未完成（网络问题或缺少本地凭证），保留登录状态');
        } else {
          this.loginRefreshLoading = false;
        }
      }).catch(err => {
        this.loginRefreshLoading = false;
        this.logDesktopTrace('login', '用户信息请求异常: ' + err);
      });
    },

    // ★ 修复：移除 qqBgRunning 的硬编码赋值
    initDesktop(M) {
      this.logDesktopTrace('initDesktop_begin');
      if (this.initBridge) {
        this.logDesktopTrace('initBridge_begin');
        this.initBridge(M);
      try { if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write('ob_boot_trace', { stage: 'desktop_ready', at: Date.now() }); } catch (e) {}
        this.logDesktopTrace('initBridge_end');
      }
      this.flushDesktopTraceBuffer();
      this.logDesktopTrace('loadDesktopLyricOffsetSeconds_begin');
      this.loadDesktopLyricOffsetSeconds();
      this.logDesktopTrace('loadDesktopLyricOffsetSeconds_end');
      this.logDesktopTrace('loadDesktopImageBackground_begin');
      this.loadDesktopImageBackground();
      this.logDesktopTrace('loadDesktopImageBackground_end');
      this.loadEnableShell();
      this.logDesktopTrace('loadDesktopMessages_begin');
      this.loadDesktopMessages();
      this.logDesktopTrace('loadDesktopMessages_end');
      // ★ 进入桌面自动恢复登录态并验证（cookie 过期会自动刷新）
      this.loadSavedLogin();
      this.logDesktopTrace('loadSavedLogin_end');
      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._musicCommandBound = function(e) { self.handleMusicCommand(e); };
        this._notificationPushedBound = function(e) { self.handleNotificationPushed(e); };
        this._globalNotificationBound = function(e) { self.handleGlobalNotificationModal(e); };

        $falcon.on('music_command', this._musicCommandBound);
        $falcon.on('desktop_notification_pushed', this._notificationPushedBound);
        $falcon.on('show_global_notification_modal', this._globalNotificationBound);
        this.logDesktopTrace('falcon_handlers_bound');
      }

      if (M) {
        var actualM = M.default ? M.default : M;
        if (actualM.Shell) this.Shell = actualM.Shell;
        else if (M.Shell) this.Shell = M.Shell;
      }

      if (this.initQQBackground) {
        this.logDesktopTrace('initQQBackground_begin');
        this.initQQBackground(M);
        this.logDesktopTrace('initQQBackground_end');
        // ★ 不再写 this.qqBgRunning = true，改用 computed 自动判断
      }
      if (this.initChatyBackground) {
        // RKA（RV1106/uClibc）：原生 Chaty 引擎 WS 连接必 SIGABRT（11-07 core 实锤），
        // 桌面后台不启动；chatyBgEnabled 恒 false，自动重连路径也不会触发
        this.logDesktopTrace('initChatyBackground_begin');
        this.initChatyBackground(M);
        this.logDesktopTrace('initChatyBackground_end');
      }
      if (this.initRccwsBackground) {
        this.logDesktopTrace('initRccwsBackground_begin');
        this.initRccwsBackground(M);
        this.logDesktopTrace('initRccwsBackground_end');
      }
      // 卡西引擎层（闹钟/计时真定时器 + 独守时的 kx 流水/工具）：必须在
      // initRccwsBackground 之后（$rcBgDbase 由它设置）
      if (this.initRckxBackground) {
        this.logDesktopTrace('initRckxBackground_begin');
        this.initRckxBackground();
        this.logDesktopTrace('initRckxBackground_end');
      }
      if (this.initOther) {
        this.logDesktopTrace('initOther_begin');
        this.initOther(M);
        this.logDesktopTrace('initOther_end');
      }
      this.logDesktopTrace('startDesktopStatusMonitor_begin');
      this.startDesktopStatusMonitor();
      this.logDesktopTrace('startDesktopStatusMonitor_end');
      this.logDesktopTrace('initDesktop_finish');
    },

    startDesktopStatusMonitor() {
      this.stopDesktopStatusMonitor();
      this.syncDesktopRuntimeStatus();
      var self = this;
      this.desktopStatusMonitorTimer = setInterval(function () {
        self.syncDesktopRuntimeStatus();
        // ★ 2.0.89 本体内置哔哩后台听：播控 HTTP 服务（18093）自愈 +
        //   bilis 页 own 的后台听 2s 追平曲目/进度
        try { if (typeof self.syncPageOwnDisplayState === 'function') self.syncPageOwnDisplayState(); } catch (e3) {}
        try { self.startLmcHttpServer(); } catch (e2) {}
      }, 3000);
    },

    stopDesktopStatusMonitor() {
      if (this.desktopStatusMonitorTimer) {
        clearInterval(this.desktopStatusMonitorTimer);
        this.desktopStatusMonitorTimer = null;
      }
    },

    // ---- 2.0.89 跨应用/跨页播控 HTTP 服务（端口 18093；本体 bilis 后台听）----
    // 自 LoliMedia desktop.vue v1.21.57 同款移植。路由：
    //   GET /lmc            → 播放快照即答即回（请求本身就是心跳）
    //   GET /lmc/cmd?a=xx   → toggle/next/prev，restoreState 对齐后走本页
    //                          musicMixin 的 handleMusicCommand（与 $falcon
    //                          music_command 同一分发面）
    //   POST /lmc/queue     → 页内大数据通道（哔哩合集/分P后台听）：
    //                          body JSON {action:'play_list'|'stop_bg', list, mode}
    // jsapi HttpServer（$falcon.jsapi 探测 + bridge 导出兜底），tick 驱动自愈。
    // 注：若 LoliMedia（尾9）同时在跑，两端抢绑 18093——先绑定者服务，协议一致。
    // ★ 2026-11-07 修「截屏预览/长按 HOME 面板显示不出来」：
    // 原生 HttpServerEngine 是进程级单例（HttpServerEngine::s_instance），Start()
    // 端口不同会先 Stop() 旧服务，setEventCallback 也是全局唯一——2.0.89 引入
    // 18093 播控服务后，18090(kb/shot/mt/mc/clip/gl) 与 18093(lmc) 互相抢绑，
    // 谁后起谁活。18093 一旦赢，/shot /mt 没有文件兜底 → 截屏预览和长按面板
    // 完全静默（/kb /mc /clip /gl 有文件兜底所以不易察觉）。
    // 现统一只用 18090 一个服务，/lmc* 路由由 onKbHttpEvent 分发；
    // 每 3s 顺带校验引擎端口，被抢绑就抢回来（防以后又有人加第二个服务）。
    startLmcHttpServer() {
      var srv = this.kbHttpServer;
      if (srv && typeof srv.getState === 'function') {
        var st = null;
        try { st = srv.getState(); } catch (e0) { st = null; }
        // 2.0.99：running=false 时 port 仍保留旧值，只看端口会漏掉「服务被停掉」
        // 这一路（框架 Stop/ForceRelease 后 JS 侧句柄还在）。端口不对或没在跑都
        // 标脏，让 startKbHttpServer 的 retry 分支重新 start 并重挂事件回调。
        if (!st || st.running !== true || Number(st.port) !== 18090) this._kbStartOk = false;
      }
      this.startKbHttpServer();
      if (this.kbHttpServer) this.lmcHttpServer = this.kbHttpServer;
    },
    lmcHttpRespond(id, status, obj) {
      var srv = this.lmcHttpServer || this.kbHttpServer;
      if (!srv || typeof srv.respond !== 'function') return;
      try { srv.respond(id, status, JSON.stringify(obj || {}), 'application/json'); } catch (e) {}
    },
    onLmcHttpEvent(evt) {
      if (!evt || typeof evt !== 'object' || evt.type !== 'request') return;
      var path = typeof evt.path === 'string' ? evt.path : '';
      var q = evt.query && typeof evt.query === 'object' ? evt.query : {};
      if (path === '/lmc') {
        var st = null;
        try { st = this.$Dbase.read('desktop_player_state'); } catch (e1) {}
        var np = (st && st.nowPlaying) || {};
        this.lmcHttpRespond(evt.id, 200, {
          ts: Date.now(),
          playing: !!(st && st.playing),
          paused: !!(st && st.paused),
          nowPlaying: { title: String(np.title || ''), singer_text: String(np.singer_text || '') },
          v: this.appVersion || ''
        });
        return;
      }
      if (path === '/lmc/cmd') {
        var act = String(q.a || q.action || '');
        if (act !== 'toggle' && act !== 'next' && act !== 'prev') {
          this.lmcHttpRespond(evt.id, 400, { error: 'bad_action' });
          return;
        }
        try { this.restoreState(); } catch (e6) {}   // 对齐队列/当前歌再分发
        this.handleMusicCommand({ data: { action: act } });
        this.lmcHttpRespond(evt.id, 200, { ok: 1, action: act });
        return;
      }
      if (path === '/lmc/queue') {
        // 页内大数据通道（哔哩合集/分P后台听）：POST body JSON（原生上限 1MB），
        // 载荷 {action:'play_list'|'play_list_at'|'stop_bg', list, mode}，走 handleMusicCommand 同一分发面
        var payload = null;
        var raw = '';
        if (typeof q.data === 'string' && q.data) raw = q.data;
        else if (typeof evt.body === 'string' && evt.body) raw = evt.body;
        if (raw) { try { payload = JSON.parse(raw); } catch (e7) { payload = null; } }
        if (!payload || !payload.action) {
          this.lmcHttpRespond(evt.id, 400, { error: 'no_action' });
          return;
        }
        this.handleMusicCommand({ data: payload });
        this.lmcHttpRespond(evt.id, 200, { ok: 1, action: payload.action });
        return;
      }
      this.lmcHttpRespond(evt.id, 404, { error: 'not_found' });
    },
    runLmcExtTick() { this.startLmcHttpServer(); },   // 兼容壳：老调用点归一到 HTTP 服务自愈

    readDesktopPlayerState() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return null;
      try {
        var state = this.$Dbase.read('desktop_player_state');
        return state && typeof state === 'object' ? state : null;
      } catch (e) {
        return null;
      }
    },

    buildDesktopRuntimeStatus() {
      var activity = readDesktopActivity(this);
      var playerState = this.readDesktopPlayerState();
      var now = Date.now();
      var activeStatus = activity && activity.active !== false ? activity : null;
      var hasBgMusic = !!(playerState && playerState.playing && playerState.nowPlaying);

      if (activeStatus && parseInt(activeStatus.priority, 10) >= 100) {
        return {
          status: activeStatus.label || '',
          scene: activeStatus.scene || '',
          source: 'activity',
          priority: parseInt(activeStatus.priority, 10) || 0,
          pageKey: activeStatus.pageKey || '',
          updatedAt: now
        };
      }

      if (hasBgMusic) {
        var song = playerState.nowPlaying || {};
        return {
          status: '听歌ing',
          scene: 'music',
          source: 'background_music',
          priority: 80,
          pageKey: '',
          songTitle: song.title || '',
          songArtist: song.singer_text || '',
          updatedAt: now
        };
      }

      if (activeStatus && parseInt(activeStatus.priority, 10) > 0) {
        return {
          status: activeStatus.label || '',
          scene: activeStatus.scene || '',
          source: 'activity',
          priority: parseInt(activeStatus.priority, 10) || 0,
          pageKey: activeStatus.pageKey || '',
          updatedAt: now
        };
      }

      return {
        status: '摸鱼ing',
        scene: 'idle',
        source: 'idle',
        priority: 10,
        pageKey: '',
        updatedAt: now
      };
    },

    syncDesktopRuntimeStatus() {
      var runtime = this.buildDesktopRuntimeStatus() || {};
      // updatedAt 每次都变，不能进比较键，否则去重永远不生效
      var nextStr = JSON.stringify([
        runtime.status, runtime.scene, runtime.source, runtime.priority,
        runtime.pageKey, runtime.songTitle, runtime.songArtist
      ]);
      if (nextStr === this.lastDesktopRuntimeStatusStr) return;
      this.lastDesktopRuntimeStatusStr = nextStr;
      writeDesktopRuntimeStatus(this, runtime);
    },

    loadDesktopLyricOffsetSeconds() {
      var offset = 2;
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object' && configs.desktopLyricOffsetSeconds !== undefined) {
            var n = parseFloat(String(configs.desktopLyricOffsetSeconds));
            if (!isNaN(n)) offset = n;
          }
        } catch(e) {}
      }
      this.desktopLyricOffsetSeconds = offset;
      this.logDesktopTrace('desktop_lyric_offset_loaded', 'offset=' + offset);
    },

    loadDesktopImageBackground() {
      // Ztai 换皮：桌面固定使用内置深色壁纸（照片壁纸会破坏对比度，设置页仍保留手动恢复入口）
      this.desktopImageBgEnabled = true;
      this.desktopImageBgPath = '';
      this.logDesktopTrace('desktop_image_background_loaded', 'ztai builtin wallpaper');
    },

    loadEnableShell() {
      var enabled = false;
      var foodsEnabled = false;
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') {
            enabled = !!configs.enableShell;
            foodsEnabled = !!configs.enableFoods;
          }
        } catch(e) {}
      }
      this.enableShell = enabled;
      this.enableFoods = foodsEnabled;
      this.logDesktopTrace('enable_shell_loaded', 'enabled=' + enabled);
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      // v2.0.44 引擎假活自愈跟踪（健康时间戳挂 vm：闭包变量换曲即丢）
      var lastRawPos = 0; var frozenTicks = 0;
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;
        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        // v2.0.44 引擎假活自愈：isPlaying 冻结 true 但 position 连续 20 拍（10s）
        // 不动 = ffmpeg 已死。真播放 position 每拍在走；暂停走 isPlaying=false
        // 分支不进此守卫。连续 3 次假活停轮询置 error idle（手动点播可恢复）。
        if (isPlaying && info && info.position > 0) {
          if (info.position === lastRawPos) {
            frozenTicks++;
            if (frozenTicks >= 20) {
              frozenTicks = 0; lastRawPos = 0;
              // 距上次健康播放超 5 分钟 = 新的独立事故，历史假活计数清零
              if (Date.now() - (Number(self._engineHealthyAt) || 0) > 300000) self._engineFrozenNexts = 0;
              self._engineFrozenNexts = (Number(self._engineFrozenNexts) || 0) + 1;
              try { self.$videoPlayer.stopAudio(); } catch (eFz) {}
              self.audioPlaying = false; lastPlayingState = false; lastPosition = 0;
              if (self._engineFrozenNexts >= 3) {
                self._engineFrozenNexts = 0;
                if (self.nowPlaying) self.nowPlaying.quality = 'error';
                self.stopAudioInfoPolling();
                self.syncStateToDbase();
                return;
              }
              self.syncStateToDbase();
              self.handleAutoNext();
              return;
            }
          } else {
            frozenTicks = 0;
            self._engineHealthyAt = Date.now();   // position 在走 = 引擎健康
          }
          lastRawPos = info.position;
        }
        if (info) {
          if (!self.isAudioDragging) {
            self.audioPosition = info.position || 0;
          }
          if (info.duration && info.duration > 0) self.audioDuration = self.normalizeDurationToMs(info.duration);
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0) {
            var lyricPos = self.audioPosition;
            var offsetMs = (typeof self.desktopLyricOffsetSeconds === 'number' ? self.desktopLyricOffsetSeconds : parseFloat(String(self.desktopLyricOffsetSeconds))) * 1000;
            if (!isNaN(offsetMs) && offsetMs !== 0) lyricPos = lyricPos - offsetMs;
            var idx = -1;
            for (var li = 0; li < self.parsedLyrics.length; li++) {
              if (self.parsedLyrics[li].time > lyricPos) { idx = li - 1; break; }
            }
            if (idx === -1) idx = self.parsedLyrics.length - 1;
            if (idx < 0) idx = 0;
            self.currentLyricIndex = idx;
          }
        }
        if (isPlaying) {
          self.audioPlaying = true; self.audioPaused = false;
          if (self.audioPosition > 0) lastPosition = self.audioPosition;
          lastPlayingState = true;
        } else {
          if (!self.audioPaused && (self.audioPlaying || lastPlayingState)) {
            var shouldAutoNext = false;
            if (self.audioPosition <= 500 && lastPosition > 3000) shouldAutoNext = true;
            if (self.normalizedAudioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.normalizedAudioDuration;
              if (self.audioPosition >= durationMs - 2000) shouldAutoNext = true;
            }
            if (lastPlayingState && lastPosition > 10000) shouldAutoNext = true;
            
            if (shouldAutoNext) {
              self.audioPlaying = false; lastPosition = 0; lastPlayingState = false;
              self.stopAudioInfoPolling(); self.handleAutoNext();
            } else { 
              self.audioPlaying = false; lastPlayingState = false; 
            }
          }
        }
        self.syncStateToDbase();
      }, 500);
    },

    handleMessageClick(msg, index) {
      if (msg && msg.route) {
        var routeToClear = msg.route;
        var nextMessages = [];
        for (var i = 0; i < this.desktopMessages.length; i++) {
          if (this.desktopMessages[i] && this.desktopMessages[i].route !== routeToClear) {
            nextMessages.push(this.desktopMessages[i]);
          }
        }
        this.desktopMessages = nextMessages;
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          try { this.$Dbase.write('ob_desktop_messages', this.desktopMessages); } catch (e) {}
        }
        this.openApp(msg.route, msg);
      } else if (index >= 0 && index < this.desktopMessages.length) {
        this.desktopMessages.splice(index, 1);
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          try { this.$Dbase.write('ob_desktop_messages', this.desktopMessages); } catch (e) {}
        }
      }
    },

    checkPendingUpdate(hooks) {
      hooks = hooks || {};
      this.logDesktopTrace('checkPendingUpdate_begin');
      if (this.$Dbase && this.Shell) {
        try {
          var pending = this.$Dbase.read('desktop_pending_update');
          if (pending && pending.path) {
            this.downloadSavedPath = pending.path;
            this.$Dbase.write('desktop_pending_update', null);
            this.startupStatusText = '正在安装更新...';
            this.logDesktopTrace('checkPendingUpdate_pending_install', this.downloadSavedPath);
            this.startInstall();
            return true;
          }
        } catch(e) {}
      }
      this.logDesktopTrace('checkPendingUpdate_checkUpdate');
      this.checkUpdate(true, hooks);
      return false;
    },

    isNewerVersion(latest, current) {
      var a = latest.replace(/[^\d.]/g, '').split('.');
      var b = current.replace(/[^\d.]/g, '').split('.');
      var len = Math.max(a.length, b.length);
      for (var i = 0; i < len; i++) {
        var numA = parseInt(a[i] || 0, 10);
        var numB = parseInt(b[i] || 0, 10);
        if (numA > numB) return true;
        if (numA < numB) return false;
      }
      return false;
    },

    checkUpdate(isSilent, hooks) {
      hooks = hooks || {};
      this.logDesktopTrace('checkUpdate_begin', 'silent=' + (!!isSilent));
      if (!this.$Fetch) {
        this.logDesktopTrace('checkUpdate_no_fetch');
        if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('网络模块未就绪');
        if (typeof hooks.onError === 'function') hooks.onError();
        return;
      }
      this.updateStep = 'checking';
      var self = this;

      if (isRka) {
        // RKA（RV1106/uClibc）：$Fetch 原生 curl 线程必 SIGABRT（11-07 多个 core 证实），
        // 检查更新改走 Shell.exec 的独立 curl 二进制（pensh 同链路实测可用）
        try {
          var sr = (this.Shell && this.Shell.exec) ? this.Shell.exec('curl -s -m 8 ' + APP_VERSION2_URL) : null;
          var sjson = (sr && sr.code === 0 && sr.output) ? JSON.parse(sr.output) : null;
          var sVer = sjson ? sjson.version_rka : null;
          if (sVer && this.isNewerVersion(sVer, this.appVersion)) {
            this.latestVersion = sVer;
            if (typeof hooks.onUpdateFound === 'function') hooks.onUpdateFound(sVer);
            this.startDownload(hooks);
          } else {
            this.updateStep = 'idle';
            if (typeof hooks.onLatest === 'function') hooks.onLatest(sVer);
            if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast(sVer ? '已经是最新版本' : '检查更新失败');
          }
        } catch (e) {
          this.updateStep = 'idle';
          if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('检查更新失败');
          if (typeof hooks.onError === 'function') hooks.onError();
        }
        return;
      }

      this.$Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 })
        .then(function(res) {
          self.logDesktopTrace('checkUpdate_fetch_resolved', 'ok=' + (!!(res && res.ok)));
          if (res && res.ok) {
            var jsonStr = res.body || res.data;
            if (!jsonStr && typeof res.text === 'function') jsonStr = res.text();
            var json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
            var latestVer = json ? (isCvi ? json.version_cvi : (isRka ? json.version_rka : json.version)) : null;
            if (json && latestVer) {
              if (self.isNewerVersion(latestVer, self.appVersion)) {
                self.latestVersion = latestVer;
                self.logDesktopTrace('checkUpdate_update_found', 'version=' + latestVer);
                try {
                  if (self.Shell && self.Shell.exec) {
                    self.Shell.exec('miniapp_cli uninstall 800999911110001');
                    self.Shell.exec('miniapp_cli uninstall 800999911110002');
                  }
                } catch(e) {}
                if (typeof hooks.onUpdateFound === 'function') hooks.onUpdateFound(json.version);
                self.startDownload(hooks);
              } else {
                self.updateStep = 'idle';
                self.logDesktopTrace('checkUpdate_latest', 'version=' + json.version);
                if (typeof hooks.onLatest === 'function') hooks.onLatest(json.version);
                if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('已经是最新版本');
              }
            } else {
              self.updateStep = 'idle';
              self.logDesktopTrace('checkUpdate_invalid_payload');
              if (typeof hooks.onError === 'function') hooks.onError();
            }
          } else {
            self.updateStep = 'idle';
            self.logDesktopTrace('checkUpdate_not_ok');
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        })
        .catch(function(err) {
          self.updateStep = 'idle';
          self.logDesktopTrace('checkUpdate_error', err && err.message ? err.message : 'unknown');
          if (typeof hooks.onError === 'function') hooks.onError();
        });
    },

    startDownload(hooks) {
      hooks = hooks || {};
      if (!this.$Fetch || !this.$Fetch.downloadFile) {
        if (!this.Shell) {
          this.updateStep = 'idle';
          if (typeof hooks.onError === 'function') hooks.onError();
          return;
        }
        this.updateStep = 'downloading';
        this.updateProgress = 0;
        var fileName = (isCvi ? 'cvi_v' : (isRka ? 'rka_v' : 'loli_v')) + this.latestVersion + '.amr';
        var downloadUrl = createAppDownloadUrl(fileName);
        this.downloadSavedPath = '/userdisk/Favorite/' + fileName;
        var self = this;
        this.updateTimer = setInterval(function() { if (self.updateProgress < 95) self.updateProgress += 2; }, 100);
        var cmd = 'curl -k -L "' + downloadUrl + '" -o "' + this.downloadSavedPath + '"';
        setTimeout(async function() {
          try {
            if (typeof self.Shell.execAsync === 'function') {
              await self.Shell.execAsync(cmd);
              clearInterval(self.updateTimer);
              self.updateProgress = 100;
              var check = await self.Shell.execAsync('ls -l "' + self.downloadSavedPath + '"');
              var out = (typeof check === 'object' ? check.output : check) || "";
              if (out.indexOf(fileName) !== -1) {
                self.updateStep = 'ready';
                self.showUpdatePopup = true;
                if (typeof hooks.onReady === 'function') hooks.onReady();
              }
              else {
                self.updateStep = 'idle';
                if (typeof hooks.onError === 'function') hooks.onError();
              }
            } else {
              try { self.Shell.exec('rm -f "' + self.downloadSavedPath + '"'); } catch (e2) {}
              var pidRes = self.Shell.exec('sh -c \'curl -k -L "' + self.escapeShellDoubleQuoted(downloadUrl) + '" -o "' + self.escapeShellDoubleQuoted(self.downloadSavedPath) + '" >/dev/null 2>&1 & echo $!\'');
              var pid = ((typeof pidRes === 'object' ? pidRes.output : pidRes) || "").trim();
              if (!pid) throw new Error('no pid');
              self.startShellDlPoll(pid, fileName, hooks);
            }
          } catch(e) {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        }, 500);
        return;
      }
      this.updateStep = 'downloading';
      this.updateProgress = 0;
      var fileName = (isCvi ? 'cvi_v' : (isRka ? 'rka_v' : 'loli_v')) + this.latestVersion + '.amr';
      var downloadUrl = createAppDownloadUrl(fileName);
      this.downloadSavedPath = '/userdisk/Favorite/' + fileName;
      var self = this;
      this.dlHandle = this.$Fetch.downloadFile(downloadUrl, this.downloadSavedPath, { timeout: 600 });
      this.startDlPoll(fileName, hooks);
    },

    startDlPoll(fileName, hooks) {
      hooks = hooks || {};
      var self = this;
      self.stopDlPoll();
      self.dlPollTimer = setInterval(function() {
        if (!self.dlHandle) { self.stopDlPoll(); return; }
        var events = self.dlHandle.poll();
        var done = false, hasErr = false;
        for (var i = 0; i < events.length; i++) {
          var e = events[i];
          if (e.type === 'progress') {
            if (e.total > 0) {
              self.updateProgress = Math.round((e.downloaded / e.total) * 100);
            }
          } else if (e.type === 'done') {
            done = true;
          } else if (e.type === 'error') {
            done = true; hasErr = true;
          }
        }
        if (self.dlHandle.isFinished()) done = true;
        if (done) {
          self.stopDlPoll();
          if (!hasErr) {
            self.updateProgress = 100;
            self.updateStep = 'ready';
            self.showUpdatePopup = true;
            if (typeof hooks.onReady === 'function') hooks.onReady();
          } else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
          if (self.dlHandle) { try { self.dlHandle.destroy(); } catch(e) {} self.dlHandle = null; }
        }
      }, 200);
    },

    stopDlPoll() {
      if (this.dlPollTimer) { clearInterval(this.dlPollTimer); this.dlPollTimer = null; }
      this.dlShellPid = '';
    },
    startShellDlPoll(pid, fileName, hooks) {
      hooks = hooks || {};
      var self = this;
      self.stopDlPoll();
      self.dlShellPid = String(pid || '');
      self.dlPollTimer = setInterval(function() {
        if (!self.dlShellPid) {
          self.stopDlPoll();
          return;
        }
        var running = '0';
        try {
          running = ((typeof self.Shell.exec === 'function'
            ? self.Shell.exec('sh -c "kill -0 ' + self.dlShellPid + ' 2>/dev/null && echo 1 || echo 0"')
            : '0'));
          running = (typeof running === 'object' ? running.output : running) || '0';
          running = String(running).trim();
        } catch (e) {}
        if (running === '1') return;

        self.stopDlPoll();
        clearInterval(self.updateTimer);
        self.updateProgress = 100;
        try {
          var check = self.Shell.exec('ls -l "' + self.downloadSavedPath + '"');
          var out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(fileName) !== -1) {
            self.updateStep = 'ready';
            self.showUpdatePopup = true;
            if (typeof hooks.onReady === 'function') hooks.onReady();
          }
          else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        } catch (e2) {
          self.updateStep = 'idle';
          if (typeof hooks.onError === 'function') hooks.onError();
        }
      }, 500);
    },

    installNow() { this.showUpdatePopup = false; this.startInstall(); },
    startInstall() {
      if (!this.Shell) return;
      try {
        if (typeof this.Shell.execAsync === 'function') {
          this.Shell.execAsync('miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"');
        } else {
          this.Shell.exec('sh -c \'miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"\' > /dev/null 2>&1 &');
        }
      } catch (e) {}
    },
    loadDesktopMessages() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read('ob_desktop_messages');
        if (Array.isArray(saved)) {
          this.desktopMessages = this.healDesktopMessageIcons(saved);
        }
      } catch (e) {}
      this.logDesktopTrace('desktop_messages_loaded', 'count=' + ((this.desktopMessages && this.desktopMessages.length) || 0));
    },
    // 旧版本推送没带 avatarUrl（rccws.js 里 .js 模块 require png 失败成空串，
    // 消息卡退化成 color 色块）：载入时按 route 补上本 App 图标并回写，
    // 不用等下一次推送才治好
    healDesktopMessageIcons(list) {
      var icon = this.rcIconUrl;
      var healed = false;
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i] || {};
        if (m.route === 'rccws' && !(typeof m.avatarUrl === 'string' && m.avatarUrl) && icon) {
          out.push(Object.assign({}, m, { avatarUrl: icon }));
          healed = true;
        } else {
          out.push(m);
        }
      }
      if (healed) {
        try { this.$Dbase.write('ob_desktop_messages', out); } catch (e) {}
      }
      return out;
    },

    handleNotificationPushed(payload) {
      if (payload && Array.isArray(payload.allMessages)) {
        this.desktopMessages = [].concat(payload.allMessages);
      } else if (payload && payload.data && Array.isArray(payload.data.allMessages)) {
        this.desktopMessages = [].concat(payload.data.allMessages);
      } else {
        this.loadDesktopMessages();
      }
      this.logDesktopTrace('desktop_notification_pushed', 'count=' + ((this.desktopMessages && this.desktopMessages.length) || 0));
    },

    handleGlobalNotificationModal(msg) {
      var eventMsg = msg && msg.data !== undefined ? msg.data : msg;
      if (eventMsg) {
        this.logDesktopTrace('global_notification_modal', 'route=' + (eventMsg.route || '') + ', title=' + (eventMsg.title || ''));
        var shouldReplace = !!(eventMsg && eventMsg.replaceExisting);
        if (!shouldReplace && this.globalNotificationVisible && this.globalNotificationData && this.globalNotificationData.route === (eventMsg.route || '')) {
          var nextCount = (this.globalNotificationData.count || 1) + (eventMsg.count || 1);
          this.globalNotificationData = {
            title: eventMsg.title || this.globalNotificationData.title || '',
            desc: eventMsg.desc || this.globalNotificationData.desc || '',
            time: eventMsg.time || this.globalNotificationData.time || '',
            icon: eventMsg.icon || this.globalNotificationData.icon || '',
            color: eventMsg.color || this.globalNotificationData.color || '#9DF2DA',
            route: eventMsg.route || this.globalNotificationData.route || '',
            avatarUrl: typeof eventMsg.avatarUrl === 'string' && eventMsg.avatarUrl ? eventMsg.avatarUrl : (this.globalNotificationData.avatarUrl || ''),
            _aiChatId: eventMsg._aiChatId || this.globalNotificationData._aiChatId || '',
            count: nextCount
          };
          return;
        }
        this.globalNotificationData = {
          title: eventMsg.title || '',
          desc: eventMsg.desc || '',
          time: eventMsg.time || '',
          icon: eventMsg.icon || '',
          color: eventMsg.color || '#9DF2DA',
          route: eventMsg.route || '',
          avatarUrl: typeof eventMsg.avatarUrl === 'string' ? eventMsg.avatarUrl : '',
          _aiChatId: eventMsg._aiChatId || '',
          count: eventMsg.count || 1
        };
        this.globalNotificationClosing = false;
        this.globalNotificationExpanded = false;
        this.globalNotificationExpandAnimating = false;
        this.globalNotificationVisible = true;
      }
    },

    expandGlobalNotification() {
      if (this.globalNotificationExpandAnimating) return;
      this.globalNotificationExpandAnimating = true;
      this.globalNotificationExpanded = true;
      var self = this;
      setTimeout(function() {
        self.globalNotificationExpandAnimating = false;
      }, 350); // 略长于 CSS transition 的 300ms
    },

    dismissGlobalNotification() {
      if (this.globalNotificationClosing) return;
      if (this.globalNotificationExpandAnimating) return; // 拦截展开动画期间的关闭
      this.globalNotificationClosing = true;
      var self = this;
      setTimeout(function() {
        self.globalNotificationVisible = false;
        self.globalNotificationClosing = false;
      }, 300);
    },

    openGlobalNotification() {
      if (this.globalNotificationClosing) return;
      this.globalNotificationClosing = true;
      var msg = this.globalNotificationData;
      var route = msg.route;
      var self = this;
      setTimeout(function() {
        self.globalNotificationVisible = false;
        self.globalNotificationClosing = false;
        if (route) {
          self.openApp(route, msg);
        }
      }, 300);
    },





    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    toggleControlPanel() {
      if (this.showControlPanel) {
        this.closeControlPanel();
      } else {
        this.showControlPanel = true;
        this.controlPanelAnimClass = 'panel-enter';
      }
    },
    closeControlPanel() {
      this.controlPanelAnimClass = 'panel-leave';
      var self = this;
      setTimeout(function() {
        self.showControlPanel = false;
      }, 300);
    },
    doScreenshot() {
      if (typeof $falcon !== 'undefined' && $falcon.toast) {
        $falcon.toast('截屏已触发');
      }
      this.closeControlPanel();
    },
    doCamera() {
      this.openApp('camera');
      this.closeControlPanel();
    },
    doPlayPause() {
      this.togglePlayPause();
    },
    doNext() {
      this.playNext();
    }
  }
}
</script>

<style scoped>
.wrapper { background-color: #0A1224; background-image: linear-gradient(135deg, #0A1224 0%, #0E2433 55%, #123A45 100%); width: 100%; height: 100%; position: relative; }
.startup-cover { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #070B14; background-image: linear-gradient(160deg, #060A12 0%, #0B1E2B 60%, #10343F 100%); z-index: 1000; justify-content: center; align-items: center; flex-direction: column; }
.startup-icon { width: 80px; height: 80px; transition-property: transform; transition-duration: 300ms; transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.startup-text { color: #8C9AB4; font-size: 14px; margin-top: 18px; }
.desktop-image-bg { position: absolute; left: 0; right: 0; bottom: 0; top: 0; }
.desktop-image-bg-overlay { position: absolute; left: 0; right: 0; bottom: 0; top: 0; background-color: rgba(4, 8, 16, 0.18); background-image: linear-gradient(180deg, rgba(4,8,16,0.55) 0%, rgba(4,8,16,0.10) 46%, rgba(4,8,16,0.55) 100%); }
.desktop-slider { width: 100%; height: 100%; z-index: 1; }
.page { width: 100%; height: 100%; flex-direction: column; justify-content: flex-start; align-items: stretch; }

.apps-h-scroller { width: 100%; flex: 1; flex-direction: row; }
.h-app-list { flex-direction: row; align-items: center; height: 100%; padding: 0 14px; }
.calculator-card { width: 200px; height: 200px; margin-right: 50px; background-color: #12283E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-radius: 24px; border-width: 1px; border-color: rgba(157,242,218,0.30); padding: 4px; }
.calculator-inner { flex: 1; justify-content: center; align-items: flex-start; padding: 24px; }
.sys-title { color: #F7FAFF; font-size: 24px; font-weight: bold; letter-spacing: 1px;}
.sys-title-row { flex-direction: row; align-items: center; margin-bottom: 8px; letter-spacing: 1px;}
.sys-version { color: rgba(255, 255, 255, 0.7); font-size: 12px; margin-bottom: 24px; }
.btn-update { background-color: rgba(43, 212, 176, 0.20); padding: 9px 22px; border-radius: 24px; border-width: 1px; border-color: rgba(157,242,218,0.35); }
.btn-update:active { opacity: 0.6; }
.btn-update-txt { color: #F7FAFF; font-size: 13px; font-weight: bold; }
.update-progress-box { width: 100%; align-items: flex-start; }
.progress-txt { color: #F7FAFF; font-size: 12px; margin-bottom: 6px; font-weight: bold; }
.progress-track { width: 100%; height: 6px; background-color: rgba(0,0,0,0.3); border-radius: 8px; overflow: hidden; }
/* ★ :active 的 transform 不进 transition（同 MemoPanel 透明卡死根因，shorthand 同罪） */
.h-app-item { width: 96px; height: 126px; justify-content: center; align-items: center; margin-right: 2px; }
.h-app-item:active { opacity: 0.82; transform: scale(0.94); }
.app-icon { width: 70px; height: 70px; margin-bottom: 6px; border-radius: 20px; object-fit: cover; border-width: 1px; border-color: rgba(255,255,255,0.26); }
.app-badge { position: absolute; right: 8px; top: 2px; width: 18px; height: 18px; border-radius: 12px; background-color: #FF6B61; border-width: 2px; border-color: #0A1224; }
.app-label { color: #EBF3FF; font-size: 11px; font-weight: bold; lines: 1; text-overflow: ellipsis; max-width: 82px; }
/* 商店应用无图标兜底：首字符色块 */
.desk-app-fb { background-color: #2d4d78; align-items: center; justify-content: center; }
.desk-app-fb-txt { color: #F7FAFF; font-size: 52px; font-weight: 700; }

.screen2-container { flex-direction: row; width: 100%; height: 100%; padding: 0; }
.messages-section { flex: 1; margin: 0; padding-top: 20px; margin-left: 30px; }
.msg-list { flex: 1; }
.msg-item { flex-direction: row; align-items: center; padding: 16px; background-color: #121A2E; border-radius: 22px; margin-bottom: 12px; }
.msg-item:active { opacity: 0.7; }
.msg-icon-box { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; margin-right: 16px; }
.msg-icon-txt { font-size: 20px; }
.msg-content { flex: 1; }
.msg-title-row { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; letter-spacing: 1px;}
.msg-title { color: #E6EEFC; font-size: 16px; font-weight: bold; letter-spacing: 1px;}
.msg-time { color: #8C9AB4; font-size: 12px; }
.msg-desc { color: #8C9AB4; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.msg-avatar { width: 44px; height: 44px; border-radius: 22px; margin-right: 16px; background-color: #070B14; }
.msg-count-dot { min-width: 22px; height: 22px; border-radius: 14px; background-color: #0E5A4E; justify-content: center; align-items: center; padding-left: 6px; padding-right: 6px; margin-left: 8px; }
.msg-count-txt { color: #CFF7EA; font-size: 11px; font-weight: bold; }

.clock-section { flex: 1; justify-content: center; align-items: center; margin-right: 30px; }
.clock-widget { align-items: flex-end; width: 100%; }
.time-text { color: #CFF7EA; font-size: 96px; font-weight: 200; line-height: 100px; text-shadow: 0 0 20px rgba(208, 188, 255, 0.35); text-align: right; }
.date-row { flex-direction: row; align-items: center; justify-content: flex-end; margin-top: 10px; }
.qq-status-icon { width: 22px; height: 22px; border-radius: 10px; margin-right: 10px; }
.qq-status-icon:active { opacity: 0.6; }
.date-text { color: #8C9AB4; font-size: 22px; letter-spacing: 1px; text-align: right; }
.next-class-text { color: #9DF2DA; font-size: 22px; margin-left: 14px; text-align: right; font-weight: bold; }
.account-status-row { flex-direction: row; align-items: center; justify-content: flex-end; margin-top: 14px; }
.account-status-avatar { width: 28px; height: 28px; border-radius: 18px; margin-right: 8px; }
.account-status-avatar-fallback { background-color: #0E5A4E; align-items: center; justify-content: center; }
.account-status-avatar-txt { color: #CFF7EA; font-size: 14px; font-weight: 600; }
.account-status-name { color: #8C9AB4; font-size: 20px; margin-right: 10px; }
.account-status-money { color: #fbbf24; font-size: 18px; }

.media-card { width: 100%; height: 100%; background-color: #070B14; position: relative; overflow: hidden; border-radius: 24px; }
.bg-image { position: absolute; top: 0; left: 0; right: 0; bottom: 0; }
.bg-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.2); }
.media-content { flex: 1; flex-direction: row; padding: 30px 40px; }
.media-left { flex: 1.2; flex-direction: column; justify-content: space-between; border-right-width: 1px; border-right-color: rgba(255, 255, 255, 0.1); padding-right: 32px; }
.info-area { flex-direction: row; align-items: center; }
.cover { width: 80px; height: 80px; border-radius: 18px; margin-right: 20px; background-color: #1B2745; }
.song-title { color: #E6EEFC; font-size: 22px; font-weight: bold; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.song-subtitle { color: #8C9AB4; font-size: 14px; margin-top: 6px; lines: 1; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.progress-area { margin-top: 10px; }
.audio-seekbar { width: 100%; height: 30px; margin-bottom: -6px; }
.progress-bar { height: 6px; background-color: rgba(255, 255, 255, 0.1); border-radius: 8px; }
.progress-current { height: 6px; background-color: #9DF2DA; border-radius: 8px; }
.time-text-box { flex-direction: row; justify-content: space-between; margin-top: 8px; }
.time-text-small { color: #8C9AB4; font-size: 12px; }
.control-area { flex-direction: row; justify-content: space-between; align-items: center; }
.btn-text-group { flex-direction: column; align-items: center; }
.btn-text { color: #E6EEFC; font-size: 16px; }
.btn-speed { font-size: 12px; color: #8C9AB4; margin-top: 4px; }
.btn-icon { width: 40px; height: 40px; justify-content: center; align-items: center; }
.btn-icon-img { width: 28px; height: 28px; opacity: 0.8; }
.btn-icon-img-next { transform: rotate(180deg); }
.btn-play { width: 56px; height: 56px; justify-content: center; align-items: center; opacity: 0.8; }
.btn-play-icon { width: 42px; height: 42px; }
.btn-text:active, .btn-play:active, .btn-icon:active { opacity: 0.5; }

.media-right { flex: 1; padding: 0 20px; justify-content: center; align-items: center; }
.lyric-mask { width: 100%; height: 180px; overflow: hidden; position: relative; }
.empty-lyric { justify-content: center; align-items: center; }
.lyric-wrapper { width: 100%; position: absolute; top: 72px; transition-property: transform; transition-duration: 0.4s; transition-timing-function: ease-in-out; }
.lyric-line { width: 100%; height: 36px; line-height: 36px; text-align: center; color: rgba(255, 255, 255, 0.3); font-size: 15px; lines: 1; text-overflow: ellipsis; transition-property: color, font-size; transition-duration: 0.3s; }
.lyric-active { color: #E6EEFC; font-size: 19px; font-weight: bold; text-shadow: 0 0 15px rgba(208, 188, 255, 0.4); }

.queue-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0); justify-content: center; align-items: center; transition-property: background-color; transition-duration: 0.3s; }
.queue-overlay-show { background-color: rgba(0,0,0,0.6); }
.queue-drawer { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; height: 100%; background-color: #121A2E; padding: 18px 16px 14px; transform: translateX(360px); transition-property: transform; transition-duration: 0.3s; transition-timing-function: ease-out; }
.queue-drawer-show { transform: translateX(0); }
.queue-header { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom-width: 1px; border-bottom-color: #1B2745; padding-bottom: 12px; }
.queue-title { color: #E6EEFC; font-size: 15px; font-weight: bold; letter-spacing: 1px;}
.queue-header-actions { flex-direction: row; align-items: center; }
.queue-clear { color: #8C9AB4; font-size: 12px; padding: 6px 10px; }
.queue-scroll { flex: 1; }
.queue-item { flex-direction: row; align-items: center; padding: 12px; border-radius: 18px; margin-bottom: 8px; background-color: #1B2745; border-width: 1px; border-color: transparent; }
.queue-item-active { background-color: #0E5A4E; border-color: rgba(208, 188, 255, 0.35); }
.queue-item:active { opacity: 0.7; }
.queue-item-main { flex: 1; min-width: 0px; }
.queue-item-txt { color: #E6EEFC; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.queue-item-sub { color: #8C9AB4; font-size: 11px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.queue-remove-btn { height: 30px; min-width: 48px; padding: 0 12px; border-radius: 18px; justify-content: center; align-items: center; background-color: #121A2E; margin-left: 12px; }
.queue-remove-txt { color: #E6EEFC; font-size: 11px; }
.empty-state { align-items: center; justify-content: center; padding-top: 40px; }
.empty-txt { color: #8C9AB4; font-size: 12px; }

.update-popup-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; z-index: 999; }
.update-popup-overlay-topmost { z-index: 1100; }
.update-popup-card { width: 320px; background-color: #121A2E; border-radius: 28px; padding: 24px; align-items: center; }
.popup-title { color: #E6EEFC; font-size: 18px; font-weight: bold; margin-bottom: 12px; letter-spacing: 1px;}
.popup-desc { color: #8C9AB4; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 22px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #1B2745; color: #E6EEFC; margin-right: 10px; }
.btn-later:active { opacity: 0.7; }
.btn-now { background-color: #0E5A4E; color: #CFF7EA; margin-left: 0; }
.chaty-popup-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; justify-content: flex-start; align-items: center; }
.floating-kb-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; }
.floating-gl-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; }
.chaty-popup-stage { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; width: 100%; height: 100%; justify-content: flex-start; align-items: center; flex-direction: column; padding-top: 18px; }

@keyframes popupOverlayFadeIn {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
@keyframes popupOverlayFadeOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
.chaty-popup-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 0; width: 100%; height: 100%; background-color: rgba(4, 8, 20, 0.4); animation-name: popupOverlayFadeIn; animation-duration: 300ms; animation-timing-function: ease-out; animation-fill-mode: both; }
.chaty-popup-overlay-closing { animation-name: popupOverlayFadeOut; animation-duration: 300ms; animation-timing-function: ease-in; animation-fill-mode: both; }

@keyframes popupCardDropIn {
  0% { transform: translateY(-50px); }
  100% { transform: translateY(0); }
}
@keyframes popupCardDropOut {
  0% { transform: translateY(0); }
  100% { transform: translateY(-100%); }
}
.chaty-popup-card { position: relative; z-index: 1; overflow: hidden; background-color: rgba(8, 10, 12, 0.96); animation-name: popupCardDropIn; animation-duration: 400ms; animation-timing-function: ease-out; animation-fill-mode: both; transition-property: width, height, border-radius, padding; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.chaty-popup-card-expanded { width: 430px; height: 160px; border-radius: 34px; padding: 18px 20px 16px; }
.chaty-popup-card-compact { width: 240px; height: 48px; border-radius: 26px; padding: 8px 16px 8px 8px; }
.chaty-popup-card-shot { height: 322px; }
.chaty-popup-shot { width: 390px; height: 168px; border-radius: 18px; margin-top: 8px; animation-name: shotRiseIn; animation-duration: 340ms; animation-timing-function: ease-out; animation-fill-mode: both; }

@keyframes contentFadeIn {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
@keyframes shotRiseIn {
  0% { opacity: 0; transform: translateY(34px); }
  100% { opacity: 1; transform: translateY(0); }
}

/* 双键截屏·手机风格全屏预览（v2.0.21；2.0.22 白框等宽细化）：截图先铺满整屏，
   缩到 90% 露出白色细框，框外露出真实屏幕。等比缩放会让宽矮屏（936×259css）
   的白边天生不等宽（横向 2%≈19px、纵向 2%≈5px）——图保持等比 scale 不变形，
   白框改双轴 scale(sx,sy) 按像素收敛到四边等宽 8px：
   sx=0.9+16/936=0.9171、sy=0.9+16/259.35=0.9617，起点 (1.02,1.02) 出屏不可见。
   缩放「先快后慢」用 keyframes 间距造：0→14% 完成 85% 缩量、14→35% 缓收尾，
   停留后一起淡出。frame 与 img 各挂一条时间线（不用 animation-delay，真机
   支持未验证）。 */
.shot-preview-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; }
.shot-preview-root { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; }
.shot-preview-frame { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; background-color: #F7FAFF; border-radius: 14px; animation-name: shotFrameZoom; animation-duration: 1550ms; animation-timing-function: linear; animation-fill-mode: both; }
.shot-preview-img { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; border-radius: 10px; animation-name: shotPreviewZoom; animation-duration: 1550ms; animation-timing-function: linear; animation-fill-mode: both; }
@keyframes shotPreviewZoom {
  0% { transform: scale(1); opacity: 1; }
  14% { transform: scale(0.915); opacity: 1; }
  35% { transform: scale(0.9); opacity: 1; }
  80% { transform: scale(0.9); opacity: 1; }
  100% { transform: scale(0.9); opacity: 0; }
}
@keyframes shotFrameZoom {
  0% { transform: scale(1.02, 1.02); opacity: 1; }
  14% { transform: scale(0.9325, 0.9704); opacity: 1; }
  35% { transform: scale(0.9171, 0.9617); opacity: 1; }
  80% { transform: scale(0.9171, 0.9617); opacity: 1; }
  100% { transform: scale(0.9171, 0.9617); opacity: 0; }
}

.chaty-popup-compact { flex-direction: row; align-items: center; width: 100%; height: 32px; animation-name: contentFadeIn; animation-duration: 300ms; animation-fill-mode: both; }
.chaty-popup-compact-icon { width: 32px; height: 32px; border-radius: 18px; margin-right: 10px; }
.chaty-popup-compact-text { color: #E6EEFC; font-size: 14px; font-weight: bold; lines: 1; text-overflow: ellipsis; flex: 1; }

.chaty-popup-expanded { flex-direction: column; width: 100%; height: 126px; animation-name: contentFadeIn; animation-duration: 400ms; animation-fill-mode: both; }

.chaty-popup-card-closing { animation-name: popupCardDropOut; animation-duration: 300ms; animation-timing-function: ease-in; animation-fill-mode: both; }
.chaty-popup-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.chaty-popup-icon { width: 34px; height: 34px; border-radius: 18px; margin-right: 10px; }
.chaty-popup-app { color: #E6EEFC; font-size: 15px; font-weight: bold; opacity: 0.92; }
.chaty-popup-title { color: #E6EEFC; font-size: 18px; font-weight: bold; margin-bottom: 8px; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.chaty-popup-desc { color: #8C9AB4; font-size: 13px; line-height: 18px; margin-bottom: 14px; }
.chaty-popup-actions { flex-direction: row; justify-content: space-between; width: 100%; }
.chaty-popup-btn { flex: 1; text-align: center; padding: 10px 0; border-radius: 20px; font-size: 13px; font-weight: bold; }
.chaty-popup-btn-secondary { color: #E6EEFC; background-color: #1B2745; margin-right: 10px; }
.chaty-popup-btn-primary { color: #CFF7EA; background-color: #0E5A4E; }

/* 简易多任务页（v2.0.45）：覆盖通知卡固定高度，内容自适应 */
.mt-card { height: auto; }
/* v2.0.57：长按 HOME 后台面板双列布局——左列=迷你播控+消息列表，右列=后台进程 */
.mt-body { flex-direction: row; margin-top: 6px; width: 100%; }
.mt-side { width: 196px; margin-right: 10px; }
/* 迷你播控 */
.mt-player { background-color: #1B2745; border-radius: 18px; padding: 10px 12px 12px; }
.mt-player-title { color: #E6EEFC; font-size: 13px; font-weight: bold; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.mt-player-sub { color: #8C9AB4; font-size: 10px; lines: 1; text-overflow: ellipsis; margin-top: 2px; }
.mt-ctrl { flex-direction: row; align-items: center; justify-content: center; margin-top: 8px; }
.mt-ctrl-btn { width: 30px; height: 30px; border-radius: 18px; background-color: #2e2f33; justify-content: center; align-items: center; margin-left: 6px; margin-right: 6px; }
.mt-ctrl-btn:active { opacity: 0.7; }
.mt-ctrl-main { width: 36px; height: 36px; border-radius: 18px; background-color: #9DF2DA; }
.mt-ctrl-img { width: 16px; height: 16px; }
.mt-ctrl-flip { transform: rotate(180deg); }
/* 消息列表 */
.mt-msgs { margin-top: 10px; background-color: #1B2745; border-radius: 18px; padding: 8px 10px; }
.mt-sec { color: #8C9AB4; font-size: 10px; margin-bottom: 2px; }
.mt-msg { flex-direction: row; align-items: center; padding-top: 6px; padding-bottom: 6px; border-bottom-width: 1px; border-bottom-color: #2c2d31; }
.mt-msg:last-child { border-bottom-width: 0; }
.mt-msg:active { opacity: 0.7; }
.mt-msg-main { flex: 1; }
.mt-msg-name { color: #E6EEFC; font-size: 12px; font-weight: bold; lines: 1; text-overflow: ellipsis; }
.mt-msg-last { color: #8C9AB4; font-size: 10px; lines: 1; text-overflow: ellipsis; margin-top: 1px; }
.mt-msg-badge { min-width: 16px; height: 16px; border-radius: 10px; background-color: #e0554d; color: #F7FAFF; font-size: 9px; text-align: center; margin-left: 6px; padding-left: 4px; padding-right: 4px; }
.mt-msg-none { color: #5f6165; font-size: 11px; text-align: center; margin-top: 8px; margin-bottom: 8px; }
/* 后台进程（右列）：LoliAPP 置顶常驻 + 其余存活应用 */
.mt-procs { flex: 1; }
.mt-proc { flex-direction: row; align-items: center; background-color: #1B2745; border-radius: 18px; padding: 10px 12px; margin-bottom: 8px; }
.mt-proc:active { opacity: 0.7; }
.mt-proc-pin { border-width: 1px; border-color: #9DF2DA; }
.mt-proc-icon { width: 34px; height: 34px; border-radius: 18px; margin-right: 10px; }
.mt-proc-info { flex: 1; }
.mt-proc-name { color: #E6EEFC; font-size: 13px; font-weight: bold; lines: 1; text-overflow: ellipsis; }
.mt-proc-desc { color: #8C9AB4; font-size: 10px; lines: 1; text-overflow: ellipsis; margin-top: 2px; }



.cp-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1050; }
.cp-overlay { width: 100%; height: 100%; background-color: rgba(4, 8, 20, 0.6); justify-content: flex-start; align-items: center; }
.cp-panel { width: 90%; max-width: 800px; height: 360px; background-color: rgba(26, 27, 31, 0.92); border-radius: 32px; margin-top: 40px; padding: 24px; backdrop-filter: blur(20px); overflow: hidden; }

.panel-enter { transform: translateY(-40px); opacity: 0; animation-name: cpEnter; animation-duration: 0.3s; animation-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1); animation-fill-mode: forwards; }
.panel-leave { animation-name: cpLeave; animation-duration: 0.3s; animation-timing-function: ease-in; animation-fill-mode: forwards; }

@keyframes cpEnter {
  0% { transform: translateY(-40px); opacity: 0; }
  100% { transform: translateY(0); opacity: 1; }
}
@keyframes cpLeave {
  0% { transform: translateY(0); opacity: 1; }
  100% { transform: translateY(-40px); opacity: 0; }
}

.cp-content { flex-direction: row; width: 100%; height: 100%; }
.cp-left { flex: 1.2; margin-right: 20px; border-right-width: 1px; border-right-color: rgba(255,255,255,0.1); padding-right: 20px; }
.cp-right { flex: 1; }
.cp-section-title { color: #E6EEFC; font-size: 16px; font-weight: bold; margin-bottom: 16px; margin-left: 8px; letter-spacing: 1px;}

.cp-msg-list { flex: 1; }
.cp-empty-msg { align-items: center; justify-content: center; margin-top: 40px; }
.cp-empty-txt { color: #8C9AB4; font-size: 14px; }
.cp-msg-item { flex-direction: row; align-items: center; padding: 12px; background-color: #1B2745; border-radius: 18px; margin-bottom: 10px; }
.cp-msg-item:active { opacity: 0.7; }
.cp-msg-icon-box { width: 36px; height: 36px; border-radius: 18px; justify-content: center; align-items: center; margin-right: 12px; }
.cp-msg-icon-txt { font-size: 16px; }
.cp-msg-avatar { width: 36px; height: 36px; border-radius: 18px; margin-right: 12px; background-color: #070B14; }
.cp-msg-content { flex: 1; }
.cp-msg-title-row { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 2px; letter-spacing: 1px;}
.cp-msg-title { color: #E6EEFC; font-size: 14px; font-weight: bold; letter-spacing: 1px;}
.cp-msg-time { color: #8C9AB4; font-size: 11px; }
.cp-msg-desc { color: #8C9AB4; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.cp-msg-count-dot { min-width: 18px; height: 18px; border-radius: 14px; background-color: #0E5A4E; justify-content: center; align-items: center; padding: 0 4px; margin-left: 8px; }
.cp-msg-count-txt { color: #CFF7EA; font-size: 10px; font-weight: bold; }

.cp-grid { flex-direction: row; flex-wrap: wrap; justify-content: space-between; }
/* ★ :active 设过的 transform 不进 transition（伪类回滚+同帧重渲染=透明卡死） */
.cp-btn { width: 47%; height: 100px; background-color: #1B2745; border-radius: 24px; justify-content: center; align-items: center; margin-bottom: 16px; }
.cp-btn:active { opacity: 0.7; transform: scale(0.95); }
.cp-btn-active { background-color: #0E5A4E; }
.cp-btn-icon { width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.9; }
.cp-btn-txt { color: #E6EEFC; font-size: 14px; font-weight: 600; }

/* ===== 本地歌单抽屉 ===== */
.pl-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0); justify-content: center; align-items: center; transition-property: background-color; transition-duration: 0.3s; }
.pl-overlay-show { background-color: rgba(0,0,0,0.6); }
.pl-drawer { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; height: 100%; background-color: #121A2E; padding: 18px 16px 14px; transform: translateX(360px); transition-property: transform; transition-duration: 0.3s; transition-timing-function: ease-out; }
.pl-drawer-show { transform: translateX(0); }
.pl-view { flex: 1; height: 100%; }
.pl-header { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom-width: 1px; border-bottom-color: #1B2745; padding-bottom: 12px; }
.pl-title { color: #E6EEFC; font-size: 15px; font-weight: bold; letter-spacing: 1px;}
.pl-title-detail { flex: 1; text-align: center; letter-spacing: 1px;}
.pl-header-actions { flex-direction: row; align-items: center; }
.pl-back { color: #8C9AB4; font-size: 13px; padding: 6px 10px; }
.pl-create { color: #9DF2DA; font-size: 12px; padding: 6px 10px; }
.pl-back:active, .pl-create:active, .pl-mng-btn:active { opacity: 0.6; }
.pl-scroll { flex: 1; }
.pl-empty { align-items: center; justify-content: center; padding-top: 40px; }
.pl-empty-txt { color: #8C9AB4; font-size: 12px; }
.pl-item { flex-direction: row; align-items: center; padding: 12px; border-radius: 18px; margin-bottom: 8px; background-color: #1B2745; }
.pl-item:active { opacity: 0.7; }
.pl-item-main { flex: 1; min-width: 0px; }
.pl-item-name { color: #E6EEFC; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.pl-item-sub { color: #8C9AB4; font-size: 11px; margin-top: 4px; }
.pl-item-actions { flex-direction: row; align-items: center; }
.pl-mng-btn { height: 30px; min-width: 48px; padding: 0 12px; border-radius: 18px; justify-content: center; align-items: center; background-color: #121A2E; margin-left: 12px; color: #E6EEFC; font-size: 11px; }
.pl-song { flex-direction: row; align-items: center; padding: 12px; border-radius: 18px; margin-bottom: 8px; background-color: #1B2745; }
.pl-song:active { opacity: 0.7; }
.pl-song-main { flex: 1; min-width: 0px; }
.pl-song-title { color: #E6EEFC; font-size: 14px; lines: 1; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.pl-song-sub { color: #8C9AB4; font-size: 11px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.pl-song-actions { flex-direction: row; align-items: center; }
.pl-song-move { height: 26px; min-width: 40px; padding: 0 8px; border-radius: 18px; justify-content: center; align-items: center; background-color: #121A2E; margin-left: 6px; color: #8C9AB4; font-size: 10px; }
.pl-song-remove { height: 26px; min-width: 44px; padding: 0 10px; border-radius: 18px; justify-content: center; align-items: center; background-color: #7a0f1c; margin-left: 6px; color: #FFD9E6; font-size: 10px; }
.pl-song-move:active, .pl-song-remove:active { opacity: 0.6; }

/* ===== Ztai 桌面第一页（重做） ===== */
.home-head { height: 54px; flex-direction: row; align-items: center; padding-left: 18px; padding-right: 18px; }
.home-brand { color: #F4FBFF; font-size: 26px; font-weight: bold; letter-spacing: 2px; }
.home-sub { color: rgba(230, 238, 252, 0.72); font-size: 11px; margin-left: 8px; letter-spacing: 1px; }
.home-head-spacer { flex: 1; }
.head-pill { background-color: rgba(7, 11, 20, 0.78); border-width: 1px; border-color: rgba(157, 242, 218, 0.38); border-radius: 14px; padding: 5px 14px; }
.head-pill-txt { color: #9DF2DA; font-size: 12px; font-weight: bold; }
.head-progress { width: 170px; justify-content: center; }
.head-progress-txt { color: #CFF7EA; font-size: 10px; }
.head-track { height: 4px; margin-top: 4px; border-radius: 2px; background-color: rgba(255, 255, 255, 0.18); }
.head-bar { height: 4px; border-radius: 2px; background-color: #2BD4B0; }
.app-label-chip { background-color: rgba(6, 10, 18, 0.74); border-width: 1px; border-color: rgba(157, 242, 218, 0.16); border-radius: 9px; padding: 2px 7px; margin-top: 2px; }
.home-foot { height: 18px; justify-content: center; align-items: center; }
.home-foot-txt { color: rgba(230, 238, 252, 0.55); font-size: 10px; letter-spacing: 1px; }

/* ===== Ztai 桌面第一页 v3 ===== */
.home-head { height: 44px; flex-direction: row; align-items: center; padding-left: 20px; padding-right: 18px; }
.home-brand-wrap { flex-direction: row; align-items: flex-end; }
.home-brand { color: #F4FBFF; font-size: 24px; font-weight: bold; letter-spacing: 2px; }
.home-sub { color: rgba(157, 242, 218, 0.78); font-size: 10px; margin-left: 8px; margin-bottom: 4px; letter-spacing: 1px; }
.home-head-spacer { flex: 1; }
.home-clock { color: rgba(230, 238, 252, 0.82); font-size: 13px; font-weight: bold; margin-right: 14px; letter-spacing: 1px; }
.home-grid { flex: 1; flex-direction: row; flex-wrap: wrap; justify-content: flex-start; align-content: center; padding: 0 14px; }
.h-app-item { width: 100px; height: 88px; justify-content: center; align-items: center; margin-right: 2px; margin-bottom: 2px; }
.app-icon { width: 60px; height: 60px; margin-bottom: 5px; border-radius: 17px; object-fit: cover; border-width: 0; }
.app-label-chip { background-color: rgba(6, 10, 18, 0.55); border-radius: 8px; padding: 1px 6px; margin-top: 1px; }
.app-label { color: #E6EEFC; font-size: 10px; font-weight: bold; lines: 1; text-overflow: ellipsis; max-width: 86px; }
.app-badge { position: absolute; right: 10px; top: 4px; width: 16px; height: 16px; border-radius: 10px; background-color: #FF6B61; border-width: 2px; border-color: #0A1224; }
.home-foot { height: 16px; flex-direction: row; justify-content: flex-end; align-items: center; padding-right: 20px; }
.home-foot-txt { color: rgba(230, 238, 252, 0.5); font-size: 10px; letter-spacing: 1px; }

.account-status-cloud { width: 26px; height: 26px; border-radius: 8px; }
</style>
