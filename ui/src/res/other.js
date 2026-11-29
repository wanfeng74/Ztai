export function getOtherShell(ctx) {
  var s = (ctx && (ctx.otherShell || ctx.Shell || ctx.shell || ctx.$qqShell)) || null;
  if (s && s.exec) return s;
  // 页面自己还没初始化 Shell（如桌面刚启动）时直接找 bridge 要，
  // 否则 readLocalApps 永远拿不到 shell，桌面联动入口要等开过商店才出现
  try {
    var M = null;
    try { M = require('bridge'); } catch (e) {}
    if (!M && typeof bridge !== 'undefined') M = bridge;
    if (M && M.default) M = M.default;
    s = (M && (M.Shell || M.shell)) || null;
    if (s && s.exec) return s;
  } catch (e2) {}
  return s || null;
}

export function readLocalApps(ctx) {
  var shell = getOtherShell(ctx);
  if (!shell || !shell.exec) return [];

  var paths = [
    '/userdata/miniapp/data/mini_app/pkg/packages.json',
    '/userdisk/secondary/miniapp/data/mini_app/pkg/packages.json',
    '/userdisk/miniapp/data/mini_app/pkg/packages.json'
  ];
  
  var raw = '';
  for (var i = 0; i < paths.length; i++) {
    try {
      var res = shell.exec('cat "' + paths[i] + '" 2>/dev/null');
      var out = (res && typeof res === 'object' ? res.output : res) || '';
      out = String(out).trim();
      if (out && out.indexOf('No such file') === -1 && out.indexOf('not found') === -1) {
        raw = out;
        break;
      }
    } catch (e) {}
  }
  
  if (!raw) return [];
  
  try {
    var start = raw.indexOf('[');
    var end = raw.lastIndexOf(']');
    if (start > -1 && end > start) raw = raw.slice(start, end + 1);
    return JSON.parse(raw) || [];
  } catch (e) {
    return [];
  }
}

function getOtherDbase(ctx) {
  return (ctx && (ctx.Dbase || ctx.$Dbase || (ctx.$qqBridge && ctx.$qqBridge.Datas) || ctx.$chatyBgDbase || ctx.$qqBgDbase)) || null;
}

function triggerOtherFalconEvent(name, payload) {
  if (typeof $falcon === 'undefined' || !name) return false;
  try {
    if (typeof $falcon.trigger === 'function') {
      $falcon.trigger(name, payload);
      return true;
    }
  } catch (e) {}
  try {
    if (typeof $falcon.emit === 'function') {
      $falcon.emit(name, payload);
      return true;
    }
  } catch (e2) {}
  return false;
}

export const otherMixin = {
  data: function() {
    return {
      otherShell: null,
      otherFetch: null,
      otherFiles: null,
      biliDlTasks: [],
      biliDlPollTimer: null
    };
  },
  beforeDestroy: function() {
    this.stopBiliDlPoll();
    if (typeof $falcon !== 'undefined') {
      $falcon.off('bili_download_task', this._handleBiliDownloadTaskBound);
    }
  },
  methods: {
    normalizeFalconEventPayload(payload) {
      return payload && payload.data !== undefined ? payload.data : payload;
    },
    normalizeBiliDownloadTask(task) {
      var raw = this.normalizeFalconEventPayload(task) || {};
      var normalized = {};
      for (var k in raw) normalized[k] = raw[k];
      var video = normalized.v && typeof normalized.v === 'object' ? normalized.v : null;
      if (!normalized.name) {
        var sourceName = video && (video.title || video.bvid) ? (video.title || video.bvid) : 'video';
        normalized.name = String(sourceName).replace(/[\/\\:*?"<>|]/g, '_').substring(0, 80) || 'video';
      }
      if (!normalized.dir && video && video.bvid) {
        normalized.dir = '/userdisk/Favorite/bili/' + video.bvid;
      }
      if (!normalized.coverUrl && video && video.cover) {
        normalized.coverUrl = String(video.cover);
      }
      return normalized;
    },
    initOther(M) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_init_begin');
      if (M) {
        var actualM = M.default ? M.default : M;
        this.otherShell = actualM.Shell || M.Shell || actualM;
        this.otherFetch = actualM.Fetch || M.Fetch || (actualM.downloadFile ? actualM : null);
        try {
          var FilesCtor = actualM.Files || M.Files;
          this.otherFiles = FilesCtor ? new FilesCtor() : actualM;
        } catch (e) {
          this.otherFiles = actualM.Files || M.Files || actualM;
        }
      }
      
      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._handleBiliDownloadTaskBound = function(task) { self.handleBiliDownloadTask(task); };
        $falcon.on('bili_download_task', this._handleBiliDownloadTaskBound);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_updateAiAssisMessage_begin');
      this.updateAiAssisMessage();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_updateAiAssisMessage_end');
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_init_finish');
    },
    
    // Bilibili Download Methods
    getBiliDownloadAvatar() {
      return 'https://img.icons8.com/color/96/bilibili.png';
    },
    buildBiliDownloadDesktopMessages() {
      var tasks = Array.isArray(this.biliDlTasks) ? this.biliDlTasks.slice() : [];
      if (tasks.length === 0) return [];
      tasks.sort(function (a, b) {
        var aStatus = a && a.status === 'downloading' ? 0 : 1;
        var bStatus = b && b.status === 'downloading' ? 0 : 1;
        if (aStatus !== bStatus) return aStatus - bStatus;
        var aTime = Number((a && (a.finishedAt || a.createdAt)) || 0);
        var bTime = Number((b && (b.finishedAt || b.createdAt)) || 0);
        return bTime - aTime;
      });

      var msgs = [];
      for (var i = 0; i < tasks.length; i++) {
        var task = tasks[i];
        if (!task) continue;
        var ts = Number(task.status === 'downloading' ? (task.createdAt || Date.now()) : (task.finishedAt || task.createdAt || Date.now()));
        var d = new Date(ts);
        var timeText = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        var isError = task.status === 'error';
        var isDone = task.status === 'done';
        msgs.push({
          _isBiliDl: true,
          _biliTaskId: task.taskId || ('bili_task_' + i),
          icon: '哔',
          title: isError ? '哔哩下载失败' : (isDone ? '哔哩下载已完成' : '哔哩下载'),
          desc: isError
            ? ((task.name || '下载任务') + ' 失败' + (task.errorMsg ? ('：' + task.errorMsg) : ''))
            : (isDone
              ? ((task.name || '下载任务') + ' 已完成')
              : ('正在下载 ' + (task.name || '下载任务') + ' · ' + Math.round(Number(task.progress || 0)) + '%')),
          time: timeText,
          color: isError ? '#ef4444' : (isDone ? '#22c55e' : '#3b82f6'),
          count: 1,
          avatarUrl: this.getBiliDownloadAvatar(),
          route: 'bilibili'
        });
      }
      return msgs;
    },
    handleBiliDownloadTask(task) {
      task = this.normalizeBiliDownloadTask(task);
      var fetcher = this.otherFetch || this.$Fetch || (this.$qqBridge && this.$qqBridge.Fetch);
      if (!fetcher || typeof fetcher.downloadFile !== 'function') {
        if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('下载模块未就绪');
        return;
      }
      if (!task.playUrl || !task.dir || !task.name) {
        if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('下载任务参数不完整');
        return;
      }

      var partVideoPath = task.partVideoPath || (task.dir + '/' + task.name + '.mp4.part');
      var finalVideoPath = task.finalVideoPath || (task.dir + '/' + task.name + '.mp4');
      for (var i = 0; i < this.biliDlTasks.length; i++) {
        var activeTask = this.biliDlTasks[i];
        if (activeTask && activeTask.status === 'downloading' && activeTask.finalVideoPath === finalVideoPath) {
          if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('该视频正在下载');
          return;
        }
      }
      var coverFilePath = task.dir + '/' + task.name + '.jpg';
      var coverPartPath = coverFilePath + '.part';
      var coverHandle = null;
      if (task.coverUrl) {
        coverHandle = fetcher.downloadFile(task.coverUrl, coverPartPath, { timeout: 30 });
      }

      var videoHandle = fetcher.downloadFile(task.playUrl, partVideoPath, { timeout: 600 });

      var taskObj = {
        taskId: 'bili_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
        name: task.name,
        dir: task.dir,
        coverHandle: coverHandle,
        videoHandle: videoHandle,
        partVideoPath: partVideoPath,
        finalVideoPath: finalVideoPath,
        coverFilePath: coverFilePath,
        coverPartPath: coverPartPath,
        coverCandidateReady: false,
        coverReady: false,
        sawCoverDone: false,
        sawCoverError: false,
        localMeta: task.localMeta || task.v || {},
        progress: 0,
        status: 'downloading',
        coverUrl: task.coverUrl,
        errorMsg: '',
        sawVideoDone: false,
        sawVideoError: false,
        lastDownloaded: 0,
        lastTotal: 0,
        terminalMissingTicks: 0,
        finalizing: false,
        finishedAt: 0,
        createdAt: Date.now()
      };
      this.biliDlTasks.push(taskObj);

      if (typeof $falcon !== 'undefined' && $falcon.toast) {
        $falcon.toast('开始下载: ' + task.name);
      }

      this.updateBiliDownloadMessage();

      if (typeof $falcon !== 'undefined') {
        triggerOtherFalconEvent('show_global_notification_modal', {
          title: '哔哩',
          desc: '开始下载：' + task.name,
          avatarUrl: this.getBiliDownloadAvatar(),
          count: 1,
          route: 'bilibili',
          replaceExisting: true
        });
      }

      this.startBiliDlPoll();
    },
    removeBiliPartFile(task) {
      var files = this.otherFiles;
      if (!files || typeof files.fsAction !== 'function' || !task || !task.partVideoPath) return;
      try { files.fsAction({ cmd: 'rm', path: task.partVideoPath }); } catch (e) {}
    },
    removeBiliCoverPartFile(task) {
      var files = this.otherFiles;
      if (!files || typeof files.fsAction !== 'function' || !task || !task.coverPartPath) return;
      try { files.fsAction({ cmd: 'rm', path: task.coverPartPath }); } catch (e) {}
    },
    finishBiliDownloadTask(task, errorMsg) {
      if (!task || task.status !== 'downloading') return;
      task.status = errorMsg ? 'error' : 'done';
      task.errorMsg = errorMsg || '';
      task.finishedAt = Date.now();
      task.finalizing = false;
      if (task.coverHandle) {
        try { task.coverHandle.destroy(); } catch(e) {}
        task.coverHandle = null;
        task.coverReady = false;
      }
      if (errorMsg || !task.coverReady) this.removeBiliCoverPartFile(task);
      if (task.videoHandle) { try { task.videoHandle.destroy(); } catch(e){} task.videoHandle = null; }
      triggerOtherFalconEvent('show_global_notification_modal', {
        title: '哔哩',
        desc: errorMsg
          ? ('下载失败：' + task.name + ' (' + errorMsg + ')')
          : ('下载已完成：' + task.name),
        avatarUrl: this.getBiliDownloadAvatar(),
        count: 1,
        route: 'bilibili',
        replaceExisting: true
      });
      this.updateBiliDownloadMessage();
    },
    saveCompletedBiliMeta(task) {
      var dbase = getOtherDbase(this);
      if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return false;
      try {
        var v = task.localMeta || {};
        var list = dbase.read('bili_local_videos');
        if (!Array.isArray(list)) list = [];
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].bvid === v.bvid) { list.splice(i, 1); break; }
        }
        list.unshift({
          bvid: v.bvid || '',
          title: v.title || task.name || '',
          author: v.author || '',
          author_mid: v.author_mid || v.mid || '',
          cover: v.cover || task.coverUrl || '',
          play: v.play || 0,
          danmaku: v.danmaku || 0,
          dir: task.dir,
          name: task.name,
          videoFile: task.finalVideoPath,
          coverFile: task.coverReady ? task.coverFilePath : '',
          complete: true,
          time: Date.now()
        });
        dbase.write('bili_local_videos', list);
        var saved = dbase.read('bili_local_videos');
        if (!Array.isArray(saved)) return false;
        for (var j = 0; j < saved.length; j++) {
          if (saved[j] && saved[j].bvid === (v.bvid || '') && saved[j].videoFile === task.finalVideoPath) return true;
        }
        return false;
      } catch (e) {
        return false;
      }
    },
    finalizeBiliDownload(task) {
      if (!task || task.finalizing || task.status !== 'downloading') return;
      task.finalizing = true;
      var self = this;
      var shell = getOtherShell(this);
      if (!shell || typeof shell.getFileSizeAsync !== 'function') {
        self.removeBiliPartFile(task);
        self.finishBiliDownloadTask(task, '无法校验下载文件');
        return;
      }

      var backupPath = task.finalVideoPath + '.backup.' + task.taskId;
      var backedUp = false;
      var published = false;
      var committed = false;
      var coverSizePromise = task.coverCandidateReady
        ? Promise.resolve(shell.getFileSizeAsync(task.coverPartPath)).then(function(value) { return Number(value); }).catch(function() { return -1; })
        : Promise.resolve(-1);

      Promise.all([
        Promise.resolve(shell.getFileSizeAsync(task.partVideoPath)),
        Promise.resolve(shell.getFileSizeAsync(task.finalVideoPath)),
        coverSizePromise
      ]).then(function(values) {
        var size = Number(values[0]);
        var oldSize = Number(values[1]);
        var coverSize = Number(values[2]);
        if (!(size > 0)) throw new Error('下载文件为空');
        if (task.lastTotal > 0 && size !== task.lastTotal) throw new Error('下载文件不完整');

        var files = self.otherFiles;
        if (!files || typeof files.fsAction !== 'function') throw new Error('文件模块未就绪');
        if (oldSize >= 0) {
          var backupResult = files.fsAction({ cmd: 'cp', path: task.finalVideoPath, newPath: backupPath });
          if (!backupResult || Number(backupResult.code) !== 0) throw new Error('无法备份旧视频');
          backedUp = true;
        }

        var renamed = files.fsAction({ cmd: 'rename', path: task.partVideoPath, newPath: task.finalVideoPath });
        if (!renamed || Number(renamed.code) !== 0) throw new Error((renamed && renamed.msg) || '提交文件失败');
        published = true;
        task.coverReady = false;
        if (!self.saveCompletedBiliMeta(task)) throw new Error('收藏记录写入失败');
        committed = true;

        if (backedUp) {
          var backupRemoved = files.fsAction({ cmd: 'rm', path: backupPath });
          if (backupRemoved && Number(backupRemoved.code) === 0) backedUp = false;
        }

        try {
          if (task.coverCandidateReady && coverSize > 0) {
            var coverRenamed = files.fsAction({ cmd: 'rename', path: task.coverPartPath, newPath: task.coverFilePath });
            task.coverReady = !!coverRenamed && Number(coverRenamed.code) === 0;
            if (task.coverReady) self.saveCompletedBiliMeta(task);
          }
        } catch (e) {
          task.coverReady = false;
        }
        if (!task.coverReady) self.removeBiliCoverPartFile(task);
        self.finishBiliDownloadTask(task, '');
      }).catch(function(err) {
        if (committed) {
          self.removeBiliCoverPartFile(task);
          self.finishBiliDownloadTask(task, '');
          return;
        }

        var rollbackError = '';
        var files = self.otherFiles;
        if (files && typeof files.fsAction === 'function') {
          if (published && backedUp) {
            var restored = files.fsAction({ cmd: 'rename', path: backupPath, newPath: task.finalVideoPath });
            if (restored && Number(restored.code) === 0) backedUp = false;
            else rollbackError = '，且旧视频恢复失败';
          } else if (published) {
            var removed = files.fsAction({ cmd: 'rm', path: task.finalVideoPath });
            if (!removed || Number(removed.code) !== 0) rollbackError = '，且新视频清理失败';
          } else if (backedUp) {
            var removedBackup = files.fsAction({ cmd: 'rm', path: backupPath });
            if (removedBackup && Number(removedBackup.code) === 0) backedUp = false;
          }
        } else if (published || backedUp) {
          rollbackError = '，且文件模块不可用，无法回滚';
        }
        self.removeBiliPartFile(task);
        self.finishBiliDownloadTask(task, (err && err.message ? err.message : String(err)) + rollbackError);
      });
    },
    updateBiliDownloadMessage() {
      var dbase = getOtherDbase(this);
      var currentMessages = [];
      if (dbase && typeof dbase.read === 'function') {
        var saved = dbase.read('ob_desktop_messages');
        if (Array.isArray(saved)) currentMessages = saved;
      }
      
      var newMsgs = [];
      for (var j = 0; j < currentMessages.length; j++) {
        if (currentMessages[j] && currentMessages[j]._isBiliDl !== true) {
          newMsgs.push(currentMessages[j]);
        }
      }
      
      var biliMsgs = this.buildBiliDownloadDesktopMessages();
      if (biliMsgs.length > 0) newMsgs = biliMsgs.concat(newMsgs);
      
      if (dbase && typeof dbase.write === 'function') {
        try { dbase.write('ob_desktop_messages', newMsgs); } catch (e) {}
      }
      triggerOtherFalconEvent('desktop_notification_pushed', { allMessages: newMsgs });
    },
    startBiliDlPoll() {
      if (this.biliDlPollTimer) return;
      var self = this;
      this.biliDlPollTimer = setInterval(function() {
        var allDone = true;
        var changed = false;

        for (var i = 0; i < self.biliDlTasks.length; i++) {
          var task = self.biliDlTasks[i];
          if (task.status !== 'downloading') continue;
          allDone = false;
          if (task.finalizing) continue;

          if (task.coverHandle) {
            var cE = [];
            try { cE = task.coverHandle.poll(); } catch (e) {}
            for (var j = 0; j < cE.length; j++) {
              if (cE[j].type === 'done') task.sawCoverDone = true;
              else if (cE[j].type === 'error') task.sawCoverError = true;
            }
            var coverFinished = false;
            try { coverFinished = !!task.coverHandle.isFinished(); } catch (e) {}
            if (coverFinished) {
              try { task.coverHandle.destroy(); } catch(e) {}
              task.coverHandle = null;
              task.coverCandidateReady = task.sawCoverDone && !task.sawCoverError;
              if (!task.coverCandidateReady) self.removeBiliCoverPartFile(task);
            }
          }

          if (!task.videoHandle) {
            self.removeBiliPartFile(task);
            self.finishBiliDownloadTask(task, '下载句柄无效');
            continue;
          }

          var vE = task.videoHandle.poll();
          for (var k = 0; k < vE.length; k++) {
            var e = vE[k];
            if (e.type === 'progress') {
              task.lastDownloaded = Number(e.downloaded) || 0;
              task.lastTotal = Number(e.total) || task.lastTotal || 0;
              if (task.lastTotal > 0) {
                var p = Math.round((task.lastDownloaded / task.lastTotal) * 100);
                if (p !== task.progress) {
                  task.progress = p;
                  changed = true;
                }
              }
            } else if (e.type === 'done') {
              task.sawVideoDone = true;
            } else if (e.type === 'error') {
              task.sawVideoError = true;
              task.errorMsg = e.message || '下载失败';
            }
          }

          var finished = false;
          try { finished = !!task.videoHandle.isFinished(); } catch (e) {}
          if (!finished) continue;

          if (task.sawVideoError) {
            self.removeBiliPartFile(task);
            self.finishBiliDownloadTask(task, task.errorMsg || '下载失败');
          } else if (task.sawVideoDone) {
            self.finalizeBiliDownload(task);
          } else {
            task.terminalMissingTicks++;
            if (task.terminalMissingTicks >= 2) {
              self.removeBiliPartFile(task);
              self.finishBiliDownloadTask(task, '下载结束但缺少完成状态');
            }
          }
        }

        if (changed) self.updateBiliDownloadMessage();
        if (allDone) self.stopBiliDlPoll();
      }, 500);
    },
    stopBiliDlPoll() {
      if (this.biliDlPollTimer) {
        clearInterval(this.biliDlPollTimer);
        this.biliDlPollTimer = null;
      }
    },
    clearBiliDesktopMessages() {
      // 移除已完成或失败的任务
      var nextTasks = [];
      for (var i = 0; i < this.biliDlTasks.length; i++) {
        var task = this.biliDlTasks[i];
        if (task && task.status === 'downloading') {
          nextTasks.push(task);
        }
      }
      this.biliDlTasks = nextTasks;
      
      // 直接处理 ob_desktop_messages
      var dbase = getOtherDbase(this);
      if (dbase && typeof dbase.read === 'function' && typeof dbase.write === 'function') {
        try {
          var currentMessages = dbase.read('ob_desktop_messages') || [];
          if (Array.isArray(currentMessages)) {
            var newMsgs = [];
            for (var j = 0; j < currentMessages.length; j++) {
              // 移除所有 B站下载消息以及 route 为 bilibili 的消息
              if (currentMessages[j] && currentMessages[j]._isBiliDl !== true && currentMessages[j].route !== 'bilibili') {
                newMsgs.push(currentMessages[j]);
              }
            }
            // 重新加上仍在下载的任务消息
            var biliMsgs = this.buildBiliDownloadDesktopMessages();
            if (biliMsgs.length > 0) newMsgs = biliMsgs.concat(newMsgs);
            
            dbase.write('ob_desktop_messages', newMsgs);
            triggerOtherFalconEvent('desktop_notification_pushed', { allMessages: newMsgs });
          }
        } catch (e) {}
      }
    },
    updateAiAssisMessage() {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_aiAssis_sync_begin');
      try { aiAssisInit(this, null, true); } catch (e) {}
      _aiSyncDesktopMessages(getOtherDbase(this));
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_aiAssis_sync_end');
    }
  }
};

