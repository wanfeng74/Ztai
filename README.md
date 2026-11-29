# LoliAPP

璇嶅吀绗旓紙鏈夐亾 YDPX7-6 / RK 骞冲彴锛変笂鐨勫鍔熻兘灏忕▼搴忥細璁＄畻鍣ㄣ€丅ilibili 瀹㈡埛绔€侀敭鐩樸€?QQ 鏈哄櫒浜恒€侀煶涔愩€侀槄璇诲櫒绛夈€傚熀浜?aiot/falcon锛坵eex 椋庢牸 Vue 2锛夊紑鍙戯紝鍘熺敓鑳藉姏閫氳繃
QuickJS 妗ユ帴搴?`libjsapi_bridge.so` 鎻愪緵銆?
> 鈿狅笍 **杩欎釜 `main` 涓嶆槸瀹樻柟鍘熺増 LoliAPP锛岃€屾槸銆屽凡鎺ュ叆绗斾笂 QQ銆嶇殑缁存姢涓荤嚎銆?*
> 2026-09-25 鐢便€岀瑪涓?QQ銆嶅伐绋嬬殑宸ヤ綔鍓湰寮烘帹涓婃潵锛堜繚鐣欏畬鏁翠笂娓稿巻鍙诧級锛?> 闇€瑕佹湭鎺ュ叆鐨勫畼鏂圭増锛岃鐢ㄤ笂娓镐粨搴撶殑鍏朵粬鍒嗘敮銆?> 鐗堟湰鍙蜂粠 **1.15.0** 璧峰湪鏈垎鏀嫭绔嬮€掑锛屼笉鍐嶄笌涓婃父 v1.14.85 瀵归綈銆?
## 鎺ユ墜鍏堣锛氫笁涓渶瀹规槗韪╃殑鍧?
1. **鏋勫缓蹇呴』鐢?Node 18**锛坅iot-vue-cli 涓嶅吋瀹?Node 20+锛屼細鍦?`process.binding('http_parser')` 宕╋級锛?   鑰屼笖 npm script 鐨?shell 蹇呴』鏄?Git Bash锛坄mkdir -p` 鍦?cmd 涓嬩細琚綋鎴愮洰褰曞悕锛夈€?2. **涓嶈鐐瑰涓诲脊鍑虹殑銆屽彂鐜版柊鐗堟湰 鈫?绔嬪嵆閲嶅惎銆?*锛歛ppid `8001687764241342` 灏辨槸 LoliAPP 鏈綋锛?   瀹樻柟鍖呰鐩栦笂鍘讳細鎶婃帴鍏ョ殑绗斾笂 QQ 鏁翠綋鎶规帀銆傝澶囩殑鏇存柊璧颁笅闈㈡垜浠嚜宸辩殑鍒嗗彂绔欍€?3. **鐗堟湰鍙峰彧鏈変竴涓簨瀹炴簮**锛歚ui/src/res/version.js` 鐨?`nowVersion`銆俙ui/package.json` 鐨?   `version` 蹇呴』涓庡畠涓€鑷达紙AMR 鏂囦欢鍚嶄笌鍖呭唴 manifest 閮藉彇杩欎釜鍊硷級锛屽惁鍒欎細鍑虹幇
   銆屽寘鍚嶆槸鏂扮増鏈€佹闈㈠崱鐗囪繕鏄剧ず鏃х増鏈€嶇殑鍋囪薄銆?
## 鐩綍缁撴瀯

```
ui/      灏忕▼搴忓墠绔紙aiot-vue-cli 鏋勫缓锛岄〉闈㈠湪 src/pages/锛?  src/pages/apps/qqbot.vue          绗斾笂 QQ 鑱婂ぉ涓婚〉闈?+ 杩炴帴灞傦紙鏈垎鏀帴鍏ワ級
  src/pages/apps/qqbot/*.vue        绗斾笂 QQ 娴佺▼椤碉細entry锛堝叆鍙ｇ姸鎬佹満锛? mode锛堥€夋帴鍏ユ柟寮忥級/
                                    signup锛堣缃湰绔欒处鍙峰瘑鐮侊級/ shop锛堣喘涔扮画璐癸級/
                                    deploy锛堥儴缃插畼鏂瑰疄渚嬪苟鎵爜鐧?QQ锛?
                                    custom锛堣嚜鏈夋帴鍏ラ厤缃級/ panel锛堣处鍙烽潰鏉匡級
  src/pages/apps/onion/base.js      onion 搴旂敤锛涘唴鍚竴浠藉巻鍙叉洿鏂板湴鍧€鎷疯礉锛屾敼鍦板潃鏃惰鍚屾
  src/pages/index/desktop.vue       妗岄潰锛堝甫銆屾鏌ユ洿鏂?鈫?涓嬭浇 鈫?瀹夎銆嶉摼璺級
  src/pages/tools/update.vue        銆岃蒋浠舵洿鏂般€嶉〉锛堣蛋閬楃暀 version.json 鍙ｅ緞锛?  src/pages/tools/keyboard.vue      閿洏椤碉紙Rime 璇嶅簱鎸夐渶涓嬭浇锛?  src/res/base.js                   鍏ㄥ眬鍩哄潃锛氳处鍙?/ 搴旂敤鍟嗗簵 / **鏇存柊鍒嗗彂鍦板潃鍦ㄨ繖閲?*
  src/res/qq-*.js                   绗斾笂 QQ 瀵规帴灞傦細璐﹀彿銆佽澶囪韩浠姐€佹秷鎭綊妗ｃ€佹湭璇汇€佹父鏍囥€?                                    濯掍綋銆佹秷鎭嫾瑁呫€佽浆鍙戙€丵Q 绌洪棿銆佽瘖鏂€佹棫鏁版嵁鍚堝苟
  src/res/version.js                鐗堟湰鍙蜂簨瀹炴簮锛坣owVersion锛?jsapi/   鍘熺敓妗ユ帴搴擄紙QuickJS C++ 鎵╁睍锛氳棰?Shell/杈撳叆娉?Chaty 绛夛級
  src/       X7/RK (aarch64) 婧愮爜
  src_s6/    S6/CVI (armv7) 婧愮爜锛堝悓鍚嶆枃浠惰鐩?src/锛?  produce/   棰勭紪璇戜骇鐗?libjsapi_bridge_{x7,s6,cvi}.so
  deps/      鍚勫钩鍙颁緷璧栵紙curl/sqlite3/rime 闈欐€佸簱锛?rime/    杈撳叆娉曡瘝搴撹祫婧愬寘锛堝畨瑁呭寘鍙甫灏忔竻鍗曪紝30MB+ 璇嶅簱杩愯鏃朵笅杞斤紝瑙?`tools/keyboard.vue`锛?tools/   鏋勫缓杈呭姪鑴氭湰锛堝惈 aiot-vue-cli 宸ュ叿閾捐ˉ涓侊級
docs/    鏂囨。锛氱瑪涓?QQ 鐜扮姸涓庤鍒?+ Falcon/WalOS HaaS UI 鏂囨。鍖?```

## 绗斾笂 QQ 闆嗘垚锛堟湰鍒嗘敮鐗规湁锛?
鏈垎鏀湪璁＄畻鍣ㄥ涓婚噷鎺ュ叆浜嗐€岀瑪涓?QQ銆嶁€斺€斾竴涓蛋**鑷湁鎺у埗闈?+ NapCat Worker** 鐨?QQ 瀹㈡埛绔細
妗岄潰鐐广€岀瑪涓?QQ銆嶁啋 鍏ュ彛鐘舵€佹満锛堣澶囩櫥璁?鈫?閫夋帴鍏ユ柟寮?鈫?閮ㄧ讲 / 閰嶇疆 鈫?鑱婂ぉ锛夈€?鎺у埗闈㈡湇鍔＄涓?Worker **涓嶅湪杩欎釜浠撳簱**锛屽湪銆岀瑪涓?QQ銆嶅伐绋嬩粨搴撻噷銆?
- 鐜扮姸銆佸凡瀹炵幇 / 鏆傛湭瀹炵幇娓呭崟涓庡悗缁矾绾匡細[`docs/绗斾笂QQ-鐜扮姸涓庤鍒?md`](docs/绗斾笂QQ-鐜扮姸涓庤鍒?md)
- Falcon / WalOS HaaS UI 鏂囨。涓庨」鐩疄鐜扮储寮曪細[`docs/falcon/README.md`](docs/falcon/README.md)
- 璁惧韬唤鍙ｅ緞锛歞eviceId 鐢?*涓插彿**娲剧敓锛堣 `ui/src/res/qq-device-id.js`锛夛紝涓€鍙拌澶囧涓€涓?QQ

> 鈿狅笍 鏈粨搴撶殑 `docs/falcon/**` 鏄?*闀滃儚鍓湰**锛屽敮涓€浜嬪疄婧愬湪銆岀瑪涓?QQ銆嶅伐绋嬪伐浣滃尯鐨?`docs/falcon/`锛?> 涓嶈鍙敼杩欓噷锛屾敼瀹屼簨瀹炴簮瑕佺敤 `scripts/check-falcon-docs-sync.mjs --sync` 鍚屾銆?
## 鏋勫缓 UI 鍖咃紙.amr锛?
蹇呴』鍏堟墦宸ュ叿閾捐ˉ涓佸啀鏋勫缓锛堟妸 aiot-vue-cli 鐨勭紪璇戝櫒鍒囨崲鍒?@vue/compiler-sfc锛?骞舵妸瀵瑰簲骞冲彴鐨勫師鐢熷簱鍚屾杩涙墦鍖呯洰褰曪級锛?
```sh
cd ui
npm ci                                   # Node 18锛坅iot-vue-cli 涓嶅吋瀹?Node 20+锛?node ../tools/patch_aiot_toolchain.js    # 蹇呴』锛佷笉鎵撹ˉ涓佷細浜у嚭鏃犳硶娓叉煋鐨勫寘
node node_modules/aiot-vue-cli/src/cli.js build -c -q -p -s
# 浜х墿锛歶i/<appid>.<version>.amr锛屼緥濡?8001687764241342.1_15_0.amr
```

- 鍒囨崲鏈哄瀷锛氫氦鍙夌紪璇戝師鐢熷簱鏃跺悓姝ョ幆澧冨彉閲?`LOLIAPP_NATIVE_TARGET`锛堥粯璁?`x7`锛屽彟涓€涓槸 `s6`锛夈€?- 銆岀瑪涓?QQ銆嶅伐绋嬮噷杩樻湁涓€灞傚皝瑁呰剼鏈紝浼氳嚜鍔ㄦ壘 Node 18銆佹墦琛ヤ竵銆佹瀯寤哄苟鏍￠獙浜х墿锛?  `integrations/loliapp/build-loliapp-amr.ps1 -Target <鏈粨搴撹矾寰?`锛?  鏍￠獙鑴氭湰鏄?`scripts/verify-loliapp-amr.mjs`锛堟鏌ユ祦绋嬮〉鏄惁娉ㄥ唽榻愩€佹帶鍒堕潰鍩熷悕銆佸師鐢熷簱涓€鑷存€э級銆?- 鏋勫缓浜х墿閲?`*.js.bin` 鏄?*缂栬瘧鍚庣殑瀛楃涓茶〃**锛屼腑鏂囦笌鍑芥暟鍚嶅彲鑳借鏀瑰啓锛岀洿鎺?grep 涓枃浼氳鍒ゃ€?
## 鍒嗗彂涓庢洿鏂帮紙kashic-hub锛?
璁惧涓婄殑銆屾鏌ユ洿鏂?/ 涓嬭浇鏂扮増鏈?/ 搴旂敤鍟嗗簵鍒楄〃銆嶉兘鎵撳悓涓€涓垎鍙戠珯銆?*2026-09-25 璧蜂负
kashic-hub**锛歚https://sq.kashic.cn`锛屾湰椤圭洰 slug = `loliapp`銆?
| 鐢ㄩ€?| 鍦板潃 |
|---|---|
| 鐗堟湰濂戠害锛堝鎴风妫€鏌ユ洿鏂帮級 | `https://sq.kashic.cn/p/loliapp/version4.json` |
| 濂戠害鏈€鏂扮増锛堝惈 sha256锛?| `https://sq.kashic.cn/p/loliapp/latest.json` |
| 搴旂敤鍟嗗簵鍒楄〃 | `https://sq.kashic.cn/p/loliapp/files/shops.json` |
| 鐗堟湰淇℃伅鏃ュ織 | `https://sq.kashic.cn/p/loliapp/files/versionInfo.txt` |
| 閬楃暀 `version.json` | `https://sq.kashic.cn/p/loliapp/files/version.json` |
| 璧勪骇锛圓MR / 璇嶅簱绛夛級 | `https://sq.kashic.cn/p/loliapp/files/<鏂囦欢鍚?` |

瑕佺偣锛?
- **kashic 鐨勮矾寰勬ā鍨嬪拰鏃х珯涓嶄竴鏍?*锛氬彧鏈?*鏈嶅姟绔敓鎴愮殑濂戠害**鍦?`/p/<slug>/` 涓?  锛坄version4.json`銆乣latest.json`锛夛紝**鍏朵綑涓€鍒囨枃浠?*閮藉湪 `/p/<slug>/files/` 涓?  锛坄shops.json`銆乣versionInfo.txt`銆乣version.json`銆丄MR銆佽瘝搴撯€︹€︼級銆?  鎶婇潤鎬佹枃浠舵嫾鍒?`/p/<slug>/` 涓婁細 **404** 鈥斺€?杩欐槸鏈鎼縼瀹為檯韪╁埌鐨勫潙锛屾敼鍦板潃鏃跺姟蹇呴€愪釜 curl 楠岃瘉銆?- 鍥犳 `ui/src/res/base.js` 鏈変袱涓熀鍧€甯搁噺锛歚APP_UPDATE_BASE_URL`锛堢敓鎴愮殑濂戠害锛変笌
  `APP_UPDATE_FILES_BASE_URL`锛堥潤鎬佹枃浠讹級锛涘洓绫诲湴鍧€鐢?`APP_VERSION2_URL`銆乣SHOP_LIST_URL`銆?  `APP_VERSION_INFO_URL`銆乣APP_VERSION_JSON_URL` 鍒嗗埆鎷煎嚭锛屼笅杞借蛋 `createAppDownloadUrl()`銆?  `ui/src/pages/apps/onion/base.js` 鏈変竴浠藉巻鍙叉嫹璐濓紝鍚屾鏀广€?- `version4.json` 涓庢棫绔欏悓褰細`{version, version_cvi, version_cva, version_loli, version_rk, version_rka}`锛?  瀹㈡埛绔寜鏈哄瀷鍙栧叾涓竴涓紙`version` 鏄粯璁ゅ€硷級銆?- **璧勪骇鏂囦欢鍚嶅繀椤绘寜瑙勫垯鍛藉悕**锛歚loli_v<鐗堟湰>.amr`锛圕VI 鏈哄瀷鏄?`cvi_v<鐗堟湰>.amr`锛夆€斺€?  瀹㈡埛绔氨鏄収杩欎釜瑙勫垯鎷间笅杞藉湴鍧€鐨勶紝鏀瑰悕瀛椾細 404銆?- **璁剧疆椤电殑銆岀増鏈洿鏂拌褰曘€嶈鐨勬槸 `/p/loliapp/files/versionInfo.txt`**锛堢函鏂囨湰锛屽鎴风
  `settings.vue#parseChangelog` 鎸?`# vX.Y.Z` 鍒嗗潡娓叉煋锛夛紝**涓嶆槸**鍙戝竷濂戠害閲岀殑 `notes`銆?  鍙帹 `components` 涓嶆洿鏂拌繖浠芥枃浠讹紝绗斾笂灏卞彧浼氬彉鐗堟湰鍙枫€佺湅涓嶅埌鏇存柊璁板綍 鈥斺€?瑙佸彂甯冩祦绋嬬 6 姝ャ€?
### 鍙戝竷涓€涓柊鐗堟湰

1. 鏀圭増鏈彿锛歚ui/src/res/version.js` 鐨?`nowVersion`锛屽苟鍚屾 `ui/package.json` 鐨?`version`锛?2. 鏋勫缓鍑?`ui/<appid>.<ver>.amr`锛屾敼鍚嶄负 `loli_v<鐗堟湰>.amr`锛岀畻 `sha256`锛?3. 鐢?*鍒嗗彂 key**锛堢鐞嗗憳鍦?kashic 鍚庡彴绛惧彂锛屽彧鏄剧ず涓€娆★紝**涓嶈鍐欒繘浠撳簱**锛屼粠鐜鍙橀噺璇伙級鎺ㄩ€侊細

   ```sh
   curl -s -X POST https://sq.kashic.cn/api/projects/loliapp/releases \
     -H "Authorization: Bearer $KASHIC_HUB_KEY" \
     -F "version=1.15.0" -F "notes=鏇存柊璇存槑" -F "channel=stable" \
     -F "file=@./loli_v1.15.0.amr"
   ```

   澶氭満鍨嬮」鐩篃鍙互鎸?*鍒嗛噺**閫愪釜鎺紙姣忎釜鍒嗛噺鎴愪负褰撳墠鐗堟湰鐨勪竴涓祫浜э級锛?
   ```sh
   curl -s -X POST https://sq.kashic.cn/api/projects/loliapp/components \
     -H "Authorization: Bearer $KASHIC_HUB_KEY" \
     -F "name=loli" -F "version=1.15.0" -F "file=@./loli_v1.15.0.amr"
   ```

4. **鍥炶濂戠害鏍稿**锛堣繖姝ヤ笉鑳界渷锛夛細`curl -s https://sq.kashic.cn/p/loliapp/latest.json`
   鐨?`tag_name` 涓庤祫浜?`digest` 蹇呴』鍜屾湰鍦?`sha256` 涓€鑷达紝鎵嶇畻鍙戝竷鎴愬姛銆?5. **鍐?spot-check 涓€閬嶈澶囩湡姝ｄ細鎵撶殑鍦板潃**锛堝叏閮ㄨ 200锛夛細`version4.json`銆?   `files/shops.json`銆乣files/versionInfo.txt`銆乣files/version.json`銆乣files/loli_v<鐗堟湰>.amr`銆?   `version4.json` 閲屽彧鏈夎鎺ㄩ€佺殑鏈哄瀷鐗堟湰浼氬彉锛堟湰椤圭洰鎸夊垎閲忔帹 `loli` 鏃讹紝`version_loli` 涓?   榛樿 `version` 鏇存柊锛宍version_cvi` 绛変繚鎸佹棫鍊?鈥斺€?杩欐鏄€屽彧缁欐湁鍖呯殑鏈哄瀷鍙戞洿鏂般€嶏級銆?   娉ㄦ剰鍥炶瑕佺瓑涓€涓ょ锛屾湇鍔＄濂戠害涓嶆槸鐬椂鍒锋柊銆?
6. **鏇存柊璁板綍锛坄versionInfo.txt`锛?*锛氭妸鏂扮増鏈潡鍔犲埌杩欎唤绾枃鏈?*鏈€鍓嶉潰**锛堟牸寮?`# vX.Y.Z`锛?   涓嬮潰 `閲嶈锛歚 / `鏂板鍔熻兘锛歚 / `浼樺寲淇锛歚 鍚勪竴娈点€佹潯鐩敤 `-` 寮€澶达級锛屽啀鐢ㄥ悓涓€涓?   components 鎺ュ彛涓婁紶 鈥斺€?**鏂囦欢鍚嶄繚鎸佷笉鍙樺嵆鍘熷湴鏇挎崲**锛堣祫浜у悕灏辨槸涓婁紶鐨勬枃浠跺悕锛夛細

   ```sh
   curl -s -X POST https://sq.kashic.cn/api/projects/loliapp/components \
     -H "Authorization: Bearer $KASHIC_HUB_KEY" \
     -F "name=versionInfo.txt" -F "version=1.15.1" -F "file=@./versionInfo.txt"
   ```

   瀹炴祴鍓綔鐢細鏈嶅姟绔細鎶婂畠褰撴垚涓€涓€屽垎閲忋€嶏紝浜庢槸 `version4.json` 澶氬嚭涓€涓?   `version_versionInfo.txt` 閿€乣latest.json` 澶氬垪涓€涓祫浜э紱**瀹㈡埛绔彧璇?`version` / `version_cvi`锛?   瀵规洿鏂板垽瀹氭病鏈夊奖鍝?*锛堜笂浼犲墠寤鸿鍏堟妸鏃х殑閭ｄ唤鐣欎釜鏈湴澶囦唤锛夈€?
璁惧渚ч摼璺細鎷?`version4.json` 姣旂増鏈?鈫?鎷?`loli_v<鏂扮増鏈?.amr` 鈫?浠?`/p/loliapp/files/` 涓嬭浇 鈫?浜ょ粰 Shell 鎵ц `miniapp_cli install` 瑁呰繘 A/B 妲斤紙杩愯涓殑灏忕▼搴忚閲嶅惎杩愯鏃舵墠鎹㈡垚鏂板寘锛夈€?
### 鏃у潃鎼縼璁板綍锛?026-09-25锛?
鏃у垎鍙戠珯 `https://sq.loliyo.cc/a/posc`锛堝绾︿笌璧勪骇鍚岀洰褰曪級涓?`https://sq.loliyc.com/a/posc`锛堥仐鐣欙級
鍗冲皢杩囨湡锛屽凡杩佸埌涓婇潰鐨?kashic 鍦板潃銆傞€愰」鏍稿缁撴灉锛堟棫绔欒矾寰?鈫?鏂扮珯璺緞锛夛細

| 璧勬簮 | 鏃х珯 | kashic | 澶勭悊 |
|---|---|---|---|
| `version4.json` | `/a/posc/version4.json` 200 | `/p/loliapp/version4.json` 200锛?*鏈嶅姟绔敓鎴?*銆佸凡鎶?1.15.0 | 宸茶縼 |
| `shops.json` | `/a/posc/shops.json` 200 | `/p/loliapp/files/shops.json` 200锛?059B锛屽唴瀹逛竴鑷达級 | 宸茶縼 |
| `versionInfo.txt` | `/a/posc/versionInfo.txt` 200 | `/p/loliapp/files/versionInfo.txt` 200锛?0287B锛屽唴瀹逛竴鑷达級 | 宸茶縼 |
| `version.json` | 閬楃暀绔?404 | `/p/loliapp/files/version.json` 200 | 宸茶縼 |
| AMR锛坄loli_` / `cvi_` / `cva_` / `rka_` / `rk_`锛?| `/a/posc/<鏂囦欢>` 200 | `/p/loliapp/files/<鏂囦欢>` 200锛宻ha256 涓€鑷?| 宸茶縼 |
| Rime 璇嶅簱 `wanxiang-pure-17.2.5+loli.1.zip` | `/a/posc/鈥 200 | `/p/loliapp/files/鈥 200锛宻ha256 涓€鑷达紙`a7c5a9ec鈥锛?| 宸茶縼 |
| `a.tar`锛坄pages/apps/webui.vue` 鐨勭綉椤靛寘锛?| **404** | 鏃犳鏂囦欢 | 涓よ竟閮芥病鏈夛紝灞炴棭宸插け鏁堢殑寮曠敤锛屾湰娆℃湭澶勭悊 |
| `spell_dict.txt`锛坄app.js` 鐨勬嫾鍐欒瘝鍏革級 | **404** | 鏃犳鏂囦欢 | 鍚屼笂 |

涔熷氨鏄锛?*鏇存柊閾捐矾锛堢増鏈绾?+ 鍟嗗簵鍒楄〃 + AMR + 璇嶅簱锛夊凡缁忓叏閮ㄤ笉鍦ㄦ棫绔欎笂浜?*锛涘墿涓嬩袱澶勬棫绔欏紩鐢?鏈潵灏卞凡缁?404锛屽姛鑳藉拰鏈鎼縼鏃犲叧銆傝澶嶆椿瀹冧滑锛岄渶瑕佸厛鎶婃枃浠舵湰韬壘鍥炴潵鍐嶅彂甯冦€?
## 閮ㄧ讲鍒拌澶?
```sh
adb push <app>.amr /userdisk/Favorite/8001687764241342.amr
adb shell miniapp_cli install /userdisk/Favorite/8001687764241342.amr
adb shell miniapp_cli start 8001687764241342 index            # 姝ｅ父鍚姩璁＄畻鍣?adb shell miniapp_cli start 8001687764241342 apps_qqbot_entry # 鐩存帴杩涚瑪涓?QQ 鍏ュ彛
```

瑁呮満缁忛獙锛堢湡鏈鸿俯杩囷級锛?
- 璁惧绔亸濂芥枃浠跺湪
  `/userdisk/secondary/miniapp/data/mini_app/pkg/8001687764241342/data/sharedpreferences/preferences.json`銆?  **鐩存帴 `adb pull` 浼氭埅鏂?*锛岃鍏堝湪璁惧涓?`cp` 鍒?`/tmp` 鍐嶆媺锛涢噸瑁呭悗 `mkdir -p` 鐩綍鍐?  `push` 鍥炲幓骞?`chmod 644`銆?- `miniapp_cli uninstall` 浼氭竻鎺?Falcon 瀛樺偍锛坄preferences.json` 浠?~6KB 鍙?174B锛夛紝
  閲嶈鍚庤閲嶆柊鐧诲綍锛涘師鐢?Dbase锛坄/userdisk/loli/datas`锛変笉鍙楀奖鍝嶃€?- 鍚岀増鏈彿閲嶈涔熺敓鏁堬紙璧?A/B 妲斤級锛屼笉蹇呭厛 uninstall銆?- **瑁呭畬瑕侀噸鍚繍琛屾椂鎵嶈窇鏂颁唬鐮?*锛屼笉瑕?`adb reboot`锛堟瘡娆￠噸鍚兘瑕侀噸鏂版巿鏉?/ 閲嶆柊鎵爜锛夈€?
## 浜ゅ弶缂栬瘧鍘熺敓搴擄紙X7 / aarch64锛?
璁惧涓?Buildroot glibc 2.36锛宭ibstdc++ 鏈€楂?GLIBCXX_3.4.29锛圙CC 11锛夈€?**蹇呴』闈欐€侀摼鎺?libstdc++**锛屽惁鍒?dlopen 鎶?`GLIBCXX_3.4.30 not found`锛?
```sh
cd jsapi
cmake -B build_docker \
  -DCROSS_TOOLCHAIN_PREFIX=/usr/bin/aarch64-linux-gnu- \
  -DDEPS_ROOT=$PWD/deps/x7 \
  -DRIME_DEPS_ROOT=$PWD/deps/x7/rime \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_SHARED_LINKER_FLAGS='-static-libstdc++ -static-libgcc'
cmake --build build_docker -j4
cp build_docker/libjsapi_bridge.so produce/libjsapi_bridge_x7.so
```

锛圖ebian bookworm 鐨?`gcc-aarch64-linux-gnu` 宸ュ叿閾句笌璁惧 glibc 2.36 鍖归厤銆傦級

## 宸茬煡骞冲彴闄愬埗锛圶7锛?
- `<hole>` 鐨勭┛閫忓尯鍩燂紙alpha=0锛夊湪鍏冪礌鍗歌浇/缂╂斁鍚?*涓嶄細閲嶇粯**锛岄〉闈㈠瓨缁湡鍐?  鏃犳硶鎰堝悎銆侭 绔欏唴宓屾挱鏀惧叧闂悗閫氳繃鏁翠綋閲嶆寕鍒楄〃瀛愭爲锛坄contentEpoch`锛変互鏂扮粯鍒?  鍐呭瑕嗙洊锛屽壇浣滅敤鏄垪琛ㄥ洖鍒伴《閮ㄣ€?- 鍘熺敓 `Video.cleanup()` 闇€绛夊緟绠＄嚎杩佺Щ鍒?`GST_STATE_NULL` 鍐嶉噴鏀撅紝鍚﹀垯
  kmssink 鐨?DRM 瑙嗛骞抽潰涓嶄細绂佺敤锛屽仠姝㈠悗娈嬬暀榛戝抚銆?- `video-player` 缁勪欢鍐呴儴瀛愭爲浼氳 `.ov` 寮圭獥閬僵鐩栦綇锛岄渶瑕佹覆鏌撳湪瑙嗛涓婃柟鐨?  UI锛堝脊骞?鎺у埗鏍忥級蹇呴』鏀惧埌椤甸潰鏍瑰眰锛坺Index > hole 鐨?10000锛夈€?
## 閰嶇疆

`/etc/miniapp/resources/cfg.json` 鏀寔 `width/height/direction/xoffset/yoffset`锛?鍘熺敓渚?`Shell.getScreenSize()` 浼氬叏閮ㄨ繑鍥烇紝瑙嗛鍧愭爣鎸夊叾鏃嬭浆/鍋忕Щ鏄犲皠銆?