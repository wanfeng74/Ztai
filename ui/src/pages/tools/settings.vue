<template>
  <div class="root">

    <scroller class="sidebar" show-scrollbar="false" over-scroll="60" over-fling="60">
      <div class="sidebar-content">
        <text class="header-title">设置</text>

        <div class="search-bar" @click="openKeyboard('search')">
          <image class="search-icon" :src="require('./src/res/imgs/svg_search.png')"></image>
          <text class="search-text">{{ searchText || '搜索软件设置项' }}</text>
        </div>

        <!-- ========== 新增：账号卡片（小米风格） ========== -->
        <div class="account-card" @click="onAccountCardClick">
          <!-- 未登录状态 -->
          <div v-if="!isLoggedIn" class="account-row">
            <div class="account-avatar-placeholder">
              <image class="avatar-placeholder-img" :src="require('./src/res/imgs/ztai_cloud.png')"></image>
            </div>
            <div class="account-info">
              <text class="account-name">登录正太云账号</text>
              <text class="account-hint">查看余额、同步数据</text>
            </div>
            <text class="arrow" style="color: #8C9AB4;">›</text>
          </div>
          <!-- 已登录状态 -->
          <div v-else class="account-row">
            <image class="account-avatar" :src="userInfo.avatar || ''" v-if="userInfo.avatar"></image>
            <div class="account-avatar-placeholder" v-else style="background-color: #3FD98B;">
              <text class="avatar-placeholder-text">{{ (userInfo.nick || '?')[0] }}</text>
            </div>
            <div class="account-info">
              <text class="account-name">{{ userInfo.nick || '已登录' }}</text>
              <text class="account-hint">{{ userInfo.chaty_id || userInfo.id || '' }}</text>
            </div>
            <text class="arrow" style="color: #8C9AB4;">›</text>
          </div>
        </div>
        <!-- ========== 账号卡片结束 ========== -->

        <div class="card">
          <div v-for="(item, i) in visibleNavItems" :key="item.id">
            <div class="item" @click="selectNav(item.id)" :style="{ backgroundColor: activeNav === item.id ? '#0E5A4E' : 'transparent' }">
              <div class="icon-box" :style="{ backgroundColor: item.bg }">
                <image class="icon-img" :src="item.icon" resize="contain"></image>
              </div>
              <div class="item-body">
                <text class="item-title">{{ item.label }}</text>
                <text class="item-subtitle" v-if="item.sub">{{ item.sub }}</text>
              </div>
              <div v-if="item.id === 1" class="mini-dot" :style="{ backgroundColor: bridgeReady ? '#3FD98B' : '#FF6B61' }"></div>
            </div>
            <div class="divider" v-if="i < visibleNavItems.length - 1"></div>
          </div>
        </div>
      </div>
    </scroller>

    <scroller class="main-panel" show-scrollbar="false" ref="mainScroller" over-scroll="60" over-fling="60">
      <div class="main-content">

        <!-- ================= 1. 开发者选项 ================= -->
        <div v-if="activeNav === 1" class="page">
          <text class="section-title">系统调试</text>
          <div class="card">
            <div class="item" @click="toggleAdb">
              <div class="item-body">
                <text class="item-title">ADB 跳过密码</text>
                <text class="item-subtitle">{{ adbState ? '验证文件已存在' : '验证文件不存在' }}</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adbState ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adbState ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('enableShell', '开启桌面终端')">
              <div class="item-body">
                <text class="item-title">允许笔上 Ai 执行命令</text>
                <text class="item-subtitle">允许 AI 助手运行 shell / 读写文件（Ztai 已移除终端页）</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.enableShell ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.enableShell ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">驱动状态</text>
          <div class="card">
            <div class="item">
              <div class="item-body"><text class="item-title">音频驱动</text></div>
              <text class="status-text">{{ audioDriver.name }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">视频驱动</text></div>
              <text class="status-text">{{ videoDriver.name }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">屏幕分辨率</text></div>
              <text class="status-text">{{ screenInfo }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">旋转角度</text></div>
              <text class="status-text">{{ screenRotation }}</text>
            </div>
          </div>

          <text class="section-title">高级操作</text>
          <div class="card">
            <div class="item" @click="reloadDriver('network', '重载网卡')">
              <div class="item-body">
                <text class="item-title">重载网卡</text>
                <text class="item-subtitle">insmod bes2600.ko</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="reloadDriver('audio', '重载音频')">
              <div class="item-body">
                <text class="item-title">重载音频</text>
                <text class="item-subtitle">重启 audioserver</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="reloadDriver('video', '重载视频')">
              <div class="item-body">
                <text class="item-title">重载视频</text>
                <text class="item-subtitle">重启 surfaceflinger</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 2. 操作日志 ================= -->
        <div v-if="activeNav === 2" class="page">
          <text class="section-title">实时日志</text>
          <div class="card">
            <div v-if="logs.length === 0" class="log-empty">
              <text class="log-empty-text">暂无日志</text>
            </div>
            <div v-for="(item, i) in logs" :key="i">
              <div class="log-item" :ref="'logRow' + i">
                <text class="log-time">{{ item.time }}</text>
                <div class="log-dot" :style="{ backgroundColor: item.color }"></div>
                <text class="log-msg" :style="{ color: item.color }">{{ item.msg }}</text>
              </div>
              <div class="divider" v-if="i < logs.length - 1"></div>
            </div>
          </div>

          <div class="card" style="margin-top: 14px;">
            <div class="item" @click="clearLogs">
              <div class="item-body"><text class="item-title" style="color: #FF6B61; text-align: center;">清空全部日志</text></div>
            </div>
          </div>
        </div>

        <!-- ================= 3. 软件版本 ================= -->
        <div v-if="activeNav === 3" class="page">
          <div class="update-header">
            <text class="app-brand">Ztai</text>
            <text class="app-version">当前版本：v{{ currentVersion }}</text>

            <div v-if="updateStep === 'checking'" class="update-status">
              <text class="status-txt">正在检查更新...</text>
            </div>
            <div v-if="updateStep === 'latest'" class="update-status">
              <text class="status-txt">已是最新版本</text>
            </div>
            <div v-if="updateStep === 'found'" class="update-btn" @click="startDownload">
              <text class="update-btn-txt">点击更新 v{{ latestVersion }}</text>
            </div>
            <div v-if="updateStep === 'downloading'" class="update-progress-box">
              <text class="status-txt">正在下载新版本... {{ updateProgress }}%</text>
              <div class="progress-track">
                <div class="progress-bar" :style="{ width: updateProgress + '%' }"></div>
              </div>
            </div>
            <div v-if="updateStep === 'ready'" class="update-btn ready-btn" @click="startInstall">
              <text class="update-btn-txt">立即安装</text>
            </div>
            <div v-if="updateStep === 'installing'" class="update-status">
              <text class="status-txt blink">正在安装，请稍候...</text>
            </div>
          </div>

          <text class="section-title" v-if="changelogList.length > 0">版本更新记录</text>
          <div class="card" v-for="(block, idx) in changelogList" :key="'log'+idx" style="margin-bottom: 14px; padding: 14px 16px;">
            <text class="log-version-title">{{ block.version }}</text>
            <text class="log-line" v-for="(line, lidx) in block.lines" :key="'line'+lidx">{{ line }}</text>
          </div>
        </div>

        <!-- ================= 4. 数据管理 ================= -->
        <div v-if="activeNav === 4" class="page">
          <text class="section-title">本地数据库管理 ({{ dbFiles.length }})</text>
          <div class="db-bulk-row">
            <div class="db-bulk-btn" @click="confirmBulkDelete('shard')">
              <text class="db-bulk-txt">清理聊天分片 ({{ msgShardCount }})</text>
            </div>
            <div class="db-bulk-btn db-bulk-danger" @click="confirmBulkDelete('all')">
              <text class="db-bulk-txt db-bulk-txt-danger">全部删除 ({{ dbFiles.length }})</text>
            </div>
          </div>
          <text class="db-bulk-progress" v-if="dbBulkRunning">正在删除 {{ dbBulkProgress }}…</text>
          <div class="card">
            <div v-if="dbFiles.length === 0" class="log-empty">
              <text class="log-empty-text">暂无数据库文件</text>
            </div>
            <div v-for="(db, i) in dbFiles" :key="db">
              <div class="item" @click="confirmDeleteDb(db)">
                <div class="item-body">
                  <text class="item-title">{{ db }}.db</text>
                </div>
                <text class="arrow" style="color: #FF6B61; font-size: 13px;">删除</text>
              </div>
              <div class="divider" v-if="i < dbFiles.length - 1"></div>
            </div>
          </div>
        </div>

        <!-- ================= 5. 偏好设置 ================= -->
        <div v-if="activeNav === 5" class="page">
          <text class="section-title">个性化</text>
          <div class="card">
            <div class="item" @click="toggleAdaptationConfig('useDesktopImageBackground', '使用图片作为桌面背景')">
              <div class="item-body">
                <text class="item-title">使用图片作为桌面背景</text>
                <text class="item-subtitle">开启后桌面将显示自定义图片背景</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useDesktopImageBackground ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.useDesktopImageBackground ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="selectDesktopBackgroundImage">
              <div class="item-body">
                <text class="item-title">选择桌面背景图片</text>
                <text class="item-subtitle">{{ adaptationConfigs.desktopBackgroundImagePath ? ('已选择：' + adaptationConfigs.desktopBackgroundImagePath) : '从相册选择一张图片' }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="item" @click="openKeyboard('desktopEntrySecret')">
              <div class="item-body">
                <text class="item-title">进入桌面暗号</text>
                <text class="item-subtitle">纯数字，用于计算器页面进入桌面</text>
              </div>
              <div class="adapt-input-box">
                <text class="adapt-input-text">{{ adaptationConfigs.desktopEntrySecret || '1999' }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('pageTestSecretEnabled', '页面测试暗号入口')">
              <div class="item-body">
                <text class="item-title">页面测试暗号入口</text>
                <text class="item-subtitle">关闭后，1998/1997 等暗号无法跳转页面</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.pageTestSecretEnabled ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.pageTestSecretEnabled ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">偏好设置</text>
          <div class="card">
            <div class="item" @click="toggleAdaptationConfig('nativeSoftKeyboard', '原生软键盘')">
              <div class="item-body">
                <text class="item-title">使用原生软键盘</text>
                <text class="item-subtitle">在输入框获得焦点时调用系统的虚拟键盘</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.nativeSoftKeyboard ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.nativeSoftKeyboard ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('useSystemVideoPlayer', '系统视频播放器')">
              <div class="item-body">
                <text class="item-title">使用系统视频播放器</text>
                <text class="item-subtitle">播放时跳转到系统播放器，支持倍速与缩放</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useSystemVideoPlayer ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.useSystemVideoPlayer ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleDualkeyShot()">
              <div class="item-body">
                <text class="item-title">双键截屏</text>
                <text class="item-subtitle">HOME 键与电源键同按截屏，图片存入图库（仅适配 x7）</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.dualkeyShot ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.dualkeyShot ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">适配选项</text>
          <div class="card">
            <div class="item" @click="toggleDisableSystemWhitelist()">
              <div class="item-body">
                <text class="item-title">禁用系统软件白名单</text>
                <text class="item-subtitle">开启后可防止第三方软件被系统删除</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.disableSystemWhitelist ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.disableSystemWhitelist ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('p5VideoCoords', 'P5 视频坐标')">
              <div class="item-body">
                <text class="item-title">P5 视频坐标</text>
                <text class="item-subtitle">针对特定屏幕比例修复视频画面偏移问题</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.p5VideoCoords ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.p5VideoCoords ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="item" @click="toggleHidePasswordChangeEntry">
              <div class="item-body">
                <text class="item-title">隐藏密码修改入口</text>
                <text class="item-subtitle">在搜索框重复输入密码两次可再次显示</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.hidePasswordChangeEntry ? '#2BD4B0' : '#1B2745' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.hidePasswordChangeEntry ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="divider"></div>
            <div class="item" @click="openKeyboard('desktopLyricOffset')">
              <div class="item-body">
                <text class="item-title">桌面歌词时差同步值</text>
                <text class="item-subtitle">单位秒：正数延迟，负数提前</text>
              </div>
              <div class="adapt-input-box">
                <text class="adapt-input-text">{{ formatSeconds(adaptationConfigs.desktopLyricOffsetSeconds) }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 6. 账号登录页 (新增) ================= -->
        <div v-if="activeNav === 6" class="page">

          <!-- 未登录：登录表单 -->
          <div v-if="!isLoggedIn">
            <div class="login-hero">
              <div class="login-logo-box">
                <image class="login-logo-img" :src="require('./src/res/imgs/ztai_cloud.png')"></image>
              </div>
              <text class="login-brand">正太云</text>
              <text class="login-slogan">登录以同步数据与管理余额</text>
            </div>

            <!-- 登录方式切换：chaty号+密码 / 手机号+验证码 -->
            <div style="display:flex;flex-direction:row;margin:0 14px 8px 14px;">
              <text :style="{ flex: 1, textAlign: 'center', fontSize: '14px', paddingTop: '8px', paddingBottom: '8px', color: loginMode === 'pw' ? '#4A90E2' : '#8C9AB4' }" @click="switchLoginMode('pw')">账号密码登录</text>
              <text :style="{ flex: 1, textAlign: 'center', fontSize: '14px', paddingTop: '8px', paddingBottom: '8px', color: loginMode === 'sms' ? '#4A90E2' : '#8C9AB4' }" @click="switchLoginMode('sms')">手机验证码登录</text>
            </div>

            <template v-if="loginMode === 'pw'">
              <text class="section-title">账号信息</text>
              <div class="card">
                <div class="item" @click="openKeyboard('loginId')">
                  <div class="item-body">
                    <text class="item-title">账号</text>
                  </div>
                  <text class="login-input-display" :style="{ color: loginForm.id ? '#E6EEFC' : '#8C9AB4' }">
                    {{ loginForm.id || 'chaty号 / 手机号' }}
                  </text>
                </div>
                <div class="divider"></div>
                <div class="item" @click="openKeyboard('loginPw')">
                  <div class="item-body">
                    <text class="item-title">密码</text>
                  </div>
                  <text class="login-input-display" :style="{ color: loginForm.pw ? '#E6EEFC' : '#8C9AB4' }">
                    {{ loginForm.pw ? '••••••••' : '请输入密码' }}
                  </text>
                </div>
              </div>
            </template>

            <template v-else>
              <text class="section-title">手机验证码</text>
              <div class="card">
                <div class="item" @click="openKeyboard('smsPhone')">
                  <div class="item-body">
                    <text class="item-title">手机号</text>
                  </div>
                  <text class="login-input-display" :style="{ color: smsForm.phone ? '#E6EEFC' : '#8C9AB4' }">
                    {{ smsForm.phone || '请输入手机号' }}
                  </text>
                </div>
                <div class="divider"></div>
                <div class="item" @click="openKeyboard('smsCode')">
                  <div class="item-body">
                    <text class="item-title">验证码</text>
                  </div>
                  <text class="login-input-display" :style="{ color: smsForm.code ? '#E6EEFC' : '#8C9AB4' }">
                    {{ smsForm.code || '请输入验证码' }}
                  </text>
                </div>
              </div>
              <div class="card" style="margin-top: 10px;">
                <div class="login-btn-item" @click="sendSmsCode" :style="{ opacity: (smsSending || smsCooldown > 0) ? 0.5 : 1 }">
                  <text class="login-btn-text">{{ smsCooldown > 0 ? (smsCooldown + 's 后重发') : (smsSending ? '发送中...' : '获取验证码') }}</text>
                </div>
              </div>
            </template>

            <!-- 错误提示 -->
            <text v-if="loginError" class="login-error">{{ loginError }}</text>

            <!-- 登录按钮 -->
            <div class="card" style="margin-top: 14px;">
              <div class="login-btn-item" @click="loginMode === 'sms' ? doSmsLogin() : doLogin()" :style="{ opacity: loginLoading ? 0.5 : 1 }">
                <text class="login-btn-text">{{ loginLoading ? '登录中...' : '登录' }}</text>
              </div>
            </div>

            <text class="login-footer-hint">chaty号+密码，或手机号+验证码</text>
            <text class="login-register-hint">还没有账号？注册地址：auth.loliyc.com</text>
          </div>

          <!-- 已登录：账号详情 -->
          <div v-else>
            <div class="login-hero">
              <image class="profile-avatar-lg" :src="userInfo.avatar" v-if="userInfo.avatar"></image>
              <div class="login-logo-box" v-else style="background-color: #3FD98B;">
                <text class="login-logo-text">{{ (userInfo.nick || '?')[0] }}</text>
              </div>
              <text class="login-brand">{{ userInfo.nick || '已登录' }}</text>
              <text class="login-slogan">chaty号 {{ userInfo.chaty_id || userInfo.id || '' }}</text>
            </div>

            <text class="section-title">账号资产</text>
            <div class="card">
              <div class="item">
                <div class="item-body">
                  <text class="item-title">砂糖余额</text>
                </div>
                <text class="status-text">{{ userInfo.money || 0 }} g</text>
              </div>
              <div class="divider"></div>
              <div class="item">
                <div class="item-body">
                  <text class="item-title">当前积分</text>
                </div>
                <text class="status-text">{{ userInfo.point || 0 }}</text>
              </div>
              <div class="divider"></div>
              <div class="item">
                <div class="item-body">
                  <text class="item-title">用户等级</text>
                </div>
                <text class="status-text">{{ userInfo.powerText || '普通用户' }}</text>
              </div>
              <div class="divider"></div>
              <div class="item" @click="openKeyboard('nickEdit')">
                <div class="item-body">
                  <text class="item-title">修改昵称</text>
                  <text class="item-subtitle">{{ userInfo.nick || '未设置' }} · 更多在「赞助 & 权益」</text>
                </div>
                <text class="status-text" style="color: #8C9AB4;">修改</text>
              </div>
            </div>

            <text class="section-title">会话管理</text>
            <div class="card">
              <div class="item" @click="copyCookieToClipboard">
                <div class="item-body">
                  <text class="item-title">登录凭证</text>
                  <text class="item-subtitle">{{ userInfo.cookie ? (userInfo.cookie.substring(0, 12) + '...') : '无' }}</text>
                </div>
                <div class="mini-dot" style="background-color: #3FD98B;"></div>
              </div>
            </div>

            <!-- 退出登录 -->
            <div class="card" style="margin-top: 14px;">
              <div class="login-btn-item" @click="doLogout" style="background-color: transparent;">
                <text class="login-btn-text" style="color: #FF6B61;">退出登录</text>
              </div>
            </div>
          </div>

        </div>

        <!-- ================= 8. 赞助 & 权益 ================= -->
        <div v-if="activeNav === 8" class="page">
          <text class="section-title">账户资产</text>
          <div class="card">
            <div class="item" v-if="!isLoggedIn" @click="onAccountCardClick">
              <div class="item-body">
                <text class="item-title">未登录正太云</text>
                <text class="item-subtitle">登录后才能充值与使用云端权益</text>
              </div>
              <text class="status-text" style="color: #3FD98B;">去登录</text>
            </div>
            <div v-if="isLoggedIn">
              <div class="item">
                <div class="item-body">
                  <text class="item-title">砂糖余额</text>
                  <text class="item-subtitle">{{ userInfo.nick || '' }} · {{ userInfo.chaty_id || userInfo.id || '' }}</text>
                </div>
                <text class="status-text">{{ userInfo.money || 0 }} g</text>
              </div>
              <div class="divider"></div>
              <div class="item">
                <div class="item-body">
                  <text class="item-title">当前积分</text>
                </div>
                <text class="status-text">{{ userInfo.point || 0 }}</text>
              </div>
            </div>
          </div>

          <text class="section-title">砂糖充值</text>
          <div class="card recharge-card">
            <text class="re-page-hint">1 元 = 100 g 砂糖 · 支付宝 / 微信扫码支付</text>
            <div class="re-amounts">
              <text v-for="a in rechargePresets" :key="'ra' + a"
                    :class="recharge.amount === a ? 're-amount re-amount-on' : 're-amount'"
                    @click="recharge.amount = a">{{ a }} 元</text>
            </div>
            <div class="re-amounts">
              <text :class="rechargeCustomOn ? 're-amount re-amount-on' : 're-amount'"
                    @click="openKeyboard('rechargeAmount')">自定义金额</text>
            </div>
            <div class="re-types">
              <text :class="recharge.type === 'alipay' ? 're-type re-type-on' : 're-type'"
                    @click="recharge.type = 'alipay'">支付宝</text>
              <text :class="recharge.type === 'wxpay' ? 're-type re-type-on' : 're-type'"
                    @click="recharge.type = 'wxpay'">微信</text>
            </div>

            <div v-if="recharge.step === 'form'" class="login-btn-item re-cta" @click="createRecharge">
              <text class="login-btn-text">生成付款码（{{ recharge.amount }} 元）</text>
            </div>
            <div v-else-if="recharge.step === 'creating'" class="re-qr-zone">
              <text class="re-page-hint">正在生成付款码...</text>
            </div>
            <div v-else class="re-qr-zone">
              <image v-if="recharge.qrUrl" :src="recharge.qrUrl" class="re-qr" resize="contain"></image>
              <text class="re-money">¥ {{ recharge.money }} 元 → {{ recharge.sugar }} g 砂糖</text>
              <text v-if="recharge.step === 'qr'" class="re-page-hint">请用{{ recharge.type === 'alipay' ? '支付宝' : '微信' }}扫码，到账后自动刷新余额</text>
              <text v-else class="re-page-hint" style="color: #3FD98B;">已到账，余额已刷新</text>
              <div class="re-qr-actions" v-if="recharge.step === 'qr'">
                <text class="re-mini-btn" @click="resetRechargeState">重新下单</text>
                <text class="re-mini-btn" @click="checkRechargeNow">我已支付，查询</text>
              </div>
              <div class="re-qr-actions" v-else>
                <text class="re-mini-btn" @click="resetRechargeState">再充一笔</text>
              </div>
            </div>
          </div>

          <text class="section-title">砂糖用途</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">Ai 酒馆（联网版）</text>
                <text class="item-subtitle">云端对话与跨设备同步，按量扣砂糖</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">AI 中转</text>
                <text class="item-subtitle">ai.loliyc.com · OpenAI 兼容接口按 token 计费</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">开发者密钥</text>
                <text class="item-subtitle">网页端 auth.loliyc.com 可管理 sk- 密钥</text>
              </div>
            </div>
          </div>

          <text class="section-title">赞助</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">支持开发</text>
                <text class="item-subtitle">充值即赞助 · 赞助者名单见「鸣谢」页</text>
              </div>
            </div>
          </div>
        </div>

        <!-- ================= 7. 鸣谢 ================= -->
        <div v-if="activeNav === 7" class="page">
          <div v-for="(group, gi) in creditGroups" :key="'cg' + gi">
            <text class="section-title" style="margin-top: 20px;">{{ group.title }}</text>
            <div class="card">
              <div v-for="(person, i) in group.people" :key="'cg' + gi + 'p' + i">
                <div class="item">
                  <image class="account-avatar" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + person.qq + '&s=100'"></image>
                  <div class="item-body">
                    <text class="item-title">{{ person.name }}</text>
                    <text class="item-subtitle" v-if="person.role">{{ person.role }}</text>
                  </div>
                </div>
                <div class="divider" v-if="i < group.people.length - 1"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- ================= 9. 会员 ================= -->
        <div v-if="activeNav === 9" class="page">
          <!-- 当前状态卡 -->
          <div class="card" style="margin-top: 20px; margin-bottom: 14px;">
            <div class="item">
              <div class="item-body">
                <div style="flex-direction: row; align-items: center; justify-content: space-between;">
                  <text class="item-title">当前状态</text>
                  <text class="mp-state" :style="{ color: memberState.active ? '#3FD98B' : '#8C9AB4' }">{{ memberStateText }}</text>
                </div>
                <div class="mp-row">
                  <text class="mp-k">砂糖余额</text>
                  <text class="mp-v">{{ memberWalletText }}</text>
                </div>
                <div class="mp-row" v-if="memberState.active">
                  <text class="mp-k">到期时间</text>
                  <text class="mp-v">{{ memberExpireText }}</text>
                </div>
                <div class="mp-row" v-for="(seg, si) in memberQueueRest" :key="'mq' + si">
                  <text class="mp-k">之后接续</text>
                  <text class="mp-v">{{ seg.name }} 至 {{ memberDateText(seg.end) }}</text>
                </div>
                <text class="mp-desc" v-if="!isLoggedIn">未登录：请先在「账号」页用手机号或 chaty号登录，登录后才能兑换会员。</text>
              </div>
            </div>
          </div>

          <text class="section-title">会员套餐</text>
          <div v-for="(p, i) in memberPlans" :key="'mp' + i" class="card" style="margin-bottom: 12px;">
            <div class="item" style="align-items: flex-start;">
              <div class="item-body">
                <div style="flex-direction: row; align-items: center;">
                  <text class="item-title" :style="{ color: p.color }">{{ p.name }}</text>
                  <text class="mp-price">{{ p.price }}</text>
                </div>
                <text class="item-subtitle" style="margin-top: 6px;">{{ p.tag }}</text>
                <text class="mp-desc">{{ p.desc }}</text>
                <div class="mp-buy-row">
                  <div class="mp-buy" :style="{ backgroundColor: p.color }" @click="redeemMember(p.plan)">
                    <text class="mp-buy-txt">{{ memberBusy === p.plan ? '开通中…' : ('兑换 30 天 · ' + p.yuan + ' 元') }}</text>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <text class="mp-note">1 元 = 100 g 砂糖；兑换直接从砂糖余额扣费，余额不足请先到「赞助 & 权益」页充值。多次购买可叠加：同套餐续费累加天数；买更高档立即生效，原套餐剩余天数暂停保留、到期后自动接续；买更低档不打断当前套餐，排在其后接续——每档天数都不会丢。同一套餐 15 秒内重复点击不会重复扣费。</text>
        </div>

      </div>
    </scroller>

    <!-- 数据库删除确认弹窗 -->
    <div v-if="showDbDeleteModal" class="modal-overlay" @click="showDbDeleteModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">确认删除</text>
        <text class="popup-desc">确定要删除数据库 [{{ dbToDelete }}] 吗？此操作不可恢复。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showDbDeleteModal = false">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF6B61;" @click="executeDeleteDb">确认删除</text>
        </div>
      </div>
    </div>

    <!-- 批量删除数据库确认弹窗 -->
    <div v-if="showDbBulkModal" class="modal-overlay" @click="showDbBulkModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">{{ dbBulkMode === 'all' ? '删除全部数据库' : '清理聊天分片' }}</text>
        <text class="popup-desc">{{ dbBulkDesc }}</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showDbBulkModal = false">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF6B61;" @click="executeBulkDelete">确认删除</text>
        </div>
      </div>
    </div>

    <!-- 会员兑换确认弹窗 -->
    <div v-if="showMemberConfirm" class="modal-overlay" @click="showMemberConfirm = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">确认兑换</text>
        <text class="popup-desc">{{ memberPendingText }}</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showMemberConfirm = false">取消</text>
          <text class="popup-btn btn-now" style="background-color: #3FD98B;" @click="confirmRedeemMember">确认兑换</text>
        </div>
      </div>
    </div>

    <!-- 退出登录确认弹窗 -->
    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">退出登录</text>
        <text class="popup-desc">退出后将清除本地登录凭证，需要重新输入账号密码登录。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showLogoutModal = false">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF6B61;" @click="executeLogout">确认退出</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import {
  AUTH_API_BASE_URL,
  AUTH_GET_URL,
  AUTH_LOGIN_URL,
  AUTH_NAME_SET_URL,
  MEMBER_STATUS_URL,
  MEMBER_REDEEM_URL,
  PAY_CREATE_URL,
  PAY_ORDER_URL,
  APP_VERSION2_URL,
  APP_VERSION_INFO_URL,
  createAppDownloadUrl,
  openKeyboard
} from '../../res/base.js';
import { nowVersion, isCvi, isRka } from '../../res/version.js';
import { dualkeyStart, dualkeyStop } from '../../res/dualkey.js';

export default {
  data() {
    return {
      bridgeModule: null,
      bridgeReady: false,
      shell: null,
      Dbase: null,
      activeNav: 3,

      // 设备相关项（蓝牙/设备信息）已做成工具箱独立标签页；
      // 开发者选项经 loadOptions.nav=1 深链打开，软件设置只保留软件条目；
      // 线路选择页已删（v2.0.49：线路在 base.js 硬固定为重庆，页面本就不可切换，媒体线路已在 LoliMedia 独立管理）
      navItems: [
        { id: 2, label: '操作日志', sub: '系统反馈记录', icon: require('./src/res/imgs/log.png'), bg: '#4CD964' },
        { id: 3, label: '软件版本', sub: '检查更新', icon: require('./src/res/imgs/version.png'), bg: '#FFA726' },
        { id: 4, label: '数据管理', sub: '本地存储与缓存', icon: require('./src/res/imgs/files.png'), bg: '#FF2D55' },
        { id: 5, label: '偏好设置', sub: '设备兼容性与个性化', icon: require('./src/res/imgs/settings.png'), bg: '#5856D6' },
        { id: 8, label: '赞助 & 权益', sub: '充值砂糖 · 权益说明', icon: require('../../res/svg/charging.png'), bg: '#FF6B00' },
        { id: 9, label: '会员', sub: '套餐与权益', icon: require('./src/res/imgs/vip.png'), bg: '#FFD24A' },
        { id: 7, label: '鸣谢', sub: '致谢名单', icon: require('./src/res/imgs/thinks.png'), bg: '#FFB74D' }
      ],

      // ===== 会员套餐（2.0.90 起支持笔上兑换）=====
      memberPlans: [
        { plan: 'lite', name: 'Lite Plan', price: '3r/m', yuan: 3, color: '#9aa0a6', tag: '维持服务器成本', desc: '可看 B 站、搜索视频' },
        { plan: 'plus', name: 'Plus Plan', price: '7r/m', yuan: 7, color: '#4CD964', tag: '维持服务器成本', desc: '可看 B 站、搜索视频、登录和使用音乐' },
        { plan: 'pro', name: 'Pro Plan', price: '15r/m', yuan: 15, color: '#5856D6', tag: '维持服务器成本', desc: 'B 站完整功能、音乐完整功能（支持会员歌曲）、小说' },
        { plan: 'max', name: 'Max Plan', price: '30r/m', yuan: 30, color: '#FFD24A', tag: '助力开发维护', desc: 'Pro 完整权益、鸣谢榜、笔上 AI 无限搜题、用户可指定功能优化' }
      ],
      // 会员实时状态（member_status 端点）
      memberState: { plan: '', expire: 0, active: false, money: 0, queue: [] },
      memberBusy: '',
      memberPendingPlan: '',
      memberPendingText: '',
      showMemberConfirm: false,

      // ===== 系统状态数据 =====
      adbState: false,
      adbFilePath: '/tmp/.adb_auth_verified',
      btStartupQuality: null,
      screenInfo: '获取中...',
      screenRotation: '获取中...',
      audioDriver: { ready: false, name: '获取中...' },
      videoDriver: { ready: false, name: '获取中...' },
      logs: [],

      // ===== 更新相关 =====
      currentVersion: nowVersion || '1.0.0',
      latestVersion: '',
      updateStep: 'idle',
      updateProgress: 0,
      updateTimer: null,
      dlHandle: null,
      dlPollTimer: null,
      dlShellPid: '',
      downloadSavedPath: '',
      changelogList: [],

      // ===== 数据管理与适配 =====
      dbFiles: [],
      showDbDeleteModal: false,
      dbToDelete: '',
      showDbBulkModal: false,
      dbBulkMode: '',
      dbBulkRunning: false,
      dbBulkProgress: '',
      searchText: '',
      searchSecretRepeatCount: 0,
      lastSearchSecretInput: '',
      adaptationConfigs: {
        p5VideoCoords: false,
        nativeSoftKeyboard: false,
        useSystemVideoPlayer: false,
        disableSystemWhitelist: false,
        adbSkipPassword: false,
        developerPageUnlocked: false,
        desktopLyricOffsetSeconds: -1.1,
        desktopEntrySecret: '1999',
        pageTestSecretEnabled: true,
        useDesktopImageBackground: false,
        desktopBackgroundImagePath: '',
        hidePasswordChangeEntry: false,
        enableShell: false,
        // ★ v2.0.33：双键截屏默认关闭，显式开启才劫持按键（旧版默认 true 且整对象
        //   落盘固化过，loadAdaptationConfigs 一次性迁移归 false）。迁移标记
        //   dualkeyShotMigrated 不进默认对象——否则合并后恒真，存量迁移永不触发
        dualkeyShot: false
      },

      // ===== 新增：登录相关 =====
      isLoggedIn: false,
      loginLoading: false,
      loginRefreshLoading: false,
      loginError: '',
      loginMode: 'pw', // pw=chaty号/手机号+密码  sms=手机号+验证码
      loginForm: {
        id: '',
        pw: ''
      },
      smsForm: {
        phone: '',
        code: ''
      },
      smsSending: false,
      smsCooldown: 0,
      smsTimer: null,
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
        pw: '' // 保存密码用于自动重连
      },
      showLogoutModal: false,

      // ===== 砂糖充值 =====
      showRechargeModal: false, // v2.0.49 已废弃：充值改独立页（保留占位防 Dbase 旧档引用）
      rechargePresets: [6, 12, 30, 68],
      recharge: {
        step: 'form',        // form=选金额 creating=下单中 qr=等支付 paid=已到账
        amount: 12,
        type: 'alipay',
        orderNo: '',
        money: 0,
        sugar: 0,
        qrUrl: '',
        pollTimer: null,
        pollCount: 0,
        polling: false
      },

      // ===== 鸣谢列表（分组） =====
      creditGroups: [
        {
          title: '赞助支持',
          people: [
            { name: '雪球的小源', qq: '3319085316', role: '赞助资金k+' }
          ]
        },
        {
          title: 'POSC 创始人',
          people: [
            { name: '李子', qq: '3759823756' },
            { name: 'skylight', qq: '3505763475' }
          ]
        },
        {
          title: 'LoliAPP 创始人 & 主力开发',
          people: [
            { name: '洛神赋', qq: '241898129' }
          ]
        },
        {
          title: 'Cvi & Rka 深度适配与长期维护',
          people: [
            { name: '.', qq: '2779115061' },
            { name: 'skylight', qq: '3505763475' }
          ]
        },
        {
          title: 'Android & Lvgl 深度适配与长期维护',
          people: [
            { name: 'Huhu', qq: '3778463774' },
            { name: '洛神赋', qq: '241898129' }
          ]
        },
        {
          title: '部分贡献列表',
          people: [
            { name: '小爱', qq: '1329253961', role: '文件搜索、视频播放自适应屏幕、小说自动翻页' },
            { name: 'KillerZ', qq: '3115216193', role: '解决相机调用、视频播放等适配性难题' },
            { name: '四夕', qq: '2815730361', role: '网易云贡献值 / 哔哩贡献者' },
            { name: 'nval', qq: '1446153687', role: '离线浏览器开发者' },
            { name: 'Eric', qq: '738301754', role: '旋转竖屏阅读器、双指缩放' }
          ]
        }
      ]
    };
  },
  computed: {
    developerUnlocked() {
      return !!this.adaptationConfigs.developerPageUnlocked || String(this.searchText || '').trim() === '喵！';
    },
    rechargeCustomOn() {
      return this.rechargePresets.indexOf(this.recharge.amount) < 0;
    },
    msgShardCount() {
      var files = this.dbFiles || [];
      var n = 0;
      for (var i = 0; i < files.length; i++) {
        if (this.isMessageShardKey(files[i])) n++;
      }
      return n;
    },
    dbBulkDesc() {
      if (this.dbBulkMode === 'all') {
        return '将删除全部 ' + (this.dbFiles || []).length + ' 个数据库，包括登录态与全部设置，此操作不可恢复。';
      }
      return '将删除 ' + this.msgShardCount + ' 个聊天消息分片（chaty / rccws / 笔上QQ 的热窗口与归档页），登录态与设置保留。';
    },
    visibleNavItems() {
      return this.navItems;
    },
    // ===== 会员状态展示（2.0.90）=====
    memberStateText() {
      var m = this.memberState || {};
      if (!m.active) return (m.expire > 0) ? '已过期' : '未开通';
      var names = { lite: 'Lite Plan', plus: 'Plus Plan', pro: 'Pro Plan', max: 'Max Plan' };
      return names[m.plan] || '已开通';
    },
    memberWalletText() {
      var m = this.memberState || {};
      if (!this.isLoggedIn) return '未登录';
      var v = (typeof m.money === 'number') ? m.money : parseFloat(m.money || 0);
      if (isNaN(v)) v = 0;
      return v + ' g（' + (Math.round(v) / 100) + ' 元）';
    },
    // 当前套餐之后排队接续的段（服务端 queue 去掉正在生效的那段）
    memberQueueRest() {
      var q = (this.memberState && this.memberState.queue) || [];
      var out = [];
      for (var i = 0; i < q.length; i++) if (!q[i].active) out.push(q[i]);
      return out;
    },
    memberExpireText() {
      var ts = parseInt((this.memberState || {}).expire || 0, 10);
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var p2 = function (n) { return n < 10 ? '0' + n : '' + n; };
      return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    }
  },
  mounted() {
    // 工具箱深链：navTo('tools_settings', { nav: N })（1=开发者选项；
    // 蓝牙/设备信息已做成工具箱独立标签页，不再走本页深链）
    try {
      var deepNav = parseInt(this.$page && this.$page.loadOptions && this.$page.loadOptions.nav, 10);
      if (deepNav === 1) this.activeNav = deepNav;
    } catch (e) {}
    setTimeout(() => this.init(), 400);
  },
  onShow() {
    // ★ 每次进入设置页：已登录则刷新正太云账户信息（余额/积分/权限/昵称头像）
    if (this.isLoggedIn && typeof this.fetchUserInfo === 'function') {
      setTimeout(() => this.fetchUserInfo(), 300);
    }
  },
  beforeDestroy() {
    if (this.updateTimer) clearInterval(this.updateTimer);
    if (this.smsTimer) {
      clearInterval(this.smsTimer);
      this.smsTimer = null;
    }
    this.stopRechargePoll();
    this.killDlShellPid();
    this.stopDlPoll();
    if (this.dlHandle) {
      try { this.dlHandle.abort(); } catch (e) {}
      try { this.dlHandle.destroy(); } catch (e2) {}
      this.dlHandle = null;
    }
  },
  methods: {
    init() {
      try {
        let M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M) {
          this.bridgeModule = M;
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          this.Dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));

          this.loadAdaptationConfigs();
          this.adbState = !!this.adaptationConfigs.adbSkipPassword;
          this.loadBtStartupQuality();
          this.loadSavedLogin(); // 加载已保存的登录状态

          // 默认落在软件版本页时也要主动拉版本与更新日志（selectNav 只在点击时触发）
          if (this.activeNav === 3 && this.updateStep === 'idle') {
            this.checkUpdate();
          }

          if (this.shell && this.shell.getSystemStatus) {
            this.bridgeReady = true;
            this.rebuildSkipLoginSh();
            this.log('C++ 引擎就绪', '#3FD98B');
            this.checkAll();
            return;
          }
        }
        this.log('Bridge 加载失败', '#FF6B61');
      } catch (e) {
        this.log('初始化异常: ' + e.message, '#FF6B61');
      }
    },

    // ==========================================
    // 账号登录相关（全部新增）
    // ==========================================

    /** 点击侧栏账号卡片 */
    onAccountCardClick() {
      this.activeNav = 6;
      // ★ 如果已登录，点进来时刷新一下数据
      if (this.isLoggedIn) {
        this.fetchUserInfo();
      }
    },

    /** 从本地数据库恢复登录态 */
    loadSavedLogin() {
      if (!this.Dbase) return;
      try {
        let saved = this.Dbase.read('sys_login_session');
        if (saved && saved.id && saved.cookie) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.isLoggedIn = true;
          this.log('已恢复登录: ' + saved.id, '#3FD98B');

          // ★ 恢复后刷新用户数据
          setTimeout(() => this.fetchUserInfo(), 800);
        } else if (saved && saved.id && saved.pw) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.log('检测到本地账号密码，正在恢复登录...', '#FFB74D');
          setTimeout(async () => {
            const r = await this.refreshCookieBySavedLogin();
            this.loginRefreshLoading = false;
            if (r && r.ok) this.fetchUserInfo(true);
          }, 800);
        }
      } catch(e) {}
    },

    /** 保存登录态到本地数据库 */
    saveLoginSession() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_login_session', {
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
      } catch(e) {}
    },

    /** 清除本地登录态 */
    clearLoginSession() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_login_session', null);
      } catch(e) {}
    },

    /** 使用本地保存的账号密码刷新 cookie
     *  返回 { ok, cookie, reason, msg }：
     *  - ok=true                          刷新成功
     *  - reason='auth'    服务器明确拒绝（账号或密码错误等）→ 才允许自动退出登录
     *  - reason='network' 网络异常/响应不可读/桥不可用 → 不能当作登录失败
     *  - reason='nocred'  本地无保存凭证，无法刷新
     *  - reason='busy'    已有一次刷新在进行中
     */
    async refreshCookieBySavedLogin() {
      if (this.loginRefreshLoading) return { ok: false, reason: 'busy' };
      if (!this.bridgeModule || !this.bridgeModule.Fetch) return { ok: false, reason: 'network' };

      let session = null;
      if (this.Dbase) {
        try { session = this.Dbase.read('sys_login_session'); } catch (e) {}
      }

      let savedId = '';
      let savedPw = '';

      if (session && session.id && session.pw) {
        savedId = String(session.id || '');
        savedPw = String(session.pw || '');
      } else if (this.userInfo.id && this.userInfo.pw) {
        savedId = String(this.userInfo.id || '');
        savedPw = String(this.userInfo.pw || '');
      }

      if (!savedId || !savedPw) {
        this.log('本地未找到可用账号密码，无法自动刷新登录', '#FFB74D');
        return { ok: false, reason: 'nocred' };
      }

      const account = savedId.replace('@qq.com', '').trim();
      if (!account) return { ok: false, reason: 'nocred' };

      this.loginRefreshLoading = true;
      this.log('检测到登录过期，正在自动刷新 cookie...', '#FFB74D');

      try {
        const res = await this.bridgeModule.Fetch.fetch(
          AUTH_LOGIN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: account, pw: savedPw }),
            timeout: 15,
            verifySSL: false
          }
        );

        let data = null;
        try { data = res.json(); } catch(e) {
          try { data = JSON.parse(res.text()); } catch(e2) {}
        }

        if (data && data.code === 1 && data.cookie) {
          this.userInfo.id = savedId;
          if (data.chaty_id) this.userInfo.chaty_id = data.chaty_id;
          this.userInfo.pw = savedPw;
          this.userInfo.cookie = data.cookie;
          this.isLoggedIn = true;
          this.saveLoginSession();
          this.log('cookie 已自动刷新', '#3FD98B');
          return { ok: true, cookie: data.cookie };
        }

        if (data) {
          // 服务器有响应且明确拒绝 → 真正的登录失败
          this.loginRefreshLoading = false;
          this.log('自动刷新 cookie 失败: ' + ((data && data.msg) || '账号或密码错误'), '#FF6B61');
          return { ok: false, reason: 'auth', msg: (data && data.msg) || '账号或密码错误' };
        }

        // 有响应但读不出内容（网关错误页等）→ 视为网络问题，不算登录失败
        this.loginRefreshLoading = false;
        this.log('自动刷新 cookie 响应异常（无法解析服务器返回），保留登录状态', '#FFB74D');
        return { ok: false, reason: 'network' };
      } catch (e) {
        this.loginRefreshLoading = false;
        this.log('自动刷新 cookie 异常: ' + (e && e.message ? e.message : e), '#FFB74D');
        return { ok: false, reason: 'network' };
      }
    },

    /** 执行登录 */
    async doLogin() {
      if (this.loginLoading) return;

      if (!this.loginForm.id || !this.loginForm.id.trim()) {
        this.loginError = '请输入chaty号或手机号';
        return;
      }
      if (!this.loginForm.pw || !this.loginForm.pw.trim()) {
        this.loginError = '请输入密码';
        return;
      }
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        this.loginError = 'Fetch 模块不可用';
        return;
      }

      this.loginError = '';
      this.loginLoading = true;
      this.log('正在登录...', '#9DF2DA');

      try {
        const requestBody = JSON.stringify({
          id: this.loginForm.id.trim(),
          pw: this.loginForm.pw
        });

        this.log('发送请求: POST /api/login', '#8C9AB4');
        this.log('Body: {id:' + this.loginForm.id.trim() + ',pw:***}', '#8C9AB4');

        const res = await this.bridgeModule.Fetch.fetch(
          AUTH_LOGIN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
            timeout: 10,
            verifySSL: false
          }
        );

        // ====== 逐步打印 res 的每个字段 ======
        this.log('[1] typeof res = ' + typeof res, '#FFB74D');
        this.log('[2] res = ' + JSON.stringify(res), '#FFB74D');

        if (res) {
          this.log('[3] res.ok = ' + res.ok, '#FFB74D');
          this.log('[4] res.status = ' + res.status, '#FFB74D');
          this.log('[5] res.url = ' + res.url, '#FFB74D');

          // 尝试 text()
          let bodyText = '';
          try {
            bodyText = res.text();
            this.log('[6] res.text() = ' + bodyText, '#FFB74D');
          } catch(e) {
            this.log('[6] res.text() 异常: ' + e.message, '#FF6B61');
          }

          // 尝试 json()
          let data = null;
          try {
            data = res.json();
            this.log('[7] res.json() = ' + JSON.stringify(data), '#FFB74D');
          } catch(e) {
            this.log('[7] res.json() 异常: ' + e.message, '#FF6B61');
            // 回退：手动解析 text
            if (bodyText) {
              try {
                data = JSON.parse(bodyText);
                this.log('[7b] JSON.parse 成功', '#FFB74D');
              } catch(e2) {
                this.log('[7b] JSON.parse 也失败', '#FF6B61');
              }
            }
          }

          // ====== 处理登录结果 ======
          if (data && data.code === 1) {
            this.applyLoginSuccess(data, this.loginForm.id.trim(), this.loginForm.pw);
            this.loginForm.pw = '';
          } else if (data) {
            this.loginError = data.msg || '账号或密码错误';
            this.log('业务失败: ' + this.loginError, '#FF6B61');
          } else {
            this.loginError = '响应解析失败 (ok=' + res.ok + ', status=' + res.status + ')';
            this.log('无法解析响应体', '#FF6B61');
          }

        } else {
          this.loginError = 'fetch 返回 null';
          this.log('[!] res 为空', '#FF6B61');
        }

      } catch(e) {
        // Promise reject 走这里
        this.loginError = '请求失败: ' + (e.message || e || '未知');
        this.log('catch: ' + (e.message || e), '#FF6B61');
        this.log('stack: ' + (e.stack || '无'), '#FF6B61');
      }

      this.loginLoading = false;
    },

    /** 解析 auth 接口响应（res.json() 失败时回退 res.text()） */
    _authJson(res) {
      let data = null;
      try {
        data = res.json();
      } catch (e) {
        try { data = JSON.parse(res.text()); } catch (e2) {}
      }
      return data;
    },

    /** auth 接口 POST 封装 */
    async _authPost(path, body, timeout) {
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        throw new Error('Fetch 模块不可用');
      }
      const res = await this.bridgeModule.Fetch.fetch(
        AUTH_API_BASE_URL + '/' + path,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          timeout: timeout || 10,
          verifySSL: false
        }
      );
      if (!res) throw new Error('网络无响应');
      return this._authJson(res);
    },

    /** 登录成功后的统一收尾（密码登录 / 验证码登录共用） */
    applyLoginSuccess(data, account, password) {
      this.userInfo = {
        id: account,
        chaty_id: data.chaty_id || '',
        nick: account,
        avatar: '',
        money: 0,
        point: 0,
        power: 0,
        powerText: '普通用户',
        cookie: data.cookie || '',
        pw: password || this.userInfo.pw || ''
      };

      this.isLoggedIn = true;
      this.saveLoginSession();
      this.log('登录成功', '#3FD98B');

      // ★ 立即拉取完整用户信息（昵称/头像/余额 + chaty号）
      this.fetchUserInfo();
      // ★ 登录后同步 chaty 登录账号（用新 cookie 重连）
      this.syncChatyLoginCookie();
    },

    /** 切换登录方式 */
    switchLoginMode(mode) {
      this.loginMode = mode === 'sms' ? 'sms' : 'pw';
      this.loginError = '';
    },

    /** 手机验证码：cap_new 拿拼图令牌 → sms_send 发码 */
    async sendSmsCode() {
      if (this.smsSending || this.smsCooldown > 0) return;

      const phone = String(this.smsForm.phone || '').trim();
      if (!/^1[3-9]\d{9}$/.test(phone)) {
        this.loginError = '请输入正确的手机号';
        return;
      }

      this.loginError = '';
      this.smsSending = true;

      try {
        // 1) 申请人机验证令牌（服务端返回目标 x，端内直接带上）
        const capRes = await this._authPost('cap_new', {}, 10);
        if (!capRes || capRes.code !== 1 || !capRes.data || !capRes.data.id) {
          this.loginError = (capRes && capRes.msg) || '人机验证失败，请重试';
          return;
        }

        // 2) 发送验证码
        const sendRes = await this._authPost('sms_send', {
          phone: phone,
          cap_id: capRes.data.id,
          cap_x: capRes.data.x
        }, 15);

        if (sendRes && sendRes.code === 1) {
          this.log('验证码已发送', '#3FD98B');
          this.startSmsCooldown();
        } else {
          this.loginError = (sendRes && sendRes.msg) || '验证码发送失败';
        }
      } catch (e) {
        this.loginError = '发送失败: ' + (e.message || e || '未知');
        this.log('验证码异常: ' + (e.message || e), '#FF6B61');
      } finally {
        this.smsSending = false;
      }
    },

    /** 60 秒重发倒计时 */
    startSmsCooldown() {
      this.smsCooldown = 60;
      if (this.smsTimer) {
        clearInterval(this.smsTimer);
        this.smsTimer = null;
      }
      this.smsTimer = setInterval(() => {
        this.smsCooldown -= 1;
        if (this.smsCooldown <= 0) {
          clearInterval(this.smsTimer);
          this.smsTimer = null;
          this.smsCooldown = 0;
        }
      }, 1000);
    },

    /** 手机号 + 验证码登录 */
    async doSmsLogin() {
      if (this.loginLoading) return;

      const phone = String(this.smsForm.phone || '').trim();
      const code = String(this.smsForm.code || '').trim();

      if (!/^1[3-9]\d{9}$/.test(phone)) {
        this.loginError = '请输入正确的手机号';
        return;
      }
      if (!/^\d{4,8}$/.test(code)) {
        this.loginError = '请输入验证码';
        return;
      }

      this.loginError = '';
      this.loginLoading = true;

      try {
        const data = await this._authPost('sms_login', { phone: phone, code: code }, 15);
        if (data && data.code === 1 && data.cookie) {
          this.applyLoginSuccess(data, phone, '');
          this.smsForm.code = '';
        } else {
          this.loginError = (data && data.msg) || '验证码登录失败';
        }
      } catch (e) {
        this.loginError = '请求失败: ' + (e.message || e || '未知');
        this.log('验证码登录异常: ' + (e.message || e), '#FF6B61');
      } finally {
        this.loginLoading = false;
      }
    },

    /** 点击退出登录（弹确认框） */
    doLogout() {
      this.showLogoutModal = true;
    },

    /** 修改昵称：调 auth name_set（服务端滤 emoji + 落 Redis，权威返回最终昵称） */
    doRename(name) {
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.userInfo.cookie) {
        this.log('改名需要登录状态', '#FFB74D');
        return;
      }
      this.log('正在修改昵称...', '#8C9AB4');
      this.bridgeModule.Fetch.fetch(
        AUTH_NAME_SET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: this.userInfo.cookie, name: name }),
          timeout: 10,
          verifySSL: false
        }
      ).then(res => {
        let result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }
        if (result && result.code === 1 && result.data) {
          this.userInfo.nick = result.data.nick || name;
          this.saveLoginSession();
          this.log('昵称已更新: ' + this.userInfo.nick, '#3FD98B');
        } else {
          this.log('改名失败: ' + ((result && result.msg) || '服务器无响应'), '#FF6B61');
        }
      }).catch(err => {
        this.log('改名请求异常: ' + err, '#FF6B61');
      });
    },

    // ==========================================
    // 砂糖充值（pay.loliyc.com）——v2.0.49 起为「赞助 & 权益」独立页
    // ==========================================

    /** 充值状态归零回表单（停轮询；进页/重新下单/再充一笔共用） */
    resetRechargeState() {
      this.stopRechargePoll();
      this.recharge.step = 'form';
      this.recharge.orderNo = '';
      this.recharge.money = 0;
      this.recharge.sugar = 0;
      this.recharge.qrUrl = '';
    },

    /** 下单：pay/create → qr_base64 落本地文件 → 展示并轮询订单 */
    createRecharge() {
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.userInfo.cookie) {
        this.log('支付请求需要登录状态', '#FFB74D');
        return;
      }
      const money = Number(this.recharge.amount);
      if (!isFinite(money) || money < 0.01 || money > 1000) {
        this.log('金额无效（0.01 - 1000 元）', '#FFB74D');
        return;
      }

      this.recharge.step = 'creating';
      this.bridgeModule.Fetch.fetch(
        PAY_CREATE_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cookie: this.userInfo.cookie,
            money: String(money),
            type: this.recharge.type,
            device: 'pc' // 笔端要二维码（qrcode），不是浏览器跳转链接
          }),
          timeout: 15,
          verifySSL: false
        }
      ).then(res => {
        let result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }
        if (!result || result.code !== 1 || !result.data) {
          this.recharge.step = 'form';
          this.log('下单失败: ' + ((result && result.msg) || '服务器无响应'), '#FF6B61');
          return;
        }
        const d = result.data;
        this.recharge.orderNo = d.out_trade_no || '';
        this.recharge.money = d.money || money;
        this.recharge.sugar = d.sugar || 0;

        // qr_base64 是 data URI：剥前缀 → base64 -d 落 PNG → file:// 显示
        let b64 = String(d.qr_base64 || '');
        const commaIdx = b64.indexOf(',');
        if (commaIdx >= 0) b64 = b64.slice(commaIdx + 1);
        this.recharge.qrUrl = b64 ? this.writeQrToFile(b64) : '';

        if (!this.recharge.qrUrl) {
          // 通道没给二维码（如收银台跳转链接）——笔上打不开链接，直接退回
          this.recharge.step = 'form';
          this.log('支付通道未返回二维码，请稍后再试', '#FFB74D');
          return;
        }
        this.recharge.step = 'qr';
        this.log('付款码已生成: ' + this.recharge.orderNo, '#8C9AB4');
        this.startRechargePoll();
      }).catch(err => {
        this.recharge.step = 'form';
        this.log('支付请求异常: ' + err, '#FF6B61');
      });
    },

    /** base64 PNG 写本地文件，返回 file:// 地址（失败返回 ''） */
    writeQrToFile(b64) {
      if (!this.shell || !this.shell.exec || !b64) return '';
      try {
        const path = '/tmp/loliapp_pay_qr_' + Date.now() + '.png';
        // 先清旧码再写新码（顺序反了会把刚写的也删掉）
        this.shell.exec('sh -c \'rm -f /tmp/loliapp_pay_qr_*.png 2>/dev/null; true\'');
        // base64 字母表只有 A-Za-z0-9+/= ，双引号内无注入面
        this.shell.exec('sh -c \'echo "' + b64 + '" | base64 -d > ' + path + '\'');
        return 'file://' + path;
      } catch (e) {
        return '';
      }
    },

    /** 轮询订单（3s 一次，最长 10 分钟；status 1=已支付） */
    startRechargePoll() {
      this.stopRechargePoll();
      this.recharge.pollCount = 0;
      this.recharge.polling = true;
      this.recharge.pollTimer = setInterval(() => this.pollRechargeOnce(), 3000);
    },

    stopRechargePoll() {
      if (this.recharge.pollTimer) {
        clearInterval(this.recharge.pollTimer);
        this.recharge.pollTimer = null;
      }
      this.recharge.polling = false;
    },

    pollRechargeOnce() {
      if (!this.recharge.orderNo) { this.stopRechargePoll(); return; }
      this.recharge.pollCount++;
      if (this.recharge.pollCount > 200) {
        this.stopRechargePoll();
        this.log('支付等待超时（10 分钟），可稍后在余额里确认', '#FFB74D');
        return;
      }
      if (!this.bridgeModule || !this.bridgeModule.Fetch) return;
      this.bridgeModule.Fetch.fetch(
        PAY_ORDER_URL + this.recharge.orderNo,
        { method: 'GET', timeout: 10, verifySSL: false }
      ).then(res => {
        let result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }
        if (result && result.code === 1 && result.data && result.data.status === 1) {
          this.onRechargePaid();
        }
      }).catch(() => {});
    },

    /** 手动点「我已支付」立即查一次 */
    checkRechargeNow() {
      this.pollRechargeOnce();
    },

    /** 到账：停轮询 + 刷新余额（留在页面展示已到账，手动「再充一笔」） */
    onRechargePaid() {
      this.stopRechargePoll();
      this.recharge.step = 'paid';
      this.log('充值到账: +' + this.recharge.sugar + ' g 砂糖', '#3FD98B');
      this.fetchUserInfo();
    },

    // ===== 会员状态 / 兑换（2.0.90）=====
    memberDateText(ts) {
      ts = parseInt(ts || 0, 10);
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var p2 = function (n) { return n < 10 ? '0' + n : '' + n; };
      return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    },

    fetchMemberStatus() {
      var self = this;
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.userInfo.cookie) {
        this.memberState = { plan: '', expire: 0, active: false, money: 0 };
        return;
      }
      this.bridgeModule.Fetch.fetch(MEMBER_STATUS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookie: this.userInfo.cookie }),
        timeout: 10,
        verifySSL: false
      }).then(function (res) {
        var r = null;
        try { r = res.json(); } catch (e) { try { r = JSON.parse(res.text()); } catch (e2) {} }
        if (r && r.code === 1 && r.data) {
          self.memberState = {
            plan: r.data.plan || '',
            expire: parseInt(r.data.expire || 0, 10),
            active: !!r.data.active,
            money: typeof r.data.money === 'number' ? r.data.money : parseFloat(r.data.money || 0),
            queue: r.data.queue || []
          };
          // 余额与账号页保持一致
          if (typeof r.data.money !== 'undefined') self.userInfo.money = r.data.money;
        } else if (r && r.code === 0) {
          self.memberState = { plan: '', expire: 0, active: false, money: 0 };
          self.log('会员状态：' + (r.msg || '登录已过期'), '#FFB74D');
        }
      }).catch(function (e) {
        self.log('会员状态请求异常: ' + (e && e.message ? e.message : e), '#FFB74D');
      });
    },

    redeemMember(plan) {
      var self = this;
      if (this.memberBusy) return;
      if (!this.isLoggedIn || !this.userInfo.cookie) {
        this.log('请先登录正太云再兑换会员', '#FF6B61');
        this.activeNav = 6;
        return;
      }
      var info = null;
      for (var i = 0; i < this.memberPlans.length; i++) {
        if (this.memberPlans[i].plan === plan) { info = this.memberPlans[i]; break; }
      }
      if (!info) return;
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        this.log('网络模块不可用，无法兑换', '#FF6B61');
        return;
      }
      // 二次确认（扣真钱，必须明确点头）；1 元 = 100 g 砂糖
      // 叠加规则（auth member.py 2026-11-06）：同档续 30 天；高档立即生效、原套餐剩余暂停保留并在之后接续；
      // 低档不打断当前套餐、排在其后。各档天数都不丢，这里提前讲清
      var tierOf = { lite: 1, plus: 2, pro: 3, max: 4 };
      var oldPlan = (this.memberState && this.memberState.active) ? this.memberState.plan : '';
      var oldName = oldPlan;
      for (var j = 0; j < this.memberPlans.length; j++) {
        if (this.memberPlans[j].plan === oldPlan) { oldName = this.memberPlans[j].name; break; }
      }
      var left = Math.max(0, Math.ceil((parseInt((this.memberState && this.memberState.expire) || 0, 10) - Math.floor(Date.now() / 1000)) / 86400));
      var tail = info.name + ' 30 天，立即生效。';
      if (oldPlan && oldPlan === plan) {
        tail = info.name + ' 续期 30 天（在当前到期时间上累加）。';
      } else if (oldPlan && tierOf[plan] > tierOf[oldPlan]) {
        tail = info.name + ' 立即生效 30 天；' + oldName + ' 剩余约 ' + left + ' 天暂停保留，' + info.name + ' 到期后自动接续。';
      } else if (oldPlan) {
        tail = '当前 ' + oldName + '（剩余约 ' + left + ' 天）不受影响，' + info.name + ' 30 天排在其后自动接续。';
      }
      this.memberPendingPlan = plan;
      this.memberPendingText = '将从砂糖余额扣除 ' + (info.yuan * 100) + ' g（' + info.yuan + ' 元）：' + tail;
      this.showMemberConfirm = true;
    },

    confirmRedeemMember() {
      var self2 = this;
      var plan = this.memberPendingPlan;
      this.showMemberConfirm = false;
      if (!plan || this.memberBusy) return;
      this.memberBusy = plan;
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        this.memberBusy = '';
        this.log('网络模块不可用，无法兑换', '#FF6B61');
        return;
      }
      self2.bridgeModule.Fetch.fetch(MEMBER_REDEEM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookie: self2.userInfo.cookie, plan: plan }),
        timeout: 15,
        verifySSL: false
      }).then(function (res) {
        var r = null;
        try { r = res.json(); } catch (e) { try { r = JSON.parse(res.text()); } catch (e2) {} }
        self2.memberBusy = '';
        if (r && r.code === 1) {
          var d = r.data || {};
          self2.memberState = {
            plan: d.plan || plan,
            expire: parseInt(d.expire || 0, 10),
            active: true,
            money: typeof d.money === 'number' ? d.money : self2.memberState.money,
            queue: d.queue || []
          };
          if (typeof d.money !== 'undefined') self2.userInfo.money = d.money;
          self2.saveLoginSession();
          self2.log('会员开通成功：' + (r.msg || plan), '#3FD98B');
        } else {
          self2.log('兑换失败：' + ((r && r.msg) || '未知错误'), '#FF6B61');
          self2.fetchMemberStatus();
        }
      }).catch(function (e) {
        self2.memberBusy = '';
        self2.log('兑换请求异常: ' + (e && e.message ? e.message : e), '#FF6B61');
      });
    },

    async fetchUserInfo(retriedAfterRefresh) {
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.userInfo.cookie) return;

      this.log('正在获取用户信息...', '#8C9AB4');

      this.bridgeModule.Fetch.fetch(
        AUTH_GET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: this.userInfo.cookie }),
          timeout: 10,
          verifySSL: false
        }
      ).then(async res => {
        let result = null;
        try { result = res.json(); } catch(e) {
          try { result = JSON.parse(res.text()); } catch(e2) {}
        }

        this.log('用户接口返回: ' + JSON.stringify(result), '#8C9AB4');

        if (result && result.code === 1 && result.data) {
          let d = result.data;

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
          this.log('用户信息已更新: ' + this.userInfo.nick, '#3FD98B');
          this.loginRefreshLoading = false;
        } else if (result && result.code === 0) {
          // 凭证失效（新 API 返回"请登录"等）→ 用本地账号密码自动刷新
          if (retriedAfterRefresh) {
            // 已用新 cookie 重试过仍被拒：多为服务端抖动，保留登录态，交由下次验证
            this.loginRefreshLoading = false;
            this.log('登录态仍被服务器拒绝，已保留本地登录（可手动退出重试）', '#FFB74D');
            return;
          }

          const r = await this.refreshCookieBySavedLogin();
          this.loginRefreshLoading = false;
          if (r && r.ok) {
            this.fetchUserInfo(true);
            return;
          }

          if (r && r.reason === 'auth') {
            // 只有服务器明确拒绝凭证（账号或密码错误等）才自动退出登录
            this.log('登录凭证已被服务器拒绝（' + (r.msg || '账号或密码错误') + '），自动退出登录', '#FF6B61');
            this.executeLogout();
            return;
          }

          // 网络异常 / 无本地凭证 / 刷新进行中：不退出，保留登录态等待下次重试
          this.log('自动刷新登录未完成（网络问题或缺少本地凭证），保留登录状态', '#FFB74D');
        } else {
          this.loginRefreshLoading = false;
          this.log('获取用户信息失败', '#FFB74D');
        }
      }).catch(err => {
        this.loginRefreshLoading = false;
        this.log('用户信息请求异常: ' + err, '#FFB74D');
      });
    },

    /** 登录/退出后同步 chaty 登录账号：更新 chaty_ws_config 的 wsToken 并通知后台重连 */
    syncChatyLoginCookie() {
      try {
        if (!this.Dbase) return;
        var session = null;
        try { session = this.Dbase.read('sys_login_session'); } catch (e) {}
        var cookie = (session && session.cookie) ? String(session.cookie || '') : '';
        var cfg = null;
        try { cfg = this.Dbase.read('chaty_ws_config'); } catch (e) {}
        cfg = (cfg && typeof cfg === 'object') ? cfg : {};
        var newToken = cookie || cfg.transportMac || cfg.selfId || '';
        if (String(cfg.wsToken || '') === newToken) return;
        cfg.wsToken = newToken;
        cfg.sugarAuth = !!cookie;
        try { this.Dbase.write('chaty_ws_config', cfg); } catch (e) {}
        // 通知后台常驻 chaty 引擎重连（desktop 持有）
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.trigger === 'function') {
          $falcon.trigger('chaty_bg_command', {
            action: 'connect',
            data: { wsUrl: cfg.wsUrl || '', wsToken: newToken, force: true }
          });
        }
      } catch (e) {}
    },

    /** 确认退出登录 */
    executeLogout() {
      this.isLoggedIn = false;
      this.userInfo = {
        id: '', chaty_id: '', nick: '', avatar: '',
        money: 0, point: 0, power: 0,
        powerText: '普通用户', cookie: '', pw: ''
      };
      this.loginForm = { id: '', pw: '' };
      this.smsForm = { phone: '', code: '' };
      this.smsCooldown = 0;
      if (this.smsTimer) {
        clearInterval(this.smsTimer);
        this.smsTimer = null;
      }
      this.showLogoutModal = false;
      this.clearLoginSession();
      // ★ 退出后同步 chaty 登录账号（清除 cookie，回退本机身份）
      this.syncChatyLoginCookie();
      this.log('已退出登录', '#FFB74D');
    },

    copyCookieToClipboard() {
      if (!this.userInfo.cookie) {
        this.log('暂无登录凭证', '#FFB74D');
        return;
      }
      if (!this.Dbase) {
        this.log('数据库模块不可用', '#FF6B61');
        return;
      }
      try {
        let history = this.Dbase.read('tools_clipboard_history');
        if (!Array.isArray(history)) history = [];
        
        const cookieStr = String(this.userInfo.cookie);
        const idx = history.indexOf(cookieStr);
        if (idx >= 0) history.splice(idx, 1);
        history.unshift(cookieStr);
        
        if (history.length > 50) {
          history = history.slice(0, 50);
        }
        
        this.Dbase.write('tools_clipboard_history', history);
        this.log('Cookie 已复制到软键盘剪切板', '#3FD98B');
      } catch (e) {
        this.log('写入剪切板失败: ' + (e && e.message ? e.message : e), '#FF6B61');
      }
    },

    // ==========================================
    // 原有方法（保持不变）
    // ==========================================

    checkAll() {
      if (!this.bridgeReady) return;
      try {
        let status = this.shell.getSystemStatus();
        let screenStr = '未知';
        let rotationStr = '未知';
        try {
          let size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            let w = Number(size.width) || 0;
            let h = Number(size.height) || 0;
            let r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              let t = w; w = h; h = t;
            }
            screenStr = `${w} × ${h}`;
          }
          if (size && size.rotation !== undefined && size.rotation !== null && size.rotation !== '') {
            rotationStr = `${size.rotation}°`;
          }
        } catch(e) {}
        this.screenInfo = screenStr;
        this.screenRotation = rotationStr;

        try {
          let checkAdb = this.shell.exec(`ls ${this.adbFilePath}`);
          let out = (typeof checkAdb === 'object' ? checkAdb.output : checkAdb) || "";
          let fileExists = out.indexOf('No such file') === -1 && out.trim() !== '';
          this.adbState = !!this.adaptationConfigs.adbSkipPassword || fileExists;
          if (this.adbState && !fileExists) {
            try { this.shell.exec(`touch ${this.adbFilePath}`); } catch(syncErr) {}
          }
        } catch(e) {
          this.adbState = !!this.adaptationConfigs.adbSkipPassword;
        }

        if (status) {
          this.audioDriver = { ready: !!status.audioReady, name: status.audioName || '未加载' };
          this.videoDriver = { ready: !!status.videoReady, name: status.videoName || '未加载' };
        }
      } catch (e) {
        this.log('状态读取失败', '#FF6B61');
      }
    },

    selectNav(i) {
      this.activeNav = i;
      if (i === 2) {
        this.$nextTick(() => this.scrollLogToBottom());
      } else if (i === 3 && this.updateStep === 'idle') {
        this.checkUpdate();
      } else if (i === 4) {
        this.loadDbList();
      } else if (i === 8) {
        // 进赞助&权益页：重置充值状态 + 刷新余额（可能刚在别处登录）
        this.resetRechargeState();
        if (this.isLoggedIn && this.userInfo.cookie) this.fetchUserInfo();
      } else if (i === 9) {
        // 进会员页：拉实时会员状态 + 余额
        this.fetchMemberStatus();
      }
    },

    loadDbList() {
      if (!this.Dbase || typeof this.Dbase.list !== 'function') {
        this.log('数据库模块不可用', '#FF6B61');
        return;
      }
      try {
        let list = this.Dbase.list();
        if (Array.isArray(list)) {
          this.dbFiles = list.sort();
        }
      } catch(e) {
        this.log('读取数据库列表失败', '#FF6B61');
      }
    },

    confirmDeleteDb(dbName) {
      if (this.dbBulkRunning) return;
      this.dbToDelete = dbName;
      this.showDbDeleteModal = true;
    },

    // 聊天消息分片：
    //   chaty_msg_<type>_<id>__part_<n> / __meta
    //   rccws_msgs_<sessionId>_p<index> / _meta
    //   笔上QQ：ob_msg_*（热窗口）、ob_msgarc_*（归档页 / meta）、ob_read_*（已读游标），
    //   以及旧多账号时期的 acct_<qq>_ 前缀副本。
    // 全局同步游标 ob_msg_cursor 不动（删了会触发整段补拉）。
    isMessageShardKey(key) {
      var k = String(key == null ? '' : key);
      if (k.indexOf('acct_') === 0) {
        var rest = k.slice(5);
        var pos = rest.indexOf('_');
        if (pos > 0) k = rest.slice(pos + 1);
      }
      if (k === 'ob_msg_cursor') return false;
      if (k.indexOf('ob_msg_') === 0 ||
          k.indexOf('ob_msgarc_') === 0 ||
          k.indexOf('ob_read_') === 0) return true;
      if (k.indexOf('chaty_msg_') === 0) return true;
      if (k.indexOf('rccws_msgs_') === 0) return true;
      return false;
    },

    executeDeleteDb() {
      if (!this.Dbase || !this.dbToDelete) return;
      var name = this.dbToDelete;
      try {
        this.Dbase.remove(name);
        // 本地摘除即可：不再 list() 全量重排，避免大列表整页重渲染造成长延迟。
        var idx = this.dbFiles.indexOf(name);
        if (idx >= 0) this.dbFiles.splice(idx, 1);
        this.log('已删除数据库: ' + name, '#FFB74D');
        this.showDbDeleteModal = false;
        this.dbToDelete = '';
      } catch(e) {
        this.log('删除数据库失败', '#FF6B61');
      }
    },

    confirmBulkDelete(mode) {
      if (!this.Dbase || this.dbBulkRunning) return;
      var count = mode === 'all' ? this.dbFiles.length : this.msgShardCount;
      if (!count) {
        this.log(mode === 'all' ? '没有可删除的数据库' : '没有聊天分片可清理', '#FFB74D');
        return;
      }
      this.dbBulkMode = mode;
      this.showDbBulkModal = true;
    },

    executeBulkDelete() {
      if (!this.Dbase || this.dbBulkRunning) return;
      var mode = this.dbBulkMode;
      var self = this;
      var targets = mode === 'all'
        ? this.dbFiles.slice()
        : this.dbFiles.filter(function (k) { return self.isMessageShardKey(k); });
      if (!targets.length) {
        this.showDbBulkModal = false;
        this.log('没有可删除的数据库', '#FFB74D');
        return;
      }
      this.showDbBulkModal = false;
      this.dbBulkRunning = true;
      this.dbBulkProgress = '0/' + targets.length;

      var index = 0;
      var removed = [];
      var step = function () {
        // 分块执行，让出 JS 线程，避免一次删几百个时界面假死。
        var end = Math.min(index + 40, targets.length);
        for (; index < end; index++) {
          var key = targets[index];
          try {
            self.Dbase.remove(key);
            removed.push(key);
          } catch (e) {}
        }
        if (index < targets.length) {
          self.dbBulkProgress = index + '/' + targets.length;
          setTimeout(step, 16);
          return;
        }
        var removedMap = {};
        for (var r = 0; r < removed.length; r++) removedMap[removed[r]] = true;
        self.dbFiles = self.dbFiles.filter(function (k) { return !removedMap[k]; });
        self.dbBulkRunning = false;
        self.dbBulkProgress = '';
        self.dbBulkMode = '';
        if (mode === 'all') {
          self.log('已删除全部数据库: ' + removed.length + ' 个', '#FFB74D');
        } else {
          self.log('已清理聊天分片: ' + removed.length + ' 个', '#FFB74D');
        }
      };
      step();
    },

    loadAdaptationConfigs() {
      if (!this.Dbase) return;
      try {
        let configs = this.Dbase.read('sys_adaptation_configs');
        let oldP5 = this.Dbase.read('sys_p5_video');
        if (oldP5 !== undefined && oldP5 !== null) {
          if (!configs || typeof configs !== 'object') configs = {};
          configs.p5VideoCoords = !!oldP5;
          this.Dbase.write('sys_adaptation_configs', configs);
          this.Dbase.write('sys_p5_video', null);
        }
        if (configs && typeof configs === 'object') {
          this.adaptationConfigs = Object.assign({}, this.adaptationConfigs, configs);
        }
        // ★ v2.0.33 一次性迁移：双键截屏默认关闭——旧版默认 true，任何一次写其他
        //   开关都会把整对象固化落盘，存量设备需归 false 重回"未开启"语义；
        //   用户此后显式打开则 migrated 已置位，永不再动
        if (!this.adaptationConfigs.dualkeyShotMigrated) {
          this.adaptationConfigs.dualkeyShot = false;
          this.adaptationConfigs.dualkeyShotMigrated = true;
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        let v = this.adaptationConfigs.desktopLyricOffsetSeconds;
        if (v === undefined || v === null || v === '') {
          this.adaptationConfigs.desktopLyricOffsetSeconds = -1.1;
        } else if (typeof v !== 'number') {
          let n = parseFloat(String(v));
          this.adaptationConfigs.desktopLyricOffsetSeconds = isNaN(n) ? -1.1 : n;
        }

        let secret = this.adaptationConfigs.desktopEntrySecret;
        this.adaptationConfigs.desktopEntrySecret = this.normalizeDesktopEntrySecret(secret, '1999');

        this.adaptationConfigs.pageTestSecretEnabled = !!this.adaptationConfigs.pageTestSecretEnabled;
        this.adaptationConfigs.disableSystemWhitelist = !!this.adaptationConfigs.disableSystemWhitelist;
        this.adaptationConfigs.adbSkipPassword = !!this.adaptationConfigs.adbSkipPassword;
        this.adaptationConfigs.developerPageUnlocked = !!this.adaptationConfigs.developerPageUnlocked;
        this.adaptationConfigs.useDesktopImageBackground = !!this.adaptationConfigs.useDesktopImageBackground;
        this.adaptationConfigs.desktopBackgroundImagePath = String(this.adaptationConfigs.desktopBackgroundImagePath || '').replace(/^file:\/\//, '');
        this.adaptationConfigs.hidePasswordChangeEntry = !!this.adaptationConfigs.hidePasswordChangeEntry;
      } catch(e) {}
    },

    selectDesktopBackgroundImage() {
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (!falcon || typeof falcon.navTo !== 'function' || typeof falcon.on !== 'function' || typeof falcon.off !== 'function') return;
      if (this._selectingDesktopBgImage) return;

      var self = this;
      this._selectingDesktopBgImage = true;
      try {
        falcon.navTo('tools_gallery', { from: 'tools_settings' });
        var handler = function(e) {
          self._selectingDesktopBgImage = false;
          try { falcon.off('tools_gallery', handler); } catch(err) {}

          var p = '';
          if (e && typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          p = String(p || '').replace(/^file:\/\//, '');
          if (!p) return;

          self.adaptationConfigs.desktopBackgroundImagePath = p;
          if (self.Dbase) {
            try { self.Dbase.write('sys_adaptation_configs', self.adaptationConfigs); } catch(writeErr) {}
          }
          self.log('桌面背景图片已设置', '#3FD98B');
        };
        falcon.on('tools_gallery', handler);
      } catch(e) {
        this._selectingDesktopBgImage = false;
      }
    },

    toggleDualkeyShot() {
      this.adaptationConfigs.dualkeyShot = !this.adaptationConfigs.dualkeyShot;
      if (this.Dbase) {
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      }
      var on = !!this.adaptationConfigs.dualkeyShot;
      try {
        if (on) dualkeyStart(this.shell);
        else dualkeyStop(this.shell);
      } catch (e2) {}
      this.log('双键截屏已' + (on ? '开启' : '关闭'), on ? '#3FD98B' : '#FFB74D');
    },

    toggleAdaptationConfig(key, label) {
      if (!this.adaptationConfigs.hasOwnProperty(key)) return;
      this.adaptationConfigs[key] = !this.adaptationConfigs[key];
      if (this.Dbase) {
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      }
      this.log(label + '已' + (this.adaptationConfigs[key] ? '开启' : '关闭'), '#3FD98B');
    },

    toggleHidePasswordChangeEntry() {
      this.adaptationConfigs.hidePasswordChangeEntry = !this.adaptationConfigs.hidePasswordChangeEntry;
      if (this.Dbase) {
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      }
      this.searchSecretRepeatCount = 0;
      this.lastSearchSecretInput = '';
      this.log(
        this.adaptationConfigs.hidePasswordChangeEntry
          ? '密码修改入口已隐藏，可在搜索框重复输入密码两次恢复显示'
          : '密码修改入口已显示',
        this.adaptationConfigs.hidePasswordChangeEntry ? '#FFB74D' : '#3FD98B'
      );
    },


    tryRevealHiddenPasswordEntry(rawInput) {
      let raw = String(rawInput || '').trim();
      if (!this.adaptationConfigs.hidePasswordChangeEntry) {
        this.searchSecretRepeatCount = 0;
        this.lastSearchSecretInput = raw;
        return;
      }

      let secret = String(this.adaptationConfigs.desktopEntrySecret || '1999').trim();
      if (!raw || raw !== secret) {
        this.searchSecretRepeatCount = 0;
        this.lastSearchSecretInput = raw;
        return;
      }

      if (this.lastSearchSecretInput === raw) {
        this.searchSecretRepeatCount += 1;
      } else {
        this.lastSearchSecretInput = raw;
        this.searchSecretRepeatCount = 1;
      }

      if (this.searchSecretRepeatCount >= 2) {
        this.adaptationConfigs.hidePasswordChangeEntry = false;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.searchSecretRepeatCount = 0;
        this.lastSearchSecretInput = '';
        this.log('密码修改入口已重新显示', '#3FD98B');
      }
    },

    loadBtStartupQuality() {
      if (!this.Dbase) return;
      try {
        let saved = this.Dbase.read('sys_bt_quality_startup');
        if (saved === undefined || saved === null || saved === '') {
          this.btStartupQuality = null;
          return;
        }
        let level = parseInt(saved, 10);
        this.btStartupQuality = isNaN(level) || level < 0 ? null : level;
      } catch(e) {}
    },

    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    rebuildSkipLoginSh() {
      if (!this.shell) return;

      let lines = [];

      if (this.adaptationConfigs.disableSystemWhitelist) {
        lines.push('mount --bind /userdisk/myhosts /etc/hosts');
      }

      if (this.adbState) {
        lines.push(`touch ${this.adbFilePath}`);
      }

      if (typeof this.btStartupQuality === 'number' && this.btStartupQuality >= 0) {
        lines.push('mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom');
        lines.push('umount /usr/bin/bluealsa 2>/dev/null');
        lines.push('cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null');
        lines.push('chmod 755 /data/local/bluealsa_custom/bluealsa_orig');
        lines.push(`printf "%s\\n%s\\n" "#!/bin/sh" "exec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=${this.btStartupQuality}" > /data/local/bluealsa_custom/bluealsa_proxy`);
        lines.push('chmod 755 /data/local/bluealsa_custom/bluealsa_proxy');
        lines.push('mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa');
        lines.push('killall -9 bluealsa bluealsa_orig 2>/dev/null');
      }

      if (lines.length === 0) {
        try {
          this.shell.exec(`sh -c 'rm -f /userdisk/skip_re/skip_login.sh'`);
        } catch(e) {}
        return;
      }

      let escapedLines = lines.map(line => this.escapeShellDoubleQuoted(line));

      this.shell.exec(`sh -c 'mkdir -p /userdisk/skip_re && echo "${escapedLines[0]}" > /userdisk/skip_re/skip_login.sh'`);

      for (let i = 1; i < escapedLines.length; i++) {
        this.shell.exec(`sh -c 'echo "${escapedLines[i]}" >> /userdisk/skip_re/skip_login.sh'`);
      }

      this.shell.exec(`sh -c 'chmod +x /userdisk/skip_re/skip_login.sh'`);
    },

    toggleDisableSystemWhitelist() {
      if (!this.shell) {
        this.log('Shell 不可用，无法执行该操作', '#FF6B61');
        return;
      }

      let nextState = !this.adaptationConfigs.disableSystemWhitelist;
      this.adaptationConfigs.disableSystemWhitelist = nextState;

      try {
        if (nextState) {
          this.log('正在应用 Hosts 覆盖规则...', '#9DF2DA');

          this.shell.exec(
            `sh -c 'cp /etc/hosts /userdisk/myhosts; ` +
              `grep -q "api-overmind.youdao.com" /userdisk/myhosts || echo "127.0.0.1 api-overmind.youdao.com" >> /userdisk/myhosts; ` +
              `mount --bind /userdisk/myhosts /etc/hosts'`
          );

          this.rebuildSkipLoginSh();
          this.log('禁用系统软件白名单已开启', '#3FD98B');
        } else {
          this.log('正在恢复 Hosts...', '#9DF2DA');
          try {
            this.shell.exec(`sh -c 'umount /etc/hosts || umount -l /etc/hosts'`);
          } catch(e) {}
          this.rebuildSkipLoginSh();
          this.log('禁用系统软件白名单已关闭', '#FFB74D');
        }

        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
      } catch (e) {
        this.adaptationConfigs.disableSystemWhitelist = !nextState;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(err) {}
        }
        this.log('执行失败: ' + (e && e.message ? e.message : e), '#FF6B61');
      }
    },

    toggleAdb() {
      if (!this.bridgeReady || !this.shell) return;
      let nextState = !this.adbState;
      this.adbState = nextState;
      this.adaptationConfigs.adbSkipPassword = nextState;

      try {
        if (nextState) {
          this.shell.exec(`touch ${this.adbFilePath}`);
          this.rebuildSkipLoginSh();
          this.log('ADB 跳过密码已开启', '#3FD98B');
        } else {
          this.shell.exec(`rm -f ${this.adbFilePath}`);
          this.rebuildSkipLoginSh();
          this.log('ADB 跳过密码已关闭', '#FFB74D');
        }
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(writeErr) {}
        }
      } catch (e) {
        this.adbState = !nextState;
        this.adaptationConfigs.adbSkipPassword = this.adbState;
        this.log('执行失败: ' + (e && e.message ? e.message : e), '#FF6B61');
      }

      setTimeout(() => this.checkAll(), 300);
    },

    isNewerVersion(latest, current) {
      let a = latest.replace(/[^\d.]/g, '').split('.');
      let b = current.replace(/[^\d.]/g, '').split('.');
      let len = Math.max(a.length, b.length);
      for (let i = 0; i < len; i++) {
        let numA = parseInt(a[i] || 0, 10);
        let numB = parseInt(b[i] || 0, 10);
        if (numA > numB) return true;
        if (numA < numB) return false;
      }
      return false;
    },

    async checkUpdate() {
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        this.log('Fetch 模块不可用，无法检查更新', '#FF6B61');
        return;
      }
      this.updateStep = 'checking';
      this.log('正在获取版本信息...', '#9DF2DA');

      try {
        const res = await this.bridgeModule.Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 });
        if (res && res.ok) {
          let jsonStr = res.body || res.data;
          if (!jsonStr && typeof res.text === 'function') jsonStr = await res.text();
          let json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
          let latestVer = json ? (isCvi ? json.version_cvi : (isRka ? json.version_rka : json.version)) : null;
          if (json && latestVer) {
            this.latestVersion = latestVer;
            if (this.isNewerVersion(this.latestVersion, this.currentVersion)) {
              this.updateStep = 'found';
              this.log(`发现新版本: v${this.latestVersion}`, '#3FD98B');
            } else {
              this.updateStep = 'latest';
              this.log('当前已是最新版本', '#3FD98B');
            }
          }
        } else {
          this.updateStep = 'idle';
          this.log('获取版本号失败', '#FF6B61');
        }

        const logRes = await this.bridgeModule.Fetch.fetch(APP_VERSION_INFO_URL, { method: 'GET', timeout: 5000 });
        if (logRes && logRes.ok) {
          let text = logRes.body || logRes.data;
          if (!text && typeof logRes.text === 'function') text = await logRes.text();
          if (text) this.parseChangelog(text);
        }
      } catch (e) {
        this.updateStep = 'idle';
        this.log('网络请求异常: ' + e.message, '#FF6B61');
      }
    },

    parseChangelog(text) {
      if (!text || typeof text !== 'string') return;
      let blocks = [];
      let lines = text.split(/\r?\n/);
      let currentBlock = null;
      for (let i = 0; i < lines.length; i++) {
        let line = lines[i].trim();
        if (!line) continue;
        if (line.match(/^#\s*v/i)) {
          if (currentBlock) blocks.push(currentBlock);
          currentBlock = { version: line.replace(/^#\s*/, ''), lines: [] };
        } else {
          if (!currentBlock) currentBlock = { version: '更新内容', lines: [] };
          currentBlock.lines.push(line);
        }
      }
      if (currentBlock) blocks.push(currentBlock);
      this.changelogList = blocks;
    },

    startDownload() {
      if (!this.shell) return;
      const fileName = isCvi ? `cvi_v${this.latestVersion}.amr` : (isRka ? `rka_v${this.latestVersion}.amr` : `loli_v${this.latestVersion}.amr`);
      const downloadUrl = createAppDownloadUrl(fileName);
      this.downloadSavedPath = `/userdisk/Favorite/${fileName}`;
      this.updateStep = 'downloading';
      this.updateProgress = 0;
      this.log(`开始下载: ${fileName}`, '#9DF2DA');

      this.updateTimer = setInterval(() => {
        if (this.updateProgress < 95) this.updateProgress += 2;
      }, 100);

      if (this.bridgeModule && this.bridgeModule.Fetch && typeof this.bridgeModule.Fetch.downloadFile === 'function') {
        this.dlHandle = this.bridgeModule.Fetch.downloadFile(downloadUrl, this.downloadSavedPath, { timeout: 600 });
        this.startDlPoll(fileName);
        return;
      }

      this.startShellDownload(downloadUrl, fileName);
    },

    startInstall() {
      if (!this.shell) return;
      this.updateStep = 'installing';
      this.log('正在执行安装指令...', '#FFB74D');
      try {
        if (typeof this.shell.execAsync === 'function') {
          this.shell.execAsync(`miniapp_cli install "${this.downloadSavedPath}"`);
        } else {
          this.shell.exec(`miniapp_cli install "${this.downloadSavedPath}" > /dev/null 2>&1 &`);
        }
      } catch(e) {
        this.updateStep = 'ready';
        this.log('安装指令执行失败', '#FF6B61');
      }
    },
    startShellDownload(downloadUrl, fileName) {
      const cmd = `curl -k -L "${downloadUrl}" -o "${this.downloadSavedPath}"`;

      if (typeof this.shell.execAsync === 'function') {
        setTimeout(async () => {
          try {
            await this.shell.execAsync(`rm -f "${this.downloadSavedPath}"`);
            await this.shell.execAsync(cmd);
            const check = await this.shell.execAsync(`ls -l "${this.downloadSavedPath}"`);
            const out = (typeof check === 'object' ? check.output : check) || "";
            this.finishDownloadByCheck(out.indexOf(fileName) !== -1);
          } catch (e) {
            this.finishDownloadByCheck(false);
          }
        }, 0);
        return;
      }

      try { this.shell.exec(`rm -f "${this.downloadSavedPath}"`); } catch (e) {}
      try {
        const res = this.shell.exec(`sh -c 'curl -k -L "${this.escapeShellDoubleQuoted(downloadUrl)}" -o "${this.escapeShellDoubleQuoted(this.downloadSavedPath)}" >/dev/null 2>&1 & echo $!'`);
        const pid = ((typeof res === 'object' ? res.output : res) || '').trim();
        if (!pid) throw new Error('no pid');
        this.dlShellPid = pid;
        this.startShellDlPoll(fileName);
      } catch (e2) {
        this.finishDownloadByCheck(false);
      }
    },
    startDlPoll(fileName) {
      this.stopDlPoll();
      this.dlPollTimer = setInterval(() => {
        if (!this.dlHandle) {
          this.stopDlPoll();
          return;
        }
        let events = [];
        try {
          events = this.dlHandle.poll();
        } catch (e) {
          this.finishDownloadByCheck(false);
          return;
        }
        let done = false;
        let hasErr = false;
        for (let i = 0; i < events.length; i++) {
          const event = events[i];
          if (event.type === 'progress' && event.total > 0) {
            this.updateProgress = Math.round((event.downloaded / event.total) * 100);
          } else if (event.type === 'done') {
            done = true;
          } else if (event.type === 'error') {
            done = true;
            hasErr = true;
          }
        }
        if (this.dlHandle.isFinished()) done = true;
        if (!done) return;

        if (this.dlHandle) {
          try { this.dlHandle.destroy(); } catch (e2) {}
          this.dlHandle = null;
        }
        this.stopDlPoll();
        this.finishDownloadByCheck(!hasErr);
      }, 200);
    },
    startShellDlPoll(fileName) {
      this.stopDlPoll();
      this._dlPollBusy = false;
      this.dlPollTimer = setInterval(async () => {
        if (!this.dlShellPid) {
          this.stopDlPoll();
          return;
        }
        // exec 会 popen 后等子进程退出，下载期间每 500ms 冻结一次 JS 线程
        if (this._dlPollBusy) return;
        this._dlPollBusy = true;
        try {
          let running = '0';
          try {
            const check = await this.shellExecMaybeAsync(`sh -c "kill -0 ${this.dlShellPid} 2>/dev/null && echo 1 || echo 0"`);
            running = ((typeof check === 'object' ? check.output : check) || '').trim();
          } catch (e) {}
          if (running === '1') return;
          if (!this.dlPollTimer) return;

          let out = '';
          try {
            const check = await this.shellExecMaybeAsync(`ls -l "${this.downloadSavedPath}"`);
            out = (typeof check === 'object' ? check.output : check) || "";
          } catch (e2) {}
          this.stopDlPoll();
          this.finishDownloadByCheck(out.indexOf(fileName) !== -1);
        } finally {
          this._dlPollBusy = false;
        }
      }, 500);
    },
    shellExecMaybeAsync(cmd) {
      // 旧 .so 没有 execAsync，退回同步 exec，保证装机顺序无关
      if (this.shell && typeof this.shell.execAsync === 'function') {
        return this.shell.execAsync(cmd);
      }
      return Promise.resolve(this.shell.exec(cmd));
    },
    stopDlPoll() {
      if (this.dlPollTimer) clearInterval(this.dlPollTimer);
      this.dlPollTimer = null;
      this.dlShellPid = '';
    },
    killDlShellPid() {
      if (!this.shell || !this.dlShellPid) return;
      try {
        this.shell.exec(`sh -c "kill ${this.dlShellPid} >/dev/null 2>&1 || true"`);
      } catch (e) {}
      this.dlShellPid = '';
    },
    finishDownloadByCheck(ok) {
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = null;
      this.stopDlPoll();
      if (ok) {
        this.updateProgress = 100;
        this.updateStep = 'ready';
        this.log('下载完成，准备安装', '#3FD98B');
      } else {
        this.updateStep = 'found';
        this.log('文件下载失败或未找到', '#FF6B61');
      }
    },
    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    reloadDriver(type, title) {
      if (!this.bridgeReady) return;
      this.log(`执行 ${title} ...`, '#FFB74D');
      let res = this.shell.reloadDriver(type);
      setTimeout(() => {
        this.checkAll();
        this.log(`${title} 完成 (Code: ${res ? res.code : -1})`, res && res.code === 0 ? '#3FD98B' : '#FF6B61');
      }, 1500);
    },

    log(msg, color) {
      let now = new Date();
      let timeStr = String(now.getHours()).padStart(2, '0') + ':' +
                    String(now.getMinutes()).padStart(2, '0') + ':' +
                    String(now.getSeconds()).padStart(2, '0');
      this.logs.push({ msg, color: color || '#8C9AB4', time: timeStr });
      if (this.logs.length > 100) this.logs.splice(0, this.logs.length - 100);
      this.$nextTick(() => this.scrollLogToBottom());
    },

    formatSeconds(v) {
      let n = typeof v === 'number' ? v : parseFloat(String(v));
      if (isNaN(n)) n = -1.1;
      if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n)) + 's';
      return String(n) + 's';
    },

    normalizeDesktopEntrySecret(input, fallback) {
      let secret = String(input === undefined || input === null ? '' : input)
        .replace(/[^0-9]/g, '')
        .substring(0, 12);

      // 多位数字自动去除前导 0；单个 "0" 保持不变
      if (secret.length >= 2) {
        secret = secret.replace(/^0+/, '');
        if (!secret) secret = '0';
      }

      if (!secret && fallback !== undefined) return fallback;
      return secret;
    },

    async openKeyboard(mode) {
      let initText = '';
      if (mode === 'search') {
        initText = this.searchText;
      } else if (mode === 'loginId') {
        initText = this.loginForm.id;
      } else if (mode === 'loginPw') {
        initText = this.loginForm.pw;
      } else if (mode === 'smsPhone') {
        initText = this.smsForm.phone;
      } else if (mode === 'smsCode') {
        initText = this.smsForm.code;
      } else if (mode === 'desktopLyricOffset') {
        initText = String(this.adaptationConfigs.desktopLyricOffsetSeconds);
      } else if (mode === 'desktopEntrySecret') {
        initText = String(this.adaptationConfigs.desktopEntrySecret || '');
      } else if (mode === 'nickEdit') {
        initText = this.userInfo.nick || '';
      }

      const input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'search') {
        this.searchText = String(input || '').trim();
        this.log('搜索: ' + this.searchText, '#9DF2DA');
        var raw = String(this.searchText || '').trim();
        this.tryRevealHiddenPasswordEntry(raw);
        if (raw === '喵！' && !this.adaptationConfigs.developerPageUnlocked) {
          this.adaptationConfigs.developerPageUnlocked = true;
          if (this.Dbase) {
            try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
          }
          this.log('开发者页面已永久解锁', '#3FD98B');
        }
        if (this.activeNav === 1 && !this.developerUnlocked) {
          this.activeNav = 3;
        }
      } else if (mode === 'loginId') {
        this.loginForm.id = String(input || '').replace(/[^0-9]/g, '').substring(0, 11);
        this.loginError = '';
      } else if (mode === 'loginPw') {
        this.loginForm.pw = String(input || '');
        this.loginError = '';
      } else if (mode === 'smsPhone') {
        this.smsForm.phone = String(input || '').replace(/[^0-9]/g, '').substring(0, 11);
        this.loginError = '';
      } else if (mode === 'smsCode') {
        this.smsForm.code = String(input || '').replace(/[^0-9]/g, '').substring(0, 8);
        this.loginError = '';
      } else if (mode === 'desktopLyricOffset') {
        let raw = String(input || '').trim();
        let num = parseFloat(raw.replace(/[^0-9+\-\.]/g, ''));
        if (isNaN(num)) num = -1.1;
        if (num > 60) num = 60;
        if (num < -60) num = -60;
        this.adaptationConfigs.desktopLyricOffsetSeconds = num;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.log('桌面歌词时差同步值已设置为 ' + this.formatSeconds(num), '#3FD98B');
      } else if (mode === 'desktopEntrySecret') {
        let secret = this.normalizeDesktopEntrySecret(input, '1999');
        this.adaptationConfigs.desktopEntrySecret = secret;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.log('进入桌面暗号已设置为 ' + this.adaptationConfigs.desktopEntrySecret, '#3FD98B');
      } else if (mode === 'nickEdit') {
        let name = String(input || '').trim().substring(0, 16);
        if (!name) {
          this.log('昵称不能为空', '#FFB74D');
          return;
        }
        if (name === this.userInfo.nick) return;
        this.doRename(name);
      } else if (mode === 'rechargeAmount') {
        let raw = String(input || '').trim().replace(/[^0-9\.]/g, '');
        let num = parseFloat(raw);
        if (isNaN(num) || num < 0.01) {
          this.log('金额无效（最低 0.01 元）', '#FFB74D');
          return;
        }
        if (num > 1000) num = 1000;
        this.recharge.amount = Math.round(num * 100) / 100;
        this.log('充值金额已设置为 ' + this.recharge.amount + ' 元', '#3FD98B');
      }
    },

    scrollLogToBottom() {
      if (this.activeNav !== 2) return;
      let ref = this.$refs.mainScroller;
      let lastRow = this.$refs['logRow' + (this.logs.length - 1)];
      if (ref && lastRow) {
        let el = Array.isArray(lastRow) ? lastRow[0] : lastRow;
        try { ref.scrollToElement(el, { animated: true }); } catch (e) {}
      }
    },

    clearLogs() {
      this.logs = [];
    }
  }
};
</script>