var _aiAssis = {
  inited: false,
  Fetch: null,
  Dbase: null,
  Shell: null,
  storageKey: 'ai_assis_history',
  loginSessionKey: 'sys_login_session',
  // 上游是 ai 域（老笔 fixedApiBase 写死 ai.loliyo.cc 且 cookie 只对该域有效——2026-10-15 域名到期迁到 ai.loliyc.com，老笔须升级后 Ai 才恢复）。
  // 2026-09-11 事故：默认值曾是 stc.loliyc.com，课程表 one-shot 没开过笔上 Ai 时
  // 带 loliyo cookie 打正太云 → 全部 402"invalid api key"（那网关把一切拒绝并成 402）。
  apiBase: 'https://ai.loliyc.com/v1',
  flashModel: 'qwen3.8-flash',
  plusModel: 'qwen3.8-max',
  state: null,
  rev: 0,
  persistTimer: null,
  metaPersistTimer: null,
  metaOnly: false,
  // v2 分片持久化：正文不再随全库落盘，按会话脏标记各写各的键
  chatMsgsDirty: {},
  pendingMsgsDirty: {},
  chatLoaded: {},
  subscribers: [],
  tasks: {}
};
var AI_ASSIS_MAX_CHAT_HISTORY = 10;

function _aiNowSec() { return Math.floor(Date.now() / 1000); }
function _aiSafeStr(v) { return v === undefined || v === null ? '' : String(v); }

function _aiPruneChatHistory() {
  if (!_aiAssis.state || !Array.isArray(_aiAssis.state.chatList)) return;
  var currentSid = String(_aiAssis.state.currentChatId || '');
  var sourceList = _aiAssis.state.chatList;
  var nextList = [];
  var keepMap = {};
  var currentEntry = null;
  var i = 0;

  for (i = 0; i < sourceList.length; i++) {
    var chat = sourceList[i];
    if (!chat) continue;
    var sid = String(chat.id || '');
    if (!sid || keepMap[sid]) continue;
    if (sid === currentSid) currentEntry = chat;
    if (nextList.length < AI_ASSIS_MAX_CHAT_HISTORY) {
      nextList.push(chat);
      keepMap[sid] = true;
    }
  }

  if (currentSid && currentEntry && !keepMap[currentSid]) {
    if (nextList.length >= AI_ASSIS_MAX_CHAT_HISTORY) {
      var removed = nextList.pop();
      if (removed && removed.id !== undefined && removed.id !== null) {
        delete keepMap[String(removed.id)];
      }
    }
    nextList.push(currentEntry);
    keepMap[currentSid] = true;
  }

  _aiAssis.state.chatList = nextList;

  if (_aiAssis.state.messageStore && typeof _aiAssis.state.messageStore === 'object') {
    for (var msgSid in _aiAssis.state.messageStore) {
      if (!keepMap[msgSid] && msgSid !== currentSid) {
        delete _aiAssis.state.messageStore[msgSid];
        delete _aiAssis.chatLoaded[msgSid];
      }
    }
  }

  if (_aiAssis.state.runs && typeof _aiAssis.state.runs === 'object') {
    for (var runSid in _aiAssis.state.runs) {
      if (!keepMap[runSid] && runSid !== currentSid) delete _aiAssis.state.runs[runSid];
    }
  }

  if (currentSid && !keepMap[currentSid]) {
    if (currentEntry) {
      _aiAssis.state.currentChatId = currentSid;
    } else if (_aiAssis.state.messageStore && _aiAssis.state.messageStore[currentSid]) {
      // keep currentChatId if it has a valid store entry (e.g. a newly created draft not yet in history)
      _aiAssis.state.currentChatId = currentSid;
    } else if (nextList.length > 0) {
      _aiAssis.state.currentChatId = String(nextList[0].id || '');
    } else {
      _aiAssis.state.currentChatId = '';
    }
  }
}
function _aiTryGetFalcon() { try { return (typeof $falcon !== 'undefined') ? $falcon : null; } catch (e) { return null; } }

function _aiNormalizeReasoningText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    var texts = [];
    for (var i = 0; i < value.length; i++) {
      var item = value[i];
      if (typeof item === 'string') texts.push(item);
      else if (item && typeof item.text === 'string') texts.push(item.text);
      else if (item && item.type === 'text' && typeof item.content === 'string') texts.push(item.content);
    }
    return texts.join('');
  }
  if (value && typeof value.text === 'string') return value.text;
  return String(value);
}

function _aiExtractReasoningDelta(delta) {
  if (!delta) return '';
  if (typeof delta.reasoning_content === 'string') return delta.reasoning_content;
  if (Array.isArray(delta.reasoning_content)) return _aiNormalizeReasoningText(delta.reasoning_content);
  if (typeof delta.reasoning === 'string') return delta.reasoning;
  if (Array.isArray(delta.reasoning)) return _aiNormalizeReasoningText(delta.reasoning);
  if (delta.reasoning && typeof delta.reasoning.text === 'string') return delta.reasoning.text;
  if (Array.isArray(delta.content)) {
    var texts = [];
    for (var i = 0; i < delta.content.length; i++) {
      var item = delta.content[i];
      if (item && (item.type === 'reasoning' || item.type === 'reasoning_content')) {
        texts.push(_aiNormalizeReasoningText(item.text || item.content || item));
      }
    }
    return texts.join('');
  }
  return '';
}

function _aiExtractDelta(data) {
  if (!data) return { content: '', reasoning: '' };
  var c = data.choices && data.choices[0] ? data.choices[0] : null;
  var reasoning = '';
  var content = '';
  if (c) {
    if (c.delta) {
      reasoning = _aiExtractReasoningDelta(c.delta);
      content = _aiNormalizeReasoningText(c.delta.content);
    }
    if (!reasoning && c.message) {
      reasoning = _aiNormalizeReasoningText(c.message.reasoning_content || c.message.reasoning);
    }
    if (!content && c.message) {
      content = _aiNormalizeReasoningText(c.message.content);
    }
    if (!content && c.text) content = c.text;
  }
  if (!reasoning && data.delta) reasoning = _aiExtractReasoningDelta(data.delta);
  if (!content && data.delta) content = _aiNormalizeReasoningText(data.delta.content);
  if (!reasoning && data.message) reasoning = _aiNormalizeReasoningText(data.message.reasoning_content || data.message.reasoning);
  if (!content && data.message) content = _aiNormalizeReasoningText(data.message.content);
  return { content: content, reasoning: reasoning };
}

