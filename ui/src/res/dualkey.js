// 双键截屏守护（v2.0.54）：HOME+电源键同按截屏，图存图库，桌面灵动岛弹图。
// 设备侧 sh 脚本源码在 docs/dualkey_loli.sh（v2.0.54 双设备兼容探测，改脚本须重新生成下面的 base64 并同步存档）。
// 脚本本体由 dualkeyStart 写到 /data/loli_dualkey.sh 再 setsid 拉起（脱离应用进程，
// 应用退出后按键照常工作）；截图直落 /userdisk/Pictures/shot_MMDD_HHMMSS.png 后
// curl 127.0.0.1:18090/shot 即时上报应用弹层（同键盘 /kb 通道），desktop.vue 的
// 2s 文件名轮询保留兜底，两通道按 _dualkeyLastShot 去重。
// 幂等：pidfile 判活 + 版本门卫（v2.0.47：旧逻辑只认路径，脚本更新后老守护占坑
// 新行为永不生效——现按 /data/loli_dualkey.ver 版本号顶掉旧版）+ 启动前清独立版
// 旧脚本与失联 evtest grab。
// v2.0.47 长按 HOME 到 1.2s 立即亮多任务：按下即起看门狗（不等松开），提前松开
// 杀看门狗走短按，双键同按取消看门狗保截屏；握手信道 /data/loli_dk_hold。
var DUALKEY_SH_PATH = '/data/loli_dualkey.sh';
var DUALKEY_SCRIPT_B64 = [
  'IyEvYmluL3NoCiMgTG9saUFQUCDlj4zplK7miKrlsY/lrojmiqTvvIh2Mi4wLjU077yJCiMg6YC7',
  '6L6R5rqQ6Ieq6K6+5aSH5a6e5rWL5a6a5qGI55qEIC9kYXRhL2R1YWxrZXlfZmluYWwuc2jvvIjm',
  'lofmoaMgL2RhdGEvZHVhbGtleV9zY3JlZW5zaG90Lm1k77yJ77yaCiMgICBldnRlc3QgLS1ncmFi',
  'IOeLrOWNoCBIT01FIOS4jiBQT1dFUu+8jEgvUC9DIOeKtuaAgeacuuivhuWIq+WPjOmUruWQjOaM',
  'ie+8m+WNlemUrui/mOWOn+i1sOezu+e7n+WRveS7pO+8mgojICAgSE9NRSAtPiBtaW5pYXBwX2Ns',
  'aSBzdGFydCDmoYzpnaLlupTnlKggLyBQT1dFUiAtPiBoYWwtc2NyZWVuIHN3aXRjaCDmga/kuq7l',
  'sY/liIfmjaLjgIIKIyB2Mi4wLjQ1IOaWsOWinumVv+aMiSBIT01F77yaY3VybCAxODA5MCAvbXQg',
  '6YCa55+l5qGM6Z2i6aG15Lqu566A5piT5aSa5Lu75Yqh6aG144CCCiMgdjIuMC40N++8muKRoOmV',
  'v+aMiSAxLjJzIOWIsOeCueeri+WNs+S6ru+8iOaMieS4i+WNs+i1t+eci+mXqOeLl++8ie+8m+KR',
  'oeeJiOacrOmXqOWNq+aMiSAvZGF0YS9sb2xpX2R1YWxrZXkudmVyIOmhtuaXp+eJiOOAggojIHYy',
  'LjAuNjEg55u45py65YmN5Y+w5Y+M6ZSu5ouN54Wn77yaL2RhdGEvbG9saV9jYW1fZmc9Me+8iOeb',
  'uOacuumhtSBvblNob3cg5YaZ44CB6YCA5Ye65riF6Zu277yJ5pe2CiMg5Y+M6ZSu5Y+q5YaZIC9k',
  'YXRhL2xvbGlfY2FtX3Nob3Qg6Kem5Y+R5paH5Lu277yM55Sx55u45py66aG16L2u6K+i5raI6LS5',
  '6LWw5Y6f55Sf5ouN54Wn77yb5ZCm5YiZ54Wn5pen5YWo5bGA5oiq5Zu+44CCCiMgdjIuMC41NCDl',
  'j4zorr7lpIflhbzlrrnvvJrkuI3lho3lhpnmrbsgZXZlbnQg5Y+34oCU4oCU5oyJIEtFWV9IT01F',
  'KDEwMikvS0VZX1BPV0VSKDExNikgY2FwYWJpbGl0eSArCiMg6K6+5aSH5ZCN6Ieq5Yqo5o6i5rWL',
  '77yIeDcgZXZlbnQyPWdwaW8ta2V5cyDmnIkgMTAy77ybeDdwIGV2ZW50Mz1ncGlvLWtleXMg5pyJ',
  'IDEwMuOAgWV2ZW50Mj1sZWRfY29udHJvbAojIOaYr+aJq+aPj+WOi+aEn+inpuWktOiiq+ivryBn',
  'cmFiIOiHtOatu++8m3g3cCBldmVudDQ9c2l0cm9uaXhfdHNfc3BpIOS5n+aKpSBLRVlfUE9XRVIg',
  '5L2G5o6S6Zmk6Ziy5q276Kem5pG477yJ44CCCiMg5om+5LiN5Yiw5Yy56YWN6K6+5aSH5pe26Z2Z',
  '6buY6YCA5Ye677yI5LiN5Ye65LqL77yJ77yM5pel5b+X6JC9IC9kYXRhL2tleWxvZy9sb2xpX2R1',
  'YWxrZXkubG9n44CCCiMgdjIuMC43MyDkv67lpI3vvIgyMDI2LTEwLTI1IOecn+acuu+8ie+8muac',
  'rOWuiOaKpOeUseW6lOeUqOi/m+eoiyBzZXRzaWQg5ouJ6LW377yM5Lya6L+e5ZCM5a6/5Li75bey',
  '55uR5ZCsCiMg55qEIGZk77yI5qGM6Z2i6aG1IEh0dHBTZXJ2ZXIgMTgwOTAg562J77yJ5LiA6LW3',
  '57un5om/44CC5a6/5Li76YeN5ZCv5ZCO6ICB5Zue6LCD5raI5aSx77yM5a6I5oqk5Y205LuN5pSl',
  '552ACiMg55uR5ZCs5aWX5o6l5a2X77ya5paw6L+e5o6l5Y+q6L+b5YaF5qC46Zif5YiX5peg5Lq6',
  '5bqU562U77yI5a6e5rWLIHJlY3YtcSA544CB5qGM6Z2iIHN0YXJ0ZmFpbCDov57nu60gMTIg5qyh',
  '44CBCiMg55u45YaML+mUruebmCBIVFRQIOmAmumBk+WFqOWgte+8ieOAguWQr+WKqOWNs+aemuS4',
  'viAvcHJvYy8kJC9mZCDlhbPmjonlhajpg6jnu6fmib8gZmTvvIjlrp7mtYvokL3lnKggZmQgODbv',
  'vIzlm7rlrpogMy4uNjMg5YWz5LiN5Yiw77yJ77yM5Y+q55WZIDAvMS8y44CCCmZvciBmIGluIC9w',
  'cm9jLyQkL2ZkLyo7IGRvCiAgbj0ke2YjIyovfQogIGNhc2UgIiRuIiBpbiAiInwwfDF8MikgY29u',
  'dGludWU7OyBlc2FjCiAgIyBmZCAxMCDmmK8gc2hlbGwg5q2j5Zyo6K+755qE6ISa5pys6Ieq6Lqr',
  '4oCU4oCU5YWz5LqGIHNoZWxsIOeri+WNs+atu++8iHY1NiDmlZnorq3vvIkKICB0PSQocmVhZGxp',
  'bmsgIiRmIiAyPi9kZXYvbnVsbCkKICBjYXNlICIkdCIgaW4gIiQwInwvZGF0YS9sb2xpX2R1YWxr',
  'ZXkuc2gpIGNvbnRpbnVlOzsgZXNhYwogIGV2YWwgImV4ZWMgJG4+Ji0iIDI+L2Rldi9udWxsCmRv',
  'bmUKdW5zZXQgbiB0IGYKVkVSPTU3ClZFUkY9L2RhdGEvbG9saV9kdWFsa2V5LnZlcgpQSURGPS9k',
  'YXRhL2xvbGlfZHVhbGtleS5waWQKaWYgWyAtZiAiJFBJREYiIF07IHRoZW4KICBPUD0kKGNhdCAi',
  'JFBJREYiIDI+L2Rldi9udWxsKQogIGlmIFsgLW4gIiRPUCIgXSAmJiBncmVwIC1xICdsb2xpX2R1',
  'YWxrZVt5XScgIi9wcm9jLyRPUC9jbWRsaW5lIiAyPi9kZXYvbnVsbDsgdGhlbgogICAgaWYgWyAi',
  'JChjYXQgIiRWRVJGIiAyPi9kZXYvbnVsbCkiID0gIiRWRVIiIF07IHRoZW4gZXhpdCAwOyBmaQog',
  'ICAga2lsbCAtOSAiJE9QIiAyPi9kZXYvbnVsbAogICAgc2xlZXAgMC4yCiAgZmkKICBybSAtZiAi',
  'JFBJREYiCmZpCmVjaG8gIiRWRVIiID4gIiRWRVJGIgpwa2lsbCAtZiAnZHVhbGtleV9maW5hbC5z',
  'aCcgMj4vZGV2L251bGwKcGtpbGwgLWYgJ2R1YWxrZXlfdGVzdC5zaCcgMj4vZGV2L251bGwKcGtp',
  'bGwgLTkgLWYgJ2V2dGVzdCAtLWdyYWInIDI+L2Rldi9udWxsCm1rZGlyIC1wIC91c2VyZGlzay9Q',
  'aWN0dXJlcyAvZGF0YS9rZXlsb2cKTE9HPS9kYXRhL2tleWxvZy9sb2xpX2R1YWxrZXkubG9nCkZJ',
  'Rk89L2RhdGEva2V5bG9nL2xvbGkuZmlmbwpERVNLPTgwODAyMjI0Mzc2NjQ0NTEKSE9MREY9L2Rh',
  'dGEvbG9saV9ka19ob2xkCkg9MApQPTAKQz0wCkhQPTAKSFI9MApXUD0wClsgLXAgIiRGSUZPIiBd',
  'IHx8IG1rZmlmbyAiJEZJRk8iCjogPiAiJExPRyIKZWNobyAkJCA+ICIkUElERiIKRTE9CkUyPQoK',
  'IyB2Mi4wLjU077ya5oyJIGNhcGFiaWxpdHkg5o6i5rWLIEhPTUUvUE9XRVIg5omA5Zyo55qEIGV2',
  'ZW50IOiKgueCuQojIOi/lOWbnuWMuemFjSBldmVudCDot6/lvoTvvIzmib7kuI3liLDov5Tlm57n',
  'qboKZmluZF9kZXZfYnlfa2V5KCkgewogIGtleT0iJDEiOyBuYW1lX3BhdD0iJDIiCiAgZm9yIGV2',
  'IGluIC9kZXYvaW5wdXQvZXZlbnQqOyBkbwogICAgaW5mbz0kKHRpbWVvdXQgMC4yIGV2dGVzdCAi',
  'JGV2IiAyPi9kZXYvbnVsbCB8IGhlYWQgLTEyKQogICAgZWNobyAiJGluZm8iIHwgZ3JlcCAtcSAi',
  'JG5hbWVfcGF0IiB8fCBjb250aW51ZQogICAgZWNobyAiJGluZm8iIHwgZ3JlcCAtcSAiRXZlbnQg',
  'Y29kZSAka2V5ICIgfHwgY29udGludWUKICAgIGVjaG8gIiRldiI7IHJldHVybiAwCiAgZG9uZQog',
  'IHJldHVybiAxCn0KCkhERVY9JChmaW5kX2Rldl9ieV9rZXkgMTAyICdncGlvLWtleXMnKQpQREVW',
  'PSQoZmluZF9kZXZfYnlfa2V5IDExNiAncHdya2V5JykKWyAteiAiJEhERVYiIF0gJiYgSERFVj0k',
  'KGZpbmRfZGV2X2J5X2tleSAxMDIgJ2tleXMnKQpbIC16ICIkUERFViIgXSAmJiBQREVWPSQoZmlu',
  'ZF9kZXZfYnlfa2V5IDExNiAncHdya2V5JykKaWYgWyAteiAiJEhERVYiIF0gfHwgWyAteiAiJFBE',
  'RVYiIF07IHRoZW4KICBlY2hvICIkKGRhdGUgKyVtJWRfJUglTSVTKSBuby1ob21lLW9yLXBvd2Vy',
  'LWRldiIgPj4gIiRMT0ciCiAgcm0gLWYgIiRQSURGIiAiJFZFUkYiCiAgZXhpdCAxCmZpCmVjaG8g',
  'IiQoZGF0ZSArJW0lZF8lSCVNJVMpIGhvbWU9JEhERVYgcG93ZXI9JFBERVYiID4+ICIkTE9HIgoK',
  'Y2xlYW51cCgpIHsKICBbIC1uICIkRTEiIF0gJiYga2lsbCAtOSAkRTEgMj4vZGV2L251bGwKICBb',
  'IC1uICIkRTIiIF0gJiYga2lsbCAtOSAkRTIgMj4vZGV2L251bGwKICBbICIkV1AiICE9IDAgXSAm',
  'JiBraWxsIC05ICRXUCAyPi9kZXYvbnVsbAogIGVjaG8gdXAgPiAiJEhPTERGIiAyPi9kZXYvbnVs',
  'bAogIHJtIC1mICIkUElERiIKfQp0cmFwIGNsZWFudXAgRVhJVApldnRlc3QgLS1ncmFiICIkSERF',
  'ViIgPiAiJEZJRk8iIDI+L2Rldi9udWxsICYKRTE9JCEKZXZ0ZXN0IC0tZ3JhYiAiJFBERVYiID4g',
  'IiRGSUZPIiAyPi9kZXYvbnVsbCAmCkUyPSQhCndoaWxlIHJlYWQgbGluZTsgZG8KICBjYXNlICRs',
  'aW5lIGluCiAgICAqY29kZSoxMDIqdmFsdWUqWzEyXSopCiAgICAgIGlmIFsgJEggPSAwIF07IHRo',
  'ZW4gSFA9JChkYXRlICslcyVOIDI+L2Rldi9udWxsKTsgWyAteiAiJEhQIiBdICYmIEhQPSQoZGF0',
  'ZSArJXMpMDAwMDAwMDAwOyBIUj0wCiAgICAgICAgZWNobyBkb3duID4gIiRIT0xERiIKICAgICAg',
  'ICAoIHNsZWVwIDEuMgogICAgICAgICAgaWYgWyAiJChjYXQgIiRIT0xERiIgMj4vZGV2L251bGwp',
  'IiA9IGRvd24gXTsgdGhlbgogICAgICAgICAgICBlY2hvIGZpcmVkID4gIiRIT0xERiIKICAgICAg',
  'ICAgICAgY3VybCAtcyAtbSAyICJodHRwOi8vMTI3LjAuMC4xOjE4MDkwL210IiA8L2Rldi9udWxs',
  'ID4+ICIkTE9HIiAyPiYxICYKICAgICAgICAgIGZpCiAgICAgICAgKSA8L2Rldi9udWxsID4vZGV2',
  'L251bGwgMj4mMSAmCiAgICAgICAgV1A9JCEKICAgICAgZmkKICAgICAgSD0xIDs7CiAgICAqY29k',
  'ZSoxMTYqdmFsdWUqMSopIFA9MSA7OwogICAgKmNvZGUqMTAyKnZhbHVlKjAqKQogICAgICBpZiBb',
  'ICRIID0gMSBdOyB0aGVuCiAgICAgICAgaWYgWyAiJFdQIiAhPSAwIF07IHRoZW4ga2lsbCAtOSAi',
  'JFdQIiAyPi9kZXYvbnVsbDsgV1A9MDsgZmkKICAgICAgICBIT0xEPSQoY2F0ICIkSE9MREYiIDI+',
  'L2Rldi9udWxsKQogICAgICAgIGVjaG8gdXAgPiAiJEhPTERGIgogICAgICAgIE5PVz0kKGRhdGUg',
  'KyVzJU4gMj4vZGV2L251bGwpOyBbIC16ICIkTk9XIiBdICYmIE5PVz0kKGRhdGUgKyVzKTAwMDAw',
  'MDAwMAogICAgICAgIGlmIFsgIiRIT0xEIiA9IGZpcmVkIF0gfHwgWyAkSFIgPSAxIF07IHRoZW4K',
  'ICAgICAgICAgIDoKICAgICAgICBlbGlmIFsgJEMgPSAwIF0gJiYgWyAkKChOT1cgLSBIUCkpIC1n',
  'ZSAxMjAwMDAwMDAwIF07IHRoZW4KICAgICAgICAgIGN1cmwgLXMgLW0gMiAiaHR0cDovLzEyNy4w',
  'LjAuMToxODA5MC9tdCIgPC9kZXYvbnVsbCA+PiAiJExPRyIgMj4mMSAmCiAgICAgICAgICBIUj0x',
  'CiAgICAgICAgZWxpZiBbICRDID0gMCBdOyB0aGVuCiAgICAgICAgICBtaW5pYXBwX2NsaSBzdGFy',
  'dCAkREVTSyA+PiAiJExPRyIgMj4mMQogICAgICAgIGZpCiAgICAgIGZpCiAgICAgIEg9MDsgWyAk',
  'UCA9IDAgXSAmJiBDPTAgOzsKICAgICpjb2RlKjExNip2YWx1ZSowKikKICAgICAgWyAkQyA9IDAg',
  'XSAmJiBoYWwtc2NyZWVuIHN3aXRjaCA+PiAiJExPRyIgMj4mMQogICAgICBQPTA7IFsgJEggPSAw',
  'IF0gJiYgQz0wIDs7CiAgZXNhYwogIGlmIFsgJEggPSAxIF0gJiYgWyAkUCA9IDEgXSAmJiBbICRD',
  'ID0gMCBdOyB0aGVuCiAgICBDPTEKICAgIGlmIFsgIiRXUCIgIT0gMCBdOyB0aGVuIGtpbGwgLTkg',
  'IiRXUCIgMj4vZGV2L251bGw7IFdQPTA7IGZpCiAgICBlY2hvIHVwID4gIiRIT0xERiIKICAgICMg',
  'djIuMC42Me+8muebuOacuumhteWJjeWPsCDihpIg5YaZ6Kem5Y+R5paH5Lu255Sx55u45py66aG1',
  '6Ieq5bex5ouN54Wn77yb5ZCm5YiZ5YWo5bGA5oiq5Zu+CiAgICBpZiBbICIkKGNhdCAvZGF0YS9s',
  'b2xpX2NhbV9mZyAyPi9kZXYvbnVsbCkiID0gMSBdOyB0aGVuCiAgICAgIGVjaG8gMSA+IC9kYXRh',
  'L2xvbGlfY2FtX3Nob3QKICAgIGVsc2UKICAgICAgU0hPVD0vdXNlcmRpc2svUGljdHVyZXMvc2hv',
  'dF8kKGRhdGUgKyVZJW0lZF8lSCVNJVMpXzAwMS5wbmcKICAgICAgbWluaWFwcF9jbGkgY2FwdHVy',
  'ZSAiJFNIT1QiID4+ICIkTE9HIiAyPiYxCiAgICAgIFsgLWYgIiRTSE9UIiBdICYmIGN1cmwgLXMg',
  'LW0gMyAiaHR0cDovLzEyNy4wLjAuMToxODA5MC9zaG90P3A9JFNIT1QiIDwvZGV2L251bGwgPj4g',
  'IiRMT0ciIDI+JjEgJgogICAgZmkKICBmaQpkb25lIDwgIiRGSUZPIgo='
].join('');

