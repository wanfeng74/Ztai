<template>
  <div class="app" ref="appRoot">
    <!-- ★★ 坐标单位经验（v1.20.6 真机读数定案，涉及内嵌播放器/任何 native 矩形时必读）：
         本机三套单位互不相等——① CSS 样式空间：视口宽 = 设计宽 936；
         ② 物理屏：getScreenSize 的 960×266，native player.play() 的矩形吃这套；
         ③ getComponentRect 实测值：0.95×物理（= css×912/936），既不是 css 也不是物理！
         换算一律走「右栏 .dt-right CSS 恒 280」比例尺（见 embedUnitCalib）：
         mPerCss = erw/280 ≈ 0.974；cssVw = vw/mPerCss ≈ 936；physPerCss = sw/cssVw ≈ 1.026；
         实测值 ÷mPerCss 折回 css，喂 native 的矩形 ×physPerCss；实测保留 1 位小数（floor 引入 0.3% 误差）。
         另：native 播放矩形在 video-player 挂载瞬间定死，栏宽必须在弹窗打开时预量（scheduleEmbedRectMeasure）。 -->
    <!-- ★ 内嵌播放器 native 视频面：X7 平台只通过“页面根持有的 hole”暴露 KMS 视频面，
         弹窗/scroller 内嵌的 hole 无法穿透页面根渲染层、且会被不透明弹窗遮罩盖住（历史验证结论）。
         因此按详情弹窗左半屏(.dt-left)的屏幕矩形在页面根挂固定定位 hole，让视频面透出弹窗遮罩之上。 -->
    <!-- ★ hole：播放时挂载在视频矩形。穿透区域在该平台卸载后不重绘（遗留透明黑区），
         由关闭后的列表子树整体重挂（contentEpoch）以新绘制内容覆盖。 -->
    <hole v-if="embeddedVideo" class="bili-embed-video-hole" :style="embeddedHoleStyle"></hole>
    <!-- 启动动画罩子 -->
    <div v-if="showCover" class="startup-cover" :style="{ opacity: coverOpacity }">
      <image class="startup-icon" :src="require('../../res/desktop/bili5.png')" :style="{ transform: 'scale(' + iconScale + ')' }"></image>
    </div>
    
    <div class="rail" :key="'rail' + contentEpoch">
      <div class="rail-sp"></div>

      <!-- Home -->
      <div class="nav-item" @click="goNav('home')" @tap="goNav('home')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/home.png')" :style="{ opacity: isNavActive('home') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/home_chose.png')" :style="{ opacity: isNavActive('home') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('home') ? 0 : 1 }">首页</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('home') ? 1 : 0 }">首页</text>
        </div>
      </div>

      <!-- Search -->
      <div class="nav-item" @click="goNav('search')" @tap="goNav('search')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/search.png')" :style="{ opacity: isNavActive('search') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/search_chose.png')" :style="{ opacity: isNavActive('search') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('search') ? 0 : 1 }">搜索</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('search') ? 1 : 0 }">搜索</text>
        </div>
      </div>

      <!-- Local (More) —— 会员分级：简化版（Lite/Plus）隐藏 -->
      <div class="nav-item" v-if="memberFull" @click="goNav('local')" @tap="goNav('local')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/more.png')" :style="{ opacity: isNavActive('local') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/more_chose.png')" :style="{ opacity: isNavActive('local') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('local') ? 0 : 1 }">收藏</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('local') ? 1 : 0 }">收藏</text>
        </div>
      </div>

      <!-- Mine —— 会员分级：简化版（Lite/Plus）隐藏（B 站登录归完整页） -->
      <div class="nav-item" v-if="memberFull" @click="goNav('mine')" @tap="goNav('mine')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/mine.png')" :style="{ opacity: isNavActive('mine') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/mine_chose.png')" :style="{ opacity: isNavActive('mine') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('mine') ? 0 : 1 }">我的</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('mine') ? 1 : 0 }">我的</text>
        </div>
      </div>

      <div class="rail-sp"></div>
    </div>

    <div class="main" :key="'main' + contentEpoch">
      <!-- ===== Ztai v2 品牌条 ===== -->
      <div class="zt-brandbar">
        <text class="zt-brand">Ztai</text>
        <div class="zt-brand-sp"></div>
        <text class="zt-brand-page">哔哩</text>
      </div>
      <!-- 搜索落地页：超宽屏一行搜索条 + 历史卡 -->
      <scroller v-if="tab === 'search_landing'" class="scroll">
        <div class="s-bar">
          <div class="s-input-box" @click="openKeyboardForSearch" @tap="openKeyboardForSearch">
            <text class="s-input-txt" :style="keyword ? { color: '#E6EEFC' } : {}">{{ keyword || '点击输入搜索内容...' }}</text>
          </div>
          <div v-for="stp in searchTypes" :key="stp.k" class="s-type-btn" :style="stbs(stp.k)" @click="setSearchType(stp.k)" @tap="setSearchType(stp.k)">
            <text class="s-type-txt" :style="stfs(stp.k)">{{ stp.t }}</text>
          </div>
          <div class="s-go-btn" @click="onSearchBtnClick" @tap="onSearchBtnClick">
            <text class="s-go-txt">搜索</text>
          </div>
        </div>
        <div class="s-history" v-if="searchHistory.length > 0">
          <div class="sh-head">
            <text class="sh-title">搜索历史</text>
            <text class="sh-clear" @click="clearSearchHistory" @tap="clearSearchHistory">清空</text>
          </div>
          <div class="sh-list">
            <div class="sh-tag" v-for="(item, idx) in searchHistory" :key="idx" @click="onHistoryClick(idx)" @tap="onHistoryClick(idx)">
              <text class="sh-tag-txt">{{ item }}</text>
            </div>
          </div>
        </div>
      </scroller>

      <!-- 我的：左列身份卡 + 右列菜单卡，吃满超宽屏 -->
      <scroller v-else-if="tab === 'mine'" class="scroll">
        <div class="mine-cols">
          <div class="mine-left">
            <div v-if="!isLoggedIn" class="mine-card">
              <text class="mine-title">Bilibili 登录</text>
              <div v-if="qrLoading" class="mine-qr-zone"><text class="empty-txt">...</text></div>
              <div v-else-if="qrBase64" class="mine-qr-zone">
                <image class="mine-qr-img" :src="qrBase64" resize="contain" mode="aspectFit"></image>
                <text class="mine-qr-st" :style="{ color: qrStatusColor }">{{ qrStatusText }}</text>
              </div>
              <div v-else class="mine-qr-zone"><text class="empty-txt">{{ qrError || '点击生成二维码' }}</text></div>
              <div v-if="debugInfo" class="dbg"><text class="dbg-t">{{ debugInfo }}</text></div>
              <div class="mine-btn mine-btn-primary" @click="generateQrCode" @tap="generateQrCode">
                <text class="mine-btn-txt mine-btn-txt-dark">{{ qrBase64 ? '刷新二维码' : '生成二维码' }}</text>
              </div>
            </div>
            <div v-else class="mine-card mine-user-card">
              <image class="mine-user-avatar" :src="userInfo.face || 'https://i0.hdslb.com/bfs/face/member/noface.jpg'" resize="cover" mode="aspectFill"></image>
              <text class="mine-user-name">{{ userInfo.uname || 'User' }}</text>
              <text class="mine-user-uid">UID: {{ userInfo.mid || '-' }} · Lv: {{ userInfo.level || 0 }}</text>
            </div>
          </div>
          <div class="mine-right">
            <div v-if="!isLoggedIn" class="mine-card mine-hint-card">
              <text class="mine-hint-txt">扫码登录后可用：</text>
              <text class="mine-hint-txt">历史记录 · 我的收藏 · 我的动态</text>
            </div>
            <div v-else class="mine-card">
              <div v-if="debugInfo" class="dbg"><text class="dbg-t">{{ debugInfo }}</text></div>
              <div class="mine-menu-item" @click="goHistory" @tap="goHistory">
                <text class="mine-menu-txt">历史记录</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item" @click="goFav" @tap="goFav">
                <text class="mine-menu-txt">我的收藏</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item" @click="goFeed" @tap="goFeed">
                <text class="mine-menu-txt">我的动态</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item" @click="testUserInfo" @tap="testUserInfo">
                <text class="mine-menu-txt">验证登录状态</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item mine-menu-danger" @click="doLogout" @tap="doLogout">
                <text class="mine-menu-txt mine-menu-txt-danger">退出登录</text>
                <text class="mine-menu-arrow">></text>
              </div>
            </div>
          </div>
        </div>
      </scroller>

      <!-- 本地收藏：标题区随内容滚动（矮屏不吃固定高度），网格全宽 -->
      <scroller v-else-if="tab === 'local'" class="scroll" :scroll-top="healScrollTop" @scroll="onListScroll">
        <div class="title-area">
          <div class="title-texts">
            <text class="page-title">{{ pageTitle }}</text>
            <text v-if="pageSub" class="title-sub">{{ pageSub }}</text>
          </div>
          <div class="title-spacer"></div>
          <div v-if="isSelContext()" class="pill-ghost" @click="toggleSelManually" @tap="toggleSelManually"><text class="pill-ghost-txt">{{ selMode ? '退出多选' : '多选' }}</text></div>
          <div class="seg-group">
            <div v-for="sg in localSegs" :key="sg.k" class="seg" :style="segPill(localSubTab === sg.k)" @click="setLocalSubTab(sg.k)" @tap="setLocalSubTab(sg.k)">
              <text class="seg-txt" :style="segPillTxt(localSubTab === sg.k)">{{ sg.t }}</text>
            </div>
          </div>
        </div>
        <div v-if="selMode && isSelContext()" class="act-row">
          <div class="act-chip" @click="selPickAll" @tap="selPickAll"><text class="act-chip-txt" :style="{ color: '#9DF2DA' }">全选</text></div>
          <div class="act-chip" @click="selClearAll" @tap="selClearAll"><text class="act-chip-txt" :style="{ color: '#9DF2DA' }">清空</text></div>
          <div class="act-chip" @click="openSetPicker" @tap="openSetPicker"><text class="act-chip-txt" :style="{ color: '#FFD24A' }">加入集合({{ selCount }})</text></div>
          <div class="act-chip" @click="exitSelMode" @tap="exitSelMode"><text class="act-chip-txt" :style="{ color: '#8C9AB4' }">完成</text></div>
        </div>
        <div v-if="localSubTab === 'fav_collections'" class="fav-col-list">
          <div v-for="(col, ci) in favCollections" :key="ci" class="fav-col-item" @click="openSavedCollection(col)" @tap="openSavedCollection(col)">
            <image v-if="col.cover" class="fav-col-cover" :src="col.cover" resize="cover" mode="aspectFill"></image>
            <div v-else class="fav-col-cover fav-col-placeholder"><text class="fav-col-ph-txt">合集</text></div>
            <div class="fav-col-meta">
              <text class="fav-col-title">{{ col.season_title || '未命名合集' }}</text>
              <text class="fav-col-sub">共 {{ col.ep_count || 0 }} 集</text>
            </div>
            <text class="fav-col-del" @click.stop="removeSavedCollection(col)" @tap.stop="removeSavedCollection(col)">删除</text>
          </div>
          <div v-if="!favCollections.length" class="empty"><text class="empty-txt">{{ tipText }}</text></div>
        </div>

        <div v-else-if="localSubTab === 'local_sets'" class="fav-col-list">
          <div v-for="(s, si) in localSets" :key="si" class="fav-col-item" @click="openLocalSet(s)" @tap="openLocalSet(s)">
            <image v-if="s.cover" class="fav-col-cover" :src="s.cover" resize="cover" mode="aspectFill"></image>
            <div v-else class="fav-col-cover fav-col-placeholder"><text class="fav-col-ph-txt">集合</text></div>
            <div class="fav-col-meta">
              <text class="fav-col-title">{{ s.name || '未命名集合' }}</text>
              <text class="fav-col-sub">共 {{ (s.items && s.items.length) || 0 }} 个 · 点进可连播</text>
            </div>
            <text class="fav-col-del" @click.stop="removeLocalSet(s)" @tap.stop="removeLocalSet(s)">删除</text>
          </div>
          <div v-if="!localSets.length" class="empty"><text class="empty-txt">暂无集合，点上方「多选」勾选视频即可创建</text></div>
        </div>

        <div v-else class="fav-vid-grid">
          <div v-for="(row, ri) in localVideoRows" :key="'l' + ri + '-' + contentEpoch" class="vrow">
            <div v-for="(v, ci) in row" :key="ci" class="vc" :style="cardBoxStyle(ci, v)" @click="onCardClick(v)" @tap="onCardClick(v)">
              <div class="vi-box" :style="videoImgStyle">
                <image v-if="v.is_local && v.localCover" class="vi" :src="v.localCover" resize="cover" mode="aspectFill"></image>
                <image v-else-if="!v.is_local && getBiliCoverUrl(v, 'list')" class="vi" :src="getBiliCoverUrl(v, 'list')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'list')"></image>
                <div v-else class="vi vi-placeholder"><text class="vi-placeholder-txt">暂无封面</text></div>
                <div class="vi-shadow"></div>
                <div class="vi-stats">
                  <div class="vi-stat-item">
                    <image class="vi-stat-icon" :src="require('../../res/bilis/watch_count.png')" resize="contain" mode="aspectFit"></image>
                    <text class="vi-stat-txt">{{ v.is_local ? '本地' : formatPlay(v) }}</text>
                  </div>
                  <div v-if="!v.is_local && v.danmaku" class="vi-stat-item">
                    <image class="vi-stat-icon" :src="require('../../res/bilis/comment_count.png')" resize="contain" mode="aspectFit"></image>
                    <text class="vi-stat-txt">{{ formatNum(v.danmaku) }}</text>
                  </div>
                </div>
              </div>
              <div class="vb">
                <text class="vt">{{ selTitle(v) }}</text>
                <text class="va">{{ v.author || '' }}</text>
              </div>
            </div>
            <div v-for="pi in (gridCols - row.length)" :key="'p' + pi" class="vc vph" :style="cardBoxStyle(row.length - 1 + pi)"></div>
          </div>
          <div v-if="!videos.length" class="empty"><text class="empty-txt">{{ tipText }}</text></div>
        </div>
      </scroller>

      <!-- 通用视频流：热门/推荐/动态/搜索结果/UP空间/番剧/合集/收藏夹/历史/分P -->
      <scroller
        v-else
        ref="mainScroll"
        class="scroll"
        scrollToBegin="false"
        loadmoreoffset="240"
        :scroll-top="healScrollTop"
        @scroll="onListScroll"
        @loadmore="onMainLoadMore"
      >
        <!-- 标题区随内容滚动：矮屏（266-280px）下滚动区保持满高 -->
        <div class="title-area">
          <image v-if="tab === 'up_space' && currentUp" class="title-face" :src="currentUp.face" resize="cover" mode="aspectFill"></image>
          <div class="title-texts">
            <text class="page-title">{{ pageTitle }}</text>
            <text v-if="pageSub" class="title-sub">{{ pageSub }}</text>
          </div>
          <div class="title-spacer"></div>
          <div v-if="isHomeTab" class="seg-group">
            <div v-for="sg in homeSegs" :key="sg.k" class="seg" :style="segPill(tab === sg.k)" @click="goHomeSeg(sg.k)" @tap="goHomeSeg(sg.k)">
              <text class="seg-txt" :style="segPillTxt(tab === sg.k)">{{ sg.t }}</text>
            </div>
          </div>
          <div v-if="showHeaderBack" class="pill-ghost" @click="onHeaderBack" @tap="onHeaderBack"><text class="pill-ghost-txt">返回</text></div>
          <div v-if="isSelContext()" class="pill-ghost" @click="toggleSelManually" @tap="toggleSelManually"><text class="pill-ghost-txt">{{ selMode ? '退出多选' : '多选' }}</text></div>
        </div>

        <div v-if="selMode && isSelContext()" class="act-row">
          <div class="act-chip" @click="selPickAll" @tap="selPickAll"><text class="act-chip-txt" :style="{ color: '#9DF2DA' }">全选</text></div>
          <div class="act-chip" @click="selClearAll" @tap="selClearAll"><text class="act-chip-txt" :style="{ color: '#9DF2DA' }">清空</text></div>
          <div v-if="tab !== 'local_set'" class="act-chip" @click="openSetPicker" @tap="openSetPicker"><text class="act-chip-txt" :style="{ color: '#FFD24A' }">加入集合({{ selCount }})</text></div>
          <div v-if="tab === 'local_set'" class="act-chip" @click="removeSelFromLocalSet" @tap="removeSelFromLocalSet"><text class="act-chip-txt" :style="{ color: '#FFD9E6' }">移除所选({{ selCount }})</text></div>
          <div class="act-chip" @click="exitSelMode" @tap="exitSelMode"><text class="act-chip-txt" :style="{ color: '#8C9AB4' }">完成</text></div>
        </div>

        <div v-if="(tab === 'collection' && currentCollection) || tab === 'up_space' || (tab === 'local_set' && currentLocalSet) || (tab === 'pages' && currentPages.length > 1)" class="act-row">
          <div v-if="tab === 'collection'" class="act-chip" @click="toggleCollectionFav" @tap="toggleCollectionFav">
            <text class="act-chip-txt" :style="{ color: collectionFaved ? '#FFD24A' : '#9DF2DA' }">{{ collectionFaved ? '★ 已收藏' : '☆ 收藏合集' }}</text>
          </div>
          <div class="act-chip" @click="toggleCollectionAutoPlay" @tap="toggleCollectionAutoPlay">
            <text class="act-chip-txt" :style="{ color: autoPlayOn ? '#9DF2DA' : '#8C9AB4' }">{{ autoPlayOn ? ('连播·' + (autoPlayMode === 'random' ? '随机' : '顺序')) : '连续播放' }}</text>
          </div>
          <div v-if="autoPlayOn" class="act-chip" @click="setAutoPlayMode('seq')" @tap="setAutoPlayMode('seq')">
            <text class="act-chip-txt" :style="{ color: autoPlayMode === 'seq' ? '#9DF2DA' : '#8C9AB4' }">顺序</text>
          </div>
          <div v-if="autoPlayOn" class="act-chip" @click="setAutoPlayMode('random')" @tap="setAutoPlayMode('random')">
            <text class="act-chip-txt" :style="{ color: autoPlayMode === 'random' ? '#9DF2DA' : '#8C9AB4' }">随机</text>
          </div>
          <div class="act-chip" @click="listenCollectionBackground" @tap="listenCollectionBackground">
            <text class="act-chip-txt" :style="{ color: isCollectionBackgroundActive() ? '#FFD24A' : '#9DF2DA' }">{{ isCollectionBackgroundActive() ? '后台听中' : (tab === 'pages' ? '后台听分P' : '后台听合集') }}</text>
          </div>
        </div>

        <div v-if="tab !== 'pages' && videos.length === 0" class="empty">
          <text class="empty-txt">{{ tipText }}</text>
        </div>

        <!-- 分P列表 -->
        <div v-if="tab === 'pages'" class="pages-list">
          <div v-for="(p, pi) in currentPages" :key="pi" class="pg-item" @click="playBiliVideoAt(pi)" @tap="playBiliVideoAt(pi)">
            <text class="pg-idx">P{{ p.page }}</text>
            <text class="pg-title">{{ p.title }}</text>
            <text class="pg-dur">{{ formatDuration(p.duration) }}</text>
          </div>
          <div v-if="!currentPages.length" class="empty">
            <text class="empty-txt">{{ tipText }}</text>
          </div>
        </div>

        <div v-if="tab !== 'pages'" v-for="(row, ri) in videoRows" :key="'r' + ri + '-' + contentEpoch" class="vrow">
          <div v-for="(v, ci) in row" :key="ci" class="vc" :style="cardBoxStyle(ci, v)" @click="onCardClick(v)" @tap="onCardClick(v)">
            <image v-if="v.is_user && getBiliCoverUrl(v, 'user')" class="vi-user" :src="getBiliCoverUrl(v, 'user')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'user')"></image>
            <div v-else-if="v.is_user" class="vi-user vi-placeholder"><text class="vi-placeholder-txt">暂无头像</text></div>
            <div v-else class="vi-box" :style="videoImgStyle">
              <image v-if="v.is_local" class="vi" :src="v.localCover" resize="cover" mode="aspectFill"></image>
              <image v-if="!v.is_local && getBiliCoverUrl(v, 'list')" class="vi" :src="getBiliCoverUrl(v, 'list')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'list')"></image>
              <div v-else-if="!v.is_local" class="vi vi-placeholder"><text class="vi-placeholder-txt">暂无封面</text></div>
              <div class="vi-shadow"></div>
              <div class="vi-stats">
                <div class="vi-stat-item">
                  <image class="vi-stat-icon" :src="require('../../res/bilis/watch_count.png')" resize="contain" mode="aspectFit"></image>
                  <text class="vi-stat-txt">{{ v.is_local ? '本地' : formatPlay(v) }}</text>
                </div>
                <div v-if="!v.is_local && v.danmaku" class="vi-stat-item">
                  <image class="vi-stat-icon" :src="require('../../res/bilis/comment_count.png')" resize="contain" mode="aspectFit"></image>
                  <text class="vi-stat-txt">{{ formatNum(v.danmaku) }}</text>
                </div>
              </div>
            </div>
            <div class="vb">
              <text class="vt">{{ selTitle(v) }}</text>
              <text class="va">{{ v.author || '' }}</text>
            </div>
          </div>
          <div v-for="pi in (gridCols - row.length)" :key="'p' + pi" class="vc vph" :style="cardBoxStyle(row.length - 1 + pi)"></div>
        </div>

        <div v-if="tab !== 'pages' && bottomLoadText" class="loadmore-bar" @click="onMainLoadMore" @tap="onMainLoadMore">
          <text class="loadmore-txt">{{ bottomLoadText }}</text>
        </div>
      </scroller>
    </div>

    <!-- 视频详情弹窗（全屏：左列信息+按钮，右列滚动评论区） -->
    <div v-if="showModal" class="ov" @click="eatEvent" @tap="eatEvent">
      <div class="pn pn-full">
        <div ref="dtLeft" class="dt-left" :class="{ 'dt-left-embed': !!embeddedVideo }">
          <!-- ★ 内嵌播放器已提至页面根层（见根层 <video-player>，与 .ov 弹窗平级），此处仅保留占位以维持左半屏布局 -->
          <div v-if="embeddedVideo" class="dt-cover-wrap" :style="detailCoverStyle"></div>
          <div v-else class="dt-cover-wrap" :style="detailCoverStyle" @click="onDetailCoverActivate" @tap="onDetailCoverActivate">
            <image v-if="detailCoverUrl" :key="detailCoverUrl" class="dt-cover-image" :style="detailCoverStyle" :src="detailCoverUrl" resize="contain" mode="aspectFit" @load="onDetailCoverLoad" @error="onDetailCoverError"></image>
            <div v-else class="dt-cover-image cover-placeholder" :style="detailCoverStyle"><text class="cover-placeholder-txt">暂无封面</text></div>
            <div v-if="detailCoverUrl && !detailCoverLoaded" class="dt-cover-pending" :style="detailCoverStyle"><text class="dt-cover-pending-txt">封面加载中</text></div>
            <div class="bili-cover-play">
              <image class="bili-cover-play-image" :src="require('../../res/bilis/bili_tv_play.png')" resize="contain" mode="aspectFit"></image>
            </div>
          </div>
        </div>
        <div ref="dtRight" class="dt-right" :style="{ display: biliFullscreen ? 'none' : 'flex' }">
          <div class="dt-tabs">
            <div class="dt-tab" :class="{ 'dt-tab-active': detailTab === 'detail' }" @click="onDetailTabClick('detail')" @tap="onDetailTabClick('detail')"><text class="dt-tab-txt" :style="{ color: detailTab === 'detail' ? '#9DF2DA' : '#8C9AB4' }">详情</text></div>
            <div class="dt-tab" :class="{ 'dt-tab-active': detailTab === 'comments' }" @click="onDetailTabClick('comments')" @tap="onDetailTabClick('comments')"><text class="dt-tab-txt" :style="{ color: detailTab === 'comments' ? '#9DF2DA' : '#8C9AB4' }">评论</text></div>
            <div class="dt-close" @click="closeVideoModal" @tap="closeVideoModal"><text class="dt-close-txt">关闭</text></div>
          </div>
          <div v-if="detailTab === 'detail'" class="dt-detail">
            <scroller class="dt-detail-scroll" scroll-direction="vertical">
              <div v-if="hasVideoOwner" class="dt-owner-row">
                <div class="dt-owner-identity" @click="onVideoOwnerClick" @tap="onVideoOwnerClick">
                  <image v-if="videoOwnerFaceUrl" class="dt-owner-avatar" :src="videoOwnerFaceUrl" resize="cover" mode="aspectFill" @error="onVideoOwnerAvatarError"></image>
                  <div v-else class="dt-owner-avatar dt-owner-avatar-placeholder"><text class="dt-owner-avatar-txt">{{ videoOwnerInitial }}</text></div>
                  <text class="dt-owner-name">{{ videoOwnerName }}</text>
                </div>
                <div v-if="isLoggedIn && videoOwnerMid" class="dt-follow-btn" :class="{ 'dt-follow-btn-active': videoFollowed }" @click="actionFollow" @tap="actionFollow">
                  <text class="dt-follow-btn-txt">{{ actionLocks.follow ? '处理中' : (videoFollowed ? '已关注' : '关注') }}</text>
                </div>
              </div>
              <text class="p-title p-title-l">{{ currentVideo.title }}</text>
              <text class="p-meta p-meta-s">{{ currentVideo.author }} · {{ currentVideo.bvid }} · {{ formatNum(currentVideo.play) }}</text>
              <!-- 播放=点封面；UP主=点头像行；关闭=右上角胶囊（功能重复已删） -->
              <!-- 互动一排：点赞 投币 三连 收藏（未登录/本地/番剧整排隐藏） -->
              <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="p-act">
                <div class="p-btns">
                  <div class="pb pb-g" @click="actionLike" @tap="actionLike"><text class="pb-t">{{ videoLikeLoading ? '处理中' : (videoLiked ? '取消赞' : '点赞') }}</text></div>
                  <div class="pb pb-g" @click="actionCoin" @tap="actionCoin"><text class="pb-t">{{ actionLocks.coin ? '处理中' : '投币' }}</text></div>
                  <div class="pb pb-g" @click="actionTriple" @tap="actionTriple"><text class="pb-t">{{ actionLocks.triple ? '处理中' : '三连' }}</text></div>
                  <div class="pb pb-g" @click="actionFavorite" @tap="actionFavorite"><text class="pb-t">{{ actionLocks.favorite ? '处理中' : '收藏' }}</text></div>
                </div>
                <!-- ★ 已有数量行：与上方四列同 flex 几何对位，数字在气泡下面不进气泡（保持气泡整齐）；
                     三连无独立计数留空占位，两行列宽一致数字才居中对齐 -->
                <div class="p-cnts">
                  <div class="pc"><text class="pc-t">{{ videoStat.like ? formatNum(videoStat.like) : '' }}</text></div>
                  <div class="pc"><text class="pc-t">{{ videoStat.coin ? formatNum(videoStat.coin) : '' }}</text></div>
                  <div class="pc"><text class="pc-t"></text></div>
                  <div class="pc"><text class="pc-t">{{ videoStat.favorite ? formatNum(videoStat.favorite) : '' }}</text></div>
                </div>
              </div>
              <!-- 内容操作：合集 分P 后台 下载/删除 -->
              <div class="p-btns" style="margin-top: 4px;">
                <div v-if="!currentVideo.is_local && currentVideo.bvid" class="pb pb-b" @click="onCollectionBtnClick" @tap="onCollectionBtnClick"><text class="pb-t pb-t-on">合集</text></div>
                <div class="pb pb-g" @click="onBackgroundListenClick" @tap="onBackgroundListenClick"><text class="pb-t">{{ backgroundListenButtonText() }}</text></div>
                <div v-if="!currentVideo.is_local" class="pb pb-b" @click="onDownloadClick" @tap="onDownloadClick"><text class="pb-t pb-t-on">下载</text></div>
                <div v-if="currentVideo.is_local" class="pb pb-r" @click="onDeleteLocal" @tap="onDeleteLocal"><text class="pb-t pb-t-danger">删除</text></div>
              </div>
              <div v-if="videoUrl" class="p-url"><text class="p-url-t">{{ sanitizeUrl(videoUrl) }}</text></div>

              <!-- ★ 分集列表（1.21.39）：多P视频内联展示在操作面板下方/推荐上方，
                   点条目直接切P（播放中=播放器内换源，未播=从该P起播），不再跳独立页 -->
              <div v-if="detailPages.length > 1" class="dt-rel-head"><text class="dt-rel-head-txt">分集列表（{{ detailPages.length }}P）</text></div>
              <div v-if="detailPages.length > 1" class="dt-pg-acts">
                <div class="act-chip" @click="toggleCollectionAutoPlay" @tap="toggleCollectionAutoPlay">
                  <text class="act-chip-txt" :style="{ color: autoPlayOn ? '#9DF2DA' : '#8C9AB4' }">{{ autoPlayOn ? ('连播·' + (autoPlayMode === 'random' ? '随机' : '顺序')) : '连续播放' }}</text>
                </div>
                <div v-if="autoPlayOn" class="act-chip" @click="setAutoPlayMode('seq')" @tap="setAutoPlayMode('seq')">
                  <text class="act-chip-txt" :style="{ color: autoPlayMode === 'seq' ? '#9DF2DA' : '#8C9AB4' }">顺序</text>
                </div>
                <div v-if="autoPlayOn" class="act-chip" @click="setAutoPlayMode('random')" @tap="setAutoPlayMode('random')">
                  <text class="act-chip-txt" :style="{ color: autoPlayMode === 'random' ? '#9DF2DA' : '#8C9AB4' }">随机</text>
                </div>
                <div class="act-chip" @click="listenCollectionBackground" @tap="listenCollectionBackground">
                  <text class="act-chip-txt" :style="{ color: isCollectionBackgroundActive() ? '#FFD24A' : '#9DF2DA' }">{{ isCollectionBackgroundActive() ? '后台听中' : '后台听' }}</text>
                </div>
              </div>
              <div v-if="detailPagesLoading && detailPages.length === 0" class="dt-rel-tip"><text class="dt-rel-tip-txt">分集加载中...</text></div>
              <div v-for="(pg, pidx) in detailPages" v-if="detailPages.length > 1" :key="'dpg' + pidx" class="dt-page-item" @click="onDetailPageClick(pidx)" @tap="onDetailPageClick(pidx)">
                <text class="dt-page-idx" :style="{ color: pidx === detailActivePageIndex() ? '#9DF2DA' : '#8C9AB4' }">P{{ pidx + 1 }}</text>
                <text class="dt-page-title" :style="{ color: pidx === detailActivePageIndex() ? '#9DF2DA' : '#e8eaed' }">{{ pg.title }}</text>
                <text class="dt-page-dur">{{ formatDuration(pg.duration) }}</text>
              </div>

              <div class="dt-rel-head"><text class="dt-rel-head-txt">推荐视频</text><div class="dt-rel-auto" @click="toggleRelAutoNext" @tap="toggleRelAutoNext"><text class="dt-rel-auto-txt" :style="{ color: relAutoNextOn ? '#9DF2DA' : '#8C9AB4' }">{{ relAutoNextOn ? '连播·开' : '连播·关' }}</text></div></div>
              <div v-if="detailRelatedLoading" class="dt-rel-tip"><text class="dt-rel-tip-txt">推荐加载中...</text></div>
              <div v-for="r in detailRelated" :key="r.bvid || r.aid" class="dt-rel-item" @click="onRelatedCardClick(r)" @tap="onRelatedCardClick(r)">
                <image class="dt-rel-cover" :src="getBiliCoverUrl(r, 'cover')" resize="cover" mode="aspectFill" @error="onBiliCoverError(r, 'cover')"></image>
                <div class="dt-rel-info">
                  <text class="dt-rel-title">{{ r.title }}</text>
                  <text class="dt-rel-meta">{{ r.author }} · {{ formatNum(r.play) }}</text>
                </div>
              </div>
              <div v-if="!detailRelatedLoading && detailRelated && !detailRelated.length" class="dt-rel-tip"><text class="dt-rel-tip-txt">暂无推荐</text></div>
            </scroller>
          </div>
          <div v-else class="dt-comment-col">
            <div class="cm-head">
              <text class="cm-head-title">评论</text>
              <div class="cm-mode cm-mode-a" :style="commentsMode === 3 ? modeActiveStyle() : {}" @click="switchCommentsMode(3)" @tap="switchCommentsMode(3)">
                <text class="cm-mode-txt" :style="commentsMode === 3 ? { color: '#9DF2DA' } : {}">热度</text>
              </div>
              <div class="cm-mode" :style="commentsMode === 2 ? modeActiveStyle() : {}" @click="switchCommentsMode(2)" @tap="switchCommentsMode(2)">
                <text class="cm-mode-txt" :style="commentsMode === 2 ? { color: '#9DF2DA' } : {}">最新</text>
              </div>
            </div>
            <div v-if="commentsMsg" class="cm-tip">
              <text class="cm-tip-txt">{{ commentsMsg }}{{ commentsLoading ? '（加载中，数据就绪后自动显示）' : '' }}</text>
            </div>
          <scroller v-if="!commentsLoading || comments.length || commentsTop.length" class="cm-scroll" scroll-direction="vertical">
            <div v-for="c in commentsTop" :key="'t' + (c.rpid || c.__idx)" class="cm-item">
              <div class="cm-row">
                <image class="cm-avatar" :src="c.avatar"></image>
                <div class="cm-body">
                  <div class="cm-meta">
                    <text class="cm-uname cm-uname-top">【置顶】{{ c.uname }}</text>
                    <text class="cm-time">{{ c.timeText }}</text>
                  </div>
                  <text class="cm-msg">{{ c.message }}</text>
                  <div v-if="c.pictures && c.pictures.length" class="cm-pictures">
                    <image v-for="pic in c.pictures" class="cm-picture" :src="getCommentImageUrl(pic.url, 'thumb')" resize="contain" mode="aspectFit" @click="openCommentImage(pic.url, 'click')" @tap="openCommentImage(pic.url, 'tap')" @touchstart="onCommentImageTouch('down', pic.url, $event)" @touchmove="onCommentImageTouch('move', pic.url, $event)" @touchend="onCommentImageTouch('up', pic.url, $event)" @touchcancel="onCommentImageTouch('cancel', pic.url, $event)"></image>
                  </div>
                  <div class="cm-sub">
                    <text class="cm-like" @click="likeComment(c)" @tap="likeComment(c)">赞 {{ c.likeText }}</text>
                  </div>
                </div>
              </div>
            </div>
            <div v-for="c in comments" :key="'c' + (c.rpid || c.__idx)" class="cm-item">
              <div class="cm-row">
                <image class="cm-avatar" :src="c.avatar"></image>
                <div class="cm-body">
                  <div class="cm-meta">
                    <text class="cm-uname">{{ c.uname }}</text>
                    <text class="cm-time">{{ c.timeText }}</text>
                  </div>
                  <text class="cm-msg">{{ c.message }}</text>
                  <div v-if="c.pictures && c.pictures.length" class="cm-pictures">
                    <image v-for="pic in c.pictures" class="cm-picture" :src="getCommentImageUrl(pic.url, 'thumb')" resize="cover" mode="aspectFill" @click="openCommentImage(pic.url, 'click')" @tap="openCommentImage(pic.url, 'tap')" @touchstart="onCommentImageTouch('down', pic.url, $event)" @touchmove="onCommentImageTouch('move', pic.url, $event)" @touchend="onCommentImageTouch('up', pic.url, $event)" @touchcancel="onCommentImageTouch('cancel', pic.url, $event)"></image>
                  </div>
                  <div class="cm-sub">
                    <text class="cm-like" @click="likeComment(c)" @tap="likeComment(c)">赞 {{ c.likeText }}</text>
                    <text v-if="c.rcount > 0" class="cm-rcount">{{ c.rcount }} 回复</text>
                  </div>
                  <div v-if="c.replies && c.replies.length" class="cm-children">
                    <div v-for="r in c.replies" :key="'r' + (r.rpid || r.__idx)" class="cm-child">
                      <text class="cm-child-txt">{{ r.uname }}：{{ r.message }}</text>
                      <text class="cm-child-like" @click="likeComment(r)" @tap="likeComment(r)">赞 {{ r.likeText }}</text>
                      <div v-if="r.pictures && r.pictures.length" class="cm-child-pictures">
                        <image v-for="pic in r.pictures" class="cm-child-picture" :src="getCommentImageUrl(pic.url, 'thumb')" resize="contain" mode="aspectFit" @click="openCommentImage(pic.url, 'click')" @tap="openCommentImage(pic.url, 'tap')" @touchstart="onCommentImageTouch('down', pic.url, $event)" @touchmove="onCommentImageTouch('move', pic.url, $event)" @touchend="onCommentImageTouch('up', pic.url, $event)" @touchcancel="onCommentImageTouch('cancel', pic.url, $event)"></image>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="commentsLoading" class="cm-foot">
              <text class="cm-foot-txt">加载中...</text>
            </div>
            <div v-else-if="!comments.length && !commentsTop.length && !commentsEnd" class="cm-foot">
              <text class="cm-foot-txt">上拉加载更多评论</text>
            </div>
            <div v-else-if="!commentsEnd" class="cm-foot cm-more" @click="loadComments(false)" @tap="loadComments(false)">
              <text class="cm-foot-txt cm-more-txt">加载更多</text>
            </div>
            <div v-else-if="comments.length > 0 || commentsTop.length > 0" class="cm-foot">
              <text class="cm-foot-txt">已显示全部评论</text>
            </div>
          </scroller>
          </div>
        </div>
      </div>
    </div>

    <!-- ★ 内嵌播放器（页面根层，与 .ov 弹窗平级）：X7 上组件根的内联 z-index 不参与页面根层叠，
         因此用页面根直接子元素的 shell（zIndex 11000 > root hole 10000 > 弹窗 9999）把整个 video-player
         组件抬到视频面/弹窗遮罩之上，控制栏即可见；shell 尺寸 = embeddedVideoRect（左半屏），
         配合根层 root hole（10000）透出 native 视频面。 -->
    <div v-if="embeddedVideo" class="bili-embed-shell" :style="embedShellStyle">
      <video-player ref="videoPlayer" :load-options="embeddedVideo" embedded :inline-rect="embeddedVideoInlineRect" :render-hole="false" @video-state="onEmbeddedVideoState" />
    </div>

    <!-- ★ 内嵌弹幕层（页面根直接子元素，zIndex 11500 > shell 11000 > root hole 10000 > 弹窗 9999）：
         X7 上 video-player 组件内部子树会被 .ov 遮罩盖住（控制栏因此才搬到页面根层），
         弹幕同样必须在此渲染；渲染数据由 video.vue 弹幕引擎计算，经 $refs 每 33ms 同步。 -->
    <div v-if="embeddedVideo && !bCtrlState.errorPopup" class="bili-embed-danmaku" :style="biliDanmakuLayerStyle">
      <text
        v-for="dm in biliDanmakuItems"
        :key="dm._id"
        class="bili-embed-danmaku-item"
        :style="{
          top: dm._top + 'px',
          left: dm._left + 'px',
          color: dm.color || '#F7FAFF',
          fontSize: dm._fontSize + 'px',
          opacity: dm._opacity
        }"
      >{{ dm.text }}</text>
    </div>

    <!-- ★ 内嵌播放器控制栏（页面根直接子元素，zIndex 12000 > root hole 10000 > 弹窗 9999）：
         X7 上组件根内联 z-index 不参与页面根层叠，控制栏若留在 video.vue 组件内会被 .ov 遮罩盖住，
         因此整个控制栏 UI 提到页面根层渲染；状态通过 video-player 的 @video-state 事件同步。
         ★ errorPopup 时整层（含 .bili-ctrl-tap 点击层）让路：video.vue 自己的报错弹窗在 shell
         （z11000）内部，若本层（z12000，点击层铺满视频区）还压着就永远看不见点不着——报错窗
         必须露出在最上（弹幕层 z11500 同理一并让路）。 -->
    <div v-if="embeddedVideo && !bCtrlState.errorPopup" class="bili-embed-ctrl" :style="biliCtrlBarStyle">
      <!-- 点击层：切换控制栏显隐；触摸事件转发给 video-player 双指缩放引擎（changedTouches
           挂 event 本体，转发原样透传；手势后的补发 click 由 shouldSuppressHostTap 守卫吞掉） -->
      <div class="bili-ctrl-tap" @click="toggleBiliControls" @tap="toggleBiliControls"
           @touchstart="biliPlayerTouchStart" @touchmove="biliPlayerTouchMove"
           @touchend="biliPlayerTouchEnd" @touchcancel="biliPlayerTouchCancel"></div>
      <!-- 顶部控制栏 -->
      <div class="bili-ctrl-top" v-if="bCtrlShow">
        <text class="bili-ctrl-title" v-if="currentVideo && (bCtrlState.videoTitle || currentVideo.title)">{{ bCtrlState.videoTitle || (currentVideo && currentVideo.title) }}</text>
        <div class="bili-ctrl-top-right">
          <div class="bili-ctrl-jump-btns">
            <div class="bili-ctrl-jump-btn" @click="biliJump(-600)"><text class="bili-ctrl-jump-text">-10m</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(-60)"><text class="bili-ctrl-jump-text">-1m</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(-10)"><text class="bili-ctrl-jump-text">-10s</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(10)"><text class="bili-ctrl-jump-text">+10s</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(60)"><text class="bili-ctrl-jump-text">+1m</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(600)"><text class="bili-ctrl-jump-text">+10m</text></div>
          </div>
          <div class="bili-ctrl-action" v-if="bCtrlState.videoPages && bCtrlState.videoPages.length > 1" @click="biliTogglePagePicker">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlShowPagePicker ? '#9DF2DA' : '#F7FAFF' }">P{{ bCtrlState.currentPageIndex + 1 }}</text>
          </div>
          <div class="bili-ctrl-action" @click="biliToggleLoop">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlState.isLooping ? '#9DF2DA' : '#F7FAFF' }">循环</text>
          </div>
          <div class="bili-ctrl-action" @click="biliToggleNight">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlState.isDarkMode ? '#9DF2DA' : '#F7FAFF' }">夜间</text>
          </div>
          <div class="bili-ctrl-action" @click="biliCycleRate">
            <text class="bili-ctrl-action-text" :style="{ color: '#F7FAFF' }">{{ bCtrlState.playbackRateLabel }}</text>
          </div>
        </div>
      </div>
      <!-- 底部控制栏：左=播放+弹幕，中=进度，右=旋转+全屏 -->
      <div class="bili-ctrl-bottom" v-if="bCtrlShow">
        <div class="bili-ctrl-bottom-left">
          <div class="bili-ctrl-play" @click="biliTogglePlay">
            <image class="bili-ctrl-play-img" v-if="bCtrlState.isPlaying" :src="biliPlayIconPause" resize="contain" />
            <image class="bili-ctrl-play-img" v-else :src="biliPlayIconPlay" resize="contain" />
          </div>
          <div class="bili-ctrl-danmaku-btn" v-if="bCtrlState.hasDanmaku" @click="biliToggleDanmaku">
            <text class="bili-ctrl-danmaku-text" :style="{ color: bCtrlState.danmakuOn ? '#9DF2DA' : '#F7FAFF' }">弹</text>
          </div>
        </div>
        <text class="bili-ctrl-time">{{ biliFormatTime(bCtrlState.currentDisplayTime) }}</text>
        <seekbar class="bili-ctrl-seekbar" :min="0" :max="bCtrlState.totalDuration" :value="bCtrlState.currentDisplayTime"
          active-color="#9DF2DA" background-color="#1B2745"
          :track-size="4" :handle-size="18" handle-color="#9DF2DA"
          @changing="biliSeekChanging" @change="biliSeekChange" />
        <text class="bili-ctrl-time">{{ biliFormatTime(bCtrlState.totalDuration) }}</text>
        <div class="bili-ctrl-bottom-right">
          <div class="bili-ctrl-action" @click="biliToggleRotation">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlState.rotationEnabled ? '#9DF2DA' : '#F7FAFF' }">旋转</text>
          </div>
          <div class="bili-ctrl-action" @click="biliToggleFullscreen">
            <text class="bili-ctrl-action-text" :style="{ color: biliFullscreen ? '#9DF2DA' : '#F7FAFF' }">全屏</text>
          </div>
        </div>
      </div>
      <!-- 分P选择弹窗（页面根层，避免被 .ov 遮罩盖住） -->
      <div class="bili-ctrl-pagepicker" v-if="bCtrlShowPagePicker && bCtrlState.videoPages && bCtrlState.videoPages.length > 0" @click="biliTogglePagePicker">
        <div class="bili-ctrl-pagepicker-box" @click.stop="eatEvent">
          <text class="bili-ctrl-pagepicker-title">选择分P</text>
          <scroller class="bili-ctrl-pagepicker-scroll" show-scrollbar="true">
            <div
              v-for="(pg, pidx) in bCtrlState.videoPages"
              :key="pidx"
              class="bili-ctrl-pagepicker-item"
              :class="pidx === bCtrlState.currentPageIndex ? 'bili-ctrl-pagepicker-item-active' : ''"
              @click="biliSwitchToPage(pidx)"
            >
              <text class="bili-ctrl-pagepicker-item-text">P{{ pg.page || (pidx + 1) }}: {{ pg.title || '未命名' }}</text>
            </div>
          </scroller>
          <div class="bili-ctrl-pagepicker-close" @click="biliTogglePagePicker">
            <text class="bili-ctrl-pagepicker-close-text">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- ★ 内嵌播放器加载层（页面根，zIndex 12500）：video.vue 组件内部子树会被 .ov 弹窗
         遮罩盖住（X7 组件根内联 z-index 不参与页面根层叠），加载符号必须在页面根渲染，
         否则就藏在详情卡片下面、关了卡片才看到残留。 -->
    <div v-if="embeddedVideo && bCtrlState.loading && !bCtrlState.errorPopup" class="bili-embed-loading" :style="biliLoadingLayerStyle">
      <div class="bili-embed-loading-box">
        <div class="bili-embed-spinner"></div>
        <text class="bili-embed-loading-txt">加载中...</text>
      </div>
    </div>

    <!-- ★ 内嵌播放器报错层（页面根，zIndex 12600）：同上，报错窗口必须抬到详情卡片之上。
         带「关闭」直接退详情——治「视频失败后左边整块黑屏、没有任何可点的 UI」。 -->
    <div v-if="embeddedVideo && bCtrlState.errorPopup" class="bili-embed-error" :style="biliErrorLayerStyle">
      <div class="bili-embed-error-box">
        <text class="bili-embed-error-title">视频播放失败</text>
        <scroller class="bili-embed-error-scroll" scroll-direction="vertical">
          <text class="bili-embed-error-txt">{{ bCtrlState.errorPopupText || '播放出错，请稍后重试' }}</text>
        </scroller>
        <div class="bili-embed-error-actions">
          <div class="bili-embed-error-btn" @click="biliCopyErrorLog" @tap="biliCopyErrorLog">
            <text class="bili-embed-error-btn-txt">复制日志</text>
          </div>
          <div class="bili-embed-error-btn" @click="biliDismissError" @tap="biliDismissError">
            <text class="bili-embed-error-btn-txt">确定</text>
          </div>
          <div class="bili-embed-error-btn bili-embed-error-btn-primary" @click="closeVideoModal" @tap="closeVideoModal">
            <text class="bili-embed-error-btn-txt bili-embed-error-btn-txt-primary">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 评论区图片查看器：骨架回到 1.14.25 真机验证过的拓扑（页面级 fixed 根 +
         absolute 各层）。1.14.26/27 的 scroller 嵌套树两版真机都不绘制，
         1.14.48 实锤元凶是 scroller（require 图标在本页导航栏一直正常），
         按钮换回 chaty/qqbot 同款图标（back/big/small.png） -->
    <div v-if="commentImageViewerUrl" class="comment-image-viewer">
      <div class="comment-image-viewer-backdrop" @click="closeCommentImage('backdrop')" @tap="closeCommentImage('backdrop')"></div>
      <image v-if="!commentImageViewerError" class="comment-image-viewer-img" :style="commentImageViewerStyle" :src="commentImageViewerUrl" resize="contain" @load="onCommentImageViewerLoad" @error="onCommentImageViewerError" @click="eatViewerEvent" @tap="eatViewerEvent" @touchstart="onViewerImageTouch('down', $event)" @touchmove="onViewerImageTouch('move', $event)" @touchend="onViewerImageTouch('up', $event)" @touchcancel="onViewerImageTouch('cancel', $event)"></image>
      <div v-else class="comment-image-viewer-error"><text class="comment-image-viewer-error-txt">图片加载失败</text></div>
      <div class="iv-controls-left">
        <div class="iv-zoom-btn" @click="closeCommentImage('button')" @tap="closeCommentImage('button')">
          <image class="iv-btn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
        </div>
        <div class="iv-zoom-btn" @click="viewerZoomIn" @tap="viewerZoomIn">
          <image class="iv-btn-icon" :src="require('../../res/svg/big.png')" resize="contain"></image>
        </div>
        <div class="iv-zoom-btn" @click="viewerZoomOut" @tap="viewerZoomOut">
          <image class="iv-btn-icon" :src="require('../../res/svg/small.png')" resize="contain"></image>
        </div>
      </div>
      <div class="iv-save-btn" @click="saveViewerImage" @tap="saveViewerImage">
        <text class="iv-save-txt">保存到相册</text>
      </div>
    </div>

    <!-- 登录弹窗 (已移除) -->

（本地集合，不通云账号） -->
    <div v-if="showSetPicker" class="pl-overlay" @click="closeSetPicker" @tap="closeSetPicker">
      <div class="pl-sheet" @click.stop="eatEvent" @tap.stop="eatEvent">
        <text class="pl-sheet-title">加入集合（已选 {{ selCount }} 个）</text>
        <scroller v-if="localSets.length" class="pl-sheet-scroll" scroll-direction="vertical">
          <div v-for="s in localSets" :key="s.id" class="pl-item" @click="onSetItemClick(s)" @tap="onSetItemClick(s)">
            <text class="pl-item-name">{{ s.name }}</text>
            <text class="pl-item-count">{{ (s.items && s.items.length) || 0 }} 个</text>
          </div>
        </scroller>
        <div v-else class="pl-empty"><text class="pl-empty-txt">还没有集合，新建一个吧</text></div>
        <div class="pl-new-btn" @click="onNewSetClick" @tap="onNewSetClick">
          <text class="pl-new-btn-txt">+ 新建集合并加入</text>
        </div>
        <div class="pl-cancel-btn" @click="closeSetPicker" @tap="closeSetPicker">
          <text class="pl-cancel-btn-txt">取消</text>
        </div>
      </div>
    </div>

    <!-- 底部通栏提示条（doge 统一） -->
    <div v-if="toastMsg" class="toast-wrap">
      <text class="toast-txt">{{ toastMsg }}</text>
    </div>
  </div>
</template>

<script>
import { BILI_API_URL, MEMBER_STATUS_URL, getSugarCookie, lmCtxHas, lmCtxHotVideos, lmCtxRequest, lmCtxSearchVideos, lmHotVideos, lmRequest, lmSearchVideos, lmStreamToLegacy, lmV2Has, openKeyboard, probeLmV2, registerChunkBridge, setSugarCookieProvider, wrapSugarFetch } from '../../res/base.js';
import { getUpstream, svcAppFromPayload } from '../../res/upstreams.js';
import { lmV2Services } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { BROWSER_UA, SEED_BUVID, encWbi, keyFromUrl, hmacSha256Hex } from '../../res/bili-api.js';
import { isValidQrDataUrl, makeQrDataUrlAsync } from '../../res/qr_async.js';
import { playlistMixin } from '../../res/playlist.js';
import VideoPlayer from '../tools/video.vue';

export default {
  components: { VideoPlayer },
  mixins: [playlistMixin],
  onShow: function () {
    markDesktopActivity(this, 'apps_bilis');
    if (this.restoreBackgroundAudioState) this.restoreBackgroundAudioState();
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_bilis');
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_bilis');
  },
  data: function () {
    return {
      bridge: null, Fetch: null, Dbase: null, filesBridge: null,
      // ★ 会员分级（2026-11-06）：true=完整哔哩页（Pro/Max/管理员/未知），
      //   false=简化版（Lite/Plus：只有热门浏览+视频搜索，点视频直接跳全屏播放器，
      //   无详情/评论/推荐/收藏/历史）。默认 true——查不到会员状态时按完整渲染，
      //   免得网络抖动把付费用户锁成简化版（越权仍由 api 网关拦）。
      memberFull: true,
      shell: null,
      baseUrl: BILI_API_URL,
      localBase: '/userdisk/Favorite/bili',
      keyword: '', videos: [], isLoading: false,
      toastMsg: '', toastTimer: null,
      tipText: '...', tab: 'hot',
      showModal: false, currentVideo: {}, videoUrl: '',
      detailTab: 'detail',
      detailRelated: [],
      detailRelatedLoading: false,
      // ★ 详情分集列表（1.21.39）：多P视频在右列「操作面板下方/推荐上方」内联展示
      detailPages: [],
      detailPagesLoading: false,
      detailPageIndex: 0,
      videoLiked: false,
      videoLikeLoading: false,
      videoFollowed: false,
      // ★ 视频公开互动计数（点赞/投币/收藏已有数量，气泡下方独立一行显示）
      videoStat: { like: 0, coin: 0, favorite: 0 },
      currentVideoOwner: {},
      ownerLoadGeneration: 0,
      actionLocks: { like: false, coin: false, triple: false, favorite: false, follow: false },
      // ★ 评论区（内嵌于详情弹窗右列）
      commentsMode: 3,
      commentsOid: 0,
      comments: [],
      commentsTop: [],
      commentsNext: 0,
      commentsOffset: '',   // 最新tab(wbi/main)的翻页游标 pagination_reply.next_offset
      commentsEnd: false,
      commentsLoading: false,
      commentsMsg: '',
      commentImageViewerUrl: '',
      commentImageViewerError: false,
      commentImageViewerNaturalWidth: 0,
      commentImageViewerNaturalHeight: 0,
      // qqbot 同款查看器：缩放档位 1~3（步进 0.5），打开/关闭复位
      commentViewerScale: 1,
      // 放大后的拖拽平移量（触摸拖动；缩放<=1 或图片小于舞台时恒为 0）
      commentViewerPanX: 0,
      commentViewerPanY: 0,
      _savingViewerImage: false,
      _saveHandle: null,
      _savePollTimer: null,
      commentImageEventKey: '',
      commentImageEventAt: 0,
      commentImageTouchState: null,
      commentImageSuppressUntil: 0,
      // ★ 推荐卡片防连点时间戳（onRelatedCardClick 窗口期判定）
      relatedNavAt: 0,
      // ★ 评论请求代数：详情快速连切时丢弃旧详情的迟到响应（防数组叠加 OOM）
      commentsLoadGeneration: 0,
      coverFailures: {},
      detailCoverSnapshot: '',
      detailCoverFallback: '',
      detailCoverRetryCount: 0,
      detailCoverLoaded: false,
      detailCoverWidth: 300,
      detailCoverHeight: 169,
      detailOpenedAt: 0,
      isLoggedIn: false,
      credentials: null, userInfo: {}, debugInfo: '',
      // ★ 风控指纹/签名（参考 zspro/bilibili）
      buvidState: null,   // { buvid3, buvid4, b_nut, buvid_fp }
      wbiKeys: null,      // { imgKey, subKey }
      biliTicket: '',     // bili_ticket JWT（写接口降风控）
      ticketCreatedAt: 0,
      qrLoading: false, qrBase64: '', qrKey: '', qrError: '',
      qrStatusText: '', qrStatusColor: '#8C9AB4', pollTimer: null,
      pollGeneration: 0, pollInFlight: false, loginVerifyState: 'idle',
      freshIdx: 1, followOffset: '', followPage: 1,
      searchType: 'video', searchHistory: [],
      currentUp: null,
      // ★ 分P列表
      currentPages: [],
      prevTabBeforePages: '',
      prevVideosBeforePages: [],
      pendingPageIndex: 0,
      // ★ 播放器回调监听
      playerEventHandler: null,
      // ★ 内嵌播放器控制栏状态（页面根层控制栏用，video.vue 通过 @video-state 同步）
      bCtrlShow: true,
      bCtrlShowPagePicker: false,
      bCtrlHideTimer: null,
      biliFullscreen: false,
      embedLeftWidth: 0,
      embedRightWidth: 0, // 实测 .dt-right 宽（样式 280 的比例尺，用于单位换算自校准，见 embedUnitCalib）
      biliPlayIconPlay: require('../../res/video/play.png'),
      biliPlayIconPause: require('../../res/video/bf.png'),
      bCtrlState: {
        isPlaying: false, currentTime: 0, totalDuration: 1, currentDisplayTime: 0,
        isLooping: false, danmakuOn: true, hasDanmaku: false, danmakuCount: 0,
        isDarkMode: false, rotationEnabled: false, playbackRateLabel: '1.0x',
        videoTitle: '', videoPages: [], currentPageIndex: 0,
        loading: false, errorPopup: false, errorPopupText: '', showEndScreen: false
      },
      videoPlayer: null,
      audioInfoTimer: null,
      bgAudioPlaying: false,
      bgAudioPaused: false,
      bgAudioPosition: 0,
      bgAudioDuration: 0,
      bgNowPlaying: {},
      bgStateCache: '',
      pendingRelatedVideo: null,
      pendingRelatedTry: 0,
      pendingRelatedTimer: null,
      screenWidth: 0,
      screenHeight: 280,
      viewportWidth: 0, // 实测视口宽（样式坐标）：966 设备 getScreenSize 返回物理宽≠视口宽，布局须用它
      cardWidth: 0,
      cardImgHeight: 130,
      recommendNoMore: false,
      recommendAutoRetry: 0,
      // 收藏夹
      favFolders: [],
      currentFavFolder: null,
      // 合集
      currentCollection: null,
      prevTabBeforeCollection: '',
      prevVideosBeforeCollection: [],

      hotLoadLimit: 20,

      pageMap: {
        search_result: { page: 1, hasMore: true },
        up_space:      { page: 1, hasMore: true },
        fav_videos:    { page: 1, hasMore: true },
        collection:    { page: 1, hasMore: true },
        feed:          { page: 1, hasMore: true, offset: '' },
        history:       { page: 1, hasMore: true, max: 0, view_at: 0 },
      },
      listNoMore: false,

      // 番剧
      currentBangumi: null,
      prevTabBeforeBangumi: '',
      prevVideosBeforeBangumi: [],

      showCover: true,
      coverOpacity: 1,
      iconScale: 0.5,
      localVideosLoadGeneration: 0,
      // 本地收藏中心（Dbase 存储）
      localSubTab: 'downloads',
      favCollections: [],
      collectionFaved: false,
      autoPlayOn: false,
      autoPlayMode: 'seq',
      // ★ 推荐连播开关（1.21.34）：播完自动播放推荐中最相关的下一个
      relAutoNextOn: true,
      // ★ 详情弹窗左半屏内嵌播放器（{ path, title, autoNext }）
      embeddedVideo: null,
      embeddedHoleParked: false,
      contentEpoch: 0,
      // ★ 补洞重挂时的列表位置保留：@scroll 只记私有字段，healScrollTop 仅在
      //   关闭详情触发重挂前一次性赋值——新 scroller 出生即带位置，不与用户
      //   滚动对抗（qqbot 曾因持续绑定 scroll-top 被旧值拽回，这里只在重建时用）
      healScrollTop: null,
      // ★ 播放请求代数：closeVideoModal/onCardClick 时 +1，异步拉取播放地址完成后校验，
      //   代数不符说明用户已离开原详情（关弹窗/切推荐），丢弃迟到的 startEmbeddedPlayback，
      //   防止把上一个视频的流挂进新详情形成“半初始化/无属主”原生播放器（设备重启根因）
      playRequestGen: 0,
      // ★ 内嵌播放器是否已进入稳定播放态（收到 isPlaying && !loading 状态快照才置真）；
      //   评论 Tab 切换门控用：未稳定时延迟切换，避免右列重排撞上原生视频面初始化
      embedPlayerReady: false,
      detailTabDeferTimer: null,
      biliDanmakuItems: [],
      biliDanmakuTimer: null,
      // ★ 多选 + 本地集合（1.21.69）：纯 Dbase 本地，不通云账号
      selMode: false,
      selMap: {},
      showSetPicker: false,
      localSets: [],
      currentLocalSet: null,
    };
  },
  computed: {
    // ★ 自适应列数：按屏宽折算（960/930 屏 4 列，更宽 5-6 列，窄屏兜底 3 列）
    gridCols: function () {
      var w = Number(this.screenWidth) || 960;
      var n = Math.round((w - 8 - 56 - 6 - 12) / (205 + 8));
      if (n < 3) n = 3;
      if (n > 6) n = 6;
      return n;
    },
    videoRows: function () {
      var rows = [];
      var n = Math.max(1, Number(this.gridCols) || 4);
      for (var i = 0; i < this.videos.length; i += n) {
        rows.push(this.videos.slice(i, i + n));
      }
      return rows;
    },
    // ★ 收藏页与主网格共用同一套行切分
    localVideoRows: function () {
      return this.videoRows;
    },
    // ===== doge 标题区 =====
    isHomeTab: function () {
      return this.tab === 'hot' || this.tab === 'rcmd' || this.tab === 'feed';
    },
    homeSegs: function () {
      // ★ 会员分级（2026-11-06）：Lite/Plus 简化版只有「热门」（看视频+搜视频），
      //   推荐/动态是 B 站登录后功能，归完整页（Pro/Max）
      var segs = [{ k: 'hot', t: '热门' }];
      if (this.memberFull) segs.push({ k: 'rcmd', t: '推荐' }, { k: 'feed', t: '动态' });
      return segs;
    },
    localSegs: function () {
      return [{ k: 'downloads', t: '下载' }, { k: 'history', t: '历史' }, { k: 'fav_videos', t: '收藏' }, { k: 'fav_collections', t: '收藏合集' }, { k: 'local_sets', t: '我的集合' }];
    },
    searchTypes: function () {
      // ★ 会员分级：简化版只搜视频（UP主/番剧入口归完整页）
      if (!this.memberFull) return [{ k: 'video', t: '视频' }];
      return [{ k: 'video', t: '视频' }, { k: 'user', t: 'UP主' }, { k: 'bangumi', t: '番剧' }];
    },
    pageTitle: function () {
      var t = this.tab;
      if (t === 'hot') return '热门';
      if (t === 'rcmd') return '推荐';
      if (t === 'feed') return '动态';
      if (t === 'search_landing' || t === 'search_result') return '搜索';
      if (t === 'up_space') return 'UP空间';
      if (t === 'bangumi_eps') return '番剧';
      if (t === 'collection') return '合集';
      if (t === 'pages') return '分P';
      if (t === 'local') return '收藏';
      if (t === 'history') return '历史';
      if (t === 'fav_folders') return '收藏夹';
      if (t === 'fav_videos') return '收藏视频';
      if (t === 'local_set') return '我的集合';
      if (t === 'mine') return this.isLoggedIn ? '我的' : '登录';
      return '哔哩';
    },
    pageSub: function () {
      var t = this.tab;
      if (t === 'search_result') return '「' + (this.keyword || '') + '」';
      if (t === 'bangumi_eps' && this.currentBangumi) return (this.currentBangumi.title || '') + ' · 共 ' + (this.currentBangumi.total_ep || this.videos.length) + ' 集';
      if (t === 'fav_videos' && this.currentFavFolder) return (this.currentFavFolder.title || '') + ' · ' + (this.currentFavFolder.media_count || 0) + ' 个';
      if (t === 'collection' && this.currentCollection) return (this.currentCollection.season_title || '') + ' · ' + (this.currentCollection.ep_count || 0) + ' 集';
      if (t === 'pages') return '共 ' + (this.currentPages.length || 0) + ' 个分P';
      if (t === 'local_set' && this.currentLocalSet) return (this.currentLocalSet.name || '') + ' · ' + (this.videos.length || 0) + ' 个';
      if (t === 'up_space' && this.currentUp) return 'UID ' + (this.currentUp.mid || '') + (this.currentUp.fans ? ' · ' + this.currentUp.fans + ' 粉' : '');
      if (t === 'local') {
        var segs = this.localSegs;
        for (var i = 0; i < segs.length; i++) { if (segs[i].k === this.localSubTab) return segs[i].t; }
      }
      return '';
    },
    showHeaderBack: function () {
      var t = this.tab;
      return t === 'up_space' || t === 'bangumi_eps' || t === 'collection' || t === 'pages' ||
        t === 'search_result' || t === 'fav_videos' || t === 'history' || t === 'fav_folders' || t === 'local_set';
    },
    selCount: function () {
      var n = 0, m = this.selMap;
      for (var k in m) { if (m[k]) n++; }
      return n;
    },
    // ★ 多选可用场景：首页三流/搜索结果/UP空间/云历史/云收藏/合集/本地历史收藏/我的集合内容
    videoImgStyle: function () {
      var h = Number(this.cardImgHeight) || 130;
      return { height: h + 'px' };
    },
    detailCoverUrl: function () {
      if (this.currentVideo && this.currentVideo.is_local && this.currentVideo.localCover) return this.currentVideo.localCover;
      if (this.detailCoverRetryCount >= 2) return '';
      return this.detailCoverSnapshot || this.getBiliCoverUrl(this.currentVideo, 'detail');
    },
    detailCoverStyle: function () {
      // 铺满左侧播放区（.dt-cover-wrap/.dt-cover-image 的 CSS 已是 width:100%/height:100%，
      // 这里不再塞固定 px 宽高，避免黑底只占一小块）；白底美化
      return {
        backgroundColor: '#121A2E',
        width: '100%',
        height: '100%'
      };
    },
    // ★ 三套单位换算（960×266 机读数 sw960x266 vw912 elw639 erw272 反推校准）：
    //    CSS 样式空间 = 设计宽 936；物理屏 = getScreenSize 的 960×266（native player.play 坐标系）；
    //    getComponentRect 返回 0.95×物理（= css×912/936），三套互不相等！
    //    全部经「右栏 CSS 恒 280」比例尺换算：mPerCss = erw/280（实测/css ≈0.974）；
    //    cssVw = vw/mPerCss（样式视口宽 ≈936）；physPerCss = sw/cssVw（css→物理 ≈1.026）。
    embedUnitCalib: function () {
      var sw = Math.max(1, Number(this.screenWidth) || 960);
      var vw = Math.max(0, Number(this.viewportWidth) || 0);
      var erw = Number(this.embedRightWidth) || 0;
      if (erw > 1 && vw > 0) {
        var mPerCss = erw / 280;
        if (mPerCss > 0.5 && mPerCss < 2) {
          var cssVw = vw / mPerCss;
          return { mPerCss: mPerCss, cssVw: cssVw, physPerCss: sw / cssVw };
        }
      }
      // 兜底：无实测时假设实测=css
      return { mPerCss: 1, cssVw: (vw > 0 ? vw : sw), physPerCss: (vw > 0 && sw > vw) ? sw / vw : 1 };
    },
    // ★ 内嵌播放器：root hole / 视频面的屏幕矩形（= 详情弹窗 .dt-left 实际区域，CSS 样式单位）。
    //    实测左栏宽须除 mPerCss 折回 css（直接用实测值会窄一截）；高度 = 物理高 / physPerCss；
    //    全屏时铺满样式视口宽。
    embeddedVideoRect: function () {
      var c = this.embedUnitCalib;
      var sh = Math.max(1, Number(this.screenHeight) || 280);
      var h = Math.max(1, Math.floor(sh / c.physPerCss));
      var leftW;
      if (this.biliFullscreen) {
        leftW = c.cssVw;
      } else if (Number(this.embedLeftWidth) > 0) {
        leftW = Math.max(1, this.embedLeftWidth / c.mPerCss);
      } else {
        leftW = Math.max(1, c.cssVw - 280);
      }
      return { top: 0, left: 0, width: Math.floor(leftW), height: h };
    },
    // ★ 传给 video-player 的矩形：宽高为 CSS 样式单位（video.vue 自身控制栏/弹幕用样式坐标），
    //    另附 physicalScale = physPerCss——native 视频面坐标系是物理像素，play() 前须放大。
    embeddedVideoInlineRect: function () {
      var r = this.embeddedVideoRect;
      return { top: r.top, left: r.left, width: r.width, height: r.height, physicalScale: this.embedUnitCalib.physPerCss };
    },
    // ★ 内嵌播放器：页面根持有的 native 视频 hole（固定定位 + 高于弹窗遮罩9999）。
    //   关闭时先"泊车"到 1x1 离屏：hole 的 alpha=0 区域靠几何更新触发重绘愈合，
    //   直接卸载不会重绘旧矩形，会留下透明黑区（残留黑屏根因）。
    embeddedHoleStyle: function () {
      if (this.embeddedHoleParked) {
        return { position: 'fixed', top: '-2px', left: '-2px', width: '1px', height: '1px', zIndex: 10000, backgroundColor: 'transparent' };
      }
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 10000,
        backgroundColor: 'transparent'
      };
    },
    // ★ 内嵌播放器：包裹 video-player 组件的页面根 shell（zIndex 11000 > root hole 10000 > 弹窗 9999），
    //    把组件整体抬到视频面/遮罩之上，控制栏才可见。尺寸 = embeddedVideoRect（左半屏），透明背景。
    embedShellStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 11000,
        backgroundColor: 'transparent', overflow: 'hidden'
      };
    },
    // ★ 内嵌弹幕层：与 embedShellStyle 同矩形，zIndex 11500（shell 之上、控制栏之下）
    biliDanmakuLayerStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 11500,
        backgroundColor: 'transparent', overflow: 'hidden'
      };
    },
    // ★ 内嵌播放器控制栏（页面根层）：fixed + zIndex 12000 > root hole 10000 > 弹窗 9999，
    //    同 embeddedVideoRect 尺寸（左半屏），透明背景，控制栏内部元素绝对定位
    biliCtrlBarStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 12000,
        backgroundColor: 'transparent'
      };
    },
    // ★ 内嵌加载层：同视频矩形，zIndex 12500（控制栏之上、报错层之下）
    biliLoadingLayerStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 12500,
        backgroundColor: 'transparent'
      };
    },
    // ★ 内嵌报错层：铺满整屏（zIndex 12600），保证任何矩形换算异常时也能看见并点到按钮
    biliErrorLayerStyle: function () {
      return {
        position: 'fixed', top: '0px', left: '0px', right: '0px', bottom: '0px',
        width: '100%', height: '100%', zIndex: 12600,
        backgroundColor: 'rgba(0,0,0,0.72)'
      };
    },
    hasVideoOwner: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      if (v.is_local) return false;
      return !!(owner.mid || owner.name || owner.uname || owner.face || v.author_mid || v.mid || v.author || v.author_face || v.face);
    },
    videoOwnerMid: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      return String(owner.mid || v.author_mid || v.mid || '');
    },
    videoOwnerName: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      return String(owner.name || owner.uname || v.author || 'UP主');
    },
    videoOwnerFaceUrl: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      var item = { mid: owner.mid || v.author_mid || v.mid || '', cover: owner.face || v.author_face || v.face || '' };
      return this.getBiliCoverUrl(item, 'owner');
    },
    videoOwnerInitial: function () {
      var name = this.videoOwnerName;
      return name ? name.substring(0, 1) : '?';
    },
    // 查看器图片几何：contain 进整屏舞台后再乘缩放档位（1~3x），居中；放大后
    // 允许负 left/top（越界居中）并叠加触摸拖拽平移量 commentViewerPanX/Y。
    // 平移量按溢出量钳制：图片小于舞台的轴锁 0，大于舞台的轴最多拖到边缘对齐
    commentImageViewerStyle: function () {
      var g = this.commentViewerGeometry();
      var maxPanX = Math.max(0, (g.width - g.stageWidth) / 2);
      var maxPanY = Math.max(0, (g.height - g.stageHeight) / 2);
      var panX = Math.max(-maxPanX, Math.min(maxPanX, Number(this.commentViewerPanX) || 0));
      var panY = Math.max(-maxPanY, Math.min(maxPanY, Number(this.commentViewerPanY) || 0));
      return {
        width: g.width + 'px',
        height: g.height + 'px',
        left: Math.round((g.stageWidth - g.width) / 2 + panX) + 'px',
        top: Math.round((g.stageHeight - g.height) / 2 + panY) + 'px'
      };
    },
    recommendLoadText: function () {
      if (this.tab !== 'rcmd' || this.videos.length === 0) return '';
      if (this.isLoading) return '加载更多推荐中...';
      if (this.recommendNoMore) return '没有更多推荐了';
      return '继续下滑自动加载更多推荐';
    },
    bottomLoadText: function () {
      var t = this.tab;
      if (!['hot', 'rcmd', 'search_result', 'up_space', 'fav_videos', 'collection', 'bangumi_eps', 'feed', 'history'].includes(t)) return '';
      if (this.videos.length === 0) return '';
      if (this.isLoading) return '加载更多中...';
      if (t === 'rcmd' && this.recommendNoMore) return '没有更多推荐了';
      if (t !== 'rcmd' && this.listNoMore) return '— 到底了 —';
      return '继续下滑加载更多';
    }
  },
  watch: {
    // ★ 每次加载收尾后重臂渲染器的 loadmore 事件：isloading 期间到达的 loadmore 会被
    //   onMainLoadMore 静默丢弃且 _loadmoreReset 置 false，内容高度不变时永不重臂
    isLoading: function (v) {
      if (v) return;
      var self = this;
      setTimeout(function () {
        var s = self.$refs.mainScroll;
        if (s && typeof s.resetLoadmore === 'function') { try { s.resetLoadmore(); } catch (e) {} }
      }, 400);
    }
  },
  mounted: function () {
    var self = this;

    // ★ 正太会员（2.0.90）：把本机登录的砂糖 cookie 提供给 base.js，
    // 之后所有 api.loliyc.com 请求自动带 X-Sugar-Cookie（网关按套餐分级）。
    try {
      setSugarCookieProvider(function () {
        try {
          // 本页的 Dbase 在 initBridge 里赋值（this.Dbase），没有 $Dbase 字段；
          // 读错字段会让 provider 恒返回空串 → 网关判未登录（2026-11-06 修）。
          var db = self.Dbase || self.$Dbase;
          var s = db && db.read('sys_login_session');
          return (s && s.cookie) ? String(s.cookie) : '';
        } catch (e) { return ''; }
      });
    } catch (e) {}

    // 启动动画逐渐隐藏 (提早执行，不等待 bridge 初始化)
    setTimeout(function() {
      self.iconScale = 1;
    }, 350); // 延迟0.3s (300ms + 原有50ms) 弹出图标

    setTimeout(function() {
      var fadeTimer = setInterval(function() {
        self.coverOpacity -= 0.05;
        if (self.coverOpacity <= 0) {
          clearInterval(fadeTimer);
          self.showCover = false;
        }
      }, 30);
    }, 700); // 相应地把罩子隐藏时间也往后推迟 (400ms + 300ms)

    setTimeout(function () {
      self.initBridge();
      self.restoreBackgroundAudioState();
      self.updateCardLayout();
      self.measureViewportWidth();
      setTimeout(function () {
        self.updateCardLayout();
        self.measureViewportWidth();
        self.loadCredentials();
        self.fetchMemberTier();
        self.loadSearchHistory();
        if (self.isLoggedIn) { self.tab = 'rcmd'; self.getRecommend(); }
        else { self.tab = 'hot'; self.getHot(); }
      }, 300);
    }, 600);
  },
  methods: {
    onShow: function () {
      this.consumePendingRelated();
      this.tryPlayPendingRelated();
    },
    
    // UI Navigation Mapping
    isNavActive: function (navKey) {
      var t = this.tab;
      if (navKey === 'home') return t === 'hot' || t === 'rcmd' || t === 'feed';
      if (navKey === 'search') return t === 'search_landing' || t === 'search_result' || t === 'up_space' || t === 'bangumi_eps' || t === 'collection';
      if (navKey === 'local') return t === 'local' || t === 'local_set';
      if (navKey === 'mine') return t === 'mine' || t === 'history' || t === 'fav_folders' || t === 'fav_videos';
      return false;
    },
    goNav: function (navKey) {
      // ★ 会员分级：简化版（Lite/Plus）只有 首页热门 + 搜索
      if (!this.memberFull && (navKey === 'local' || navKey === 'mine')) {
        this.showToast('完整功能需 Pro 会员', 1800);
        return;
      }
      if (navKey === 'home') {
        if (this.isLoggedIn && this.memberFull) {
          // You could choose to go to feed or rcmd. Let's go to rcmd by default for home.
          this.goRcmd();
        } else {
          this.goHot();
        }
      } else if (navKey === 'search') {
        this.goSearchLanding();
      } else if (navKey === 'local') {
        this.goLocal();
      } else if (navKey === 'mine') {
        this.tab = 'mine';
        if (this.isLoggedIn) {
          this.testUserInfo();
        } else if (!this.qrBase64) {
          this.generateQrCode();
        }
      }
    },

    // ★ doge 标题区分段按钮样式
    segPill: function (on) {
      return on ? { backgroundColor: '#0E5A4E' } : { backgroundColor: 'transparent' };
    },
    segPillTxt: function (on) {
      return { color: on ? '#9DF2DA' : '#8C9AB4', fontWeight: on ? 'bold' : 'normal' };
    },
    goHomeSeg: function (k) {
      if (this.tab === k) return;
      if (k !== 'hot' && !this.memberFull) {
        this.showToast('完整功能需 Pro 会员', 1800);
        return;
      }
      if (k !== 'hot' && !this.isLoggedIn) {
        this.showToast('请先登录后使用推荐与动态');
        this.goNav('mine');
        return;
      }
      if (k === 'hot') this.goHot();
      else if (k === 'rcmd') this.goRcmd();
      else if (k === 'feed') this.goFeed();
    },
    onHeaderBack: function () {
      var t = this.tab;
      if (t === 'up_space' || t === 'search_result') this.goSearchLanding();
      else if (t === 'bangumi_eps') this.closeBangumi();
      else if (t === 'collection') this.closeCollection();
      else if (t === 'pages') this.closePages();
      else if (t === 'fav_videos') this.goFav();
      else if (t === 'local_set') this.closeLocalSet();
      else if (t === 'history' || t === 'fav_folders') this.goNav('mine');
    },

    // ★ 底部通栏提示条（doge 统一，替代 $falcon.toast）
    // ★ 会员分级（2026-11-06）：拉正太会员状态定 UI 档位。
    //   power==1 / pro / max → 完整页；lite / plus → 简化版（看视频+搜视频）。
    //   任何失败（网络/未登录正太云/解析异常）都保持完整页，越权由 api 网关兜底。
    fetchMemberTier: function () {
      var self = this;
      if (!self.Fetch) return;
      var ck = '';
      try { ck = getSugarCookie(); } catch (e) { ck = ''; }
      if (!ck) return;  // 未登录正太云：保持完整页（网关会拦并提示登录）
      var p;
      try {
        p = self.Fetch.fetch(MEMBER_STATUS_URL, {
          method: 'POST', timeout: 10,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: ck })
        });
      } catch (e) { return; }
      if (!p || typeof p.then !== 'function') return;
      p.then(function (res) {
        try {
          if (!res || !res.ok) return;
          var data = JSON.parse(self.resText(res));
          if (!data || data.code !== 1 || !data.data) return;
          var d = data.data;
          var full = true;
          if (String(d.power || '0') !== '1') {
            var plan = String(d.plan || '').toLowerCase();
            // 只有明确的 lite/plus 且在有效期内才降级；过期/未知套餐一律完整页
            if (d.active && (plan === 'lite' || plan === 'plus')) full = false;
          }
          if (full === self.memberFull) return;
          self.memberFull = full;
          if (!full) {
            // 已停在推荐/动态/收藏/我的 → 踢回热门
            var t = self.tab;
            if (t === 'rcmd' || t === 'feed' || t === 'local' || t === 'local_set'
                || t === 'mine' || t === 'history' || t === 'fav_folders' || t === 'fav_videos') {
              self.tab = 'hot';
              if (t !== 'local' && t !== 'local_set') self.getHot();
            }
            self.showToast('当前套餐为看视频 + 搜视频，完整功能需 Pro 会员', 2600);
          }
        } catch (e) {}
      }, function () {});
    },
    // ★ 简化版直播放：不进详情弹窗，拉到地址直接跳全屏 tools_video 播放器
    simplifiedPlay: function (v) {
      var self = this;
      if (!self.Fetch || !v || !v.bvid) return;
      self.showToast('正在获取播放地址...', 1200);
      var body = { bvid: v.bvid, page_index: Number(v.page_index) || 0, force_quality: 16 };
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (!res || !res.ok) { self.showToast('获取播放地址失败（HTTP ' + (res ? res.status : 0) + '）', 2200); return; }
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) { data = null; }
        if (!data || data.code !== 1 || !data.data || !data.data.play_url) {
          self.showToast('无播放地址', 2000); return;
        }
        try {
          var falcon = (typeof $falcon !== 'undefined') ? $falcon : self.$falcon;
          falcon.navTo('tools_video', { path: data.data.play_url, title: v.title || '' });
        } catch (e) { self.showToast('打开播放器失败', 2000); }
      }, function () { self.showToast('网络错误或超时', 2000); });
    },
    showToast: function (msg, ms) {
      var self = this;
      this.toastMsg = msg || '';
      if (this.toastTimer) { clearTimeout(this.toastTimer); this.toastTimer = null; }
      this.toastTimer = setTimeout(function () { self.toastMsg = ''; self.toastTimer = null; }, ms || 1800);
    },
    stbs: function (t) { return { backgroundColor: this.searchType === t ? '#0E5A4E' : '#1B2745' }; },
    stfs: function (t) { return { color: this.searchType === t ? '#9DF2DA' : '#8C9AB4' }; },

    goHot: function () { this.tab = 'hot'; this.getHot(); },
    goRcmd: function () { this.tab = 'rcmd'; this.resetRecommendState(); this.getRecommend(); },
    goHistory: function () { this.tab = 'history'; this.resetListPage('history'); this.pageMap.history.max = 0; this.pageMap.history.view_at = 0; this.loadHistory(); },
    goLocal: function () { this.tab = 'local'; this.setLocalSubTab(this.localSubTab || 'downloads'); },

    setLocalSubTab: function (sub) {
      this.localSubTab = sub;
      if (sub === 'downloads') this.loadLocalVideos();
      else if (sub === 'history') this.loadLocalHistory();
      else if (sub === 'fav_videos') this.loadLocalFavVideos();
      else if (sub === 'fav_collections') this.loadLocalFavCollections();
      else if (sub === 'local_sets') this.loadLocalSets();
    },
    loadLocalHistory: function () {
      var list = []; if (this.Dbase) { try { list = this.Dbase.read(this.dbK('bili_watch_history')); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.tipText = list.length ? '' : '暂无历史记录';
      this.videos = list.map(function (it) {
        return { bvid: it.bvid, title: it.title || '', author: it.author || '', cover: it.cover || '', play: it.play || 0, danmaku: it.danmaku || 0 };
      });
    },
    loadLocalFavVideos: function () {
      var list = []; if (this.Dbase) { try { list = this.Dbase.read(this.dbK('bili_fav_videos')); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.tipText = list.length ? '' : '暂无收藏视频';
      this.videos = list.map(function (it) {
        return { bvid: it.bvid, title: it.title || '', author: it.author || '', cover: it.cover || '', play: it.play || 0, danmaku: it.danmaku || 0 };
      });
    },
    loadLocalFavCollections: function () {
      var list = []; if (this.Dbase) { try { list = this.Dbase.read(this.dbK('bili_fav_collections')); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.favCollections = list;
      this.tipText = list.length ? '' : '暂无收藏合集';
    },
    refreshCollectionFavState: function () {
      var col = this.currentCollection;
      if (!col || !this.Dbase) { this.collectionFaved = false; return; }
      var list = []; try { list = this.Dbase.read(this.dbK('bili_fav_collections')); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      var faved = false;
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].season_id === col.season_id) { faved = true; break; } }
      this.collectionFaved = faved;
    },
    toggleCollectionFav: function () {
      var col = this.currentCollection;
      if (!col || !this.Dbase) return;
      var list = []; try { list = this.Dbase.read(this.dbK('bili_fav_collections')); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      var idx = -1;
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].season_id === col.season_id) { idx = i; break; } }
      if (idx >= 0) {
        list.splice(idx, 1);
        this.collectionFaved = false;
        try { this.Dbase.write(this.dbK('bili_fav_collections'), list); } catch (e) {}
        this.showToast('已取消收藏合集');
      } else {
        var cover = '';
        if (this.videos && this.videos.length && this.videos[0]) cover = this.videos[0].cover || '';
        list.unshift({ season_id: col.season_id, season_title: col.season_title || '', ep_count: col.ep_count || 0, mid: col.mid || 0, parent_bvid: col.parent_bvid || '', cover: cover, time: Date.now() });
        this.collectionFaved = true;
        try { this.Dbase.write(this.dbK('bili_fav_collections'), list); } catch (e) {}
        this.showToast('已收藏合集');
      }
    },
    openSavedCollection: function (col) {
      if (!col || !col.parent_bvid) { this.tipText = '合集信息不全'; return; }
      this.openCollectionFromVideo({ bvid: col.parent_bvid, author: '', author_mid: col.mid || 0 });
    },
    removeSavedCollection: function (col) {
      var self = this;
      if (!self.Dbase || !col) return;
      var list = []; try { list = self.Dbase.read(this.dbK('bili_fav_collections')); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      var kept = [];
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].season_id !== col.season_id) kept.push(list[i]); }
      try { self.Dbase.write(this.dbK('bili_fav_collections'), kept); } catch (e) {}
      self.favCollections = kept;
      self.tipText = kept.length ? '' : '暂无收藏合集';
      if (self.currentCollection && self.currentCollection.season_id === col.season_id) self.collectionFaved = false;
    },
    loadAutoPlayState: function () {
      var st = null;
      if (this.Dbase) { try { st = this.Dbase.read(this.dbK('bili_collection_auto_play')); } catch (e) {} }
      if (st && typeof st === 'object' && st.on) {
        this.autoPlayOn = true;
        this.autoPlayMode = (st.mode === 'random') ? 'random' : 'seq';
      } else {
        this.autoPlayOn = false;
        this.autoPlayMode = 'seq';
      }
      // ★ 推荐连播开关（1.21.34）：默认开，仅显式存 false 才关
      var rn = null;
      if (this.Dbase) { try { rn = this.Dbase.read(this.dbK('bili_rel_auto_next')); } catch (e) {} }
      this.relAutoNextOn = (rn === false) ? false : true;
    },
    writeAutoPlayState: function () {
      if (!this.Dbase) return;
      try { this.Dbase.write(this.dbK('bili_collection_auto_play'), { on: this.autoPlayOn, mode: this.autoPlayMode }); } catch (e) {}
    },
    // ★ 连播上下文：合集/UP空间/我的集合/分P列表，以及详情弹窗里打开的多P视频。
    //   分P 的队列项用 bvid + page_index 共同标识（同一 bvid 下每 P 一项）。
    isMultiPageContext: function () {
      // 必须详情弹窗开着：关闭后 currentVideo/detailPages 仍残留，若继续认作连播源，
      // 回到合集/UP空间点连播会错误地建出上一个多P视频的队列
      return !!(this.showModal && this.currentVideo && Array.isArray(this.detailPages) && this.detailPages.length > 1);
    },
    buildPageQueueItems: function (video, pages) {
      var out = [];
      if (!video || !video.bvid || !Array.isArray(pages)) return out;
      for (var i = 0; i < pages.length; i++) {
        var pg = pages[i];
        if (!pg) continue;
        out.push({
          bvid: video.bvid,
          page_index: i,
          title: pg.title || video.title || '',
          author: video.author || '',
          cover: video.cover || '',
          play: video.play || 0,
          danmaku: video.danmaku || 0,
          duration: pg.duration || video.duration || 0,
          is_page: true
        });
      }
      return out;
    },
    getAutoPlaySource: function () {
      // 详情弹窗内联分集列表优先：用户正在看的这个多P视频就是本次连播范围
      if (this.isMultiPageContext()) return this.buildPageQueueItems(this.currentVideo, this.detailPages);
      if (this.tab === 'pages' && this.currentVideo && Array.isArray(this.currentPages) && this.currentPages.length) {
        return this.buildPageQueueItems(this.currentVideo, this.currentPages);
      }
      if (this.tab === 'collection' || this.tab === 'up_space' || this.tab === 'local_set') return this.videos || [];
      return [];
    },
    isAutoPlayListTab: function () {
      return this.getAutoPlaySource().length > 0;
    },
    autoPlayListCount: function () {
      return this.getAutoPlaySource().length;
    },
    isPageQueueSource: function () {
      return this.isMultiPageContext() || this.tab === 'pages';
    },
    queueItemKey: function (it) {
      if (!it || !it.bvid) return '';
      return String(it.bvid) + '#' + String(Number(it.page_index) || 0);
    },
    currentAutoPlayPointer: function () {
      if (this.isMultiPageContext()) return { bvid: this.currentVideo.bvid, page_index: this.detailActivePageIndex() };
      if (this.tab === 'pages' && this.currentVideo) return { bvid: this.currentVideo.bvid, page_index: 0 };
      return { bvid: '', page_index: 0 };
    },
    writeAutoNextQueue: function (currentBvid, currentPageIndex) {
      if (!this.Dbase) return;
      try {
        var list = [];
        var src = this.getAutoPlaySource();
        for (var i = 0; i < src.length; i++) {
          var it = src[i];
          if (it && it.bvid) list.push({
            bvid: it.bvid,
            page_index: Number(it.page_index) || 0,
            title: it.title || '',
            author: it.author || '',
            cover: it.cover || '',
            play: it.play || 0,
            danmaku: it.danmaku || 0,
            duration: it.duration || 0
          });
        }
        var cur = currentBvid || '';
        var curPi = Number(currentPageIndex) || 0;
        if (!cur) {
          // 未指定当前视频时尽量保留旧队列指针，避免顺序连播回跳
          try {
            var old = this.Dbase.read(this.dbK('bili_auto_next_queue'));
            if (old && typeof old === 'object' && old.currentBvid) {
              cur = old.currentBvid;
              curPi = Number(old.currentPageIndex) || 0;
            }
          } catch (e) {}
        }
        // 指针不在新队列里（切了合集/视频）→ 置空，让连播从队首按当前播放事件重新定位
        if (cur) {
          var want = this.queueItemKey({ bvid: cur, page_index: curPi });
          var found = false;
          for (var j = 0; j < list.length; j++) {
            if (this.queueItemKey(list[j]) === want) { found = true; break; }
          }
          if (!found) { cur = ''; curPi = 0; }
        }
        this.Dbase.write(this.dbK('bili_auto_next_queue'), {
          mode: this.autoPlayMode || 'seq', videos: list,
          currentBvid: cur, currentPageIndex: curPi
        });
      } catch (e) {}
    },
    // ★ 后台听开始时对齐连播队列指针：本 P 在队列里才挪（不在=非本列表，保持原位）
    syncAutoNextQueueCurrent: function (v) {
      if (!this.Dbase || !v || !v.bvid) return;
      try {
        var q = this.Dbase.read(this.dbK('bili_auto_next_queue'));
        if (!q || !Array.isArray(q.videos)) return;
        var want = this.queueItemKey(v);
        var curKey = this.queueItemKey({ bvid: q.currentBvid, page_index: q.currentPageIndex });
        if (!want || curKey === want) return;
        var hit = false;
        for (var i = 0; i < q.videos.length; i++) {
          if (this.queueItemKey(q.videos[i]) === want) { hit = true; break; }
        }
        if (!hit) return;
        q.currentBvid = v.bvid;
        q.currentPageIndex = Number(v.page_index) || 0;
        this.Dbase.write(this.dbK('bili_auto_next_queue'), q);
      } catch (e) {}
    },
    toggleCollectionAutoPlay: function () {
      if (!this.isAutoPlayListTab()) return;
      this.autoPlayOn = !this.autoPlayOn;
      if (this.autoPlayOn) {
        var cur = this.currentAutoPlayPointer();
        this.writeAutoNextQueue(cur.bvid, cur.page_index);
        this.showToast('已开启连续播放：' + (this.autoPlayMode === 'random' ? '随机' : '顺序'));
      } else {
        this.turnOffAutoPlay();
      }
      this.writeAutoPlayState();
    },
    setAutoPlayMode: function (mode) {
      if (!this.autoPlayOn) return;
      this.autoPlayMode = (mode === 'random') ? 'random' : 'seq';
      this.writeAutoPlayState();
      var cur = this.currentAutoPlayPointer();
      this.writeAutoNextQueue(cur.bvid, cur.page_index);
    },
    // ★ 后台听合集（2026-10-23）：整个合集直接转后台音频连播，播控（HOME 面板
    //   迷你播控 / /lmc/cmd / 18090）经命令转发可切上一集/下一集/暂停续播。
    //   播放链路沿用单视频后台听（页面 own 的 videoPlayer.playAudio + 轮询），
    //   连播队列沿用 bili_auto_next_queue——合集的音乐视频就是拿来当歌单听的。
    isCollectionBackgroundActive: function () {
      var state = this.readDesktopPlayerState();
      if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) return false;
      // 引擎 own（合集后台听 play_list 版）：状态由引擎维护，页面退出也在播
      if (!(state.nowPlaying && state.nowPlaying.pageOwn)) return !!(state.playing || state.paused);
      // bilis 页 own（单视频后台听）：以本页播放标志为准
      return !!(this.bgAudioPlaying || this.bgAudioPaused);
    },
    listenCollectionBackground: function () {
      if (!this.isAutoPlayListTab()) return;
      if (this.isCollectionBackgroundActive()) {
        var st = this.readDesktopPlayerState();
        if (st && st.nowPlaying && !st.nowPlaying.pageOwn) {
          try {
            var selfSt = this;
            var stopAt = function (port) {
              return selfSt.Fetch.fetch('http://127.0.0.1:' + port + '/lmc/queue', {
                method: 'POST', timeout: 3,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'stop_bg' })
              });
            };
            stopAt(18090).catch(function () { try { stopAt(18093).catch(function () {}); } catch (e2) {} });
          } catch (e) {}
        }
        this.stopBiliBackgroundAudio();
        this.showToast('已停止后台听');
        return;
      }
      var src = this.getAutoPlaySource();
      if (!src.length) { this.showToast('列表还没加载好'); return; }
      if (!this.autoPlayOn) {
        this.autoPlayOn = true;
        this.writeAutoPlayState();
      }
      var pageSrc = this.isPageQueueSource();
      var songs = [];
      for (var i = 0; i < src.length; i++) {
        var v = src[i];
        if (!v) continue;
        if (v.is_user || v.is_fav_folder || v.is_bangumi) continue;
        var pi = Number(v.page_index) || 0;
        songs.push({
          // 同一 bvid 的多个分P必须在引擎队列里有唯一 song_mid，否则切歌/恢复会认错P
          song_mid: v.bvid ? (pageSrc ? (v.bvid + '_p' + (pi + 1)) : v.bvid) : ('bili_' + (v.localVideo || '')),
          bvid: v.bvid || '',
          page_index: pi,
          title: v.title || 'Bilibili 视频',
          singer_text: v.author || 'Bilibili',
          cover: this.fixCover(v.localCover || v.cover || ''),
          duration: v.duration || 0,
          sourceType: 'bili_video',
          platform: 'bili',
          is_local: !!v.is_local,
          local_path: v.localVideo || '',
          bg_key: this.getBackgroundAudioKeyForVideo(v)
        });
      }
      if (!songs.length) { this.showToast('没有可后台播的视频'); return; }
      // 起始位置 = 当前正在看/选中的那一P；不在队列里则从第一个开始
      var cur = this.currentAutoPlayPointer();
      var startIndex = 0;
      for (var si = 0; si < songs.length; si++) {
        if (cur.bvid && songs[si].bvid === cur.bvid && songs[si].page_index === (Number(cur.page_index) || 0)) {
          startIndex = si; break;
        }
      }
      // 对齐页面 own 兜底用的连播队列（引擎 own 时用不到，但退出引擎后仍可续）
      try { this.writeAutoNextQueue(cur.bvid, cur.page_index); } catch (eQ) {}
      this.stopBiliBackgroundAudio();   // 先清本页 own 的旧后台听，防双声
      this.showToast((pageSrc ? '后台听分P：共 ' + songs.length + ' P' : '后台听合集：共 ' + songs.length + ' 集') + '，退出页面也连播');
      // 铁律：数据通信用 cpp 层 HTTP（18093 /lmc/queue，POST body JSON）
      var self2 = this;
      // ★ v1.22.4 超时压到 2.5s：引擎服务不在时尽快兜底，别让用户干等 5 秒
      // ★ 2026-11-07：LoliAPP 2.0.98 起本体播控并入唯一 18090 服务（原生
      // HttpServer 单例），先打 18090，未起再退 18093（LoliMedia 引擎，老版本）
      var payload = JSON.stringify({
        action: startIndex > 0 ? 'play_list_at' : 'play_list',
        list: songs, index: startIndex,
        mode: this.autoPlayMode === 'random' ? 'random' : 'seq'
      });
      var post = function (port) {
        return self2.Fetch.fetch('http://127.0.0.1:' + port + '/lmc/queue', {
          method: 'POST', timeout: 2.5,
          headers: { 'Content-Type': 'application/json' },
          body: payload
        });
      };
      post(18090).then(function (res) {
        if (res && res.ok) { self2.showToast('后台听已交给引擎，稍等出声'); return null; }
        return post(18093);
      }).then(function (res) {
        if (res === null) return;
        if (res && res.ok) { self2.showToast('后台听已交给引擎，稍等出声'); return; }
        self2.startCollectionBgFallback(songs, 'HTTP ' + (res ? res.status : '?'), startIndex);
      }).catch(function () { self2.startCollectionBgFallback(songs, '引擎服务不可用', startIndex); });
    },
    // ★ v1.22.4 引擎服务不可用兜底（真机实锤：应用被宿主恢复到哔哩页时 desktop 页
    //   从未 onLoad，18093 不监听 → 「后台听启动失败」）。诊断依据：新进程日志里
    //   page_on_show/startup_sequence_done 均为 0、netstat 只有 LoliAPP 的 18090。
    //   转本页 own 的后台听（与单视频后台听同一链路 + bili_auto_next_queue 连播），
    //   至少能听；此模式下引擎不在，退出哔哩页会随页面一起停。
    startCollectionBgFallback: function (songs, why, startIndex) {
      if (!songs || !songs.length) { this.showToast('后台听启动失败：' + why); return; }
      var si = Number(startIndex) || 0;
      if (si < 0 || si >= songs.length) si = 0;
      var first = songs[si];
      if (!first || (!first.bvid && !first.local_path)) { this.showToast('后台听启动失败：' + why); return; }
      // 连播队列：本页 own 的续集取 bili_auto_next_queue（consumeAutoNextBackground）
      try { this.writeAutoNextQueue(first.bvid, first.page_index); } catch (e) {}
      var v = {
        bvid: first.bvid || '',
        page_index: Number(first.page_index) || 0,
        title: first.title || '',
        author: first.singer_text || '',
        cover: first.cover || '',
        duration: first.duration || 0,
        is_local: !!first.is_local,
        localVideo: first.local_path || ''
      };
      try {
        this.startBiliBackgroundAudio(v);
        this.showToast('引擎未就绪（' + why + '），已用页面后台播放，退出页面会停止');
      } catch (e2) {
        this.showToast('后台听启动失败：' + why);
      }
    },
    turnOffAutoPlay: function () {
      this.autoPlayOn = false;
      this.autoPlayMode = 'seq';
      if (this.Dbase) {
        try { this.Dbase.write(this.dbK('bili_collection_auto_play'), { on: false, mode: 'seq' }); } catch (e) {}
        try { this.Dbase.write(this.dbK('bili_auto_next_queue'), null); } catch (e) {}
      }
    },
    goSearchLanding: function () {
      this.tab = 'search_landing'; this.videos = []; this.tipText = ''; this.loadSearchHistory();
    },
    goFeed: function () { this.tab = 'feed'; this.resetListPage('feed'); this.pageMap.feed.offset = ''; this.getFeed(); },

    goHistoryFromModal: function () { this.goHistory(); },
    goFavFromModal: function () { this.goFav(); },
    goFeedFromModal: function () { this.goFeed(); },

    // ===== Bilibili Direct API Helpers =====
    getBiliCookies: function () {
      var parts = [];
      var c = this.credentials;
      if (c) {
        if (c.sessdata) parts.push('SESSDATA=' + c.sessdata);
        if (c.bili_jct) parts.push('bili_jct=' + c.bili_jct);
        if (c.dedeuserid) parts.push('DedeUserID=' + c.dedeuserid);
        if (c.ckMd5) parts.push('DedeUserID__ckMd5=' + c.ckMd5);
        if (c.sid) parts.push('sid=' + c.sid);
      }
      // 设备指纹 Cookie：未登录也要带，否则被风控（-352 / HTML 错误页）
      var b = this.buvidState;
      if (b) {
        if (b.buvid3) parts.push('buvid3=' + b.buvid3);
        if (b.buvid4) parts.push('buvid4=' + b.buvid4);
        if (b.b_nut) parts.push('b_nut=' + b.b_nut);
        if (b.buvid_fp) parts.push('buvid_fp=' + b.buvid_fp);
      } else if (c && c.buvid3) {
        parts.push('buvid3=' + c.buvid3);
      }
      if (this.biliTicket) parts.push('bili_ticket=' + this.biliTicket);
      return parts.join('; ');
    },
    getBiliHeaders: function (extra) {
      var h = {
        'User-Agent': BROWSER_UA,
        'Referer': 'https://www.bilibili.com'
      };
      var ck = this.getBiliCookies();
      if (ck) h['Cookie'] = ck;
      if (extra) for (var k in extra) h[k] = extra[k];
      return h;
    },
    // 回调 URL 里 SESSDATA 的编码层数不固定，先解到底再按 Cookie 规范重新转义。
    // 裸逗号在 Cookie 头里非法，B站 CDN 会直接返回 400。
    normalizeSessdata: function (raw) {
      if (!raw) return '';
      var v = String(raw);
      for (var i = 0; i < 3; i++) {
        var d;
        try { d = decodeURIComponent(v); } catch (e) { break; }
        if (d === v) break;
        v = d;
      }
      return v.replace(/%/g, '%25').replace(/,/g, '%2C').replace(/\*/g, '%2A');
    },
    decodeBiliCookieValue: function (value) {
      value = String(value || '');
      try { return decodeURIComponent(value); } catch (e) { return value; }
    },
    getBiliCredentialFieldName: function (name) {
      var key = String(name || '').replace(/[-\s]/g, '_').toLowerCase();
      if (key === 'sessdata') return 'sessdata';
      if (key === 'bili_jct') return 'bili_jct';
      if (key === 'dedeuserid' || key === 'dede_user_id') return 'dedeuserid';
      if (key === 'buvid3') return 'buvid3';
      if (key === 'refresh_token' || key === 'refreshtoken') return 'refresh_token';
      if (key === 'dedeuserid__ckmd5') return 'ckMd5';
      if (key === 'sid') return 'sid';
      return '';
    },
    parseBiliCredentialText: function (text, result, foundNames) {
      text = String(text || '');
      if (!text) return;
      var candidates = [text];
      var decoded = text;
      for (var di = 0; di < 2; di++) {
        var next;
        try { next = decodeURIComponent(decoded); } catch (e) { break; }
        if (!next || next === decoded) break;
        candidates.push(next);
        decoded = next;
      }
      for (var ci = 0; ci < candidates.length; ci++) {
        var source = candidates[ci].replace(/&amp;/ig, '&');
        var delimiters = ['?', '&', '#', ';', '\r', '\n', '\t', ' '];
        for (var si = 0; si < delimiters.length; si++) source = source.split(delimiters[si]).join(';');
        var parts = source.split(';');
        for (var pi = 0; pi < parts.length; pi++) {
          var equalAt = parts[pi].indexOf('=');
          if (equalAt <= 0) continue;
          var name = parts[pi].slice(0, equalAt);
          var rawValue = parts[pi].slice(equalAt + 1);
          try { name = decodeURIComponent(name); } catch (e2) {}
          var field = this.getBiliCredentialFieldName(name);
          if (!field) continue;
          if (foundNames && foundNames.indexOf(name) < 0) foundNames.push(name);
          if (!result[field] && rawValue) result[field] = rawValue;
        }
      }
    },
    getFetchResponseHeader: function (response, wantedName) {
      var headers = response && response.headers;
      if (!headers || typeof headers !== 'object') return '';
      var wanted = String(wantedName || '').toLowerCase();
      var keys = Object.keys(headers);
      for (var i = 0; i < keys.length; i++) {
        if (String(keys[i]).toLowerCase() === wanted) return String(headers[keys[i]] || '');
      }
      return '';
    },
    mergeBiliCredentials: function (base, extra) {
      var out = base || {};
      extra = extra || {};
      var fields = ['sessdata', 'bili_jct', 'dedeuserid', 'buvid3', 'refresh_token', 'ckMd5', 'sid'];
      for (var i = 0; i < fields.length; i++) {
        if (!out[fields[i]] && extra[fields[i]]) out[fields[i]] = extra[fields[i]];
      }
      return out;
    },
    extractLoginCredentials: function (payload) {
      payload = payload && typeof payload === 'object' ? payload : {};
      var result = { sessdata: '', bili_jct: '', dedeuserid: '', buvid3: '', refresh_token: '', ckMd5: '', sid: '' };
      var seen = [];
      var self = this;
      var preferred = ['credentials', 'data', 'result', 'cookie_info', 'cookies'];
      function setValue(field, value) {
        if (!field || result[field] || value === null || typeof value === 'undefined') return;
        value = String(value).trim();
        if (value) result[field] = value;
      }
      function visit(value, depth) {
        if (!value || depth > 8) return;
        if (Array.isArray(value)) {
          for (var ai = 0; ai < value.length; ai++) visit(value[ai], depth + 1);
          return;
        }
        if (typeof value !== 'object' || seen.indexOf(value) >= 0) return;
        seen.push(value);
        var keys = Object.keys(value);
        for (var i = 0; i < keys.length; i++) {
          var field = self.getBiliCredentialFieldName(keys[i]);
          if (field && typeof value[keys[i]] !== 'object') setValue(field, value[keys[i]]);
        }
        if (typeof value.name === 'string' && typeof value.value !== 'undefined') {
          setValue(self.getBiliCredentialFieldName(value.name), value.value);
        }
        for (var ti = 0; ti < keys.length; ti++) {
          var textKey = String(keys[ti]).toLowerCase();
          var textValue = value[keys[ti]];
          if (typeof textValue === 'string' &&
              (textKey === 'url' || textKey === 'cookie' || textKey === 'cookies' || textKey === 'cookie_string')) {
            self.parseBiliCredentialText(textValue, result);
          }
        }
        for (var pi = 0; pi < preferred.length; pi++) {
          if (Object.prototype.hasOwnProperty.call(value, preferred[pi])) visit(value[preferred[pi]], depth + 1);
        }
        for (var ri = 0; ri < keys.length; ri++) {
          if (preferred.indexOf(keys[ri]) < 0) visit(value[keys[ri]], depth + 1);
        }
      }
      visit(payload, 0);
      result.sessdata = this.normalizeSessdata(result.sessdata);
      result.bili_jct = this.decodeBiliCookieValue(result.bili_jct);
      result.dedeuserid = this.decodeBiliCookieValue(result.dedeuserid);
      result.buvid3 = this.decodeBiliCookieValue(result.buvid3);
      result.refresh_token = this.decodeBiliCookieValue(result.refresh_token);
      return result;
    },
    // 扫码登录不能带旧 Cookie，否则会拿到上一个账号的会话
    getLoginHeaders: function () {
      return {
        'User-Agent': BROWSER_UA,
        'Referer': 'https://passport.bilibili.com'
      };
    },
    getCsrf: function () {
      return (this.credentials && this.credentials.bili_jct) ? this.credentials.bili_jct : '';
    },
    // 持久化设备指纹（跨重启复用，等同于"这台笔永远是同一台设备"）
    saveBuvidState: function () {
      var b = this.buvidState;
      if (!b || !b.buvid3) return;
      if (this.Dbase) {
        try { this.Dbase.write(this.dbK('bili_buvid'), b); } catch (e) {}
      }
      // 兼容旧的 credentials.buvid3 字段
      if (this.credentials && !this.credentials.buvid3) {
        this.credentials.buvid3 = b.buvid3;
        if (this.Dbase) try { this.Dbase.write(this.dbK('bili_credentials'), this.credentials); } catch (e) {}
      }
    },
    // 从盘上恢复设备指纹（同步读盘，一次性）
    loadBuvidState: function () {
      if (this.buvidState && this.buvidState.buvid3) return true;
      if (this.Dbase) {
        try {
          var b = this.Dbase.read(this.dbK('bili_buvid'));
          if (b && b.buvid3) {
            this.buvidState = { buvid3: b.buvid3, buvid4: b.buvid4 || '', b_nut: b.b_nut || '', buvid_fp: b.buvid_fp || '' };
            return true;
          }
        } catch (e) {}
      }
      // 旧数据里只有 buvid3
      if (this.credentials && this.credentials.buvid3) {
        this.buvidState = { buvid3: this.credentials.buvid3, buvid4: '', b_nut: '', buvid_fp: '' };
        return true;
      }
      return false;
    },
    /**
     * 备齐设备指纹 Cookie（buvid3/buvid4/b_nut/buvid_fp）。
     * 优先级：内存 → 盘 → 种子 → spi 现领（下策）。
     * 未登录也要带指纹，否则搜索/空间/写接口被风控。
     */
    ensureBuvid3: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      if (!this.Fetch) { cb(false); return; }
      if (this.loadBuvidState()) { cb(true); return; }
      var self = this;
      // 种子兜底：至少有个稳定的身份，避免每次现领换"新设备"
      if (SEED_BUVID && SEED_BUVID.buvid3) {
        self.buvidState = { buvid3: SEED_BUVID.buvid3, buvid4: SEED_BUVID.buvid4 || '', b_nut: SEED_BUVID.b_nut || '', buvid_fp: SEED_BUVID.buvid_fp || '' };
        self.saveBuvidState();
        cb(true);
        return;
      }
      self.Fetch.fetch('https://api.bilibili.com/x/frontend/finger/spi', {
        method: 'GET',
        timeout: 10,
        headers: self.getBiliHeaders({
          'Referer': 'https://www.bilibili.com'
        })
      }).then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          var buvid3 = data && data.data ? (data.data.b_3 || data.data.buvid || '') : '';
          if (buvid3) {
            // b_nut 是"首次访问时间戳"，服务端不下发，自己写
            self.buvidState = { buvid3: buvid3, buvid4: (data.data.b_4 || ''), b_nut: String(Math.round(Date.now() / 1000)), buvid_fp: '' };
            self.saveBuvidState();
            cb(true);
            return;
          }
        } catch (e) {}
        cb(false);
      }).catch(function () { cb(false); });
    },
    /**
     * 拿 wbi 签名密钥（img_key/sub_key，从 nav 的图片 URL 里抠文件名）。
     * nav 未登录也回 -101 但照样带 wbi_img，所以不校验 code。
     */
    ensureWbiKeys: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      if (this.wbiKeys && this.wbiKeys.imgKey && this.wbiKeys.subKey) { cb(true); return; }
      var self = this;
      self.Fetch.fetch('https://api.bilibili.com/x/web-interface/nav', {
        method: 'GET',
        timeout: 10,
        headers: self.getBiliHeaders()
      }).then(function (res) {
        try {
          var d = JSON.parse(self.resText(res));
          var img = d && d.data && d.data.wbi_img;
          if (img) {
            self.wbiKeys = { imgKey: keyFromUrl(img.img_url), subKey: keyFromUrl(img.sub_url) };
            cb(!!(self.wbiKeys.imgKey && self.wbiKeys.subKey));
            return;
          }
        } catch (e) {}
        cb(false);
      }).catch(function () { cb(false); });
    },
    /**
     * 生成带 wbi 签名的请求 URL。拿不到密钥时退回未签名（透传普通 query）。
     */
    signedBiliUrl: function (url, params, done) {
      var cb = (typeof done === 'function') ? done : function () {};
      var self = this;
      self.ensureBuvid3(function () {
        self.ensureWbiKeys(function (ok) {
          if (!ok) {
            var q = [];
            for (var k in params) {
              if (params[k] === undefined || params[k] === null) continue;
              q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
            }
            cb(url + (q.length ? '?' + q.join('&') : ''));
            return;
          }
          var query = encWbi(params, self.wbiKeys.imgKey, self.wbiKeys.subKey);
          cb(url + '?' + query);
        });
      });
    },
    /**
     * 备好 bili_ticket（Cookie 里的 JWT，3 天有效，写接口降风控概率）。
     * 算法：hexsign = HMAC-SHA256(key='XgwSnGZ1p', msg='ts'+ts)。
     * 拿不到不致命（只是少一个降分项），只记日志不抛。
     */
    ensureBiliTicket: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      var nowSec = Math.round(Date.now() / 1000);
      var TTL = 259200 - 21600; // 3 天有效，提前 6 小时换新
      if (this.biliTicket && (nowSec - this.ticketCreatedAt) < TTL) { cb(true); return; }
      if (!this.Fetch) { cb(false); return; }
      var self = this;
      var hexsign = hmacSha256Hex('XgwSnGZ1p', 'ts' + nowSec);
      var url = 'https://api.bilibili.com/bapis/bilibili.api.ticket.v1.Ticket/GenWebTicket'
        + '?key_id=ec02&hexsign=' + hexsign
        + '&context%5Bts%5D=' + nowSec
        + '&csrf=' + (self.getCsrf() || '');
      self.Fetch.fetch(url, {
        method: 'POST',
        timeout: 20,
        headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
        body: ''
      }).then(function (res) {
        try {
          var d = JSON.parse(self.resText(res));
          if (d && d.code === 0 && d.data && d.data.ticket) {
            self.biliTicket = d.data.ticket;
            self.ticketCreatedAt = d.data.created_at || nowSec;
            cb(true);
            return;
          }
        } catch (e) {}
        cb(false);
      }).catch(function () { cb(false); });
    },
    formatBiliActionError: function (prefix, data, fallback) {
      var code = (data && typeof data.code !== 'undefined') ? data.code : '';
      var msg = (data && data.message) ? data.message : (fallback || '请求失败');
      return prefix + ': ' + msg + (code !== '' ? ' (code=' + code + ')' : '');
    },

    eatEvent: function () {},
    clearPendingRelatedTimer: function () {
      if (this.pendingRelatedTimer) { clearTimeout(this.pendingRelatedTimer); this.pendingRelatedTimer = null; }
    },
    setPendingRelated: function (v) {
      if (!v || !v.bvid) return;
      this.pendingRelatedVideo = v;
      this.pendingRelatedTry = 0;
      this.clearPendingRelatedTimer();
      if (this.Dbase) {
        try { this.Dbase.write(this.dbK('bili_pending_related'), { bvid: v.bvid, title: v.title || '', author: v.author || '', cover: v.cover || '', play: v.play || 0 }); } catch (e) {}
      }
    },
    consumePendingRelated: function () {
      if (!this.Dbase || this.pendingRelatedVideo) return;
      try {
        var v = this.Dbase.read(this.dbK('bili_pending_related'));
        if (v && typeof v === 'object' && v.bvid) {
          try { this.Dbase.write(this.dbK('bili_pending_related'), null); } catch (e) {}
          this.pendingRelatedVideo = { bvid: v.bvid, title: v.title || '', author: v.author || '', cover: v.cover || '', play: v.play || 0, danmaku: 0 };
        }
      } catch (e) {}
    },
    tryPlayPendingRelated: function () {
      var self = this;
      if (!self.pendingRelatedVideo) return;
      if (!self.Fetch || self.isLoading) {
        self.pendingRelatedTry++;
        if (self.pendingRelatedTry > 25) { self.pendingRelatedVideo = null; self.pendingRelatedTry = 0; self.clearPendingRelatedTimer(); return; }
        self.clearPendingRelatedTimer();
        self.pendingRelatedTimer = setTimeout(function () { self.consumePendingRelated(); self.tryPlayPendingRelated(); }, 200);
        return;
      }
      var v = self.pendingRelatedVideo;
      self.pendingRelatedVideo = null;
      self.pendingRelatedTry = 0;
      self.clearPendingRelatedTimer();
      self.playBiliVideo(v);
    },
    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatPlay: function (v) {
      if (!v || v.is_user) return '';
      if (v.is_fav_folder) return '';
      if (v.is_bangumi) return v.ep_size ? (v.ep_size + ' 集') : '';
      return this.formatNum(v.play);
    },
    resText: function (r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    normalizeKbData: function (d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text === 'string') return d.text;
        if (typeof d.data === 'string') return d.data;
        if (typeof d.key === 'string') return d.key;
      }
      return '';
    },
    safeName: function (s) {
      if (!s) return 'untitled';
      return s.replace(/[\/\\:*?"<>|]/g, '_').substring(0, 80);
    },
    sanitizeUrl: function (url) {
      return url;
    },
    normalizeDurationToMs: function (duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    backgroundListenButtonText: function () {
      var v = this.currentBackgroundListenVideo();
      if (!v) return '后台听';
      if (this.isCurrentVideoBackgroundAudio(v) && (this.bgAudioPlaying || this.bgAudioPaused)) {
        return '停止后台听';
      }
      return '后台听';
    },
    readDesktopPlayerState: function () {
      if (!this.Dbase) return null;
      try {
        var state = this.Dbase.read('desktop_player_state');
        return state && typeof state === 'object' ? state : null;
      } catch (e) {}
      return null;
    },
    isBiliBackgroundAudio: function (song) {
      return !!(song && (song.sourceType === 'bili_video' || song.platform === 'bili'));
    },
    getBackgroundAudioKeyForVideo: function (v) {
      if (!v) return '';
      if (v.is_local && v.localVideo) return 'local:' + v.localVideo;
      if (v.is_bangumi_ep && v.ep_id) return 'ep:' + v.ep_id;
      if (v.bvid) return 'bvid:' + v.bvid + '#p' + (Number(v.page_index) || 0);
      if (v.aid) return 'aid:' + v.aid;
      return '';
    },
    getBackgroundAudioKeyForNowPlaying: function (song) {
      if (!song) return '';
      if (song.bg_key) return song.bg_key;
      if (song.is_local && song.local_path) return 'local:' + song.local_path;
      if (song.ep_id) return 'ep:' + song.ep_id;
      if (song.bvid) return 'bvid:' + song.bvid + '#p' + (Number(song.page_index) || 0);
      if (song.aid) return 'aid:' + song.aid;
      if (song.song_mid) return String(song.song_mid);
      return '';
    },
    currentBackgroundListenVideo: function () {
      var v = this.currentVideo;
      if (!v) return v;
      if (!this.isMultiPageContext()) return v;
      var pi = this.detailActivePageIndex();
      var out = {};
      for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) out[k] = v[k]; }
      out.page_index = pi;
      var pg = this.detailPages[pi];
      if (pg) {
        out.page_title = pg.title || '';
        if (pg.duration) out.duration = pg.duration;
      }
      return out;
    },
    isCurrentVideoBackgroundAudio: function (v) {
      if (!v || !this.isBiliBackgroundAudio(this.bgNowPlaying)) return false;
      var currentKey = this.getBackgroundAudioKeyForVideo(v);
      var playingKey = this.getBackgroundAudioKeyForNowPlaying(this.bgNowPlaying);
      return !!currentKey && currentKey === playingKey;
    },
    resetBackgroundAudioLocalState: function () {
      this.bgAudioPlaying = false;
      this.bgAudioPaused = false;
      this.bgAudioPosition = 0;
      this.bgAudioDuration = 0;
      this.bgNowPlaying = {};
      this.bgStateCache = '';
    },
    restoreBackgroundAudioState: function () {
      var state = this.readDesktopPlayerState();
      if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) {
        this.stopBackgroundAudioInfoPolling();
        this.resetBackgroundAudioLocalState();
        return;
      }
      this.bgNowPlaying = state.nowPlaying || {};
      this.bgAudioPlaying = !!state.playing;
      this.bgAudioPaused = !!state.paused;
      this.bgAudioPosition = Number(state.position || 0);
      this.bgAudioDuration = this.normalizeDurationToMs(state.duration || this.bgNowPlaying.duration || 0);
      if (this.bgNowPlaying) {
        this.bgNowPlaying.duration = this.normalizeDurationToMs(this.bgNowPlaying.duration);
      }
      this.bgStateCache = JSON.stringify(state);
      if (this.videoPlayer && this.bgAudioPlaying) {
        try {
          if (this.videoPlayer.isAudioPlaying && this.videoPlayer.isAudioPlaying()) {
            this.startBackgroundAudioInfoPolling();
          }
        } catch (e) {}
      }
    },
    syncBackgroundAudioState: function () {
      if (!this.Dbase || !this.isBiliBackgroundAudio(this.bgNowPlaying)) return;
      var state = {
        playing: this.bgAudioPlaying,
        paused: this.bgAudioPaused,
        position: this.bgAudioPosition,
        duration: this.bgAudioDuration,
        mode: 0,
        volume: 1,
        nowPlaying: this.bgNowPlaying
      };
      var nextStr = JSON.stringify(state);
      if (nextStr === this.bgStateCache) return;
      this.bgStateCache = nextStr;
      try { this.Dbase.write('desktop_player_state', state); } catch (e) {}
    },
    clearBackgroundAudioStoredState: function () {
      if (!this.Dbase) return;
      try {
        var state = this.Dbase.read('desktop_player_state');
        if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) return;
      } catch (e) {}
      try { this.Dbase.write('desktop_player_state', null); } catch (e) {}
      try { this.Dbase.write('system_current_song', null); } catch (e) {}
    },
    stopBackgroundAudioInfoPolling: function () {
      if (this.audioInfoTimer) {
        clearInterval(this.audioInfoTimer);
        this.audioInfoTimer = null;
      }
    },
    startBackgroundAudioInfoPolling: function () {
      this.stopBackgroundAudioInfoPolling();
      if (!this.videoPlayer || !this.isBiliBackgroundAudio(this.bgNowPlaying)) return;
      var self = this;
      var lastPosition = Number(this.bgAudioPosition || 0);
      var lastPlayingState = !!this.bgAudioPlaying;
      this.audioInfoTimer = setInterval(function () {
        self.consumeBiliBgCommand();
        if (!self.videoPlayer || !self.isBiliBackgroundAudio(self.bgNowPlaying)) return;
        var info = null;
        var isPlaying = false;
        try {
          info = self.videoPlayer.getAudioInfo ? self.videoPlayer.getAudioInfo() : null;
          isPlaying = self.videoPlayer.isAudioPlaying ? self.videoPlayer.isAudioPlaying() : false;
        } catch (e) {
          return;
        }
        if (info) {
          self.bgAudioPosition = Number(info.position || 0);
          if (info.duration && info.duration > 0) self.bgAudioDuration = self.normalizeDurationToMs(info.duration);
        }
        if (isPlaying) {
          self.bgAudioPlaying = true;
          self.bgAudioPaused = false;
          if (self.bgAudioPosition > 0) lastPosition = self.bgAudioPosition;
          lastPlayingState = true;
          self.syncBackgroundAudioState();
          return;
        }
        var stored = self.readDesktopPlayerState();
        if (stored && self.isBiliBackgroundAudio(stored.nowPlaying) &&
          self.getBackgroundAudioKeyForNowPlaying(stored.nowPlaying) === self.getBackgroundAudioKeyForNowPlaying(self.bgNowPlaying)) {
          if (stored.paused && !stored.playing) {
            self.bgAudioPlaying = false;
            self.bgAudioPaused = true;
            self.bgAudioPosition = Number(stored.position || self.bgAudioPosition || 0);
            self.bgAudioDuration = self.normalizeDurationToMs(stored.duration || self.bgAudioDuration || 0);
            lastPlayingState = false;
            self.syncBackgroundAudioState();
            return;
          }
        }
        var durationMs = self.normalizeDurationToMs(self.bgAudioDuration);
        var ended = false;
        if (self.bgAudioPosition <= 500 && lastPosition > 3000) ended = true;
        if (!ended && durationMs > 0 && self.bgAudioPosition > 0 && self.bgAudioPosition >= durationMs - 2000) ended = true;
        if (!ended && lastPlayingState && lastPosition > 10000) ended = true;
        self.bgAudioPlaying = false;
        self.bgAudioPaused = false;
        if (ended) {
          self.stopBackgroundAudioInfoPolling();
          // ★ 合集连播对接后台听：音频播完取连播队列下一集继续后台放；
          //   没开连播/队列已空才走原有停止路径
          if (self.autoPlayOn && self.consumeAutoNextBackground()) return;
          self.clearBackgroundAudioStoredState();
          self.resetBackgroundAudioLocalState();
          return;
        }
        self.syncBackgroundAudioState();
      }, 500);
    },
    engineBiliBgActive: function () {
      // 引擎（desktop music.js）owns 的 B 站后台听是否正在播/暂停中：读 cpp 层同一 Dbase 快照
      try {
        var state = this.readDesktopPlayerState();
        var np = state && state.nowPlaying;
        return !!(np && np.platform === 'bili' && !np.pageOwn && (state.playing || state.paused));
      } catch (e) { return false; }
    },
    stopBiliBackgroundAudio: function () {
      var state = this.readDesktopPlayerState();
      if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) return;
      this.stopBackgroundAudioInfoPolling();
      if (!this.videoPlayer) this.initBridge();
      if (this.videoPlayer && this.videoPlayer.stopAudio) {
        try { this.videoPlayer.stopAudio(); } catch (e) {}
      }
      this.clearBackgroundAudioStoredState();
      this.resetBackgroundAudioLocalState();
    },
    buildBackgroundAudioMeta: function (v, playUrl) {
      return {
        song_mid: v.bvid || String(v.aid || v.ep_id || Date.now()),
        bvid: v.bvid || '',
        page_index: Number(v.page_index) || 0,
        aid: v.aid || 0,
        ep_id: v.ep_id || 0,
        title: v.page_title || v.title || 'Bilibili 视频',
        singer_text: v.author || (v.is_bangumi_ep ? '番剧' : 'Bilibili'),
        cover: this.fixCover(v.localCover || v.cover || ''),
        duration: v.duration || 0,
        play_url: playUrl,
        quality: 'video-audio',
        sourceType: 'bili_video',
        platform: 'bili',
        pageOwn: true,
        bg_key: this.getBackgroundAudioKeyForVideo(v),
        is_local: !!v.is_local,
        local_path: v.localVideo || ''
      };
    },
    startBackgroundAudioPlayback: function (v, playUrls) {
      if (!v || !playUrls) return;
      if (!this.videoPlayer) this.initBridge();
      if (!this.videoPlayer || !this.videoPlayer.playAudio) {
        this.videoUrl = '后台音频模块不可用';
        return;
      }
      var candidates = this.buildBackgroundAudioCandidates(playUrls);
      if (!candidates.length) {
        this.videoUrl = '未找到可用音频地址';
        return;
      }
      this.stopBackgroundAudioInfoPolling();
      var ok = false;
      var usedUrl = '';
      var durationMs = this.normalizeDurationToMs(v.duration || 0);
      for (var i = 0; i < candidates.length; i++) {
        try {
          if (this.videoPlayer.stopAudio) this.videoPlayer.stopAudio();
        } catch (e) {}
        try {
          ok = !!this.videoPlayer.playAudio(candidates[i], durationMs);
        } catch (e2) {
          ok = false;
        }
        if (ok) {
          usedUrl = candidates[i];
          break;
        }
      }
      if (!ok) {
        this.videoUrl = '后台播放启动失败';
        return;
      }
      this.bgNowPlaying = this.buildBackgroundAudioMeta(v, usedUrl);
      // ★ 连播锚点对齐：直接对某合集视频开后台听时，把队列 currentBvid 拉到本集，
      //   后续后台连播从本集往后走（本集不在队列里不动；没队列不新建——没开过连播）
      if (this.autoPlayOn) this.syncAutoNextQueueCurrent(v);
      this.bgAudioPlaying = true;
      this.bgAudioPaused = false;
      this.bgAudioPosition = 0;
      this.bgAudioDuration = this.normalizeDurationToMs(this.bgNowPlaying.duration || 0);
      this.bgNowPlaying.duration = this.bgAudioDuration;
      if (this.Dbase) {
        try {
          this.Dbase.write('system_current_song', {
            ...this.bgNowPlaying,
            id: this.bgNowPlaying.song_mid,
            name: this.bgNowPlaying.title + ' - ' + this.bgNowPlaying.singer_text,
            cover: this.bgNowPlaying.cover,
            url: usedUrl,
            duration: this.bgNowPlaying.duration,
            quality: this.bgNowPlaying.quality,
            sourceType: this.bgNowPlaying.sourceType,
            platform: this.bgNowPlaying.platform,
            localPath: this.bgNowPlaying.local_path
          });
        } catch (e) {}
      }
      this.syncBackgroundAudioState();
      this.startBackgroundAudioInfoPolling();
      this.videoUrl = '已转为后台播放';
      // 手动点「后台听」时详情弹窗必开着；后台连播自动续集时人可能正浏览别的
      // 详情——那时不关弹窗（closeVideoModal 会把用户正在看的详情一并拆掉）
      if (this.showModal) this.closeVideoModal();
      this.showToast('已开始后台听视频');
    },
    onBackgroundListenClick: function () {
      var v = this.currentBackgroundListenVideo();
      if (!v) return;
      this.restoreBackgroundAudioState();
      if (this.isCurrentVideoBackgroundAudio(v) && (this.bgAudioPlaying || this.bgAudioPaused)) {
        this.stopBiliBackgroundAudio();
        this.videoUrl = '已停止后台播放';
        this.showToast('已停止后台听视频');
        return;
      }
      if (v.is_local && v.localVideo) {
        this.startBackgroundAudioPlayback(v, v.localVideo);
        return;
      }
      if (v.is_bangumi_ep) {
        this.startBangumiBackgroundAudio(v);
        return;
      }
      // ★ 多P详情：点后台听=从当前P起、按连播模式继续听后面的P；先确保队列已建
      if (this.isMultiPageContext()) {
        if (!this.autoPlayOn) {
          this.autoPlayOn = true;
          this.writeAutoPlayState();
        }
        var cur = this.currentAutoPlayPointer();
        try { this.writeAutoNextQueue(cur.bvid, cur.page_index); } catch (eQ) {}
      }
      this.startBiliBackgroundAudio(v);
    },
    startBangumiBackgroundAudio: function (v) {
      if (!this.Fetch) return;
      var self = this;
      var body = {};
      self.videoUrl = '获取中...';
      if (v.ep_id) body.ep_id = Number(v.ep_id);
      if (v.cid) body.cid = Number(v.cid);
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/bangumi/url', {
        method: 'POST',
        timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        var playUrls = self.collectPlayableUrls(data.data, true);
        if (data.code !== 1 || !data.data || !playUrls.length) {
          self.videoUrl = data.error || '无播放地址（可能需要大会员或登录）';
          return;
        }
        self.saveWatchHistory(v, playUrls[0]);
        self.startBackgroundAudioPlayback(v, playUrls);
      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },
    startBiliBackgroundAudio: function (v) {
      if (!this.Fetch || !v || !v.bvid) return;
      var self = this;
      var pageIndex = Number(v.page_index) || 0;
      self.videoUrl = '获取中...';
      var body = {
        bvid: v.bvid,
        page_index: pageIndex,
        force_quality: 16
      };
      var audioReq = self.lmHas('stream')
        ? self.lmStreamReq(v.bvid, pageIndex, 16)
        : self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
            method: 'POST',
            timeout: 15,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
      audioReq.then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) {
          self.videoUrl = '无播放地址';
          return;
        }
        // ★ v1.22.5 总时长：playurl 接口自带 length(ms)（真机实测 212394≈3'32"），
        //   合集列表项的 duration 常为 0 → 播控面板 00:00。接口有时长就直接用，
        //   不再依赖列表项/原生探测（探测只在两者都缺时兜底）。
        var playInfo = data.data || {};
        var durMs = self.extractPlayInfoDurationMs(playInfo);
        // 复制一份并强制写入 page_index：后台播 / 队列 / 播控匹配都以它区分同 bvid 的分P
        var vPlay = {};
        for (var kk in v) { if (Object.prototype.hasOwnProperty.call(v, kk)) vPlay[kk] = v[kk]; }
        vPlay.page_index = pageIndex;
        if (durMs > 0 && !self.normalizeDurationToMs(v.duration || 0)) {
          vPlay.duration = durMs;
          try { v.duration = durMs; } catch (eD) {}   // 连带修列表项（保存历史/队列）
        }
        var primaryUrls = self.collectPlayableUrls(playInfo, true);
        var startPlayback = function (extraUrls) {
          var mergedUrls = primaryUrls.slice();
          if (Array.isArray(extraUrls)) {
            for (var i = 0; i < extraUrls.length; i++) {
              if (extraUrls[i] && mergedUrls.indexOf(extraUrls[i]) === -1) mergedUrls.push(extraUrls[i]);
            }
          }
          if (!mergedUrls.length) {
            self.videoUrl = '无可用音频地址';
            return;
          }
          self.saveWatchHistory(vPlay, mergedUrls[0]);
          self.startBackgroundAudioPlayback(vPlay, mergedUrls);
        };
        if (primaryUrls.length > 0 && self.looksLikeAudioUrl(primaryUrls[0])) {
          startPlayback([]);
          return;
        }
        self.fetchBiliBackgroundFallbackUrls(v).then(function (extraUrls) {
          startPlayback(extraUrls);
        }).catch(function () {
          startPlayback([]);
        });
      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },
    // ★ v1.22.5 从 playurl 响应提取总时长（毫秒）。实测官方线路 /bili/video/url
    //   返回 { length: 212394 }（ms）；兼容其他上游可能给的 timelength/duration。
    extractPlayInfoDurationMs: function (info) {
      if (!info || typeof info !== 'object') return 0;
      var ms = Number(info.length || info.length_ms || info.timelength || info.duration_ms || 0);
      if (ms > 0) return ms;
      var sec = Number(info.duration || 0);
      if (sec > 0) return sec < 3600 ? sec * 1000 : sec;
      return 0;
    },
    unwrapProxyUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      var current = url.trim();
      for (var i = 0; i < 3; i++) {
        var isProxyLike = /proxy|__video_proxy__/i.test(current) || /127\.0\.0\.1|localhost/i.test(current);
        if (!isProxyLike) break;
        var match = current.match(/[?&](?:url|target|target_url|video_url|play_url|download_url)=([^&]+)/i);
        if (!match || !match[1]) break;
        try {
          var decoded = decodeURIComponent(match[1]);
          if (!decoded || decoded === current) break;
          current = decoded;
        } catch (e) {
          break;
        }
      }
      return current;
    },
    appendPlayableUrlCandidate: function (list, raw) {
      if (!Array.isArray(list) || raw === undefined || raw === null) return;
      if (Array.isArray(raw)) {
        for (var i = 0; i < raw.length; i++) this.appendPlayableUrlCandidate(list, raw[i]);
        return;
      }
      if (typeof raw !== 'string') return;
      var current = raw.trim();
      if (!current) return;
      var variants = [current, this.unwrapProxyUrl(current)];
      for (var j = 0; j < variants.length; j++) {
        var url = variants[j];
        if (!url || typeof url !== 'string') continue;
        if (url.indexOf('http') !== 0 && url.indexOf('file://') !== 0 && url.indexOf('/') !== 0) continue;
        if (list.indexOf(url) === -1) list.push(url);
      }
    },
    looksLikeAudioUrl: function (url) {
      if (!url || typeof url !== 'string') return false;
      return /\.(m4a|mp3|aac|flac|wav)(\?|$)/i.test(url) ||
        /[?&](?:mime|type)=audio/i.test(url) ||
        /\/audio\//i.test(url) ||
        /audio/i.test(url);
    },
    // ===== LoliOpen v2 适配层（2026-10-10 读面迁移：hot/search/stream）=====
    // v2 结果重包成旧信封形态的 res（text() 出 {code:1,data} / {code:0,error}），
    // 下游判断/collectPlayableUrls 零改动；v2 不可用（lmV2Has=false）时调用方仍走旧端点。
    lmLegacyOk: function (payload) {
      return { ok: true, status: 200, text: function () { return JSON.stringify({ code: 1, data: payload }); } };
    },
    lmLegacyErr: function (err) {
      var msg = (err && err.message) ? err.message : 'v2 请求失败';
      return { ok: true, status: (err && err.status) || 200, text: function () { return JSON.stringify({ code: 0, error: msg }); } };
    },
    // ==========================================
    // ★ 多上游服务上下文（v0.3 服务目录）：动态桌面入口进来的实例带 _svcCtx，
    // v2 请求/能力判断走 ctx 版（绑定该上游的 baseUrl/key/能力集）；
    // 主上游实例（无 _svcCtx）等价旧全局行为。多实例并存互不干扰。
    // ==========================================
    lmHas: function (endpoint) {
      try { if (this._svcCtx) return lmCtxHas(this._svcCtx, endpoint, this.lmPlat()); } catch (e) {}
      return lmV2Has(endpoint);
    },
    // ★ 2026-11-05：平台段。服务目录里每个服务带自己的 platform（mrds/xvideos/…），
    // 版面代码里写死的 '/video/bilibili/...' 一律经 lmPlat() 替换，否则所有入口
    // 都会打到同一个上游平台的同一份数据（主人报「进去都是大赛 api」）。
    lmPlat: function () {
      var p = '';
      try { p = String((this._svcInfo && this._svcInfo.platform) || ''); } catch (e) {}
      if (!p) {
        // 无 ctx（主上游静态入口）保持 bilibili；有 ctx 但目录没给 platform 时退回 svcId
        p = this._svcCtx ? String((this._svcInfo && this._svcInfo.svcId) || 'bilibili') : 'bilibili';
      }
      return p;
    },
    lmPlatPath: function (endpoint) {
      return '/video/' + encodeURIComponent(this.lmPlat()) + '/' + endpoint;
    },
    lmReq: function (path, options) {
      try {
        // 兼容：调用点传 '/video/bilibili/xxx' 时换成当前服务平台
        var p = String(path || '');
        if (p.indexOf('/video/bilibili/') === 0) p = p.replace('/video/bilibili/', '/video/' + encodeURIComponent(this.lmPlat()) + '/');
        if (this._svcCtx) return lmCtxRequest(this._svcCtx, p, options);
        return lmRequest(p, options);
      } catch (e) {}
      return lmRequest(path, options);
    },
    // ★ 正太会员网关错误（40100 未登录 / 40101 过期 / 40300 需会员 / 40301 已过期）：
    // 统一弹提示并给出去向，返回 true 表示已处理。
    memberGateHit: function (err) {
      var code = err && typeof err === 'object' ? err.code : 0;
      if (code === 40100 || code === 40101) {
        this.showToast('请先登录正太云（设置 → 账号登录）', 2600);
        return true;
      }
      if (code === 40300 || code === 40301) {
        this.showToast((err && err.message) ? String(err.message) : '该功能需要会员', 2600);
        return true;
      }
      return false;
    },
    lmHot: function (count) {
      try { if (this._svcCtx) return lmCtxHotVideos(this._svcCtx, count, this.lmPlat()); } catch (e) {}
      return lmHotVideos(count);
    },
    lmSearch: function (keyword, page) {
      // 注意签名是 (ctx, keyword, page, count, platform)——count 不能省，
      // 否则平台名会落到 count 参数上（`count='iwara'` → 422）。
      try {
        if (this._svcCtx) return lmCtxSearchVideos(this._svcCtx, keyword, page, undefined, this.lmPlat());
      } catch (e) {}
      return lmSearchVideos(keyword, page);
    },
    // ★ v1.22.0 数据按服务名分域（与 music.vue 同一套规则）：
    // 隔离域=服务名（svcId），非上游 id——两个上游提供同名服务即共享同一份数据；
    // 主上游（entryId=''）恒不隔离，保住存量用户无前缀的 bili_* 键；
    // 额外上游若与主上游同服务名也归主上游的无前缀域。
    // 恒全局键：desktop_player_state / system_current_song（桌面播控单实例跨源共享）、
    // bili_local_videos / bili_download_task（设备本地下载，非服务数据）。
    svcStoreKey: function (key) {
      var scope = this._svcScopeId || '';
      if (!scope || scope === 'primary') return key;
      if (key === 'desktop_player_state' || key === 'system_current_song'
          || key === 'bili_local_videos' || key === 'bili_download_task') return key;
      return 'svc_' + scope + '_' + key;
    },
    dbK: function (key) { return this.svcStoreKey(key); },
    resolveSvcScope: function (svc) {
      if (!svc) return '';
      if (!svc.entryId) return '';
      var sid = String(svc.svcId || '');
      if (!sid) return '';
      try {
        var prim = lmV2Services() || [];
        for (var i = 0; i < prim.length; i++) {
          var ps = prim[i];
          if (ps && ps.type === svc.type && String(ps.id || ps.type) === sid) return '';
        }
      } catch (e) {}
      return sid;
    },
    applySvcPayload: function () {
      try {
        var opts = (this.$page && this.$page.loadOptions) ? this.$page.loadOptions : null;
        var svc = svcAppFromPayload(opts);
        if (!svc) return;
        this._svcCtx = svc.ctx;
        this._svcInfo = svc;
        this._svcScopeId = this.resolveSvcScope(svc); // ★ 数据按服务名分域
        this.baseUrl = svc.ctx.baseUrl; // 旧端点（/bili/*）也指向该上游
        if (svc.name) {
          try { this.tipText = String(svc.name); } catch (eT) {}
        }
        this.ensureSvcCaps();
      } catch (e) {}
    },
    // caps 缺省时后台补探测（页面端点判断全走 lmHas，探测完成后自然生效；
    // 探测失败 lmHas 恒 false，页面整体回落该上游的旧端点——优雅降级）
    ensureSvcCaps: function () {
      var self = this;
      try {
        if (!self._svcCtx || self._svcCtx.caps) return;
        var entryId = self._svcInfo && self._svcInfo.entryId;
        if (entryId) {
          var en = getUpstream(entryId);
          if (en && en.caps) { self._svcCtx.caps = en.caps; return; }
        }
        lmCtxRequest(self._svcCtx, '/capabilities', { noAuth: !self._svcCtx.key, timeout: 6 }).then(function (c) {
          if (c && self._svcCtx) self._svcCtx.caps = c;
        }).catch(function () {});
      } catch (e) {}
    },
    onNewOptions: function (options) {
      try {
        var svc = svcAppFromPayload(options);
        if (!svc) return;
        var cur = this._svcInfo;
        if (cur && cur.entryId === svc.entryId && cur.svcId === svc.svcId && this._svcCtx
            && this._svcCtx.baseUrl === svc.ctx.baseUrl) return; // 同一入口重复导航，不折腾
        this._svcCtx = svc.ctx;
        this._svcInfo = svc;
        this._svcScopeId = this.resolveSvcScope(svc); // ★ 数据按服务名分域
        this.baseUrl = svc.ctx.baseUrl;
        if (svc.name) { try { this.tipText = String(svc.name); } catch (eT) {} }
        this.ensureSvcCaps();
        // 换上游：清列表按新上游重载当前 tab + 本地域数据（搜索历史/观看历史/收藏/合集）
        try {
          this.videos = [];
          this.hotLoadLimit = 20;
          this.pageMap = this.pageMap || {};
          this.pageMap.search_result = { page: 1, ended: false };
          try { if (this.loadSearchHistory) this.loadSearchHistory(); } catch (eH) {}
          if (this.tab === 'local') { this.setLocalSubTab(this.localSubTab || 'downloads'); }
          else if (this.tab === 'hot' && this.getHot) this.getHot();
          else if (this.tab === 'search' && this.doSearch) this.doSearch(true);
        } catch (eR) {}
      } catch (e) {}
    },
    lmStreamReq: function (bvid, pageIndex, qn) {
      var self = this;
      return self.lmReq('/video/bilibili/stream/' + bvid, { query: { qn: qn || 16, page_index: pageIndex || 0 } })
        .then(function (d) { return self.lmLegacyOk(lmStreamToLegacy(d)); })
        .catch(function (err) { return self.lmLegacyErr(err); });
    },

    collectPlayableUrls: function (payload, preferAudio) {
      if (!payload || typeof payload !== 'object') return [];
      var urls = [];
      var audioFirst = [
        payload.audio_url,
        payload.audio_play_url,
        payload.direct_audio_url,
        payload.original_audio_url,
        payload.background_audio_url
      ];
      var general = [
        payload.download_url,
        payload.direct_url,
        payload.original_url,
        payload.url,
        payload.play_url
      ];
      var lists = preferAudio ? [audioFirst, general] : [general, audioFirst];
      for (var i = 0; i < lists.length; i++) {
        for (var j = 0; j < lists[i].length; j++) {
          this.appendPlayableUrlCandidate(urls, lists[i][j]);
        }
      }
      if (payload.dash && typeof payload.dash === 'object') {
        var dashAudio = payload.dash.audio;
        if (Array.isArray(dashAudio)) {
          for (var k = 0; k < dashAudio.length; k++) {
            var audioItem = dashAudio[k] || {};
            this.appendPlayableUrlCandidate(urls, audioItem.base_url || audioItem.baseUrl || audioItem.url);
            this.appendPlayableUrlCandidate(urls, audioItem.backup_url || audioItem.backupUrl);
          }
        }
        var dashVideo = payload.dash.video;
        if (Array.isArray(dashVideo)) {
          for (var m = 0; m < dashVideo.length; m++) {
            var videoItem = dashVideo[m] || {};
            this.appendPlayableUrlCandidate(urls, videoItem.base_url || videoItem.baseUrl || videoItem.url);
            this.appendPlayableUrlCandidate(urls, videoItem.backup_url || videoItem.backupUrl);
          }
        }
      }
      if (Array.isArray(payload.urls)) {
        for (var n = 0; n < payload.urls.length; n++) {
          var item = payload.urls[n];
          if (!item) continue;
          if (preferAudio) {
            this.appendPlayableUrlCandidate(urls, item.audio_url || item.audio_play_url);
          }
          this.appendPlayableUrlCandidate(urls, item.download_url);
          this.appendPlayableUrlCandidate(urls, item.direct_url);
          this.appendPlayableUrlCandidate(urls, item.original_url);
          this.appendPlayableUrlCandidate(urls, item.url);
          this.appendPlayableUrlCandidate(urls, item.play_url);
        }
      }
      if (Array.isArray(payload.durl)) {
        for (var p = 0; p < payload.durl.length; p++) {
          var d = payload.durl[p];
          if (!d) continue;
          this.appendPlayableUrlCandidate(urls, d.url);
          this.appendPlayableUrlCandidate(urls, d.backup_url);
        }
      }
      return urls;
    },
    buildBackgroundAudioCandidates: function (urls) {
      var list = Array.isArray(urls) ? urls : [urls];
      var expanded = [];
      for (var i = 0; i < list.length; i++) {
        var raw = list[i];
        if (!raw || typeof raw !== 'string') continue;
        var direct = this.unwrapProxyUrl(raw);
        var candidates = [];
        if (direct && direct.indexOf('http') === 0) {
          var proxiedAudio = this.buildBiliAudioProxyUrl(direct);
          if (proxiedAudio) candidates.push(proxiedAudio);
        }
        if (raw) candidates.push(raw);
        if (direct) candidates.push(direct);
        for (var j = 0; j < candidates.length; j++) {
          var item = candidates[j];
          if (!item) continue;
          if (expanded.indexOf(item) === -1) expanded.push(item);
        }
      }
      return expanded;
    },
    fetchBiliBackgroundFallbackUrls: function (v) {
      var self = this;
      return new Promise(function (resolve) {
        if (!self.Fetch || !v || !v.bvid) { resolve([]); return; }
        var fbReq = self.lmHas('stream')
          ? self.lmStreamReq(v.bvid, 0, 16)
          : self.Fetch.fetch(self.baseUrl + '/bili/video/url/' + v.bvid, { method: 'GET', timeout: 15 });
        fbReq.then(function (res) {
          if (!res || !res.ok) { resolve([]); return; }
          var data = null;
          try { data = JSON.parse(self.resText(res)); } catch (e) { data = null; }
          if (!data || data.code !== 1 || !data.data) { resolve([]); return; }
          resolve(self.collectPlayableUrls(data.data, true));
        }).catch(function () { resolve([]); });
      });
    },
    pickDirectVideoUrl: function (payload) {
      var candidates = this.collectPlayableUrls(payload, false);
      for (var i = 0; i < candidates.length; i++) {
        var direct = this.unwrapProxyUrl(candidates[i]);
        if (direct && direct.indexOf('http') === 0) return direct;
      }
      return '';
    },
    buildBiliProxyDownloadUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      var bridgeModule = this.bridge;
      if (!bridgeModule) {
        try { bridgeModule = require('bridge'); } catch (e) {}
      }
      try {
        if (bridgeModule && bridgeModule.Video && typeof bridgeModule.Video.getProxyUrl === 'function') {
          return bridgeModule.Video.getProxyUrl(
            url,
            'https://www.bilibili.com',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
            'https://www.bilibili.com'
          );
        }
      } catch (e) {}
      return '';
    },
    buildBiliAudioProxyUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      var shellModule = this.shell;
      var bridgeModule = this.bridge;
      if (!shellModule && bridgeModule && bridgeModule.Shell) shellModule = bridgeModule.Shell;
      if (!shellModule && typeof bridge !== 'undefined' && bridge.Shell) shellModule = bridge.Shell;
      if (!bridgeModule) {
        try { bridgeModule = require('bridge'); } catch (e) {}
      }
      try {
        if (shellModule && typeof shellModule.getAudioProxyUrl === 'function') {
          return shellModule.getAudioProxyUrl(
            url,
            'https://www.bilibili.com',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
            'https://www.bilibili.com'
          );
        }
        if (bridgeModule && bridgeModule.Video) {
          if (typeof bridgeModule.Video.getAudioProxyUrl === 'function') {
            return bridgeModule.Video.getAudioProxyUrl(
              url,
              'https://www.bilibili.com',
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
              'https://www.bilibili.com'
            );
          }
          if (typeof bridgeModule.Video.getProxyUrl === 'function') {
            return bridgeModule.Video.getProxyUrl(
              url,
              'https://www.bilibili.com',
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
              'https://www.bilibili.com'
            );
          }
        }
      } catch (e) {}
      return '';
    },
    fixCover: function (url) {
      if (!url) return '';
      if (url.indexOf('//') === 0) return 'https:' + url;
      return String(url).replace(/^http:\/\//i, 'https://');
    },
    getVideoUniqueKey: function (v) {
      if (!v || typeof v !== 'object') return '';
      if (v.bvid) return 'bvid:' + v.bvid;
      if (v.aid) return 'aid:' + v.aid;
      if (v.is_user && v.mid) return 'user:' + v.mid;
      if (v.is_fav_folder && v.media_id) return 'fav:' + v.media_id;
      if (v.is_bangumi && v.url) return 'bgm:' + v.url;
      if (v.title || v.author) return 'meta:' + (v.title || '') + '|' + (v.author || '');
      return '';
    },
    mergeUniqueVideos: function (existing, incoming) {
      var result = Array.isArray(existing) ? existing.slice() : [];
      if (!Array.isArray(incoming) || incoming.length === 0) return { list: result, added: 0 };
      var seen = {};
      for (var i = 0; i < result.length; i++) {
        var oldKey = this.getVideoUniqueKey(result[i]);
        if (oldKey) seen[oldKey] = true;
      }
      var added = 0;
      for (var j = 0; j < incoming.length; j++) {
        var item = incoming[j];
        var key = this.getVideoUniqueKey(item);
        if (key && seen[key]) continue;
        if (key) seen[key] = true;
        result.push(item);
        added++;
      }
      return { list: result, added: added };
    },
    resetRecommendState: function () {
      this.recommendNoMore = false;
      this.recommendAutoRetry = 0;
      this.freshIdx = 1;
      this.videos = [];
      this.tipText = '...';
    },
    // ★ 列表滚动跟随：只记私有偏移，供关闭详情补洞重挂时恢复位置
    // ★ 渲染器 loadmore 事件死态兜底：贴底时（距底 260px 内）1.5s 节流直接自拉下一页，
    //   不依赖 scroller 的 loadmore 事件（其 _loadmoreReset 在 isLoading 期间被消费后会
    //   假死，直到内容高度变化才重臂——表现为一直「继续下拉加载更多」却永远不触发）
    onListScroll: function (e) {
      if (!e) return;
      var self = this;
      var off = (e.contentOffset && typeof e.contentOffset.y === 'number') ? -e.contentOffset.y : (e.scrollTop || 0);
      this._listScrollTop = off;
      if (self.isLoading) return;
      var now = Date.now();
      if (self._autoMoreAt && now - self._autoMoreAt < 1500) return;
      var ch = Number(e.contentSize && e.contentSize.height) || 0;
      if (!ch || off <= 0) return;
      var viewH = Math.max(200, Number(self.screenHeight) || 280);
      if (off + viewH >= ch - 260) {
        self._autoMoreAt = now;
        self.onMainLoadMore();
      }
    },

    onMainLoadMore: function () {
      if (this.isLoading) return;
      switch (this.tab) {
        case 'hot':
          if (this.listNoMore) return;
          this.getHot(true);
          break;
        case 'rcmd':
          if (this.recommendNoMore) return;
          this.getRecommend(true);
          break;
        case 'search_result':
          if (this.pageMap.search_result.hasMore) this.doSearch(true);
          break;
        case 'up_space':
          if (this.pageMap.up_space.hasMore) this.loadUpVideos(true);
          break;
        case 'fav_videos':
          if (this.pageMap.fav_videos.hasMore && this.currentFavFolder)
            this.loadFavVideos(this.currentFavFolder.media_id, true);
          break;
        case 'collection':
          if (this.pageMap.collection.hasMore && this.currentCollection)
            this.loadCollectionPage(true);
          break;
        case 'feed':
          if (this.pageMap.feed.hasMore) this.getFeed(true);
          break;
        case 'history':
          if (this.isLoggedIn && this.pageMap.history.hasMore) this.loadCloudHistory(true);
          break;
        case 'bangumi_eps': /* 不分页 */ break;
      }
    },

    resetListPage: function (key) {
      this.pageMap[key] = { page: 1, hasMore: true };
      this.listNoMore = false;
    },

    setSearchType: function (t) {
      if (!this.memberFull && t !== 'video') { this.showToast('完整功能需 Pro 会员', 1800); return; }
      this.searchType = t;
    },
    onSearchBtnClick: function () { this.doSearch(); },
    onHistoryClick: function (idx) {
      var kw = this.searchHistory[idx];
      if (kw) { this.keyword = kw; this.doSearch(); }
    },
    onDownloadClick: function () { this.downloadVideo(); },
    onDeleteLocal: function () { this.deleteLocalVideo(); },

    loadVideoRelation: function () {
      if (!this.Fetch || !this.isLoggedIn || !this.currentVideo.aid) {
        this.videoLiked = false;
        return;
      }
      var self = this;
      var aid = this.currentVideo.aid;
      var url = 'https://api.bilibili.com/x/web-interface/archive/relation?aid=' + encodeURIComponent(aid);
      this.Fetch.fetch(url, {
        method: 'GET',
        timeout: 10,
        headers: this.getBiliHeaders({
          'Referer': 'https://www.bilibili.com/video/' + (this.currentVideo.bvid || '')
        })
      }).then(function (res) {
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) {}
        if (data && data.code === 0 && data.data) {
          self.videoLiked = !!data.data.like;
          self.videoFollowed = !!data.data.attention;
        }
      }).catch(function () {});
    },

    // ★ 拉取视频公开互动计数（点赞/投币/收藏已有数量）。v2 线路优先走服务端 detail
    //   （stats.like/coin/favorite，B 站风控由中转服务器扛，设备侧零直连）；无 v2 /
    //   请求失败再退直连 archive/stat——view 系端点吃 buvid 指纹，必须与点赞/投币
    //   一样先 ensureBuvid3（1.21.26 裸直连真机不出数即此因）。silent=操作成功后
    //   静默刷新（保留旧值不清零，避免数字闪空）
    loadVideoStat: function (silent) {
      if (!silent) this.videoStat = { like: 0, coin: 0, favorite: 0 };
      var v = this.currentVideo || {};
      if (!v.aid) return;
      var self = this;
      var aid = v.aid;
      var bvid = v.bvid || '';
      var apply = function (like, coin, favorite) {
        if (self.currentVideo.aid !== aid) return; // 已切视频，丢弃迟到响应
        self.videoStat = { like: like, coin: coin, favorite: favorite };
      };
      // svc 实例（多上游 v0.3）：不探测主上游，ctx 能力集内判断；主上游走原探测
      var probeP = self._svcCtx ? Promise.resolve(true) : probeLmV2();
      probeP.then(function (hasV2) {
        if (self.currentVideo.aid !== aid) return;
        if (hasV2 && bvid && self.lmHas('detail')) {
          self.lmReq('/video/bilibili/detail/' + encodeURIComponent(bvid)).then(function (d) {
            var st = (d && d.stats) || {};
            apply(Number(st.like) || 0, Number(st.coin) || 0, Number(st.favorite) || 0);
          }).catch(function () {
            self.loadVideoStatDirect(apply, aid, bvid);
          });
          return;
        }
        self.loadVideoStatDirect(apply, aid, bvid);
      });
    },

    // 直连兜底：先补 buvid 指纹再打 archive/stat（无指纹的 view 系请求直接被风控吞掉）
    loadVideoStatDirect: function (apply, aid, bvid) {
      if (!this.Fetch) return;
      var self = this;
      this.ensureBuvid3(function () {
        if (self.currentVideo.aid !== aid) return;
        var url = 'https://api.bilibili.com/x/web-interface/archive/stat?aid=' + encodeURIComponent(aid);
        self.Fetch.fetch(url, {
          method: 'GET',
          timeout: 10,
          headers: self.getBiliHeaders({
            'Referer': 'https://www.bilibili.com/video/' + (bvid || '')
          })
        }).then(function (res) {
          var data = null;
          try { data = JSON.parse(self.resText(res)); } catch (e) {}
          if (data && data.code === 0 && data.data) {
            apply(Number(data.data.like) || 0, Number(data.data.coin) || 0, Number(data.data.favorite) || 0);
          }
        }).catch(function () {});
      });
    },

    // ★ 加载同视频推荐列表（详情弹窗"详情"Tab 下方展示）
    loadDetailRelated: function (v) {
      if (!this.Fetch || !v || !v.bvid) { this.detailRelated = []; this.detailRelatedLoading = false; return; }
      var self = this;
      this.detailRelated = [];
      this.detailRelatedLoading = true;
      var url = this.baseUrl + '/bili/video/related/' + this.encodeBvidForUrl(v.bvid);
      this.Fetch.fetch(url, { method: 'GET', timeout: 10 })
        .then(function (res) {
          if (!res.ok) { self.detailRelatedLoading = false; return; }
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw) || {};
            var list = (data && data.data && data.data.videos) ? data.data.videos : [];
            self.detailRelated = (Array.isArray(list) ? list.slice(0, 12) : []).map(function (r) {
              return { bvid: r.bvid || '', aid: r.aid || r.av || 0, title: r.title || '', author: (r.author && r.author.name) ? r.author.name : (r.name || ''), cover: r.cover || r.pic || '', play: r.play || r.views || 0 };
            });
          } catch (e) { self.detailRelated = []; }
          self.detailRelatedLoading = false;
          // ★ 推荐连播计分（1.21.34）：当前详情的推荐列表合并进链；迟到响应已串
          //   到新详情的不并（防旧视频推荐污染新链）
          if (self.currentVideo && self.currentVideo.bvid === v.bvid) self.relChainMerge(self.detailRelated);
        })
        .catch(function () { self.detailRelated = []; self.detailRelatedLoading = false; });
    },
    encodeBvidForUrl: function (bvid) {
      try { return encodeURIComponent(bvid); } catch (e) { return bvid; }
    },
    // 点击详情页内推荐视频：先关闭当前弹窗再打开新视频详情
    onRelatedCardClick: function (v) {
      if (!v || !v.bvid) return;
      // ★ 防连点：详细弹窗正在关闭/重建的窗口内忽略后续点击，避免弹窗+评论 scroller
      //   在同一帧内卸载又重挂（右列整树重建 → 图片解码器堆积 → OOM 整机重启）
      var nowTs = Date.now();
      if (this.relatedNavAt && (nowTs - this.relatedNavAt) < 600) return;
      this.relatedNavAt = nowTs;
      this._relChainKeep = true;   // ★ 推荐卡跳转=链内（1.21.34）：连播链保留
      this.closeVideoModal();
      var self = this;
      setTimeout(function () { self.onCardClick(v); }, 50);
    },
    normalizeBiliCoverUrl: function (value) {
      if (typeof value !== 'string') return '';
      var url = value.trim();
      if (!url) return '';
      if (url.indexOf('//') === 0) url = 'https:' + url;
      else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
      if (!/^https:\/\//i.test(url)) return '';
      return url;
    },
    // ★ 只按宽度等比缩放，绝不带 _1c（裁剪标志）：_1c 不给高度时 B站 CDN 默认高=宽，
    //   会把 16:9 封面居中裁成正方形；裁剪交给渲染侧 resize="cover" 完成
    buildBiliImageVariant: function (value, width) {
      var url = this.normalizeBiliCoverUrl(value);
      if (!url) return '';
      var targetWidth = Math.max(64, Math.min(1600, Math.floor(Number(width) || 600)));
      if (!/^https:\/\/i[0-9]+\.hdslb\.com\/bfs\//i.test(url)) return url;
      var slash = url.lastIndexOf('/');
      var at = url.indexOf('@', slash >= 0 ? slash : 0);
      if (at >= 0) url = url.substring(0, at);
      return url + '@' + targetWidth + 'w.jpg';
    },
    biliImageWidthForLocation: function (location) {
      if (location === 'owner' || location === 'user') return 160;
      if (location === 'comment_thumb') return 360;
      if (location === 'comment_viewer') return 1280;
      // ★ 详情页推荐列表缩略图：列宽仅 72px，用小图变体（原 600px 变体一次解码
      //   约 600*338*4 ≈ 780KB，12 张 ≈ 9MB；352px 变体约 2.7MB）。图小不是为了
      //   省流量，是为了降低 native 图片缓存/解码内存尖峰（小内存设备 OOM 防御）
      if (location === 'cover') return 352;
      return 600;
    },
    biliCoverKey: function (item, location) {
      var v = item || {};
      var identity = v.bvid || v.ep_id || v.media_id || v.mid || v.cover || '';
      return String(location || 'cover') + ':' + String(identity);
    },
    getBiliCoverUrl: function (item, location) {
      var v = item || {};
      var url = this.buildBiliImageVariant(v.cover || '', this.biliImageWidthForLocation(location));
      if (!url) return '';
      var key = this.biliCoverKey(v, location);
      var failed = this.coverFailures[key];
      return failed && failed.url === url ? '' : url;
    },
    onBiliCoverError: function (item, location) {
      var v = item || {};
      var url = this.buildBiliImageVariant(v.cover || '', this.biliImageWidthForLocation(location));
      if (!url) return;
      var next = {};
      var old = this.coverFailures || {};
      for (var k in old) {
        if (Object.prototype.hasOwnProperty.call(old, k)) next[k] = old[k];
      }
      var failureKey = this.biliCoverKey(v, location);
      next[failureKey] = { url: url, at: Date.now() };
      this.coverFailures = next;
      this.recordBiliImageLog('cover_error', location, url);
      var self = this;
      setTimeout(function () {
        var current = self.coverFailures && self.coverFailures[failureKey];
        if (!current || current.url !== url) return;
        var refreshed = {};
        var failures = self.coverFailures || {};
        for (var key in failures) {
          if (Object.prototype.hasOwnProperty.call(failures, key) && key !== failureKey) refreshed[key] = failures[key];
        }
        self.coverFailures = refreshed;
      }, 10000);
    },
    resetDetailCoverSize: function () {
      var width = 300;
      this.detailCoverWidth = width;
      // 封面高度按 16:9 算，但小屏下封顶 120px 以留出按钮空间
      var h = Math.round(width * 9 / 16);
      try {
        var screenH = (typeof weex !== 'undefined' && weex.config && weex.config.env && weex.config.env.deviceHeight) || 0;
        if (screenH > 0 && screenH <= 320) h = Math.min(h, 110);
        else if (screenH > 0 && screenH <= 480) h = Math.min(h, 130);
      } catch (e) {}
      this.detailCoverHeight = this.clampDetailCoverHeight(h);
    },
    clampDetailCoverHeight: function (height) {
      var candidate = Math.max(1, Math.round(Number(height) || 1));
      var width = Math.max(1, Number(this.detailCoverWidth) || 300);
      return Math.max(64, Math.min(candidate, Math.round(width * 1.5)));
    },
    prepareDetailCover: function (video) {
      var v = video || {};
      this.detailCoverRetryCount = 0;
      this.detailCoverLoaded = false;
      this.detailCoverSnapshot = v.is_local && v.localCover ? String(v.localCover) : this.buildBiliImageVariant(v.cover || '', 600);
      this.detailCoverFallback = v.is_local ? '' : this.buildBiliImageVariant(v.cover || '', 360);
      var key = this.biliCoverKey(v, 'detail');
      if (this.coverFailures && this.coverFailures[key]) {
        var next = {};
        for (var k in this.coverFailures) if (Object.prototype.hasOwnProperty.call(this.coverFailures, k) && k !== key) next[k] = this.coverFailures[k];
        this.coverFailures = next;
      }
    },
    onDetailCoverError: function () {
      var failed = this.detailCoverSnapshot;
      try { console.warn('[bili-cover] detail cover error, url=' + String(failed || '').substring(0, 80)); } catch (e) {}
      this.detailCoverLoaded = false;
      if (this.detailCoverRetryCount === 0 && this.detailCoverFallback && this.detailCoverFallback !== failed) {
        this.detailCoverRetryCount = 1;
        this.detailCoverSnapshot = this.detailCoverFallback;
        this.recordBiliImageLog('cover_retry', 'detail', failed);
        return;
      }
      this.detailCoverRetryCount = 2;
      this.recordBiliImageLog('cover_error', 'detail', failed);
      this.detailCoverSnapshot = '';
    },
    onDetailCoverLoad: function (event) {
      this.detailCoverLoaded = true;
      try { console.warn('[bili-cover] detail cover loaded'); } catch (e) {}
      var size = event && event.size ? event.size : {};
      var naturalWidth = Number(size.naturalWidth || size.width || 0);
      var naturalHeight = Number(size.naturalHeight || size.height || 0);
      if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
        this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * 9 / 16));
        return;
      }
      this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * naturalHeight / naturalWidth));
    },
    onDetailCoverActivate: function () {
      var now = Date.now();
      // The card tap that creates the detail modal can deliver its trailing
      // tap/click to the newly-mounted cover. Require a deliberate second
      // touch so merely opening a detail never starts playback.
      if (now - this.detailOpenedAt < 900) return;
      this.getVideoUrl();
    },
    onVideoOwnerAvatarError: function () {
      var owner = this.currentVideoOwner || {};
      this.onBiliCoverError({ mid: owner.mid || this.videoOwnerMid, cover: owner.face || '' }, 'owner');
    },
    recordBiliImageLog: function (stage, location, url) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var hostClass = 'other';
      if (/^https:\/\/i[0-9]+\.hdslb\.com\//i.test(url)) hostClass = 'hdslb';
      else if (/bilibili\.com/i.test(url)) hostClass = 'bilibili';
      try {
        this.Dbase.appendLog('bili_image', JSON.stringify({
          stage: String(stage || '').slice(0, 24),
          location: String(location || '').slice(0, 16),
          host: hostClass,
          length: String(url || '').length
        }));
      } catch(e) {}
    },
    getCommentImageUrl: function (url, mode) {
      return this.buildBiliImageVariant(url, mode === 'viewer' ? 1280 : 360);
    },
    commentImageTouchPoint: function (event) {
      var touches = event && event.changedTouches && event.changedTouches.length ? event.changedTouches : (event && event.touches);
      var source = touches && touches.length ? touches[0] : event;
      if (!source) return null;
      var x = Number(source.pageX !== undefined ? source.pageX : (source.clientX !== undefined ? source.clientX : source.x));
      var y = Number(source.pageY !== undefined ? source.pageY : (source.clientY !== undefined ? source.clientY : source.y));
      return isFinite(x) && isFinite(y) ? { x: x, y: y } : null;
    },
    onCommentImageTouch: function (phase, url, event) {
      var point = this.commentImageTouchPoint(event);
      if (phase === 'down') {
        this.commentImageTouchState = point ? { url: String(url || ''), x: point.x, y: point.y, moved: false } : null;
        return;
      }
      var state = this.commentImageTouchState;
      if (!state || state.url !== String(url || '')) return;
      if (point && (Math.abs(point.x - state.x) > 10 || Math.abs(point.y - state.y) > 10)) state.moved = true;
      if (phase === 'up') {
        this.commentImageTouchState = null;
        if (!state.moved) this.openCommentImage(url, 'touch');
        else this.commentImageSuppressUntil = Date.now() + 500;
      } else if (phase === 'cancel') {
        this.commentImageTouchState = null;
        if (state.moved) this.commentImageSuppressUntil = Date.now() + 500;
      }
    },
    openCommentImage: function (url, source) {
      var normalized = this.getCommentImageUrl(url, 'viewer');
      if (!normalized) { this.viewerToast('查看器：图片地址无效'); return; }
      var now = Date.now();
      if (now < Number(this.commentImageSuppressUntil || 0)) { this.viewerToast('刚滚动过，稍等半秒再点'); return; }
      var key = 'open:' + String(url || '').length;
      if (this.commentImageEventKey === key && now - this.commentImageEventAt < 360) return;
      if ((source === 'click' || source === 'tap') && now - this.commentImageEventAt < 360 && this.commentImageEventKey === key) return;
      this.commentImageEventKey = key;
      this.commentImageEventAt = now;
      this.commentImageViewerError = false;
      this.commentImageViewerNaturalWidth = 0;
      this.commentImageViewerNaturalHeight = 0;
      this.commentViewerScale = 1; // qqbot 同款：每次打开复位 1x
      this.commentViewerPanX = 0;
      this.commentViewerPanY = 0;
      this.commentImageViewerUrl = normalized;
      this.recordBiliImageLog('viewer_open', 'comment', normalized);
    },
    // 查看器当前帧几何（舞台尺寸 + 缩放后图片尺寸），样式与平移钳制共用
    commentViewerGeometry: function () {
      var stageWidth = Math.max(1, Number(this.screenWidth) || 960);
      var stageHeight = Math.max(1, Number(this.screenHeight) || 280);
      var naturalWidth = Number(this.commentImageViewerNaturalWidth) || 0;
      var naturalHeight = Number(this.commentImageViewerNaturalHeight) || 0;
      var width = stageWidth;
      var height = stageHeight;
      if (naturalWidth > 0 && naturalHeight > 0) {
        var fit = Math.min(stageWidth / naturalWidth, stageHeight / naturalHeight);
        width = naturalWidth * fit;
        height = naturalHeight * fit;
      }
      var zoom = Math.max(1, Number(this.commentViewerScale) || 1);
      width = Math.max(1, Math.round(width * zoom));
      height = Math.max(1, Math.round(height * zoom));
      return { stageWidth: stageWidth, stageHeight: stageHeight, width: width, height: height };
    },
    // 缩放档位变化后把平移量钳回合法范围；回到 1x 直接归零
    clampViewerPan: function () {
      var g = this.commentViewerGeometry();
      var maxPanX = Math.max(0, (g.width - g.stageWidth) / 2);
      var maxPanY = Math.max(0, (g.height - g.stageHeight) / 2);
      this.commentViewerPanX = Math.max(-maxPanX, Math.min(maxPanX, Number(this.commentViewerPanX) || 0));
      this.commentViewerPanY = Math.max(-maxPanY, Math.min(maxPanY, Number(this.commentViewerPanY) || 0));
    },
    // 放大后触摸拖动平移：onCommentImageTouch 同款触点提取，拖动阈值 6px；
    // 未拖动视为点按，保持 eatViewerEvent 语义（不关查看器）
    onViewerImageTouch: function (phase, event) {
      var point = this.commentImageTouchPoint(event);
      if (phase === 'down') {
        this._viewerDrag = point ? {
          x: point.x, y: point.y,
          panX: Number(this.commentViewerPanX) || 0,
          panY: Number(this.commentViewerPanY) || 0,
          moved: false
        } : null;
        return;
      }
      var drag = this._viewerDrag;
      if (!drag) return;
      if (phase === 'up' || phase === 'cancel') { this._viewerDrag = null; return; }
      if (!point) return;
      var dx = point.x - drag.x;
      var dy = point.y - drag.y;
      if (!drag.moved && Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      drag.moved = true;
      this.commentViewerPanX = drag.panX + dx;
      this.commentViewerPanY = drag.panY + dy;
      this.clampViewerPan();
    },
    eatViewerEvent: function () {},
    viewerZoomIn: function () {
      this.commentViewerScale = Math.min(this.commentViewerScale + 0.5, 3);
      this.clampViewerPan();
    },
    viewerZoomOut: function () {
      this.commentViewerScale = Math.max(this.commentViewerScale - 0.5, 1);
      this.clampViewerPan();
    },
    stopSavePoll: function () {
      if (this._savePollTimer) { clearInterval(this._savePollTimer); this._savePollTimer = null; }
    },
    cleanupSaveHandle: function () {
      if (this._saveHandle) {
        try { this._saveHandle.destroy(); } catch (e) {}
        this._saveHandle = null;
      }
      this.stopSavePoll();
    },
    viewerToast: function (msg) {
      this.showToast(msg);
    },
    // qqbot 同款保存：轮询 poll() 事件 + isFinished 兜底，落 /userdisk/Pictures
    saveViewerImage: function () {
      var self = this;
      if (self._savingViewerImage) return;
      var src = String(self.commentImageViewerUrl || '').trim();
      if (!src) return;
      if (src.indexOf('data:') === 0 || src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        self.viewerToast('该图片来源暂不支持保存');
        return;
      }
      if (!self.Fetch || !self.Fetch.downloadFile) { self.viewerToast('当前环境不支持保存'); return; }
      self._savingViewerImage = true;
      self.cleanupSaveHandle();
      var n = new Date();
      var pad = function (v) { return v < 10 ? '0' + v : '' + v; };
      var ts = '' + n.getFullYear() + pad(n.getMonth() + 1) + pad(n.getDate()) + '_' + pad(n.getHours()) + pad(n.getMinutes()) + pad(n.getSeconds()) + '_' + String(n.getMilliseconds()).padStart(3, '0');
      var q = src.indexOf('?'); var pathOnly = q >= 0 ? src.substring(0, q) : src;
      var dot = pathOnly.lastIndexOf('.');
      var ext = dot > pathOnly.lastIndexOf('/') ? pathOnly.substring(dot).toLowerCase().slice(0, 5) : '';
      if (ext !== '.jpg' && ext !== '.jpeg' && ext !== '.png' && ext !== '.webp' && ext !== '.gif' && ext !== '.bmp') ext = '.jpg';
      if (ext === '.jpeg') ext = '.jpg';
      var savePath = '/userdisk/Pictures/IMG_' + ts + '_BILI' + ext;
      self.viewerToast('正在保存...');
      try {
        self._saveHandle = self.Fetch.downloadFile(src, savePath, { timeout: 60 });
      } catch (e) {
        self.viewerToast('下载失败');
        self._savingViewerImage = false;
        return;
      }
      self._savePollTimer = setInterval(function () {
        if (!self._saveHandle) { self.cleanupSaveHandle(); self._savingViewerImage = false; return; }
        var isDone = false;
        var isError = false;
        try {
          var events = self._saveHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') isDone = true;
            if (ev.type === 'error') isError = true;
          }
        } catch (e) {}
        if (!isDone && !isError) {
          try { if (self._saveHandle.isFinished && self._saveHandle.isFinished()) isDone = true; } catch (e) {}
        }
        if (isDone) {
          self.cleanupSaveHandle();
          self.viewerToast('已保存到相册');
          self._savingViewerImage = false;
          self.recordBiliImageLog('viewer_saved', 'comment', savePath);
        } else if (isError) {
          self.cleanupSaveHandle();
          self.viewerToast('保存失败');
          self._savingViewerImage = false;
        }
      }, 200);
    },
    onCommentImageViewerLoad: function (event) {
      this.commentImageViewerError = false;
      var size = event && event.size ? event.size : {};
      var naturalWidth = Number(size.naturalWidth || size.width || 0);
      var naturalHeight = Number(size.naturalHeight || size.height || 0);
      if (naturalWidth > 0 && naturalHeight > 0) {
        this.commentImageViewerNaturalWidth = naturalWidth;
        this.commentImageViewerNaturalHeight = naturalHeight;
      }
      this.recordBiliImageLog('viewer_loaded', 'comment', this.commentImageViewerUrl);
    },
    onCommentImageViewerError: function () {
      this.commentImageViewerError = true;
      this.recordBiliImageLog('viewer_error', 'comment', this.commentImageViewerUrl);
    },
    closeCommentImage: function (source) {
      var now = Date.now();
      var key = 'close:' + String(source || 'direct');
      if (this.commentImageEventKey === key && now - this.commentImageEventAt < 300) return;
      this.commentImageEventKey = key;
      this.commentImageEventAt = now;
      this.commentImageViewerUrl = '';
      this.commentImageViewerError = false;
      this.commentImageViewerNaturalWidth = 0;
      this.commentImageViewerNaturalHeight = 0;
      this.commentViewerScale = 1;
      this.commentViewerPanX = 0;
      this.commentViewerPanY = 0;
      this._viewerDrag = null;
      this.commentImageTouchState = null;
      this.cleanupSaveHandle();
      this._savingViewerImage = false;
    },
    setBiliActionLock: function (name, value) {
      var next = {};
      var old = this.actionLocks || {};
      var keys = ['like', 'coin', 'triple', 'favorite', 'follow'];
      for (var i = 0; i < keys.length; i++) next[keys[i]] = !!old[keys[i]];
      next[name] = !!value;
      this.actionLocks = next;
      if (name === 'like') this.videoLikeLoading = !!value;
    },
    beginBiliAction: function (name, pendingText) {
      if (!this.Fetch || !this.isLoggedIn || !this.credentials) {
        this.videoUrl = '请先登录';
        return false;
      }
      if (this.actionLocks && this.actionLocks[name]) return false;
      if (!this.getCsrf()) {
        this.videoUrl = '操作失败: 登录凭据缺少 bili_jct';
        return false;
      }
      this.setBiliActionLock(name, true);
      this.videoUrl = pendingText || '处理中...';
      return true;
    },
    finishBiliAction: function (name, message) {
      this.setBiliActionLock(name, false);
      if (message) this.videoUrl = message;
    },
    loadVideoOwner: function (video) {
      var v = video || {};
      var generation = ++this.ownerLoadGeneration;
      this.currentVideoOwner = {
        mid: v.author_mid || v.mid || '',
        name: v.author || '',
        face: v.author_face || v.face || ''
      };
      if (!this.Fetch || !v.bvid || v.is_local) return;
      var self = this;
      var url = 'https://api.bilibili.com/x/web-interface/view?bvid=' + encodeURIComponent(v.bvid);
      this.Fetch.fetch(url, {
        method: 'GET',
        timeout: 10,
        headers: this.getBiliHeaders({ 'Referer': 'https://www.bilibili.com/video/' + v.bvid })
      }).then(function (res) {
        if (generation !== self.ownerLoadGeneration || !self.showModal) return;
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) {}
        var owner = data && data.code === 0 && data.data ? data.data.owner : null;
        if (!owner) return;
        self.currentVideoOwner = {
          mid: owner.mid || self.currentVideoOwner.mid || '',
          name: owner.name || self.currentVideoOwner.name || '',
          face: self.fixCover(owner.face || self.currentVideoOwner.face || '')
        };
      }).catch(function () {});
    },
    onVideoOwnerClick: function () {
      var mid = this.videoOwnerMid;
      if (!mid) return;
      var name = this.videoOwnerName;
      var face = this.videoOwnerFaceUrl;
      this.closeVideoModal();
      this.goToUpSpace(mid, name, face);
    },
    actionLike: function () {
      if (!this.currentVideo.aid || !this.beginBiliAction('like', this.videoLiked ? '取消点赞中...' : '点赞中...')) return;
      var self = this;
      var targetLiked = !this.videoLiked;
      self.ensureBuvid3(function () {
        var csrf = self.getCsrf();
        if (!csrf) {
          self.finishBiliAction('like', '点赞失败: 登录凭据缺少 bili_jct');
          return;
        }
        var body = 'aid=' + encodeURIComponent(self.currentVideo.aid) + '&like=' + (targetLiked ? '1' : '2') + '&csrf=' + encodeURIComponent(csrf);
        var url = 'https://api.bilibili.com/x/web-interface/archive/like';
        var headers = self.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '')
        });
        self.Fetch.fetch(url, {
          method: 'POST',
          timeout: 10,
          headers: headers,
          body: body
        }).then(function (res) {
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw);
            if (data.code === 0 || (targetLiked && data.code === 65006)) {
              self.videoLiked = targetLiked;
              self.loadVideoStat(true);
              self.finishBiliAction('like', targetLiked ? '点赞成功' : '已取消点赞');
            } else {
              self.finishBiliAction('like', self.formatBiliActionError(targetLiked ? '点赞失败' : '取消点赞失败', data, '账号异常'));
            }
          } catch (e) { self.finishBiliAction('like', '点赞失败: 响应解析失败'); }
        }).catch(function () { self.finishBiliAction('like', '点赞失败: 网络错误'); });
      });
    },
    actionCoin: function () {
      if (!this.currentVideo.aid || !this.beginBiliAction('coin', '投币中...')) return;
      var self = this;
      self.ensureBuvid3(function () {
        var csrf = self.getCsrf();
        var body = 'aid=' + encodeURIComponent(self.currentVideo.aid) + '&multiply=1&select_like=0&csrf=' + encodeURIComponent(csrf);
        var url = 'https://api.bilibili.com/x/web-interface/coin/add';
        var headers = self.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '')
        });
        var p = self.Fetch.fetch(url, {
          method: 'POST',
          timeout: 10,
          headers: headers,
          body: body
        });
        p.then(function (res) {
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw);
            if (data.code === 0) { self.loadVideoStat(true); self.finishBiliAction('coin', '投币成功'); }
            else self.finishBiliAction('coin', self.formatBiliActionError('投币失败', data, '账号异常'));
          } catch (e) { self.finishBiliAction('coin', '投币失败: 响应解析失败'); }
        }).catch(function () { self.finishBiliAction('coin', '投币失败: 网络错误'); });
      });
    },
    actionTriple: function () {
      if (!this.currentVideo.aid || !this.currentVideo.bvid || !this.beginBiliAction('triple', '三连中...')) return;
      var self = this;
      self.ensureBuvid3(function () {
        var csrf = self.getCsrf();
        var body = 'aid=' + encodeURIComponent(self.currentVideo.aid) + '&bvid=' + encodeURIComponent(self.currentVideo.bvid) + '&eab_x=2&ramval=0&source=web_normal&ga=1&spmid=333.788.0.0&statistics=' + encodeURIComponent('{"appId":100,"platform":5}') + '&csrf=' + encodeURIComponent(csrf);
        var url = 'https://api.bilibili.com/x/web-interface/archive/like/triple';
        var headers = self.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '')
        });
        var p = self.Fetch.fetch(url, {
          method: 'POST',
          timeout: 10,
          headers: headers,
          body: body
        });
        p.then(function (res) {
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw);
            if (data.code === 0) {
              self.videoLiked = true;
              self.loadVideoStat(true);
              self.finishBiliAction('triple', '三连成功');
            } else self.finishBiliAction('triple', self.formatBiliActionError('三连失败', data, '账号异常'));
          } catch (e) { self.finishBiliAction('triple', '三连失败: 响应解析失败'); }
        }).catch(function () { self.finishBiliAction('triple', '三连失败: 网络错误'); });
      });
    },
    actionFavorite: function () {
      if (!this.currentVideo.aid || !this.beginBiliAction('favorite', '获取收藏夹...')) return;
      var self = this;
      var mid = self.userInfo.mid || (self.credentials && self.credentials.dedeuserid);
      if (!mid) { self.finishBiliAction('favorite', '收藏失败: 未获取到用户信息'); return; }
      var url = 'https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + encodeURIComponent(mid);
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data && data.data.list && data.data.list.length > 0) {
            var folder = data.data.list[0];
            self.doFavoriteTo(folder.id);
          } else { self.finishBiliAction('favorite', self.formatBiliActionError('收藏失败', data, '无可用收藏夹')); }
        } catch (e) { self.finishBiliAction('favorite', '收藏失败: 响应解析失败'); }
      }).catch(function () { self.finishBiliAction('favorite', '收藏失败: 网络错误'); });
    },
    doFavoriteTo: function (folderId) {
      var self = this;
      self.videoUrl = '收藏中...';
      var csrf = self.getCsrf();
      var body = 'rid=' + encodeURIComponent(self.currentVideo.aid) + '&type=2&add_media_ids=' + encodeURIComponent(folderId) + '&del_media_ids=&csrf=' + encodeURIComponent(csrf);
      var url = 'https://api.bilibili.com/x/v3/fav/resource/deal';
      var p = self.Fetch.fetch(url, { 
        method: 'POST', 
        timeout: 10, 
        headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded', 'Origin': 'https://www.bilibili.com', 'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '') }),
        body: body 
      });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0) { self.loadVideoStat(true); self.finishBiliAction('favorite', '收藏成功'); }
          else self.finishBiliAction('favorite', self.formatBiliActionError('收藏失败', data, '账号异常'));
        } catch (e) { self.finishBiliAction('favorite', '收藏失败: 响应解析失败'); }
      }).catch(function () { self.finishBiliAction('favorite', '收藏失败: 网络错误'); });
    },
    actionFollow: function () {
      var mid = this.videoOwnerMid;
      if (!mid || !this.beginBiliAction('follow', this.videoFollowed ? '取消关注中...' : '关注中...')) return;
      var self = this;
      var csrf = self.getCsrf();
      var targetFollowed = !self.videoFollowed;
      var body = 'fid=' + encodeURIComponent(mid) + '&act=' + (targetFollowed ? '1' : '2') + '&re_src=11&csrf=' + encodeURIComponent(csrf);
      var url = 'https://api.bilibili.com/x/relation/modify';
      var p = self.Fetch.fetch(url, { 
        method: 'POST', 
        timeout: 10, 
        headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded', 'Origin': 'https://www.bilibili.com', 'Referer': 'https://space.bilibili.com/' }),
        body: body 
      });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0) {
            self.videoFollowed = targetFollowed;
            self.finishBiliAction('follow', targetFollowed ? '关注成功' : '已取消关注');
          } else self.finishBiliAction('follow', self.formatBiliActionError(targetFollowed ? '关注失败' : '取消关注失败', data, '账号异常'));
        } catch (e) { self.finishBiliAction('follow', '关注失败: 响应解析失败'); }
      }).catch(function () { self.finishBiliAction('follow', '关注失败: 网络错误'); });
    },

    onCardClick: function (v) {
      if (this.showModal) return;
      if (!v) return;
      // ★ 会员分级（2026-11-06）：简化版（Lite/Plus）不进详情弹窗——
      //   普通视频直接拉播放地址跳全屏播放器；UP主/番剧/合集卡提示升级。
      if (!this.memberFull) {
        if (v.is_user || v.is_fav_folder || v.is_bangumi) {
          this.showToast('完整功能需 Pro 会员', 1800);
          return;
        }
        this.simplifiedPlay(v);
        return;
      }
      // ★ 多选模式：点击=勾选/取消，不开详情
      if (this.selMode && this.isSelContext()) { this.selToggle(v); return; }
      // ★ 推荐连播链（1.21.34）：非链内入口（列表/搜索/历史等直点）= 新链起点；
      //   链内跳转（推荐卡/自动连播）由调用方预置 _relChainKeep 保链
      if (!this._relChainKeep) this.resetRelChain();
      this._relChainKeep = false;
      if (v.bvid) this.relChainMarkPlayed(v.bvid);
      // ★ 新详情 = 新的播放上下文：作废所有在途的播放地址拉取（防上一个详情的
      //   startEmbeddedPlayback 迟到后挂进本详情）
      this.playRequestGen = (this.playRequestGen || 0) + 1;
      this.restoreBackgroundAudioState();
      if (v.is_user) {
        this.goToUpSpace(v.mid, v.title, v.cover);
      } else if (v.is_fav_folder) {
        this.openFavFolder(v);
      } else if (v.is_bangumi) {
        this.openBangumi(v);
      } else if (v.is_bangumi_ep) {
        // ★ 点击番剧某一集 → 直接播放
        this.currentVideo = v;
        this.resetDetailCoverSize();
        this.prepareDetailCover(v);
        this.videoFollowed = false;
        this.videoUrl = '';
        this.detailPages = [];
        this.detailPagesLoading = false;
        this.detailPageIndex = 0;
        this.detailOpenedAt = Date.now();
        this.showModal = true;
        this.scheduleEmbedRectMeasure();
        this.loadVideoOwner(v);
        this.prepareComments(v);
      } else {
        this.currentVideo = v;
        this.resetDetailCoverSize();
        this.prepareDetailCover(v);
        this.videoUrl = '';
        this.videoLiked = false;
        this.videoStat = { like: 0, coin: 0, favorite: 0 };
        this.videoFollowed = false;
        this.videoLikeLoading = false;
        this.detailTab = 'detail';
        this.detailRelated = [];
        this.detailRelatedLoading = false;
        this.detailPages = [];
        this.detailPagesLoading = false;
        this.detailPageIndex = 0;
        this.detailOpenedAt = Date.now();
        this.relatedNavAt = 0;
        this.showModal = true;
        this.scheduleEmbedRectMeasure();
        this.loadVideoOwner(v);
        this.prepareComments(v);
        this.loadVideoRelation();
        this.loadVideoStat();
        this.loadDetailRelated(v);
        this.loadDetailPages(v);
      }
    },
    // ★ 内嵌报错层按钮：复制日志 / 确定（收掉报错回播放器）/ 关闭在模板里直接 closeVideoModal
    biliCopyErrorLog: function () {
      var p = this.$refs.videoPlayer;
      if (p && typeof p.copyErrorLog === 'function') { try { p.copyErrorLog(); } catch (e) {} }
    },
    biliDismissError: function () {
      var p = this.$refs.videoPlayer;
      if (p && typeof p.closeErrorPopup === 'function') { try { p.closeErrorPopup(); } catch (e) {} }
      // 播放器已卸载/拿不到实例时兜底：直接清本页状态，让控制栏回归
      this.bCtrlState.errorPopup = false;
      this.bCtrlState.errorPopupText = '';
    },
    closeVideoModal: function () {
      this.closeCommentImage();
      this.ownerLoadGeneration++;
      // ★ 弹窗关闭 = 播放上下文作废：在途的播放地址拉取完成后不得再启动内嵌播放器
      this.playRequestGen = (this.playRequestGen || 0) + 1;
      this.embedPlayerReady = false;
      if (this.detailTabDeferTimer) { clearInterval(this.detailTabDeferTimer); this.detailTabDeferTimer = null; }
      this.showModal = false;
      this.videoLiked = false;
      this.videoStat = { like: 0, coin: 0, favorite: 0 };
      this.videoFollowed = false;
      this.videoLikeLoading = false;
      this.currentVideoOwner = {};
      this.detailCoverSnapshot = '';
      this.detailCoverFallback = '';
      this.detailCoverRetryCount = 0;
      this.detailCoverLoaded = false;
      this.actionLocks = { like: false, coin: false, triple: false, favorite: false, follow: false };
      this.detailRelated = [];
      this.detailRelatedLoading = false;
      this.resetComments();
      // ★ 关闭详情弹窗：清理内嵌播放器 + 移除事件监听 + 停止弹幕同步
      this.removePlayerListener();
      this.stopBiliDanmakuSync();
      // ★ 修复黑屏：先复位全屏状态（防止 root hole 按全屏尺寸残留 native 视频面）
      this.biliFullscreen = false;
      this.embedLeftWidth = 0;
      // ★ 先把 hole 泊车到 1x1 离屏，触发框架重绘原矩形（愈合 alpha=0 区域）
      this.embeddedHoleParked = true;
      // ★ 再停原生管线（stop 内部等待状态迁移完成会阻塞，延后一拍让界面更新先渲染）
      var closingVp = this.$refs.videoPlayer;
      setTimeout(function () {
        if (closingVp) {
          try { if (closingVp.player && closingVp.player.stop) closingVp.player.stop(); } catch (e) {}
        }
      }, 0);
      this.bCtrlShow = false;
      this.bCtrlShowPagePicker = false;
      // ★ 上一个视频的报错态残留会让新视频的控制栏/弹幕层一直藏着，关闭时复位
      this.bCtrlState.errorPopup = false;
      if (this.embeddedVideo) {
        var selfClose = this;
        var closeGen = (this.embeddedCloseGen || 0) + 1;
        this.embeddedCloseGen = closeGen;
        setTimeout(function () {
          if (selfClose.embeddedCloseGen !== closeGen) return;
          selfClose.embeddedVideo = null;
          selfClose.embeddedHoleParked = false;
          // ★ 该平台 hole 穿透区域对"属性修改/卸载"均不重绘，但新挂载元素可正常绘制
          //   （弹幕层实测）。播放器卸载完成后整体重挂列表子树，用真实内容覆盖透明像素。
          setTimeout(function () {
            if (selfClose.embeddedCloseGen !== closeGen) return;
            try { console.warn('[bili-embed] remount list content to heal hole region'); } catch (e) {}
            // 重挂前把记录的滚动位置交给新 scroller 的出生态：列表不再跳回顶部
            var st = selfClose._listScrollTop;
            if (typeof st === 'number' && st > 0) selfClose.healScrollTop = st;
            selfClose.contentEpoch++;
          }, 120);
        }, 200);
      } else {
        this.embeddedVideo = null;
        this.embeddedHoleParked = false;
      }
      // ★ 关闭时清理控制栏定时器与状态
      if (this.bCtrlHideTimer) { clearTimeout(this.bCtrlHideTimer); this.bCtrlHideTimer = null; }
    },

    // ★ 内嵌播放器控制栏：接收 video.vue 广播的状态快照
    onEmbeddedVideoState: function (s) {
      if (!s) return;
      this.bCtrlState = s;
      // ★ 播完沿检测（1.21.37）：内嵌组件里 falcon.emit 不一定到得了页面（组件作用域
      //   无 $falcon 铁证规则），而 video-state 状态通道（每 tick $emit）是内嵌控制栏
      //   一直在用的可靠通道——videoEnded 上升沿触发一次连播，回落时解锁
      if (s.videoEnded) {
        if (!this._embedEndedHandled) {
          this._embedEndedHandled = true;
          this._relLog('end-edge', (this.currentVideo && this.currentVideo.bvid) || '');
          this.consumeAutoNext({ bvid: (this.currentVideo && this.currentVideo.bvid) || '', pageIndex: Number(s.currentPageIndex) || 0, via: 'state' });
        }
      } else {
        this._embedEndedHandled = false;
      }
      // ★ 稳定播放态标记：确认正在播放且已过加载期（首帧后）才认为原生会话稳定；
      //   播放失败（errorPopup）视为终态，同样放行评论 Tab 切换
      if ((s.isPlaying && !s.loading) || s.errorPopup) this.embedPlayerReady = true;
    },
    // ★ 详情/评论 Tab 切换门控：内嵌播放器半初始化（已挂载但未稳定播放）时，
    //   评论区的挂载会引发右列布局重排，撞上原生视频面初始化窗口可能触发 native 崩溃；
    //   此时延迟切换并重试（最多 ~3s），稳定/终态/播放器消失后立即切换。
    //   无内嵌播放器或已稳定时保持原有即时切换行为不变。
    onDetailTabClick: function (tab) {
      if (tab !== 'comments') {
        // ★ 用户主动点回「详情」：取消挂起的评论延迟切换，避免稍后把用户拽回评论
        if (this.detailTabDeferTimer) { clearInterval(this.detailTabDeferTimer); this.detailTabDeferTimer = null; }
        this.detailTab = tab;
        return;
      }
      if (!this.embeddedVideo || this.embedPlayerReady) { this.detailTab = 'comments'; return; }
      if (this.detailTabDeferTimer) return; // 已在延迟等待中，忽略重复点击
      var self = this;
      var tries = 0;
      try { console.warn('[bili-embed] comments tab deferred: player not stable yet'); } catch (e) {}
      this.detailTabDeferTimer = setInterval(function () {
        tries++;
        if (!self.showModal || !self.embeddedVideo || self.embedPlayerReady || tries >= 10) {
          clearInterval(self.detailTabDeferTimer);
          self.detailTabDeferTimer = null;
          if (tries >= 10 && self.showModal && self.embeddedVideo && !self.embedPlayerReady) {
            try { console.warn('[bili-embed] comments tab defer timeout, switching anyway'); } catch (e) {}
          }
          if (self.showModal) self.detailTab = 'comments';
        }
      }, 300);
    },
    // ★ 内嵌播放器控制栏：控制栏显隐切换 + 4 秒自动隐藏
    toggleBiliControls: function () {
      // 双指缩放/漫游手势后的残留 click 吞掉不切控制栏（与独立页 onScreenTap 同语义）
      var vp0 = this.biliGetPlayer();
      if (vp0 && typeof vp0.shouldSuppressHostTap === 'function' && vp0.shouldSuppressHostTap()) return;
      this.bCtrlShow = !this.bCtrlShow;
      if (this.bCtrlShow) this.startBiliCtrlHide();
    },
    // ★ 双指缩放：触摸事件转发给 video-player 手势引擎（z12000 点击层在最上层，唯一可达通道）
    biliPlayerTouchStart: function (e) {
      var vp = this.biliGetPlayer();
      if (vp && typeof vp.onPlayerTouchStart === 'function') vp.onPlayerTouchStart(e);
    },
    biliPlayerTouchMove: function (e) {
      var vp = this.biliGetPlayer();
      if (vp && typeof vp.onPlayerTouchMove === 'function') vp.onPlayerTouchMove(e);
    },
    biliPlayerTouchEnd: function (e) {
      var vp = this.biliGetPlayer();
      if (vp && typeof vp.onPlayerTouchEnd === 'function') vp.onPlayerTouchEnd(e);
    },
    biliPlayerTouchCancel: function (e) {
      var vp = this.biliGetPlayer();
      if (vp && typeof vp.onPlayerTouchCancel === 'function') vp.onPlayerTouchCancel(e);
    },
    showBiliControls: function () {
      this.bCtrlShow = true;
      this.startBiliCtrlHide();
    },
    startBiliCtrlHide: function () {
      var self = this;
      if (this.bCtrlHideTimer) clearTimeout(this.bCtrlHideTimer);
      this.bCtrlHideTimer = setTimeout(function () { self.bCtrlShow = false; }, 4000);
    },
    // ★ 内嵌播放器控制栏：透传控制方法到 video.vue 播放器实例
    biliGetPlayer: function () {
      return this.$refs.videoPlayer || null;
    },
    biliTogglePlay: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.togglePlay) vp.togglePlay();
      this.showBiliControls();
    },
    biliJump: function (sec) {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.jump) vp.jump(sec);
      this.showBiliControls();
    },
    biliTogglePagePicker: function () {
      this.bCtrlShowPagePicker = !this.bCtrlShowPagePicker;
      var vp = this.biliGetPlayer();
      if (vp && vp.togglePagePicker) vp.togglePagePicker();
      this.showBiliControls();
    },
    biliSwitchToPage: function (idx) {
      this.bCtrlShowPagePicker = false;
      var vp = this.biliGetPlayer();
      if (vp && vp.switchToPage) vp.switchToPage(idx);
      this.showBiliControls();
    },
    biliToggleDanmaku: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleDanmaku) vp.toggleDanmaku();
      this.showBiliControls();
    },
    biliToggleLoop: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleLoop) vp.toggleLoop();
      this.showBiliControls();
    },
    biliToggleNight: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleNightMode) vp.toggleNightMode();
      this.showBiliControls();
    },
    biliToggleRotation: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleRotation) vp.toggleRotation();
      this.showBiliControls();
    },
    biliCycleRate: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.cyclePlaybackRate) vp.cyclePlaybackRate();
      this.showBiliControls();
    },
    // ★ 内嵌播放器控制栏：全屏切换（隐藏右侧详情列，播放器铺满全屏）
    biliToggleFullscreen: function () {
      this.biliFullscreen = !this.biliFullscreen;
      // 全屏状态下强制显示控制栏（矩形变化后样式重算），短暂停留后自动隐藏
      this.bCtrlShow = true;
      var self = this;
      if (this.bCtrlHideTimer) clearTimeout(this.bCtrlHideTimer);
      this.bCtrlHideTimer = setTimeout(function () { self.bCtrlShow = false; }, 2500);
      // ★ 退出全屏后右栏恢复显示，左栏宽度变化，重新实测
      setTimeout(function () { self.measureEmbedLeftWidth(); }, 100);
    },
    biliSeekChanging: function (e) {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.onSeekChanging) vp.onSeekChanging(e);
    },
    biliSeekChange: function (e) {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.onSeekChange) vp.onSeekChange(e);
    },
    biliFormatTime: function (ms) {
      if (typeof ms !== 'number' || isNaN(ms)) ms = 0;
      var s = Math.floor(ms / 1000);
      var h = Math.floor(s / 3600);
      var m = Math.floor((s % 3600) / 60);
      var sec = s % 60;
      var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
      return (h > 0 ? h + ':' : '') + pad(m) + ':' + pad(sec);
    },

    // ★ 详情弹窗左半屏内嵌播放：注册监听（连播/推荐换源）+ 设置 embeddedVideo 供内嵌播放器读取
    // ★ 读取"使用系统播放器"配置（settings.vue 的 sys_adaptation_configs.useSystemVideoPlayer）
    useSystemVideoPlayerConfig: function () {
      try {
        if (this.Dbase && typeof this.Dbase.read === 'function') {
          var configs = this.Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') return !!configs.useSystemVideoPlayer;
        }
      } catch (e) {}
      return false;
    },

    // ★ 实测详情弹窗左栏(.dt-left)实际渲染宽度：不同设备物理/逻辑像素比不同，
    //   getScreenSize 返回的物理宽度不能直接减右栏宽度，否则播放器会遮住右栏。
    //   同时实测右栏(.dt-right，样式恒 280)与播放 shell —— 右栏是「已知样式宽度」的比例尺，
    //   由此可把任何单位系统的实测值换算回样式单位；shell 宽用于诊断铺满情况。
    measureEmbedLeftWidth: function () {
      var self = this;
      try {
        // ★ dom 模块取法走 $page.$dom（chaty/chats 日用验证）；weex.requireModule 本引擎不存在
        var dom = (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) ? self.$page.$dom : null;
        if (!dom || !self.$refs.dtLeft) return;
        dom.getComponentRect(self.$refs.dtLeft, function (res) {
          if (res && res.size && Number(res.size.width) > 0) {
            var measured = Math.round(Number(res.size.width) * 10) / 10; // 保留 1 位小数：floor 会让单位换算偏 0.3%
            if (measured > 0) self.embedLeftWidth = measured;
          }
        });
        if (self.$refs.dtRight) {
          dom.getComponentRect(self.$refs.dtRight, function (res) {
            if (res && res.size && Number(res.size.width) > 0) {
              var measured = Math.round(Number(res.size.width) * 10) / 10;
              if (measured > 0) self.embedRightWidth = measured;
            }
          });
        }
      } catch (e) {}
    },

    // ★ 弹窗打开即预量左右栏：用户点「播放」前实测值就已就位（native 矩形在挂载瞬间定死，
    //    播放后才量来不及参与首轮 play()）
    scheduleEmbedRectMeasure: function () {
      var self = this;
      setTimeout(function () { self.measureEmbedLeftWidth(); }, 120);
    },

    // ★ 实测视口宽（样式坐标单位）：getScreenSize 在 966 设备返回物理宽（比视口宽约 30px），
    //   内嵌播放器等 fixed 布局若按物理宽算会超出右栏（偏宽根因）。根节点 .app 铺满视口，
    //   getComponentRect 量它即得样式坐标系下的真实视口宽，启动时测一次即可。
    measureViewportWidth: function () {
      var self = this;
      try {
        var dom = (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) ? self.$page.$dom : null;
        if (!dom || !self.$refs.appRoot) return;
        dom.getComponentRect(self.$refs.appRoot, function (res) {
          if (res && res.size && Number(res.size.width) > 0) {
            var measured = Math.round(Number(res.size.width) * 10) / 10; // 保留 1 位小数：单位换算精度
            if (measured > 0) self.viewportWidth = measured;
          }
        });
      } catch (e) {}
    },

    startEmbeddedPlayback: function (v, playUrl, extraOpts) {
      var self = this;
      self.stopBiliBackgroundAudio();

      // ★ 用户设置了"使用系统播放器" → 不走内嵌（内嵌会被 video.vue 强制压回内部播放器），
      //    改走全屏 tools_video 唤起系统播放器
      if (self.useSystemVideoPlayerConfig()) {
        var navTitle = (v && v.title) || '';
        self.closeVideoModal();
        self.clearPlayerContext();
        try {
          var falcon = typeof $falcon !== 'undefined' ? $falcon : self.$falcon;
          if (falcon && typeof falcon.navTo === 'function') {
            falcon.navTo('tools_video', { path: playUrl, title: navTitle, useSystemPlayer: true });
            return;
          }
        } catch (e) {}
      }

      // 重新注册监听（覆盖旧的）
      self.removePlayerListener();
      self.playerEventHandler = function (e) {
        var rawData = (e && e.data !== undefined) ? e.data : e;
        if (!rawData) return;
        var evtData = rawData;
        if (typeof rawData === 'string') {
          try { evtData = JSON.parse(rawData); } catch (ex) { return; }
        }
        if (evtData && evtData.action === 'auto_next') {
          self.consumeAutoNext(evtData);
          return;
        }
        if (evtData && evtData.action === 'play_related' && evtData.bvid) {
          var newVideo = {
            bvid: evtData.bvid,
            title: evtData.title || '',
            author: evtData.author || '',
            cover: evtData.cover || '',
            play: evtData.play || 0,
            danmaku: 0
          };
          self.setPendingRelated(newVideo);
        }
      };
      $falcon.on('tools_video', self.playerEventHandler);

      this.embeddedCloseGen = (this.embeddedCloseGen || 0) + 1;
      this.embeddedHoleParked = false;
      // 组装内嵌播放器入参：path/title/autoNext（video.vue 优先读 props.loadOptions）
      var autoNext = '';
      if (extraOpts && typeof extraOpts === 'object' && (extraOpts.autoNext === 'seq' || extraOpts.autoNext === 'random')) {
        autoNext = extraOpts.autoNext;
      }
      self.embeddedVideo = { path: playUrl, title: v.title || '', autoNext: autoNext };
      // ★ 新源 = 新的半初始化窗口：评论 Tab 门控复位，等 onEmbeddedVideoState 报稳定
      self.embedPlayerReady = false;
      // ★ 弹窗渲染完成后复测左栏宽度（兜底：打开时预量若失败）
      setTimeout(function () { self.measureEmbedLeftWidth(); }, 120);
      try { console.warn('[bili-embed] start embedded, bvid=' + (v.bvid || '') + ' url=' + String(playUrl).substring(0, 60)); } catch (e) {}
      self.startBiliDanmakuSync();
    },

    // ★ 内嵌弹幕同步：video.vue 弹幕引擎在组件内不可见（会被 .ov 盖住），
    //   页面根层弹幕直接共享播放器 activeDanmakus 的响应式引用——
    //   video.vue 已改为原地更新（splice/push 不换数组），位置/透明度变化经响应式
    //   自动驱动本层重渲染，这里只以 100ms 低频处理 开关/重置 的引用切换。
    startBiliDanmakuSync: function () {
      var self = this;
      self.stopBiliDanmakuSync();
      self.biliDanmakuTimer = setInterval(function () {
        var vp = self.$refs.videoPlayer;
        if (!vp || !vp.danmakuOn || !vp.hasDanmaku) {
          if (self.biliDanmakuItems.length) self.biliDanmakuItems = [];
          return;
        }
        var items = vp.activeDanmakus || [];
        if (self.biliDanmakuItems !== items) self.biliDanmakuItems = items;
      }, 100);
    },
    stopBiliDanmakuSync: function () {
      if (this.biliDanmakuTimer) { clearInterval(this.biliDanmakuTimer); this.biliDanmakuTimer = null; }
      this.biliDanmakuItems = [];
    },
    // ★ 打开详情时预载评论区（限流：只保留最近一次请求的结果，防止详情快速切换时
    //   多个评论响应在同一窗口内到达、数组反复增长导致图片节点/解码器堆积 OOM）
    prepareComments: function (v) {
      var oid = (v && v.aid) || (v && v.bvid ? this.bv2av(v.bvid) : 0);
      this.commentsOid = oid;
      this.commentsLoadGeneration = (this.commentsLoadGeneration || 0) + 1;
      if (oid && this.Fetch) {
        this.loadComments(true);
      } else {
        this.comments = [];
        this.commentsTop = [];
        this.commentsEnd = true;
        this.commentsLoading = false;
        this.commentsMsg = oid ? '' : '该视频暂无评论';
      }
    },
    resetComments: function () {
      this.comments = [];
      this.commentsTop = [];
      this.commentsNext = 0;
      this.commentsEnd = false;
      this.commentsLoading = false;
      this.commentsMsg = '';
      this.commentsMode = 3;
      this.commentsOid = 0;
    },

    initBridge: function () {
      var self = this;
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          registerChunkBridge(M); // 页面作用域桥接注入共享模块（裸调 openKeyboard 的偏好读取依赖它）
          this.baseUrl = BILI_API_URL; // 注册桥时已按用户线路刷新绑定，重取真实上游
          this.applySvcPayload(); // ★ v0.3 多上游：动态桌面入口载荷（svcBaseUrl…）→ 本实例 ctx 绑定
          probeLmV2(); // 预热 v2 能力探测（读面端点迁移用；无 /lm/v2 的旧上游自动走旧路径）
          var actualM = M.default ? M.default : M;
          this.bridge = actualM;
          this.shell = actualM.Shell || M.Shell || actualM;
          if (actualM.Fetch || M.Fetch) {
            // ★ 正太会员（2.0.90）：api.loliyc.com 自动带 cookie；401/403 弹提示
            this.Fetch = wrapSugarFetch(actualM.Fetch || M.Fetch, function (gate) {
              try { self.memberGateHit(gate); } catch (e) {}
            });
          }
          this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null;
          this.videoPlayer = actualM.Video || M.Video || null;
          try {
            var FilesCtor = actualM.Files || M.Files;
            this.filesBridge = FilesCtor ? new FilesCtor() : actualM;
          } catch (e) {
            this.filesBridge = actualM.Files || M.Files || actualM;
          }
        }
      } catch (e) {}
    },

    updateCardLayout: function () {
      var w = 0;
      try {
        var shell = this.shell || null;
        if (!shell && this.bridge && this.bridge.Shell) shell = this.bridge.Shell;
        if (!shell && typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        if (shell && shell.getScreenSize) {
          var size = shell.getScreenSize();
          if (size && size.width && size.height) {
            var sw = Number(size.width) || 0;
            var sh = Number(size.height) || 0;
            w = Math.max(sw, sh);
            this.screenHeight = Math.min(sw, sh);
          }
        }
      } catch (e) {}

      if (!w) {
        try { if (typeof window !== 'undefined' && window.innerWidth) w = Number(window.innerWidth) || 0; } catch (e) {}
      }
      if (!w) w = 960;

      this.screenWidth = w;

      // ★ 列数自适应（gridCols 按 screenWidth 折算，960/930 屏 4 列）
      var columns = Math.max(1, Number(this.gridCols) || 4);
      var appPaddingX = 8;
      var railWidth = 56;
      var railMarginRight = 6;
      var scrollPaddingX = 12;
      var cardGap = 8;
      var gapsX = cardGap * (columns - 1);

      var available = w - appPaddingX - railWidth - railMarginRight - scrollPaddingX - gapsX;
      var cw = Math.floor(available / columns);
      if (!cw || cw < 60) cw = 60;
      this.cardWidth = cw;
      this.cardImgHeight = Math.floor((cw * 9) / 16);
    },

    cardBoxStyle: function (idx, v) {
      var i = Number(idx) || 0;
      var w = Number(this.cardWidth) || 0;
      if (!w) w = 200;
      var cardGap = 8;
      var mr = (i >= (Math.max(1, Number(this.gridCols) || 4) - 1)) ? 0 : cardGap;
      var st = { width: w + 'px', marginRight: mr + 'px' };
      // ★ 多选勾中：蓝框标示（.vc 本有 border-width:0，此处只加样式不改类）
      if (v && this.selMode && this.isSelContext() && this.isSelPicked(v)) {
        st.borderWidth = '2px';
        st.borderColor = '#2BD4B0';
      }
      return st;
    },

    loadCredentials: function () {
      if (!this.Dbase) return;
      try {
        var c = this.Dbase.read(this.dbK('bili_credentials'));
        if (c && c.sessdata) {
          c.sessdata = this.normalizeSessdata(c.sessdata);
          this.credentials = c; this.isLoggedIn = true; this.loginVerifyState = 'verifying'; this.softVerify();
        }
        // 设备指纹与登录态无关，始终备齐；ticket 延迟到写操作时再取
        this.ensureBuvid3();
        // ticket 延迟 2s 后台取，不阻塞页面加载
        if (c && c.sessdata) {
          var self = this;
          setTimeout(function () { self.ensureBiliTicket(); }, 2000);
        }
      } catch (e) {}
    },
    saveCredentials: function (c, done) {
      if (!c || !String(c.sessdata || '').trim()) return false;
      c.sessdata = this.normalizeSessdata(c.sessdata);
      this.credentials = c; this.isLoggedIn = true; this.loginVerifyState = 'valid';
      if (this.Dbase) try { this.Dbase.write(this.dbK('bili_credentials'), c); } catch (e) {}
      this.ensureBuvid3(done);
      return true;
    },
    clearCredentials: function () {
      this.credentials = null; this.isLoggedIn = false; this.userInfo = {}; this.debugInfo = ''; this.loginVerifyState = 'idle';
      if (this.Dbase) try { this.Dbase.write(this.dbK('bili_credentials'), null); } catch (e) {}
    },
    softVerify: function () {
      if (!this.Fetch || !this.credentials) return;
      var self = this; self.debugInfo = '...'; self.loginVerifyState = 'verifying';
      var url = 'https://api.bilibili.com/x/web-interface/nav';
      var p = self.Fetch.fetch(url, {
        method: 'GET', timeout: 10, headers: self.getBiliHeaders()
      });
      p.then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data && data.data.isLogin) {
            var d = data.data;
            self.userInfo = {
              uname: d.uname,
              mid: d.mid,
              level: d.level_info ? d.level_info.current_level : 0,
              face: d.face,
              is_login: true
            };
            self.isLoggedIn = true; self.loginVerifyState = 'valid'; self.debugInfo = '';
          } else if (data && (data.code === -101 || (data.code === 0 && data.data && data.data.isLogin === false))) {
            self.isLoggedIn = false; self.userInfo = {}; self.loginVerifyState = 'invalid'; self.debugInfo = data.message || '登录已失效';
          } else {
            self.loginVerifyState = 'verify_error'; self.debugInfo = (data && data.message) || '验证暂不可用';
          }
        } catch (e) { self.loginVerifyState = 'verify_error'; self.debugInfo = '验证响应解析失败'; }
      }).catch(function (err) { self.loginVerifyState = 'network_error'; self.debugInfo = '验证失败: ' + (err.message || String(err)); });
    },
    testUserInfo: function () { this.debugInfo = '...'; this.softVerify(); },
    closeLogin: function () { this.stopPolling(); },
    doLogout: function () { this.clearCredentials(); this.tab = 'mine'; this.generateQrCode(); },

    generateQrCode: function () {
      if (!this.Fetch) return;
      var self = this; self.stopPolling(); self.qrLoading = true; self.qrBase64 = ''; self.qrError = ''; self.debugInfo = '';
      self.qrKey = ''; self.qrStatusText = '正在生成二维码'; self.qrStatusColor = '#8C9AB4';
      var generation = self.pollGeneration;
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate';
      self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getLoginHeaders() }).then(function (res) {
        if (generation !== self.pollGeneration) return;
        if (!res || !res.ok) { self.qrLoading = false; self.qrError = '获取二维码失败（HTTP ' + (res ? res.status : 0) + '）'; return; }
        try {
          var data = JSON.parse(self.resText(res));
          var qrData = data && data.data ? data.data : {};
          var qrUrl = String(qrData.url || '');
          var qrKey = String(qrData.qrcode_key || '');
          if (!data || Number(data.code) !== 0 || !qrUrl || !qrKey) { self.qrLoading = false; self.qrError = '登录服务未返回完整二维码'; return; }
          self.$nextTick(function () {
            makeQrDataUrlAsync(qrUrl, {
              errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6,
              generation: generation,
              isCancelled: function (value) { return Number(value) !== Number(self.pollGeneration); }
            }).then(function (result) {
              if (generation !== self.pollGeneration) return;
              self.qrLoading = false;
              self.qrBase64 = result && result.dataUrl ? result.dataUrl : '';
              if (!isValidQrDataUrl(self.qrBase64)) {
                self.qrBase64 = ''; self.qrError = '二维码本地生成失败'; self.qrStatusText = '生成失败'; self.qrStatusColor = '#FF6B61'; return;
              }
              self.qrKey = qrKey;
              self.qrStatusText = '请扫码'; self.qrStatusColor = '#9DF2DA'; self.startPolling(generation);
            }).catch(function (qrError) {
              if (generation !== self.pollGeneration || (qrError && qrError.message === 'cancelled')) return;
              self.qrLoading = false; self.qrBase64 = ''; self.qrError = '二维码本地生成失败'; self.qrStatusText = '生成失败'; self.qrStatusColor = '#FF6B61';
            });
          });
        } catch (e) { self.qrLoading = false; self.qrError = '二维码响应解析失败'; }
      }).catch(function () {
        if (generation !== self.pollGeneration) return;
        self.qrLoading = false; self.qrError = '获取二维码网络失败';
      });
    },
    scheduleQrPoll: function (generation, delay) {
      var self = this;
      if (generation !== self.pollGeneration || !self.qrKey) return;
      self.pollTimer = setTimeout(function () { self.pollTimer = null; self.pollQrCode(generation); }, delay);
    },
    appendBiliLoginStage: function (stage, meta) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var safe = { stage: String(stage || 'unknown').slice(0, 40) };
      meta = meta || {};
      ['httpStatus', 'setCookieCount', 'dataCode', 'shellCode'].forEach(function (key) {
        if (typeof meta[key] === 'number' && isFinite(meta[key])) safe[key] = meta[key];
      });
      ['hasShell', 'hasSessdata', 'hasCsrf', 'hasUserId'].forEach(function (key) {
        if (typeof meta[key] === 'boolean') safe[key] = meta[key];
      });
      try { this.Dbase.appendLog('bili_login', JSON.stringify(safe)); } catch (e) {}
    },
    parseOfficialCurlResponse: function (output) {
      var text = String(output || '');
      var marker = '\r\n\r\n';
      var splitAt = text.lastIndexOf(marker);
      if (splitAt < 0) { marker = '\n\n'; splitAt = text.lastIndexOf(marker); }
      if (splitAt < 0) return { ok: false, status: 0, headers: {}, data: '' };
      var headerText = text.slice(0, splitAt);
      var body = text.slice(splitAt + marker.length);
      var status = 0;
      var statusMatches = headerText.match(/HTTP\/\d(?:\.\d)?\s+(\d{3})/g) || [];
      if (statusMatches.length) {
        var statusMatch = statusMatches[statusMatches.length - 1].match(/(\d{3})$/);
        status = statusMatch ? Number(statusMatch[1]) : 0;
      }
      var setCookies = [];
      var lines = headerText.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var colon = lines[i].indexOf(':');
        if (colon <= 0) continue;
        if (lines[i].slice(0, colon).trim().toLowerCase() === 'set-cookie') {
          setCookies.push(lines[i].slice(colon + 1).trim());
        }
      }
      return {
        ok: status >= 200 && status < 300,
        status: status,
        headers: { 'set-cookie': setCookies.join('\n') },
        data: body,
        body: body,
        setCookieCount: setCookies.length
      };
    },
    pollQrCodeFromOfficialLocal: function (generation) {
      if (!this.shell || typeof this.shell.execAsync !== 'function') return null;
      var key = String(this.qrKey || '');
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(key) || generation !== this.pollGeneration) {
        return Promise.reject(new Error('invalid qrcode key'));
      }
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=' + key;
      // key is strictly allow-listed above; all remaining values are static.
      // -D - keeps every official Set-Cookie line in memory without a server,
      // cookie jar or persistent credential file.
      var command = "curl -sS --http1.1 --connect-timeout 5 --max-time 15 -D - "
        + "-H 'User-Agent: " + BROWSER_UA.replace(/'/g, '') + "' "
        + "-H 'Referer: https://passport.bilibili.com' '" + url + "'";
      var self = this;
      return this.shell.execAsync(command).then(function (result) {
        if (generation !== self.pollGeneration) throw new Error('cancelled');
        var code = result && typeof result === 'object' ? Number(result.code) : 0;
        var output = result && typeof result === 'object' ? result.output : result;
        var response = self.parseOfficialCurlResponse(output);
        // ShellExecutor on some X7 firmware returns -1 for a successfully
        // reaped asynchronous command. The authoritative result is curl's
        // captured HTTP response; reject only when no valid HTTP status exists.
        if (code !== 0 && !(response.status >= 100 && response.status <= 599)) {
          self.appendBiliLoginStage('official_curl_failed', { shellCode: code });
          throw new Error('official curl failed');
        }
        self.appendBiliLoginStage('official_curl_response', {
          httpStatus: Number(response.status) || 0,
          setCookieCount: Number(response.setCookieCount) || 0
        });
        return response;
      });
    },
    startPolling: function (generation) {
      if (typeof generation !== 'number') generation = this.pollGeneration;
      if (generation !== this.pollGeneration) return;
      if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
      this.pollInFlight = false;
      this.scheduleQrPoll(generation, 300);
    },
    stopPolling: function () {
      this.pollGeneration += 1;
      if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
      this.pollInFlight = false;
      this.qrLoading = false;
    },
    pollQrCode: function (generation) {
      if (!this.Fetch || !this.qrKey || generation !== this.pollGeneration || this.pollInFlight) return;
      var self = this;
      self.pollInFlight = true;
      self.appendBiliLoginStage('poll_start', {
        hasShell: !!(self.shell && typeof self.shell.execAsync === 'function')
      });
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=' + encodeURIComponent(self.qrKey);
      var localPoll = self.pollQrCodeFromOfficialLocal(generation);
      var request = localPoll || self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getLoginHeaders() });
      request.then(function (res) {
        if (generation !== self.pollGeneration) return;
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        try {
          var data = JSON.parse(self.resText(res));
          if (!data || Number(data.code) !== 0 || !data.data) { self.qrError = '轮询服务异常'; self.scheduleQrPoll(generation, 3000); return; }
          var d = data.data;
          var code = Number(d.code);
          self.appendBiliLoginStage('poll_state', { dataCode: code, httpStatus: Number(res.status) || 0 });
          if (code === 86101) { self.qrStatusText = '等待扫码'; self.qrStatusColor = '#8C9AB4'; self.scheduleQrPoll(generation, 2500); }
          else if (code === 86090) { self.qrStatusText = '已扫码，请在手机确认'; self.qrStatusColor = '#FFB74D'; self.scheduleQrPoll(generation, 1800); }
          else if (code === 86038) { self.qrStatusText = '已过期'; self.qrStatusColor = '#FF6B61'; self.stopPolling(); }
          else if (code === 0) {
            var creds = self.extractLoginCredentials(data);
            if (!creds.sessdata) {
              creds = self.mergeBiliCredentials(creds, self.extractLoginCredentials({ cookies: self.getFetchResponseHeader(res, 'set-cookie') }));
            }
            self.appendBiliLoginStage('credential_shape', {
              hasSessdata: !!creds.sessdata,
              hasCsrf: !!creds.bili_jct,
              hasUserId: !!creds.dedeuserid,
              setCookieCount: Number(res.setCookieCount) || 0
            });
            if (!creds.sessdata) { self.qrStatusText = '登录失败'; self.qrStatusColor = '#FF6B61'; self.qrError = '官方成功响应缺少 SESSDATA'; self.stopPolling(); return; }
            self.qrStatusText = '成功'; self.qrStatusColor = '#9DF2DA';
            if (!self.saveCredentials(creds, function () { self.softVerify(); self.tab = 'rcmd'; self.getRecommend(); })) return;
            self.stopPolling();
          }
          else { self.qrStatusText = '未知状态'; self.qrStatusColor = '#FFB74D'; self.scheduleQrPoll(generation, 2500); }
        } catch (e) { self.qrError = '轮询响应解析失败'; self.scheduleQrPoll(generation, 3000); }
      }).catch(function () {
        if (generation !== self.pollGeneration) return;
        self.appendBiliLoginStage('poll_request_failed', {
          hasShell: !!(self.shell && typeof self.shell.execAsync === 'function')
        });
        self.qrError = '轮询网络失败'; self.scheduleQrPoll(generation, 3000);
      }).then(function () {
        if (generation === self.pollGeneration) self.pollInFlight = false;
      });
    },

    loadHistory: function () {
      if (this.isLoggedIn && this.credentials) {
        this.loadCloudHistory(false);
        return;
      }
      this.listNoMore = true;
      if (!this.Dbase) { this.tipText = '无历史记录'; this.videos = []; return; }
      try {
        var list = this.Dbase.read(this.dbK('bili_watch_history'));
        if (!Array.isArray(list) || list.length === 0) { this.tipText = '无历史记录'; this.videos = []; return; }
        this.videos = list.map(function (item) {
          return { bvid: item.bvid, title: item.title, author: item.author, author_mid: item.author_mid || '', cover: item.cover, play: item.play, danmaku: item.danmaku };
        });
        this.tipText = '';
      } catch (e) { this.tipText = '读取失败'; this.videos = []; }
    },

    pickHistoryCover: function (item) {
      if (!item || typeof item !== 'object') return '';
      var cover = item.cover || '';
      if (!cover && Array.isArray(item.covers) && item.covers.length > 0) cover = item.covers[0] || '';
      if (!cover) cover = item.pic || '';
      return this.fixCover(cover);
    },

    pickHistoryPlay: function (item) {
      if (!item || typeof item !== 'object') return 0;
      var stat = item.stat || item.cnt_info || {};
      var play = stat.view;
      if (play === undefined || play === null || play === '') play = stat.play;
      if (play === undefined || play === null || play === '') play = item.play;
      play = parseInt(play || 0, 10);
      return isNaN(play) ? 0 : play;
    },

    enrichHistoryVideos: function (items) {
      var self = this;
      var list = Array.isArray(items) ? items : [];
      if (!self.Fetch || list.length === 0) return Promise.resolve(list);
      var tasks = [];
      for (var i = 0; i < list.length; i++) {
        (function (item) {
          if (!item) return;
          var needCover = !item.cover;
          var needPlay = !item.play;
          var needDanmaku = !item.danmaku;
          if (!needCover && !needPlay && !needDanmaku) return;
          if (!item.bvid && !item.aid) return;
          var url = 'https://api.bilibili.com/x/web-interface/view';
          if (item.bvid) url += '?bvid=' + encodeURIComponent(item.bvid);
          else url += '?aid=' + encodeURIComponent(String(item.aid || '0'));
          var task = self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
            .then(function (res) {
              if (!res || !res.ok) return;
              var raw = self.resText(res);
              var data = JSON.parse(raw);
              if (!data || data.code !== 0 || !data.data) return;
              var detail = data.data;
              if (needCover && !item.cover) item.cover = self.fixCover(detail.pic || detail.cover || '');
              if (needPlay && !item.play) {
                var play = detail.stat ? (detail.stat.view || detail.stat.play || 0) : 0;
                item.play = parseInt(play || 0, 10) || 0;
              }
              if (needDanmaku && !item.danmaku) {
                var danmaku = detail.stat ? (detail.stat.danmaku || 0) : 0;
                item.danmaku = parseInt(danmaku || 0, 10) || 0;
              }
              if (!item.author) item.author = (detail.owner && detail.owner.name) || item.author || '';
              if (!item.author_mid) item.author_mid = (detail.owner && detail.owner.mid) || item.author_mid || '';
            })
            .catch(function () {});
          tasks.push(task);
        })(list[i]);
      }
      if (tasks.length === 0) return Promise.resolve(list);
      return Promise.all(tasks).then(function () { return list; });
    },

    loadCloudHistory: function (append) {
      if (!this.Fetch) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.history;
      self.isLoading = true;

      if (!isAppend) {
        self.videos = []; self.tipText = '...'; self.listNoMore = false;
        st.page = 1; st.max = 0; st.view_at = 0; st.hasMore = true;
      }

      var url = 'https://api.bilibili.com/x/web-interface/history/cursor?ps=20&business=archive';
      if (st.max > 0) url += '&max=' + st.max + '&view_at=' + st.view_at;

      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var list = data.data.list || [];
            var incoming = list.map(function (v) {
              return {
                bvid: v.history ? v.history.bvid : '',
                aid: v.history ? v.history.oid : 0,
                title: v.title,
                cover: self.pickHistoryCover(v),
                author: v.author_name || '',
                author_mid: v.author_mid || '',
                play: self.pickHistoryPlay(v),
                danmaku: v.stat ? (v.stat.danmaku || 0) : 0,
                duration: v.duration || 0
              };
            });

            self.enrichHistoryVideos(incoming).then(function (readyList) {
              if (data.data.cursor) {
                st.max = data.data.cursor.max;
                st.view_at = data.data.cursor.view_at;
              }
              var hasMore = (list.length > 0) && (st.max > 0);

              if (isAppend) {
                var merged = self.mergeUniqueVideos(self.videos, readyList);
                self.videos = merged.list;
                if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
                else st.page++;
              } else {
                self.videos = readyList;
                if (!readyList.length) { self.tipText = '暂无云端历史'; st.hasMore = false; self.listNoMore = true; }
                else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
              }
              self.isLoading = false;
            }).catch(function () {
              if (data.data.cursor) {
                st.max = data.data.cursor.max;
                st.view_at = data.data.cursor.view_at;
              }
              var hasMore = (list.length > 0) && (st.max > 0);
              if (isAppend) {
                var merged = self.mergeUniqueVideos(self.videos, incoming);
                self.videos = merged.list;
                if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
                else st.page++;
              } else {
                self.videos = incoming;
                if (!incoming.length) { self.tipText = '暂无云端历史'; st.hasMore = false; self.listNoMore = true; }
                else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
              }
              self.isLoading = false;
            });
            return;
          } else { if (!isAppend) self.tipText = data.message || '获取失败'; }
        } catch (e) { if (!isAppend) self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },
    getRecommend: function (append) {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) { this.tipText = '请先登录'; this.goNav('mine'); return; }
      var self = this;
      var isAppend = !!append;
      self.isLoading = true;
      if (!isAppend) {
        self.recommendNoMore = false;
        self.recommendAutoRetry = 0;
        self.videos = [];
        self.tipText = '...';
      }
      var body = { sessdata: self.credentials.sessdata, bili_jct: self.credentials.bili_jct, dedeuserid: self.credentials.dedeuserid, fresh_idx: self.freshIdx, ps: 20 };
      var p = self.Fetch.fetch(self.baseUrl + '/bili/recommend', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = data.data.videos || [];
            self.freshIdx++;
            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added > 0) {
                self.recommendAutoRetry = 0;
                self.tipText = '';
              } else if (incoming.length > 0 && self.recommendAutoRetry < 2) {
                self.recommendAutoRetry++;
                self.isLoading = false;
                self.getRecommend(true);
                return;
              } else {
                self.recommendNoMore = true;
                if (!self.videos.length) self.tipText = '暂无推荐';
              }
            } else {
              self.videos = incoming;
              self.tipText = self.videos.length ? '' : '暂无推荐';
            }
          } else {
            self.tipText = data.error || '失败';
            if (!isAppend && self.tab === 'rcmd') { self.isLoading = false; self.tab = 'hot'; self.getHot(); return; }
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
          if (!isAppend && self.tab === 'rcmd') { self.isLoading = false; self.tab = 'hot'; self.getHot(); return; }
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.isLoading = false;
        self.tipText = err.message || String(err);
        if (!isAppend && self.tab === 'rcmd') { self.tab = 'hot'; self.getHot(); }
      });
    },
    getHot: function (append) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      var isAppend = !!append;
      self.isLoading = true;
      if (!isAppend) {
        self.videos = []; self.keyword = ''; self.tipText = '...';
        self.listNoMore = false;
        self.hotLoadLimit = 20;
      } else {
        self.hotLoadLimit += 40;
      }
      var p = self.lmHas('hot')
        ? self.lmHot(self.hotLoadLimit)
            .then(function (videos) { return self.lmLegacyOk({ videos: videos }); })
            .catch(function (err) { return self.lmLegacyErr(err); })
        : self.Fetch.fetch(self.baseUrl + '/bili/hot?limit=' + self.hotLoadLimit, { method: 'GET', timeout: 15 });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = data.data.videos || [];
            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added === 0 || self.hotLoadLimit >= 100) self.listNoMore = true;
            } else {
              self.videos = incoming;
              if (!self.videos.length) self.tipText = '暂无热门';
            }
          } else { if (!isAppend) self.tipText = data.error || '失败'; }
        } else { if (!isAppend) self.tipText = 'HTTP ' + res.status; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    getFeed: function (append) {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) { this.tipText = '请先登录'; this.goNav('mine'); return; }
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.feed;
      self.isLoading = true;

      if (!isAppend) {
        self.videos = []; self.tipText = '...'; self.listNoMore = false;
        st.page = 1; st.offset = ''; st.hasMore = true;
      }

      var url = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video';
      if (st.offset) url += '&offset=' + encodeURIComponent(st.offset);

      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var items = data.data.items || [];
            var incoming = [];
            for (var i = 0; i < items.length; i++) {
              var item = items[i];
              if (!item || !item.modules || !item.modules.module_dynamic) continue;
              var major = item.modules.module_dynamic.major;
              if (!major || !major.archive) continue;
              var v = major.archive;
              var author = item.modules.module_author || {};
              incoming.push({
                bvid: v.bvid,
                aid: v.aid,
                title: v.title,
                cover: self.fixCover(v.cover || ''),
                author: author.name || '',
                author_mid: author.mid || '',
                play: v.stat ? v.stat.play : 0,
                danmaku: v.stat ? v.stat.danmaku : 0,
                duration: v.duration_text || ''
              });
            }
            
            if (data.data.offset) st.offset = data.data.offset;
            var hasMore = !!data.data.has_more;

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
              else st.page++;
            } else {
              self.videos = incoming;
              if (!incoming.length) { self.tipText = '暂无动态'; st.hasMore = false; self.listNoMore = true; }
              else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
            }
          } else { if (!isAppend) self.tipText = data.message || '获取失败'; }
        } catch (e) { if (!isAppend) self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    loadSearchHistory: function () {
      if (!this.Dbase) return;
      try { var h = this.Dbase.read(this.dbK('bili_search_history')); if (Array.isArray(h)) this.searchHistory = h; } catch (e) {}
    },
    saveSearchHistory: function (kw) {
      if (!this.Dbase || !kw) return;
      try {
        var idx = this.searchHistory.indexOf(kw); if (idx > -1) this.searchHistory.splice(idx, 1);
        this.searchHistory.unshift(kw); if (this.searchHistory.length > 20) this.searchHistory = this.searchHistory.slice(0, 20);
        this.Dbase.write(this.dbK('bili_search_history'), this.searchHistory);
      } catch (e) {}
    },
    clearSearchHistory: function () { this.searchHistory = []; if (this.Dbase) try { this.Dbase.write(this.dbK('bili_search_history'), []); } catch (e) {} },
    openKeyboardForSearch: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw !== null) this.keyword = kw;
    },
    doSearch: function (append) {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      var isAppend = !!append;

      if (!isAppend) {
        self.saveSearchHistory(self.keyword);
        self.tab = 'search_result';
        self.videos = [];
        self.tipText = '搜索中...';
        self.resetListPage('search_result');
      }

      var st = self.pageMap.search_result;
      self.isLoading = true;

      var p = (self.lmHas('search') && self.searchType === 'video')
        ? self.lmSearch(self.keyword, st.page)
            .then(function (videos) { return self.lmLegacyOk({ videos: videos }); })
            .catch(function (err) { return self.lmLegacyErr(err); })
        : self.Fetch.fetch(self.baseUrl + '/bili/search', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyword: self.keyword, page: st.page, type: self.searchType }) });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = [];
            if (self.searchType === 'user') {
              incoming = (data.data.users || []).map(function (u) { return { is_user: true, mid: u.mid, cover: u.face, title: u.uname, author: '粉丝: ' + self.formatNum(u.fans) }; });
            } else if (self.searchType === 'bangumi') {
              incoming = (data.data.bangumis || []).map(function (b) {
                return {
                  is_bangumi: true,
                  season_id: b.season_id,    // ← 补
                  media_id: b.media_id,      // ← 补
                  title: b.title,
                  cover: self.fixCover(b.cover || ''),
                  author: (b.areas || '') + (b.score ? ' · ★' + b.score : ''),
                  play: 0,
                  ep_size: b.ep_size,
                  score: b.score,
                  url: b.url,
                  cv: b.cv
                };
              });
            } else {
              incoming = data.data.videos || [];
            }

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added === 0 || incoming.length === 0) {
                st.hasMore = false;
                self.listNoMore = true;
              } else {
                st.page++;
              }
            } else {
              self.videos = incoming;
              if (incoming.length === 0) {
                self.tipText = '未找到';
                st.hasMore = false;
                self.listNoMore = true;
              } else {
                self.tipText = '';
                st.page = 2;
              }
            }
            if (st.page > 50) { st.hasMore = false; self.listNoMore = true; }
          } else { if (!isAppend) self.tipText = data.error || '失败'; }
        } else { if (!isAppend) self.tipText = 'HTTP ' + res.status; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    goToUpSpace: function (mid, uname, face) {
      if (!mid || !this.Fetch) return;
      this.closeVideoModal();
      this.tab = 'up_space';
      this.currentUp = { mid: mid, uname: uname || 'UP主', face: face || '', fans: '', sign: '' };
      this.videos = [];
      this.tipText = '加载中...';
      this.resetListPage('up_space');
      this.loadUpProfile(mid);
      this.loadUpVideos(false);
    },

    loadUpProfile: function (mid) {
      var self = this;
      var url = 'https://api.bilibili.com/x/web-interface/card?mid=' + mid;
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var card = data.data.card || {};
            if (self.currentUp && self.currentUp.mid == mid) {
              self.currentUp.uname = card.name || self.currentUp.uname;
              self.currentUp.face = self.fixCover(card.face || self.currentUp.face);
              self.currentUp.fans = self.formatNum(data.data.follower || 0) + ' 粉丝';
              self.currentUp.sign = card.sign || '';
            }
          }
        } catch (e) {}
      }).catch(function () {});
    },

    loadUpVideos: function (append) {
      if (!this.Fetch || !this.currentUp || this.isLoading) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.up_space;
      self.isLoading = true;

      var body = { mid: Number(self.currentUp.mid), page: st.page, page_size: 50 };
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }

      var p = self.Fetch.fetch(self.baseUrl + '/bili/up/videos', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = data.data.videos || [];
            var total = data.data.total || 0;

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added === 0 || incoming.length === 0) {
                st.hasMore = false; self.listNoMore = true;
              } else { st.page++; }
            } else {
              self.videos = incoming;
              if (!incoming.length) {
                self.tipText = '暂无投稿'; st.hasMore = false; self.listNoMore = true;
              } else {
                self.tipText = ''; st.page = 2;
              }
            }
            if (total > 0 && self.videos.length >= total) {
              st.hasMore = false; self.listNoMore = true;
            }
          } else { if (!isAppend) self.tipText = data.error || '获取失败'; }
        } else { if (!isAppend) self.tipText = 'HTTP ' + res.status; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    // ===== 收藏夹 =====
    goFav: function () {
      if (!this.isLoggedIn || !this.credentials) {
        this.tab = 'fav_folders'; this.tipText = '请先登录'; this.videos = [];
        this.goNav('mine'); return;
      }
      this.tab = 'fav_folders';
      this.currentFavFolder = null;
      this.loadFavFolders();
    },
    loadFavFolders: function () {
      if (!this.Fetch) return;
      var self = this;
      self.isLoading = true; self.videos = []; self.tipText = '加载收藏夹...';
      
      var mid = this.userInfo.mid || (this.credentials ? this.credentials.dedeuserid : '');
      var url = 'https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + mid;
      
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var folders = data.data.list || [];
            self.favFolders = folders;
            self.videos = folders.map(function (f) {
              return {
                is_fav_folder: true,
                media_id: f.id,
                title: f.title,
                cover: self.fixCover(f.cover || ''),
                author: '共 ' + (f.media_count || 0) + ' 个视频',
                play: 0
              };
            });
            if (!self.videos.length) self.tipText = '暂无收藏夹';
          } else { self.tipText = data.message || '失败'; }
        } catch (e) { self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { self.tipText = err.message || String(err); self.isLoading = false; });
    },
    openFavFolder: function (folder) {
      if (!folder || !folder.media_id) return;
      this.tab = 'fav_videos';
      this.currentFavFolder = { media_id: folder.media_id, title: folder.title, media_count: folder.author };
      this.resetListPage('fav_videos');
      this.loadFavVideos(folder.media_id, false);
    },
    loadFavVideos: function (media_id, append) {
      if (!this.Fetch) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.fav_videos;
      self.isLoading = true;

      if (!isAppend) { self.videos = []; self.tipText = '加载中...'; }

      var url = 'https://api.bilibili.com/x/v3/fav/resource/list?media_id=' + media_id + '&pn=' + st.page + '&ps=20&keyword=&order=mtime&type=0&tid=0&platform=web';
      
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var info = data.data.info || {};
            if (self.currentFavFolder && info.title)
              self.currentFavFolder.title = info.title;

            var list = data.data.medias || [];
            var incoming = list.map(function (v) {
              var upper = v.upper || {};
              return { bvid: v.bvid, aid: v.id, title: v.title,
                       cover: self.fixCover(v.cover || ''),
                       author: upper.name || '', author_mid: upper.mid || '',
                       play: v.cnt_info ? v.cnt_info.play : 0, 
                       danmaku: v.cnt_info ? v.cnt_info.danmaku : 0, 
                       duration: v.duration };
            });
            var hasMore = !!data.data.has_more;

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
              else st.page++;
            } else {
              self.videos = incoming;
              if (!incoming.length) { self.tipText = '收藏夹为空'; st.hasMore = false; self.listNoMore = true; }
              else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
            }
          } else { if (!isAppend) self.tipText = data.message || '失败'; }
        } catch (e) { if (!isAppend) self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    // ===== 视频合集 =====
    onCollectionBtnClick: function () {
      var v = this.currentVideo;
      if (!v || !v.bvid || !this.Fetch) return;
      this.openCollectionFromVideo(v);
    },

    // ★ 打开合集（可复用：详情页按钮 / 本地收藏合集列表）
    openCollectionFromVideo: function (v) {
      if (!v || !v.bvid || !this.Fetch) return;
      var self = this;
      self.videoUrl = '获取合集中...';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/collection/' + v.bvid, { method: 'GET', timeout: 15 });
      p.then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) { self.videoUrl = '获取合集失败'; return; }
        if (!data.data.is_collection) { self.videoUrl = '该视频不属于任何合集'; return; }

        self.prevTabBeforeCollection = self.tab;
        self.prevVideosBeforeCollection = self.videos.slice();
        self.currentCollection = {
          season_id: data.data.season_id,
          mid: data.data.mid,
          season_title: data.data.season_title,
          ep_count: data.data.ep_count,
          parent_bvid: v.bvid
        };
        self.tab = 'collection';
        self.resetListPage('collection');

        var allEps = [];
        var sections = data.data.sections || [];
        sections.forEach(function (sec) {
          if (sec.episodes && Array.isArray(sec.episodes)) {
            allEps = allEps.concat(sec.episodes);
          }
        });

        if (allEps.length > 0) {
          self.videos = allEps.map(function (ep) {
            return {
              bvid: ep.bvid,
              aid: ep.aid,
              title: ep.title,
              cover: self.fixCover(ep.cover || ''),
              author: v.author || '',
              author_mid: v.author_mid || '',
              play: ep.play,
              danmaku: ep.danmaku,
              duration: ep.duration,
            };
          });
          self.pageMap.collection.hasMore = false;
          self.listNoMore = true;
        } else {
          self.videos = [];
          self.tipText = '合集为空';
          self.pageMap.collection.hasMore = false;
          self.listNoMore = true;
        }

        self.closeVideoModal();
        self.refreshCollectionFavState();
        self.loadAutoPlayState();
        if (self.autoPlayOn) self.writeAutoNextQueue();
      }).catch(function (err) {
        self.videoUrl = err.message || String(err);
      });
    },

    loadCollectionPage: function (append) {
      if (!this.Fetch || !this.currentCollection || this.isLoading) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.collection;
      self.isLoading = true;

      var parentBvid = self.currentCollection.parent_bvid;
      if (!parentBvid) {
        self.tipText = '合集已全部加载';
        st.hasMore = false;
        self.listNoMore = true;
        self.isLoading = false;
        return;
      }

      var body = {
        bvid: parentBvid
      };
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/collection', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var allEps = data.data.episodes || [];
            if (Array.isArray(allEps) && allEps.length) {
              var incoming = allEps.map(function (ep) {
                return { bvid: ep.bvid, aid: ep.aid, title: ep.title,
                         cover: self.fixCover(ep.cover || ''),
                         play: ep.play, danmaku: ep.danmaku, duration: ep.duration };
              });
              if (isAppend) {
                var merged = self.mergeUniqueVideos(self.videos, incoming);
                self.videos = merged.list;
              } else {
                self.videos = incoming;
              }
              if (self.currentCollection) {
                self.currentCollection.ep_count = allEps.length;
              }
            } else {
              if (!isAppend) { self.tipText = '合集为空'; self.videos = []; }
            }
          }
        }
        st.hasMore = false;
        self.listNoMore = true;
        self.isLoading = false;
      }).catch(function () { st.hasMore = false; self.listNoMore = true; self.isLoading = false; });
    },

    closeCollection: function () {
      this.currentCollection = null;
      if (this.prevTabBeforeCollection) {
        this.tab = this.prevTabBeforeCollection;
        this.videos = this.prevVideosBeforeCollection || [];
        this.prevTabBeforeCollection = '';
        this.prevVideosBeforeCollection = [];
      } else {
        this.tab = 'hot'; this.getHot();
      }
    },

    // ===== 详情分集列表（1.21.39）：右列内联多P，直接切P，不跳独立页 =====
    loadDetailPages: function (v) {
      if (!v || !v.bvid || v.is_local || v.is_bangumi_ep || !this.Fetch) return;
      var self = this;
      self.detailPagesLoading = true;
      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + v.bvid, { method: 'GET', timeout: 8, headers: self.getBiliHeaders() });
      p.then(function (res) {
        // 迟响应守卫：详情已切走就丢弃
        if (!self.currentVideo || self.currentVideo.bvid !== v.bvid) return;
        self.detailPagesLoading = false;
        if (!res.ok) return;
        var d = null;
        try { d = JSON.parse(self.resText(res)); } catch (e) {}
        if (!d || d.code !== 0 || !Array.isArray(d.data)) return;
        var arr = [];
        for (var i = 0; i < d.data.length; i++) {
          var pg = d.data[i];
          if (!pg || !pg.cid) continue;
          arr.push({ cid: pg.cid, page: pg.page || (i + 1), title: pg.part || ('P' + (pg.page || (i + 1))), duration: pg.duration || 0 });
        }
        self.detailPages = arr;
        // ★ 多P详情：分P列表可能比拉流晚到，到达时按当前P补挂连播队列
        if (self.autoPlayOn && arr.length > 1 && self.currentVideo && self.currentVideo.bvid === v.bvid) {
          self.writeAutoNextQueue(v.bvid, self.detailActivePageIndex());
        }
      }).catch(function () {
        if (!self.currentVideo || self.currentVideo.bvid !== v.bvid) return;
        self.detailPagesLoading = false;
      });
    },
    detailActivePageIndex: function () {
      // 播放器活着=以播放器当前P为准（含控制栏P选择器切换），否则以详情选择为准
      if (this.embeddedVideo && this.bCtrlState && Array.isArray(this.bCtrlState.videoPages) && this.bCtrlState.videoPages.length > 1) {
        return this.bCtrlState.currentPageIndex || 0;
      }
      return this.detailPageIndex || 0;
    },
    onDetailPageClick: function (idx) {
      if (!Array.isArray(this.detailPages) || idx < 0 || idx >= this.detailPages.length) return;
      if (idx === this.detailActivePageIndex()) return;
      var vp = this.embeddedVideo ? (this.$refs.videoPlayer || null) : null;
      if (vp && typeof vp.switchToPage === 'function') {
        // 播放中切P：走播放器内换源（拉地址+按cid换弹幕+重启管线，与控制栏P选择器同路）
        this.detailPageIndex = idx;
        vp.switchToPage(idx);
        return;
      }
      // 未播/播放器不可用：记待播P，直接起播
      this.detailPageIndex = idx;
      this.pendingPageIndex = idx;
      this.playBiliVideo(this.currentVideo);
    },

    // ===== 分P列表（类似合集） =====
    onPagesBtnClick: function () {
      var v = this.currentVideo;
      if (!v || !v.bvid || !this.Fetch) return;
      var self = this;
      self.tipText = '获取分P列表中...';
      self.isLoading = true;
      self.currentPages = [];
      self.prevTabBeforePages = self.tab;
      self.prevVideosBeforePages = self.videos.slice();
      self.tab = 'pages';

      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + v.bvid, { method: 'GET', timeout: 8, headers: self.getBiliHeaders() });
      p.then(function (res) {
        self.isLoading = false;
        if (!res.ok) { self.tipText = '分P列表加载失败'; self.closeVideoModal(); return; }
        var d = null;
        try { d = JSON.parse(self.resText(res)); } catch (e) {}
        if (!d || d.code !== 0 || !Array.isArray(d.data)) { self.tipText = '分P列表加载失败'; self.closeVideoModal(); return; }
        var arr = [];
        for (var i = 0; i < d.data.length; i++) {
          var pg = d.data[i];
          if (!pg || !pg.cid) continue;
          arr.push({
            cid: pg.cid,
            page: pg.page || (i + 1),
            title: pg.part || ('P' + (pg.page || (i + 1))),
            duration: pg.duration || 0
          });
        }
        if (arr.length <= 1) {
          self.tipText = '该视频为单P';
          self.currentPages = [];
        } else {
          self.currentPages = arr;
          self.tipText = '';
        }
        self.closeVideoModal();
      }).catch(function () {
        self.isLoading = false;
        self.tipText = '分P列表加载失败';
        self.closeVideoModal();
      });
    },

    closePages: function () {
      this.currentPages = [];
      this.pendingPageIndex = 0;
      if (this.prevTabBeforePages) {
        this.tab = this.prevTabBeforePages;
        this.videos = this.prevVideosBeforePages || [];
        this.prevTabBeforePages = '';
        this.prevVideosBeforePages = [];
      } else {
        this.tab = 'hot'; this.getHot();
      }
    },

    playBiliVideoAt: function (pi) {
      var pg = this.currentPages[pi];
      if (!pg || !this.currentVideo) return;
      this.pendingPageIndex = pi;
      this.playBiliVideo(this.currentVideo);
    },

    formatDuration: function (sec) {
      if (!sec) return '';
      var s = Math.floor(sec % 60);
      var m = Math.floor(sec / 60) % 60;
      var h = Math.floor(sec / 3600);
      var sStr = s < 10 ? '0' + s : '' + s;
      if (h > 0) return h + ':' + (m < 10 ? '0' + m : m) + ':' + sStr;
      return m + ':' + sStr;
    },

    // ===== 番剧 =====
    openBangumi: function (b) {
      if (!b || !this.Fetch) return;
      if (!b.season_id && !b.media_id) {
        this.tipText = '番剧信息不全';
        return;
      }
      var self = this;
      // 保存当前列表，便于返回
      self.prevTabBeforeBangumi = self.tab;
      self.prevVideosBeforeBangumi = self.videos.slice();

      self.tab = 'bangumi_eps';
      self.currentBangumi = {
        season_id: b.season_id,
        media_id: b.media_id,
        title: b.title,
        cover: b.cover
      };
      self.videos = [];
      self.tipText = '加载剧集中...';

      var body = {};
      if (b.season_id) body.season_id = Number(b.season_id);
      else if (b.media_id) body.media_id = Number(b.media_id);
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }

      var p = self.Fetch.fetch(self.baseUrl + '/bili/bangumi/detail', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (!res.ok) { self.tipText = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) { self.tipText = data.error || '加载失败'; return; }

        var d = data.data;
        if (self.currentBangumi) {
          self.currentBangumi.title = d.title || self.currentBangumi.title;
          self.currentBangumi.total_ep = d.total_ep;
        }
        var eps = d.episodes || [];
        if (!eps.length) { self.tipText = '暂无剧集'; return; }

        self.videos = eps.map(function (ep) {
          return {
            is_bangumi_ep: true,
            ep_id: ep.ep_id,
            cid: ep.cid,
            bvid: ep.bvid,
            aid: ep.aid,
            title: (ep.title ? ('第' + ep.title + '话') : '') + (ep.long_title ? (' ' + ep.long_title) : ''),
            cover: self.fixCover(ep.cover || d.cover || ''),
            author: d.title || '',
            play: 0,
            danmaku: 0,
            duration: ep.duration ? Math.round(ep.duration / 1000) : 0,
            badge: ep.badge || ''
          };
        });
        self.tipText = '';
      }).catch(function (err) { self.tipText = err.message || String(err); });
    },
    
    closeBangumi: function () {
      this.currentBangumi = null;
      if (this.prevTabBeforeBangumi) {
        this.tab = this.prevTabBeforeBangumi;
        this.videos = this.prevVideosBeforeBangumi || [];
        this.prevTabBeforeBangumi = '';
        this.prevVideosBeforeBangumi = [];
      } else {
        this.goSearchLanding();
      }
    },

    // ===== 播放记录 =====
    saveWatchHistory: function (v, url) {
      if (!this.Dbase || !v) return;
      try {
        var key = this.dbK('bili_watch_history'); var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var bvid = v.bvid || '';
        if (bvid) { for (var i = 0; i < list.length; i++) { if (list[i] && list[i].bvid === bvid) { list.splice(i, 1); break; } } }
        list.unshift({ bvid: bvid, title: v.title || '', author: v.author || '', author_mid: v.author_mid || v.mid || '', cover: v.cover || '', play: v.play || 0, danmaku: v.danmaku || 0, playUrl: url || '', time: Date.now() });
        if (list.length > 200) list = list.slice(0, 200);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    // ===== ★ 核心：B站视频播放流程 =====

    getVideoUrl: function () {
      var v = this.currentVideo;
      if (!v) return;

      // 本地视频
      if (v.is_local && v.localVideo) {
        this.videoUrl = v.localVideo;
        if (this.showModal) {
          // ★ 详情弹窗内嵌播放：留在左半屏播，不 navTo 全屏
          this.clearPlayerContext();
          this.stopBiliBackgroundAudio();
          this.startEmbeddedPlayback(v, v.localVideo, null);
          return;
        }
        this.clearPlayerContext();
        this.stopBiliBackgroundAudio();
        $falcon.navTo('tools_video', { path: v.localVideo, title: v.title || '' });
        return;
      }

      // ★ 番剧分集
      if (v.is_bangumi_ep) {
        if (!this.Fetch) return;
        this.videoUrl = '获取中...';
        this.playBangumiEp(v);
        return;
      }

      if (!this.Fetch || !v.bvid) return;
      this.videoUrl = '获取中...';
      this.playBiliVideo(v);
    },

    // ★ 新增：播放番剧分集
    playBangumiEp: function (v) {
      var self = this;
      var reqGen = self.playRequestGen;  // ★ 同 playBiliVideo：异步完成后校验代数
      var body = {};
      if (v.ep_id) body.ep_id = Number(v.ep_id);
      if (v.cid) body.cid = Number(v.cid);
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }

      var p = self.Fetch.fetch(self.baseUrl + '/bili/bangumi/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.play_url) {
          self.videoUrl = data.error || '无播放地址（可能需要大会员或登录）';
          return;
        }
        var playUrl = data.data.play_url;
        // ★ 代数校验：详情已关闭/已切换 → 丢弃迟到的播放启动
        if (reqGen !== self.playRequestGen) {
          try { console.warn('[bili-embed] drop stale bangumi play start, gen ' + reqGen + '->' + self.playRequestGen); } catch (e) {}
          return;
        }
        self.videoUrl = playUrl;

        // 番剧弹幕用 cid 取（复用已有 xml 接口）
        var danmakus = [];
        if (v.cid) {
          // 复用 /bili/video/danmaku/{bvid} 不行，因为没有 bvid
          // 用一个简单的 GET：直接请求 comment.bilibili.com，但前端有跨域问题
          // 这里偷懒：番剧暂不加载弹幕（或后端再加一个 by_cid 接口）
        }

        self.writePlayerContext(v, danmakus, []);  // 番剧不展示推荐
        if (self.showModal) {
          // ★ 详情弹窗内嵌播放：留在左半屏播
          self.startEmbeddedPlayback(v, playUrl, null);
          return;
        }
        self.closeVideoModal();
        self.openPlayerWithCallback(v, playUrl);
      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },

    // ===== Heartbeat =====
    bv2av: function (bvid) {
      if (!bvid || bvid.length !== 12) return 0;
      var table = 'fZodR9XQDSUm21yCkr6zBqiveYah8bt4xsWpHnJE7jL5VG3guMTKNPAwcF';
      var tr = {};
      for (var i = 0; i < 58; i++) tr[table[i]] = i;
      var s = [11, 10, 3, 8, 4, 6];
      var xor = 177451812;
      var add = 8728348608;
      var r = 0;
      for (var j = 0; j < 6; j++) r += tr[bvid[s[j]]] * Math.pow(58, j);
      return (r - add) ^ xor;
    },
    reportHeartbeat: function (v, pageIndex) {
      if (!this.Fetch || !this.isLoggedIn) return;
      var self = this;
      var pi = pageIndex || 0;
      var bvid = v.bvid;
      var aid = v.aid || (bvid ? self.bv2av(bvid) : 0);
      
      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + bvid, { method: 'GET', timeout: 5, headers: self.getBiliHeaders() });
      p.then(function(res) {
        var raw = self.resText(res);
        var cid = 0;
        try {
          var d = JSON.parse(raw);
          if (d.code === 0 && d.data && d.data.length > 0) {
            var pg = d.data[pi] || d.data[0];
            cid = pg ? pg.cid : 0;
          }
        } catch(e) {}
        
        var csrf = self.getCsrf();
        var hbBody = 'aid=' + aid + '&bvid=' + bvid + '&cid=' + cid + '&type=3&dt=2&played_time=1&real_played_time=1&realtime=1&play_type=1&csrf=' + csrf + '&spmid=333.788.0.0';
        self.Fetch.fetch('https://api.bilibili.com/x/click-interface/web/heartbeat', {
          method: 'POST',
          timeout: 5,
          headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded', 'Origin': 'https://www.bilibili.com', 'Referer': 'https://www.bilibili.com/video/' + bvid }),
          body: hbBody
        }).catch(function() {});
      }).catch(function() {});
    },

    // ★ 完整B站播放流程：获取地址 → 并行拉弹幕+推荐 → 写 context → 打开播放器 → 监听回调
    playBiliVideo: function (v) {
      var self = this;
      var bvid = v.bvid;
      var pageIndex = self.pendingPageIndex || 0;
      self.pendingPageIndex = 0;  // 用后即重置，避免后续普通播放沿用分P索引
      // ★ 捕获请求代数：拉地址是异步的（数秒），期间用户可能关弹窗/切推荐/开新详情；
      //   完成时若代数已变，说明本次播放上下文已作废，必须丢弃（否则把旧流挂进新详情）
      var reqGen = self.playRequestGen;

      self.reportHeartbeat(v, pageIndex);

      var body = {
        bvid: bvid,
        page_index: pageIndex,
        force_quality: 16
      };

      var p = self.lmHas('stream')
        ? self.lmStreamReq(bvid, pageIndex, 16)
        : self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
            method: 'POST',
            timeout: 15,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });

      p.then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.play_url) {
          self.videoUrl = '无播放地址';
          return;
        }

        var originalUrl = data.data.play_url;
        var playUrl = originalUrl;
        self.videoUrl = playUrl;
        self.saveWatchHistory(v, playUrl);

        // 后续拉弹幕、推荐等逻辑不变...
        var danmakus = [];
        var related = [];
        var pages = [];
        var done = 0;
        var total = 3;

        var onAllDone = function () {
          // ★ 代数校验：用户已离开发起时的详情 → 丢弃迟到的播放启动（设备重启/卡死防御）
          if (reqGen !== self.playRequestGen) {
            try { console.warn('[bili-embed] drop stale play start, bvid=' + (bvid || '') + ' gen ' + reqGen + '->' + self.playRequestGen); } catch (e) {}
            return;
          }
          try { console.warn('[bili-dm] context write, danmakus=' + (danmakus ? danmakus.length : 0) + ' pages=' + (pages ? pages.length : 0)); } catch (e) {}
          self.writePlayerContext(v, danmakus, related, pages, pageIndex, playUrl);
          var extraOpts = null;
          if (self.autoPlayOn && self.isAutoPlayListTab() && self.autoPlayListCount() > 1) {
            self.writeAutoNextQueue(v.bvid, pageIndex);
            extraOpts = { autoNext: self.autoPlayMode === 'random' ? 'random' : 'seq' };
            // 连播 armed 提示：真机排查"连播不生效"——能看到它说明本集播完会自动续
            self.showToast('连播已就绪(' + (self.autoPlayMode === 'random' ? '随机' : '顺序') + ')，播完自动下一集');
          } else if (self.autoPlayOn) {
            // 开着连播但本次没挂上：把原因说清楚，不再无声失效
            var why = (!self.isAutoPlayListTab()) ? '当前页面没有可连播列表' : ((self.autoPlayListCount() || 0) <= 1 ? '列表里只有1个视频' : '未知原因');
            self.showToast('连播本次未生效：' + why);
          }
          if (self.showModal) {
            // ★ 详情弹窗打开状态：内嵌到左半屏播放，不 navTo 全屏（连播换源也走这里）
            self.startEmbeddedPlayback(v, playUrl, extraOpts);
            return;
          }
          self.closeVideoModal();
          self.openPlayerWithCallback(v, playUrl, extraOpts);
        };

        var checkDone = function () {
          done++;
          if (done >= total) onAllDone();
        };

        // 拉弹幕
        var dp = self.Fetch.fetch(self.baseUrl + '/bili/video/danmaku/' + bvid, { method: 'GET', timeout: 8 });
        dp.then(function (r) {
          if (r.ok) {
            try {
              var dd = JSON.parse(self.resText(r));
              if (dd.code === 1 && dd.data && Array.isArray(dd.data.danmakus)) {
                danmakus = dd.data.danmakus;
              }
            } catch (e) {}
          }
          checkDone();
        }).catch(function () { checkDone(); });

        // 拉推荐
        var rp = self.Fetch.fetch(self.baseUrl + '/bili/video/related/' + bvid, { method: 'GET', timeout: 8 });
        rp.then(function (r) {
          if (r.ok) {
            try {
              var rd = JSON.parse(self.resText(r));
              if (rd.code === 1 && rd.data && Array.isArray(rd.data.videos)) {
                related = rd.data.videos.slice(0, 12);
              }
            } catch (e) {}
          }
          checkDone();
        }).catch(function () { checkDone(); });

        // 拉分P列表（多P视频供播放器切换，带 bili headers 防风控）
        var pp = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + bvid, { method: 'GET', timeout: 8, headers: self.getBiliHeaders() });
        pp.then(function (r) {
          if (r.ok) {
            try {
              var pd = JSON.parse(self.resText(r));
              if (pd.code === 0 && Array.isArray(pd.data)) {
                var arr = [];
                for (var pi = 0; pi < pd.data.length; pi++) {
                  var pg = pd.data[pi];
                  if (!pg || !pg.cid) continue;
                  arr.push({
                    cid: pg.cid,
                    page: pg.page || (pi + 1),
                    title: pg.part || ('P' + (pg.page || (pi + 1))),
                    duration: pg.duration || 0
                  });
                }
                pages = arr;
              }
            } catch (e) {}
          }
          checkDone();
        }).catch(function () { checkDone(); });

      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },

    // ★ 写入播放器上下文
    writePlayerContext: function (v, danmakus, related, pages, pageIndex, playUrl) {
      if (!this.Dbase) return;
      var self = this;
      var pi = pageIndex || 0;
      try {
        // 精简推荐数据，只保留播放器需要的字段
        var relatedList = [];
        for (var i = 0; i < related.length; i++) {
          var r = related[i];
          if (!r || !r.bvid) continue;
          relatedList.push({
            bvid: r.bvid,
            title: r.title || '',
            cover: self.fixCover(r.cover || ''),
            author: r.author || '',
            play: r.play || 0,
            duration: r.duration || 0
          });
        }
        // 精简分P数据（url 由播放器按需向后端拉取，避免为全部P预取播放地址）
        var pageList = [];
        if (Array.isArray(pages)) {
          for (var j = 0; j < pages.length; j++) {
            var pg = pages[j];
            if (!pg || !pg.cid) continue;
            pageList.push({
              cid: pg.cid,
              page: pg.page || (j + 1),
              title: pg.title || ('P' + (pg.page || (j + 1))),
              duration: pg.duration || 0
            });
          }
        }
        // 当前播放分P的地址直接带进 context，播放器以此开播
        if (playUrl && pageList[pi]) {
          pageList[pi].url = playUrl;
        }
        self.Dbase.write(this.dbK('bili_player_context'), {
          bvid: v.bvid,
          aid: v.aid || 0,
          danmakus: danmakus,
          related: relatedList,
          pages: pageList,
          currentPageIndex: pi
        });
      } catch (e) {}
    },

    // ===== 评论区（只读+翻页，直连 B 站主评论接口） =====
    detailCover: function () {
      var v = this.currentVideo;
      if (!v) return '';
      var c = v.cover || v.localCover || '';
      return this.fixCover(c);
    },
    modeActiveStyle: function () {
      return { backgroundColor: '#0E5A4E' };
    },
    switchCommentsMode: function (mode) {
      if (this.commentsMode === mode) return;
      this.commentsMode = mode;
      this.loadComments(true);
    },
    loadComments: function (reset) {
      if (!this.Fetch || !this.commentsOid) return;
      var self = this;
      if (reset) {
        // ★ 新的 reset 请求作废在途旧请求（代数 +1）并接管 loading 标志，
        //   否则旧请求挂着 loading、新请求被 early-return 挡掉、旧响应又被 stale 丢弃 → 永久加载中
        if (this.commentsLoading) {
          this.commentsLoadGeneration = (this.commentsLoadGeneration || 0) + 1;
          this.commentsLoading = false;
        }
        this.commentsNext = 0;
        this.commentsOffset = '';
        this.comments = [];
        this.commentsTop = [];
        this.commentsEnd = false;
        this.commentsMsg = '';
      }
      if (this.commentsEnd || this.commentsLoading) return;
      this.commentsLoading = true;
      // ★ 请求代数：发起时捕获，响应到达时校验。旧详情的迟到响应/旧模式的重复响应
      //   直接丢弃，不 push 进数组（详情快速连切时防评论数组叠加 → 图片节点爆炸 OOM）
      var reqOid = this.commentsOid;
      var reqMode = this.commentsMode;
      var reqGen = (this.commentsLoadGeneration || 0);
      var stale = function () {
        return reqGen !== (self.commentsLoadGeneration || 0)
          || reqOid !== self.commentsOid
          || reqMode !== self.commentsMode;
      };

      // 统一处理响应（新旧两个接口结构一致：replies / top_replies / cursor）
      var handleData = function (d) {
        if (stale()) return;
        self.commentsLoading = false;
        if (!d || d.code !== 0 || !d.data) { self.commentsMsg = '评论加载失败'; return; }
        if (reset && Array.isArray(d.data.top_replies)) {
          for (var i = 0; i < d.data.top_replies.length; i++) {
            self.commentsTop.push(self.normalizeComment(d.data.top_replies[i], true));
          }
        }
        var arr = Array.isArray(d.data.replies) ? d.data.replies : [];
        for (var j = 0; j < arr.length; j++) {
          self.comments.push(self.normalizeComment(arr[j], false));
        }
        var cursor = d.data.cursor || {};
        // 新接口(wbi/main)翻页靠 pagination_reply.next_offset（字符串游标）
        var pag = cursor.pagination_reply;
        var hasNextOffset = !!(pag && typeof pag.next_offset === 'string' && pag.next_offset);
        if (hasNextOffset) self.commentsOffset = pag.next_offset;
        if (typeof cursor.next === 'number') self.commentsNext = cursor.next;
        self.commentsEnd = !!(cursor.is_end || (typeof cursor.next !== 'number' && !hasNextOffset));
      };
      var handleError = function () {
        if (stale()) return;
        self.commentsLoading = false;
        self.commentsMsg = '评论加载失败';
      };

      // 「最新」tab(mode=2)：老接口 sort=0 已废弃返回空，改走 wbi 签名新接口
      if (this.commentsMode === 2) {
        var params = {
          type: 1,
          oid: this.commentsOid,
          mode: 2,
          plat: 1,
          web_location: 1315875
        };
        if (this.commentsOffset) {
          params.pagination_str = '{"offset":' + JSON.stringify(this.commentsOffset) + '}';
        }
        this.signedBiliUrl('https://api.bilibili.com/x/v2/reply/wbi/main', params, function (url) {
          self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
            .then(function (res) {
              if (!res.ok) { handleError(); return; }
              var d = null;
              try { d = JSON.parse(self.resText(res)); } catch (e) {}
              handleData(d);
            }).catch(handleError);
        });
        return;
      }

      var url = 'https://api.bilibili.com/x/v2/reply/main?type=1&oid=' + this.commentsOid +
        '&mode=' + this.commentsMode + '&plat=1&next=' + this.commentsNext;
      this.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
        .then(function (res) {
          if (!res.ok) { handleError(); return; }
          var d = null;
          try { d = JSON.parse(self.resText(res)); } catch (e) {}
          handleData(d);
        }).catch(handleError);
    },
    likeComment: function (comment) {
      if (!this.Fetch || !this.commentsOid || !comment || !comment.rpid || comment.likeLoading) return;
      var self = this;
      comment.likeLoading = true;
      var csrf = this.getCsrf();
      if (!csrf) {
        comment.likeLoading = false;
        this.commentsMsg = '评论点赞失败: 登录凭据缺少 bili_jct';
        return;
      }
      var body = 'type=1&oid=' + encodeURIComponent(this.commentsOid) + '&rpid=' + encodeURIComponent(comment.rpid) + '&action=1&csrf=' + encodeURIComponent(csrf);
      this.Fetch.fetch('https://api.bilibili.com/x/v2/reply/action', {
        method: 'POST',
        timeout: 10,
        headers: this.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (this.currentVideo.bvid || '')
        }),
        body: body
      }).then(function (res) {
        comment.likeLoading = false;
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) {}
        if (data && data.code === 0) {
          comment.like = Number(comment.like || 0) + 1;
          comment.likeText = self.formatNum(comment.like);
          self.commentsMsg = '评论已点赞';
        } else {
          self.commentsMsg = self.formatBiliActionError('评论点赞失败', data, '账号异常');
        }
      }).catch(function (err) {
        comment.likeLoading = false;
        self.commentsMsg = err.message || '评论点赞失败';
      });
    },
    normalizeCommentPictures: function (content) {
      var source = content && Array.isArray(content.pictures) ? content.pictures : [];
      var pictures = [];
      for (var i = 0; i < source.length; i++) {
        var item = source[i] || {};
        var url = String(item.img_src || item.src || item.url || '');
        if (!url) continue;
        if (url.indexOf('//') === 0) url = 'https:' + url;
        else url = url.replace(/^http:\/\//i, 'https://');
        pictures.push({
          url: url,
          width: Number(item.img_width || item.width || 0),
          height: Number(item.img_height || item.height || 0)
        });
      }
      return pictures;
    },
    normalizeComment: function (c, isTop) {
      var member = (c && c.member) || {};
      var content = (c && c.content) || {};
      var msg = String(content.message || '');
      var replies = [];
      if (c && Array.isArray(c.replies)) {
        for (var i = 0; i < c.replies.length; i++) {
          var r = c.replies[i] || {};
          var rm = r.member || {};
          var rc = r.content || {};
          var rmsg = String(rc.message || '');
          if (rmsg.length > 120) rmsg = rmsg.substring(0, 120);
          replies.push({
            rpid: Number(r.rpid || 0),
            rootId: Number(r.root || c.rpid || 0),
            parentId: Number(r.parent || r.root || c.rpid || 0),
            uname: rm.uname || '',
            message: rmsg,
            like: Number(r.like || 0),
            likeText: this.formatNum(r.like || 0),
            pictures: this.normalizeCommentPictures(rc)
          });
        }
      }
      if (msg.length > 500) msg = msg.substring(0, 500);
      return {
        isTop: !!isTop,
        rpid: Number(c && c.rpid || 0),
        rootId: Number(c && (c.root || c.rpid) || 0),
        parentId: Number(c && (c.parent || c.rpid) || 0),
        avatar: this.fixCover(member.avatar || ''),
        uname: member.uname || '',
        message: msg,
        pictures: this.normalizeCommentPictures(content),
        like: c.like || 0,
        likeText: this.formatNum(c.like || 0),
        rcount: c.rcount || 0,
        ctime: c.ctime || 0,
        timeText: this.formatCommentTime(c.ctime || 0),
        replies: replies
      };
    },
    formatCommentTime: function (ts) {
      if (!ts) return '';
      var now = Date.now() / 1000;
      var diff = now - ts;
      if (diff < 60) return '刚刚';
      if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
      if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
      if (diff < 2592000) return Math.floor(diff / 86400) + '天前';
      var d = new Date(ts * 1000);
      var y = d.getFullYear();
      var m = d.getMonth() + 1;
      var day = d.getDate();
      return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
    },

    // ★ 清空播放器上下文（非B站视频时调用）
    clearPlayerContext: function () {
      if (!this.Dbase) return;
      try { this.Dbase.write(this.dbK('bili_player_context'), null); } catch (e) {}
    },

    // ★ 打开播放器并监听推荐回调
    openPlayerWithCallback: function (v, playUrl, extraOpts) {
      var self = this;
      self.stopBiliBackgroundAudio();

      // 清除旧的监听
      self.removePlayerListener();

      // 注册一次性监听
      self.playerEventHandler = function (e) {
        self.removePlayerListener();
        var rawData = (e && e.data !== undefined) ? e.data : e;
        if (!rawData) return;
        // 兼容：rawData 可能是对象或 JSON 字符串
        var evtData = rawData;
        if (typeof rawData === 'string') {
          try { evtData = JSON.parse(rawData); } catch (ex) { return; }
        }
        if (evtData && evtData.action === 'auto_next') {
          self.consumeAutoNext(evtData);
          return;
        }
        if (evtData && evtData.action === 'play_related' && evtData.bvid) {
          var newVideo = {
            bvid: evtData.bvid,
            title: evtData.title || '',
            author: evtData.author || '',
            cover: evtData.cover || '',
            play: evtData.play || 0,
            danmaku: 0
          };
          self.setPendingRelated(newVideo);
        }
      };
      $falcon.on('tools_video', self.playerEventHandler);

      // 打开播放器
      var opts = { path: playUrl, title: v.title || '' };
      if (extraOpts && typeof extraOpts === 'object') {
        for (var k in extraOpts) { if (extraOpts.hasOwnProperty(k)) opts[k] = extraOpts[k]; }
      }
      $falcon.navTo('tools_video', opts);
    },

    // ★ 连续播放：取下一个视频并重开播放器（防死循环：队列<=1 或顺序到末尾时自动停止）
    // ===== 推荐连播（★1.21.34 主人设计：主题锚定打分）=====
    // 链状态（非响应式 this._relChain）：played=本次连播已播 bvid 集（防循环）；score=
    // 跨次合并的推荐计分表（每播一个视频把它的推荐列表合并进来，bvid 每出现一次 +1——
    // 被越多已播视频共同推荐=与此类视频相关度越高）；info=bvid→卡片数据；firstSeen=
    // 首见序号（平手时先见优先=推荐列表第一位优先，保「播完播推荐第一个」的初始语义）。
    resetRelChain: function () {
      this._relChain = { played: {}, score: {}, info: {}, firstSeen: {}, seq: 0 };
    },
    relChainMarkPlayed: function (bvid) {
      if (!bvid) return;
      if (!this._relChain) this.resetRelChain();
      this._relChain.played[bvid] = true;
    },
    relChainMerge: function (list) {
      if (!this._relChain) this.resetRelChain();
      var ch = this._relChain;
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || !r.bvid) continue;
        ch.score[r.bvid] = (ch.score[r.bvid] || 0) + 1;
        if (ch.firstSeen[r.bvid] === undefined) { ch.firstSeen[r.bvid] = ch.seq++; ch.info[r.bvid] = r; }
      }
    },
    toggleRelAutoNext: function () {
      this.relAutoNextOn = !this.relAutoNextOn;
      if (this.Dbase) { try { this.Dbase.write(this.dbK('bili_rel_auto_next'), this.relAutoNextOn); } catch (e) {} }
      this.showToast(this.relAutoNextOn ? '推荐连播已开启：播完自动播最相关的推荐' : '推荐连播已关闭');
    },
    // 播完取下一个：未播过的候选里累计分最高者（平手先见优先）。首次连播时计分表
    // =当前视频推荐列表（全 1 分）→ 先见第一=推荐列表第一个；第二次起被多个已播视频
    // 共同推荐的候选分更高 → 主题不漂移；已播过的全部被过滤 → 防循环。
    _relLog: function (stage, detail) {
      try {
        if (this.Dbase && typeof this.Dbase.appendLog === 'function') {
          this.Dbase.appendLog('bili_rel', JSON.stringify({ stage: String(stage || '').slice(0, 24), detail: String(detail || '').slice(0, 120) }));
        }
      } catch (e) {}
    },
    consumeRelAutoNext: function () {
      var self = this;
      self._relLog('rel-enter', 'on=' + self.relAutoNextOn + ' ch=' + (self._relChain ? 'y' : 'n'));
      if (!self.relAutoNextOn) return;
      var ch = self._relChain;
      if (!ch) return;
      var best = null, bestScore = -1, bestSeen = 0;
      for (var bvid in ch.score) {
        if (ch.played[bvid]) continue;
        var sc = ch.score[bvid] || 0, fs = ch.firstSeen[bvid] || 0;
        if (sc > bestScore || (sc === bestScore && best === null) || (sc === bestScore && fs < bestSeen)) {
          best = bvid; bestScore = sc; bestSeen = fs;
        }
      }
      if (!best || !ch.info[best]) { self._relLog('rel-none', ''); self.showToast('推荐连播结束：没有更多新推荐了'); return; }
      var card = ch.info[best];
      ch.played[best] = true;
      self._relLog('rel-pick', best + ' score=' + bestScore + ' modal=' + self.showModal);
      self.showToast('连播：' + String(card.title || best).substring(0, 24) + (bestScore > 1 ? '（相关度 x' + bestScore + '）' : ''));
      // ★ 就地换源（1.21.36）：不关弹窗——原地切详情内容并直接拉流开播（真·连播）。
      //   旧路 closeVideoModal+onCardClick 三重缺陷：①onCardClick 只开详情不自动开播，
      //   不合「自动播放」点单；②真机上弹窗重开断链（主人报：回到列表后没反应）；
      //   ③关弹窗触发 contentEpoch 列表重挂，用户滚动位置丢失。
      if (self.showModal) {
        // 新播放上下文：作废旧视频在途拉流（与 onCardClick 同款 playRequestGen 作废）
        try {
        self.playRequestGen = (self.playRequestGen || 0) + 1;
        self.currentVideo = card;
        self.resetDetailCoverSize();
        self.prepareDetailCover(card);
        self.videoUrl = '';
        self.videoLiked = false;
        self.videoStat = { like: 0, coin: 0, favorite: 0 };
        self.videoFollowed = false;
        self.videoLikeLoading = false;
        self.detailTab = 'detail';
        self.detailRelated = [];
        self.detailRelatedLoading = false;
        self.detailPages = [];
        self.detailPagesLoading = false;
        self.detailPageIndex = 0;
        self.detailOpenedAt = Date.now();
        self.relatedNavAt = 0;
        self.loadVideoOwner(card);
        self.prepareComments(card);
        self.loadVideoRelation();
        self.loadVideoStat();
        self.loadDetailRelated(card);
        self.loadDetailPages(card);
        self._relLog('rel-play', String(card.bvid || ''));
        self.playBiliVideo(card);
        } catch (e2) {
          self._relLog('rel-err', String(e2 && e2.message ? e2.message : e2));
          self.showToast('连播异常：' + String(e2 && e2.message ? e2.message : e2).substring(0, 40));
        }
        return;
      }
      // 弹窗已关（理论到不了：内嵌播完事件只在弹窗开着时产生）→ 退回重开详情
      self.closeVideoModal();
      setTimeout(function () {
        self._relChainKeep = true;
        self.onCardClick(card);
      }, 50);
    },
    consumeAutoNext: function (evt) {
      var self = this;
      self._relLog('auto-next', 'via=' + (evt && evt.via || 'falcon') + ' bvid=' + (evt && evt.bvid || '') + ' modal=' + self.showModal);
      if (!self.Dbase) return;
      var q = null;
      try { q = self.Dbase.read(this.dbK('bili_auto_next_queue')); } catch (e) {}
      // ★ 陈旧队列守卫（1.21.35）：事件带 bvid（1.21.35 起 video.vue 上报）且与队列
      //   当前集不符 → 队列是旧合集连播的残留，按无效处理走推荐连播，
      //   否则普通视频播完会被陈旧队列劫持跳回旧合集
      var queueStale = false;
      if (q && evt && evt.bvid && q.currentBvid && String(q.currentBvid) !== String(evt.bvid)) queueStale = true;
      if (queueStale || !q || !Array.isArray(q.videos) || q.videos.length <= 1) {
        self.turnOffAutoPlay();
        // ★ 队列连播不可用 → 推荐连播兜底（1.21.34）
        self.consumeRelAutoNext();
        return;
      }
      var mode = (q.mode === 'random') ? 'random' : 'seq';
      // 当前P优先取播放器上报的 pageIndex（用户手动切P也准），没有才用队列指针
      var evtPi = -1;
      if (evt && evt.pageIndex !== undefined && evt.pageIndex !== null) evtPi = Math.max(0, Number(evt.pageIndex) || 0);
      var curBvid = (evt && evt.bvid) || q.currentBvid || '';
      var curPi = evtPi >= 0 ? evtPi : (Number(q.currentPageIndex) || 0);
      var curKey = self.queueItemKey({ bvid: curBvid, page_index: curPi });
      var idx = -1;
      for (var i = 0; i < q.videos.length; i++) {
        if (self.queueItemKey(q.videos[i]) === curKey) { idx = i; break; }
      }
      var next = null;
      if (mode === 'random') {
        var candidates = [];
        for (var j = 0; j < q.videos.length; j++) {
          if (q.videos[j] && self.queueItemKey(q.videos[j]) !== curKey) candidates.push(q.videos[j]);
        }
        if (candidates.length === 0) { self.turnOffAutoPlay(); self.showToast('连续播放结束'); return; }
        next = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        var nidx = idx + 1;
        if (nidx >= q.videos.length) {
          // 顺序播到末尾：回到开头再播一轮，避免直接停（列表>1 时）
          nidx = 0;
        }
        next = q.videos[nidx];
      }
      if (!next || !next.bvid) { self.turnOffAutoPlay(); return; }
      q.currentBvid = next.bvid || '';
      q.currentPageIndex = Number(next.page_index) || 0;
      try { self.Dbase.write(this.dbK('bili_auto_next_queue'), q); } catch (e) {}
      // 正向反馈 + 排查锚点：能看到它说明 auto_next 事件已到达且队列正常
      self.showToast('连播：下一集 ' + String(next.title || next.bvid || '').substring(0, 24));
      self.pendingPageIndex = Number(next.page_index) || 0;
      self.playBiliVideo({ bvid: next.bvid, page_index: Number(next.page_index) || 0, title: next.title || '', author: next.author || '', cover: next.cover || '', play: next.play || 0, danmaku: next.danmaku || 0, duration: next.duration || 0 });
    },

    // ★ 播控命令消费（2026-10-23）：桌面音乐引擎收到 toggle/next/prev 且当前主人
    //   是哔哩后台听时，写 bili_bg_cmd 转发到这里（本页轮询消费）。ts 单调判重，
    //   重放/旧命令不会重复触发。
    consumeBiliBgCommand: function () {
      if (!this.Dbase) return;
      var cmd = null;
      try { cmd = this.Dbase.read('bili_bg_cmd'); } catch (e) { return; }
      if (!cmd || !cmd.action) return;
      var ts = Number(cmd.ts) || 0;
      if (!ts || (this._biliCmdLastTs && ts <= this._biliCmdLastTs)) return;
      this._biliCmdLastTs = ts;
      var state = this.readDesktopPlayerState();
      if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) return;
      if (cmd.action === 'toggle') {
        this.toggleBiliBackgroundAudio();
      } else if (cmd.action === 'next') {
        this.stepAutoNextBackground(1, '播控：下一集');
      } else if (cmd.action === 'prev') {
        this.stepAutoNextBackground(-1, '播控：上一集');
      }
    },
    toggleBiliBackgroundAudio: function () {
      if (!this.videoPlayer) return;
      try {
        if (this.bgAudioPlaying) {
          if (this.videoPlayer.pauseAudio) this.videoPlayer.pauseAudio();
          this.bgAudioPlaying = false;
          this.bgAudioPaused = true;
        } else if (this.bgAudioPaused) {
          if (this.videoPlayer.resumeAudio) this.videoPlayer.resumeAudio();
          this.bgAudioPlaying = true;
          this.bgAudioPaused = false;
        } else {
          return;
        }
      } catch (e) { return; }
      this.syncBackgroundAudioState();
    },
    // 后台队列双向取集：dir=1 下一集（顺序末尾回绕）/ dir=-1 上一集 / 随机模式
    // 双向都取随机。取到就转后台音频播（复用 consumeAutoNextBackground 的推进规则）。
    stepAutoNextBackground: function (dir, tip) {
      var self = this;
      if (!self.Dbase) return false;
      var q = null;
      try { q = self.Dbase.read(this.dbK('bili_auto_next_queue')); } catch (e) {}
      if (!q || !Array.isArray(q.videos) || !q.videos.length) return false;
      var mode = (q.mode === 'random') ? 'random' : 'seq';
      var bgnp = self.bgNowPlaying || {};
      var curBvid = bgnp.bvid || q.currentBvid || '';
      var curPi = (bgnp.page_index !== undefined && bgnp.page_index !== null)
        ? (Number(bgnp.page_index) || 0) : (Number(q.currentPageIndex) || 0);
      var curKey = self.queueItemKey({ bvid: curBvid, page_index: curPi });
      var idx = -1;
      for (var i = 0; i < q.videos.length; i++) {
        if (self.queueItemKey(q.videos[i]) === curKey) { idx = i; break; }
      }
      var next = null;
      if (mode === 'random') {
        var candidates = [];
        for (var j = 0; j < q.videos.length; j++) {
          if (q.videos[j] && (q.videos.length <= 1 || self.queueItemKey(q.videos[j]) !== curKey)) candidates.push(q.videos[j]);
        }
        if (candidates.length === 0) return false;
        next = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        var nidx = (idx < 0 ? 0 : idx + dir);
        if (nidx >= q.videos.length) nidx = 0;
        if (nidx < 0) nidx = q.videos.length - 1;
        next = q.videos[nidx];
      }
      if (!next || !next.bvid) return false;
      q.currentBvid = next.bvid;
      q.currentPageIndex = Number(next.page_index) || 0;
      try { self.Dbase.write(this.dbK('bili_auto_next_queue'), q); } catch (e) {}
      if (tip) self.showToast(tip + ' ' + String(next.title || next.bvid || '').substring(0, 24));
      self.startBiliBackgroundAudio({ bvid: next.bvid, page_index: Number(next.page_index) || 0, title: next.title || '', author: next.author || '', cover: next.cover || '', play: next.play || 0, danmaku: next.danmaku || 0, duration: next.duration || 0 });
      return true;
    },
    // ★ 后台听连播：后台音频播完，按 bili_auto_next_queue 取下一集转后台音频续播。
    //   与前台 consumeAutoNext 共用同一队列/同一推进规则（随机剔除当前、顺序末尾回绕），
    //   但不重开内嵌/全屏播放器——人不在哔哩页时也能一集接一集听下去。
    //   返回 false = 无队列/推不动（调用方走原有停止路径，不动连播开关）
    consumeAutoNextBackground: function () {
      var self = this;
      if (!self.Dbase) return false;
      var q = null;
      try { q = self.Dbase.read(this.dbK('bili_auto_next_queue')); } catch (e) {}
      if (!q || !Array.isArray(q.videos) || q.videos.length <= 1) return false;
      var mode = (q.mode === 'random') ? 'random' : 'seq';
      var bgnp = self.bgNowPlaying || {};
      var curBvid = bgnp.bvid || q.currentBvid || '';
      var curPi = (bgnp.page_index !== undefined && bgnp.page_index !== null)
        ? (Number(bgnp.page_index) || 0) : (Number(q.currentPageIndex) || 0);
      var curKey = self.queueItemKey({ bvid: curBvid, page_index: curPi });
      var idx = -1;
      for (var i = 0; i < q.videos.length; i++) {
        if (self.queueItemKey(q.videos[i]) === curKey) { idx = i; break; }
      }
      var next = null;
      if (mode === 'random') {
        var candidates = [];
        for (var j = 0; j < q.videos.length; j++) {
          if (q.videos[j] && self.queueItemKey(q.videos[j]) !== curKey) candidates.push(q.videos[j]);
        }
        if (candidates.length === 0) return false;
        next = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        var nidx = idx + 1;
        if (nidx >= q.videos.length) nidx = 0; // 与前台连播一致：顺序到末尾回到开头
        next = q.videos[nidx];
      }
      if (!next || !next.bvid) return false;
      q.currentBvid = next.bvid;
      q.currentPageIndex = Number(next.page_index) || 0;
      try { self.Dbase.write(this.dbK('bili_auto_next_queue'), q); } catch (e) {}
      self.showToast('连播：下一集 ' + String(next.title || next.bvid || '').substring(0, 24));
      self.startBiliBackgroundAudio({ bvid: next.bvid, page_index: Number(next.page_index) || 0, title: next.title || '', author: next.author || '', cover: next.cover || '', play: next.play || 0, danmaku: next.danmaku || 0, duration: next.duration || 0 });
      return true;
    },

    // ★ 移除播放器事件监听
    removePlayerListener: function () {
      if (this.playerEventHandler) {
        try { $falcon.off('tools_video', this.playerEventHandler); } catch (e) {}
        this.playerEventHandler = null;
      }
    },

    // ===== 下载 =====
    downloadVideo: function () {
      var v = this.currentVideo;
      if (!v || !v.bvid || !this.Fetch || typeof this.Fetch.fetch !== 'function') return;
      var self = this;
      self.videoUrl = '获取下载地址...';
      // ★ 按当前选中P下载（1.21.39）：分集列表/播放器切到哪P就下哪P——
      //   旧实现永远下 P1 且多P共用同一文件名（P2 会撞 P1 的文件/本地条目），
      //   这是「分P不能下载」的根因
      var pi = self.detailActivePageIndex() || 0;

      // 单次尝试：qn80 优先，拿不到直链降 qn16 再试
      var attempt = function (qn) {
        var p = self.lmHas('stream')
          ? self.lmStreamReq(v.bvid, pi, qn)
          : self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
              method: 'POST',
              timeout: 15,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ bvid: v.bvid, page_index: pi, force_quality: qn })
            });
        return Promise.resolve(p).then(function (res) {
          if (!res.ok) { return qn > 16 ? attempt(16) : null; }
          var rawText = '';
          try { rawText = self.resText(res); } catch (e) { rawText = ''; }
          var data = null;
          try { data = typeof rawText === 'object' ? rawText : JSON.parse(rawText); } catch (e) {}
          if (!data || data.code !== 1 || !data.data) { return qn > 16 ? attempt(16) : null; }
          var directUrl = '';
          try { directUrl = self.pickDirectVideoUrl(data.data); } catch (e) { directUrl = ''; }
          if (!directUrl) { return qn > 16 ? attempt(16) : null; }
          return directUrl;
        });
      };

      attempt(80).then(function (directUrl) {
        if (!directUrl) { self.videoUrl = '无法获取直链下载地址'; self.showToast('获取下载地址失败，稍后再试'); return; }

        var playUrl = directUrl;
        try { playUrl = self.buildBiliProxyDownloadUrl(directUrl) || directUrl; } catch (e) {}

        var pg = (Array.isArray(self.detailPages) && self.detailPages[pi]) ? self.detailPages[pi] : null;
        var name = 'video';
        try {
          name = self.safeName(v.title || v.bvid);
          // 多P按P后缀区分文件与本地条目（P1 不带后缀，兼容旧已下条目）
          if (pi > 0) name = name + '_P' + (pi + 1);
        } catch (e) {}

        var dir = self.localBase + '/' + v.bvid;

        var coverUrl = '';
        try { coverUrl = self.fixCover(v.cover || ''); } catch (e) {}
        if (coverUrl && coverUrl.indexOf('http') !== 0) coverUrl = '';

        var taskPayload = {
          v: v,
          localMeta: {
            bvid: v.bvid,
            title: (v.title || '') + (pi > 0 ? (' P' + (pi + 1) + (pg && pg.title ? ' ' + pg.title : '')) : ''),
            author: v.author || '',
            author_mid: v.author_mid || v.mid || '',
            cover: coverUrl,
            play: v.play || 0,
            danmaku: v.danmaku || 0,
            page: pi,
            page_title: (pg && pg.title) || ''
          },
          playUrl: playUrl,
          coverUrl: coverUrl,
          dir: dir,
          name: name,
          partVideoPath: dir + '/' + name + '.mp4.part',
          finalVideoPath: dir + '/' + name + '.mp4'
        };
        var dispatched = false;
        if (typeof $falcon !== 'undefined') {
          try {
            if (typeof $falcon.trigger === 'function') {
              $falcon.trigger('bili_download_task', taskPayload);
              dispatched = true;
            } else if (typeof $falcon.emit === 'function') {
              $falcon.emit('bili_download_task', taskPayload);
              dispatched = true;
            }
            if (dispatched) self.showToast('已加入下载队列' + (pi > 0 ? '（P' + (pi + 1) + '）' : '') + '，请到桌面查看进度');
          } catch (e) {
            dispatched = false;
          }
        }
        if (!dispatched) {
          self.videoUrl = '下载事件派发失败';
          return;
        }
        try { self.closeVideoModal(); } catch (e) {}
      }).catch(function (err) {
        self.videoUrl = err.message || String(err);
        self.showToast('获取下载地址失败: ' + self.videoUrl);
      });
    },

    loadLocalVideos: function () {
      var generation = ++this.localVideosLoadGeneration;
      if (!this.Dbase) { this.tipText = '无本地视频'; this.videos = []; return; }
      var list = null;
      try { list = this.Dbase.read('bili_local_videos'); } catch (e) {}
      if (!Array.isArray(list) || list.length === 0) { this.tipText = '无本地视频'; this.videos = []; return; }
      var shell = this.shell;
      if (!shell || typeof shell.getFileSizeAsync !== 'function') {
        this.videos = this.mapLocalVideoItems(list);
        this.tipText = '';
        return;
      }

      var self = this;
      this.tipText = '检查本地视频...';
      Promise.all(list.map(function(item) {
        if (!item || !item.videoFile) return Promise.resolve({ item: item, size: -1 });
        return Promise.resolve(shell.getFileSizeAsync(item.videoFile))
          .then(function(size) { return { item: item, size: Number(size) }; })
          .catch(function() { return { item: item, size: null }; });
      })).then(function(results) {
        if (generation !== self.localVideosLoadGeneration || self.tab !== 'local') return;
        var invalid = [];
        for (var i = 0; i < results.length; i++) {
          var size = results[i].size;
          if (size !== null && isFinite(size) && size <= 0 && results[i].item) invalid.push(results[i].item);
        }

        var displayList = list;
        try {
          var latest = self.Dbase.read('bili_local_videos');
          if (Array.isArray(latest)) displayList = latest;
          if (invalid.length > 0) {
            var cleaned = displayList.filter(function(item) {
              for (var j = 0; j < invalid.length; j++) {
                if (item && item.bvid === invalid[j].bvid && item.videoFile === invalid[j].videoFile) return false;
              }
              return true;
            });
            if (cleaned.length !== displayList.length) self.Dbase.write('bili_local_videos', cleaned);
            displayList = cleaned;
          }
        } catch (e) {}
        self.videos = self.mapLocalVideoItems(displayList);
        self.tipText = displayList.length ? '' : '无本地视频';
      }).catch(function() {
        if (generation !== self.localVideosLoadGeneration || self.tab !== 'local') return;
        self.tipText = '读取失败';
        self.videos = [];
      });
    },
    mapLocalVideoItems: function (list) {
      return list.map(function (item) {
        var netCover = item.cover || ''; if (netCover.indexOf('//') === 0) netCover = 'https:' + netCover;
        var localCover = ''; if (item.coverFile) localCover = 'file://' + item.coverFile;
        return { is_local: true, bvid: item.bvid, title: item.title, author: item.author, cover: netCover, localCover: localCover, localVideo: item.videoFile, play: item.play, danmaku: item.danmaku, dir: item.dir, name: item.name };
      });
    },
    deleteLocalVideo: function () {
      var v = this.currentVideo; if (!v || !v.bvid || !this.Dbase) return;
      try {
        var key = 'bili_local_videos'; var list = this.Dbase.read(key); if (!Array.isArray(list)) list = [];
        if (this.filesBridge && this.filesBridge.fsAction) {
          if (v.videoFile) {
            // ★ 分P条目（1.21.39）：只删本P的文件（视频+封面+残留part），同视频其它P不动
            this.filesBridge.fsAction({ cmd: 'rm', path: v.videoFile });
            if (v.coverFile) this.filesBridge.fsAction({ cmd: 'rm', path: v.coverFile });
            this.filesBridge.fsAction({ cmd: 'rm', path: v.videoFile + '.part' });
          } else if (v.dir) {
            this.filesBridge.fsAction({ cmd: 'rm', path: v.dir });
          }
        }
        for (var i = 0; i < list.length; i++) {
          if (v.videoFile) { if (list[i] && list[i].videoFile === v.videoFile) { list.splice(i, 1); break; } }
          else { if (list[i] && list[i].bvid === v.bvid) { list.splice(i, 1); break; } }
        }
        this.Dbase.write(key, list);
      } catch (e) {}
      this.closeVideoModal(); this.loadLocalVideos();
    },

    // ===== ★ 多选 + 本地集合（1.21.69）：纯本地 Dbase，不通云账号 =====
    isSelContext: function () {
      var t = this.tab;
      if (t === 'local') return this.localSubTab === 'history' || this.localSubTab === 'fav_videos';
      return t === 'hot' || t === 'rcmd' || t === 'feed' || t === 'search_result' || t === 'up_space' ||
        t === 'history' || t === 'fav_videos' || t === 'collection' || t === 'local_set';
    },
    selKeyOf: function (v) {
      if (!v) return '';
      if (v.bvid) return v.bvid;
      if (v.localVideo) return 'local:' + v.localVideo;
      return '';
    },
    selSnap: function (v) {
      return { bvid: v.bvid || '', title: v.title || '', author: v.author || '', cover: v.cover || '', play: v.play || 0, danmaku: v.danmaku || 0, duration: v.duration || 0 };
    },
    isSelPicked: function (v) {
      var k = this.selKeyOf(v);
      return !!(k && this.selMap[k]);
    },
    selTitle: function (v) {
      if (this.selMode && this.isSelContext() && this.isSelPicked(v)) return '✓ ' + (v.title || '');
      return v.title || '';
    },
    selToggle: function (v) {
      var k = this.selKeyOf(v);
      if (!k) { this.showToast('该卡片不支持加入集合'); return; }
      var nm = {};
      var m = this.selMap;
      for (var kk in m) { if (m[kk]) nm[kk] = m[kk]; }
      if (nm[k]) delete nm[k]; else nm[k] = this.selSnap(v);
      this.selMap = nm;
    },
    selPickAll: function () {
      var src = this.videos || [];
      var nm = {};
      for (var i = 0; i < src.length; i++) {
        var v = src[i];
        var k = this.selKeyOf(v);
        if (k && !v.is_user && !v.is_fav_folder && !v.is_bangumi) nm[k] = this.selSnap(v);
      }
      this.selMap = nm;
    },
    selClearAll: function () { this.selMap = {}; },
    exitSelMode: function () { this.selMode = false; this.selMap = {}; },
    // ★ 我的集合内移除所选：从当前集合 items 里剔除勾中的条目（bvid/local 键匹配）
    removeSelFromLocalSet: function () {
      var s = this.currentLocalSet;
      if (!s || !Array.isArray(s.items) || !this.selCount) { this.showToast('先勾选要移除的视频'); return; }
      var picked = this.selPickedList();
      var keys = {};
      for (var i = 0; i < picked.length; i++) keys[this.selKeyOf(picked[i])] = 1;
      var kept = [];
      for (var j = 0; j < s.items.length; j++) {
        var it = s.items[j];
        var k = this.selKeyOf(it);
        if (k && keys[k]) continue;
        kept.push(it);
      }
      var removed = s.items.length - kept.length;
      s.items = kept;
      this.currentLocalSet = s;
      for (var m = 0; m < this.localSets.length; m++) {
        if (this.localSets[m] && this.localSets[m].id === s.id) this.localSets[m] = s;
      }
      this.saveLocalSets();
      this.videos = kept.slice();
      this.exitSelMode();
      this.showToast('已移除 ' + removed + ' 个视频');
    },
    toggleSelManually: function () {
      if (this.selMode) { this.exitSelMode(); return; }
      this.selMode = true;
      this.selMap = {};
      this.showToast('多选模式：点卡片勾选');
    },
    loadLocalSets: function () {
      var list = [];
      if (this.Dbase) { try { list = this.Dbase.read(this.dbK('bili_local_sets')); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.localSets = list;
    },
    saveLocalSets: function () {
      if (!this.Dbase) return;
      try { this.Dbase.write(this.dbK('bili_local_sets'), this.localSets); } catch (e) {}
    },
    openSetPicker: function () {
      if (!this.selCount) { this.showToast('先点卡片勾选视频'); return; }
      this.loadLocalSets();
      this.showSetPicker = true;
    },
    closeSetPicker: function () { this.showSetPicker = false; },
    selPickedList: function () {
      var out = [];
      var m = this.selMap;
      for (var k in m) { if (m[k]) out.push(m[k]); }
      return out;
    },
    onSetItemClick: function (s) {
      var picked = this.selPickedList();
      if (!s || !picked.length) return;
      var items = Array.isArray(s.items) ? s.items.slice() : [];
      var have = {};
      for (var i = 0; i < items.length; i++) { if (items[i] && items[i].bvid) have[items[i].bvid] = true; }
      var added = 0;
      for (var j = 0; j < picked.length; j++) {
        if (picked[j].bvid && !have[picked[j].bvid]) { items.push(picked[j]); have[picked[j].bvid] = true; added++; }
      }
      s.items = items;
      if (!s.cover && items.length) s.cover = items[0].cover || '';
      this.saveLocalSets();
      this.closeSetPicker();
      this.exitSelMode();
      this.showToast('已加入「' + (s.name || '集合') + '」（新增 ' + added + ' 个）');
      if (this.tab === 'local' && this.localSubTab === 'local_sets') this.loadLocalSets();
    },
    onNewSetClick: function () {
      var self = this;
      var picked = self.selPickedList();
      if (!picked.length) return;
      openKeyboard('', { loadOptions: { placeholder: '集合名字' } }).then(function (name) {
        name = String(name || '').trim();
        if (!name) return;
        self.loadLocalSets();
        var set = { id: 'ls' + Date.now(), name: name.slice(0, 40), cover: picked[0].cover || '', items: picked, time: Date.now() };
        self.localSets.unshift(set);
        self.saveLocalSets();
        self.closeSetPicker();
        self.exitSelMode();
        self.showToast('已创建「' + set.name + '」（' + picked.length + ' 个）');
      });
    },
    openLocalSet: function (s) {
      if (!s) return;
      this.closeVideoModal();
      this.exitSelMode();
      this.tab = 'local_set';
      this.currentLocalSet = s;
      this.videos = Array.isArray(s.items) ? s.items.slice() : [];
      this.tipText = this.videos.length ? '' : '集合是空的，回列表页多选视频再加进来';
      this.resetListPage('local_set');
    },
    closeLocalSet: function () {
      this.tab = 'local';
      this.setLocalSubTab('local_sets');
    },
    removeLocalSet: function (s) {
      if (!this.Dbase || !s) return;
      var kept = [];
      for (var i = 0; i < this.localSets.length; i++) { if (this.localSets[i] && this.localSets[i].id !== s.id) kept.push(this.localSets[i]); }
      this.localSets = kept;
      this.saveLocalSets();
      if (this.currentLocalSet && this.currentLocalSet.id === s.id) this.closeLocalSet();
    },

  },
  beforeDestroy: function () {
    clearDesktopActivity(this, 'apps_bilis');
    this.stopPolling();
    this.stopBackgroundAudioInfoPolling();
    this.removePlayerListener();
    this.clearPendingRelatedTimer();
    // ★ 页面销毁兜底：停弹幕同步/控制栏定时器/Tab 延迟定时器，
    //   并尽力停掉原生单例 Video（video-player 子组件 beforeDestroy 会 release，双保险）
    this.stopBiliDanmakuSync();
    this.cleanupSaveHandle(); // qqbot 同款查看器：退出页面时停掉保存轮询
    if (this.bCtrlHideTimer) { clearTimeout(this.bCtrlHideTimer); this.bCtrlHideTimer = null; }
    if (this.detailTabDeferTimer) { clearInterval(this.detailTabDeferTimer); this.detailTabDeferTimer = null; }
    if (this.toastTimer) { clearTimeout(this.toastTimer); this.toastTimer = null; }
    // v1.21.78 引擎 owns 的 B 站合集后台听在播时，退出页面绝不能 stop 原生单例（否则退出即哑）
    if (!this.engineBiliBgActive()) {
      try { if (this.videoPlayer && this.videoPlayer.stop) this.videoPlayer.stop(); } catch (e) {}
    }
  }
};
</script>

<style scoped>
.app { width: 100%; height: 100%; background-color: #070B14; background-image: linear-gradient(160deg, #0A1224 0%, #0C2030 55%, #123A45 100%); flex-direction: row; padding: 0 4px 0 0; }
.startup-cover { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #070B14; z-index: 9999; justify-content: center; align-items: center; }
.startup-icon { width: 80px; height: 80px; transition-property: transform; transition-duration: 300ms; transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); }
/* rail 对齐小说风：去背景融页底，图标回原尺寸（34px），宽度不变保住网格数学 */
.rail { width: 56px; margin-right: 6px; padding-top: 14px; padding-bottom: 14px; align-items: center; justify-content: center; }
.rail-sp { flex: 1; }

.nav-item { width: 56px; height: 50px; justify-content: center; align-items: center; margin-bottom: 12px; }
.nav-icon-box { width: 34px; height: 34px; position: relative; margin-bottom: 0px; }
.nav-icon { width: 34px; height: 34px; position: absolute; top: 0; left: 0; transition-property: opacity; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.nav-text-box { position: relative; width: 56px; height: 14px; align-items: center; justify-content: center; }
.nav-text { font-size: 10px; font-weight: 500; color: #8C9AB4; position: absolute; top: 0; transition-property: opacity; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.nav-text-active { color: #9DF2DA; }

.main { flex: 1; background-color: #070B14; border-radius: 14px; padding-top: 4px; padding-bottom: 4px; flex-direction: column; }
.scroll { flex: 1; padding: 6px; }
/* ===== doge 标题区（滚动区首行，矮屏不吃固定高度） ===== */
.title-area { flex-direction: row; align-items: center; padding-left: 14px; padding-right: 12px; padding-top: 4px; padding-bottom: 8px; margin-bottom: 4px; letter-spacing: 1px;}
.title-face { width: 30px; height: 30px; border-radius: 18px; background-color: #1B2745; margin-right: 8px; letter-spacing: 1px;}
.title-texts { flex-direction: column; justify-content: center; letter-spacing: 1px;}
.page-title { color: #8C9AB4; font-size: 26px; font-weight: bold; margin-right: 2px; letter-spacing: 1px;}
.title-sub { color: #8C9AB4; font-size: 11px; lines: 1; text-overflow: ellipsis; max-width: 300px; font-weight: bold; letter-spacing: 1px;}
.title-spacer { flex: 1; letter-spacing: 1px;}
.seg-group { flex-direction: row; align-items: center; background-color: #121A2E; border-radius: 18px; padding-top: 3px; padding-bottom: 3px; padding-left: 4px; padding-right: 4px; }
.seg { padding-top: 6px; padding-bottom: 6px; padding-left: 12px; padding-right: 12px; border-radius: 14px; margin-left: 2px; margin-right: 2px; }
.seg-txt { font-size: 12px; font-weight: 500; }
.pill-ghost { height: 30px; justify-content: center; align-items: center; background-color: #1B2745; border-top-left-radius: 15px; border-top-right-radius: 15px; border-bottom-left-radius: 15px; border-bottom-right-radius: 15px; padding-left: 14px; padding-right: 14px; margin-left: 8px; }
.pill-ghost:active { opacity: 0.6; }
.pill-ghost-txt { color: #8C9AB4; font-size: 12px; font-weight: bold; }
/* ===== 合集操作行（滚动区首行） ===== */
.act-row { flex-direction: row; align-items: center; padding-left: 12px; padding-right: 12px; padding-bottom: 6px; margin-bottom: 4px; }
.act-chip { background-color: #121A2E; border-top-left-radius: 12px; border-top-right-radius: 12px; border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; padding-top: 6px; padding-bottom: 6px; padding-left: 12px; padding-right: 12px; margin-right: 8px; }
.act-chip:active { opacity: 0.6; }
.act-chip-txt { font-size: 12px; font-weight: 500; }
.empty { justify-content: center; align-items: center; height: 240px; }
.empty-txt { color: #8C9AB4; font-size: 14px; }
/* ===== 搜索条（超宽屏一行平铺） ===== */
.s-bar { flex-direction: row; align-items: center; margin-bottom: 12px; }
.s-input-box { flex: 1; background-color: #1B2745; height: 40px; border-radius: 20px; justify-content: center; padding-left: 16px; padding-right: 16px; }
.s-input-box:active { opacity: 0.6; }
.s-input-txt { color: #8C9AB4; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.s-type-btn { height: 32px; justify-content: center; align-items: center; padding-left: 12px; padding-right: 12px; border-top-left-radius: 16px; border-top-right-radius: 16px; border-bottom-left-radius: 16px; border-bottom-right-radius: 16px; margin-left: 6px; }
.s-type-txt { font-size: 13px; font-weight: 500; }
.s-go-btn { width: 76px; background-color: #0E5A4E; height: 40px; border-top-left-radius: 20px; border-top-right-radius: 20px; border-bottom-left-radius: 20px; border-bottom-right-radius: 20px; justify-content: center; align-items: center; margin-left: 8px; }
.s-go-txt { color: #E6EEFC; font-size: 13px; font-weight: bold; }
.s-history { padding: 4px; }
.sh-head { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.sh-title { color: #E6EEFC; font-size: 14px; font-weight: bold; letter-spacing: 1px;}
.sh-clear { color: #8C9AB4; font-size: 12px; padding: 4px; }
.sh-list { flex-direction: row; flex-wrap: wrap; }
.sh-tag { background-color: #1B2745; padding: 6px 12px; border-radius: 18px; margin-right: 8px; margin-bottom: 8px; }
.sh-tag-txt { color: #E6EEFC; font-size: 12px; }
/* 收藏中心：合集列表（子页签在标题区） */
.fav-col-placeholder { justify-content: center; align-items: center; }
.fav-col-ph-txt { color: #8C9AB4; font-size: 11px; }
.fav-col-item { flex-direction: row; align-items: center; background-color: #121A2E; border-radius: 18px; padding: 8px; margin-bottom: 8px; }
.fav-col-cover { width: 120px; height: 68px; border-radius: 8px; background-color: #1B2745; flex-shrink: 0; }
.fav-col-meta { flex: 1; padding-left: 10px; justify-content: center; }
.fav-col-title { color: #E6EEFC; font-size: 14px; font-weight: 500; lines: 2; text-overflow: ellipsis; letter-spacing: 1px;}
.fav-col-sub { color: #8C9AB4; font-size: 12px; margin-top: 4px; }
.fav-col-del { color: #FFD9E6; font-size: 12px; padding: 6px 8px; }
.vrow {
  flex-direction: row;
  margin-bottom: 10px;
}

.loadmore-bar {
  justify-content: center;
  align-items: center;
  padding: 16px 0 24px 0;
}

.loadmore-txt {
  color: #8C9AB4;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.5px;
}

.vc {
  background-color: #121A2E;
  border-radius: 14px;
  margin-right: 0;
  padding: 0;
  overflow: hidden;
  flex-shrink: 0;
  opacity: 1;
  transform: translateY(0);
  animation: fadeInUp 0.4s ease-out 1;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.vc:active {
  opacity: 0.8;
}

.vph {
  background-color: transparent;
  border-width: 0;
}

.vi-box {
  width: 100%;
  position: relative;
  background-color: #1B2745;
}

.vi {
  width: 100%;
  height: 100%;
  border-top-left-radius: 12px;
  border-top-right-radius: 12px;
}

.vi-shadow {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 48px;
  background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0));
  z-index: 10;
}

.vi-stats {
  position: absolute;
  bottom: 6px;
  left: 8px;
  right: 8px;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  z-index: 11;
}

.vi-stat-item {
  flex-direction: row;
  align-items: center;
  margin-right: 12px;
}

.vi-stat-icon {
  width: 26px;
  height: 26px;
  margin-right: 2px;
}

.vi-stat-txt {
  color: #E6EEFC;
  font-size: 13px;
  font-weight: 500;
}

.vi-user {
  width: 80px;
  height: 80px;
  border-radius: 40px;
  background-color: #1B2745;
  margin-top: 24px;
  margin-bottom: 10px;
  margin-left: 45px;
  border-width: 1px;
  border-color: #1B2745;
}

.vi-placeholder { justify-content: center; align-items: center; background-color: #1B2745; }
.vi-placeholder-txt { color: #8C9AB4; font-size: 12px; }

.vb {
  flex: 1;
  padding: 10px 10px 12px 10px;
}

.vt {
  color: #E6EEFC;
  font-size: 13px;
  font-weight: 600;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 6px;
  line-height: 18px;
  letter-spacing: 0.2px;
}

.va {
  color: #8C9AB4;
  font-size: 11px;
  font-weight: 500;
  margin-bottom: 3px;
}


/* ===== 我的：左列身份卡 + 右列菜单卡 ===== */
.mine-cols { flex-direction: row; align-items: flex-start; padding: 6px; }
.mine-left { flex: 1; flex-direction: column; margin-right: 12px; }
.mine-right { flex: 1.3; flex-direction: column; }
.mine-card { background-color: #121A2E; border-radius: 18px; padding: 20px; align-items: center; }
.mine-title { color: #E6EEFC; font-size: 18px; font-weight: 600; margin-bottom: 16px; letter-spacing: 1px;}
.mine-qr-zone { justify-content: center; align-items: center; width: 180px; height: 180px; background-color: #1B2745; border-radius: 14px; margin-bottom: 16px; }
.mine-qr-img { width: 160px; height: 160px; border-radius: 14px; background-color: #F7FAFF; margin-bottom: 10px; }
.mine-qr-st { font-size: 13px; font-weight: 500; text-align: center; }
.mine-btn { height: 44px; justify-content: center; align-items: center; border-top-left-radius: 22px; border-top-right-radius: 22px; border-bottom-left-radius: 22px; border-bottom-right-radius: 22px; align-self: stretch; margin-top: 4px; }
.mine-btn:active { opacity: 0.8; }
.mine-btn-primary { background-color: #0E5A4E; }
.mine-btn-txt { color: #9DF2DA; font-size: 15px; font-weight: 600; }
.mine-btn-txt-dark { color: #9DF2DA; }
.mine-user-card { flex-direction: column; }
.mine-user-avatar { width: 80px; height: 80px; border-radius: 40px; background-color: #1B2745; margin-bottom: 12px; border-width: 2px; border-color: #0E5A4E; }
.mine-user-name { color: #E6EEFC; font-size: 22px; font-weight: bold; margin-bottom: 6px; }
.mine-user-uid { color: #8C9AB4; font-size: 13px; }
.mine-hint-card { align-items: flex-start; }
.mine-hint-txt { color: #8C9AB4; font-size: 13px; line-height: 20px; }
.mine-menu-item { flex-direction: row; justify-content: space-between; align-items: center; height: 52px; border-bottom-width: 1px; border-bottom-color: #1B2745; padding-left: 4px; padding-right: 4px; align-self: stretch; }
.mine-menu-item:active { opacity: 0.7; }
.mine-menu-txt { color: #E6EEFC; font-size: 15px; font-weight: 500; }
.mine-menu-arrow { color: #8C9AB4; font-size: 15px; font-weight: bold; }
.mine-menu-danger { border-bottom-width: 0px; }
.mine-menu-txt-danger { color: #FFD9E6; }
/* ===== 底部通栏提示条 ===== */
.toast-wrap { position: absolute; left: 0; right: 0; bottom: 0; background-color: #0E5A4E; padding-top: 8px; padding-bottom: 8px; justify-content: center; align-items: center; z-index: 30000; }
.toast-txt { color: #9DF2DA; font-size: 13px; font-weight: 500; }

.ov { position: fixed; top: 0; left: 0; right: 0; bottom: 0; width: 100%; background-color: rgba(0, 0, 0, 0.88); z-index: 9999; justify-content: center; align-items: center; }

.pn { width: 520px; background-color: #121A2E; border-radius: 18px; padding: 16px; }
/* 全屏详情弹窗：左半屏视频播放器(无内边距) + 右列 280px 详情 */
.pn-full { width: 100%; height: 100%; border-radius: 0; padding: 0; flex-direction: row; }
.dt-left { flex: 1; min-width: 0; padding-right: 0; border-right-width: 1px; border-right-color: #1B2745; justify-content: center; align-items: stretch; position: relative; }
.dt-left-embed { padding-right: 0; }
/* 详情弹窗左侧改为半屏播放卡片（封面铺满 + 居中播放图标） */
.dt-cover-wrap { position: relative; width: 100%; height: 100%; border-radius: 14px; background-color: #121A2E; }
.dt-cover-image { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border-radius: 14px; background-color: #1B2745; }
.dt-cover-pending { position: absolute; top: 0; left: 0; width: 100%; height: 100%; justify-content: flex-end; align-items: center; padding-bottom: 10px; }
.dt-cover-pending-txt { color: #E6EEFC; font-size: 11px; background-color: rgba(0,0,0,0.58); border-radius: 14px; padding: 2px 8px; }
.bili-cover-play { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; }
.bili-cover-play-image { width: 82px; height: 68px; opacity: 0.85; }
.cover-placeholder { justify-content: center; align-items: center; }
.cover-placeholder-txt { color: #8C9AB4; font-size: 13px; }
.dt-owner-row { height: 38px; flex-direction: row; align-items: center; margin-bottom: 5px; }
.dt-owner-identity { flex: 1; height: 38px; flex-direction: row; align-items: center; min-width: 0; }
.dt-owner-avatar { width: 32px; height: 32px; border-radius: 18px; background-color: #1B2745; margin-right: 8px; flex-shrink: 0; }
.dt-owner-avatar-placeholder { justify-content: center; align-items: center; }
.dt-owner-avatar-txt { color: #E6EEFC; font-size: 13px; font-weight: 600; }
.dt-owner-name { flex: 1; color: #E6EEFC; font-size: 13px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.dt-follow-btn { height: 30px; min-width: 72px; padding-left: 12px; padding-right: 12px; border-radius: 18px; background-color: #0E5A4E; justify-content: center; align-items: center; margin-left: 8px; }
.dt-follow-btn-active { background-color: #1B2745; }
.dt-follow-btn-txt { color: #E6EEFC; font-size: 12px; font-weight: 600; }
.p-title-l { font-size: 14px; margin-bottom: 2px; lines: 2; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.p-meta-s { color: #8C9AB4; font-size: 11px; margin-bottom: 6px; }
.dt-right { width: 280px; flex-shrink: 0; padding-left: 10px; }

.dt-tabs { flex-direction: row; align-items: center; margin-bottom: 8px; }
/* 详情/评论切换放大（触屏好点）；下边框常驻透明仅激活换色——文字不再被 2px 边框顶得上移 */
.dt-tab { height: 36px; padding-left: 10px; padding-right: 10px; justify-content: center; align-items: center; margin-right: 8px; border-bottom-width: 2px; border-bottom-color: rgba(0, 74, 119, 0); transition-property: border-bottom-color; transition-duration: 250ms; }
.dt-tab-txt { font-size: 17px; font-weight: 600; transition-property: color; transition-duration: 250ms; }
.dt-tab-active { border-bottom-color: #0E5A4E; }
.dt-close { margin-left: auto; height: 30px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; background-color: #1B2745; border-radius: 18px; }
.dt-close-txt { color: #FFD9E6; font-size: 12px; font-weight: 600; }
.dt-detail { flex: 1; margin-top: 2px; animation: dtPanelIn 0.28s ease-out 1; }
.dt-detail-scroll { flex: 1; }
.dt-page-item { flex-direction: row; align-items: center; padding-top: 7px; padding-bottom: 7px; padding-left: 6px; padding-right: 6px; border-radius: 10px; background-color: #1c1d21; margin-bottom: 4px; }
.dt-page-idx { width: 34px; font-size: 11px; }
.dt-page-title { flex: 1; font-size: 12px; lines: 1; text-overflow: ellipsis; margin-left: 4px; margin-right: 8px; font-weight: bold; letter-spacing: 1px;}
.dt-page-dur { font-size: 10px; color: #8C9AB4; }
.dt-pg-acts { flex-direction: row; flex-wrap: wrap; margin-top: 2px; margin-bottom: 6px; }

.dt-rel-head { margin-top: 10px; margin-bottom: 6px; border-top-width: 1px; border-top-color: #1B2745; padding-top: 8px; flex-direction: row; justify-content: space-between; align-items: center; }
.dt-rel-head-txt { color: #E6EEFC; font-size: 13px; font-weight: 600; }
.dt-rel-auto { padding-top: 3px; padding-bottom: 3px; padding-left: 10px; padding-right: 10px; border-radius: 14px; background-color: #1B2745; }
.dt-rel-auto:active { opacity: 0.7; }
.dt-rel-auto-txt { font-size: 11px; }
.dt-rel-tip { padding: 12px; justify-content: center; align-items: center; }
.dt-rel-tip-txt { color: #8C9AB4; font-size: 12px; }
.dt-rel-item { flex-direction: row; align-items: center; padding: 6px 0; border-bottom-width: 1px; border-bottom-color: #1B2745; }
.dt-rel-item:active { opacity: 0.7; }
.dt-rel-cover { width: 72px; height: 42px; border-radius: 14px; background-color: #1B2745; margin-right: 8px; flex-shrink: 0; }
.dt-rel-info { flex: 1; min-width: 0; }
.dt-rel-title { color: #E6EEFC; font-size: 12px; lines: 2; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.dt-rel-meta { color: #8C9AB4; font-size: 10px; margin-top: 2px; }
.dt-comment-col { flex: 1; margin-top: 2px; animation: dtPanelIn 0.28s ease-out 1; }
@keyframes dtPanelIn {
  from { opacity: 0; transform: translateX(14px); }
  to { opacity: 1; transform: translateX(0); }
}

@keyframes biliEmbedSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.p-title { color: #E6EEFC; font-size: 16px; font-weight: 600; margin-bottom: 8px; lines: 2; text-overflow: ellipsis; letter-spacing: 1px;}
.p-meta { color: #8C9AB4; font-size: 12px; margin-bottom: 12px; }
.p-btns { flex-direction: row; }
/* ★ 互动区：气泡行 + 数量行同容器（列宽对位：两行都是 4×flex:1+margin-right 6） */
.p-act { flex-direction: column; }
.p-cnts { flex-direction: row; height: 15px; margin-top: 2px; }
.pc { flex: 1; margin-right: 6px; justify-content: center; align-items: center; }
.pc-t { color: #8C9AB4; font-size: 11px; }
/* ★ :active 设过的属性绝不进 transition-property：伪类回滚走 transition 引擎时
   若同帧重渲染（点赞文字变「处理中」等）目标值丢失，opacity 卡 0=按钮整只透明不显示
   （与 LoliAPP 备忘编辑按钮同根因）。按压反馈保留、瞬时生效（.pill-ghost 同款久验）。 */
.pb { height: 36px; justify-content: center; align-items: center; border-radius: 18px; flex: 1; margin-right: 6px; }
.pb:active { opacity: 0.7; transform: scale(0.96); }
.pb-w { background-color: #0E5A4E; }
.pb-g { background-color: #1B2745; }
.pb-b { background-color: #0E5A4E; }
.pb-r { background-color: #7a0f1c; }
.pb-t { color: #E6EEFC; font-size: 13px; font-weight: 500; }
.pb-t-on { color: #9DF2DA; }
.pb-t-danger { color: #FFD9E6; }
.p-url { margin-top: 10px; background-color: #1B2745; padding: 8px; border-radius: 14px; }
.p-url-t { color: #9DF2DA; font-size: 11px; lines: 2; text-overflow: ellipsis; }
.dbg { background-color: #1B2745; border-radius: 14px; padding: 6px; margin-bottom: 10px; max-height: 50px; }
.dbg-t { color: #8C9AB4; font-size: 10px; lines: 4; text-overflow: ellipsis; }

/* ===== 评论区 ===== */
.cm-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.cm-head-title { flex: 1; color: #E6EEFC; font-size: 15px; font-weight: 600; letter-spacing: 1px;}
.cm-mode { padding: 5px 12px; border-radius: 18px; margin-left: 8px; justify-content: center; align-items: center; }
.cm-mode-a { margin-left: 0; }
.cm-mode-txt { color: #8C9AB4; font-size: 12px; font-weight: 500; }
.cm-tip { background-color: rgba(0, 74, 119, 0.25); border-radius: 14px; padding: 8px; margin-bottom: 8px; }
.cm-tip-txt { color: #9DF2DA; font-size: 12px; }
.cm-scroll { flex: 1; }
.cm-item { padding: 10px 4px; border-bottom-width: 1px; border-bottom-color: #1B2745; }
.cm-row { flex-direction: row; }
.cm-avatar { width: 34px; height: 34px; border-radius: 18px; background-color: #1B2745; margin-right: 10px; }
.cm-body { flex: 1; }
.cm-meta { flex-direction: row; align-items: center; }
.cm-uname { color: #8C9AB4; font-size: 12px; font-weight: 500; }
.cm-uname-top { color: #9DF2DA; }
.cm-time { color: #8C9AB4; font-size: 11px; margin-left: 8px; }
.cm-msg { color: #E6EEFC; font-size: 13px; margin-top: 5px; lines: 6; text-overflow: ellipsis; }
.cm-pictures { flex-direction: row; flex-wrap: wrap; margin-top: 6px; }
.cm-picture { width: 96px; height: 96px; border-radius: 14px; background-color: #1B2745; margin-right: 6px; margin-bottom: 6px; }
.cm-sub { flex-direction: row; align-items: center; margin-top: 5px; }
.cm-like { color: #8C9AB4; font-size: 11px; }
.cm-rcount { color: #9DF2DA; font-size: 11px; margin-left: 12px; }
.cm-children { background-color: #1B2745; border-radius: 14px; padding: 6px 8px; margin-top: 6px; }
.cm-child { margin-bottom: 3px; }
.cm-child-txt { color: #8C9AB4; font-size: 12px; lines: 3; text-overflow: ellipsis; }
.cm-child-like { color: #8C9AB4; font-size: 11px; margin-top: 3px; }
.cm-child-pictures { flex-direction: row; flex-wrap: wrap; margin-top: 4px; }
.cm-child-picture { width: 72px; height: 72px; border-radius: 14px; background-color: #121A2E; margin-right: 5px; margin-bottom: 5px; }
.cm-foot { height: 40px; justify-content: center; align-items: center; }
.cm-foot-txt { color: #8C9AB4; font-size: 12px; }
.cm-more { background-color: #1B2745; border-radius: 14px; margin-top: 8px; }
.cm-more-txt { color: #9DF2DA; font-weight: 500; }
/* ========== 评论区图片查看器（骨架同 1.14.25；qqbot 同款按钮） ========== */
.comment-image-viewer { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: transparent; z-index: 40000; justify-content: center; align-items: center; }
.comment-image-viewer-backdrop { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.94); z-index: 40001; }
.comment-image-viewer-img { position: absolute; z-index: 40002; background-color: transparent; }
.comment-image-viewer-error { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 40002; justify-content: center; align-items: center; }
.comment-image-viewer-error-txt { color: #E6EEFC; font-size: 15px; }
.iv-controls-left { position: absolute; top: 0; bottom: 0; left: 8px; width: 64px; z-index: 40003; flex-direction: column; align-items: center; justify-content: flex-start; padding-top: 14px; }
.iv-zoom-btn { width: 48px; height: 48px; border-radius: 14px; justify-content: center; align-items: center; margin-top: 8px; margin-bottom: 8px; background-color: #121A2E; }
.iv-btn-icon { width: 22px; height: 22px; }
.iv-save-btn { position: absolute; right: 40px; bottom: 40px; height: 32px; background-color: rgba(0,74,119,0.92); padding-left: 14px; padding-right: 14px; border-radius: 14px; justify-content: center; align-items: center; z-index: 40003; }
.iv-save-txt { color: #9DF2DA; font-size: 12px; }

/* ===== 分P列表 ===== */
.pages-list { padding-bottom: 6px; }
.pg-item { flex-direction: row; align-items: center; background-color: #121A2E; border-radius: 14px; padding: 10px 12px; margin-bottom: 6px; }
.pg-idx { width: 48px; color: #9DF2DA; font-size: 13px; font-weight: 600; }
.pg-title { flex: 1; color: #E6EEFC; font-size: 13px; lines: 1; text-overflow: ellipsis; margin-right: 8px; font-weight: bold; letter-spacing: 1px;}
.pg-dur { color: #8C9AB4; font-size: 11px; }

/* ===== 内嵌弹幕层（页面根层，zIndex 11500，单类选择器） ===== */
.bili-embed-danmaku { }
.bili-embed-danmaku-item { position: absolute; font-weight: bold; lines: 1; text-overflow: clip; }

/* ===== 内嵌播放器控制栏（页面根层，zIndex 12000，单类选择器） ===== */
.bili-embed-ctrl { }
.bili-ctrl-tap { position: absolute; top: 60px; bottom: 60px; left: 0; right: 0; }
.bili-ctrl-top { position: absolute; top: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to bottom, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; justify-content: space-between; padding-top: 5px; }
.bili-ctrl-title { flex: 1; color: #E6EEFC; font-size: 15px; font-weight: 600; margin-left: 20px; margin-right: 8px; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.bili-ctrl-top-right { flex-direction: row; align-items: center; margin-right: 8px; }
.bili-ctrl-jump-btns { flex-direction: row; align-items: center; height: 60px; margin-right: 6px; }
.bili-ctrl-jump-btn { height: 60px; justify-content: center; align-items: center; background-color: transparent; margin-left: 3px; padding-left: 8px; padding-right: 8px; }
.bili-ctrl-jump-text { color: #E6EEFC; font-size: 12px; }
.bili-ctrl-action { height: 60px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.bili-ctrl-action-text { font-size: 14px; }
.bili-ctrl-bottom { position: absolute; bottom: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; padding-bottom: 10px; padding-left: 20px; padding-right: 20px; }
.bili-ctrl-bottom-left { flex-direction: row; align-items: center; }
.bili-ctrl-play { width: 44px; height: 48px; flex-direction: row; justify-content: center; align-items: center; }
.bili-ctrl-play-img { width: 24px; height: 24px; }
.bili-ctrl-danmaku-btn { height: 56px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.bili-ctrl-danmaku-text { font-size: 14px; }
.bili-ctrl-time { width: 42px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 4px; margin-right: 6px; }
.bili-ctrl-seekbar { flex: 1; height: 40px; margin-left: 6px; margin-right: 6px; }
.bili-ctrl-bottom-right { flex-direction: row; align-items: center; }
.bili-ctrl-pagepicker { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.6); padding-left: 20px; padding-right: 20px; }
.bili-ctrl-pagepicker-box { width: 100%; max-height: 70%; background-color: rgba(0,0,0,0.95); border-radius: 14px; padding: 16px; }
.bili-ctrl-pagepicker-title { color: #E6EEFC; font-size: 16px; font-weight: 600; margin-bottom: 12px; text-align: center; letter-spacing: 1px;}
.bili-ctrl-pagepicker-scroll { flex: 1; width: 100%; max-height: 400px; }
.bili-ctrl-pagepicker-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: #1B2745; border-radius: 14px; }
.bili-ctrl-pagepicker-item-active { background-color: #0E5A4E; }
.bili-ctrl-pagepicker-item-text { color: #E6EEFC; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.bili-ctrl-pagepicker-close { height: 40px; justify-content: center; align-items: center; margin-top: 8px; }
.bili-ctrl-pagepicker-close-text { color: #9DF2DA; font-size: 14px; }

/* ===== 内嵌播放器加载层（页面根层，zIndex 12500，单类选择器） ===== */
.bili-embed-loading { justify-content: center; align-items: center; }
.bili-embed-loading-box { width: 132px; height: 96px; background-color: rgba(0,0,0,0.82); border-radius: 14px; justify-content: center; align-items: center; }
.bili-embed-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #F7FAFF; border-top-color: transparent; border-radius: 14px; animation: biliEmbedSpin 0.8s linear infinite; }
.bili-embed-loading-txt { color: #E6EEFC; font-size: 13px; margin-top: 10px; }

/* ===== 内嵌播放器报错层（页面根层，zIndex 12600，单类选择器） ===== */
.bili-embed-error { justify-content: center; align-items: center; padding-left: 24px; padding-right: 24px; }
.bili-embed-error-box { width: 100%; max-width: 560px; max-height: 90%; background-color: #121A2E; border-radius: 18px; padding: 16px; }
.bili-embed-error-title { color: #FFD9E6; font-size: 16px; font-weight: 600; margin-bottom: 10px; letter-spacing: 1px;}
.bili-embed-error-scroll { width: 100%; max-height: 120px; margin-bottom: 12px; }
.bili-embed-error-txt { color: #E6EEFC; font-size: 12px; line-height: 18px; }
.bili-embed-error-actions { flex-direction: row; justify-content: flex-end; align-items: center; }
.bili-embed-error-btn { height: 38px; padding-left: 18px; padding-right: 18px; margin-left: 10px; border-radius: 14px; background-color: #1B2745; justify-content: center; align-items: center; }
.bili-embed-error-btn-primary { background-color: #0E5A4E; }
.bili-embed-error-btn-txt { color: #E6EEFC; font-size: 14px; }
.bili-embed-error-btn-txt-primary { color: #9DF2DA; }


/* ★ 本地歌单：歌单选择弹层 */
.pl-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; width: 100%; background-color: rgba(0, 0, 0, 0.7); z-index: 9999; justify-content: center; align-items: center; }
.pl-sheet { width: 420px; max-height: 70%; background-color: #121A2E; border-radius: 18px; padding: 16px; }
.pl-sheet-title { color: #E6EEFC; font-size: 16px; font-weight: 600; text-align: center; margin-bottom: 12px; letter-spacing: 1px;}
.pl-sheet-scroll { flex: 1; width: 100%; max-height: 400px; }
.pl-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: #1B2745; border-radius: 14px; flex-direction: row; justify-content: space-between; align-items: center; }
.pl-item-name { color: #E6EEFC; font-size: 14px; flex: 1; }
.pl-item-count { color: #8C9AB4; font-size: 12px; margin-left: 10px; }
.pl-empty { padding: 24px 0; align-items: center; }
.pl-empty-txt { color: #8C9AB4; font-size: 13px; }
.pl-new-btn { height: 40px; justify-content: center; align-items: center; margin-top: 8px; background-color: #0E5A4E; border-radius: 14px; }
.pl-new-btn-txt { color: #9DF2DA; font-size: 14px; font-weight: 600; }
.pl-cancel-btn { height: 40px; justify-content: center; align-items: center; margin-top: 4px; }
.pl-cancel-btn-txt { color: #9DF2DA; font-size: 14px; }

/* ===== Ztai bilis v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brandbar { height: 18px; flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; flex-shrink: 0; background-color: rgba(10, 18, 36, 0.72); border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.10); }
.zt-brand { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; }
.zt-brand-sp { flex: 1; }
.zt-brand-page { color: #8C9AB4; font-size: 10px; letter-spacing: 1px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.app { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
.startup-cover { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
/* 左侧导航 */
.rail { background-color: transparent; }
.nav-item { border-radius: 14px; }
.nav-text { color: #8C9AB4; }
.nav-text-active { color: #9DF2DA; }
/* 内容区 */
.main { background-color: transparent; }
.title-texts { flex-direction: column; }
.page-title { color: #E6EEFC; letter-spacing: 2px; }
.title-sub { color: #8C9AB4; }
.title-face { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.16); }
.seg-group { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.seg-txt { color: #8C9AB4; }
.act-chip { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 12px; }
.act-chip-txt { color: #E6EEFC; }
.pill-ghost { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 12px; }
.pill-ghost-txt { color: #9DF2DA; }
/* 搜索落地页 */
.s-bar { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 18px; }
.s-input-box { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.s-input-txt { color: #5E6E8C; }
.s-type-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.s-type-txt { color: #9DF2DA; }
.s-go-btn { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
.s-go-txt { color: #06251F; }
.s-history { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 16px; }
.sh-title { color: #8C9AB4; letter-spacing: 2px; }
.sh-clear { color: #8C9AB4; }
.sh-tag { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.sh-tag-txt { color: #E6EEFC; }
.empty-txt { color: #8C9AB4; }
/* 视频卡片 */
.vc { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.vt { color: #E6EEFC; }
.va { color: #8C9AB4; }
.vi-box { background-color: #16203A; }
.vi-shadow { background-color: transparent; }
.vi-stats { background-color: transparent; }
.loadmore-txt { color: #8C9AB4; }
.fav-col-item { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.fav-col-title { color: #E6EEFC; }
.fav-col-sub { color: #8C9AB4; }
.fav-col-placeholder { background-color: #16203A; }
.fav-col-ph-txt { color: #8C9AB4; }
/* 我的页 */
.mine-card { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 18px; }
.mine-user-name { color: #E6EEFC; }
.mine-user-uid { color: #8C9AB4; }
.mine-hint-card { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.mine-hint-txt { color: #8C9AB4; }
.mine-menu-item { border-bottom-color: rgba(157, 242, 218, 0.08); }
.mine-menu-txt { color: #E6EEFC; }
.mine-menu-arrow { color: #5E6E8C; }
.mine-menu-txt-danger { color: #FF6B61; }
.mine-qr-zone { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.mine-qr-st { color: #8C9AB4; }
.mine-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 16px; }
.mine-btn-primary { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-color: rgba(157, 242, 218, 0.72); }
.mine-btn-txt { color: #E6EEFC; }
.mine-btn-txt-dark { color: #06251F; }
/* 视频详情弹窗 */
.ov { background-color: rgba(4, 8, 20, 0.72); }
.pn { background-color: #0A1224; background-image: linear-gradient(150deg, #0A1730 0%, #0C2030 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.pn-full { border-radius: 18px; }
.dt-tab-txt { color: #8C9AB4; }
.dt-tab-active { border-bottom-color: #2BD4B0; }
.dt-close { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.dt-close-txt { color: #FF6B61; }
.dt-page-item { border-bottom-color: rgba(157, 242, 218, 0.08); }
.dt-page-idx { color: #8C9AB4; }
.dt-page-title { color: #E6EEFC; }
.dt-page-dur { color: #8C9AB4; }
.dt-rel-item { border-bottom-color: rgba(157, 242, 218, 0.08); }
.dt-rel-title { color: #E6EEFC; }
.dt-rel-meta { color: #8C9AB4; }
.dt-rel-head-txt { color: #8C9AB4; }
.dt-rel-tip-txt { color: #8C9AB4; }
.p-title { color: #E6EEFC; }
.p-meta { color: #8C9AB4; }
.p-title-l { color: #E6EEFC; }
.p-meta-s { color: #8C9AB4; }
.p-act { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 12px; }
.p-cnts { color: #8C9AB4; }
.p-url { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 12px; }
.p-url-t { color: #8C9AB4; }
/* 播放器控制条 / 评论 */
.bili-ctrl-top { background-color: rgba(7, 11, 20, 0.72); }
.bili-ctrl-title { color: #E6EEFC; }
.bili-ctrl-jump-btn { background-color: rgba(18, 26, 46, 0.9); border-width: 1px; border-color: rgba(157, 242, 218, 0.16); }
.bili-ctrl-jump-text { color: #9DF2DA; }
.bili-ctrl-bottom { background-color: rgba(7, 11, 20, 0.78); }
.bili-ctrl-time { color: #8C9AB4; }
.bili-ctrl-danmaku-text { color: #8C9AB4; }
.pb { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 12px; }
.pb-b { background-color: #0E5A4E; }
.pb-t { color: #E6EEFC; }
.pb-t-on { color: #9DF2DA; }
.pb-t-danger { color: #FF6B61; }
.bili-ctrl-pagepicker-box { background-color: #0A1224; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.bili-ctrl-pagepicker-title { color: #E6EEFC; }
.bili-ctrl-pagepicker-item-text { color: #E6EEFC; }
.bili-ctrl-pagepicker-item-active { background-color: #1B2745; }
.bili-ctrl-pagepicker-close-text { color: #8C9AB4; }
.bili-embed-loading-box { background-color: rgba(10, 18, 36, 0.94); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.bili-embed-loading-txt { color: #8C9AB4; }
.bili-embed-error-box { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.bili-embed-error-title { color: #E6EEFC; }
.bili-embed-error-txt { color: #8C9AB4; }
.bili-embed-error-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 12px; }
.bili-embed-error-btn-primary { background-color: #2BD4B0; }
.bili-embed-error-btn-txt { color: #E6EEFC; }
.bili-embed-error-btn-txt-primary { color: #06251F; }
.cover-placeholder { background-color: #16203A; }
.cover-placeholder-txt { color: #8C9AB4; }
.cm-head-title { color: #E6EEFC; }
.cm-tip-txt { color: #8C9AB4; }
.cm-uname { color: #A9B8D4; }
.cm-time { color: #8C9AB4; }
.cm-msg { color: #E6EEFC; }
.cm-avatar { background-color: #16203A; }
.cm-foot-txt, .cm-more-txt { color: #8C9AB4; }
.comment-image-viewer-backdrop { background-color: rgba(4, 8, 20, 0.96); }
/* 其他浮层 */
.toast-txt { color: #9DF2DA; }
.pl-overlay { background-color: rgba(4, 8, 20, 0.72); }
.pl-sheet { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.pl-sheet-title { color: #E6EEFC; letter-spacing: 2px; }
.pl-empty-txt { color: #8C9AB4; }
.pl-item-name { color: #E6EEFC; }
.pl-item-count { color: #8C9AB4; }
.pl-new-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.pl-new-btn-txt { color: #9DF2DA; }
.pl-cancel-btn-txt { color: #8C9AB4; }
/* 补充：玩家按钮态 */
.p-act { border-radius: 12px; }
/* 补充：危险色收口 + 标题字号 */
.fav-col-del { color: #FF6B61; }
.pb-r { background-color: #FF6B61; }
.page-title { font-size: 20px; }
</style>