function _aiBuildUserContent(text, images) {
  var t = _aiSafeStr(text).trim();
  var hasText = t.length > 0;
  var hasImages = Array.isArray(images) && images.length > 0;
  if (hasText && !hasImages) return t;
  var parts = [];
  if (hasText) parts.push({ type: 'text', text: t });
  if (hasImages) {
    for (var i = 0; i < images.length; i++) {
      parts.push({ type: 'image_url', image_url: { url: images[i] } });
    }
  }
  if (!hasText && hasImages) parts.unshift({ type: 'text', text: '如图' });
  return parts;
}

function _aiGetDisplayTextFromContent(content) {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    var texts = [];
    for (var i = 0; i < content.length; i++) {
      var c = content[i];
      if (c && c.type === 'text' && c.text) texts.push(c.text);
      else if (c && c.type === 'image_url') texts.push('[图片]');
    }
    return texts.join(' ');
  }
  return String(content);
}

function _aiBuildDesktopRunningMessages(state) {
  if (!state || !state.runs) return [];
  var runningChatIds = [];
  for (var k in state.runs) {
    if (state.runs[k] && state.runs[k].running) runningChatIds.push(String(k));
  }
  if (runningChatIds.length === 0) return [];

  var chatMetaMap = {};
  if (Array.isArray(state.chatList)) {
    for (var i = 0; i < state.chatList.length; i++) {
      var chat = state.chatList[i];
      if (chat && chat.id !== undefined && chat.id !== null) {
        chatMetaMap[String(chat.id)] = chat;
      }
    }
  }
  runningChatIds.sort(function(a, b) {
    var ca = chatMetaMap[a];
    var cb = chatMetaMap[b];
    var ta = Number(ca && ca.lastTime ? ca.lastTime : 0);
    var tb = Number(cb && cb.lastTime ? cb.lastTime : 0);
    return tb - ta;
  });

  var aiMsgs = [];
  for (var j = 0; j < runningChatIds.length; j++) {
    var chatId = runningChatIds[j];
    var chatMeta = chatMetaMap[chatId] || {};
    var chatName = chatMeta.name || '对话';
    var ts = Number(chatMeta.lastTime || Math.floor(Date.now() / 1000)) * 1000;
    var now = new Date(ts);
    aiMsgs.push({
      _isAiAssis: true,
      _aiChatId: chatId,
      icon: '🤖',
      title: 'AI 正在生成',
      desc: chatName + ' 正在回复中...',
      time: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
      color: '#10a37f',
      count: 1,
      avatarUrl: 'https://img.icons8.com/color/96/chatgpt.png',
      route: 'assis'
    });
  }
  return aiMsgs;
}

function _aiSyncDesktopMessages(dbase) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return;
  var currentMessages = [];
  try {
    var saved = dbase.read('ob_desktop_messages');
    if (Array.isArray(saved)) currentMessages = saved;
  } catch (e) {}

  var nextMessages = [];
  for (var i = 0; i < currentMessages.length; i++) {
    if (currentMessages[i] && currentMessages[i]._isAiAssis !== true) {
      nextMessages.push(currentMessages[i]);
    }
  }
  nextMessages = _aiBuildDesktopRunningMessages(_aiAssis.state).concat(nextMessages);

  if (JSON.stringify(currentMessages) === JSON.stringify(nextMessages)) return;
  try { dbase.write('ob_desktop_messages', nextMessages); } catch (e2) {}
  triggerOtherFalconEvent('desktop_notification_pushed', { allMessages: nextMessages });
}

function _aiEnsureState() {
  if (!_aiAssis.state || typeof _aiAssis.state !== 'object') {
    _aiAssis.state = {
      chatList: [],
      messageStore: {},
      currentChatId: '',
      chatCounter: 0,
      totalRetention: -1,
      cotRetention: -1,
      toolMaxRounds: 12,
      thinkingEnabled: false,
      thinkingLevel: 'off',
      reasoningDisplayEnabled: true,
      presets: [],
      currentPresetName: '',
      mcdEnabled: false,
      mcdToken: '',
      runs: {}
    };
  }
  if (!Array.isArray(_aiAssis.state.chatList)) _aiAssis.state.chatList = [];
  if (!_aiAssis.state.messageStore || typeof _aiAssis.state.messageStore !== 'object') _aiAssis.state.messageStore = {};
  if (!_aiAssis.state.runs || typeof _aiAssis.state.runs !== 'object') _aiAssis.state.runs = {};
  if (!Array.isArray(_aiAssis.state.presets)) _aiAssis.state.presets = [];
  if (typeof _aiAssis.state.currentPresetName !== 'string') _aiAssis.state.currentPresetName = '';
  if (typeof _aiAssis.state.chatCounter !== 'number') _aiAssis.state.chatCounter = 0;
  if (typeof _aiAssis.state.totalRetention !== 'number') _aiAssis.state.totalRetention = -1;
  if (typeof _aiAssis.state.cotRetention !== 'number') _aiAssis.state.cotRetention = -1;
  // 工具调用轮数上限：可设置（assis 设置页），1-50 钳位，默认走 _aiShellToolMaxRounds
  if (typeof _aiAssis.state.toolMaxRounds !== 'number' || _aiAssis.state.toolMaxRounds < 1) _aiAssis.state.toolMaxRounds = _aiShellToolMaxRounds;
  if (typeof _aiAssis.state.thinkingEnabled !== 'boolean') _aiAssis.state.thinkingEnabled = false;
  if (typeof _aiAssis.state.reasoningDisplayEnabled !== 'boolean') _aiAssis.state.reasoningDisplayEnabled = true;
  if (typeof _aiAssis.state.mcdEnabled !== 'boolean') _aiAssis.state.mcdEnabled = false;
  if (typeof _aiAssis.state.mcdToken !== 'string') _aiAssis.state.mcdToken = '';
  // 思考强度：off / low / medium / high（旧版只有布尔开关，迁移为 medium）
  if (typeof _aiAssis.state.thinkingLevel !== 'string'
      || ['off', 'low', 'medium', 'high'].indexOf(_aiAssis.state.thinkingLevel) < 0) {
    _aiAssis.state.thinkingLevel = _aiAssis.state.thinkingEnabled ? 'medium' : 'off';
  }
  _aiAssis.state.thinkingEnabled = _aiAssis.state.thinkingLevel !== 'off';
}

function _aiLoadState() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.read !== 'function') {
    _aiEnsureState();
    return;
  }
  try {
    var s = null;
    var sMain = null;
    if (_aiAssis.metaOnly) {
      try { s = _aiAssis.Dbase.read(_aiAssis.storageKey + '_meta'); } catch(e) {}
    } else {
      // meta 键是新鲜源（200ms 快存）；主键只在 v1→v2 迁移前还带着全量正文
      try { s = _aiAssis.Dbase.read(_aiAssis.storageKey + '_meta'); } catch(e) {}
      if (!s || typeof s !== 'object') {
        try { s = sMain = _aiAssis.Dbase.read(_aiAssis.storageKey); } catch(e) {}
      } else {
        try { sMain = _aiAssis.Dbase.read(_aiAssis.storageKey); } catch(e) {}
      }
    }
    // v1→v2 一次性迁移：主键里还压着全量 messageStore 就拆成分片键（幂等）
    if (sMain && typeof sMain === 'object' && sMain.messageStore && typeof sMain.messageStore === 'object') {
      var oldStore = sMain.messageStore;
      for (var mk in oldStore) {
        try { _aiAssis.Dbase.write(_aiChatMsgKey(mk), Array.isArray(oldStore[mk]) ? oldStore[mk] : []); } catch (e1) {}
      }
      if (!s || typeof s !== 'object') s = sMain;
      delete sMain.messageStore;
      try { _aiAssis.Dbase.write(_aiAssis.storageKey, sMain); } catch (e2) {}
    }
    if (s && typeof s === 'object') {
      _aiAssis.state = s;
      // state 整体换新（桌面 metaOnly → 页面全量模式的二次 load）：chatLoaded 是
      // 旧 state 的加载账本，残留会让 _aiEnsureChatLoaded 走「已加载过」分支把
      // 当前会话静默置空数组，1s 后脏写回盘直接丢历史。state 换新必须连账本一起换。
      _aiAssis.chatLoaded = {};
      if (_aiAssis.state.runs) {
        for (var k in _aiAssis.state.runs) {
          if (_aiAssis.state.runs[k]) {
            _aiAssis.state.runs[k].running = false;
          }
        }
      }
    }
  } catch (e) {}
  _aiEnsureState();
  _aiPruneChatHistory();
  if (_aiAssis.metaOnly) return;
  if (!_aiAssis.state.currentChatId && _aiAssis.state.chatList.length > 0) {
    _aiAssis.state.currentChatId = String(_aiAssis.state.chatList[0].id || '');
  }
  if (!_aiAssis.state.currentChatId) {
    _aiCreateNewChat(true);
  } else {
    var id = String(_aiAssis.state.currentChatId);
    _aiEnsureChatLoaded(id);
    if (!_aiAssis.state.messageStore[id]) _aiAssis.state.messageStore[id] = [];
  }
}

// ===== v2 分片持久化（2.0.15）=====
// 旧版每次落盘把整个 state（含全部会话 messageStore）同步 BSON 序列化——
// 库涨到 MB 级后（实测 7.3MB/2009 条），任何碰库操作都是 JS 线程百 ms 级
// 卡顿，流式期间 1s 一发更是雪上加霜。现在正文按会话分键 ai_assis_history_h_<sid>
// 各写各的（单会话 ≤1MB），meta 走原有 200ms 快存；读取按需惰性加载，
// 页面打开只解析当前会话，不再整库进内存。
function _aiChatMsgKey(sid) {
  return _aiAssis.storageKey + '_h_' + String(sid || '').replace(/[^0-9A-Za-z_\-]/g, '_');
}
function _aiMarkChatDirty(sid) {
  var s = String(sid || '');
  if (s) _aiAssis.chatMsgsDirty[s] = true;
}
function _aiEnsureChatLoaded(sid) {
  var s = String(sid || '');
  if (!s) return;
  if (Array.isArray(_aiAssis.state.messageStore[s])) return;
  if (!_aiAssis.chatLoaded[s]) {
    var arr = null;
    try { arr = _aiAssis.Dbase.read(_aiChatMsgKey(s)); } catch (e) {}
    _aiAssis.chatLoaded[s] = true;
    _aiAssis.state.messageStore[s] = Array.isArray(arr) ? arr : [];
    return;
  }
  _aiAssis.state.messageStore[s] = [];
}
function _aiSchedulePersist() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.write !== 'function') return;
  if (_aiAssis.metaOnly) return; // Desktop shouldn't persist state
  // 脏会话并入待写集合（尾随 1s 合并续约），到点只写脏的几个会话键
  var hasNew = false;
  for (var k in _aiAssis.chatMsgsDirty) {
    if (!_aiAssis.pendingMsgsDirty[k]) { _aiAssis.pendingMsgsDirty[k] = true; hasNew = true; }
  }
  _aiAssis.chatMsgsDirty = {};
  if (hasNew) {
    if (_aiAssis.persistTimer) clearTimeout(_aiAssis.persistTimer);
    _aiAssis.persistTimer = setTimeout(function () {
      _aiAssis.persistTimer = null;
      var sids = Object.keys(_aiAssis.pendingMsgsDirty);
      _aiAssis.pendingMsgsDirty = {};
      for (var i = 0; i < sids.length; i++) {
        try {
          var arr = _aiAssis.state.messageStore[sids[i]];
          _aiAssis.Dbase.write(_aiChatMsgKey(sids[i]), Array.isArray(arr) ? arr : []);
        } catch (e) {}
      }
    }, 1000);
  }
  if (_aiAssis.metaPersistTimer) return;
  _aiAssis.metaPersistTimer = setTimeout(function () {
    _aiAssis.metaPersistTimer = null;
    try {
      var metaState = Object.assign({}, _aiAssis.state);
      delete metaState.messageStore;
      _aiAssis.Dbase.write(_aiAssis.storageKey + '_meta', metaState);
    } catch (e) {}
  }, 200);
}

var _aiNotifyUpdateTimer = null;
function _aiNotifyUpdate() {
  if (_aiNotifyUpdateTimer) return;
  _aiNotifyUpdateTimer = setTimeout(function() {
    _aiNotifyUpdateTimer = null;
    var falcon = _aiTryGetFalcon();
    if (falcon && typeof falcon.emit === 'function') {
      try { falcon.emit('ai_assis_update', { rev: _aiAssis.rev }); } catch (e) {}
    }
    for (var i = 0; i < _aiAssis.subscribers.length; i++) {
      try { _aiAssis.subscribers[i](_aiAssis.rev); } catch (e2) {}
    }
  }, 140);
}

function _aiTouch(sid) {
  // sid：本次动过的会话（缺省=当前会话）——v2 分片落盘的脏标记。
  // 后台任务收尾时传 task.chatId，切走会话也不丢正文写盘。
  _aiMarkChatDirty(sid !== undefined && sid !== null ? sid : _aiAssis.state.currentChatId);
  _aiAssis.rev++;
  _aiSchedulePersist();
  _aiNotifyUpdate();
}

function _aiFindChatIndex(chatId) {
  var sid = String(chatId || '');
  if (!sid) return -1;
  for (var i = 0; i < _aiAssis.state.chatList.length; i++) {
    if (String(_aiAssis.state.chatList[i].id) === sid) return i;
  }
  return -1;
}

function _aiTouchChat(chatId, lastMsg) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  var time = _aiNowSec();
  if (idx >= 0) {
    var c = _aiAssis.state.chatList[idx];
    if (lastMsg) c.lastMsg = String(lastMsg).slice(0, 30);
    c.lastTime = time;
    if (idx > 0) { _aiAssis.state.chatList.splice(idx, 1); _aiAssis.state.chatList.unshift(c); }
  } else {
    _aiAssis.state.chatList.unshift({ id: sid, name: '对话', lastMsg: (lastMsg || '').slice(0, 30), lastTime: time });
  }
  _aiPruneChatHistory();
}

