/* RO Survivors 附魔師 MOD（執行時補丁，共用載入器）建置基準：latest
 * 在噴水池廣場新增「附魔師」NPC：給武器加第 7 條詞綴（職業技能加乘）。不改、不覆蓋遊戲檔案；南門不受影響。
 * 關閉：網址加 ?noench=1 或 ?nomods=1；移除：刪掉 index.html 那一行。 */
/* ── RO Survivors MOD 共用載入器（執行時補丁）──────────────────────────
 * 不修改、不覆蓋任何遊戲檔案。遊戲主程式載入前，把網站上的檔案讀進記憶體、
 * 套上補丁（每處都必須「剛好出現一次」），再交給遊戲執行。
 * 任何一步對不上（例如上游改版），所有 MOD 一律不啟用，遊戲照原樣執行。
 * 同一頁可同時載入多個 MOD（p2p-mod.js、ench-mod.js）；最後一個載入的 MOD 負責統一啟用。
 */
(function (NAME, DATA) {
  "use strict";
  var MODS = ["p2p-mod.js", "ench-mod.js"];
  var REG = window.__roMods = window.__roMods || { mods: {}, state: "waiting" };
  if (REG.done) return;
  function flagOff() {
    try { if (/[?&]nomods\b/.test(location.search)) return "網址有 nomods"; } catch (e) {}
    try { if (localStorage.getItem("ro-mods-off") === "1") return "已用 localStorage 關閉"; } catch (e) {}
    try { if (sessionStorage.getItem("ro-mods-fail") === "1") return "上次載入失敗，本次工作階段先停用"; } catch (e) {}
    return "";
  }
  var my = { name: NAME, data: DATA, off: "" };
  try { if (new RegExp("[?&]no" + NAME + "\\b").test(location.search)) my.off = "網址有 no" + NAME; } catch (e) {}
  REG.mods[NAME] = my;
  function get(url) {
    var x = new XMLHttpRequest(); x.open("GET", url, false); x.send(null);
    if (x.status !== 200 || !x.responseText) throw new Error("讀不到 " + url.replace(/^.*\//, "") + "（" + x.status + "）");
    return x.responseText;
  }
  function once(text, edits, name) {
    var spans = [];
    edits.forEach(function (e) {
      var olds = Array.isArray(e[0]) ? e[0] : [e[0]], old = null;
      for (var i = 0; i < olds.length; i++) if (text.split(olds[i]).length === 2) { old = olds[i]; break; }
      if (old === null) throw new Error(name + " 與預期版本不同（找不到：" + olds[0].slice(0, 40).replace(/\s+/g, " ") + "…）");
      var at = text.indexOf(old); spans.push([at, at + old.length, e[1]]);
    });
    spans.sort(function (a, b) { return a[0] - b[0]; });
    var out = "", pos = 0;
    for (var k = 0; k < spans.length; k++) {
      if (spans[k][0] < pos) throw new Error(name + " 補丁片段重疊");
      out += text.slice(pos, spans[k][0]) + spans[k][2]; pos = spans[k][1];
    }
    return out + text.slice(pos);
  }
  function exportsOf(code) {
    var set = {}, m, re = /export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/g;
    while ((m = re.exec(code))) set[m[1]] = 1;
    re = /export\s*\{([^}]*)\}/g;
    while ((m = re.exec(code))) m[1].split(",").forEach(function (p) { var n = p.trim().split(/\s+as\s+/).pop().trim(); if (n) set[n] = 1; });
    return set;
  }
  function rewrite(code, base) {
    return code
      .replace(/(\bfrom\s*|\bimport\s*)(["'])(\.{1,2}\/[^"'\n]*)\2/g, function (m, k, q, s) { return k + q + new URL(s, base).href + q; })
      .replace(/\bimport\(\s*(["'])(\.{1,2}\/[^"'\n]*)\1\s*\)/g, function (m, q, s) { return "import(" + q + new URL(s, base).href + q + ")"; })
      .replace(/import\.meta\.url/g, JSON.stringify(base));
  }
  function blob(code) { return URL.createObjectURL(new Blob([code], { type: "text/javascript" })); }

  function activate() {
    var why = flagOff(); if (why) { REG.state = "off: " + why; REG.done = true; return; }
    var page = location.href.split("#")[0];
    var html = get(page);
    var want = {}; var re = /<script\b[^>]*\bsrc=["'][^"']*?([\w-]+-mod\.js)["']/gi, m;
    while ((m = re.exec(html))) if (MODS.indexOf(m[1]) >= 0) want[m[1]] = 1;
    if (Object.keys(want).length > Object.keys(REG.mods).length) { REG.state = "waiting"; return; }   // 還有別的 MOD 沒載入：等最後一個來啟用
    REG.done = true;
    var act = Object.keys(REG.mods).map(function (k) { return REG.mods[k]; }).filter(function (x) {
      if (x.off) return false;
      if (x.data.skipIf && html.indexOf(x.data.skipIf) >= 0) { x.off = "網站已直接安裝過"; return false; }
      return true;
    });
    if (!act.length) { REG.state = "off: " + Object.keys(REG.mods).map(function (k) { return k + "（" + REG.mods[k].off + "）"; }).join("、"); return; }
    if (!window.Blob || !window.URL || !URL.createObjectURL) throw new Error("瀏覽器太舊");
    var tagRe = /<script\b[^>]*\btype=["']module["'][^>]*>\s*<\/script>/gi, tags = html.match(tagRe) || [];
    if (tags.length !== 1) throw new Error("index.html 的模組腳本數量不是 1");
    var srcM = /\bsrc=["']([^"']*\/build\/main-[^"']+\.js)["']/.exec(tags[0]);
    if (!srcM) throw new Error("找不到遊戲主程式的 script 標籤");
    var mainUrl = new URL(srcM[1], page).href, dir = new URL("../", mainUrl).href;
    var cat = function (key) { var a = []; act.forEach(function (x) { (x.data[key] || []).forEach(function (e) { a.push(e); }); }); return a; };
    var files = {};                                   // 檔名 → { edits:[…], replace:code }
    act.forEach(function (x) {
      var f = x.data.files || {};
      Object.keys(f).forEach(function (k) {
        var t = files[k] = files[k] || { edits: [], replace: null };
        if (f[k].edits) f[k].edits.forEach(function (e) { t.edits.push(e); });
        if (f[k].replace != null) { if (t.replace != null) throw new Error("兩個 MOD 都要取代 " + k); t.replace = f[k].replace; }
      });
    });
    var map = { imports: {} };
    map.imports[mainUrl] = blob(rewrite(once(get(mainUrl), cat("main"), "遊戲主程式"), mainUrl));
    Object.keys(files).forEach(function (k) {
      var url = dir + k, t = files[k], orig = get(url), code;
      if (t.replace != null) {
        var have = exportsOf(orig), mine = exportsOf(t.replace);
        Object.keys(have).forEach(function (n) { if (!mine[n]) throw new Error(k + " 多了新的匯出：" + n); });
        code = t.replace;
      } else code = once(orig, t.edits, k);
      map.imports[url] = blob(rewrite(code, url));
    });
    var page2 = once(html, cat("html"), "index.html");
    var css = act.map(function (x) { return x.data.css || ""; }).join("\n");
    var js = act.map(function (x) { return x.data.js || ""; }).join("\n;\n");
    var inject = (css ? '<style id="ro-mods-css">' + css + "</style>" : "") +
      '<script type="importmap">' + JSON.stringify(map) + "<\/script>" +
      (js ? "<script>" + js.replace(/<\/script/gi, "<\\/script") + "<\/script>" : "");
    var tag = '<script type="module">import(' + JSON.stringify(mainUrl) + ').catch(function(e){try{sessionStorage.setItem("ro-mods-fail","1")}catch(x){};console.error("[RO MOD] 載入失敗，改回原版",e);location.reload()})<\/script>';
    var cut = page2.indexOf(tags[0]);
    if (cut < 0) throw new Error("定位 script 標籤失敗");
    var tail = page2.slice(cut + tags[0].length).replace(/<script\b[^>]*\b(?:p2p|ench)-mod\.js[^>]*>\s*<\/script>/gi, "");
    REG.state = "active: " + act.map(function (x) { return x.name; }).join(", ");
    // 把補過的後半頁面寫進目前的解析流；原本緊接著的後半頁面用 <plaintext> 吞掉（變成不顯示、不執行的文字）
    document.write(inject + tag + tail + '<style>#ro-mods-swallow{display:none}</style><plaintext id="ro-mods-swallow">');
  }
  try { activate(); }
  catch (e) { REG.done = true; REG.state = "inactive: " + e.message; try { console.warn("[RO MOD] 未啟用，遊戲照常運作：" + e.message); } catch (x) {} }
})("ench",{"main":[["for(const k of v.cards){const M=k?Zt[k]:void 0;","v.ench&&window.__roEnch&&window.__roEnch.apply(v,e,t,sc);for(const k of v.cards){const M=k?Zt[k]:void 0;"],["ce.addNpc(\"captain\",\"npc_knight\"","ce.addNpc(\"enchanter\",\"npc_smith\",\"附魔師\",\"與附魔師交談\",456,440,3,()=>window.__roEnch.open(a,{st,io,Ho,qw,Ae,we,Gu,TL,VE,ao,ea,Ee,ia,Ns,Lo,Ao,d,Ue,H})),ce.addNpc(\"captain\",\"npc_knight\""],["function Am(a){var t;const e=wn(Ri(a)).map(s=>`<li>${s}</li>`);for(const s of a.cards)","function Am(a){var t;const e=wn(Ri(a)).map(s=>`<li>${s}</li>`);if(a.ench&&window.__roEnch){const _l=window.__roEnch.line(a,we,d);_l&&e.push(_l)}for(const s of a.cards)"],["function ea(a){const e=to(a.itemId,vh(a.affixes));return a.refine?`+${a.refine} ${e}`:e}","function ea(a){const e=to(a.itemId,vh(a.affixes));return(a.refine?`+${a.refine} ${e}`:e)+(a.ench?\" ✦\":\"\")}"]],"css":"#enc-root{position:fixed;inset:0;z-index:9600;background:rgba(10,14,28,.62);display:flex;align-items:center;justify-content:center;font-family:inherit}\n#enc-root .enc-box{width:min(760px,94vw);max-height:88vh;display:flex;flex-direction:column;background:#f6f1e3;color:#2a2f45;border:2px solid #3a5bb4;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.5);overflow:hidden}\n#enc-root .enc-head{display:flex;gap:12px;align-items:center;padding:10px 14px;background:#3a5bb4;color:#fff}\n#enc-root .enc-head b{font-size:18px}#enc-root .enc-head span{margin-left:auto}\n#enc-root .enc-x{background:transparent;border:0;color:#fff;font-size:18px;cursor:pointer}\n#enc-root .enc-body{display:flex;gap:12px;padding:12px;min-height:260px;overflow:auto}\n#enc-root .enc-list{flex:1 1 52%;display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow:auto}\n#enc-root .enc-it{display:flex;gap:8px;align-items:center;padding:6px 8px;border:1px solid #c9bf9f;border-radius:8px;background:#fffaf0;cursor:pointer}\n#enc-root .enc-it.sel{border-color:#3a5bb4;background:#e3ebff}\n#enc-root .enc-it img{width:40px;height:40px;object-fit:contain}\n#enc-root .enc-it span{display:flex;flex-direction:column;min-width:0}#enc-root .enc-it small{color:#5d6482}\n#enc-root .enc-detail{flex:1 1 48%;display:flex;flex-direction:column;gap:8px}\n#enc-root .enc-detail h3{margin:0}#enc-root .enc-sub{font-size:12px;color:#5d6482;margin:0}\n#enc-root .enc-go{padding:10px;border-radius:8px;border:0;background:#3a5bb4;color:#fff;font-size:15px;cursor:pointer}\n#enc-root .enc-go.armed{background:#c0392b}#enc-root .enc-go:disabled{background:#9aa;cursor:not-allowed}\n#enc-root .enc-empty{color:#5d6482;padding:14px}#enc-root .enc-err{color:#c0392b;margin:0}\n#enc-root .enc-msg{padding:8px 10px;border-radius:8px;background:#e8f6e8;border:1px solid #9c9}\n","js":"/* 附魔師 NPC：武器第 7 條詞綴（職業技能加乘）。數值依關卡抽卡的加成設計。 */\n(function () {\n  \"use strict\";\n  var CFG = {\n    COST: 200,          // 每次附魔／重骰要花的 Kafra 點數（PK）\n    MIN_QUALITY: 5,     // 最低品質（0 普通 1 優良 2 稀有 3 史詩 4 傳說 5 聖物＝紅色）\n    // 數值完全比照關卡內「技能卡」的加成：稀有度 0~4（普通/優良/稀有/史詩/傳說），權重同遊戲抽卡\n    RARITY_W: [55, 25, 13, 6.6, 1.5],\n    RARITY_MULT: [1, 1.25, 1.5, 2, 3]\n  };\n  // 與遊戲 xu 表相同：base＝普通卡的數值；int＝整數(1/2/3)；max＝上限\n  var ASP = {\n    dmg:      { n: \"傷害\", base: 0.2, max: 9 },\n    cd:       { n: \"冷卻縮減\", base: 0.06, max: 9 },\n    count:    { n: \"數量\", base: 1, max: 3, int: 1 },\n    targets:  { n: \"目標數量\", base: 1, max: 3, int: 1 },\n    area:     { n: \"範圍\", base: 0.12, max: 9 },\n    reach:    { n: \"射程\", base: 0.12, max: 9 },\n    pierce:   { n: \"穿透\", base: 0.02, max: 9, pierce: 1 },\n    speed:    { n: \"速度\", base: 0.15, max: 9 },\n    duration: { n: \"持續時間\", base: 0.25, max: 9 }\n  };\n  var ASPECTS = Object.keys(ASP);\n  var RNAME = [\"普通\", \"優良\", \"稀有\", \"史詩\", \"傳說\"];\n  function amount(asp, r) {\n    var d = ASP[asp];\n    if (d.int) return r >= 4 ? 3 : r >= 3 ? 2 : 1;\n    if (d.pierce) return Math.round(d.base * (r + 1) * 1e4) / 1e4;\n    return Math.round(d.base * CFG.RARITY_MULT[r] * 1e4) / 1e4;\n  }\n  function pickRarity() {\n    var w = CFG.RARITY_W, t = 0, i; for (i = 0; i < w.length; i++) t += w[i];\n    var x = Math.random() * t; for (i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }\n    return 0;\n  }\n  var R = null, A = null, T = null, sel = null, armed = 0, msg = \"\", root = null, keyH = null;\n  function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }\n  function esc(s) { return String(s == null ? \"\" : s).replace(/[&<>\"]/g, function (c) { return { \"&\": \"&amp;\", \"<\": \"&lt;\", \">\": \"&gt;\", '\"': \"&quot;\" }[c]; }); }\n  function sname(id) { if (!R) return String(id).replace(/_/g, \" \").replace(/\\b\\w/g, function (c) { return c.toUpperCase(); }); var s = R.we[id], n = s && s.name || id; try { return R.d(n); } catch (e) { return n; } }\n  function vtext(asp, v) { return ASP[asp] && ASP[asp].int ? \"+\" + v : \"+\" + Math.round(v * 1000) / 10 + \"%\"; }\n  function label(en) {\n    if (!en || !ASP[en.aspect]) return \"\";\n    return sname(en.skill) + \" \" + ASP[en.aspect].n + \" \" + vtext(en.aspect, en.value);\n  }\n  function pool(def, ch) {\n    var jobs = [];\n    try { jobs = (R.TL(def) || []).slice(); } catch (e) {}\n    if (!jobs.length) { try { jobs = R.ao(ch.job).slice(); } catch (e) { jobs = [ch.job]; } }\n    var seen = {}, out = [];\n    jobs.forEach(function (j) {\n      var list = []; try { list = R.VE(j) || []; } catch (e) {}\n      list.forEach(function (s) {\n        if (seen[s.id]) return; seen[s.id] = 1;\n        var sk = R.we[s.id]; if (!sk || !sk.create) return;\n        var asp = (R.Gu[sk.type] && R.Gu[sk.type].aspects) || [];\n        var ok = ASPECTS.filter(function (a) { return asp.indexOf(a) >= 0; });\n        if (ok.length) out.push({ id: s.id, ok: ok });\n      });\n    });\n    return out;\n  }\n  function roll(def, ch) {\n    var p = pool(def, ch); if (!p.length) return null;\n    var avail = ASPECTS.filter(function (a) { return p.some(function (x) { return x.ok.indexOf(a) >= 0; }); });\n    var aspect = avail[Math.floor(Math.random() * avail.length)];\n    var cand = p.filter(function (x) { return x.ok.indexOf(aspect) >= 0; });\n    var sk = cand[Math.floor(Math.random() * cand.length)];\n    var r = pickRarity();\n    return { skill: sk.id, aspect: aspect, value: amount(aspect, r), rarity: r };\n  }\n  function weapons() {\n    return T.inventory.filter(function (it) {\n      var d = R.Ae[it.itemId]; return d && d.slot === \"weapon\" && (it.quality || 0) >= CFG.MIN_QUALITY && R.Lo(T, it);\n    }).sort(function (a, b) { return (T.equipped.weapon === b.uid) - (T.equipped.weapon === a.uid) || (b.quality || 0) - (a.quality || 0); });\n  }\n  function fresh() { var c = R.st(A); if (c) T = c; }\n  function render() {\n    fresh();\n    var list = weapons(), cur = list.filter(function (x) { return x.uid === sel; })[0];\n    if (!cur) { sel = null; }\n    var pk = R.Ho();\n    var h = '<div class=\"enc-box\"><div class=\"enc-head\"><b>附魔師</b><span>Kafra 點數：<b>' + pk.toLocaleString() + '</b></span><button class=\"enc-x\" data-a=\"close\">✕</button></div>';\n    h += '<div class=\"enc-body\"><div class=\"enc-list\">';\n    if (!list.length) h += '<div class=\"enc-empty\">沒有可附魔的武器（需要品質達「' + esc((R.Ue && R.Ue[CFG.MIN_QUALITY] && R.Ue[CFG.MIN_QUALITY].name) || \"紅色\") + '」的武器）。</div>';\n    list.forEach(function (it) {\n      var col = \"\"; try { col = R.ia(it.quality); } catch (e) {}\n      h += '<div class=\"enc-it' + (it.uid === sel ? \" sel\" : \"\") + '\" data-uid=\"' + esc(it.uid) + '\"><img src=\"' + esc(R.Ee(it.itemId)) + '\"><span><b style=\"color:' + esc(col) + '\">' + R.Ns(R.ea(it)) + '</b><small>' + (T.equipped.weapon === it.uid ? \"裝備中 · \" : \"\") + (it.ench ? \"✦ \" + esc(label(it.ench)) : \"尚未附魔\") + '</small></span></div>';\n    });\n    h += '</div><div class=\"enc-detail\">';\n    if (!cur) h += '<div class=\"enc-empty\">選擇左邊的武器。</div>';\n    else {\n      var def = R.Ae[cur.itemId], p = pool(def, T);\n      h += '<h3>' + R.Ns(R.ea(cur)) + '</h3>';\n      h += '<p>目前第 7 條：<b>' + (cur.ench ? esc(label(cur.ench)) : \"無\") + '</b></p>';\n      h += '<p class=\"enc-sub\">可能的詞綴：職業技能的 傷害、冷卻縮減、數量、目標數量、範圍、射程、穿透、速度、持續時間（依技能類型），數值＝關卡技能卡的稀有度加成：傷害 20~60%、冷卻 6~18%、目標/數量 +1~3（依武器可用職業；候選技能 ' + p.length + ' 個）</p>';\n      var ready = pk >= CFG.COST && p.length;\n      h += '<button class=\"enc-go' + (armed ? \" armed\" : \"\") + '\" data-a=\"go\"' + (ready ? \"\" : \" disabled\") + '>' + (armed ? \"再按一次確認（扣 \" + CFG.COST + \" PK）\" : (cur.ench ? \"重骰（覆蓋舊的）· \" : \"附魔 · \") + CFG.COST + \" PK\") + '</button>';\n      if (pk < CFG.COST) h += '<p class=\"enc-err\">Kafra 點數不足。</p>';\n    }\n    if (msg) h += '<div class=\"enc-msg\">' + msg + '</div>';\n    h += '</div></div></div>';\n    root.innerHTML = h;\n  }\n  function close() {\n    if (root) { root.remove(); root = null; }\n    if (keyH) { window.removeEventListener(\"keydown\", keyH, true); keyH = null; }\n  }\n  function doRoll() {\n    fresh();\n    var cur = weapons().filter(function (x) { return x.uid === sel; })[0]; if (!cur) return;\n    if (R.Ho() < CFG.COST) { msg = \"Kafra 點數不足。\"; return; }\n    var en = roll(R.Ae[cur.itemId], T); if (!en) { msg = \"這把武器沒有可附魔的技能。\"; return; }\n    var old = cur.ench;\n    R.qw(-CFG.COST);\n    cur.ench = en;\n    R.io(T);\n    try { R.H.ui(\"ef_coin\", 0.5); } catch (e) {}\n    msg = (old ? \"舊：\" + esc(label(old)) + \"<br>\" : \"\") + \"新：<b>\" + esc(label(en)) + \"</b>\";\n  }\n  function onClick(ev) {\n    var t = ev.target.closest(\"[data-a],[data-uid]\"); if (ev.target === root) { close(); return; }\n    if (!t) return;\n    if (t.dataset.a === \"close\") { close(); return; }\n    if (t.dataset.uid) { sel = t.dataset.uid; armed = 0; msg = \"\"; render(); return; }\n    if (t.dataset.a === \"go\") {\n      if (!armed) { armed = 1; render(); setTimeout(function () { if (armed) { armed = 0; if (root) render(); } }, 4000); return; }\n      armed = 0; doRoll(); render();\n    }\n  }\n  window.__roEnch = {\n    cfg: CFG,\n    apply: function (inst, mods, talents, mk) {\n      var en = inst && inst.ench;\n      if (!en || typeof en.skill !== \"string\" || ASPECTS.indexOf(en.aspect) < 0 || typeof en.value !== \"number\" || !isFinite(en.value)) return;\n      var d = ASP[en.aspect], v = Math.max(en.value, 0);\n      v = d.int ? Math.min(Math.floor(v), d.max) : Math.min(v, Math.round(d.base * 3 * 1e4) / 1e4);\n      var m = mods[en.skill] || (mods[en.skill] = mk());\n      m[en.aspect] = (m[en.aspect] || 0) + v;\n      (talents[en.skill] || (talents[en.skill] = [])).push({ name: \"附魔\", text: label(en) });\n    },\n    line: function (inst, we, tr) {\n      var en = inst && inst.ench; if (!en || !ASP[en.aspect]) return \"\";\n      var n = en.skill; try { var sk = we && we[en.skill]; n = sk && sk.name || n; n = tr ? tr(n) : n; } catch (e) {}\n      var rc = [\"#9aa\",\"#4a8\",\"#27c\",\"#a3c\",\"#e93\"][en.rarity | 0] || \"#e93\";\n      return '<li class=\"bon-card\" style=\"border-left:3px solid ' + rc + '\">✦ 附魔 ' + esc(n) + \" \" + ASP[en.aspect].n + \" \" + vtext(en.aspect, en.value) + (en.rarity != null ? ' <i style=\"opacity:.7\">(' + RNAME[en.rarity | 0] + \")</i>\" : \"\") + \"</li>\";\n    },\n    setRefs: function (r) { R = r; },\n    open: function (a, refs) {\n      R = refs; A = a; sel = null; armed = 0; msg = \"\"; close();\n      root = document.createElement(\"div\"); root.id = \"enc-root\"; document.body.appendChild(root);\n      root.addEventListener(\"click\", onClick);\n      keyH = function (e) { if (e.key === \"Escape\") { e.stopImmediatePropagation(); e.preventDefault(); close(); } };\n      window.addEventListener(\"keydown\", keyH, true);\n      render();\n    }\n  };\n})();\n"});
