/* RO Survivors 存檔碼 MOD（獨立檔案，不修改遊戲任何檔案內容）
 * - 複製存檔碼：自動走一次遊戲的「匯出存檔」（攔截下載），可勾選要帶走的角色，
 *   壓縮後轉成存檔碼放進剪貼簿；可選「高密度」（更短）與「分段」（方便貼進聊天室）。
 * - 貼上存檔碼：把碼還原成 JSON，交給遊戲原本的「匯入存檔」流程（含檢查與自動備份）。
 * - 碼沒有加密；請只貼在自己的剪貼簿／私人筆記，或貼進「存檔保險箱」。
 * 移除方式：刪掉這個檔案與 index.html 裡載入它的那一行。 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const zh = /^zh/i.test(navigator.language || "");
  const T = (a, b) => (zh ? a : b);
  // ===== 存檔碼編碼（MOD 與保險箱共用，內容相同）=====
  // ROS1-<base64url(gzip(JSON))>            標準（ASCII）
  // ROS1Z-<中文字碼(gzip(JSON))>             高密度：每個中文字放 14 位元，字數約少 40%
  // ROS1~2/5-…  / ROS1Z~2/5-…               分段碼：第 2 段、共 5 段
  const PREFIX = "ROS1", MAXBYTES = 16 * 1024 * 1024, DENSE0 = 0x4e00;
  const b64 = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64 = t => { const s = atob(t.replace(/-/g, "+").replace(/_/g, "/")); const o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };
  function toDense(bytes) {
    const out = [String.fromCharCode(DENSE0 + (bytes.length >>> 14)), String.fromCharCode(DENSE0 + (bytes.length & 0x3fff))];
    let acc = 0, bits = 0;
    for (const b of bytes) { acc = (acc << 8) | b; bits += 8; while (bits >= 14) { out.push(String.fromCharCode(DENSE0 + ((acc >>> (bits - 14)) & 0x3fff))); bits -= 14; acc &= (1 << bits) - 1; } }
    if (bits) out.push(String.fromCharCode(DENSE0 + ((acc << (14 - bits)) & 0x3fff)));
    return out.join("");
  }
  function fromDense(s) {
    if (s.length < 2) throw new Error("short");
    const v = i => { const x = s.charCodeAt(i) - DENSE0; if (x < 0 || x > 0x3fff) throw new Error("char"); return x; };
    const len = (v(0) << 14) | v(1); if (len > MAXBYTES) throw new Error("big");
    const out = new Uint8Array(len); let acc = 0, bits = 0, n = 0;
    for (let i = 2; n < len; i++) { if (i >= s.length) throw new Error("short"); acc = (acc << 14) | v(i); bits += 14; while (bits >= 8 && n < len) { out[n++] = (acc >>> (bits - 8)) & 255; bits -= 8; acc &= (1 << bits) - 1; } }
    return out;
  }
  async function gz(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()); }
  async function gunzip(raw) {
    const ds = new DecompressionStream("gzip"), w = ds.writable.getWriter();
    w.write(raw).catch(() => {}); w.close().catch(() => {});
    const r = ds.readable.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAXBYTES) throw new Error("big"); parts.push(value); }
    return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
  }
  // 文字 → 存檔碼（陣列；size>0 時每段最多 size 個字元）
  async function encodeCodes(text, { dense = false, size = 0 } = {}) {
    const bytes = await gz(new TextEncoder().encode(text));
    const body = dense ? toDense(bytes) : b64(bytes), head = PREFIX + (dense ? "Z" : "");
    const n = size > 0 ? Math.max(1, Math.ceil(body.length / size)) : 1;
    if (n === 1) return [`${head}-${body}`];
    const per = Math.ceil(body.length / n);
    return Array.from({ length: n }, (_, k) => `${head}~${k + 1}/${n}-${body.slice(k * per, (k + 1) * per)}`);
  }
  // 存檔碼（可含多段、順序不拘、中間有空白換行）→ 文字。缺段會丟出帶 .missing 的錯誤
  async function decodeCodes(input) {
    const re = /ROS1(Z?)(?:~(\d+)\/(\d+))?-(\S+)/g, parts = new Map(); let m, dense = null, total = null, single = null;
    while ((m = re.exec(String(input)))) {
      const z = m[1] === "Z", k = m[2] ? +m[2] : 1, n = m[3] ? +m[3] : 1;
      if (dense === null) { dense = z; total = n; } else if (dense !== z || total !== n) throw new Error("mixed");
      if (n === 1 && m[2] === undefined) single = m[4]; else parts.set(k, m[4]);
    }
    if (dense === null) throw new Error("prefix");
    let body;
    if (single !== null && total === 1) body = single;
    else {
      const missing = []; for (let k = 1; k <= total; k++) if (!parts.has(k)) missing.push(k);
      if (missing.length) { const e = new Error("missing"); e.missing = missing; e.total = total; throw e; }
      body = Array.from({ length: total }, (_, i) => parts.get(i + 1)).join("");
    }
    const text = await gunzip(dense ? fromDense(body) : unb64(body)); JSON.parse(text); return text;
  }
  const CHARS = "ro-survivors.characters.v1", RUN = "ro-survivors.run.v1.", SEEN = "ro-survivors.stages-seen.v1.";
  const waitFor = async (fn, ms) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise(r => setTimeout(r, 40)); } };
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const note = t => el("p", "margin:4px 0", t);

  function panel(title, body, buttons) {
    const o = el("div", "position:fixed;inset:0;z-index:99999;background:#0009;display:flex;align-items:center;justify-content:center;padding:16px");
    const b = el("div", "background:#1d1b2e;color:#eee;border:2px solid #8a7cd8;border-radius:8px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:14px;font:14px/1.5 sans-serif");
    b.append(el("div", "font-weight:bold;margin-bottom:8px", title), ...body);
    const row = el("div", "display:flex;gap:8px;justify-content:flex-end;margin-top:10px");
    const close = () => o.remove();
    for (const [label, run] of buttons) { const x = el("button"); x.type = "button"; x.className = "ro-btn small"; x.textContent = label; x.onclick = () => run(close, x); row.append(x); }
    b.append(row); o.append(b); document.body.append(o); return { close, el: b };
  }
  const info = (title, msg) => panel(title, [note(msg)], [["OK", c => c()]]);

  // 走一次遊戲的匯出，攔截它產生的 JSON 檔（不改遊戲檔案，也不會真的下載）
  async function captureExport() {
    const btn = $("save-export"); if (!btn) throw new Error("no button");
    const blobs = [], origCreate = URL.createObjectURL, origClick = HTMLAnchorElement.prototype.click; let captured = null;
    URL.createObjectURL = function (o) { const u = origCreate.call(URL, o); if (o instanceof Blob) blobs.push([u, o]); return u; };
    HTMLAnchorElement.prototype.click = function () {
      const hit = blobs.find(([u]) => u === this.href);
      if (hit && /^ro-survivors-save-/.test(this.download || "")) { captured = hit[1]; return; }
      return origClick.apply(this, arguments);
    };
    try {
      btn.click();
      const dl = await waitFor(() => [...document.querySelectorAll("#npc-dialog button")].find(b => /JSON/i.test(b.textContent)), 3000);
      if (!dl) throw new Error("no dialog");
      dl.click();
      await waitFor(() => captured, 3000);
      if (!captured) throw new Error("no blob");
      return JSON.parse(await captured.text());
    } finally {
      URL.createObjectURL = origCreate; HTMLAnchorElement.prototype.click = origClick;
      setTimeout(() => { for (const [u] of blobs) URL.revokeObjectURL(u); }, 60000);
    }
  }

  function subset(save, ids, withAccount) {
    const all = save.data[CHARS] || [];
    if (ids.size === all.length && withAccount) return save;
    const data = {};
    for (const [k, v] of Object.entries(save.data)) {
      if (k === CHARS) data[k] = v.filter(c => ids.has(c.id));
      else if (k.startsWith(RUN) || k.startsWith(SEEN)) { if (ids.has(k.slice(k.lastIndexOf(".") + 1))) data[k] = v; }
      else if (withAccount) data[k] = v;
    }
    return { ...save, data };
  }

  async function copyCode() {
    let save;
    try { save = await captureExport(); } catch (e) { console.error("save-code-mod", e); return info(T("複製失敗", "Copy failed"), T("無法讀取存檔，請改用「匯出存檔」。", "Could not read the save. Use Export save instead.")); }
    const chars = save.data[CHARS] || [];
    const boxes = chars.map(c => { const l = el("label", "display:block;margin:2px 0"); const cb = el("input"); cb.type = "checkbox"; cb.checked = true; l.append(cb, ` ${c.name}　${c.job}　Lv.${c.level ?? "?"}`); return [c, cb, l]; });
    const accCb = el("input"); accCb.type = "checkbox"; accCb.checked = true; const accL = el("label", "display:block;margin:6px 0 2px"); accL.append(accCb, T(" 含帳號資料（倉庫、寵物、成就、外觀）", " Include account data (storage, pets, achievements, cosmetics)"));
    const dense = el("input"); dense.type = "checkbox"; dense.checked = true; const denseL = el("label", "display:block;margin:2px 0"); denseL.append(dense, T(" 高密度（用中文字編碼，字數約少 40%）", " Dense (CJK characters, ~40% fewer chars)"));
    const size = el("select"); for (const [v, t] of [[0, T("不分段", "One piece")], [2000, T("每段 2000 字（Discord）", "2000 per part")], [4500, T("每段 4500 字（LINE）", "4500 per part")], [10000, T("每段 10000 字", "10000 per part")]]) size.append(new Option(t, v));
    const sizeL = el("label", "display:block;margin:2px 0"); sizeL.append(T("分段：", "Split: "), size);
    const status = el("p", "margin:8px 0;color:#bdf");
    const warn = note(""); warn.style.color = "#fc8";
    let codes = [], seq = 0;
    const refresh = async () => {
      const my = ++seq, ids = new Set(boxes.filter(([, cb]) => cb.checked).map(([c]) => c.id));
      warn.textContent = ids.size < chars.length || !accCb.checked ? T("⚠ 這是部分存檔：在另一邊匯入時，會取代那邊整份存檔（遊戲會先自動備份）。", "⚠ Partial save: importing replaces the whole save there (the game backs up first).") : "";
      if (!ids.size) { codes = []; status.textContent = T("請至少勾選一個角色", "Pick at least one character"); return; }
      const out = await encodeCodes(JSON.stringify(subset(save, ids, accCb.checked)), { dense: dense.checked, size: +size.value });
      if (my !== seq) return; codes = out;
      const total = out.reduce((a, s) => a + s.length, 0);
      status.textContent = T(`共 ${total.toLocaleString()} 字元，${out.length} 段`, `${total.toLocaleString()} chars, ${out.length} part(s)`);
    };
    for (const e of [...boxes.map(b => b[1]), accCb, dense, size]) e.onchange = refresh;
    panel(T("複製存檔碼", "Copy save code"), [note(T("選擇要帶走的角色：", "Choose characters to take:")), ...boxes.map(b => b[2]), accL, denseL, sizeL, warn, status, note(T("碼沒有加密，請勿貼在公開場合。", "The code is NOT encrypted. Do not post it publicly."))], [
      [T("取消", "Cancel"), c => c()],
      [T("複製", "Copy"), async c => {
        if (!codes.length) return; const text = codes.join("\n\n");
        try { await navigator.clipboard.writeText(text); c(); info(T("已複製", "Copied"), T(`已複製 ${codes.length} 段存檔碼。到另一邊按「貼上存檔碼」（多段可一次全部貼上，順序不拘）。`, `Copied ${codes.length} part(s). Use "Paste save code" on the other side (paste all parts at once, any order).`)); }
        catch { c(); const ta = el("textarea", "width:100%;height:140px;box-sizing:border-box"); ta.readOnly = true; ta.value = text; panel(T("請手動複製", "Copy manually"), [ta], [["OK", cc => cc()]]); ta.focus(); ta.select(); }
      }],
    ]);
    refresh();
  }

  function pasteCode() {
    const ta = el("textarea", "width:100%;height:130px;box-sizing:border-box"); ta.placeholder = "ROS1-…";
    const msg = note(T("貼上存檔碼（多段可一次貼上），按「讀取」。之後走遊戲原本的匯入流程，會先自動備份目前存檔。", "Paste the code (all parts), press Read. The game's normal import follows, with an automatic backup."));
    panel(T("貼上存檔碼", "Paste save code"), [msg, ta], [
      [T("取消", "Cancel"), c => c()],
      [T("讀取", "Read"), async c => {
        try {
          const text = await decodeCodes(ta.value);
          const input = $("save-import-file"); if (!input) throw new Error("no input");
          const dt = new DataTransfer(); dt.items.add(new File([text], "ro-survivors-code.json", { type: "application/json" }));
          input.files = dt.files; c(); input.dispatchEvent(new Event("change", { bubbles: true }));
        } catch (e) {
          msg.style.color = "#f99";
          msg.textContent = e.missing ? T(`還缺第 ${e.missing.join("、")} 段（共 ${e.total} 段），請把缺的貼在後面再按「讀取」。`, `Missing part(s) ${e.missing.join(", ")} of ${e.total}. Paste them below and press Read again.`) : T("存檔碼無效或沒有完整複製，請重新複製。", "Invalid or incomplete code. Copy it again.");
        }
      }],
    ]);
    ta.focus();
  }

  function ensure() {
    const bar = $("save-transfer-actions"); if (!bar || bar.querySelector("[data-save-code]")) return;
    const make = (label, run, key) => { const b = el("button"); b.type = "button"; b.className = "ro-btn small"; b.dataset.saveCode = key; b.textContent = label; b.onclick = run; return b; };
    bar.append(make(T("複製存檔碼", "Copy save code"), copyCode, "copy"), make(T("貼上存檔碼", "Paste save code"), pasteCode, "paste"));
  }
  const start = () => { ensure(); new MutationObserver(ensure).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else addEventListener("DOMContentLoaded", start);
})();