function _aiMaybeRenameChat(chatId, text) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx < 0) return;
  var c = _aiAssis.state.chatList[idx];
  var name = c.name || '';
  if (name.indexOf('对话') === 0 || name.indexOf('新对话') === 0) {
    var t = _aiSafeStr(text).trim();
    if (t.length > 14) t = t.slice(0, 14) + '...';
    if (t.length > 0) c.name = t;
  }
}

function _aiDiscardEmptyDraft(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx >= 0) return;
  if (_aiAssis.state.messageStore && Array.isArray(_aiAssis.state.messageStore[sid]) && _aiAssis.state.messageStore[sid].length === 0) {
    delete _aiAssis.state.messageStore[sid];
  }
}

function _aiCreateNewChat(skipHistoryInsert) {
  if (typeof skipHistoryInsert === 'undefined') skipHistoryInsert = true;
  var id = String(Date.now()) + '_' + String(++_aiAssis.state.chatCounter);
  var name = '新对话 ' + _aiAssis.state.chatCounter;
  if (!skipHistoryInsert) {
    _aiAssis.state.chatList.unshift({ id: id, name: name, lastMsg: '', lastTime: _aiNowSec() });
  }
  _aiAssis.state.currentChatId = id;
  if (!_aiAssis.state.messageStore[id]) _aiAssis.state.messageStore[id] = [];
  _aiAssis.chatLoaded[id] = true;
  _aiPruneChatHistory();
  _aiTouch();
  return id;
}

function _aiSwitchChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  _aiDiscardEmptyDraft(_aiAssis.state.currentChatId);
  _aiAssis.state.currentChatId = sid;
  _aiEnsureChatLoaded(sid);
  if (!_aiAssis.state.messageStore[sid]) _aiAssis.state.messageStore[sid] = [];
  _aiTouch();
}

function _aiDeleteChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx >= 0) _aiAssis.state.chatList.splice(idx, 1);
  if (_aiAssis.state.messageStore[sid]) delete _aiAssis.state.messageStore[sid];
  if (_aiAssis.state.runs[sid]) delete _aiAssis.state.runs[sid];
  _aiStopChat(sid);
  if (String(_aiAssis.state.currentChatId) === sid) {
    if (_aiAssis.state.chatList.length > 0) _aiAssis.state.currentChatId = String(_aiAssis.state.chatList[0].id);
    else _aiAssis.state.currentChatId = '';
    if (_aiAssis.state.currentChatId) {
      _aiEnsureChatLoaded(_aiAssis.state.currentChatId);
      if (!_aiAssis.state.messageStore[_aiAssis.state.currentChatId]) _aiAssis.state.messageStore[_aiAssis.state.currentChatId] = [];
    } else {
      _aiCreateNewChat(true);
    }
  }
  // 被删会话的分片键落个空数组，磁盘不积垃圾
  try { _aiAssis.Dbase.write(_aiChatMsgKey(sid), []); } catch (e3) {}
  delete _aiAssis.chatLoaded[sid];
  _aiTouch();
}

function _aiEditMessage(chatId, index, newContent) {
  var sid = String(chatId || '');
  if (!sid) return;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  if (typeof index !== 'number' || index < 0 || index >= list.length) return;
  var text = _aiSafeStr(newContent).trim();
  if (!text) return;
  list[index].content = text;
  if (list[index].role === 'user') {
    list.splice(index + 1);
    _aiMaybeRenameChat(sid, text);
  }
  var lastMsg = '';
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].content) { lastMsg = _aiGetDisplayTextFromContent(list[i].content); break; }
  }
  _aiTouchChat(sid, lastMsg);
  _aiTouch(sid);
}

function _aiDeleteMessage(chatId, index) {
  var sid = String(chatId || '');
  if (!sid) return;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  if (typeof index !== 'number' || index < 0 || index >= list.length) return;
  list.splice(index, 1);
  var lastMsg = '';
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].content) { lastMsg = _aiGetDisplayTextFromContent(list[i].content); break; }
  }
  _aiTouchChat(sid, lastMsg);
  _aiTouch(sid);
}

// 按思考强度设置请求体思考参数（qwen3.8-flash 实测：thinking_budget 低/中/高 = 1024/4096/16384）
function _aiApplyThinkingLevel(body) {
  var level = _aiAssis.state.thinkingLevel;
  if (typeof level !== 'string' || ['off', 'low', 'medium', 'high'].indexOf(level) < 0) {
    level = _aiAssis.state.thinkingEnabled ? 'medium' : 'off';
  }
  if (level === 'off') {
    body.enable_thinking = false;
    return;
  }
  body.enable_thinking = true;
  body.thinking_budget = level === 'low' ? 1024 : (level === 'high' ? 16384 : 4096);
}

function _aiSetThinkingEnabled(enabled) {
  _aiAssis.state.thinkingEnabled = !!enabled;
  _aiAssis.state.thinkingLevel = enabled ? 'medium' : 'off';
  _aiTouch();
}

function _aiSetThinkingLevel(level) {
  if (typeof level !== 'string' || ['off', 'low', 'medium', 'high'].indexOf(level) < 0) return;
  _aiAssis.state.thinkingLevel = level;
  _aiAssis.state.thinkingEnabled = level !== 'off';
  _aiTouch();
}

function _aiSetReasoningDisplayEnabled(enabled) {
  _aiAssis.state.reasoningDisplayEnabled = !!enabled;
  _aiTouch();
}

// 麦当劳MCP：本机 Token 开关与设置（Token 只存本机 Dbase，经 X-Mcd-Token 头带给中转；
// 未开启时中转回落到账号在 pen.loliyc.com 配置的服务端存档 Token）
function _aiSetMcd(enabled, token) {
  _aiEnsureState();
  _aiAssis.state.mcdEnabled = !!enabled;
  if (typeof token === 'string') _aiAssis.state.mcdToken = token.trim();
  _aiTouch();
}

function _aiMcdApply(body, headers) {
  if (!_aiAssis.state.mcdEnabled || !_aiAssis.state.mcdToken) return false;
  body.mcp = 'mcd';
  if (headers) headers['X-Mcd-Token'] = _aiAssis.state.mcdToken;
  return true;
}

function _aiSetRetention(totalRetention, cotRetention) {
  if (typeof totalRetention === 'number') _aiAssis.state.totalRetention = totalRetention;
  if (typeof cotRetention === 'number') _aiAssis.state.cotRetention = cotRetention;
  _aiTouch();
}

function _aiSetToolMaxRounds(n) {
  n = Math.floor(Number(n));
  if (!isFinite(n) || n < 1) n = _aiShellToolMaxRounds;
  if (n > 50) n = 50;
  _aiAssis.state.toolMaxRounds = n;
  _aiTouch();
}

function _aiSetCurrentPresetName(name) {
  _aiAssis.state.currentPresetName = _aiSafeStr(name);
  _aiTouch();
}

function _aiSavePresetFromChat(chatId, index, name) {
  var sid = String(chatId || '');
  var presetName = _aiSafeStr(name).trim();
  if (!sid || !presetName) return;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list) || list.length === 0) return;
  if (typeof index !== 'number' || index < 0) return;
  if (index >= list.length) index = list.length - 1;
  var presetMessages = [];
  for (var i = 0; i <= index; i++) {
    var original = list[i];
    if (!original) continue;
    var contentCopy = original.content;
    if (Array.isArray(contentCopy)) contentCopy = JSON.parse(JSON.stringify(contentCopy));
    presetMessages.push({ role: original.role, content: contentCopy, reasoning: _aiSafeStr(original.reasoning) });
  }
  var found = -1;
  for (var j = 0; j < _aiAssis.state.presets.length; j++) {
    if (_aiAssis.state.presets[j].name === presetName) { found = j; break; }
  }
  if (found >= 0) _aiAssis.state.presets[found].messages = presetMessages;
  else _aiAssis.state.presets.push({ name: presetName, messages: presetMessages });
  _aiTouch();
}

function _aiDeletePresetByIndex(index) {
  if (typeof index !== 'number' || index < 0 || index >= _aiAssis.state.presets.length) return;
  var p = _aiAssis.state.presets[index];
  if (p && p.name === _aiAssis.state.currentPresetName) _aiAssis.state.currentPresetName = '';
  _aiAssis.state.presets.splice(index, 1);
  _aiTouch();
}

function _aiReadLoginCookie() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.read !== 'function') return '';
  try {
    var session = _aiAssis.Dbase.read(_aiAssis.loginSessionKey);
    if (session && typeof session === 'object' && session.cookie) return String(session.cookie).trim();
  } catch (e) {}
  return '';
}

function _aiBuildAuthHeaders() {
  var cookie = _aiReadLoginCookie();
  return cookie ? { "Authorization": "Bearer " + cookie } : null;
}

function _aiBuildAssistantMessage(content, reasoning, msgId) {
  var obj = { role: 'assistant', content: content || '', reasoning: reasoning || '' };
  if (msgId) obj._id = msgId;
  return obj;
}

function _aiEnsureRun(chatId) {
  var sid = String(chatId || '');
  if (!sid) return null;
  if (!_aiAssis.state.runs[sid]) _aiAssis.state.runs[sid] = { running: false, hasContent: false, startedAt: 0, endedAt: 0, taskId: '' };
  return _aiAssis.state.runs[sid];
}

function _aiIsChatRunning(chatId) {
  var sid = String(chatId || '');
  if (!sid) return false;
  var run = _aiAssis.state.runs && _aiAssis.state.runs[sid];
  if (!run || !run.running) return false;
  // tasks 才是任务真身（run 只是展示态快照）。收尾路径异常死亡（搜索回灌 fetch
  // 挂起、native 流卡死等）会让 run.running 永久卡 true：发送被闸、canSend=false
  // （推荐/发送点了没反应），直到重进页面才被 _aiLoadState 强制清掉。这里见
  // 幽灵即自愈，卡死窗口收窄到一个 poll 周期。
  if (!_aiAssis.tasks[sid]) {
    run.running = false;
    run.endedAt = _aiNowSec();
    run.taskId = '';
    return false;
  }
  return true;
}

function _aiBuildApiMessagesForChat(chatId) {
  var sid = String(chatId || '');
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = [];
  var api = [];
  for (var i = 0; i < list.length; i++) {
    var m = list[i];
    // 空 assistant 块（无正文无 tool_calls，旧分支拷贝剥掉工具结构的残骸）零信息，
    // 只会教模型输出空回复，跳过不进上下文
    if (m.role === 'assistant' && !m.content && !(Array.isArray(m.tool_calls) && m.tool_calls.length > 0)) continue;
    var rec = { role: m.role, content: m.content };
    // run_shell 工具轮按 OpenAI 原生结构回放：assistant.tool_calls + role:'tool'
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      rec.tool_calls = m.tool_calls;
    }
    if (m.role === 'tool' && m.tool_call_id) rec.tool_call_id = m.tool_call_id;
    api.push(rec);
  }
  var filtered = api;
  var totalRetention = _aiAssis.state.totalRetention;
  if (totalRetention > 0 && api.length > totalRetention) filtered = api.slice(-totalRetention);
  // 工具轮配对清洗：打断/删消息/裁剪可能留下半截交换（tool 缺所属 tool_calls、
  // 或 tool_calls 缺 tool 回复），成对的消息才回传，否则上游直接 400
  var tcIds = {};    // assistant 宣告过的 tool_call_id
  var answered = {}; // 已有 tool 回复的 tool_call_id
  var x, y;
  for (x = 0; x < filtered.length; x++) {
    var rec0 = filtered[x];
    if (rec0.role === 'assistant' && Array.isArray(rec0.tool_calls)) {
      for (y = 0; y < rec0.tool_calls.length; y++) {
        if (rec0.tool_calls[y] && rec0.tool_calls[y].id) tcIds[rec0.tool_calls[y].id] = true;
      }
    } else if (rec0.role === 'tool' && rec0.tool_call_id) {
      answered[rec0.tool_call_id] = true;
    }
  }
  var cleaned = [];
  for (x = 0; x < filtered.length; x++) {
    var rec1 = filtered[x];
    if (rec1.role === 'tool') {
      if (rec1.tool_call_id && tcIds[rec1.tool_call_id] && answered[rec1.tool_call_id]) cleaned.push(rec1);
      continue;
    }
    if (rec1.role === 'assistant' && Array.isArray(rec1.tool_calls)) {
      var keptCalls = [];
      for (y = 0; y < rec1.tool_calls.length; y++) {
        var cc = rec1.tool_calls[y];
        if (cc && cc.id && tcIds[cc.id] && answered[cc.id]) keptCalls.push(cc);
      }
      if (keptCalls.length > 0) rec1.tool_calls = keptCalls;
      else delete rec1.tool_calls;
    }
    cleaned.push(rec1);
  }
  filtered = cleaned;
  while (filtered.length > 0 && filtered[0].role === 'tool') filtered.shift();
  if (_aiAssis.state.currentPresetName) {
    var p = null;
    for (var j = 0; j < _aiAssis.state.presets.length; j++) {
      if (_aiAssis.state.presets[j].name === _aiAssis.state.currentPresetName) { p = _aiAssis.state.presets[j]; break; }
    }
    if (p && Array.isArray(p.messages)) filtered = p.messages.concat(filtered);
  }
  var systemPrompt = {
    role: 'system',
    content: '你是一个智能学习助手。请始终使用标准的Markdown和LaTeX语法进行回复。\n\n【输出限制】禁止使用 emoji 表情符号（设备无法渲染，会显示为乱码）；禁止使用 Markdown 表格（设备不渲染表格），需要列举多项内容时改用列表逐行列出。\n\n如果你需要出选择题，请严格使用以下格式：\n[MCQ]\n题目：这里是题目内容\nA. 选项A\nB. 选项B\nC. 选项C\nD. 选项D\n[/MCQ]\n\n如果你想提供推荐回复供用户快捷点击，请在回复的最后使用以下格式：\n[SUGGEST]\n- 推荐回复1\n- 推荐回复2\n- 推荐回复3\n[/SUGGEST]\n\n当你需要获取实时信息、最新新闻或用户明确要求查询的资料时，请单独输出一行：[SEARCH]搜索关键词[/SEARCH]，然后停止输出，等待搜索结果。收到搜索结果后，基于搜索结果继续回答，不要再输出[SEARCH]标记。'
  };
  if (_aiShellSwitchOn()) {
    systemPrompt.content += '\n\n你可以调用工具在这台词典笔的本地环境操作：run_shell 执行 shell 命令（查看系统状态、进程等；命令写成一行，只执行能快速自行退出、无破坏性的命令，绝不执行 ping（不带 -c）、top、watch、tail -f 等长驻命令）；read_file 按行读文件（带行号，大文件用 offset/limit 分段读）；write_file 写文本文件（覆盖写，小文本文件用）。需要本机信息时直接调用工具，拿到执行结果后再继续回答。';
  }
  filtered.unshift(systemPrompt);
  return filtered;
}

