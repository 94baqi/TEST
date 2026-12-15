/* RO Survivors「技能測試場」MOD（MOD Loader 格式）
 * 廣場新增 NPC「技能測試場」：選 1 個技能＋單體／群體假人＋寶箱 5 樣(+10)＋10 次白色升級卡，打 5 分鐘看總傷害 / DPS。
 * 不寫入存檔、不給經驗與掉落；南門不受影響。遊戲版本改動導致找不到錨點時，載入器會顯示本 MOD 失敗原因，其他 MOD 照常。 */
(function () {
  "use strict";
  function get(u) { var x = new XMLHttpRequest(); x.open("GET", u, false); x.send(); return (x.status === 200 || x.status === 0) ? x.responseText : ""; }
  var html = get("index.html"), mm = html.match(/build\/main-[\w.-]+\.js/);
  if (!mm) throw new Error("index.html 找不到 build/main-*.js");
  var main = get(mm[0]);
  function cap(re, name) { var m = main.match(re); if (!m) throw new Error("遊戲主程式找不到「" + name + "」（遊戲更新過，此 MOD 需要更新）"); return m; }
  var PT = cap(/(\w+)\[s\]\|\|\(s="prontera"\);const m=\1\[s\]/, "關卡表")[1];
  var yv = cap(/async function (\w+)\(a,e,t=(\w+)\(\),s="prontera"/, "進場函式"), YV = yv[1], NR = yv[2];
  var ZI = cap(/async function (\w+)\(\.\.\.a\)\{if\(!(\w+)\)\{\2=!0;try\{await \w+\(\.\.\.a\)/, "進場守門函式")[1];
  var WE = cap(/if\((\w+)\[e\.id\]\.kind==="weapon"\)\{const t=this\.weapons/, "技能表")[1];
  var D = cap(/\$\{(\w+)\("Hueco libre"\)\}/, "翻譯函式")[1];
  var XS = cap(/runItemName\(e,t\)\{var s,n;return\(\(s=(\w+)\[t\]\)==null\?void 0:s\.name\)/, "寶箱道具表")[1];
  var ex = cap(/\{(\w+)\(\),i==="dev"\?(\w+)\(\):partyReturn\?partyReturn\(\):u==="title"\?(\w+)\(\):(\w+)\(i\)\}/, "返回廣場函式"), CL = ex[1], OS = ex[4];

  var REFS = "{WE:" + WE + ",D:" + D + ",XS:" + XS + ",ZI:" + ZI + ",NR:" + NR + ",CL:" + CL + ",OS:" + OS + "}";

  /* ===================== 頁面端程式（面板、統計、結果） ===================== */
  function panel() {
    "use strict";
    var S = window.__roST = window.__roST || {};
    var DURATION = 300, UNIT_HP = 5000, PICKS = 10;
    var SLOTS = [["potion", "藥水"], ["elixir", "萬能藥"], ["blessing", "祝福"], ["dish", "料理"], ["deity", "神器"]];
    var ASP = { dmg: "傷害", cd: "冷卻縮減", count: "數量", targets: "目標數量", area: "範圍", reach: "射程", pierce: "穿透", speed: "速度", duration: "持續時間" };
    var cfg = { skill: null, mode: "single", items: {} };
    var R = null, root = null, hud = null, ctxChar = null;
    var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    function wipeRun() {
      try { for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (k && k.indexOf("run.v1.") >= 0) { var j = null; try { j = JSON.parse(localStorage.getItem(k)); } catch (e) {} if (j && j.stage === "skill_test") localStorage.removeItem(k); } } } catch (e) {}
    }
    wipeRun(); window.addEventListener("pagehide", wipeRun);
    function tr(s) { try { return R.D(s); } catch (e) { return s; } }
    function sname(id) { var s = R.WE[id]; return tr((s && s.name) || id); }

    S.stage = function (pt) {
      if (pt.skill_test) return;
      pt.skill_test = { map: "prt_fild08", bgm: "field", waves: [{ from: 0, to: 1e9, pool: ["poring"], perSecond: 1, maxAlive: 1 }], bosses: [{ t: 99999, id: "poring" }],
        runLength: 3600, fullStart: true, jobCap: 12, jobExp: 0, hpGrowth: 1e12, mobHp: UNIT_HP / 60, mobAtk: 0, mobDmg: 0 };
    };
    function setMode(mode) {
      var w = window.__roSTpt && window.__roSTpt.skill_test.waves[0]; if (!w) return;
      if (mode === "group") { w.perSecond = 6; w.maxAlive = 40; } else { w.perSecond = 3; w.maxAlive = 1; }
    }

    function skills() {
      var out = [];
      Object.keys(R.WE).forEach(function (id) {
        var s = R.WE[id]; if (!s || s.kind !== "weapon" || !s.create) return;
        var t = s.tags || []; if (t.indexOf("basic") >= 0 || t.indexOf("buff") >= 0 || (t.length === 1 && t[0] === "buff")) return;
        out.push(id);
      });
      out.sort(function (a, b) { return sname(a) < sname(b) ? -1 : 1; });
      return out;
    }
    function items(slot) {
      var o = []; Object.keys(R.XS).forEach(function (id) { var d = R.XS[id]; if (d && d.slot === slot) o.push(id); });
      return o;
    }
    function close() { if (root) { root.remove(); root = null; } if (S.keyH) { window.removeEventListener("keydown", S.keyH, true); S.keyH = null; } }

    S.open = function (a, refs) {
      R = refs; S.R = R; ctxChar = a; close();
      root = document.createElement("div"); root.className = "rost-overlay";
      var ss = skills();
      var h = '<div class="rost-box"><h2>🧪 技能測試場</h2><p class="rost-sub">選 1 個技能，進場後用 10 次白色升級卡強化，打 5 分鐘看總傷害。不給經驗、不掉寶、不寫入存檔。</p>';
      h += '<label>技能 <input id="rost-q" placeholder="搜尋技能名稱…"></label><select id="rost-skill" size="8">' +
        ss.map(function (id) { return '<option value="' + esc(id) + '">' + esc(sname(id)) + '</option>'; }).join("") + '</select>';
      h += '<div class="rost-row"><b>怪物</b><label><input type="radio" name="rost-mode" value="single" checked> 單體（1 隻假人）</label><label><input type="radio" name="rost-mode" value="group"> 群體（同時 40 隻）</label></div>';
      h += '<div class="rost-note">怪物一律是波利（Poring），每隻固定血量 ' + UNIT_HP + '、不會攻擊；死掉立刻補。</div>';
      h += '<div class="rost-items"><b>寶箱（各 +10，白色品質；可選「不裝」）</b>' + SLOTS.map(function (p) {
        return '<label>' + p[1] + ' <select data-slot="' + p[0] + '"><option value="">不裝</option>' + items(p[0]).map(function (id) { return '<option value="' + esc(id) + '">' + esc(tr(R.XS[id].name)) + '</option>'; }).join("") + '</select></label>';
      }).join("") + '<div class="rost-note">技能專屬神祇：若該技能有，自動給 +2。</div></div>';
      h += '<div class="rost-btns"><button id="rost-go" class="rost-primary">開始測試</button><button id="rost-x">取消</button></div><div id="rost-msg" class="rost-msg"></div></div>';
      root.innerHTML = h; document.body.appendChild(root);
      var q = root.querySelector("#rost-q"), sel = root.querySelector("#rost-skill");
      q.addEventListener("input", function () { var t = q.value.trim().toLowerCase(); Array.prototype.forEach.call(sel.options, function (o) { o.hidden = t && o.textContent.toLowerCase().indexOf(t) < 0 && o.value.toLowerCase().indexOf(t) < 0; }); });
      root.querySelector("#rost-x").onclick = close;
      root.addEventListener("keydown", function (e) { e.stopPropagation(); });
      S.keyH = function (e) { if (e.key === "Escape") close(); }; window.addEventListener("keydown", S.keyH, true);
      root.querySelector("#rost-go").onclick = function () {
        if (!sel.value) { root.querySelector("#rost-msg").textContent = "請先選一個技能"; return; }
        cfg.skill = sel.value; cfg.mode = root.querySelector('input[name="rost-mode"]:checked').value; cfg.items = {};
        Array.prototype.forEach.call(root.querySelectorAll("select[data-slot]"), function (s) { if (s.value) cfg.items[s.dataset.slot] = s.value; });
        close(); launch();
      };
    };
    function launch() {
      S.pending = { skill: cfg.skill, mode: cfg.mode, items: cfg.items };
      S.stage(window.__roSTpt); setMode(cfg.mode);
      R.ZI(ctxChar, null, R.NR(), "skill_test");
    }

    /* ---------------- 進場後：設定戰場 ---------------- */
    S.hook = function (W, a, s, refs) {
      if (s !== "skill_test") return;
      R = refs || R; ctxChar = a;
      var P = S.pending || { skill: null, mode: "single", items: {} };
      var st = { W: W, a: a, P: P, t0: 0, started: false, ended: false, total: 0, bins: [], kills0: 0, picks: [], iv: 0 };
      S.cur = st;
      // 無經驗、無升級、無寶箱、無掉落
      W.gainExp = function () {}; W.eliteEvery = 1e9; W.hordeEvery = 1e9; W.nextEliteAt = 1e9; W.nextHordeAt = 1e9;
      var sp0 = W.spawnEnemy.bind(W);
      W.spawnEnemy = function () { var u = sp0.apply(null, arguments); if (u && !(u.def && u.def.boss)) { u.maxHp = u.hp = UNIT_HP; u.damage = 0; u.elite = false; } return u; }; W.localStageLoot = false; W.tryOpenChest = function () {}; W.syncSkillDeity = function () {};
      // 清掉所有預設技能，只留測試技能
      W.weapons = []; W.slots = []; W.basicAttack = null;
      if (P.skill) W.addWeapon(P.skill);
      var w = W.weapons[0];
      // 寶箱
      SLOTS.forEach(function (p) {
        var id = P.items[p[0]]; if (!id) return; var d = R.XS[id]; if (!d) return;
        var v = d.range[0]; if (d.unit) v = Math.round(v);
        W.runItems.grant({ slot: p[0], item: id, vals: Array(11).fill(v), quality: 0 });
      });
      var deity = false;
      try { deity = W.skillDeitySkills().indexOf(P.skill) >= 0; } catch (e) {}
      if (deity) W.runItems.slots.set("skill", { item: P.skill, vals: [1, 1, 1], quality: 0 });
      st.deity = deity;
      try { W.recomputeStats(); W.hp = W.stats.maxHp; } catch (e) {}
      // 傷害統計
      var orig = W.damageEnemy.bind(W);
      W.damageEnemy = function (e, t, o) { var h0 = e.hp, r = orig(e, t, o); if (st.started && !st.ended) { var d = Math.max(0, Math.min(h0, h0 - e.hp)); if (d > 0) record(st, d); } return r; };
      wipeRun();
      W.state = "levelup";   // 暫停，先選卡
      pickPhase(st, w);
    };
    function record(st, d) {
      st.total += d; var b = Math.floor((st.W.time - st.t0) / 30); if (b < 0) b = 0; if (b > 9) b = 9; st.bins[b] = (st.bins[b] || 0) + d;
    }

    /* ---------------- 10 次升級卡自選 ---------------- */
    function choicesFor(W, w) {
      var seen = {}, out = [];
      for (var i = 0; i < 1500; i++) {
        var u = null; try { u = w.rollTower(0, W); } catch (e) { u = null; }
        if (!u) continue;
        var head = (u.parts && u.parts[0]) || u; var k = head.aspect === "effect" ? "effect:" + head.effect : head.aspect;
        if (!seen[k]) { seen[k] = 1; out.push({ key: k, up: u }); }
      }
      return out;
    }
    function fmt(p) { var v = p.amount; return (p.aspect === "count" || p.aspect === "targets" || (Math.abs(v - Math.round(v)) < 1e-9 && v >= 1)) ? "+" + Math.round(v) : "+" + Math.round(v * 1000) / 10 + "%"; }
    function label(w, c) {
      var parts = c.up.parts || [c.up];
      return parts.map(function (p) {
        if (p.aspect === "effect") { if (p.text) return tr(p.text); var e = (w.effects || []).filter(function (x) { return x.key === p.effect; })[0]; return tr(e ? e.label : p.effect) + " " + fmt(p); }
        return (ASP[p.aspect] || p.aspect) + " " + fmt(p);
      }).join(" ＋ ");
    }
    function pickPhase(st, w) {
      var W = st.W, box = document.createElement("div"); box.className = "rost-overlay"; document.body.appendChild(box);
      function render() {
        var n = st.picks.length;
        if (n >= PICKS) { box.remove(); startTimer(st); return; }
        var ch = choicesFor(W, w);
        var h = '<div class="rost-box"><h2>升級卡 ' + (n + 1) + ' / ' + PICKS + '</h2><p class="rost-sub">' + esc(sname(st.P.skill)) + '　（皆為普通品質，任選一張）</p><div class="rost-cards">' +
          ch.map(function (c, i) { return '<button class="rost-card" data-i="' + i + '">' + esc(label(w, c)) + '</button>'; }).join("") + '</div>' +
          (ch.length ? '' : '<div class="rost-note">已無可選卡片（皆已達上限）</div><button class="rost-card" data-skip="1">略過</button>') +
          '<div class="rost-hist">已選：' + (st.picks.length ? st.picks.map(esc).join("、") : "（無）") + '</div>' +
          '<div class="rost-btns"><button data-quit="1">放棄並返回廣場</button></div></div>';
        box.innerHTML = h;
        Array.prototype.forEach.call(box.querySelectorAll(".rost-card"), function (b) {
          b.onclick = function () {
            if (b.dataset.skip) { st.picks.push("（略過）"); render(); return; }
            var c = ch[+b.dataset.i]; w.applyUpgrade(c.up); st.picks.push(label(w, c)); try { W.recomputeStats(); } catch (e) {} render();
          };
        });
        var qb = box.querySelector("[data-quit]"); if (qb) qb.onclick = function () { box.remove(); leave(st); };
      }
      box.addEventListener("keydown", function (e) { e.stopPropagation(); });
      render();
    }

    /* ---------------- 計時 / HUD ---------------- */
    function startTimer(st) {
      var W = st.W; st.t0 = W.time; st.kills0 = W.kills || 0; st.started = true; W.state = "playing";
      hud = document.createElement("div"); hud.className = "rost-hud"; document.body.appendChild(hud);
      st.iv = setInterval(function () {
        if (!S.cur || S.cur !== st || st.ended) return;
        try { W.hp = W.stats.maxHp; } catch (e) {}
        wipeRun();
        var el = W.time - st.t0; if (el < 0) el = 0;
        if (el >= DURATION) { finish(st); return; }
        var left = Math.max(0, DURATION - el);
        hud.textContent = "技能測試　剩餘 " + Math.floor(left / 60) + ":" + ("0" + Math.floor(left % 60)).slice(-2) + "　累計傷害 " + Math.round(st.total).toLocaleString() + "　DPS " + Math.round(st.total / Math.max(1, el)).toLocaleString();
      }, 200);
    }
    function finish(st) {
      st.ended = true; clearInterval(st.iv); if (hud) { hud.remove(); hud = null; } var W = st.W; W.state = "levelup";
      var dur = Math.min(DURATION, W.time - st.t0), kills = (W.kills || 0) - st.kills0, dps = st.total / Math.max(1, dur);
      var bins = []; for (var i = 0; i < Math.ceil(DURATION / 30); i++) bins.push(st.bins[i] || 0);
      var mx = Math.max.apply(null, bins.concat([1]));
      var P = st.P, itemTxt = SLOTS.filter(function (p) { return P.items[p[0]]; }).map(function (p) { return p[1] + ":" + tr(R.XS[P.items[p[0]]].name) + " +10"; }).join("、") || "無";
      var txt = "【技能測試】" + sname(P.skill) + "\n怪物：" + (P.mode === "group" ? "群體 40 隻" : "單體 1 隻") + "（Poring，每隻 " + UNIT_HP + " HP）\n" +
        "升級卡(10，普通)：" + st.picks.join("、") + "\n寶箱：" + itemTxt + (st.deity ? "、技能神祇 +2" : "") + "\n" +
        "總傷害：" + Math.round(st.total).toLocaleString() + "\nDPS：" + Math.round(dps).toLocaleString() + "\n擊殺：" + kills + "\n每 30 秒傷害：" + bins.map(function (b) { return Math.round(b); }).join(" / ");
      var svg = '<svg viewBox="0 0 320 90" class="rost-chart">' + bins.map(function (b, i) { var hh = Math.round(b / mx * 70); return '<rect x="' + (i * 32 + 3) + '" y="' + (80 - hh) + '" width="26" height="' + hh + '" rx="2"></rect><text x="' + (i * 32 + 16) + '" y="89">' + (i * 30 + 30) + '</text>'; }).join("") + '</svg>';
      var box = document.createElement("div"); box.className = "rost-overlay";
      box.innerHTML = '<div class="rost-box"><h2>測試結果</h2><div class="rost-sub">' + esc(sname(P.skill)) + '　' + (P.mode === "group" ? "群體" : "單體") + '</div>' +
        '<div class="rost-big">總傷害 <b>' + Math.round(st.total).toLocaleString() + '</b>　DPS <b>' + Math.round(dps).toLocaleString() + '</b>　擊殺 <b>' + kills + '</b></div>' + svg +
        '<div class="rost-note">圖：每 30 秒傷害（橫軸為秒）</div><textarea readonly rows="8">' + esc(txt) + '</textarea>' +
        '<div class="rost-btns"><button id="rost-copy" class="rost-primary">複製結果</button><button id="rost-again">再測一次（同設定）</button><button id="rost-back">返回廣場</button></div></div>';
      document.body.appendChild(box);
      box.addEventListener("keydown", function (e) { e.stopPropagation(); });
      box.querySelector("#rost-copy").onclick = function (e) { var b = e.target; var ta = box.querySelector("textarea"); try { navigator.clipboard.writeText(txt).then(function () { b.textContent = "已複製 ✓"; }, function () { ta.select(); document.execCommand("copy"); b.textContent = "已複製 ✓"; }); } catch (x) { ta.select(); document.execCommand("copy"); b.textContent = "已複製 ✓"; } };
      box.querySelector("#rost-back").onclick = function () { box.remove(); leave(st); };
      box.querySelector("#rost-again").onclick = function () { box.remove(); cleanup(st); S.pending = st.P; S.stage(window.__roSTpt); setMode(st.P.mode); R.CL(); R.ZI(st.a, null, R.NR(), "skill_test"); };
    }
    function cleanup(st) { st.ended = true; clearInterval(st.iv); if (hud) { hud.remove(); hud = null; } }
    function leave(st) { cleanup(st); wipeRun(); S.cur = null; R.CL(); R.OS(st.a.id); }
  }

  var css = ".rost-overlay{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;font:14px/1.5 system-ui,sans-serif}" +
    ".rost-box{background:#1d2230;color:#eee;border:2px solid #6c8cff;border-radius:10px;padding:16px 18px;width:min(520px,94vw);max-height:92vh;overflow:auto}" +
    ".rost-box h2{margin:0 0 4px;font-size:18px}.rost-sub{color:#aab;margin:0 0 8px}.rost-note{color:#98a;font-size:12px;margin:4px 0}" +
    ".rost-box select,.rost-box input[type=text],.rost-box input:not([type]),.rost-box textarea{background:#11141d;color:#eee;border:1px solid #445;border-radius:5px;padding:4px;width:100%;box-sizing:border-box}" +
    ".rost-box label{display:block;margin:6px 0}.rost-row{margin:8px 0}.rost-row label{display:inline-block;margin-right:12px}.rost-row input,.rost-items select{width:auto}.rost-items label{display:flex;gap:8px;align-items:center;justify-content:space-between}.rost-items select{flex:1}" +
    ".rost-btns{display:flex;gap:8px;margin-top:12px;justify-content:flex-end}.rost-btns button,.rost-card{background:#2c3550;color:#fff;border:1px solid #556;border-radius:6px;padding:7px 12px;cursor:pointer;font-size:14px}.rost-primary{background:#3b6cff!important}" +
    ".rost-cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}.rost-card{text-align:left;padding:10px}.rost-card:hover{background:#3b4a7a}.rost-hist{margin-top:10px;font-size:12px;color:#9ab;word-break:break-all}" +
    ".rost-msg{color:#ff9a9a;margin-top:6px}.rost-big{font-size:16px;margin:8px 0}.rost-big b{color:#ffd76a}.rost-chart{width:100%;background:#11141d;border-radius:6px}.rost-chart rect{fill:#6c8cff}.rost-chart text{fill:#aab;font-size:8px;text-anchor:middle}" +
    ".rost-hud{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9999;background:rgba(0,0,0,.65);color:#fff;border:1px solid #6c8cff;border-radius:6px;padding:4px 12px;font:13px system-ui,sans-serif;pointer-events:none}";

  var edits = [
    ["async function " + YV + "(a,e,t=" + NR + "(),s=\"prontera\"", "window.__roSTpt=" + PT + ";window.__roST&&window.__roST.stage(" + PT + ");async function " + YV + "(a,e,t=" + NR + "(),s=\"prontera\""],
    ["W.standaloneParty=localParty,", "W.standaloneParty=localParty,window.__roST&&window.__roST.hook&&window.__roST.hook(W,a,s," + REFS + "),"],
    ['ce.addNpc("captain","npc_knight"', 'ce.addNpc("skilltest","npc_librarian","技能測試場","與技能測試場交談",320,440,3,()=>window.__roST.open(e,' + REFS + ')),ce.addNpc("captain","npc_knight"']
  ];
  edits.forEach(function (e) { var c = main.split(e[0]).length - 1; if (c !== 1) throw new Error("主程式錨點出現 " + c + " 次（需恰好 1 次）：" + e[0].slice(0, 50)); });

  ROMODS.register({ id: "skilltest", name: "技能測試場", version: "1", data: { main: edits, css: css, js: "(" + panel.toString() + ")();" } });
})();
