/* RO Survivors MOD 載入器（modloader）
 * 用法：玩家開啟 mod-loader.html 而不是 index.html。本載入器完全不修改任何既有檔案：
 *   讀取 mods/manifest.json 列出的 MOD → 每個 MOD 獨立套用補丁（記憶體內）→ 交給遊戲執行。
 * 每個 MOD 獨立成敗：某個 MOD 壞了只會跳過它，其他照常，並在畫面左下角與 Console 報告是哪個 MOD、哪一步出錯。
 * 關閉：?nomods=1 全關；?nomod=p2p,ench 關指定 MOD；?mods=a-mod.js,b-mod.js 臨時指定清單。
 */
(function () {
  "use strict";
  var G = window.ROMODS = window.ROMODS || {};
  var pending = null;
  G.register = function (def) { pending = def; };
  var S = G.status = [];                 // 每個 MOD 一筆：{file,id,name,state:"ok|skipped|failed|off",stage,error}
  G.state = "init";

  function qs(k) { try { var m = new RegExp("[?&]" + k + "=([^&]*)").exec(location.search); return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; } }
  function has(k) { try { return new RegExp("[?&]" + k + "\\b").test(location.search); } catch (e) { return false; } }
  function get(url) {
    var x = new XMLHttpRequest(); x.open("GET", url, false);
    try { x.send(null); } catch (e) { throw new Error("連線失敗：" + url.replace(/^.*\//, "")); }
    if (x.status !== 200 || !x.responseText) throw new Error("讀不到 " + url.replace(/^.*\//, "") + "（HTTP " + x.status + "）");
    return x.responseText;
  }
  function once(text, edits, label) {
    var spans = [];
    edits.forEach(function (e, n) {
      var olds = Array.isArray(e[0]) ? e[0] : [e[0]], old = null;
      for (var i = 0; i < olds.length; i++) if (text.split(olds[i]).length === 2) { old = olds[i]; break; }
      if (old === null) {
        var c = text.split(olds[0]).length - 1;
        throw new Error(label + " 第 " + (n + 1) + " 個補丁對不上（" + (c ? "片段出現 " + c + " 次，需要剛好 1 次" : "找不到片段") + "）：" + olds[0].slice(0, 48).replace(/\s+/g, " ") + "…");
      }
      var at = text.indexOf(old); spans.push([at, at + old.length, e[1]]);
    });
    spans.sort(function (a, b) { return a[0] - b[0]; });
    var out = "", pos = 0;
    for (var k = 0; k < spans.length; k++) {
      if (spans[k][0] < pos) throw new Error(label + " 的補丁片段互相重疊");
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
  function msg(e) { return (e && e.message) ? e.message : String(e); }

  // ── 報告面板（左下角小標籤）──
  var REPORT_JS = "(" + function (S) {
    function bad(x) { return x.state === "failed"; }
    function show() {
      var nb = S.filter(bad).length, ok = S.filter(function (x) { return x.state === "ok"; }).length;
      var d = document.createElement("div");
      d.id = "romods-chip";
      d.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:2147483000;font:12px/1.4 system-ui,sans-serif;color:#fff;background:" + (nb ? "#b3261e" : "#1e6b3a") + ";border-radius:14px;padding:3px 10px;cursor:pointer;opacity:.92;max-width:92vw";
      d.textContent = nb ? "⚠ MOD " + nb + " 個失敗（點我看原因）" : "MOD " + ok + " 個已啟用";
      var box = null;
      d.onclick = function () {
        if (box) { box.remove(); box = null; return; }
        box = document.createElement("div");
        box.style.cssText = "position:fixed;left:8px;bottom:40px;z-index:2147483001;font:12px/1.5 system-ui,sans-serif;background:#111;color:#eee;border:1px solid #444;border-radius:8px;padding:8px 12px;max-width:min(560px,92vw);max-height:60vh;overflow:auto";
        box.innerHTML = "<b>MOD 載入器</b><br>" + S.map(function (x) {
          var icon = x.state === "ok" ? "✅" : x.state === "failed" ? "❌" : "⏭";
          var t = icon + " <b>" + (x.name || x.id || x.file) + "</b> <span style='opacity:.6'>(" + x.file + ")</span>";
          if (x.state === "failed") t += "<br><span style='color:#ffb4ab'>　" + (x.stage || "") + "：" + String(x.error).replace(/[<&]/g, function (c) { return c === "<" ? "&lt;" : "&amp;"; }) + "</span>";
          if (x.state === "skipped" || x.state === "off") t += " <span style='opacity:.7'>" + (x.error || "") + "</span>";
          return t;
        }).join("<br>") + "<br><span style='opacity:.6'>失敗的 MOD 已自動略過，遊戲與其他 MOD 照常運作。</span>";
        document.body.appendChild(box);
      };
      document.body.appendChild(d);
      if (!nb) setTimeout(function () { d.style.transition = "opacity 1s"; d.style.opacity = "0"; setTimeout(function () { d.remove(); }, 1100); }, 5000);
    }
    if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
  } + ")(" + "__STATUS__" + ");";
  function reportScript() { return "<script>" + REPORT_JS.replace("__STATUS__", function () { return JSON.stringify(S); }).replace(/<\/script/gi, "<\\/script") + "<\/script>"; }

  function run() {
    var base = new URL("./", location.href).href, pageUrl = new URL("index.html", base).href;
    var html;
    try { html = get(pageUrl); } catch (e) { G.state = "error: " + msg(e); location.replace(pageUrl); return; }

    // 1. 決定要載入哪些 MOD
    var files = [], offAll = "";
    try { if (has("nomods")) offAll = "網址有 nomods"; else if (localStorage.getItem("ro-mods-off") === "1") offAll = "localStorage 設定關閉"; } catch (e) {}
    var crashed = ""; try { crashed = sessionStorage.getItem("ro-mods-fail") || ""; } catch (e) {}
    if (crashed) offAll = "上次載入 MOD 後遊戲啟動失敗（當時啟用：" + crashed + "），本次先用原版";
    if (!offAll) {
      var listQ = qs("mods");
      if (listQ) files = listQ.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      else {
        try {
          var man = JSON.parse(get(base + "mods/manifest.json"));
          files = Array.isArray(man) ? man : (man.mods || []);
        } catch (e) { S.push({ file: "mods/manifest.json", id: "manifest", name: "清單", state: "failed", stage: "讀取清單", error: msg(e) + "（沒有 MOD 可載入）" }); }
      }
    }
    var offList = (qs("nomod") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);

    // 2. 載入每個 MOD 檔
    var defs = [], ids = {};
    files.forEach(function (f) {
      var st = { file: f, id: f.replace(/(-mod)?\.js$/, ""), name: "", state: "off", stage: "", error: "" };
      S.push(st);
      if (offList.indexOf(st.id) >= 0 || offList.indexOf(f) >= 0) { st.error = "網址 nomod 指定關閉"; return; }
      try {
        var code = get(new URL("mods/" + f, base).href);
        pending = null;
        try { (0, eval)(code + "\n//# sourceURL=" + new URL("mods/" + f, base).href); }
        catch (e) { throw new Error("檔案本身有錯誤：" + msg(e)); }
        if (!pending || !pending.data) throw new Error("檔案沒有呼叫 ROMODS.register（不是 MOD 檔，或檔案不完整）");
        var d = pending; pending = null;
        if (ids[d.id]) throw new Error("與另一個 MOD 的 id「" + d.id + "」重複");
        ids[d.id] = 1; st.id = d.id; st.name = d.name || d.id;
        defs.push({ def: d, st: st });
      } catch (e) { st.state = "failed"; st.stage = "載入檔案"; st.error = msg(e); }
    });

    // 3. 逐一在記憶體內套補丁；每個 MOD 獨立（失敗就整個略過）
    var W = { main: null, files: {}, html: html, css: [], js: [], mainChanged: false };
    var mainUrl = null, dir = null, tagInfo = null;
    function findMain() {
      var tags = html.match(/<script\b[^>]*\btype=["']module["'][^>]*>\s*<\/script>/gi) || [];
      if (tags.length !== 1) throw new Error("index.html 的模組腳本數量不是 1（上游改版？）");
      var m = /\bsrc=["']([^"']*\/build\/main-[^"']+\.js)["']/.exec(tags[0]);
      if (!m) throw new Error("找不到遊戲主程式的 script 標籤");
      mainUrl = new URL(m[1], pageUrl).href; dir = new URL("../", mainUrl).href; tagInfo = tags[0];
    }
    var active = [];
    defs.forEach(function (it) {
      var d = it.def, st = it.st, data = d.data || {};
      try {
        if (data.skipIf && html.indexOf(data.skipIf) >= 0) { st.state = "skipped"; st.error = "網站已內建此功能，不需載入"; return; }
        if (!mainUrl) { if (!window.Blob || !URL.createObjectURL) throw new Error("瀏覽器太舊"); findMain(); }
        var hasMain = (data.main || []).length > 0, mainNew = W.main, htmlNew = W.html;
        if (hasMain) { if (W.main === null) W.main = get(mainUrl); mainNew = once(W.main, data.main, "遊戲主程式"); }
        if ((data.html || []).length) htmlNew = once(W.html, data.html, "index.html");
        var fileNew = {};
        Object.keys(data.files || {}).forEach(function (k) {
          var spec = data.files[k], cur = W.files[k] || { code: get(dir + k), replaced: false, changed: false };
          if (spec.replace != null) {
            if (cur.replaced) throw new Error("與其他 MOD 衝突：" + k + " 已被取代過");
            if (cur.changed) throw new Error("與其他 MOD 衝突：" + k + " 已被其他 MOD 修改，無法整檔取代");
            var have = exportsOf(cur.code), mine = exportsOf(spec.replace);
            Object.keys(have).forEach(function (n) { if (!mine[n]) throw new Error(k + " 的取代版本缺少匯出：" + n + "（上游改版？）"); });
            fileNew[k] = { code: spec.replace, replaced: true, changed: true };
          } else if (spec.edits) {
            if (cur.replaced) throw new Error("與其他 MOD 衝突：" + k + " 已被整檔取代");
            fileNew[k] = { code: once(cur.code, spec.edits, k), replaced: false, changed: true };
          }
        });
        // 全部成功才提交
        if (hasMain) { W.main = mainNew; W.mainChanged = true; }
        W.html = htmlNew;
        Object.keys(fileNew).forEach(function (k) { W.files[k] = fileNew[k]; });
        if (data.css) W.css.push(data.css);
        if (data.js) W.js.push({ id: d.id, js: data.js });
        st.state = "ok"; active.push(d.id);
      } catch (e) { st.state = "failed"; st.stage = "套用補丁"; st.error = msg(e); }
    });

    // 4. 組出頁面並交給遊戲
    var anyChange = active.length > 0;
    G.state = offAll ? "off: " + offAll : "active: " + (active.join(", ") || "（無）");
    if (offAll) S.push({ file: "—", id: "all", name: "全部 MOD", state: "off", stage: "", error: offAll });
    var out;
    if (!anyChange) out = html;
    else {
      var cut = W.html.indexOf(tagInfo);
      if (cut < 0) { G.state = "error: 定位 script 標籤失敗"; out = html; S.forEach(function (x) { if (x.state === "ok") { x.state = "failed"; x.stage = "組裝頁面"; x.error = "定位遊戲主程式 script 標籤失敗"; } }); }
      else {
        var map = { imports: {} }, n = 0;
        if (W.mainChanged) { map.imports[mainUrl] = blob(rewrite(W.main, mainUrl)); n++; }
        Object.keys(W.files).forEach(function (k) { if (W.files[k].changed) { var u = dir + k; map.imports[u] = blob(rewrite(W.files[k].code, u)); n++; } });
        var css = W.css.join("\n");
        var js = W.js.map(function (x) {
          return "<script>try{" + x.js.replace(/<\/script/gi, "<\\/script") + "\n}catch(e){(window.ROMODS=window.ROMODS||{}).runtimeError&&ROMODS.runtimeError(" + JSON.stringify(x.id) + ",e);console.error('[MOD " + x.id + "] 執行錯誤',e)}<\/script>";
        }).join("");
        var inject = (css ? '<style id="ro-mods-css">' + css + "</style>" : "") + (n ? '<script type="importmap">' + JSON.stringify(map) + "<\/script>" : "") + js;
        var entry = W.mainChanged
          ? '<script type="module">import(' + JSON.stringify(mainUrl) + ').catch(function(e){try{sessionStorage.setItem("ro-mods-fail",' + JSON.stringify(active.join(",")) + ')}catch(x){};console.error("[RO MOD] 啟用 MOD 後遊戲載入失敗，改回原版",e);location.reload()})<\/script>'
          : tagInfo;
        out = W.html.slice(0, cut) + inject + entry + W.html.slice(cut + tagInfo.length);
      }
    }
    // 把報告面板加在頁面最後（</body> 前）
    var rep = reportScript(), bi = out.lastIndexOf("</body>");
    out = bi >= 0 ? out.slice(0, bi) + rep + out.slice(bi) : out + rep;
    if (S.some(function (x) { return x.state === "failed"; })) {
      try { console.group("[RO MOD] 載入結果"); S.forEach(function (x) { (x.state === "failed" ? console.error : console.log)((x.state === "ok" ? "✅ " : x.state === "failed" ? "❌ " : "⏭ ") + x.file + (x.error ? "｜" + x.stage + "｜" + x.error : "")); }); console.groupEnd(); } catch (e) {}
    } else { try { console.log("[RO MOD] " + G.state); } catch (e) {} }
    document.write(out);
  }
  try { run(); }
  catch (e) {
    G.state = "error: " + msg(e);
    try { console.error("[RO MOD] 載入器錯誤，改開原版：", e); } catch (x) {}
    location.replace(new URL("index.html", location.href).href);
  }
})();