function _aiStartChatTask(chatId, apiMessages) {
  if (!_aiAssis.Fetch) return false;
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiAssis.tasks[sid]) return false;
  var auth = _aiBuildAuthHeaders();
  if (!auth) {
    var list = _aiAssis.state.messageStore[sid];
    if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
    list.push(_aiBuildAssistantMessage('【系统提示】请先在设置中登录正太账号。', ''));
    _aiTouchChat(sid, '请先登录');
    _aiTouch();
    return false;
  }
  var hasVision = false;
  for (var k = 0; k < apiMessages.length; k++) {
    if (Array.isArray(apiMessages[k].content)) { hasVision = true; break; }
  }
  // 模型固定 flash；思考开关只调思考强度（DashScope 实测：enable_thinking + thinking_budget 生效，
  // reasoning:{enabled} 与 reasoning_effort 均被上游忽略）
  var model = _aiAssis.flashModel;
  var body = { model: model, messages: apiMessages, stream: true };
  _aiApplyThinkingLevel(body);
  _aiApplyShellTools(body);
  if (hasVision) body.max_tokens = 4096;
  var list2 = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list2)) list2 = _aiAssis.state.messageStore[sid] = [];
  var taskId = 't_' + String(Date.now()) + '_' + String(Math.floor(Math.random() * 100000));
  var msgId = 'a_' + taskId;
  list2.push(_aiBuildAssistantMessage('', '', msgId));
  var assistantIndex = list2.length - 1;
  list2[assistantIndex]._thinkingStartedAt = _aiNowSec();
  list2[assistantIndex]._thinkingEndedAt = 0;
  var run = _aiEnsureRun(sid);
  run.running = true;
  run.hasContent = false;
  run.startedAt = _aiNowSec();
  run.endedAt = 0;
  run.taskId = taskId;
  var task = {
    chatId: sid,
    taskId: taskId,
    assistantMsgId: msgId,
    assistantIndex: assistantIndex,
    status: 0,
    buffer: '',
    hasContent: false,
    startedAt: Date.now(),
    handle: null,
    timer: null,
    _searchPending: [],
    _searchRounds: 0,
    _toolCalls: [],
    _toolRounds: 0
  };
  _aiAssis.tasks[sid] = task;
  if (_aiAssis.Fetch.fetchStream) {
    var reqHeaders = Object.assign({ "Content-Type": "application/json" }, auth);
    _aiMcdApply(body, reqHeaders);
    task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
      method: 'POST',
      timeout: 120,
      headers: reqHeaders,
      body: JSON.stringify(body)
    });
    task.timer = setInterval(function () { _aiPollTask(task); }, 100);
    _aiTouch(task.chatId);
    _aiSyncDesktopMessages(_aiAssis.Dbase);
    _aiNotifyStart(task);
    return true;
  }
  body.stream = false;
  var reqHeaders2 = Object.assign({ "Content-Type": "application/json" }, auth);
  _aiMcdApply(body, reqHeaders2);
  _aiAssis.Fetch.fetch(_aiAssis.apiBase + '/chat/completions', {
    method: 'POST',
    timeout: 120,
    headers: reqHeaders2,
    body: JSON.stringify(body)
  }).then(function (res) {
    task.status = res && res.status ? res.status : 0;
    if (res && res.ok) {
      var text = '';
      try { text = res.text ? res.text() : res.body || res._body || ''; } catch (e) { text = ''; }
      try {
        var data = JSON.parse(text);
        if (data.choices && data.choices.length > 0) {
          var message = data.choices[0].message || {};
          var content = _aiNormalizeReasoningText(message.content);
          var reasoning = _aiNormalizeReasoningText(message.reasoning_content || message.reasoning);
          _aiAppendToAssistant(task, content, reasoning);
          if (Array.isArray(message.tool_calls)) {
            for (var tci = 0; tci < message.tool_calls.length; tci++) _aiCollectToolCall(task, message.tool_calls[tci]);
          }
        } else {
          _aiAppendToAssistant(task, '[返回格式异常]', '');
        }
      } catch (e2) {
        _aiAppendToAssistant(task, '[解析失败]', '');
      }
    } else {
      _aiAppendToAssistant(task, '[HTTP ' + String(task.status || (res ? res.status : 0)) + ']', '');
    }
    _aiHandleStreamDone(task);
  }).catch(function (err) {
    _aiAppendToAssistant(task, '[网络错误: ' + _aiSafeStr(err && err.message ? err.message : err) + ']', '');
    _aiFinishTask(task, true, _aiSafeStr(err && err.message ? err.message : err));
  });
  _aiTouch(task.chatId);
  _aiSyncDesktopMessages(_aiAssis.Dbase);
  _aiNotifyStart(task);
  return true;
}

function _aiLocateAssistantMessage(task) {
  var list = _aiAssis.state.messageStore[task.chatId];
  if (!Array.isArray(list)) return null;
  var idx = task.assistantIndex;
  if (typeof idx === 'number' && idx >= 0 && idx < list.length) {
    var m = list[idx];
    if (m && m._id === task.assistantMsgId) return { list: list, index: idx, msg: m };
  }
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i]._id === task.assistantMsgId) {
      task.assistantIndex = i;
      return { list: list, index: i, msg: list[i] };
    }
  }
  return null;
}

// 流式正文/思维链攒批发泡：页面把 messageStore 数组挂成响应式后，msg.content +=
// 每 chunk 一次就是一次整页重渲染（assis 页 ~500 节点）。这里只往 task 的
// 非响应式缓冲里攒，120ms 尾随冲一次进消息体；所有收尾路径（[DONE]/错误/超时/
// 打断/搜索结果回灌/续答换块）进门先 _aiFlushTaskPend，尾巴绝不丢。
var _aiFlushPendMs = 120;
var _aiFlushPendTimer = null;
function _aiFlushAllPend() {
  _aiFlushPendTimer = null;
  for (var sid in _aiAssis.tasks) {
    var task = _aiAssis.tasks[sid];
    if (task) _aiFlushTaskPend(task);
  }
}
function _aiFlushTaskPend(task) {
  if (!task) return;
  var contentDelta = task._pendContent || '';
  var reasoningDelta = task._pendReasoning || '';
  if (!contentDelta && !reasoningDelta) return;
  task._pendContent = '';
  task._pendReasoning = '';
  var loc = _aiLocateAssistantMessage(task);
  if (!loc) return; // 消息已被删/换走：缓冲就地丢弃
  if (reasoningDelta) {
    if (!loc.msg.reasoning) loc.msg.reasoning = '';
    loc.msg.reasoning += reasoningDelta;
  }
  if (contentDelta) {
    if (!loc.msg.content) loc.msg.content = '';
    loc.msg.content += contentDelta;
    _aiPurgeSearchMarkers(task);
  }
  _aiTouch(task.chatId);
}
function _aiAppendToAssistant(task, contentDelta, reasoningDelta) {
  if (!task) return;
  if (contentDelta) {
    task._pendContent = (task._pendContent || '') + contentDelta;
    task.hasContent = true;
  }
  if (reasoningDelta) {
    task._pendReasoning = (task._pendReasoning || '') + reasoningDelta;
    task.hasContent = true;
  }
  if (!task.hasContent) return;
  var run = _aiEnsureRun(task.chatId);
  if (run) run.hasContent = true;
  if (!_aiFlushPendTimer) {
    _aiFlushPendTimer = setTimeout(_aiFlushAllPend, _aiFlushPendMs);
  }
}

function _aiConsumeChunk(task, chunk) {
  if (!chunk) return;
  task.buffer += chunk;
  var lines = task.buffer.split(/\r?\n/);
  task.buffer = lines.pop();
  for (var i = 0; i < lines.length; i++) {
    var line = String(lines[i] || '').trim();
    if (!line) continue;
    if (line.indexOf('data:') === 0) {
      var payload = line.slice(5).trim();
      if (payload === '[DONE]') { _aiHandleStreamDone(task); return; }
      try {
        var data = JSON.parse(payload);
        var parts = _aiExtractDelta(data);
        if (parts.reasoning) _aiAppendToAssistant(task, '', parts.reasoning);
        if (parts.content) _aiAppendToAssistant(task, parts.content, '');
        var choice = data.choices && data.choices[0] ? data.choices[0] : null;
        if (choice && choice.delta && Array.isArray(choice.delta.tool_calls)) {
          for (var ti = 0; ti < choice.delta.tool_calls.length; ti++) _aiCollectToolCall(task, choice.delta.tool_calls[ti]);
        }
      } catch (e) {}
    }
  }
}

// native fetchStream 无总传输超时(CURLOPT_TIMEOUT 未设置)，仅 CONNECTTIMEOUT 120s + LOW_SPEED 300s。
// 服务器连接成功后若静默挂起，30ms 空轮询最长空转 300s。这里加首字节兜底，早于 native 超时结束。
var _aiStreamFirstByteTimeoutMs = 240000;
// idle 兜底：首字节到了之后流也可能中途静默挂死（连接半开、网关卡住），
// hasContent 已 true 时首字节超时不再触发，任务会永久挂、run.running 卡 true。
// 任一进展（poll 到事件/吃到 chunk）刷新 _lastProgressAt，超过窗口强制收尾。
var _aiStreamIdleTimeoutMs = 180000;

function _aiPollTask(task) {
  if (!task || !task.handle) return;
  var nowMs = Date.now();
  if (!task.hasContent && nowMs - task.startedAt > _aiStreamFirstByteTimeoutMs) {
    _aiAppendToAssistant(task, '[响应超时]', '');
    _aiFinishTask(task, true, '响应超时');
    return;
  }
  var lastProgress = task._lastProgressAt || task.startedAt;
  if (nowMs - lastProgress > _aiStreamIdleTimeoutMs) {
    _aiAppendToAssistant(task, '[流式长时间无进展，已停止]', '');
    _aiFinishTask(task, true, '流式无进展');
    return;
  }
  try {
    var events = task.handle.poll();
    if (events && events.length > 0) {
      task._lastProgressAt = Date.now();
      for (var i = 0; i < events.length; i++) {
        var evt = events[i];
        if (evt.type === 'header') {
          task.status = evt.status || 0;
        } else if (evt.type === 'data') {
          _aiConsumeChunk(task, evt.data || '');
        } else if (evt.type === 'error') {
          _aiAppendToAssistant(task, '[错误: ' + _aiSafeStr(evt.data || 'error') + ']', '');
          _aiFinishTask(task, true, _aiSafeStr(evt.data || 'error'));
          return;
        } else if (evt.type === 'done') {
          _aiHandleStreamDone(task);
          return;
        }
      }
    } else if (task.handle.isFinished && task.handle.isFinished()) {
      _aiHandleStreamDone(task);
      return;
    }
  } catch (e2) {
    _aiAppendToAssistant(task, '[错误: ' + _aiSafeStr(e2 && e2.message ? e2.message : e2) + ']', '');
    _aiFinishTask(task, true, _aiSafeStr(e2 && e2.message ? e2.message : e2));
  }
}

function _aiNotifyStart(task) {
  var falcon = _aiTryGetFalcon();
  if (!falcon || typeof falcon.emit !== 'function' || !task) return;
  var idx = _aiFindChatIndex(task.chatId);
  var name = idx >= 0 ? (_aiAssis.state.chatList[idx].name || '对话') : '对话';
  try {
    falcon.emit('show_global_notification_modal', {
      title: 'AI 开始生成',
      desc: name + ' 正在回复中...',
      avatarUrl: 'https://img.icons8.com/color/96/chatgpt.png',
      count: 1,
      route: 'assis',
      _aiChatId: task.chatId,
      replaceExisting: true
    });
  } catch (e) {}
}

function _aiNotifyDone(task, isError, errMsg) {
  var falcon = _aiTryGetFalcon();
  if (!falcon || typeof falcon.emit !== 'function') return;
  var idx = _aiFindChatIndex(task.chatId);
  var name = idx >= 0 ? (_aiAssis.state.chatList[idx].name || '对话') : '对话';
  var loc = _aiLocateAssistantMessage(task);
  var text = '';
  if (loc && loc.msg) text = _aiGetDisplayTextFromContent(loc.msg.content || loc.msg.reasoning || '');
  if (text.length > 40) text = text.slice(0, 40) + '...';
  var title = isError ? 'AI 生成失败' : 'AI 生成完成';
  var desc = name + (text ? (' · ' + text) : '');
  try {
    falcon.emit('show_global_notification_modal', {
      title: title,
      desc: desc,
      avatarUrl: 'https://img.icons8.com/color/96/chatgpt.png',
      count: 1,
      route: 'assis',
      _aiChatId: task.chatId,
      replaceExisting: true
    });
  } catch (e) {}
  if (falcon.toast) {
    try { falcon.toast(isError ? ('生成失败: ' + (errMsg || '')) : '已生成完成'); } catch (e2) {}
  }
}