function _dualkeyExec(shell, cmd) {
  if (!shell || typeof shell.exec !== 'function') return '';
  try {
    var res = shell.exec(cmd);
    return String((res && typeof res === 'object' ? res.output : res) || '');
  } catch (e) { return ''; }
}

// 启动步骤标记（v2.0.18）：2026-10-10 真机出现过 onLaunch 里本函数整个静默未执行
// （脚本 mtime 停在上一次手动部署），cat /data/loli_dk_launch.log 一步定位死在哪步
function _dualkeyMark(shell, step) {
  _dualkeyExec(shell, 'echo $(date +%m%d_%H%M%S) ' + step + ' >> /data/loli_dk_launch.log');
}

// 写脚本并拉起守护（幂等，重复调用安全；设备 base64 通道与 assis 图片上传同款）
export function dualkeyStart(shell) {
  if (!shell || typeof shell.exec !== 'function') { _dualkeyMark(shell, 'no-shell'); return false; }
  _dualkeyMark(shell, 'begin');
  _dualkeyExec(shell, "echo '" + DUALKEY_SCRIPT_B64 + "' | base64 -d > " + DUALKEY_SH_PATH);
  _dualkeyMark(shell, 'written:' + _dualkeyExec(shell, 'wc -c < ' + DUALKEY_SH_PATH).trim());
  _dualkeyExec(shell, "setsid sh " + DUALKEY_SH_PATH + " >/dev/null 2>&1 &");
  _dualkeyMark(shell, 'launched');
  return true;
}

// 停守护并释放按键 grab（kill 主循环触发 trap 清理；evtest 双保险再扫一遍）
export function dualkeyStop(shell) {
  _dualkeyExec(shell, "if [ -f /data/loli_dualkey.pid ]; then kill $(cat /data/loli_dualkey.pid) 2>/dev/null; fi; pkill -9 -f 'evtest --grab' 2>/dev/null; true");
}