<style scoped>
.root {
  width: 100%;
  height: 100%;
  flex-direction: row;
  background-color: #070B14; background-image: linear-gradient(160deg, #0A1224 0%, #0C2030 55%, #123A45 100%);
}

/* ===== 左侧导航栏 ===== */
.sidebar { width: 288px; height: 100%; }
.sidebar-content { padding: 18px; padding-right: 9px; }
.header-title { font-size: 25px; font-weight: bold; color: #E6EEFC; margin-bottom: 14px; letter-spacing: 1px;}
.search-bar { flex-direction: row; align-items: center; background-color: #1B2745; border-radius: 18px; padding: 9px 13px; margin-bottom: 14px; }
.search-icon { width: 14px; height: 14px; margin-right: 6px; }
.search-text { color: #8C9AB4; font-size: 13px; }

/* ===== 账号卡片（新增） ===== */
.account-card {
  background-color: #121A2E;
  border-radius: 18px;
  padding: 12px 14px;
  margin-bottom: 14px;
}
.account-card:active {
  background-color: #1B2745;
}
.account-row {
  flex-direction: row;
  align-items: center;
}
.account-avatar-placeholder {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  background-color: #0E5A4E;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
}
.avatar-placeholder-text {
  font-size: 15px;
  color: #CFF7EA;
  font-weight: bold;
}
.account-avatar {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  margin-right: 12px;
  object-fit: cover;
}
.account-info {
  flex: 1;
  justify-content: center;
}
.account-name {
  font-size: 14px;
  color: #E6EEFC;
  font-weight: 600;
}
.account-hint {
  font-size: 11px;
  color: #8C9AB4;
  margin-top: 2px;
}

/* ===== 右侧主面板 ===== */
.main-panel { flex: 1; height: 100%; }
.main-content { padding: 18px; padding-left: 9px; padding-bottom: 36px; }
.page { flex-direction: column; }
.section-title { font-size: 13px; color: #8C9AB4; margin-left: 13px; margin-bottom: 7px; margin-top: 9px; font-weight: bold; letter-spacing: 1px;}
.db-bulk-row { flex-direction: row; margin-left: 13px; margin-right: 13px; margin-bottom: 9px; }
.db-bulk-btn { flex: 1; background-color: #1B2745; border-radius: 18px; padding: 10px 0; margin-right: 10px; align-items: center; justify-content: center; }
.db-bulk-btn:active { opacity: 0.75; }
.db-bulk-danger { background-color: #4a1116; margin-right: 0; }
.db-bulk-txt { font-size: 12px; color: #9DF2DA; }
.db-bulk-txt-danger { color: #ffb3ba; }
.db-bulk-progress { font-size: 12px; color: #FFD9E6; margin-left: 13px; margin-bottom: 8px; }

/* ===== 通用卡片与列表项 ===== */
.card { background-color: #121A2E; border-radius: 22px; overflow: hidden; }
.item { flex-direction: row; align-items: center; padding: 14px 16px; }
.item:active { background-color: #1B2745; }
.item-disabled { opacity: 0.45; }
.item-disabled:active { background-color: #121A2E; }
.icon-box { width: 28px; height: 28px; border-radius: 10px; align-items: center; justify-content: center; margin-right: 14px; }
.icon-img { width: 16px; height: 16px; }
.item-body { flex: 1; justify-content: center; }
.item-title { font-size: 14px; color: #E6EEFC; font-weight: bold; letter-spacing: 1px;}
.item-subtitle { font-size: 11px; color: #8C9AB4; margin-top: 3px; font-weight: bold; letter-spacing: 1px;}
.divider { height: 1px; background-color: #1B2745; }
.arrow { font-size: 18px; color: #8C9AB4; margin-left: 9px; }
.status-text { font-size: 13px; color: #8C9AB4; }
.adapt-input-box {
  min-width: 70px;
  padding-left: 10px;
  padding-right: 10px;
  height: 28px;
  border-radius: 10px;
  background-color: #1B2745;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.08);
}
.adapt-input-text { font-size: 13px; color: #E6EEFC; }
.mini-dot { width: 7px; height: 7px; border-radius: 3.5px; margin-left: 9px; }
.badge { background-color: #0E5A4E; padding-top: 3px; padding-bottom: 3px; padding-left: 7px; padding-right: 7px; border-radius: 14px; }
.badge-text { font-size: 9px; color: #CFF7EA; font-weight: bold; }
.badge-orange { background-color: rgba(255, 149, 0, 0.2); padding-top: 3px; padding-bottom: 3px; padding-left: 7px; padding-right: 7px; border-radius: 14px; }
.badge-text-orange { font-size: 9px; color: #FFB74D; font-weight: bold; }

/* ===== 开关 Toggle ===== */
.toggle { width: 40px; height: 22px; border-radius: 14px; justify-content: center; padding: 2px; transition-property: background-color; transition-duration: 0.2s; }
.toggle-thumb { width: 18px; height: 18px; border-radius: 14px; background-color: #F7FAFF; transition-property: transform; transition-duration: 0.2s; }

/* ===== 日志列表 ===== */
.log-empty { padding: 27px; align-items: center; }
.log-empty-text { color: #8C9AB4; font-size: 13px; }
.log-item { flex-direction: row; align-items: center; padding: 11px 16px; }
.log-time { font-size: 11px; color: #8C9AB4; font-family: monospace; width: 58px; }
.log-dot { width: 5px; height: 5px; border-radius: 2.5px; margin-right: 9px; }
.log-msg { font-size: 13px; flex: 1; lines: 1; text-overflow: ellipsis; }

/* ===== 软件更新 ===== */
.update-header { align-items: center; }
.app-brand { font-size: 28px; font-weight: bold; color: #9DF2DA; margin-top: 54px; margin-bottom: 8px; letter-spacing: 1px;}
.app-version { font-size: 12px; color: #8C9AB4; margin-bottom: 62px; }
.update-status { padding-top: 8px; padding-bottom: 8px; padding-left: 18px; padding-right: 18px; background-color: #121A2E; border-radius: 18px; }
.status-txt { font-size: 13px; color: #8C9AB4; }
.update-btn { background-color: #1B2745; padding-top: 11px; padding-bottom: 11px; padding-left: 22px; padding-right: 22px; border-radius: 22px; align-items: center; justify-content: center; }
.update-btn:active { background-color: #2e2f33; }
.ready-btn { background-color: #0E5A4E; }
.ready-btn:active { background-color: #3d2b6e; }
.update-btn-txt { font-size: 12px; color: #E6EEFC; font-weight: bold; }
.update-progress-box { align-items: center; width: 260px; }
.progress-track { width: 260px; height: 6px; background-color: #1B2745; border-radius: 8px; margin-top: 10px; overflow: hidden; }
.progress-bar { height: 6px; background-color: #9DF2DA; }
.blink { opacity: 0.7; }
.log-version-title { font-size: 15px; font-weight: bold; color: #E6EEFC; margin-bottom: 8px; letter-spacing: 1px;}
.log-line { font-size: 13px; color: #8C9AB4; margin-bottom: 4px; line-height: 18px; }

/* ===== 弹窗 ===== */
.update-popup-overlay, .modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; }
.update-popup-card { width: 320px; background-color: #121A2E; border-radius: 28px; padding: 24px; align-items: center; }
.popup-title { color: #E6EEFC; font-size: 18px; font-weight: bold; margin-bottom: 12px; letter-spacing: 1px;}
.popup-desc { color: #8C9AB4; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 22px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #1B2745; color: #E6EEFC; margin-right: 10px; }
.btn-later:active { background-color: #2e2f33; }
.btn-now { background-color: #0E5A4E; color: #CFF7EA; margin-left: 10px; }
.btn-now:active { opacity: 0.8; }
.modal-select-card { width: 100%; border-radius: 18px; }

/* ===== 砂糖充值（赞助 & 权益页） ===== */
.recharge-card { padding: 14px 16px 16px; }
.re-page-hint {
  color: #8C9AB4;
  font-size: 12px;
  text-align: center;
  margin-bottom: 12px;
}
.re-amounts {
  flex-direction: row;
  justify-content: space-between;
  width: 100%;
  margin-bottom: 10px;
}
.re-amount {
  flex: 1;
  text-align: center;
  padding: 12px 0;
  margin-right: 8px;
  border-radius: 18px;
  background-color: #1B2745;
  color: #E6EEFC;
  font-size: 14px;
  font-weight: bold;
}
.re-amount-on { background-color: #0E5A4E; color: #CFF7EA; }
.re-types {
  flex-direction: row;
  justify-content: space-between;
  width: 100%;
  margin-bottom: 16px;
}
.re-type {
  flex: 1;
  text-align: center;
  padding: 10px 0;
  margin-right: 8px;
  border-radius: 18px;
  background-color: #1B2745;
  color: #8C9AB4;
  font-size: 14px;
}
.re-type-on { background-color: #1677ff; color: #F7FAFF; }
.re-cta { margin-top: 4px; }
.re-qr-zone { align-items: center; width: 100%; padding-top: 4px; }
.re-qr {
  width: 240px;
  height: 240px;
  background-color: #F7FAFF;
  border-radius: 14px;
  margin-bottom: 12px;
}
.re-money {
  color: #E6EEFC;
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 8px;
}
.re-qr-actions {
  flex-direction: row;
  justify-content: center;
  width: 100%;
  margin-top: 12px;
}
.re-mini-btn {
  color: #2BD4B0;
  font-size: 13px;
  padding: 8px 16px;
  margin-left: 6px;
  margin-right: 6px;
  border-radius: 18px;
  background-color: #1B2745;
}

/* ===== 登录页专属样式（新增） ===== */
.login-hero {
  align-items: center;
  padding-top: 20px;
  padding-bottom: 8px;
}
.login-logo-box {
  width: 52px;
  height: 52px;
  border-radius: 26px;
  background-color: #0E5A4E;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
}
.login-logo-text {
  font-size: 24px;
  color: #CFF7EA;
}
.login-brand {
  font-size: 20px;
  font-weight: bold;
  color: #E6EEFC;
  margin-bottom: 4px; letter-spacing: 1px;}
.login-slogan {
  font-size: 12px;
  color: #8C9AB4;
  margin-bottom: 8px;
}
.login-input-display {
  font-size: 14px;
  color: #8C9AB4;
  max-width: 200px;
  lines: 1;
  text-overflow: ellipsis;
}
.login-error {
  font-size: 12px;
  color: #FFD9E6;
  margin-top: 8px;
  margin-left: 16px;
}
.login-btn-item {
  padding: 13px 16px;
  align-items: center;
  justify-content: center;
  background-color: #0E5A4E;
  border-radius: 22px;
}
.login-btn-item:active {
  opacity: 0.8;
}
.login-btn-text {
  font-size: 15px;
  color: #CFF7EA;
  font-weight: 600;
}
.login-footer-hint {
  font-size: 11px;
  color: #8C9AB4;
  text-align: center;
  margin-top: 14px;
}
.login-register-hint {
  font-size: 11px;
  color: #9DF2DA;
  text-align: center;
  margin-top: 6px;
}
.profile-avatar-lg {
  width: 52px;
  height: 52px;
  border-radius: 26px;
  margin-bottom: 10px;
  object-fit: cover;
}
/* ===== 会员套餐（2.0.89）===== */
.mp-price {
  margin-left: 8px;
  font-size: 14px;
  color: #ffd24a;
}
.mp-desc {
  margin-top: 6px;
  font-size: 12px;
  color: #c7c9c8;
}
.mp-note {
  margin: 10px 4px 20px;
  font-size: 11px;
  color: #8C9AB4;
}
/* ===== 会员兑换（2.0.90）===== */
.mp-state {
  font-size: 13px;
  font-weight: bold;
}
.mp-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
.mp-k {
  font-size: 13px;
  color: #9aa0a6;
}
.mp-v {
  font-size: 13px;
  color: #E6EEFC;
}
.mp-buy-row {
  flex-direction: row;
  margin-top: 12px;
}
.mp-buy {
  flex: 1;
  height: 40px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
}
.mp-buy:active {
  opacity: 0.8;
}
.mp-buy-txt {
  font-size: 14px;
  color: #121A2E;
  font-weight: bold;
}

/* ===== Ztai 设置页 v2 ===== */
.sidebar { background-color: rgba(8, 12, 22, 0.55); border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.header-title { color: #F4FBFF; font-size: 23px; letter-spacing: 2px; }
.search-bar { background-color: rgba(18, 26, 46, 0.92); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 14px; }
.section-title { color: #9DF2DA; font-size: 11px; letter-spacing: 2px; }
.card { border-radius: 18px; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); background-color: #121A2E; background-image: linear-gradient(150deg, #121A2E 0%, #16203A 100%); }
.item { padding-top: 12px; padding-bottom: 12px; }
.item:active { background-color: rgba(157, 242, 218, 0.06); }
.item-title { color: #E6EEFC; }
.item-subtitle { color: #8C9AB4; }
.divider { background-color: rgba(157, 242, 218, 0.07); }
.app-brand { font-size: 32px; letter-spacing: 3px; }

/* ===== 正太云图标 ===== */
.avatar-placeholder-img { width: 36px; height: 36px; border-radius: 12px; }
.login-logo-img { width: 72px; height: 72px; border-radius: 22px; }
</style>