function _aiFinishTask(task, isError, errMsg) {
  if (!task) return;
  var sid = task.chatId;
  if (_aiAssis.tasks[sid] !== task) return;
  _aiFlushTaskPend(task); // 收尾前冲缓冲：预览文案/完成通知都要看到全文
  if (task.timer) { clearInterval(task.timer); task.timer = null; }
  if (task.handle) { try { task.handle.destroy(); } catch (e) {} task.handle = null; }
  var run = _aiEnsureRun(sid);
  if (run) {
    run.running = false;
    run.endedAt = _aiNowSec();
  }
  var loc = _aiLocateAssistantMessage(task);
  if (loc && loc.msg) {
    if (loc.msg._thinkingStartedAt === undefined || loc.msg._thinkingStartedAt === null) loc.msg._thinkingStartedAt = run && run.startedAt ? run.startedAt : _aiNowSec();
    loc.msg._thinkingEndedAt = _aiNowSec();
    if (task.status >= 400 && !loc.msg.content && !loc.msg.reasoning) loc.msg.content = '[HTTP ' + String(task.status) + ']';
    if (loc.msg.content || loc.msg.reasoning) _aiTouchChat(sid, _aiGetDisplayTextFromContent(loc.msg.content || loc.msg.reasoning));
  }
  delete _aiAssis.tasks[sid];
  _aiTouch(sid);
  _aiSyncDesktopMessages(_aiAssis.Dbase);
  _aiNotifyDone(task, !!isError, errMsg || '');
}

// ============================================================
// [SEARCH] 格式化输出搜索（标记协议，早于原生工具调用接入，保留兼容）
// 模型按 system prompt 约定输出 [SEARCH]关键词[/SEARCH]，
// 前端流式剔除标记、执行 /search/web、把结果回灌给模型续答。
// ============================================================
var _aiSearchApiUrl = 'https://api.loliyc.com/search/web';
var _aiSearchMaxRounds = 2;
var _aiSearchMaxQueryLen = 60;

function _aiPurgeSearchMarkers(task) {
  if (!task) return;
  var loc = _aiLocateAssistantMessage(task);
  if (!loc || !loc.msg || !loc.msg.content) return;
  if (loc.msg.content.indexOf('[SEARCH]') === -1) return;
  var pending = task._searchPending || (task._searchPending = []);
  var content = loc.msg.content;
  var re = /\[SEARCH\]([\s\S]*?)\[\/SEARCH\]/g;
  var cleaned = '';
  var last = 0;
  var m;
  while ((m = re.exec(content)) !== null) {
    var q = String(m[1] || '').replace(/\s+/g, ' ').trim();
    if (q) pending.push(q.slice(0, _aiSearchMaxQueryLen));
    cleaned += content.slice(last, m.index);
    last = m.index + m[0].length;
  }
  cleaned += content.slice(last);
  if (cleaned !== content) {
    loc.msg.content = cleaned;
    _aiTouch(task.chatId);
  }
}

function _aiHandleStreamDone(task) {
  if (!task) return;
  if (_aiAssis.tasks[task.chatId] !== task) return;
  // 防重入：[DONE] 行、native done 事件、isFinished() 可能先后触发多次；
  // 否则第二次调用会在搜索在途时提前 _aiFinishTask 销毁任务，续答永远不会发生
  if (task._streamDoneHandled) return;
  task._streamDoneHandled = true;
  _aiFlushTaskPend(task); // 先冲缓冲再扫 [SEARCH] 标记，否则标记还在缓冲里扫不到
  _aiPurgeSearchMarkers(task);
  var pending = task._searchPending || [];
  var rounds = task._searchRounds || 0;
  if (pending.length > 0 && rounds < _aiSearchMaxRounds) {
    var query = pending.shift();
    task._searchRounds = rounds + 1;
    _aiExecSearch(task, query);
    return;
  }
  // 工具调用轮：上游原生 tool_calls（run_shell），在设备本机执行后回灌续答
  var pendingCalls = [];
  var calls = Array.isArray(task._toolCalls) ? task._toolCalls : [];
  for (var ci = 0; ci < calls.length; ci++) {
    if (calls[ci] && calls[ci].name) pendingCalls.push(calls[ci]);
  }
  task._toolCalls = [];
  if (pendingCalls.length > 0 && _aiShellSwitchOn()) {
    if (task._toolCapped || (task._toolRounds || 0) >= _aiToolMaxRounds()) {
      // 上限不硬停：回灌一条 system 说明本轮不能再调工具，续答不带 tools
      // （模型物理上无法再发起调用），让它基于已有结果把结论说完；
      // _toolCapped 防极端网关仍吐 tool_calls 时无限续答
      if (!task._toolCapped) {
        task._toolCapped = true;
        var capped = _aiBuildToolCappedMessages(task);
        if (capped) { _aiStartResumeStream(task, capped, true); return; }
      }
      _aiFinishTask(task, false, '');
      return;
    }
    task._toolRounds = (task._toolRounds || 0) + 1;
    _aiExecToolCalls(task, pendingCalls);
    return;
  }
  _aiFinishTask(task, false, '');
}

function _aiExecSearch(task, query) {
  if (!task || !_aiAssis.Fetch) {
    _aiFinishTask(task, true, '搜索失败');
    return;
  }
  var placeholder = '\n[正在搜索: ' + query + '...]';
  _aiAppendToAssistant(task, placeholder, '');
  var auth = _aiBuildAuthHeaders();
  // native fetch 的 timeout 参数在个别网络栈下不守约（连接半开时永不 settle），
  // 挂住的是整条任务的收尾（run.running 卡 true）。外层竞速 15s 兜底。
  var req = _aiAssis.Fetch.fetch(_aiSearchApiUrl, {
    method: 'POST',
    timeout: 8,
    headers: Object.assign({ "Content-Type": "application/json" }, auth || {}),
    body: JSON.stringify({ query: query, count: 5 })
  });
  var guard = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 15000); });
  Promise.race([Promise.resolve(req).catch(function () { return null; }), guard]).then(function (res) {
    var resultsText = '';
    if (res && res.ok) {
      var text = '';
      try { text = res.text ? res.text() : res.body || res._body || ''; } catch (e) {}
      try {
        var data = JSON.parse(text);
        if (data && data.code === 1 && data.data && Array.isArray(data.data.results)) {
          resultsText = _aiFormatSearchResults(data.data.results);
        }
      } catch (e2) {}
    }
    _aiApplySearchOutcome(task, query, placeholder, resultsText);
  }).catch(function () {
    _aiApplySearchOutcome(task, query, placeholder, '');
  });
}

function _aiFormatSearchResults(results) {
  var parts = [];
  var n = Math.min(results.length, 5);
  for (var i = 0; i < n; i++) {
    var item = results[i] || {};
    var title = _aiSafeStr(item.title).trim() || '无标题';
    var url = _aiSafeStr(item.url).trim();
    var snip = _aiSafeStr(item.snippet || item.summary || '').trim();
    if (snip.length > 200) snip = snip.slice(0, 200) + '…';
    var line = (i + 1) + '. ' + title;
    if (url) line += '\n   ' + url;
    if (snip) line += '\n   ' + snip;
    parts.push(line);
  }
  return parts.join('\n');
}

function _aiApplySearchOutcome(task, query, placeholder, resultsText) {
  if (!task) return;
  if (_aiAssis.tasks[task.chatId] !== task) return;
  _aiFlushTaskPend(task); // 占位符可能还在缓冲里：先冲进来才能被移除
  var loc = _aiLocateAssistantMessage(task);
  if (loc && loc.msg && loc.msg.content && placeholder) {
    var c = loc.msg.content;
    if (c.indexOf(placeholder) !== -1) {
      // 搜索结果只回灌给模型（_aiBuildSearchResumeMessages 用 resultsText 构造），
      // 不写进消息体展示给用户；拿到结果后直接移除占位符，消息保持正文干净
      c = c.replace(placeholder, function () { return ''; });
      loc.msg.content = c;
      _aiTouch(task.chatId);
    }
  }
  var resume = _aiBuildSearchResumeMessages(task, query, resultsText);
  if (!resume) { _aiFinishTask(task, false, ''); return; }
  _aiStartResumeStream(task, resume);
}

function _aiBuildSearchResumeMessages(task, query, resultsText) {
  if (!task) return null;
  var base = _aiBuildApiMessagesForChat(task.chatId);
  if (!Array.isArray(base) || base.length === 0) return null;
  var api = [];
  for (var i = 0; i < base.length; i++) api.push(base[i]);
  var guide = '这是针对搜索词「' + query + '」的实时搜索结果：\n'
    + (resultsText || '（没有找到相关结果）')
    + '\n\n请基于以上搜索结果直接回答用户的问题，并在回答中适当引用搜索结果。不要再输出[SEARCH]标记。';
  api.push({ role: 'system', content: guide });
  return api;
}

function _aiStartResumeStream(task, apiMessages, noTools) {
  // 无流式通道（非流式兜底路径）无法续答，只能按已有内容收尾（搜索结果不展示给用户）
  if (!task || !_aiAssis.Fetch || typeof _aiAssis.Fetch.fetchStream !== 'function') { _aiFinishTask(task, false, ''); return; }
  _aiFlushTaskPend(task); // 续答前冲缓冲（常规路径 done 已冲过，防御性兜底）
  var auth = _aiBuildAuthHeaders();
  var hasVision = false;
  for (var k = 0; k < apiMessages.length; k++) {
    if (Array.isArray(apiMessages[k].content)) { hasVision = true; break; }
  }
  var model = _aiAssis.flashModel;
  var body = { model: model, messages: apiMessages, stream: true };
  _aiApplyThinkingLevel(body);
  if (!noTools) _aiApplyShellTools(body);
  if (hasVision) body.max_tokens = 4096;
  var resumeHeaders = Object.assign({ "Content-Type": "application/json" }, auth || {});
  _aiMcdApply(body, resumeHeaders);
  task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
    method: 'POST',
    timeout: 120,
    headers: resumeHeaders,
    body: JSON.stringify(body)
  });
  if (!task.timer) {
    task.timer = setInterval(function () { _aiPollTask(task); }, 100);
  }
  task._streamDoneHandled = false;  // 续答流的 done 需要重新允许处理（下一轮搜索/工具/收尾）
  task.startedAt = Date.now();
  task.status = 0;
  task.buffer = '';
  // 续答流重新等待首字节：hasContent 不重置的话 _aiPollTask 的首字节超时
  // （!task.hasContent && ...）对续答永不生效，上游挂起就永久卡 running
  task.hasContent = false;
  task._lastProgressAt = Date.now();
  var run3 = _aiEnsureRun(task.chatId);
  if (run3) run3.hasContent = false;
  _aiTouch(task.chatId);
  _aiSyncDesktopMessages(_aiAssis.Dbase);
}

// ============================================================
// run_shell 本地工具（跟随桌面 sys_adaptation_configs.enableShell 开关）
// 请求侧走 OpenAI tools 原生协议；工具轮按原生结构落库回放：
// assistant.tool_calls + role:'tool'（_cmd 字段仅供页面渲染终端小卡，回传 API 时忽略）
// 请求侧走 OpenAI tools 原生协议下发；上游返回 tool_calls 后在本机执行。
// 执行结果沿用 [SEARCH] 已验证的通道以 system 消息回灌续答
// （网关对 role:'tool' 的转发未经验证，不依赖）。
// ============================================================
var _aiShellToolMaxRounds = 12;
// 生效值：读 state（设置页可改），非法/越界回落默认，1-50 钳位
function _aiToolMaxRounds() {
  var n = Number(_aiAssis.state && _aiAssis.state.toolMaxRounds);
  if (!isFinite(n) || n < 1) return _aiShellToolMaxRounds;
  if (n > 50) return 50;
  return Math.floor(n);
}
var _aiShellOutputMaxLen = 2000;
var _aiShellToolDef = {
  type: 'function',
  function: {
    name: 'run_shell',
    description: '在这台词典笔设备的本地 shell 上执行一条命令并返回输出（普通权限，非交互）。适合查看设备信息、文件、进程等。命令必须能在几秒内自行退出：绝对不要执行 ping（不带 -c）、top、watch、tail -f、交互式或长驻命令。命令必须写成一行，不要换行。',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: '要执行的 shell 命令，例如：ls /sdcard' }
      },
      required: ['command']
    }
  }
};

// read_file / write_file：比 cat/sed 重定向更稳的文件读写通道
// （读带行号便于后续精确引用行号；写走 printf 单引号转义，任意内容安全落盘）
var _aiReadFileToolDef = {
  type: 'function',
  function: {
    name: 'read_file',
    description: '按行读取设备上的文本文件，输出带行号（行号: 内容）。适合查看配置、日志、代码。读大文件用 offset/limit 分段，不要一次读完。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '文件的绝对路径，例如 /userdisk/loli/cfg.json' },
        offset: { type: 'number', description: '起始行号（从 1 开始，默认 1）' },
        limit: { type: 'number', description: '读取行数（默认 120，最大 400）' }
      },
      required: ['path']
    }
  }
};
var _aiWriteFileToolDef = {
  type: 'function',
  function: {
    name: 'write_file',
    description: '把文本内容写入设备上的文件（整文件覆盖）。写之前若不确定原内容，先 read_file 看。仅用于小文本文件（配置、笔记等），不要写二进制。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '目标文件的绝对路径' },
        content: { type: 'string', description: '要写入的完整文本内容（覆盖原文件）' }
      },
      required: ['path', 'content']
    }
  }
};

function _aiShellSwitchOn() {
  var db = _aiAssis.Dbase;
  if (!db || typeof db.read !== 'function') return false;
  try {
    var configs = db.read('sys_adaptation_configs');
    return !!(configs && typeof configs === 'object' && configs.enableShell);
  } catch (e) { return false; }
}

function _aiApplyShellTools(body) {
  if (!body || !_aiShellSwitchOn()) return false;
  body.tools = [_aiShellToolDef, _aiReadFileToolDef, _aiWriteFileToolDef];
  body.tool_choice = 'auto';
  return true;
}

function _aiCollectToolCall(task, tc) {
  if (!task || !tc) return;
  if (!Array.isArray(task._toolCalls)) task._toolCalls = [];
  var idx = typeof tc.index === 'number' ? tc.index : task._toolCalls.length;
  var slot = task._toolCalls[idx];
  if (!slot) slot = task._toolCalls[idx] = { id: '', name: '', args: '' };
  if (tc.id) slot.id = String(tc.id);
  var fn = tc.function || {};
  if (fn.name) slot.name += String(fn.name);
  if (fn.arguments) slot.args += String(fn.arguments);
}

