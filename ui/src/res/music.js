// music.js - 修复跳过歌曲导致封面/歌词错位
import { BILI_API_URL, FANQIE_API_URL, MUSIC_API_URL, wrapSugarFetch } from './base.js';
import { getSongUrlInfo as getNeteaseSongUrlInfo, getLyric as getNeteaseLyric } from './netease.js';

export const musicMixin = {
  data() {
    return {
      baseUrl: MUSIC_API_URL,
      
      playQueue: [], playQueueIdx: -1, playMode: 0, audioVolume: 1.0,
      audioPlaybackRate: 1.0,
      nowPlaying: {},
      audioPlaying: false, audioPaused: false,
      // ★ v1.22.7 页面 own 后台听（bilis pageOwn）的桌面只读镜像
      bgOwnActive: false, bgOwnPlaying: false, bgOwnPaused: false,
      audioPosition: 0, audioDuration: 0, audioInfoTimer: null,
      skipCount: 0, showQueue: false,
      
      parsedLyrics: [],       
      currentLyricIndex: 0,
      _bridgeReady: false,
      _playSeq: 0  // ★ 新增：播放序列号，防止歌词错位
    }
  },
  computed: {
    progressPercent() {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    playModeText() { return ['顺序', '单曲', '随机'][this.playMode]; },
    speedLabel() {
      var r = this.audioPlaybackRate || 1.0;
      var s = r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return s + 'x';
    },
    statusText() {
      if (this.nowPlaying.quality === 'loading') return '正在解析音频...';
      if (this.nowPlaying.quality === 'error') return '播放失败，已跳过';
      if (this.audioPlaying) return '正在播放';
      if (this.audioPaused) return '已暂停';
      return '音乐播放器已就绪';
    },
    statusStyle() {
      if (this.nowPlaying.quality === 'loading') return { color: '#FFB74D' };
      if (this.nowPlaying.quality === 'error') return { color: '#FF6B61' };
      return {};
    },
    lyricTransform() {
      var offset = -(this.currentLyricIndex * 36);
      return { transform: 'translateY(' + offset + 'px)' };
    }
  },
  beforeDestroy() {
    this.stopAudioInfoPolling();
    if (typeof $falcon !== 'undefined') {
      $falcon.off('music_command', this.handleMusicCommand);
    }
  },
  methods: {
    formatMs(ms) {
      if (!ms || ms <= 0) return '00:00';
      var sec = Math.floor(ms / 1000);
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },
    resText(r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    normalizeDurationToMs(duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    getSongDurationMs(song) {
      if (!song) return 0;
      if (song.local_path || song.localPath) {
        var exactMs = Number(song.duration_ms || 0);
        return exactMs > 0 ? exactMs : 0;
      }
      return this.normalizeDurationToMs(song.duration_ms || song.duration);
    },

    // 双后端适配器：优先独立音频引擎（Audio ffmpeg→PCM→ALSA 独立管线），回退 Video bridge 音频。
    // __audioBackend 标记供 startAudioPlayback 决定是否走“先下载再播”防抖链路。
    createMusicAudioAdapter(audio, video) {
      var backend = audio || video;
      if (!backend) return null;
      return {
        __audioBackend: !!audio,
        play: function (url) {
          if (audio && typeof audio.play === 'function') return audio.play(url);
          if (video && typeof video.playAudio === 'function') return video.playAudio(url);
          return false;
        },
        playAudio: function (url, durationMs) {
          if (audio && typeof audio.play === 'function') return audio.play(url, durationMs);
          if (video && typeof video.playAudio === 'function') return video.playAudio(url, durationMs);
          return false;
        },
        pauseAudio: function () {
          if (audio && typeof audio.pause === 'function') return audio.pause();
          if (video && typeof video.pauseAudio === 'function') return video.pauseAudio();
        },
        resumeAudio: function () {
          if (audio && typeof audio.resume === 'function') return audio.resume();
          if (video && typeof video.resumeAudio === 'function') return video.resumeAudio();
        },
        stopAudio: function () {
          if (audio && typeof audio.stop === 'function') return audio.stop();
          if (video && typeof video.stopAudio === 'function') return video.stopAudio();
        },
        seekAudio: function (ms) {
          if (audio && typeof audio.seek === 'function') return audio.seek(ms);
          if (video && typeof video.seekAudio === 'function') return video.seekAudio(ms);
        },
        getAudioInfo: function () {
          if (audio && typeof audio.getState === 'function') return audio.getState();
          if (video && typeof video.getAudioInfo === 'function') return video.getAudioInfo();
          return null;
        },
        isAudioPlaying: function () {
          if (audio && typeof audio.getState === 'function') {
            var state = audio.getState();
            return !!(state && state.playing && !state.paused);
          }
          if (video && typeof video.isAudioPlaying === 'function') return video.isAudioPlaying();
          return false;
        },
        setAudioVolume: function (vol) {
          if (audio && typeof audio.setVolume === 'function') return audio.setVolume(vol);
          if (video && typeof video.setAudioVolume === 'function') return video.setAudioVolume(vol);
        },
        setAudioOutput: function (device) {
          if (audio && typeof audio.setAudioOutput === 'function') return audio.setAudioOutput(device);
          return false;
        },
        listAudioDevices: function () {
          if (audio && typeof audio.listAudioDevices === 'function') return audio.listAudioDevices();
          return [];
        },
        setPlaybackRate: function (rate) {
          if (video && typeof video.setPlaybackRate === 'function') return video.setPlaybackRate(rate);
          return false;
        },
        pollMediaKeys: function () {
          if (video && typeof video.pollMediaKeys === 'function') return video.pollMediaKeys();
          return [];
        }
      };
    },

    // 先下载到本地再播（嵌入式设备防抖动）：Fetch.downloadToFile → 轮询 → Audio.play(本地)
    // 失败自动降级为直连远程 URL。onProgress 可选 (pct) => void
    playWithCache(url, onProgress, onDone) {
      var self = this;
      var audio = this.$videoPlayer;
      if (!audio) return false;
      if (!this.$Fetch || typeof this.$Fetch.downloadToFile !== 'function' || typeof audio.play !== 'function') {
        return false; // 无法缓存，调用方走直连
      }
      var tmpDir = '/tmp/loli/music-tmp';
      var ext = 'mp3';
      try {
        var u = String(url).split('?')[0].split('#')[0];
        var ei = u.lastIndexOf('.');
        if (ei > 0) { var e = u.substring(ei + 1).toLowerCase(); if (e.length >= 2 && e.length <= 5) ext = e; }
      } catch (e) {}
      var tmpFile = tmpDir + '/' + (this.nowPlaying.song_mid || 'tmp') + '.' + ext;
      try {
        var shell = this.$bridge && this.$bridge.Shell;
        if (shell && typeof shell.exec === 'function') shell.exec('mkdir -p "' + tmpDir + '"');
      } catch (e) {}
      if (typeof onProgress === 'function') onProgress(0);
      var handle = this.$Fetch.downloadToFile(url, tmpFile, { timeout: 120 });
      var timer = null;
      var finished = false;
      var finish = function (ok) {
        if (finished) return;
        finished = true;
        if (timer) clearInterval(timer);
        try { handle && handle.destroy(); } catch (e) {}
        if (ok) { audio.play(tmpFile, 0); if (typeof onDone === 'function') onDone(tmpFile); }
        else { audio.play(url, 0); if (typeof onDone === 'function') onDone(url); }
      };
      timer = setInterval(function () {
        try {
          var events = handle.poll ? (handle.poll() || []) : [];
          for (var i = 0; i < events.length; i++) {
            var evt = events[i];
            if (evt.type === 'progress') {
              var pct = evt.total > 0 ? Math.floor(evt.downloaded / evt.total * 100) : null;
              if (typeof onProgress === 'function') onProgress(pct);
            } else if (evt.type === 'done') { finish(true); return; }
            else if (evt.type === 'error') { finish(false); return; }
          }
          if (handle.isFinished && handle.isFinished()) { finish(true); return; }
        } catch (e) { finish(false); }
      }, 500);
      return true;
    },

    initBridge(externalBridge) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_begin');
      try {
        var M = externalBridge;
        if (!M) { try { M = require('bridge'); } catch (e) {} }
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$bridge = actualM;
          this.$Fetch = wrapSugarFetch(actualM.Fetch || actualM);
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
          // 先注册原生 Audio 引擎（ffmpeg→PCM→ALSA 独立管线），Video bridge 兜底
          this.$videoPlayer = this.createMusicAudioAdapter(
            actualM.Audio || M.Audio || null,
            actualM.Video || M.Video || null
          ) || actualM.Video || actualM;
          this._bridgeReady = true;
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_ready', 'hasDbase=' + (!!this.$Dbase));
          if (typeof this.flushDesktopTraceBuffer === 'function') this.flushDesktopTraceBuffer();
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_restoreState_begin');
          this.restoreState();
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_restoreState_end');
        }
      } catch (e) {}
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_finish');
    },

    restoreState() {
      if (!this.$Dbase) return;
      try {
        var queue = this.$Dbase.read('desktop_play_queue');
        if (queue && queue.length) {
          this.playQueue = queue;
        }
        var bgSong = this.$Dbase.read('system_current_song');
        // 哔哩后台听分两家：bilis 页 own 的（pageOwn=1，单视频后台听）引擎不收编——
        // 一旦把 native isAudioPlaying 当成自己的，轮询会检测"播完"然后拿音乐队列切歌，
        // 把 bilis 页的连播劫持掉。合集后台听已改走引擎 play_list（引擎 own），正常收编。
        if (bgSong && bgSong.pageOwn) {
          // ★ v1.22.7：页面 own 的后台听由 bilis 页推进，桌面只做显示镜像；
          //   绝不认领播放（认领会触发播完检测拿音乐队列切歌，劫持 bilis 连播）。
          this.syncPageOwnDisplayState();
          return;
        }
        if (bgSong && bgSong.id) {
          var bgDurationMs = this.getSongDurationMs(bgSong);
          var parts = (bgSong.name || ' - ').split(' - ');
          this.nowPlaying = { 
            ...bgSong,
            song_mid: bgSong.id, title: parts[0] || '', 
            singer_text: parts.slice(1).join(' - ') || '', 
            cover: bgSong.cover, duration: bgDurationMs,
            play_url: bgSong.url, quality: bgSong.quality || 'HQ',
            local_path: bgSong.localPath || '',
            sourceType: bgSong.sourceType || '',
            platform: bgSong.platform || '',
            page_index: Number(bgSong.page_index) || 0,
            is_local: !!bgSong.localPath
          };
          this.audioDuration = bgDurationMs;
          this.playQueueIdx = this.playQueue.findIndex(function(s) { return s.song_mid === bgSong.id; });
          
          if (this.$videoPlayer && this.$videoPlayer.isAudioPlaying()) {
            this.audioPlaying = true; this.audioPaused = false;
            this.startAudioInfoPolling();
          }
        }
      } catch(e) {}
    },

    // ★ v1.22.7 页面 own 后台听的只读显示镜像。
    //   bilis.vue 的单视频后台听 / 引擎不可用兜底会把 desktop_player_state 写成
    //   nowPlaying.pageOwn=1；以前 restoreState 见到 pageOwn 直接 return，桌面迷你
    //   播控永远停在上一首（主人报「回桌面还是以前的内容」）。这里只同步显示字段，
    //   audioPlaying 恒 false——maybeForwardBiliCommand 才能把 HOME 面板的
    //   toggle/next/prev 继续转给 bilis 页；同时停掉引擎自己的轮询，防它把
    //   pageOwn 音频误判成自己的曲目播完而自动切歌。
    syncPageOwnDisplayState() {
      if (!this.$Dbase) return false;
      var st = null;
      try { st = this.$Dbase.read('desktop_player_state'); } catch (e) { return false; }
      var np = st && st.nowPlaying;
      if (!st || !np || !np.pageOwn) {
        if (this.bgOwnActive) {
          this.bgOwnActive = false;
          this.bgOwnPlaying = false;
          this.bgOwnPaused = false;
          if (this.nowPlaying && this.nowPlaying.pageOwn) {
            this.nowPlaying = {};
            this.audioPosition = 0;
            this.audioDuration = 0;
          }
        }
        return false;
      }
      if (this.audioPlaying) {
        this.audioPlaying = false;
        this.audioPaused = false;
        this.stopAudioInfoPolling();
      }
      var dur = this.normalizeDurationToMs(st.duration || np.duration || 0);
      this.bgOwnActive = true;
      this.bgOwnPlaying = !!st.playing;
      this.bgOwnPaused = !!st.paused;
      this.nowPlaying = {
        ...np,
        title: np.title || '',
        singer_text: np.singer_text || '',
        cover: np.cover || '',
        duration: dur
      };
      this.audioDuration = dur;
      var pos = Number(st.position || 0);
      if (pos >= 0) this.audioPosition = pos;
      return true;
    },

    syncStateToDbase() {
      if (!this.$Dbase) return;
      try {
        var sysSong = this.$Dbase.read('system_current_song');
        if (sysSong && sysSong.id && String(sysSong.id) !== String(this.nowPlaying.song_mid)) {
          // 另一处更改了系统当前歌曲，我们应该同步过来，而不是覆盖它
          // 但是如果是我们正在加载新歌（quality === 'loading'），说明是我们发起的切歌，暂不还原
          if (this.nowPlaying.quality !== 'loading') {
            if (typeof this.restoreState === 'function') {
              this.restoreState();
              return; // restoreState 中如果一切正常，后续再同步。为避免循环，这里先 return
            }
          }
        }

        var durationMs = this.normalizeDurationToMs(this.audioDuration);
        var nowPlaying = this.nowPlaying ? {
          ...this.nowPlaying,
          duration: this.normalizeDurationToMs(this.nowPlaying.duration)
        } : this.nowPlaying;
        var newState = {
          playing: this.audioPlaying, paused: this.audioPaused,
          position: this.audioPosition, duration: durationMs,
          mode: this.playMode, volume: this.audioVolume, speed: this.audioPlaybackRate,
          nowPlaying: nowPlaying
        };
        // position 每 500ms 都在变，不能进比较键，否则播放时每 tick 都要落盘一次；
        // 没有消费方读取 position，写入的 newState 仍带着当前值
        var newStateKey = JSON.stringify([
          newState.playing, newState.paused, newState.duration,
          newState.mode, newState.volume, newState.speed, newState.nowPlaying
        ]);
        if (this._lastSavedStateStr === newStateKey) return;
        this._lastSavedStateStr = newStateKey;
        this.$Dbase.write('desktop_player_state', newState);
      } catch(e) {}
    },

    syncQueueToDbase() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write('desktop_play_queue', this.playQueue || []);
      } catch (e) {}
    },

    resetQueueState() {
      this.playQueue = [];
      this.playQueueIdx = -1;
      this.skipCount = 0;
      this.showQueue = false;
      this.nowPlaying = {};
      this.audioPlaying = false;
      this.audioPaused = false;
      this.audioPosition = 0;
      this.audioDuration = 0;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this.stopAudioInfoPolling();
      if (this.$videoPlayer) {
        try { this.$videoPlayer.stopAudio(); } catch (e) {}
      }
      if (this.$Dbase) {
        try { this.$Dbase.write('system_current_song', null); } catch (e) {}
      }
      this.syncQueueToDbase();
      this.syncStateToDbase();
    },

    clearQueue() {
      this.resetQueueState();
    },

    removeQueueItem(index) {
      if (typeof index !== 'number' || index < 0 || index >= this.playQueue.length) return;
      var removingCurrent = index === this.playQueueIdx;
      this.playQueue.splice(index, 1);
      if (!this.playQueue.length) {
        this.resetQueueState();
        return;
      }
      if (index < this.playQueueIdx) {
        this.playQueueIdx--;
      }
      this.syncQueueToDbase();
      if (removingCurrent) {
        if (this.playQueueIdx >= this.playQueue.length) this.playQueueIdx = this.playQueue.length - 1;
        if (this.playQueueIdx < 0) this.playQueueIdx = 0;
        this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      } else {
        this.syncStateToDbase();
      }
    },

    handleMusicCommand(e) {
      var payload = null;
      if (e && e.data && e.data.action) {
        payload = e.data;
      } else if (e && e.action) {
        payload = e;
      }
      if (!payload || !payload.action) return;

      // 哔哩后台听 owns the player：toggle/next/prev 转发给 bilis 页（它轮询消费），
      // 不然引擎会把哔哩音频当自家歌接管（restoreState 已杜绝收编，这里兜命令侧）
      if (this.maybeForwardBiliCommand(payload.action)) return;
      
      if (payload.action === 'play_song') {
        var song = payload.song;
        if (!song) return;
        var idx = this.playQueue.findIndex(function(item) { return item.song_mid === song.song_mid; });
        if (idx === -1) { this.playQueue.push(song); this.playQueueIdx = this.playQueue.length - 1; } 
        else { this.playQueueIdx = idx; }
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.skipCount = 0;
        this.fetchUrlAndPlay(song);
      } 
      else if (payload.action === 'play_list') {
        if (!payload.list || !payload.list.length) return;
        this.playQueue = payload.list; this.playQueueIdx = 0; this.skipCount = 0;
        // ★ 分P/合集建单时页面把「顺序/随机」一并下发，引擎不必再让用户去播控循环切换
        if (payload.mode === 'random') this.playMode = 2;
        else if (payload.mode === 'seq') this.playMode = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.syncStateToDbase();
        this.fetchUrlAndPlay(this.playQueue[0]);
      }
      else if (payload.action === 'play_list_at') {
        if (!payload.list || !payload.list.length) return;
        var startIndex = typeof payload.index === 'number' ? payload.index : 0;
        if (startIndex < 0) startIndex = 0;
        if (startIndex >= payload.list.length) startIndex = payload.list.length - 1;
        this.playQueue = payload.list;
        this.playQueueIdx = startIndex;
        this.skipCount = 0;
        if (payload.mode === 'random') this.playMode = 2;
        else if (payload.mode === 'seq') this.playMode = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.syncStateToDbase();
        this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      }
      else if (payload.action === 'toggle') this.togglePlayPause();
      else if (payload.action === 'next') this.playNext();
      else if (payload.action === 'prev') this.playPrev();
      else if (payload.action === 'toggle_mode') this.togglePlayMode();
      else if (payload.action === 'vol_up') this.volUp();
      else if (payload.action === 'vol_down') this.volDown();
      else if (payload.action === 'cycle_speed') this.cycleSpeed();
      else if (payload.action === 'clear_queue') this.clearQueue();
      else if (payload.action === 'stop_bg') this.stopBgPlayback();
      else if (payload.action === 'remove_queue_item') this.removeQueueItem(payload.index);
    },

    isNeteaseSong(song) {
      return !!(song && (song.sourceType === 'netease' || song.platform === 'netease'));
    },
    isLocalSong(song) {
      return !!(song && (song.local_path || song.localPath));
    },
    isDirectAudioSong(song) {
      return !!(song && (song.play_url || song.audio_url));
    },
    isFanqieAudioSong(song) {
      return !!(song && (song.sourceType === 'fanqie_audio' || song.platform === 'fanqie'));
    },
    // 哔哩后台听（bilis 页 own 的音频）：引擎不接管播放/续播，只把播控命令
    // 转发给 bilis 页消费（它有自己的 URL 解析与连播队列，塞进引擎会重造一套上游层）。
    isBiliVideoSong(song) {
      return !!(song && (song.sourceType === 'bili_video' || song.platform === 'bili'));
    },
    // 停引擎 own 的后台播（哔哩合集后台听退出用）：只停音频清面板，不动音乐队列语义
    stopBgPlayback() {
      try { if (this.$videoPlayer) this.$videoPlayer.stopAudio(); } catch (e) {}
      this.audioPlaying = false; this.audioPaused = false;
      this.audioPosition = 0;
      this.nowPlaying = {};
      this.stopAudioInfoPolling();
      try { this.$Dbase.write('desktop_player_state', null); } catch (e) {}
      try { this.$Dbase.write('system_current_song', null); } catch (e) {}
    },
    forwardBiliBgCommand(action) {
      if (!this.$Dbase) return false;
      try {
        this.$Dbase.write('bili_bg_cmd', { action: String(action || ''), ts: Date.now() });
        return true;
      } catch (e) { return false; }
    },
    maybeForwardBiliCommand(action) {
      // 当前播控状态的主人是不是哔哩后台听：读 desktop_player_state 而不是引擎内存，
      // 宿主重启后引擎内存为空也能正确路由。引擎自己在播（audioPlaying）时不转发。
      if (action !== 'toggle' && action !== 'next' && action !== 'prev') return false;
      if (this.audioPlaying) return false;
      if (!this.$Dbase) return false;
      var st = null;
      try { st = this.$Dbase.read('desktop_player_state'); } catch (e) {}
      if (!st || !(st.nowPlaying && st.nowPlaying.pageOwn)) return false;
      return this.forwardBiliBgCommand(action);
    },

    _writeSystemSong(url) {
      if (!this.$Dbase || !this.nowPlaying) return;
      try {
        this.$Dbase.write('system_current_song', {
          id: this.nowPlaying.song_mid,
          name: this.nowPlaying.title + ' - ' + this.nowPlaying.singer_text,
          cover: this.nowPlaying.cover, url: url || this.nowPlaying.play_url || '', 
          duration: this.normalizeDurationToMs(this.nowPlaying.duration),
          quality: this.nowPlaying.quality,
          localPath: this.nowPlaying.local_path || '',
          sourceType: this.nowPlaying.sourceType || '',
          platform: this.nowPlaying.platform || '',
          page_index: Number(this.nowPlaying.page_index) || 0
        });
      } catch(e) {}
    },

    playLocalSong(song, mySeq) {
      if (!song) return;
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      var localPath = song.local_path || song.localPath || '';
      if (!localPath) return;
      if (song.song_mid) {
        if (this.isNeteaseSong(song)) this.fetchNeteaseLyric(song.song_mid, mySeq);
        else this.fetchLyric(song.song_mid, mySeq);
      } else {
        this.parsedLyrics = [];
        this.currentLyricIndex = 0;
      }
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('local_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '本地音乐',
        singer_text: song.singer_text || '本地文件',
        cover: song.cover || '',
        duration: durationMs,
        quality: 'local',
        play_url: localPath,
        local_path: localPath,
        sourceType: song.sourceType || song.platform || 'local',
        platform: song.platform || song.sourceType || 'local',
        is_local: true
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong(localPath); // ★ 立即写入系统状态，防止被 syncStateToDbase 的定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      this.startAudioPlayback(localPath);
    },

    playDirectAudioSong(song, mySeq) {
      if (!song) return;
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      var url = song.play_url || song.audio_url || '';
      if (!url) return;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('direct_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '音频播放',
        singer_text: song.singer_text || '',
        cover: song.cover || '',
        duration: durationMs,
        quality: song.quality || 'audio',
        play_url: url,
        local_path: '',
        sourceType: song.sourceType || 'direct_audio',
        platform: song.platform || song.sourceType || 'direct_audio',
        is_local: false,
        book_id: song.book_id || '',
        chapter_idx: song.chapter_idx,
        chapter_title: song.chapter_title || ''
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong(url);
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      this.startAudioPlayback(url);
    },

    fetchFanqieAudioAndPlay(song, mySeq) {
      if (!song) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('fanqie_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '听书加载中...',
        singer_text: song.singer_text || '番茄听书',
        cover: song.cover || '',
        duration: durationMs,
        quality: 'loading',
        play_url: '',
        local_path: '',
        sourceType: 'fanqie_audio',
        platform: 'fanqie',
        is_local: false,
        book_id: song.book_id || '',
        chapter_idx: song.chapter_idx,
        chapter_title: song.chapter_title || ''
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong();
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      var self = this;
      var toneId = song.tone_id === undefined || song.tone_id === null ? 0 : song.tone_id;
      var itemId = song.audio_item_id || song.item_id || song.song_mid || '';
      var url = FANQIE_API_URL.replace(/\/+$/, '') + '/api/audio?item_id=' + encodeURIComponent(String(itemId)) + '&tone_id=' + encodeURIComponent(String(toneId));
      // 听书冷章节需现场 TTS（借 39 生成约 15~40s），超时给足；热缓存 1s 内返回
      this.$Fetch.fetch(url, { method: 'GET', timeout: 90 }).then(function(res) {
        if (self._playSeq !== mySeq) return;
        if (!res.ok) return self.doSkip(song);
        var data = JSON.parse(self.resText(res));
        if ((data.code !== 200 && data.code !== 1) || !data.data || !data.data.audio_url) return self.doSkip(song);
        self.nowPlaying.quality = 'audiobook';
        self.nowPlaying.play_url = data.data.audio_url;
        self.skipCount = 0;
        self.startAudioPlayback(data.data.audio_url);
      }).catch(function() {
        if (self._playSeq !== mySeq) return;
        self.doSkip(song);
      });
    },

    fetchUrlAndPlay(song) {
      if (!song) return;
      if (this.isLocalSong(song)) {
        this.playLocalSong(song);
        return;
      }
      if (this.isDirectAudioSong(song)) {
        this.playDirectAudioSong(song);
        return;
      }
      if (this.isFanqieAudioSong(song)) {
        this.fetchFanqieAudioAndPlay(song);
        return;
      }
      if (!song.song_mid) return;
      if (this.isNeteaseSong(song)) {
        this.fetchNeteaseUrlAndPlay(song);
        return;
      }
      if (this.isBiliVideoSong(song)) {
        this.fetchBiliAudioAndPlay(song);
        return;
      }
      if (!this.$Fetch) { 
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return; 
        }
      }

      // ★ 关键修复：递增序列号，标记当前这次播放
      this._playSeq = (this._playSeq || 0) + 1;
      var mySeq = this._playSeq;
      
      this.fetchLyric(song.song_mid, mySeq); 
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid, media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...', singer_text: song.singer_text || '...',
        cover: song.cover, duration: durationMs, quality: 'loading', play_url: ''
      };
      this.audioPosition = 0; this.audioDuration = durationMs;
      this.audioPlaying = false;
      // ★ 立即清空旧歌词，防止显示上一首的歌词
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this._writeSystemSong(); // ★ 立即写入系统状态，防止定时器回滚
      this.syncStateToDbase(); 
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      // ★ 预取命中：上一首在播时已把这首的直链解析好，直接开播，省一次解析往返
      var self = this;
      var cached = this.takeQqUrlCache(song.song_mid);
      if (cached) {
        this.nowPlaying.quality = cached.quality;
        this.nowPlaying.play_url = cached.url;
        this.skipCount = 0;
        this.startAudioPlayback(cached.url);
        return;
      }

      this.fetchQqSongUrl(song).then(function(r) {
        // ★ 检查序列号：如果已经切歌了，丢弃这个过期的回调
        if (self._playSeq !== mySeq) return;
        if (r) {
          self.nowPlaying.quality = r.quality;
          self.nowPlaying.play_url = r.url;
          self.skipCount = 0;
          self.startAudioPlayback(r.url);
        } else { self.playSongFallback(song, 0, mySeq); }
      }).catch(function() {
        if (self._playSeq !== mySeq) return;
        self.playSongFallback(song, 0, mySeq);
      });
    },

    // QQ 音乐直链解析（播放与预取共用）：成功回 {url, quality}，失败回 null
    fetchQqSongUrl(song) {
      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var qualities = creds ? ["F000|flac", "M800|mp3", "M500|mp3", "C400|m4a"] : ["M800|mp3", "M500|mp3", "C400|m4a"];
      var body = { song_mid: song.song_mid, media_mid: song.media_mid || '', qualities: qualities };
      if (creds) Object.assign(body, creds);
      var self = this;
      return this.$Fetch.fetch(this.baseUrl + '/music/song/url/multi', {
        method: 'POST', timeout: 12, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function(res) {
        if (!res.ok) return null;
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.urls) return null;
        var found = data.data.urls.find(function(u) { return u.has_url && u.play_url; });
        if (!found) return null;
        var qMap = { 'F000|flac': 'flac', 'M800|mp3': '320', 'M500|mp3': '128', 'C400|m4a': 'm4a' };
        return { url: found.play_url, quality: qMap[found.quality] || '128' };
      });
    },

    // 预取缓存：QQ 音乐直链有时效，缓存 20 分钟内视为新鲜，取出即作废（一次性）
    isQqUrlCached(mid) {
      var c = (this._qqUrlCache || {})[mid];
      return !!(c && c.url && Date.now() - c.at < 20 * 60 * 1000);
    },
    takeQqUrlCache(mid) {
      if (!this.isQqUrlCached(mid)) return null;
      var c = this._qqUrlCache[mid];
      delete this._qqUrlCache[mid];
      return c;
    },
    // 歌一开播就预解析下一首的直链（随机模式预取随机下一首，与 playNext 同思路）
    qqPrefetchNext() {
      try {
        if (!this.$Fetch || !Array.isArray(this.playQueue) || this.playQueue.length < 2) return;
        var len = this.playQueue.length;
        var idx;
        if (this.playMode === 2) {
          idx = Math.floor(Math.random() * len);
          if (idx === this.playQueueIdx) idx = (this.playQueueIdx + 1) % len;
        } else idx = (this.playQueueIdx + 1) % len;
        var song = this.playQueue[idx];
        // 只预取 QQ 音乐源（本地/直链/番茄/网易云走各自通道，无需预解析）
        if (!song || !song.song_mid || this.isLocalSong(song) || this.isDirectAudioSong(song) ||
            this.isFanqieAudioSong(song) || this.isNeteaseSong(song)) return;
        if (this.isQqUrlCached(song.song_mid)) return;
        this._qqPrefetching = this._qqPrefetching || {};
        if (this._qqPrefetching[song.song_mid]) return; // 在途去重
        var self = this;
        this._qqPrefetching[song.song_mid] = true;
        this.fetchQqSongUrl(song).then(function(r) {
          delete self._qqPrefetching[song.song_mid];
          if (r) {
            self._qqUrlCache = self._qqUrlCache || {};
            self._qqUrlCache[song.song_mid] = { url: r.url, quality: r.quality, at: Date.now() };
          }
        }).catch(function() { delete self._qqPrefetching[song.song_mid]; });
      } catch (e) {}
    },

    async fetchNeteaseUrlAndPlay(song, mySeq) {
      if (!song || !song.song_mid) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }

      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }

      this.fetchNeteaseLyric(song.song_mid, mySeq);
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...',
        singer_text: song.singer_text || '...',
        cover: song.cover,
        duration: durationMs,
        quality: 'loading',
        play_url: '',
        sourceType: 'netease',
        platform: 'netease'
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this._writeSystemSong(); // ★ 立即写入系统状态，防止定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      try {
        var preferredQuality = 5;
        if (this.$Dbase) {
          try {
            var q = this.$Dbase.read('wyyyy_netease_quality');
            if (typeof q === 'number') preferredQuality = q;
          } catch (e) {}
        }
        var info = await getNeteaseSongUrlInfo(this.$Fetch, this.$Dbase, song.song_mid, preferredQuality);
        if (this._playSeq !== mySeq) return;
        if (info && info.url) {
          this.nowPlaying.quality = info.quality || 'lossless';
          this.nowPlaying.play_url = info.url;
          this.skipCount = 0;
          this.startAudioPlayback(info.url);
          return;
        }
      } catch (e) {}
      if (this._playSeq !== mySeq) return;
      this.doSkip(song);
    },

    playSongFallback(song, levelIdx, mySeq) {
      // ★ 检查序列号
      if (mySeq !== undefined && this._playSeq !== mySeq) return;
      
      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var levels = creds ? ['flac', '320', '128', 'm4a'] : ['320', '128', 'm4a'];
      if (levelIdx >= levels.length) return this.doSkip(song); 
      var q = levels[levelIdx];
      var body = { song_mid: song.song_mid, media_mid: song.media_mid || '', quality: q };
      if (creds) Object.assign(body, creds);
      var self = this;
      var currentSeq = this._playSeq;
      this.$Fetch.fetch(this.baseUrl + '/music/song/url', {
        method: 'POST', timeout: 10, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function(res) {
        if (self._playSeq !== currentSeq) return;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.has_url && data.data.play_url) {
            self.nowPlaying.quality = q; self.nowPlaying.play_url = data.data.play_url;
            self.skipCount = 0; 
            self.startAudioPlayback(data.data.play_url); return;
          }
        }
        self.playSongFallback(song, levelIdx + 1, currentSeq);
      }).catch(function() { 
        if (self._playSeq !== currentSeq) return;
        self.playSongFallback(song, levelIdx + 1, currentSeq); 
      });
    },

    // ★ 哔哩合集后台听（2026-11-04）：引擎 own 的 bili 视频→音频连播。
    //   与 bilis 页 own 的单视频后台听（pageOwn=1，命令仍转发）互不影响。
    // ★ v1.21.78 对齐 bilis.vue collectPlayableUrls(payload, true)：音频字段优先 +
    //   dash.audio/video 的 base/backup、durl.url/backup_url、urls[] 条目全收。
    //   旧版漏 backup_url 数组，直链 403 时没有退路。
    collectBiliUrls(payload) {
      if (!payload || typeof payload !== 'object') return [];
      var urls = [];
      var push = function (u) {
        if (!u || typeof u !== 'string' || !u.length) return;
        if (Array.isArray(u)) { for (var q = 0; q < u.length; q++) push(u[q]); return; }
        if (u.indexOf('//') === 0) u = 'https:' + u;
        if (urls.indexOf(u) === -1) urls.push(u);
      };
      [payload.audio_url, payload.audio_play_url, payload.direct_audio_url,
        payload.original_audio_url, payload.background_audio_url,
        payload.download_url, payload.direct_url, payload.original_url,
        payload.url, payload.play_url].forEach(push);
      var lists = [payload.durl, payload.urls];
      for (var i = 0; i < lists.length; i++) {
        if (!Array.isArray(lists[i])) continue;
        for (var j = 0; j < lists[i].length; j++) {
          var it = lists[i][j] || {};
          push(it.url); push(it.backup_url || it.backupUrl);
          push(it.audio_url || it.audio_play_url); push(it.download_url);
          push(it.direct_url); push(it.original_url); push(it.play_url);
        }
      }
      if (payload.dash && typeof payload.dash === 'object') {
        var groups = [payload.dash.audio, payload.dash.video];
        for (var g = 0; g < groups.length; g++) {
          if (!Array.isArray(groups[g])) continue;
          for (var k = 0; k < groups[g].length; k++) {
            var d = groups[g][k] || {};
            push(d.base_url || d.baseUrl || d.url);
            push(d.backup_url || d.backupUrl);
          }
        }
      }
      return urls;
    },
    // ★ v1.21.78 B 站 CDN 要 Referer/UA，原生直连 m4s 会被 403（表现为「有进度无声音」）。
    //   与 bilis.buildBiliAudioProxyUrl 同款：native getAudioProxyUrl 代理优先，裸链兜底。
    getBiliAudioProxyUrl(url) {
      if (!url || typeof url !== 'string') return '';
      try {
        var M = this.$bridge;
        if (!M) { try { M = require('bridge'); } catch (e) {} }
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (!M) return '';
        var actual = M.default ? M.default : M;
        var mods = [];
        if (this.$bridge && this.$bridge.Shell) mods.push(this.$bridge.Shell);
        if (actual.Shell) mods.push(actual.Shell);
        if (actual.Video) mods.push(actual.Video);
        for (var i = 0; i < mods.length; i++) {
          if (mods[i] && typeof mods[i].getAudioProxyUrl === 'function') {
            return mods[i].getAudioProxyUrl(
              url,
              'https://www.bilibili.com',
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
              'https://www.bilibili.com'
            ) || '';
          }
        }
      } catch (e) {}
      return '';
    },
    fetchBiliAudioAndPlay(song) {
      if (!song || !song.bvid) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { ...song, quality: 'error' };
          this.syncStateToDbase();
          return;
        }
      }
      this._playSeq = (this._playSeq || 0) + 1;
      var mySeq = this._playSeq;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        ...song, title: song.title || '加载中...', quality: 'loading', play_url: ''
      };
      this.audioPosition = 0; this.audioDuration = durationMs;
      this.audioPlaying = false;
      this.parsedLyrics = []; this.currentLyricIndex = 0;
      this._writeSystemSong();
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      var self = this;
      this.$Fetch.fetch(BILI_API_URL + '/bili/video/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bvid: song.bvid, page_index: Number(song.page_index) || 0, force_quality: 16 })
      }).then(function (res) {
        if (self._playSeq !== mySeq) return;
        if (!res.ok) { self.nowPlaying.quality = 'error'; self.syncStateToDbase(); return; }
        var data = null;
        try { data = JSON.parse(self.resText ? self.resText(res) : res.text()); } catch (e) {}
        if (data && data.code !== 1) { self.nowPlaying.quality = 'error'; self.syncStateToDbase(); return; }
        // ★ v1.22.6 总时长：v2 线路给 timelength(ms)，官方线路 /bili/video/url 给的是
        //   length(ms)（真机实测 212394≈3'32"）——之前只读 timelength，官方线路恒 0，
        //   面板 00:00 只能等原生 ffprobe 兜底（还要几秒）。这里把常见字段全覆盖。
        var dInfo = data && data.data ? data.data : null;
        var tl = dInfo ? (Number(dInfo.timelength) || Number(dInfo.length)
                          || Number(dInfo.duration_ms) || 0) : 0;
        if (!tl && dInfo) {
          var dSec = Number(dInfo.duration) || 0;
          if (dSec > 0) tl = dSec < 3600 ? dSec * 1000 : dSec;
        }
        if (tl > 0) {
          self.nowPlaying.duration = tl;
          self.audioDuration = tl;
        }
        var urls = (data && data.data) ? self.collectBiliUrls(data.data) : [];
        if (!urls.length) { self.nowPlaying.quality = 'error'; self.syncStateToDbase(); return; }
        self.nowPlaying.quality = 'video-audio';
        self.skipCount = 0;
        // bilis.buildBackgroundAudioCandidates 同款：每个直链先造代理版，代理优先、裸链兜底
        var candidates = [];
        for (var ci = 0; ci < urls.length; ci++) {
          var proxied = self.getBiliAudioProxyUrl(urls[ci]);
          if (proxied && candidates.indexOf(proxied) === -1) candidates.push(proxied);
          if (candidates.indexOf(urls[ci]) === -1) candidates.push(urls[ci]);
        }
        self._playUrlCandidates = candidates.slice(1);
        self._playUrlIdx = 0;
        self.startAudioPlayback(candidates[0]);
      }).catch(function () {
        if (self._playSeq !== mySeq) return;
        self.nowPlaying.quality = 'error'; self.syncStateToDbase();
      });
    },
    doSkip(song) {
      this.skipCount++;
      if (this.skipCount >= this.playQueue.length) {
        this.nowPlaying.quality = 'error'; this.skipCount = 0; this.syncStateToDbase(); return;
      }
      // ★ 不设置 nowPlaying.quality = 'error'，直接跳下一首
      // 这样 nowPlaying 的封面/标题会被下一首的 fetchUrlAndPlay 正确覆盖
      var self = this;
      setTimeout(function() { self.handleAutoNext(); }, 300);
    },

    startAudioPlayback(url) {
      if (!this.$videoPlayer) {
        if (this.$bridge && this.$bridge.Video) this.$videoPlayer = this.$bridge.Video;
        if (!this.$videoPlayer) return;
      }
      var durationMs = this.normalizeDurationToMs(this.nowPlaying.duration);
      if (durationMs > 0) this.nowPlaying.duration = durationMs;
      var self = this;
      var markPlayed = function (playedUrl) {
        self._btDropHandled = false;   // ★ 蓝牙热插拔：新曲目重置 bt_drop 消费标记
        self.audioPlaying = true; self.audioPaused = false;
        self.audioPosition = 0; self.audioDuration = durationMs || self.nowPlaying.duration || 0;
        if (self.$Dbase) {
          try {
            self.$Dbase.write('system_current_song', {
              id: self.nowPlaying.song_mid,
              name: self.nowPlaying.title + ' - ' + self.nowPlaying.singer_text,
              cover: self.nowPlaying.cover, url: playedUrl, duration: self.normalizeDurationToMs(self.nowPlaying.duration),
              quality: self.nowPlaying.quality,
              localPath: self.nowPlaying.local_path || '',
              sourceType: self.nowPlaying.sourceType || '',
              platform: self.nowPlaying.platform || ''
            });
          } catch(e) {}
        }
        self.startAudioInfoPolling();
        self.qqPrefetchNext(); // ★ 趁本首在播，预解析下一首的直链
      };
      // 独立音频引擎 + 远程 URL：先下载到 /tmp 再播，防 CDN 直连卡顿/爆音；失败自动降级直连
      var isRemote = /^https?:\/\//i.test(String(url || ''));
      if (isRemote && this.$videoPlayer && this.$videoPlayer.__audioBackend && this.$Fetch &&
          typeof this.$Fetch.downloadToFile === 'function') {
        if (this.playWithCache(url, null, markPlayed)) return;
      }
      var ok = false;
      try { ok = !!this.$videoPlayer.playAudio(url, durationMs); } catch (e0) { ok = false; }
      if (!ok && this._playUrlCandidates && this._playUrlCandidates.length) {
        // ★ v1.21.78 播失败逐个退候选（bilis.startBackgroundAudioPlayback 同款）
        while (!ok && this._playUrlCandidates.length) {
          url = this._playUrlCandidates.shift();
          this._playUrlIdx = (this._playUrlIdx || 0) + 1;
          try { if (this.$videoPlayer.stopAudio) this.$videoPlayer.stopAudio(); } catch (e1) {}
          try { ok = !!this.$videoPlayer.playAudio(url, durationMs); } catch (e2) { ok = false; }
        }
      }
      if (!ok) { this.nowPlaying.quality = 'error'; this.syncStateToDbase(); return; }
      markPlayed(url);
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      this._earlyDeadTicks = 0;   // ★ v1.21.79 早夭自愈：起播即死（子进程秒退）计数
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;

        // ── 蓝牙耳机 / 线控 媒体按键消费 ──
        try {
          var keys = self.$videoPlayer.pollMediaKeys();
          if (keys && keys.length) {
            for (var ki = 0; ki < keys.length; ki++) {
              var act = keys[ki].action;
              // 耳机按键与播控同源同语义：哔哩后台听 owns 时同样只转发不接管
              if (self.maybeForwardBiliCommand(act)) continue;
              if (act === 'toggle') self.togglePlayPause();
              else if (act === 'next') self.playNext();
              else if (act === 'prev') self.playPrev();
            }
          }
        } catch (e) {}

        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        // ★ 蓝牙热插拔：native 检测蓝牙断开把异常退出记 end_reason='bt_drop'（已自动
        //   暂停保位置）——置暂停态等用户继续，绝不能走下方自动下一首（那是给自然
        //   播完的；蓝牙断开当 EOF 处理会连跳整张歌单）。
        if (info && info.end_reason === 'bt_drop' && !self._btDropHandled) {
          self._btDropHandled = true;
          self.audioPaused = true; self.audioPlaying = false; lastPlayingState = false;
        }
        if (info) {
          self.audioPosition = info.position || 0;
          if (info.duration && info.duration > 0) {
            self.audioDuration = self.normalizeDurationToMs(info.duration);
            // ★ v1.22.6 原生探测回填的时长同步进 nowPlaying，播控面板/桌面状态才不会
            //   出现「总时长已经拿到但 nowPlaying.duration 仍 0」。
            if (!self.normalizeDurationToMs(self.nowPlaying && self.nowPlaying.duration)) {
              self.nowPlaying.duration = self.audioDuration;
            }
          }
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0) {
            var idx = -1;
            for (var li = 0; li < self.parsedLyrics.length; li++) {
              if (self.parsedLyrics[li].time > self.audioPosition) { idx = li - 1; break; }
            }
            if (idx === -1) idx = self.parsedLyrics.length - 1;
            if (idx < 0) idx = 0;
            self.currentLyricIndex = idx;
          }
        }
        if (isPlaying) {
          self.audioPlaying = true; self.audioPaused = false;
          self._earlyDeadTicks = 0;
          if (self.audioPosition > 0) lastPosition = self.audioPosition;
          lastPlayingState = true;
        } else {
          // ★ v1.21.79 早夭自愈：真机实锤（DictPen log 13:46）——子进程起播 ~0.5s 即死时
          //   下方三个 shouldAutoNext 条件全失配（pos=507>500 / duration 未知 / lastPosition<10000），
          //   引擎永远卡「以为在播」的静音态。非暂停 + 位置从未起来，连 12 拍（6s）判死切下一首。
          if (!self.audioPaused && self.audioPosition < 3000 && lastPosition < 3000) {
            self._earlyDeadTicks = (self._earlyDeadTicks || 0) + 1;
            if (self._earlyDeadTicks >= 12) {
              self._earlyDeadTicks = 0;
              self.stopAudioInfoPolling(); self.handleAutoNext();
              return;
            }
          } else {
            self._earlyDeadTicks = 0;
          }
          if (!self.audioPaused && (self.audioPlaying || lastPlayingState)) {
            var shouldAutoNext = false;
            if (self.audioPosition <= 500 && lastPosition > 3000) shouldAutoNext = true;
            if (self.audioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.normalizeDurationToMs(self.audioDuration);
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

    stopAudioInfoPolling() {
      if (this.audioInfoTimer) { clearInterval(this.audioInfoTimer); this.audioInfoTimer = null; }
    },

    togglePlayPause() {
      // ★ v1.22.7 pageOwn 后台听的播控归 bilis 页：这里只转发命令，不能起引擎播放
      if (this.bgOwnActive) { this.handleMusicCommand({ action: 'toggle' }); return; }
      if (!this.$videoPlayer) return;
      if (this.audioPaused) {
        this.$videoPlayer.resumeAudio(); this.audioPaused = false; this.audioPlaying = true;
        this.startAudioInfoPolling();
      } else if (this.audioPlaying) {
        this.$videoPlayer.pauseAudio(); this.audioPaused = true; this.audioPlaying = false;
        this.syncStateToDbase();
      } else if (this.nowPlaying.play_url) {
        this.startAudioPlayback(this.nowPlaying.play_url);
      }
    },
    randomQueueIndex() {
      var len = this.playQueue.length;
      if (len <= 1) return 0;
      var idx = Math.floor(Math.random() * len);
      if (idx === this.playQueueIdx) idx = (this.playQueueIdx + 1) % len;
      return idx;
    },
    playPrev() {
      if (!this.playQueue.length) return; this.skipCount = 0;
      if (this.playMode === 2) this.playQueueIdx = this.randomQueueIndex();
      else this.playQueueIdx = (this.playQueueIdx - 1 + this.playQueue.length) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    playNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 2) this.playQueueIdx = this.randomQueueIndex();
      else this.playQueueIdx = (this.playQueueIdx + 1) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    handleAutoNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 1) this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      else this.playNext();
    },
    jumpToQueue(idx) {
      this.playQueueIdx = idx; this.skipCount = 0;
      this.fetchUrlAndPlay(this.playQueue[idx]);
    },
    togglePlayMode() { this.playMode = (this.playMode + 1) % 3; this.syncStateToDbase(); },
    volUp() { 
      this.audioVolume = Math.min(2.0, this.audioVolume + 0.1); 
      if (this.$videoPlayer) this.$videoPlayer.setAudioVolume(this.audioVolume); 
      this.syncStateToDbase();
    },
    volDown() {
      this.audioVolume = Math.max(0.0, this.audioVolume - 0.1);
      if (this.$videoPlayer) this.$videoPlayer.setAudioVolume(this.audioVolume);
      this.syncStateToDbase();
    },
    cycleSpeed() {
      var speeds = [1.0, 1.25, 1.5, 2.0, 0.75];
      var idx = speeds.indexOf(this.audioPlaybackRate);
      var next = speeds[(idx + 1) % speeds.length];
      this.audioPlaybackRate = next;
      if (this.$videoPlayer) this.$videoPlayer.setPlaybackRate(next);
      this.syncStateToDbase();
    },

    // ★ 修复：歌词请求带序列号，回调时校验
    fetchLyric(song_mid, seq) {
      this.parsedLyrics = []; 
      this.currentLyricIndex = 0;
      if (!this.$Fetch || !song_mid) return;
      var self = this;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      var currentSong = this.nowPlaying || {};
      if (currentSong.sourceType === 'netease' || currentSong.platform === 'netease') {
        getNeteaseLyric(this.$Fetch, this.$Dbase, song_mid).then(function(lyric) {
          if (self._playSeq !== mySeq) return;
          if (lyric) self.parseLrc(lyric);
        }).catch(function() {});
        return;
      }
      this.$Fetch.fetch(this.baseUrl + '/music/lyric/' + song_mid, { method: 'GET', timeout: 5 })
        .then(function(res) {
          // ★ 核心：如果已经切歌了，丢弃这个过期的歌词
          if (self._playSeq !== mySeq) return;
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data && data.data.lyric) {
              self.parseLrc(data.data.lyric);
            }
          }
        }).catch(function() {});
    },

    async fetchNeteaseLyric(song_mid, seq) {
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      if (!song_mid) return;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      try {
        var lyric = await getNeteaseLyric(this.$Fetch, this.$Dbase, song_mid);
        if (this._playSeq !== mySeq) return;
        if (lyric) {
          this.parseLrc(lyric);
        }
      } catch (e) {}
    },

    parseLrc(lrcStr) {
      try {
        if (lrcStr.indexOf('[') === -1 && lrcStr.length > 50) {
          lrcStr = decodeURIComponent(escape(atob(lrcStr)));
        }
      } catch(e) {}
      var lines = lrcStr.split('\n'); 
      var result = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (/^\[(?:ti|ar|al|by|offset|id|hash):/i.test(line.trim())) continue;
        var regex = /\[(\d{2,}):(\d{2})(?:\.(\d{1,3}))?\]/g;
        var match; 
        var times = [];
        while ((match = regex.exec(line)) !== null) {
          var m = parseInt(match[1]); 
          var s = parseInt(match[2]);
          var msStr = match[3] ? match[3] : '0';
          msStr = (msStr + '000').substring(0, 3);
          times.push(m * 60000 + s * 1000 + parseInt(msStr));
        }
        var text = line.replace(/\[\d{2,}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
        if (times.length > 0) {
          for (var t = 0; t < times.length; t++) {
            result.push({ time: times[t], text: text || '♪' });
          }
        }
      }
      result.sort(function(a, b) { return a.time - b.time; });
      this.parsedLyrics = result;
    }
  }
}
