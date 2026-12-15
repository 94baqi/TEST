/* RO Survivors「技能測試場」MOD v2（MOD Loader 格式）
 * 廣場 NPC「技能測試場」：選 1 個技能＋單體／群體（總血量 50 萬）＋寶箱 5 樣(+10)＋15 次白色升級卡，打 5 分鐘看總傷害 / DPS。
 * 地圖＝普隆德拉原野（第一關）。不給經驗、不掉寶、不寫入存檔、無任何事件怪；南門不受影響。
 * 遊戲版本改動導致找不到錨點時，載入器會顯示本 MOD 失敗原因，其他 MOD 照常。 */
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
  var lv = cap(/(\w+)\(\),(\w+)\(U,void 0,B,e\);return\}/, "離開廣場進場流程"), WS = lv[1];
  var AN = cap(/:\{\.\.\.(\w+)\};if\(t\)return t\(B\)/, "預設難度")[1];
  var RE = cap(/(\w+)\.icons\.get\(we\[a\.classDef\.start\]\.icon\)/, "圖示庫")[1];

  var REFS = "{WE:" + WE + ",D:" + D + ",XS:" + XS + ",ZI:" + ZI + ",NR:" + NR + ",CL:" + CL + ",OS:" + OS + ",WS:" + WS + ",AN:" + AN + ",RE:" + RE + "}";

  /* ===================== 頁面端程式（面板、統計、結果） ===================== */
  function panel() {
    "use strict";
    var S = window.__roST = window.__roST || {};
    var DURATION = 300, TOTAL_HP = 500000, GROUP_N = 40, PICKS = 15;
    var SLOTS = [["potion", "藥水"], ["elixir", "萬能藥"], ["blessing", "祝福"], ["dish", "料理"], ["deity", "神器"]];
    var ASP = { dmg: "傷害", cd: "冷卻縮減", count: "數量", targets: "目標數量", area: "範圍", reach: "射程", pierce: "穿透", speed: "速度", duration: "持續時間" };
    var TAGS = { projectile: "投射", melee: "近戰", ground: "地面", aura: "範圍", orbit: "環繞", ranged_strike: "遠擊", magic: "魔法", physical: "物理", hybrid: "混合", single: "單體", area: "範圍", multi: "多目標", pierce: "穿透", return: "回力", persistent: "持續", burst: "爆發", cast: "詠唱", fire: "火", water: "水", wind: "風", earth: "地", holy: "聖", ghost: "念", neutral: "無屬性" };
    var Q_COLOR = "#8fa0c0";
    var cfg = { skill: null, mode: "single", items: {} };
    var R = null, root = null, hud = null, ctxChar = null;
    var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    function tr(s) { try { return R.D(s); } catch (e) { return s; } }
    function sname(id) { var s = R.WE[id]; return tr((s && s.name) || id); }
    function icon(id) { try { return R.RE.icons.get(R.WE[id].icon) || ""; } catch (e) { return ""; } }
    function tagText(id) { var t = (R.WE[id] && R.WE[id].tags) || [], seen = {}, o = []; t.join("/").split("/").forEach(function (x) { if (TAGS[x] && !seen[x]) { seen[x] = 1; o.push(TAGS[x]); } }); return o.slice(0, 5).join("・"); }
    function wipeRun() {
      try { for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (k && k.indexOf("run.v1.") >= 0) { var j = null; try { j = JSON.parse(localStorage.getItem(k)); } catch (e) {} if (j && j.stage === "skill_test") localStorage.removeItem(k); } } } catch (e) {}
    }
    wipeRun(); window.addEventListener("pagehide", wipeRun);
    function unitHp(mode) { return mode === "group" ? Math.round(TOTAL_HP / GROUP_N) : TOTAL_HP; }
    function nfmt(n) { return Math.round(n).toLocaleString(); }

    /* ---------------- 關卡：以「普隆德拉原野」為底 ---------------- */
    S.stage = function (pt) {
      if (pt.skill_test) return;
      var base = pt.prontera || {};
      pt.skill_test = Object.assign({}, base, { waves: [{ from: 0, to: 1e9, pool: ["poring"], perSecond: 3, maxAlive: 1 }], bosses: [{ t: 99999, id: "poring" }],
        runLength: 3600, fullStart: true, jobExp: 0, hpGrowth: 1e12, mobHp: 1, mobAtk: 0, mobDmg: 0, ramp: undefined, mobCurve: undefined, climb: undefined, hpClimb: undefined });
    };
    function setMode(mode) {
      var pt = window.__roSTpt; if (!pt || !pt.skill_test) return;
      var w = pt.skill_test.waves[0];
      if (mode === "group") { w.perSecond = 20; w.maxAlive = GROUP_N; } else { w.perSecond = 3; w.maxAlive = 1; }
    }
    function skills() {
      var out = [];
      Object.keys(R.WE).forEach(function (id) {
        var s = R.WE[id]; if (!s || s.kind !== "weapon" || !s.create) return;
        var t = s.tags || []; if (t.indexOf("basic") >= 0 || t.indexOf("buff") >= 0) return;
        out.push(id);
      });
      out.sort(function (a, b) { return sname(a) < sname(b) ? -1 : 1; });
      return out;
    }
    function itemsOf(slot) { var o = []; Object.keys(R.XS).forEach(function (id) { var d = R.XS[id]; if (d && d.slot === slot) o.push(id); }); return o; }
    function itemVals(d) { var v = d.range[0]; if (d.unit) v = Math.round(v); return Array(11).fill(v); }
    function itemText(id) {
      try { var d = R.XS[id], v = itemVals(d), t = d.stack ? 1 - v.reduce(function (o, s) { return o * (1 - s); }, 1) : v.reduce(function (o, s) { return o + s; }, 0); return String(d.text(t)).replace(/<[^>]+>/g, ""); } catch (e) { return ""; }
    }
    function mk(cls, h) { var e = document.createElement("div"); e.className = cls; if (h != null) e.innerHTML = h; return e; }
    function close() { if (root) { root.remove(); root = null; } if (S.keyH) { window.removeEventListener("keydown", S.keyH, true); S.keyH = null; } }
    function guardKeys(node) { ["keydown", "keyup", "keypress"].forEach(function (t) { node.addEventListener(t, function (e) { e.stopPropagation(); }); }); }

    /* ---------------- 進場前設定面板 ---------------- */
    S.open = function (a, refs) {
      R = refs; S.R = R; ctxChar = a; close();
      root = mk("overlay rost-ov");
      var ss = skills();
      var h = '<div class="ro-window rost-win"><div class="ro-title">技能測試場</div><div class="ro-body rost-body">' +
        '<div class="rost-left"><div class="rost-h">① 選擇技能 <small>（' + ss.length + '）</small></div><input class="rost-search" placeholder="搜尋技能名稱…"><div class="rost-list">' +
        ss.map(function (id) { return '<div class="choice rost-skill" data-id="' + esc(id) + '"><img src="' + esc(icon(id)) + '" alt=""><div><b>' + esc(sname(id)) + '</b><small>' + esc(tagText(id)) + '</small></div></div>'; }).join("") + '</div></div>' +
        '<div class="rost-right"><div class="rost-sel" id="rost-sel"><span class="rost-muted">尚未選擇技能</span></div>' +
        '<div class="rost-h">② 測試怪物 <small>（波利・不攻擊・普隆德拉原野）</small></div><div class="rost-modes">' +
        '<button class="ro-btn active" data-mode="single"><b>單體</b><small>1 隻 ・ 500,000 HP</small></button>' +
        '<button class="ro-btn" data-mode="group"><b>群體</b><small>' + GROUP_N + ' 隻 ・ 共 500,000 HP<br>（每隻 ' + nfmt(unitHp("group")) + '）</small></button></div>' +
        '<div class="rost-h">③ 寶箱 <small>（各 +10 ・ 白色品質）</small></div><div class="rost-chests">' +
        SLOTS.map(function (p) { return '<div class="rost-chest"><label>' + p[1] + '</label><select data-slot="' + p[0] + '"><option value="">不裝</option>' + itemsOf(p[0]).map(function (id) { return '<option value="' + esc(id) + '">' + esc(tr(R.XS[id].name)) + '</option>'; }).join("") + '</select><small data-eff="' + p[0] + '"></small></div>'; }).join("") + '</div>' +
        '<div class="rost-note">④ 進場後自選 ' + PICKS + ' 張普通品質升級卡，然後測試 5 分鐘。技能專屬神祇若存在，自動 +2。</div></div>' +
        '</div><div class="btn-row pad"><span class="rost-msg" id="rost-msg"></span><span class="spacer"></span><button class="ro-btn" id="rost-x">取消</button><button class="ro-btn primary" id="rost-go">開始測試</button></div></div>';
      root.innerHTML = h; document.body.appendChild(root); guardKeys(root);
      var q = root.querySelector(".rost-search"), list = root.querySelector(".rost-list"), selBox = root.querySelector("#rost-sel");
      q.addEventListener("input", function () { var t = q.value.trim().toLowerCase(); Array.prototype.forEach.call(list.children, function (r) { r.style.display = (!t || r.textContent.toLowerCase().indexOf(t) >= 0 || r.dataset.id.toLowerCase().indexOf(t) >= 0) ? "" : "none"; }); });
      list.addEventListener("click", function (e) {
        var r = e.target.closest(".rost-skill"); if (!r) return;
        Array.prototype.forEach.call(list.children, function (c) { c.classList.remove("focus"); }); r.classList.add("focus"); cfg.skill = r.dataset.id;
        selBox.innerHTML = '<img src="' + esc(icon(cfg.skill)) + '" alt=""><div><b>' + esc(sname(cfg.skill)) + '</b><small>' + esc(tagText(cfg.skill)) + '</small></div>';
      });
      root.querySelector(".rost-modes").addEventListener("click", function (e) {
        var b = e.target.closest("[data-mode]"); if (!b) return; cfg.mode = b.dataset.mode;
        Array.prototype.forEach.call(root.querySelectorAll("[data-mode]"), function (x) { x.classList.toggle("active", x === b); });
      });
      Array.prototype.forEach.call(root.querySelectorAll("select[data-slot]"), function (s) {
        s.addEventListener("change", function () { root.querySelector('[data-eff="' + s.dataset.slot + '"]').textContent = s.value ? itemText(s.value) : ""; });
      });
      root.querySelector("#rost-x").onclick = close;
      S.keyH = function (e) { if (e.key === "Escape") close(); }; window.addEventListener("keydown", S.keyH, true);
      root.querySelector("#rost-go").onclick = function () {
        if (!cfg.skill) { root.querySelector("#rost-msg").textContent = "請先選一個技能"; return; }
        cfg.items = {};
        Array.prototype.forEach.call(root.querySelectorAll("select[data-slot]"), function (s) { if (s.value) cfg.items[s.dataset.slot] = s.value; });
        close(); S.pending = { skill: cfg.skill, mode: cfg.mode, items: cfg.items }; start(S.pending);
      };
    };
    function start(P) {
      S.stage(window.__roSTpt); setMode(P.mode);
      R.WS(); R.ZI(ctxChar, void 0, Object.assign({}, R.AN), "skill_test");
    }

    /* ---------------- 進場後：設定戰場 ---------------- */
    S.hook = function (W, a, s, refs) {
      if (s !== "skill_test") return;
      R = refs || R; ctxChar = a;
      var P = S.pending || { skill: null, mode: "single", items: {} };
      var st = { W: W, a: a, P: P, t0: 0, started: false, ended: false, total: 0, bins: [], kills0: 0, picks: [], iv: 0 };
      S.cur = st;
      var HP = unitHp(P.mode);
      // 無經驗、無升級、無寶箱、無事件怪
      var set = function (k, v) { try { W[k] = v; } catch (e) {} }, nop = function () {};
      set("gainExp", nop); set("localStageLoot", false); set("tryOpenChest", nop); set("syncSkillDeity", nop);
      set("openingDue", false); set("eliteEvery", 1e9); set("hordeEvery", 1e9); set("nextEliteAt", 1e9); set("nextHordeAt", 1e9); set("horde", nop); set("openingWave", function () { return 0; });
      var sp0 = W.spawnEnemy.bind(W);
      W.spawnEnemy = function () { var u = sp0.apply(null, arguments); if (u && !(u.def && u.def.boss)) { u.maxHp = u.hp = HP; u.damage = 0; u.elite = false; } return u; };
      // 只留測試技能
      W.weapons = []; W.slots = []; W.basicAttack = null;
      if (P.skill) W.addWeapon(P.skill);
      // 寶箱
      SLOTS.forEach(function (p) {
        var id = P.items[p[0]]; if (!id) return; var d = R.XS[id]; if (!d) return;
        W.runItems.grant({ slot: p[0], item: id, vals: itemVals(d), quality: 0 });
      });
      var deity = false;
      try { deity = W.skillDeitySkills().indexOf(P.skill) >= 0; } catch (e) {}
      if (deity) W.runItems.slots.set("skill", { item: P.skill, vals: [1, 1, 1], quality: 0 });
      st.deity = deity;
      try { W.recomputeStats(); W.hp = W.stats.maxHp; } catch (e) {}
      // 傷害統計（以實際扣掉的血量計）
      var orig = W.damageEnemy.bind(W);
      W.damageEnemy = function (e, t, o) { var h0 = e.hp, r = orig(e, t, o); if (st.started && !st.ended) { var d = Math.max(0, Math.min(h0, h0 - e.hp)); if (d > 0) record(st, d); } return r; };
      wipeRun();
      W.state = "levelup";   // 暫停，先選卡
      pickPhase(st);
    };
    function record(st, d) {
      st.total += d; var b = Math.floor((st.W.time - st.t0) / 30); if (b < 0) b = 0; if (b > 9) b = 9; st.bins[b] = (st.bins[b] || 0) + d;
    }

    /* ---------------- 15 次升級卡自選 ---------------- */
    function choicesFor(W, w) {
      var seen = {}, out = [];
      for (var i = 0; i < 1500; i++) {
        var u = null; try { u = w.rollTower(0, W); } catch (e) { u = null; }
        if (!u) continue;
        var head = (u.parts && u.parts[0]) || u; var k = head.aspect === "effect" ? "effect:" + head.effect : head.aspect;
        if (!seen[k]) { seen[k] = 1; out.push({ key: k, up: u }); }
      }
      var ord = ["dmg", "cd", "count", "targets", "area", "reach", "pierce", "speed", "duration"];
      out.sort(function (a, b) { var x = ord.indexOf(a.key), y = ord.indexOf(b.key); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
      return out;
    }
    function fmt(p) { var v = p.amount; return (p.aspect === "count" || p.aspect === "targets" || (Math.abs(v - Math.round(v)) < 1e-9 && v >= 1)) ? "+" + Math.round(v) : "+" + Math.round(v * 1000) / 10 + "%"; }
    function parts(w, c) {
      return (c.up.parts || [c.up]).map(function (p) {
        if (p.aspect === "effect") { if (p.text) return { name: "特效", val: tr(p.text) }; var e = (w.effects || []).filter(function (x) { return x.key === p.effect; })[0]; return { name: tr(e ? e.label : p.effect), val: fmt(p) }; }
        return { name: ASP[p.aspect] || p.aspect, val: fmt(p) };
      });
    }
    function label(w, c) { return parts(w, c).map(function (x) { return x.name + " " + x.val; }).join(" ＋ "); }
    function rebuild(st) {
      var W = st.W; W.weapons = []; W.slots = []; W.addWeapon(st.P.skill); var w = W.weapons[0];
      st.picks.forEach(function (p) { w.applyUpgrade(p.up); }); try { W.recomputeStats(); } catch (e) {} return w;
    }
    function pickPhase(st) {
      var W = st.W, w = W.weapons[0], box = mk("rost-pick");
      document.body.appendChild(box); guardKeys(box);
      function render() {
        var n = st.picks.length;
        if (n >= PICKS) { box.remove(); startTimer(st); return; }
        var ch = choicesFor(W, w), agg = {};
        st.picks.forEach(function (p) { var k = p.name; agg[k] = (agg[k] || 0) + 1; });
        var h = '<div class="rost-pick-in"><div class="rost-pick-head"><div class="rost-pick-t">升級卡　' + (n + 1) + ' / ' + PICKS + '</div>' +
          '<div class="rost-pick-s"><img src="' + esc(icon(st.P.skill)) + '" alt="">' + esc(sname(st.P.skill)) + '　<span>自由選擇・普通品質・僅限此技能正常戰鬥中會出現的卡</span></div>' +
          '<div class="rost-prog">' + Array.apply(null, Array(PICKS)).map(function (_, i) { return '<i class="' + (i < n ? "on" : "") + '"></i>'; }).join("") + '</div></div>' +
          '<div class="rost-cards">' + ch.map(function (c, i) {
            var ps = parts(w, c);
            return '<div class="pk-slot" style="--q:' + Q_COLOR + ';--i:' + i + '"><button class="pk-card" data-i="' + i + '"><span class="pk-key">' + (i + 1) + '</span><span class="pk-badge">普通</span>' +
              '<span class="pk-art"><img src="' + esc(icon(st.P.skill)) + '" alt=""></span><b class="pk-name">' + esc(ps[0].name) + '</b>' +
              '<ul class="pk-lines">' + ps.map(function (x) { return '<li><b>' + esc(x.val) + '</b></li>'; }).join("") + '</ul></button></div>';
          }).join("") + (ch.length ? "" : '<button class="ro-btn" data-skip="1">已無可選卡片，略過</button>') + '</div>' +
          '<div class="rost-hist">' + (n ? Object.keys(agg).map(function (k) { return '<span class="rost-chip">' + esc(k) + (agg[k] > 1 ? ' ×' + agg[k] : '') + '</span>'; }).join("") : '<span class="rost-muted">已選的卡會顯示在這裡</span>') + '</div>' +
          '<div class="rost-pick-btns"><button class="ro-btn" data-undo="1"' + (n ? '' : ' disabled') + '>↶ 上一步</button><button class="ro-btn" data-quit="1">放棄並返回廣場</button></div></div>';
        box.innerHTML = h;
        Array.prototype.forEach.call(box.querySelectorAll(".pk-card"), function (b) {
          b.onclick = function () {
            var c = ch[+b.dataset.i]; w.applyUpgrade(c.up); st.picks.push({ up: c.up, label: label(w, c), name: parts(w, c)[0].name }); try { W.recomputeStats(); } catch (e) {} render();
          };
        });
        var sk = box.querySelector("[data-skip]"); if (sk) sk.onclick = function () { st.picks.push({ up: { aspect: "dmg", amount: 0, rarity: 0 }, label: "（略過）", name: "略過" }); render(); };
        box.querySelector("[data-undo]").onclick = function () { if (!st.picks.length) return; st.picks.pop(); w = rebuild(st); render(); };
        box.querySelector("[data-quit]").onclick = function () { box.remove(); leave(st); };
      }
      render();
    }

    /* ---------------- 計時 / HUD ---------------- */
    function startTimer(st) {
      var W = st.W; st.t0 = W.time; st.kills0 = W.kills || 0; st.started = true; W.state = "playing";
      hud = mk("rost-hud"); document.body.appendChild(hud);
      st.iv = setInterval(function () {
        if (!S.cur || S.cur !== st || st.ended) return;
        try { W.hp = W.stats.maxHp; } catch (e) {}
        wipeRun();
        var el = W.time - st.t0; if (el < 0) el = 0;
        if (el >= DURATION) { finish(st); return; }
        var left = Math.max(0, DURATION - el);
        hud.innerHTML = '<span>⏱ <b>' + Math.floor(left / 60) + ':' + ('0' + Math.floor(left % 60)).slice(-2) + '</b></span><span>總傷害 <b>' + nfmt(st.total) + '</b></span><span>DPS <b>' + nfmt(st.total / Math.max(1, el)) + '</b></span><span>擊殺 <b>' + ((W.kills || 0) - st.kills0) + '</b></span>';
      }, 200);
    }
    function finish(st) {
      st.ended = true; clearInterval(st.iv); if (hud) { hud.remove(); hud = null; } var W = st.W; W.state = "levelup";
      var P = st.P, dur = Math.min(DURATION, W.time - st.t0), kills = (W.kills || 0) - st.kills0, dps = st.total / Math.max(1, dur);
      var bins = []; for (var i = 0; i < Math.ceil(DURATION / 30); i++) bins.push(st.bins[i] || 0);
      var mx = Math.max.apply(null, bins.concat([1])), mono = P.mode === "group" ? "群體 " + GROUP_N + " 隻（共 " + nfmt(TOTAL_HP) + " HP，每隻 " + nfmt(unitHp("group")) + "）" : "單體 1 隻（" + nfmt(TOTAL_HP) + " HP）";
      var itemTxt = SLOTS.filter(function (p) { return P.items[p[0]]; }).map(function (p) { return p[1] + "：" + tr(R.XS[P.items[p[0]]].name) + " +10"; });
      if (st.deity) itemTxt.push("技能神祇 +2");
      var agg = {}; st.picks.forEach(function (p) { agg[p.name] = (agg[p.name] || 0) + 1; });
      var cards = Object.keys(agg).map(function (k) { return k + " ×" + agg[k]; }).join("、");
      var txt = "【技能測試】" + sname(P.skill) + "\n怪物：波利，" + mono + "\n升級卡(" + PICKS + "，普通)：" + cards + "\n寶箱：" + (itemTxt.join("、") || "無") + "\n" +
        "總傷害：" + nfmt(st.total) + "\nDPS：" + nfmt(dps) + "\n擊殺：" + kills + "\n每 30 秒傷害：" + bins.map(nfmt).join(" / ");
      var bars = bins.map(function (b, i) { var hh = Math.round(b / mx * 78); return '<g><rect x="' + (i * 32 + 4) + '" y="' + (86 - hh) + '" width="24" height="' + Math.max(1, hh) + '" rx="3"></rect><text x="' + (i * 32 + 16) + '" y="99">' + (i * 30 + 30) + '</text></g>'; }).join("");
      var box = mk("overlay rost-ov");
      box.innerHTML = '<div class="ro-window rost-win rost-res"><div class="ro-title">測試結果</div><div class="ro-body">' +
        '<div class="rost-sel"><img src="' + esc(icon(P.skill)) + '" alt=""><div><b>' + esc(sname(P.skill)) + '</b><small>' + esc(mono) + '</small></div></div>' +
        '<div class="rost-stats"><div class="go-box"><div class="go-box-title">總傷害</div><div class="rost-num">' + nfmt(st.total) + '</div></div>' +
        '<div class="go-box"><div class="go-box-title">DPS</div><div class="rost-num">' + nfmt(dps) + '</div></div>' +
        '<div class="go-box"><div class="go-box-title">擊殺</div><div class="rost-num">' + kills + '</div></div></div>' +
        '<div class="go-box"><div class="go-box-title">每 30 秒傷害 <b>秒</b></div><svg viewBox="0 0 320 104" class="rost-chart">' + bars + '</svg></div>' +
        '<div class="go-box"><div class="go-box-title">升級卡 ' + PICKS + ' 張</div><div class="rost-hist">' + Object.keys(agg).map(function (k) { return '<span class="rost-chip">' + esc(k) + ' ×' + agg[k] + '</span>'; }).join("") + '</div>' +
        '<div class="go-box-title" style="margin-top:6px">寶箱</div><div class="rost-hist">' + (itemTxt.length ? itemTxt.map(function (t) { return '<span class="rost-chip">' + esc(t) + '</span>'; }).join("") : '<span class="rost-muted">無</span>') + '</div></div>' +
        '<textarea class="rost-ta" readonly rows="5">' + esc(txt) + '</textarea></div>' +
        '<div class="btn-row pad"><button class="ro-btn" id="rost-back">返回廣場</button><span class="spacer"></span><button class="ro-btn" id="rost-again">再測一次</button><button class="ro-btn primary" id="rost-copy">複製結果</button></div></div>';
      document.body.appendChild(box); guardKeys(box);
      box.querySelector("#rost-copy").onclick = function (e) { var b = e.target, ta = box.querySelector("textarea"); var ok = function () { b.textContent = "已複製 ✓"; }; try { navigator.clipboard.writeText(txt).then(ok, function () { ta.select(); document.execCommand("copy"); ok(); }); } catch (x) { ta.select(); document.execCommand("copy"); ok(); } };
      box.querySelector("#rost-back").onclick = function () { box.remove(); leave(st); };
      box.querySelector("#rost-again").onclick = function () { box.remove(); cleanup(st); S.cur = null; wipeRun(); R.CL(); S.pending = st.P; start(st.P); };
    }
    function cleanup(st) { st.ended = true; clearInterval(st.iv); if (hud) { hud.remove(); hud = null; } }
    function leave(st) { cleanup(st); wipeRun(); S.cur = null; R.CL(); R.OS(st.a.id); }
  }

  var css = ".rost-ov{z-index:14}.rost-win{width:min(760px,96vw);max-height:94vh;display:flex;flex-direction:column}.rost-win .ro-body{overflow:auto}" +
    ".rost-body{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:640px){.rost-body{grid-template-columns:1fr}}" +
    ".rost-h{font-weight:900;color:var(--ro-blue-3);margin:2px 0 6px;font-size:var(--fs-lg)}.rost-h small{font-weight:600;color:var(--ro-muted);font-size:var(--fs-sm)}" +
    ".rost-search{width:100%;box-sizing:border-box;padding:7px 10px;margin-bottom:6px;border:1px solid var(--ro-line);border-radius:10px;font:inherit;color:var(--ro-text);background:#fff}" +
    ".rost-list{height:330px;overflow:auto;display:flex;flex-direction:column;gap:5px;padding:2px 4px 2px 2px}.rost-skill{padding:5px 10px;gap:10px}.rost-skill img{width:28px;height:28px}.rost-skill b{color:var(--ro-blue-3)}.rost-skill small,.rost-sel small{display:block;color:var(--ro-muted);font-size:var(--fs-sm)}" +
    ".rost-skill.focus{border-color:var(--ro-blue-1);border-left-color:var(--ro-blue-2);background:linear-gradient(#eef3ff,#dfe8ff)}" +
    ".rost-sel{display:flex;gap:10px;align-items:center;min-height:44px;padding:8px 10px;margin-bottom:8px;border-radius:12px;background:#fff;border:1px solid var(--ro-line);box-shadow:0 1px 2px #24304f14}.rost-sel img{width:36px;height:36px;image-rendering:pixelated}.rost-sel b{color:var(--ro-blue-3);font-size:var(--fs-xl)}.rost-muted{color:var(--ro-muted);font-size:var(--fs-md)}" +
    ".rost-modes{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}.rost-modes .ro-btn{margin:0;padding:8px 6px;line-height:1.35}.rost-modes small{display:block;font-weight:600;color:inherit;opacity:.8;font-size:var(--fs-sm)}.rost-modes .ro-btn.active small{opacity:.95}" +
    ".rost-chests{display:flex;flex-direction:column;gap:5px}.rost-chest{display:grid;grid-template-columns:54px 1fr;gap:2px 8px;align-items:center}.rost-chest label{font-weight:800;color:var(--ro-blue-2)}.rost-chest select{padding:4px 6px;border:1px solid var(--ro-line);border-radius:8px;font:inherit;color:var(--ro-text);background:#fff;min-width:0}.rost-chest small{grid-column:2;color:var(--ro-muted);font-size:var(--fs-sm);min-height:0}" +
    ".rost-note{margin-top:8px;color:var(--ro-muted);font-size:var(--fs-sm)}.rost-msg{color:#c0392b;font-weight:800}" +
    ".rost-pick{position:fixed;inset:0;z-index:14;display:flex;align-items:center;justify-content:center;overflow:auto;background:radial-gradient(circle at 50% 45%,#101834f0,#000000fa 72%);animation:fade-in .3s ease-out}" +
    ".rost-pick-in{display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;max-width:980px}.rost-pick-t{font-size:var(--fs-3xl);font-weight:900;color:#fff;text-shadow:0 2px 0 #1d2d57,0 0 14px #6f8fd8;text-align:center}" +
    ".rost-pick-s{display:flex;align-items:center;justify-content:center;gap:8px;color:#e8f0ff;font-weight:800;text-shadow:var(--outline);flex-wrap:wrap}.rost-pick-s img{width:24px;height:24px;image-rendering:pixelated}.rost-pick-s span{font-weight:600;color:#aebce0;font-size:var(--fs-sm)}" +
    ".rost-prog{display:flex;gap:4px;justify-content:center;margin-top:8px}.rost-prog i{width:18px;height:6px;border-radius:3px;background:#ffffff30}.rost-prog i.on{background:linear-gradient(#a6c2f7,#4d6fbf);box-shadow:0 0 6px #6f8fd8}" +
    ".rost-cards{display:flex;flex-wrap:wrap;gap:22px;justify-content:center;padding:18px 6px 6px}.rost-cards .pk-slot{width:150px}.rost-cards .pk-card{min-height:190px;padding:24px 10px 12px;width:100%}.rost-cards .pk-art{width:64px;height:64px}.rost-cards .pk-art img{width:40px;height:40px}.rost-cards .pk-name{font-size:var(--fs-lg)}.rost-cards .pk-lines{list-style:none;margin:2px 0 0;padding:0;color:var(--ro-blue-3);font-size:var(--fs-lg)}" +
    ".rost-hist{display:flex;flex-wrap:wrap;gap:5px;justify-content:center}.rost-chip{padding:2px 9px;border-radius:10px;font-size:var(--fs-sm);font-weight:800;color:var(--ro-blue-3);background:linear-gradient(#fff,#e2e8f7);border:1px solid #a3b2db}.rost-pick .rost-hist{max-width:760px}" +
    ".rost-pick-btns{display:flex;gap:10px}.rost-pick-btns .ro-btn{margin:0}" +
    ".rost-hud{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9;display:flex;gap:14px;padding:5px 16px;border-radius:12px;background:var(--hud-panel);border:1px solid var(--ro-border);box-shadow:var(--hud-shadow);color:var(--ro-text);font-size:var(--fs-md);font-weight:700;pointer-events:none;white-space:nowrap}.rost-hud b{color:var(--ro-blue-3);font-size:var(--fs-lg)}" +
    ".rost-res .go-box{margin-top:8px}.rost-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.rost-stats .go-box{margin-top:0;text-align:center}.rost-num{font-size:var(--fs-2xl);font-weight:900;color:var(--ro-blue-3)}" +
    ".rost-chart{width:100%;display:block;max-height:150px}.rost-chart rect{fill:#6f8fd8;stroke:#3a5bb4;stroke-width:1}.rost-chart text{fill:#6c7896;font-size:8px;text-anchor:middle}" +
    ".rost-ta{width:100%;box-sizing:border-box;margin-top:8px;padding:8px;border-radius:10px;border:1px solid var(--ro-line);background:#fff;color:var(--ro-text);font:12px/1.5 system-ui,sans-serif;resize:none}";

  var edits = [
    ["async function " + YV + "(a,e,t=" + NR + "(),s=\"prontera\"", "window.__roSTpt=" + PT + ";window.__roST&&window.__roST.stage(" + PT + ");async function " + YV + "(a,e,t=" + NR + "(),s=\"prontera\""],
    ["W.standaloneParty=localParty,", "W.standaloneParty=localParty,window.__roST&&window.__roST.hook&&window.__roST.hook(W,a,s," + REFS + "),"],
    ['ce.addNpc("captain","npc_knight"', 'ce.addNpc("skilltest","npc_librarian","技能測試場","與技能測試場交談",320,440,3,()=>window.__roST.open(e,' + REFS + ')),ce.addNpc("captain","npc_knight"']
  ];
  edits.forEach(function (e) { var c = main.split(e[0]).length - 1; if (c !== 1) throw new Error("主程式錨點出現 " + c + " 次（需恰好 1 次）：" + e[0].slice(0, 50)); });

  ROMODS.register({ id: "skilltest", name: "技能測試場", version: "2", data: { main: edits, css: css, js: "(" + panel.toString() + ")();" } });
})();