function _aiShellExtractOutput(res) {
  if (res && typeof res === 'object') {
    if (typeof res.output === 'string') return res.output;
    try { return JSON.stringify(res); } catch (e) { return ''; }
  }
  return (res === undefined || res === null) ? '' : String(res);
}

function _aiShellCapOutput(text) {
  var t = _aiSafeStr(text);
  if (t.length > _aiShellOutputMaxLen) t = t.slice(0, _aiShellOutputMaxLen) + '\n…(输出过长，已截断)';
  return t;
}

function _aiResolveShell() {
  if (_aiAssis.Shell && typeof _aiAssis.Shell.exec === 'function') return _aiAssis.Shell;
  try {
    var M = require('bridge');
    var actualM = M && M.default ? M.default : M;
    var S = (actualM && actualM.Shell) || (M && M.Shell);
    if (S && typeof S.exec === 'function') { _aiAssis.Shell = S; return S; }
  } catch (e) {}
  return null;
}

function _aiExecOneShell(cmd, onDone) {
  var shell = _aiResolveShell();
  if (!shell) { onDone('（Shell 模块不可用）'); return; }
  // 原生 execAsync 无超时（popen + 阻塞 fgets，命令不退出就永远挂着），
  // 模型跑 ping/top 这类不自退命令会把整条任务卡死。JS 侧 20s 结算竞速：
  // 超时先给占位结果让任务继续；迟到的 settle 用 settled 标志吞掉。
  // 注意超时后原生线程仍堵在 fgets 里（JS 杀不到），属于可接受残留。
  var settled = false;
  var finish = function (res) {
    if (settled) return;
    settled = true;
    onDone(_aiShellCapOutput(_aiShellExtractOutput(res)));
  };
  var guard = setTimeout(function () {
    if (settled) return;
    settled = true;
    onDone('（命令执行超时：20s 内未结束，已跳过。勿执行 ping/top 等不会自行退出的命令）');
  }, 20000);
  // 优先异步执行（不阻塞 UI 线程）；旧构建无 execAsync 才退同步 exec
  if (typeof shell.execAsync === 'function') {
    try {
      shell.execAsync(cmd).then(function (res) { clearTimeout(guard); finish(res); })
        .catch(function () { clearTimeout(guard); finish(''); });
      return;
    } catch (e) { clearTimeout(guard); /* 落到同步 exec */ }
  }
  clearTimeout(guard);
  var out = '';
  try { out = shell.exec(cmd); } catch (e2) { out = ''; }
  finish(out);
}

// 把一条工具执行结果落进消息库（紧跟在带 tool_calls 的 assistant 消息之后），
// 页面按 role:'tool' 渲染成终端小卡；_cmd 仅用于展示，回传 API 时会被忽略
function _aiPushToolResult(task, toolCallId, output, cmd) {
  var list = _aiAssis.state.messageStore[task.chatId];
  if (!Array.isArray(list)) return;
  list.push({ role: 'tool', tool_call_id: toolCallId, content: output, _cmd: cmd || '' });
  _aiTouch(task.chatId);
}

// 工具轮封口（参考 rccws「正文↔工具」交替节奏）：当前 assistant 块携 tool_calls
// 封存，续答正文落到新条目。渲染顺序即成 正文块 → 终端小卡 → 新正文块，
// 间隙文本不再合并回第一条消息
function _aiSealToolRoundBlock(task) {
  _aiFlushTaskPend(task); // 换块前冲缓冲：旧块的尾巴不能落进新块
  var list = _aiAssis.state.messageStore[task.chatId];
  if (!Array.isArray(list)) return;
  var newId = 'a_' + String(task.taskId || 'x') + '_r' + String(task._toolRounds || 0);
  list.push(_aiBuildAssistantMessage('', '', newId));
  var idx = list.length - 1;
  list[idx]._thinkingStartedAt = _aiNowSec();
  list[idx]._thinkingEndedAt = 0;
  task.assistantMsgId = newId;
  task.assistantIndex = idx;
  // 新块重新等待首字节：typing 指示回到「整理中」，首字节超时兜底对续答流同样生效
  task.hasContent = false;
  var run = _aiEnsureRun(task.chatId);
  if (run) run.hasContent = false;
  _aiTouch(task.chatId);
}

// shell 单引号安全转义：包一对单引号，内容里的 ' 写成 '\'' （POSIX sh 通用）
function _aiShellSq(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

// run_shell 实证坑：模型会把长命令 pretty-print 折行（参数里带真实换行），
// sh -c 逐行执行后行中的 grep/find 被劈成 g/gre 报 not found，整条命令碎掉。
// 无 heredoc（<<）时把所有换行压平成空格——单行命令语义不变；带 heredoc 的
// 多行脚本保留原样（折行问题在描述里已警告模型「命令必须写成一行」）。
function _aiSanitizeShellCmd(cmd) {
  var c = String(cmd || '');
  if (c.indexOf('<<') === -1) c = c.replace(/\s*\r?\n\s*/g, ' ');
  return c.trim();
}

// read_file → awk 取行窗口 + 行号前缀；窗口越界时附总行数提示，模型能继续翻页
function _aiBuildReadFileCmd(args) {
  var path = _aiSafeStr(args && args.path).trim();
  if (!path) return null;
  var start = parseInt(args && args.offset, 10); if (!isFinite(start) || start < 1) start = 1;
  var limit = parseInt(args && args.limit, 10); if (!isFinite(limit) || limit < 1) limit = 120;
  if (limit > 400) limit = 400;
  var end = start + limit - 1;
  return "awk 'NR>=" + start + " && NR<=" + end + " {printf \"%d: %s\\n\", NR, $0} " +
    "END{if (NR>" + end + ") printf \"(共 \" NR \" 行，还剩 \" (NR - " + end + ") \" 行未读，可加大 offset 继续)\\n\"; " +
    "else if (NR==0) printf \"(空文件)\\n\"}' " + _aiShellSq(path) + " 2>&1";
}

// write_file → printf '%s\n' 单引号转义落盘（覆盖写）；任意内容（引号/反斜杠/$）都安全
function _aiBuildWriteFileCmd(args) {
  var path = _aiSafeStr(args && args.path).trim();
  if (!path) return null;
  var content = args && typeof args.content === 'string' ? args.content : _aiSafeStr(args && args.content);
  if (content.length > 8000) content = content.slice(0, 8000);
  return "printf '%s\\n' " + _aiShellSq(content) + " > " + _aiShellSq(path) + " 2>&1 && echo written: " + _aiShellSq(path);
}

function _aiExecToolCalls(task, calls) {
  if (!task || _aiAssis.tasks[task.chatId] !== task) return;
  var loc = _aiLocateAssistantMessage(task);
  if (!loc || !loc.msg) { _aiFinishTask(task, false, ''); return; }
  // 工具执行期让流式看门狗闭嘴：startedAt/_lastProgressAt/hasContent 是校准给
  // 「流」的超时（首字节 240s / idle 180s），工具轮期间没人刷新它们，
  // 模型跑一条稍慢的命令（或多条命令累计）就会被误杀成「响应超时/无进展」，
  // 表现就是「工具卡住直到超时」。这里把三者重置为「刚有进展」，
  // 续答流开始时 _aiStartResumeStream 会重新校准，语义安全。
  task.startedAt = Date.now();
  task._lastProgressAt = Date.now();
  task.hasContent = true;
  // tool_calls 挂到当前 assistant 消息上持久化，之后按 OpenAI 原生格式回放
  var host = loc.msg;
  if (!Array.isArray(host.tool_calls)) host.tool_calls = [];
  var pending = [];
  for (var k = 0; k < calls.length; k++) {
    var call = calls[k] || {};
    var name = _aiSafeStr(call.name);
    if (!name) continue;
    var tcId = _aiSafeStr(call.id) || ('call_' + String(task.taskId || 'x') + '_' + String(k));
    var rawArgs = _aiSafeStr(call.args) || '{}';
    host.tool_calls.push({ id: tcId, type: 'function', function: { name: name, arguments: rawArgs } });
    pending.push({ id: tcId, name: name, args: rawArgs });
  }
  _aiTouch(task.chatId);
  if (pending.length === 0) { _aiFinishTask(task, false, ''); return; }
  var runOne = function (i) {
    if (_aiAssis.tasks[task.chatId] !== task) return; // 已被打断或收尾
    if (i >= pending.length) {
      // 交换已完整落库（assistant.tool_calls + role:'tool'），重建消息即可续流；
      // 续答前封口开新块（仅在有流式通道时——否则新块会是空泡）
      if (_aiAssis.Fetch && typeof _aiAssis.Fetch.fetchStream === 'function') _aiSealToolRoundBlock(task);
      var resume = _aiBuildToolResumeMessages(task);
      if (!resume) { _aiFinishTask(task, false, ''); return; }
      _aiStartResumeStream(task, resume);
      return;
    }
    var item = pending[i];
    if (item.name !== 'run_shell' && item.name !== 'read_file' && item.name !== 'write_file') {
      // 只实现了这三个工具；未知工具给占位结果，避免模型干等
      _aiPushToolResult(task, item.id, '（未知工具：' + item.name + '）', '');
      runOne(i + 1);
      return;
    }
    var cmd = '';
    var args = null;
    try { args = JSON.parse(item.args || '{}'); } catch (e) { args = null; }
    if (item.name === 'run_shell') {
      cmd = _aiSafeStr(args && args.command);
      if (!cmd) cmd = _aiSafeStr(item.args);
      cmd = _aiSanitizeShellCmd(cmd);
      if (cmd.length > 500) cmd = cmd.slice(0, 500);
    } else if (item.name === 'read_file') {
      cmd = _aiBuildReadFileCmd(args);
      if (!cmd) { _aiPushToolResult(task, item.id, '（参数缺少 path）', ''); runOne(i + 1); return; }
    } else { // write_file
      cmd = _aiBuildWriteFileCmd(args);
      if (!cmd) { _aiPushToolResult(task, item.id, '（参数缺少 path）', ''); runOne(i + 1); return; }
    }
    if (!cmd) {
      _aiPushToolResult(task, item.id, '（参数缺少 command）', '');
      runOne(i + 1);
      return;
    }
    // 终端小卡展示：run_shell 显示命令本身；read/write_file 显示友好形式
    var disp = cmd;
    if (item.name === 'read_file') disp = 'read_file ' + _aiSafeStr(args && args.path).trim();
    else if (item.name === 'write_file') disp = 'write_file ' + _aiSafeStr(args && args.path).trim() + '（' + _aiSafeStr(args && args.content).length + ' 字符）';
    _aiExecOneShell(cmd, function (output) {
      if (_aiAssis.tasks[task.chatId] !== task) return; // 等待期间被打断
      task._lastProgressAt = Date.now(); // 多命令轮逐条刷新：累计耗时不会误触 idle 超时
      _aiPushToolResult(task, item.id, output, disp);
      runOne(i + 1);
    });
  };
  runOne(0);
}

function _aiBuildToolResumeMessages(task) {
  if (!task) return null;
  var base = _aiBuildApiMessagesForChat(task.chatId);
  if (!Array.isArray(base) || base.length === 0) return null;
  var api = [];
  for (var i = 0; i < base.length; i++) api.push(base[i]);
  api.push({ role: 'system', content: '以上 run_shell 工具的执行结果已给出。请基于执行结果继续回答用户的问题，不要重复调用相同命令。' });
  return api;
}

// 工具轮到上限后的收尾续答：不带 tools，让模型基于已有结果总结，
// 取代旧版「[终端工具调用已达上限，已停止执行]」的整轮硬停
function _aiBuildToolCappedMessages(task) {
  if (!task) return null;
  var base = _aiBuildApiMessagesForChat(task.chatId);
  if (!Array.isArray(base) || base.length === 0) return null;
  var api = [];
  for (var i = 0; i < base.length; i++) api.push(base[i]);
  api.push({ role: 'system', content: '工具调用轮数已达上限，本轮不能再执行新的命令。请直接基于以上已获得的执行结果总结并完成回答；如仍缺少信息，向用户说明还需要什么。' });
  return api;
}

function _aiStopChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var task = _aiAssis.tasks[sid];
  if (!task) {
    var run = _aiEnsureRun(sid);
    if (run) { run.running = false; run.endedAt = _aiNowSec(); run.taskId = ''; }
    _aiTouch(sid);
    _aiSyncDesktopMessages(_aiAssis.Dbase);
    return;
  }
  if (task.timer) { clearInterval(task.timer); task.timer = null; }
  _aiFlushTaskPend(task); // 用户打断：缓冲尾巴先落进消息再拆任务
  if (task.handle) { try { task.handle.abort(); } catch (e) {} try { task.handle.destroy(); } catch (e2) {} task.handle = null; }
  delete _aiAssis.tasks[sid];
  var run2 = _aiEnsureRun(sid);
  if (run2) { run2.running = false; run2.endedAt = _aiNowSec(); run2.taskId = ''; }
  _aiTouch(sid);
  _aiSyncDesktopMessages(_aiAssis.Dbase);
}

function _aiSend(chatId, text, images) {
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiIsChatRunning(sid)) return false;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  var content = _aiBuildUserContent(text, images);
  list.push({ role: 'user', content: content });
  var displayText = _aiSafeStr(text).trim() || (Array.isArray(images) && images.length > 0 ? '[图片]' : '');
  _aiTouchChat(sid, displayText);
  _aiMaybeRenameChat(sid, displayText);
  var apiMessages = _aiBuildApiMessagesForChat(sid);
  _aiTouch(sid);
  return _aiStartChatTask(sid, apiMessages);
}

function _aiRegenerate(chatId) {
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiIsChatRunning(sid)) return false;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  var lastUser = -1;
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].role === 'user') { lastUser = i; break; }
  }
  if (lastUser < 0) return false;
  _aiAssis.state.messageStore[sid] = list.slice(0, lastUser + 1);
  var apiMessages = _aiBuildApiMessagesForChat(sid);
  _aiTouch(sid);
  return _aiStartChatTask(sid, apiMessages);
}

