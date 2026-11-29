// playlist.js - 本地歌单引擎
// 能力：自建/管理歌单（在线歌曲 + 本地文件 + bili 下载视频混合）、本地文件夹扫描、
//       将 bili 本地下载导入歌单、整单播放（复用 musicMixin 的 music_command 协议）
// 数据 key（Dbase 持久化）：
//   desktop_playlists     -> [{ id, name, cover, createdAt, updatedAt, songs: [song...] }]
//   desktop_music_folders -> [{ path, name, scannedAt }]
// 歌曲条目与 musicMixin playQueue 元素同构，可直接被 fetchUrlAndPlay 分发：
//   在线: { song_mid, title, singer_text, cover, duration_ms, sourceType, platform }
//   本地: { song_mid, title, singer_text, cover, duration_ms, local_path, is_local, file_ext, sourceType }
//   bili: { song_mid: bvid, title, singer_text: author, cover, local_path: videoFile,
//           sourceType: 'bili_video', platform: 'bili', is_local: true }
// 兼容 desktop.vue（$Dbase/$videoPlayer）与 music.vue / bilis.vue（Dbase/Shell）两套 bridge 命名。

export const playlistMixin = {
  data() {
    return {
      playlists: [],
      musicFolders: [],
      playlistScanning: false
    };
  },
  methods: {
    _playlistStore() {
      return this.$Dbase || this.Dbase || null;
    },
    _playlistShell() {
      return this.Shell || this.shell || null;
    },

    // ===== 歌单 CRUD =====
    loadPlaylists() {
      var db = this._playlistStore();
      if (!db) return;
      try {
        var list = db.read('desktop_playlists');
        this.playlists = Array.isArray(list) ? list : [];
      } catch (e) {
        this.playlists = [];
      }
    },
    savePlaylists() {
      var db = this._playlistStore();
      if (!db) return;
      try { db.write('desktop_playlists', this.playlists || []); } catch (e) {}
    },
    createPlaylist(name) {
      var id = 'pl_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
      var pl = {
        id: id,
        name: name || '新建歌单',
        cover: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        songs: []
      };
      this.playlists.unshift(pl);
      this.savePlaylists();
      return id;
    },
    playlistById(plId) {
      if (!plId) return null;
      for (var i = 0; i < this.playlists.length; i++) {
        if (this.playlists[i] && this.playlists[i].id === plId) return this.playlists[i];
      }
      return null;
    },
    renamePlaylist(plId, name) {
      var pl = this.playlistById(plId);
      if (!pl) return;
      pl.name = String(name || '未命名歌单').slice(0, 40);
      pl.updatedAt = Date.now();
      this.savePlaylists();
    },
    deletePlaylist(plId) {
      for (var i = 0; i < this.playlists.length; i++) {
        if (this.playlists[i] && this.playlists[i].id === plId) {
          this.playlists.splice(i, 1);
          this.savePlaylists();
          return;
        }
      }
    },
    totalPlaylistSongs(pl) {
      return pl && Array.isArray(pl.songs) ? pl.songs.length : 0;
    },

    // ===== 歌单歌曲管理 =====
    songKey(song) {
      if (!song) return '';
      if (song.local_path || song.localPath) return 'local:' + (song.local_path || song.localPath);
      return 'online:' + (song.song_mid || '');
    },
    // 返回实际新增数量；重复条目自动跳过（同一本地路径或同一 song_mid）
    addSongsToPlaylist(plId, songs) {
      var pl = this.playlistById(plId);
      if (!pl || !Array.isArray(songs) || !songs.length) return 0;
      if (!Array.isArray(pl.songs)) pl.songs = [];
      var existing = {};
      for (var i = 0; i < pl.songs.length; i++) {
        var k = this.songKey(pl.songs[i]);
        if (k) existing[k] = true;
      }
      var added = 0;
      for (var j = 0; j < songs.length; j++) {
        var key = this.songKey(songs[j]);
        if (key && existing[key]) continue;
        pl.songs.push(songs[j]);
        if (key) existing[key] = true;
        added++;
      }
      pl.updatedAt = Date.now();
      this.savePlaylists();
      return added;
    },
    removeSongFromPlaylist(plId, index) {
      var pl = this.playlistById(plId);
      if (!pl || !Array.isArray(pl.songs) || typeof index !== 'number') return;
      if (index < 0 || index >= pl.songs.length) return;
      pl.songs.splice(index, 1);
      pl.updatedAt = Date.now();
      this.savePlaylists();
    },
    moveSongInPlaylist(plId, from, to) {
      var pl = this.playlistById(plId);
      if (!pl || !Array.isArray(pl.songs)) return;
      if (from < 0 || from >= pl.songs.length || to < 0 || to >= pl.songs.length || from === to) return;
      var item = pl.songs.splice(from, 1)[0];
      pl.songs.splice(to, 0, item);
      pl.updatedAt = Date.now();
      this.savePlaylists();
    },

    // ===== 播放（走 music_command 协议，desktop 播控中心消费） =====
    emitMusicCommand(payload) {
      if (typeof $falcon === 'undefined' || !payload) return false;
      try {
        if (typeof $falcon.trigger === 'function') {
          $falcon.trigger('music_command', payload);
          return true;
        }
        if (typeof $falcon.emit === 'function') {
          $falcon.emit('music_command', payload);
          return true;
        }
      } catch (e) {}
      return false;
    },
    // 整单播放：从 startIndex 开始
    playPlaylist(plId, startIndex) {
      var pl = this.playlistById(plId);
      if (!pl || !Array.isArray(pl.songs) || !pl.songs.length) return false;
      var idx = typeof startIndex === 'number' ? startIndex : 0;
      if (idx < 0 || idx >= pl.songs.length) idx = 0;
      return this.emitMusicCommand({ action: 'play_list_at', list: pl.songs.slice(), index: idx });
    },
    playPlaylistSong(plId, index) {
      var pl = this.playlistById(plId);
      if (!pl || !Array.isArray(pl.songs)) return false;
      if (typeof index !== 'number' || index < 0 || index >= pl.songs.length) return false;
      return this.emitMusicCommand({ action: 'play_song', song: pl.songs[index] });
    },

    // ===== 本地文件夹扫描 =====
    loadMusicFolders() {
      var db = this._playlistStore();
      if (!db) return;
      try {
        var list = db.read('desktop_music_folders');
        this.musicFolders = Array.isArray(list) ? list : [];
      } catch (e) {
        this.musicFolders = [];
      }
    },
    saveMusicFolders() {
      var db = this._playlistStore();
      if (!db) return;
      try { db.write('desktop_music_folders', this.musicFolders || []); } catch (e) {}
    },
    addMusicFolder(path) {
      if (!path) return false;
      var exists = false;
      for (var i = 0; i < this.musicFolders.length; i++) {
        if (this.musicFolders[i] && this.musicFolders[i].path === path) { exists = true; break; }
      }
      if (exists) return false;
      var parts = String(path).split('/').filter(Boolean);
      this.musicFolders.push({
        path: path,
        name: parts.length ? parts[parts.length - 1] : path,
        scannedAt: Date.now()
      });
      this.saveMusicFolders();
      return true;
    },
    removeMusicFolder(index) {
      if (typeof index !== 'number' || index < 0 || index >= this.musicFolders.length) return;
      this.musicFolders.splice(index, 1);
      this.saveMusicFolders();
    },
    // 扫描文件夹内音频（含视频扩展名，可当音频放）；返回歌曲条目数组
    // opts: { recursive: bool(默认 true), includeVideo: bool(默认 true) }
    async scanFolderForMusic(dirPath, opts) {
      var shell = this._playlistShell();
      if (!shell || !dirPath) return [];
      var options = opts || {};
      var exts = ['mp3', 'flac', 'm4a', 'wav', 'ogg', 'aac', 'ape', 'wma'];
      if (options.includeVideo !== false) exts = exts.concat(['mp4', 'mkv', 'webm', 'flv', 'mov', 'm4v']);
      var expr = '';
      for (var i = 0; i < exts.length; i++) {
        expr += (i > 0 ? ' -o ' : '') + '-iname "*.' + exts[i] + '"';
      }
      var esc = this.escapeShellDoubleQuoted(dirPath);
      var maxdepth = options.recursive === false ? 1 : 16;
      var cmd = 'sh -c \'find "' + esc + '" -maxdepth ' + maxdepth + ' -type f \\(' + expr + '\\) -print0 2>/dev/null\'';
      var raw = await this.execShellText(cmd);
      if (!raw) return [];
      var paths = raw.split('\0').filter(function (p) { return p && p.length > 0; });
      var MAX = 500;
      if (paths.length > MAX) paths = paths.slice(0, MAX);
      var songs = [];
      for (var j = 0; j < paths.length; j++) {
        var p = paths[j];
        var durationMs = await this.probeLocalDurationMs(p);
        var name = String(p.split('/').pop() || '');
        var dot = name.lastIndexOf('.');
        var base = dot > 0 ? name.slice(0, dot) : name;
        var ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
        songs.push({
          song_mid: 'file_' + p,
          title: base || '未知歌曲',
          singer_text: '本地文件夹',
          cover: '',
          duration_ms: durationMs,
          duration: durationMs,
          local_path: p,
          file_ext: ext,
          is_local: true,
          sourceType: 'folder_scan',
          platform: 'local'
        });
      }
      return songs;
    },

    // ===== bili 本地下载导入 =====
    // 读 bili_local_videos 库，转成可播放的歌曲条目（视频当音频）
    getBiliLocalVideos() {
      var db = this._playlistStore();
      if (!db) return [];
      try {
        var list = db.read('bili_local_videos');
        if (!Array.isArray(list)) return [];
        var out = [];
        for (var i = 0; i < list.length; i++) {
          var item = list[i];
          if (!item || !item.videoFile) continue;
          var netCover = item.cover || '';
          if (netCover.indexOf('//') === 0) netCover = 'https:' + netCover;
          var durationMs = Number(item.duration || item.duration_ms || 0);
          out.push({
            song_mid: item.bvid || ('bili_' + item.videoFile),
            bvid: item.bvid || '',
            title: item.title || 'Bilibili 视频',
            singer_text: item.author || 'Bilibili',
            cover: netCover,
            duration_ms: durationMs,
            duration: durationMs,
            local_path: item.videoFile,
            file_ext: 'mp4',
            is_local: true,
            sourceType: 'bili_video',
            platform: 'bili'
          });
        }
        return out;
      } catch (e) {
        return [];
      }
    },
    addBiliVideosToPlaylist(plId, biliSongs) {
      return this.addSongsToPlaylist(plId, biliSongs);
    },

    // ===== 工具（与 music.vue / bilis.vue 实现一致） =====
    getShellOutput(result) {
      if (result === null || result === undefined) return '';
      if (typeof result === 'string') return result;
      if (result && typeof result.output === 'string') return result.output;
      if (result && typeof result.text === 'string') return result.text;
      return String(result || '');
    },
    async execShellText(cmd) {
      var shell = this._playlistShell();
      if (!shell) return '';
      var result = '';
      try {
        if (typeof shell.execAsync === 'function') result = await shell.execAsync(cmd);
        else if (typeof shell.exec === 'function') result = shell.exec(cmd);
      } catch (e) {}
      return this.getShellOutput(result).trim();
    },
    escapeShellDoubleQuoted(text) {
      return String(text === null || text === undefined ? '' : text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },
    parseDurationOutput(raw) {
      var text = String(raw || '').trim();
      if (!text) return 0;
      var m = text.match(/(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?/);
      if (m) {
        var ms = parseInt(m[1]) * 3600000 + parseInt(m[2]) * 60000 + parseInt(m[3]) * 1000;
        if (m[4]) ms += parseInt((m[4] + '00').slice(0, 3));
        return ms;
      }
      var sec = parseFloat(text);
      if (isFinite(sec) && sec > 0) return Math.round(sec * 1000);
      return 0;
    },
    async probeLocalDurationMs(path) {
      if (!path) return 0;
      var shell = this._playlistShell();
      if (!shell) return 0;
      try {
        var escapedPath = this.escapeShellDoubleQuoted(path);
        var raw = await this.execShellText(
          'sh -c \'if [ ! -s "' + escapedPath + '" ]; then exit 0; fi; ' +
          'if command -v ffprobe >/dev/null 2>&1; then ' +
          'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "' + escapedPath + '" 2>/dev/null; ' +
          'else ffmpeg -i "' + escapedPath + '" 2>&1 | sed -n "s/.*Duration: \\([0-9:.]*\\).*/\\1/p" | head -n 1; fi\''
        );
        return this.parseDurationOutput(raw);
      } catch (e) {
        return 0;
      }
    },
    // 文件存在性检查（用于歌单清理失效条目）
    async fileExists(path) {
      if (!path) return false;
      var shell = this._playlistShell();
      if (!shell) return true;
      try {
        var escapedPath = this.escapeShellDoubleQuoted(path);
        var raw = await this.execShellText('sh -c \'if [ -f "' + escapedPath + '" ]; then echo 1; else echo 0; fi\'');
        return raw === '1';
      } catch (e) {
        return true;
      }
    }
  }
};