function _aiSnapshot() {
  _aiEnsureState();
  // 页面绑 messageStore[current]：快照前保当前会话已从分片键加载
  _aiEnsureChatLoaded(_aiAssis.state.currentChatId);
  return _aiAssis.state;
}

export function aiAssisInit(ctx, M, metaOnly) {
  var nextMetaOnly = !!metaOnly;
  if (M) {
    var actualM = M.default ? M.default : M;
    _aiAssis.Fetch = actualM.Fetch || M.Fetch || _aiAssis.Fetch;
    _aiAssis.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || _aiAssis.Dbase;
    _aiAssis.Shell = actualM.Shell || M.Shell || _aiAssis.Shell;
  }
  if (ctx) {
    _aiAssis.Fetch = ctx.Fetch || (ctx.bridge && ctx.bridge.Fetch) || _aiAssis.Fetch;
    _aiAssis.Dbase = ctx.Dbase || ctx.$Dbase || _aiAssis.Dbase;
    _aiAssis.Shell = ctx.shell || ctx.Shell || _aiAssis.Shell;
    if (ctx.fixedApiBase || ctx.apiBase) _aiAssis.apiBase = ctx.fixedApiBase || ctx.apiBase;
    if (ctx.flashModel) _aiAssis.flashModel = ctx.flashModel;
    if (ctx.plusModel) _aiAssis.plusModel = ctx.plusModel;
    if (ctx.storageKey) _aiAssis.storageKey = ctx.storageKey;
    if (ctx.loginSessionKey) _aiAssis.loginSessionKey = ctx.loginSessionKey;
  }
  if (!_aiAssis.inited) {
    _aiAssis.inited = true;
    _aiAssis.metaOnly = nextMetaOnly;
    _aiLoadState();
    if (!_aiAssis.metaOnly) _aiTouch();
  } else {
    if (_aiAssis.metaOnly && !nextMetaOnly) {
      _aiAssis.metaOnly = false;
      _aiLoadState();
      _aiTouch();
    } else {
      _aiEnsureState();
    }
  }
}

export function aiAssisGetState() { return _aiSnapshot(); }
export function aiAssisGetRev() { return _aiAssis.rev; }
export function aiAssisIsChatRunning(chatId) { return _aiIsChatRunning(chatId); }
export function aiAssisHasRunningTasks() {
  try {
    for (var k in _aiAssis.tasks) {
      if (_aiAssis.tasks[k]) return true;
    }
  } catch (e) {}
  return false;
}
export function aiAssisGetChatRun(chatId) {
  var sid = String(chatId || '');
  var run = _aiAssis.state && _aiAssis.state.runs ? _aiAssis.state.runs[sid] : null;
  if (run && run.running) _aiIsChatRunning(sid); // 页面 isLoading 读口：顺手做幽灵 run 自愈
  return run ? JSON.parse(JSON.stringify(run)) : null;
}
// 页面模板热路径用的轻量版：只读 running/startedAt 这类字段，不做深拷贝
// （旧版每条消息每次渲染都 JSON.parse(JSON.stringify(run))，长会话整页重渲染时
// 这一项就是数十次深拷贝）
export function aiAssisPeekChatRun(chatId) {
  var sid = String(chatId || '');
  var run = _aiAssis.state && _aiAssis.state.runs ? _aiAssis.state.runs[sid] : null;
  return run || null;
}
export function aiAssisSubscribe(handler) {
  if (typeof handler !== 'function') return;
  _aiAssis.subscribers.push(handler);
}
export function aiAssisUnsubscribe(handler) {
  if (typeof handler !== 'function') return;
  var next = [];
  for (var i = 0; i < _aiAssis.subscribers.length; i++) {
    if (_aiAssis.subscribers[i] !== handler) next.push(_aiAssis.subscribers[i]);
  }
  _aiAssis.subscribers = next;
}
export function aiAssisCreateChat(skipHistoryInsert) { return _aiCreateNewChat(skipHistoryInsert); }
export function aiAssisSwitchChat(chatId) { _aiSwitchChat(chatId); }
export function aiAssisDeleteChat(chatId) { _aiDeleteChat(chatId); }
export function aiAssisEditMessage(chatId, index, newContent) { _aiEditMessage(chatId, index, newContent); }
export function aiAssisDeleteMessage(chatId, index) { _aiDeleteMessage(chatId, index); }
export function aiAssisSetChatMessages(chatId, messages) {
  var sid = String(chatId || '');
  if (!sid) return;
  if (!Array.isArray(messages)) messages = [];
  _aiAssis.state.messageStore[sid] = JSON.parse(JSON.stringify(messages));
  _aiAssis.chatLoaded[sid] = true;
  var lastMsg = '';
  for (var i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].content) { lastMsg = _aiGetDisplayTextFromContent(messages[i].content); break; }
  }
  _aiTouchChat(sid, lastMsg);
  _aiTouch(sid);
}
export function aiAssisCreateChatWithMessages(messages, name, switchTo) {
  _aiEnsureState();
  if (!Array.isArray(messages)) messages = [];
  var id = String(Date.now()) + '_' + String(++_aiAssis.state.chatCounter);
  var chatName = _aiSafeStr(name || '').trim() || ('新对话 ' + _aiAssis.state.chatCounter);
  var lastPreview = '';
  for (var i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && (messages[i].content || messages[i].reasoning)) {
      lastPreview = _aiGetDisplayTextFromContent(messages[i].content || messages[i].reasoning);
      break;
    }
  }
  if (lastPreview.length > 30) lastPreview = lastPreview.slice(0, 30);
  _aiAssis.state.messageStore[id] = JSON.parse(JSON.stringify(messages));
  _aiAssis.chatLoaded[id] = true;
  _aiAssis.state.chatList.unshift({ id: id, name: chatName, lastMsg: lastPreview, lastTime: _aiNowSec() });
  if (switchTo !== false) _aiAssis.state.currentChatId = id;
  _aiPruneChatHistory();
  _aiTouch(id);
  return id;
}
export function aiAssisSetThinkingEnabled(enabled) { _aiSetThinkingEnabled(enabled); }
export function aiAssisSetThinkingLevel(level) { _aiSetThinkingLevel(level); }
export function aiAssisSetReasoningDisplayEnabled(enabled) { _aiSetReasoningDisplayEnabled(enabled); }
export function aiAssisSetRetention(totalRetention, cotRetention) { _aiSetRetention(totalRetention, cotRetention); }
export function aiAssisSetToolMaxRounds(n) { _aiSetToolMaxRounds(n); }
export function aiAssisSetMcd(enabled, token) { _aiSetMcd(enabled, token); }
export function aiAssisSetCurrentPresetName(name) { _aiSetCurrentPresetName(name); }
export function aiAssisSavePresetFromChat(chatId, index, name) { _aiSavePresetFromChat(chatId, index, name); }
export function aiAssisDeletePresetByIndex(index) { _aiDeletePresetByIndex(index); }
export function aiAssisSend(chatId, text, images) { return _aiSend(chatId, text, images); }
export function aiAssisRegenerate(chatId) { return _aiRegenerate(chatId); }
export function aiAssisStopChat(chatId) { _aiStopChat(chatId); }

// 一次性问答（非流式、不进聊天记录）：供课程表识别等页面级 AI 功能直接调用。
// ctx 可传 { Fetch, Dbase, model }（页面从 bridge require 拿到后注入），
// 缺省回落到 assis 已初始化的上下文。auth 复用正太云登录 cookie。
export function aiAssisOneShot(apiMessages, opts, ctx) {
  opts = opts || {};
  ctx = ctx || {};
  var Fetch = ctx.Fetch || _aiAssis.Fetch;
  var Dbase = ctx.Dbase || _aiAssis.Dbase;
  var apiBase = ctx.apiBase || _aiAssis.apiBase;
  var model = ctx.model || opts.model || _aiAssis.flashModel;
  if (!Fetch) return Promise.resolve({ ok: false, error: 'no_fetch' });
  var cookie = '';
  try {
    var session = Dbase && typeof Dbase.read === 'function' ? Dbase.read(_aiAssis.loginSessionKey) : null;
    if (session && typeof session === 'object' && session.cookie) cookie = String(session.cookie).trim();
  } catch (e) {}
  if (!cookie) return Promise.resolve({ ok: false, error: 'not_logged_in' });
  var body = { model: model, messages: apiMessages, stream: false, max_tokens: opts.maxTokens || 2048 };
  return new Promise(function (resolve) {
    Fetch.fetch(apiBase + '/chat/completions', {
      method: 'POST',
      timeout: opts.timeout || 180,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cookie },
      body: JSON.stringify(body)
    }).then(function (res) {
      try {
        var text = '';
        try {
          if (typeof res.text === 'function') text = res.text();
          else text = res.text || res.body || res._body || res.data || '';
        } catch (eText) {}
        if (typeof text !== 'string') { try { text = JSON.stringify(text); } catch (eStr) { text = ''; } }
        if (!res || !res.ok) {
          // 该网关把 鉴权失败/模型不存在/欠费 全并成 402，必须把 body 里的 message 带出来才能分辨
          var detail = '';
          try {
            var eo = JSON.parse(text);
            detail = (eo.error && (eo.error.message || eo.error.code)) || eo.message || eo.code || '';
          } catch (eParse) { detail = String(text || '').slice(0, 120); }
          return resolve({ ok: false, error: 'http_' + (res && res.status ? res.status : 0), detail: String(detail).slice(0, 160) });
        }
        var data = JSON.parse(text);
        var msg = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message : {};
        var content = msg.content || '';
        if (Array.isArray(content)) {
          var parts = [];
          for (var i = 0; i < content.length; i++) if (content[i] && content[i].text) parts.push(content[i].text);
          content = parts.join('');
        }
        resolve({ ok: true, text: String(content) });
      } catch (e) {
        resolve({ ok: false, error: 'parse' });
      }
    }, function () {
      resolve({ ok: false, error: 'network' });
    }).catch(function () {
      resolve({ ok: false, error: 'network' });
    });
  });
}

export const aiAssisMixin = {
  data: function () {
    return {
      aiAssisRev: 0,
      aiAssisUpdateHandler: null,
      aiAssisPullTimer: null
    };
  },
  beforeDestroy: function () {
    if (this.aiAssisUpdateHandler) {
      try { aiAssisUnsubscribe(this.aiAssisUpdateHandler); } catch (e) {}
      this.aiAssisUpdateHandler = null;
    }
    if (this.aiAssisPullTimer) {
      clearTimeout(this.aiAssisPullTimer);
      this.aiAssisPullTimer = null;
    }
  },
  methods: {
    initAiAssis: function (M) {
      aiAssisInit(this, M);
      var self = this;
      if (!this.aiAssisUpdateHandler) {
        this.aiAssisUpdateHandler = function () {
          try { self.scheduleAiAssisPull(); } catch (e) {}
        };
        try { aiAssisSubscribe(this.aiAssisUpdateHandler); } catch (e2) {}
      }
      this.pullAiAssisState();
    },
    scheduleAiAssisPull: function (immediate) {
      var self = this;
      if (immediate) {
        if (this.aiAssisPullTimer) {
          clearTimeout(this.aiAssisPullTimer);
          this.aiAssisPullTimer = null;
        }
        this.pullAiAssisState();
        return;
      }
      if (this.aiAssisPullTimer) return;
      this.aiAssisPullTimer = setTimeout(function () {
        self.aiAssisPullTimer = null;
        try { self.pullAiAssisState(); } catch (e) {}
      }, 90);
    },
    pullAiAssisState: function () {
      var s = aiAssisGetState();
      if (!s || typeof s !== 'object') return;
      this.aiAssisRev = aiAssisGetRev();
      this.chatList = Array.isArray(s.chatList) ? s.chatList : [];
      this.messageStore = s.messageStore && typeof s.messageStore === 'object' ? s.messageStore : {};
      this.currentChatId = String(s.currentChatId || '');
      this.chatCounter = typeof s.chatCounter === 'number' ? s.chatCounter : 0;
      this.totalRetention = typeof s.totalRetention === 'number' ? s.totalRetention : -1;
      this.cotRetention = typeof s.cotRetention === 'number' ? s.cotRetention : -1;
      this.toolMaxRounds = typeof s.toolMaxRounds === 'number' && s.toolMaxRounds >= 1 ? s.toolMaxRounds : 12;
      this.thinkingEnabled = !!s.thinkingEnabled;
      this.thinkingLevel = (typeof s.thinkingLevel === 'string' && ['off', 'low', 'medium', 'high'].indexOf(s.thinkingLevel) >= 0)
        ? s.thinkingLevel
        : (s.thinkingEnabled ? 'medium' : 'off');
      if (this.reasoningDisplayEnabled !== undefined) this.reasoningDisplayEnabled = s.reasoningDisplayEnabled !== false;
      this.mcdEnabled = !!s.mcdEnabled;
      this.mcdToken = typeof s.mcdToken === 'string' ? s.mcdToken : '';
      this.presets = Array.isArray(s.presets) ? s.presets : [];
      this.currentPresetName = typeof s.currentPresetName === 'string' ? s.currentPresetName : '';
      if (this.currentChatId && this.messageStore[this.currentChatId]) this.messages = this.messageStore[this.currentChatId];
      else this.messages = [];
      var run = aiAssisGetChatRun(this.currentChatId);
      this.isLoading = !!(run && run.running);
      this.streamAssistantIndex = null;
      this.streamBuffer = '';
      this.streamStatus = 0;
    },
    aiCreateNewChat: function (skipHistoryInsert) {
      aiAssisCreateChat(skipHistoryInsert);
      this.pullAiAssisState();
    },
    aiSwitchChat: function (chatId) {
      aiAssisSwitchChat(chatId);
      this.pullAiAssisState();
    },
    aiDeleteChat: function (chatId) {
      aiAssisDeleteChat(chatId);
      this.pullAiAssisState();
    },
    aiSendMessage: function (chatId, text, images) {
      return aiAssisSend(chatId, text, images);
    },
    aiRegenerate: function (chatId) {
      return aiAssisRegenerate(chatId);
    },
    aiStopChat: function (chatId) {
      aiAssisStopChat(chatId);
    }
  }
};
