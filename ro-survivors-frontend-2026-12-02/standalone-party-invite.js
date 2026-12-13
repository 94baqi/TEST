// 本檔由 ip-party/build.mjs 產生（原始碼在 ip-party/src/）。包含：加入 IP、純網頁房主（WebRTC）、房主用的訪客大廳與組隊伺服器。

// <define:process.argv>
var define_process_argv_default = [];

// <define:process.env>
var define_process_env_default = {};

// ip-party/src/shims/inject.js
var timer = (id) => ({ id, unref() {
  return this;
}, ref() {
  return this;
}, [Symbol.toPrimitive]: () => id });
var raw = (t) => t && typeof t === "object" ? t.id : t;
var setTimeout = (fn, ms, ...a) => timer(globalThis.setTimeout(fn, ms, ...a));
var setInterval = (fn, ms, ...a) => timer(globalThis.setInterval(fn, ms, ...a));
var clearTimeout = (t) => globalThis.clearTimeout(raw(t));
var clearInterval = (t) => globalThis.clearInterval(raw(t));
var enc = new TextEncoder();
var dec = new TextDecoder();
var Bytes = class extends Uint8Array {
  toString(e) {
    if (e === "base64url") {
      let s = "";
      for (const b of this) s += String.fromCharCode(b);
      return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    return dec.decode(this);
  }
};
var Buffer = {
  from: (v) => Bytes.from(typeof v === "string" ? enc.encode(v) : v),
  concat: (list) => {
    const out = new Bytes(list.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of list) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  },
  alloc: (n) => new Bytes(n)
};

// ip-party/src/invite.js
import { validRoomCode as validRoomCode2, PARTY_VERSION as PARTY_VERSION2 } from "./standalone-party-protocol.js";

// ip-party/src/shims/http.js
var Emitter = class {
  constructor() {
    this.l = {};
  }
  on(e, f) {
    (this.l[e] ??= []).push(f);
    return this;
  }
  once(e, f) {
    return this.on(e, f);
  }
  listeners(e) {
    return [...this.l[e] ?? []];
  }
  removeAllListeners(e) {
    if (e) delete this.l[e];
    else this.l = {};
    return this;
  }
  emit(e, ...a) {
    for (const f of this.listeners(e)) f.call(this, ...a);
    return true;
  }
};
var http_default = {
  createServer(handler) {
    const server = new Emitter();
    server.handle = handler;
    server.listen = () => {
      throw new Error("browser host does not listen");
    };
    server.close = (cb) => cb?.();
    server.address = () => ({ port: 0 });
    return server;
  }
};

// ip-party/src/shims/crypto.js
var randomBytes = (n) => {
  const b = Buffer.alloc(n);
  crypto.getRandomValues(b);
  return b;
};
var randomUUID = () => crypto.randomUUID();
var timingSafeEqual = (a, b) => {
  if (a.length !== b.length) throw new RangeError("length");
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
};

// ip-party/src/shims/node.js
var fileURLToPath = (u) => String(u);
var resolve = (...p) => p.join("/");

// ip-party/src/shims/ws.js
var WebSocket = class {
  static OPEN = 1;
  constructor(tx) {
    this.tx = tx;
    this.readyState = 1;
    this.bufferedAmount = 0;
    this.l = {};
  }
  on(e, f) {
    (this.l[e] ??= []).push(f);
    return this;
  }
  emit(e, ...a) {
    for (const f of [...this.l[e] ?? []]) f(...a);
  }
  send(d) {
    if (this.readyState === 1) this.tx.send(String(d));
  }
  close(code = 1e3, reason = "") {
    if (this.readyState >= 2) return;
    this.readyState = 3;
    try {
      this.tx.close(code, reason);
    } catch {
    }
    queueMicrotask(() => this.emit("close", code, reason));
  }
  terminate() {
    this.close(1006, "");
  }
  ping() {
    queueMicrotask(() => {
      if (this.readyState === 1) this.emit("pong");
    });
  }
  _in(d) {
    if (this.readyState === 1) this.emit("message", d, false);
  }
  _gone(code, reason) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close", code, reason);
  }
};
var WebSocketServer = class {
  constructor() {
    this.clients = /* @__PURE__ */ new Set();
    this.l = {};
  }
  on(e, f) {
    (this.l[e] ??= []).push(f);
    return this;
  }
  emit(e, ...a) {
    for (const f of [...this.l[e] ?? []]) f(...a);
  }
  handleUpgrade(req, socket, head, cb) {
    const ws = new WebSocket(socket.tx);
    this.clients.add(ws);
    ws.on("close", () => this.clients.delete(ws));
    socket.attach(ws);
    cb(ws);
  }
  close(cb) {
    cb?.();
  }
};

// server/party-server.mjs
import {
  PARTY_VERSION,
  PARTY_LIMIT,
  PARTY_MAX_PACKET,
  PARTY_DEFAULT_TRIP,
  PARTY_HOST_MESSAGES,
  PARTY_TO_HOST,
  validatePartyProfile,
  validatePartyTrip,
  validateBattleData,
  validateSharedPartyLoot,
  validRoomCode,
  partyText
} from "./standalone-party-protocol.js";
function partyOriginMatcher(entries) {
  const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
  const exact = /* @__PURE__ */ new Set(), patterns = [];
  for (const entry of entries) {
    const match = /^(https?):\/\/(\*\.)?((?:[a-z0-9-]+\.)*[a-z0-9-]+)(:\d{1,5})?$/i.exec(entry);
    if (!match || match[2] && !match[3].includes(".")) throw new Error(`Invalid ALLOWED_ORIGINS entry: ${entry}`);
    const scheme = match[1].toLowerCase(), host2 = match[3].toLowerCase(), port = match[4] ?? "";
    if (!match[2]) {
      exact.add(`${scheme}://${host2}${port}`);
      continue;
    }
    patterns.push(new RegExp(`^${scheme}://${label}\\.${host2.replace(/[.-]/g, "\\$&")}${port}$`));
  }
  return (origin) => typeof origin === "string" && (exact.has(origin.toLowerCase()) || patterns.some((pattern) => pattern.test(origin.toLowerCase())));
}
var PARTY_CLOSE = Object.freeze({ replaced: 4001, slow: 4002, rate: 4003 });
function createPartyServer({ origins = [], allowLocal = true, maxRooms = 32, reconnectMs = 3e4, runReconnectMs = 18e4, roomLifetimeMs = 6 * 60 * 60 * 1e3, now = Date.now, log: log2 = () => {
} } = {}) {
  if (!Number.isInteger(maxRooms) || maxRooms < 1 || maxRooms > 1024) throw new RangeError("MAX_ROOMS must be an integer between 1 and 1024");
  if (!allowLocal && !origins.length) throw new Error("ALLOWED_ORIGINS is required in production");
  const rooms = /* @__PURE__ */ new Map(), limits = /* @__PURE__ */ new Map(), listed = partyOriginMatcher(origins);
  const allowedOrigin = (origin) => listed(origin) || allowLocal && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin ?? "");
  const opaque = () => randomBytes(24).toString("base64url");
  const graceOf = (room) => room.phase === "running" ? Math.max(reconnectMs, runReconnectMs) : reconnectMs;
  const sameToken = (a, b) => typeof a === "string" && typeof b === "string" && /^[A-Za-z0-9_-]{32}$/.test(b) && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const errors = { bad_request: 400, missing: 404, full: 409, started: 409, name_taken: 409, capacity: 503, rate: 429, upgrade_required: 426 };
  const fail2 = (code) => {
    throw Object.assign(Error(code), { code });
  };
  const live = (member) => member?.ws?.readyState === WebSocket.OPEN;
  function send(member, message) {
    if (!live(member)) return false;
    if (member.ws.bufferedAmount > PARTY_MAX_PACKET * 2) {
      member.ws.close(PARTY_CLOSE.slow, "slow connection");
      return false;
    }
    member.ws.send(JSON.stringify(message));
    return true;
  }
  const memberView = (member) => ({ mid: member.mid, name: member.profile.name, look: member.profile.look });
  const view = (room) => ({
    id: room.monitorId,
    v: room.version,
    code: room.code,
    phase: room.phase,
    leader: room.leader,
    host: room.host,
    trip: room.trip,
    run: room.run,
    members: [...room.members.values()].map((member) => ({ ...memberView(member), online: live(member), ready: member.ready }))
  });
  const broadcast = (room, message, except = 0) => {
    for (const member of room.members.values()) if (member.mid !== except) send(member, message);
  };
  const announce = (room) => broadcast(room, { t: "room", room: view(room) });
  const active = (room) => [...room.members.values()].filter((member) => member.running && live(member));
  const nextHost = (room) => {
    const list = active(room);
    return list.find((member) => !member.away) ?? list[0];
  };
  function handHost(room, member, why, except = 0) {
    room.host = member.mid;
    broadcast(room, { t: "runHost", mid: member.mid, ...why ? { why } : {} }, except);
  }
  function rebalance(room, except = 0) {
    if (room.phase !== "running") return;
    const host2 = room.members.get(room.host);
    if (!host2?.running || !live(host2) || !host2.away) return;
    const next = active(room).find((member) => !member.away);
    if (next) handHost(room, next, "away", except);
  }
  function limited(key, amount, maximum, windowMs) {
    const time = now(), old = limits.get(key);
    const entry = old && time - old.at < windowMs ? old : { at: time, count: 0 };
    entry.count += amount;
    limits.set(key, entry);
    return entry.count > maximum;
  }
  function credentials(room, member) {
    return { v: room.version, code: room.code, mid: member.mid, token: member.token, room: view(room) };
  }
  function add(room, profile) {
    if (room.phase !== "lobby") fail2("started");
    if (room.members.size >= PARTY_LIMIT) fail2("full");
    if ([...room.members.values()].some((member2) => member2.profile.name.toLowerCase() === profile.name.toLowerCase())) fail2("name_taken");
    const member = { mid: room.nextMid++, profile, token: opaque(), ws: null, ready: false, running: false, away: false, disconnectedAt: now(), lastSeenAt: now() };
    room.members.set(member.mid, member);
    return member;
  }
  function remove(room, member) {
    if (!room.members.delete(member.mid)) return;
    member.running = false;
    broadcast(room, { t: "runLeave", mid: member.mid });
    const candidate = nextHost(room), online = [...room.members.values()].filter(live);
    if (room.leader === member.mid) room.leader = (online[0] ?? [...room.members.values()][0])?.mid ?? 0;
    if (room.host === member.mid && candidate) handHost(room, candidate);
    announce(room);
    if (!room.members.size) rooms.delete(room.code);
  }
  function disconnected(room, member, socket) {
    if (member.ws !== socket) return;
    member.ws = null;
    member.disconnectedAt = now();
    member.ready = false;
    const wasRunning = member.running;
    member.running = false;
    if (wasRunning) {
      broadcast(room, { t: "runLeave", mid: member.mid });
      if (room.host === member.mid) {
        const next = nextHost(room);
        if (next) handHost(room, next);
      }
    }
    announce(room);
  }
  async function body(request) {
    let size = 0, chunks = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 16384) fail2("bad_request");
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      fail2("bad_request");
    }
  }
  const server = http_default.createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (origin && !allowedOrigin(origin)) {
      response.writeHead(403);
      response.end();
      return;
    }
    if (origin) response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "content-type");
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    const json = (status, value) => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(value));
    };
    const path = new URL(request.url, "http://localhost").pathname;
    if (request.method === "GET" && path === "/health") {
      const at = now();
      const roomDetails = [...rooms.values()].map((room) => ({
        id: room.monitorId,
        createdAt: new Date(room.createdAt).toISOString(),
        ageSeconds: Math.max(0, Math.floor((at - room.createdAt) / 1e3))
      }));
      json(200, { ok: true, v: PARTY_VERSION, limit: PARTY_LIMIT, rooms: roomDetails.length, roomDetails });
      return;
    }
    try {
      if (request.method !== "POST") fail2("missing");
      if (limited(`http:${request.socket.remoteAddress}`, 1, 60, 6e4)) fail2("rate");
      const value = await body(request), profile = validatePartyProfile(value.profile);
      const version = value.v ?? 1;
      if (![1, PARTY_VERSION].includes(version)) fail2("upgrade_required");
      if (!profile) fail2("bad_request");
      if (path === "/rooms") {
        if (rooms.size >= maxRooms) fail2("capacity");
        const trip = validatePartyTrip(value.trip ?? PARTY_DEFAULT_TRIP);
        if (!trip) fail2("bad_request");
        let code;
        do {
          code = Array.from(randomBytes(6), (n) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32]).join("");
        } while (rooms.has(code));
        const room2 = { code, monitorId: randomUUID(), version, phase: "lobby", trip, leader: 1, host: 1, nextMid: 1, members: /* @__PURE__ */ new Map(), createdAt: now(), run: null, final: null, loot: /* @__PURE__ */ new Map() };
        const member2 = add(room2, profile);
        rooms.set(code, room2);
        json(201, credentials(room2, member2));
        return;
      }
      const match = path.match(/^\/rooms\/([A-Z2-9]{6})\/join$/);
      if (!match) fail2("missing");
      const room = rooms.get(match[1]);
      if (!room) fail2("missing");
      if (room.version !== version) fail2("upgrade_required");
      const member = add(room, profile);
      announce(room);
      json(201, credentials(room, member));
    } catch (error) {
      json(errors[error.code] ?? 500, { error: error.code ?? "internal" });
    }
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: PARTY_MAX_PACKET, perMessageDeflate: false });
  server.on("upgrade", (request, socket, head) => {
    if (new URL(request.url, "http://localhost").pathname !== "/socket" || !allowedOrigin(request.headers.origin) || sockets.clients.size >= maxRooms * PARTY_LIMIT * 2) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit("connection", ws, request));
  });
  sockets.on("connection", (ws) => {
    let room = null, member = null;
    ws.on("error", () => {
    });
    const helloTimer = setTimeout(() => ws.close(1008, "hello timeout"), 5e3);
    helloTimer.unref();
    ws.on("close", (code, reason) => {
      clearTimeout(helloTimer);
      if (room && member) {
        if (member.ws === ws) log2(`party disconnect room=${room.code} mid=${member.mid} code=${code} reason=${String(reason).replace(/[^\x20-\x7e]/g, "?").slice(0, 64) || "-"} phase=${room.phase}${room.leader === member.mid ? " leader" : ""}${room.host === member.mid ? " host" : ""}`);
        disconnected(room, member, ws);
      }
    });
    ws.on("pong", () => {
      if (member && member.ws === ws) member.lastSeenAt = now();
    });
    ws.on("message", (raw2, binary) => {
      let packet;
      try {
        if (binary) throw Error();
        packet = JSON.parse(raw2.toString());
      } catch {
        ws.close(1008, "invalid message");
        return;
      }
      if (!packet || typeof packet !== "object" || Array.isArray(packet)) {
        ws.close(1008, "invalid message");
        return;
      }
      if (!member) {
        if (packet.t !== "hello" || ![1, PARTY_VERSION].includes(packet.v) || !validRoomCode(packet.code)) {
          ws.close(1008, "invalid hello");
          return;
        }
        room = rooms.get(packet.code);
        if (room && room.version !== packet.v) {
          ws.close(1008, "version mismatch");
          return;
        }
        const candidate = room?.members.get(packet.mid);
        const expired = !room ? "room" : !candidate ? "member" : !sameToken(candidate.token, packet.token) ? "token" : candidate.disconnectedAt > 0 && now() - candidate.disconnectedAt > graceOf(room) && !live(candidate) ? "timeout" : null;
        if (expired) {
          log2(`party session expired room=${packet.code} mid=${Number.isInteger(packet.mid) ? packet.mid : "-"} why=${expired}`);
          ws.close(1008, "session expired");
          return;
        }
        const previous = candidate.ws;
        member = candidate;
        member.ws = ws;
        member.disconnectedAt = 0;
        member.lastSeenAt = now();
        member.away = false;
        if (previous && previous !== ws) previous.close(PARTY_CLOSE.replaced, "replaced");
        clearTimeout(helloTimer);
        send(member, { t: "welcome", me: member.mid, room: view(room), reconnectMs, runReconnectMs: graceOf({ phase: "running" }), again: true, away: true });
        announce(room);
        return;
      }
      if (member.ws !== ws) {
        ws.close(PARTY_CLOSE.replaced, "replaced");
        return;
      }
      if (limited(`messages:${member.token}`, 1, 240, 1e3) || limited(`bytes:${member.token}`, raw2.length, 2097152, 1e3)) {
        ws.close(PARTY_CLOSE.rate, "rate limit");
        return;
      }
      member.lastSeenAt = now();
      const reject = (reason) => send(member, { t: "error", error: reason });
      if (packet.t === "ping") {
        send(member, { t: "pong", at: packet.at });
        return;
      }
      if (packet.t === "leave") {
        remove(room, member);
        ws.close(1e3, "left");
        return;
      }
      if (packet.t === "away") {
        if (typeof packet.away !== "boolean") return reject("bad_request");
        member.away = packet.away;
        rebalance(room);
        return;
      }
      if (packet.t === "runReady") {
        if (room.phase !== "running" && room.phase !== "finished") return reject("not_running");
        const others = active(room).filter((other) => other !== member);
        const joinedBefore = member.running;
        member.running = true;
        if (room.phase === "running" && !active(room).some((other) => other.mid === room.host)) {
          room.host = member.mid;
          broadcast(room, { t: "runHost", mid: room.host }, member.mid);
        }
        rebalance(room, member.mid);
        send(member, { t: "runWelcome", me: member.mid, host: room.final?.from ?? room.host, mates: others.map(memberView) });
        for (const loot of room.loot.values()) send(member, { t: "loot", d: loot });
        if (!joinedBefore) for (const other of others) send(other, { t: "runJoin", m: memberView(member) });
        if (room.final) send(member, { t: "run", from: room.final.from, d: room.final.d });
        return;
      }
      if (packet.t === "loot") {
        if (room.version !== PARTY_VERSION || room.phase !== "running" || !member.running) return reject("not_running");
        if (member.mid !== room.host) return reject("host_only");
        const loot = validateSharedPartyLoot(packet.d);
        if (!loot) return reject("invalid_loot");
        const previous = room.loot.get(loot.id);
        if (previous && JSON.stringify(previous) !== JSON.stringify(loot)) return reject("invalid_loot");
        if (!previous && room.loot.size >= 4096) return reject("capacity");
        if (!previous) room.loot.set(loot.id, loot);
        broadcast(room, { t: "loot", d: previous ?? loot });
        return;
      }
      if (packet.t === "run") {
        if (room.phase === "finished") return;
        if (room.phase !== "running" || !member.running || !validateBattleData(packet.d)) return reject("invalid_battle_data");
        const data = packet.d;
        if (room.version === PARTY_VERSION && ["roll", "rollPick", "rolled"].includes(data.k)) return reject("invalid_battle_data");
        if (data.k === "bye") {
          remove(room, member);
          ws.close(1e3, "left");
          return;
        }
        if (PARTY_HOST_MESSAGES.has(data.k) && member.mid !== room.host) return reject("host_only");
        if (data.k === "over") {
          room.phase = "finished";
          room.final = { from: member.mid, d: data };
        }
        if (PARTY_TO_HOST.has(data.k)) send(room.members.get(room.host), { t: "run", from: member.mid, d: data });
        else for (const other of active(room)) if (other !== member && (data.k !== "got" || other.mid === data.to)) send(other, { t: "run", from: member.mid, d: data });
        if (room.phase === "finished") announce(room);
        return;
      }
      if (packet.t === "chat") {
        const text2 = partyText(packet.text, 160);
        if (!text2 || limited(`chat:${member.token}`, 1, 1, 900)) return reject("chat_wait");
        const message = { t: "chat", id: member.mid, name: member.profile.name, text: text2 };
        broadcast(room, message);
        return;
      }
      if (packet.t === "lobby") {
        if (room.phase === "running") return reject("not_finished");
        member.running = false;
        if (room.phase === "finished") {
          room.phase = "lobby";
          room.run = null;
          room.final = null;
          room.loot.clear();
          room.host = room.leader;
          for (const other of room.members.values()) {
            other.ready = false;
            other.running = false;
          }
        }
        announce(room);
        return;
      }
      if (room.phase !== "lobby") return reject("already_running");
      if (packet.t === "profile") {
        const profile = validatePartyProfile(packet.profile);
        if (!profile) return reject("bad_profile");
        if ([...room.members.values()].some((other) => other !== member && other.profile.name.toLowerCase() === profile.name.toLowerCase())) return reject("name_taken");
        member.profile = profile;
        member.ready = false;
      } else if (packet.t === "trip") {
        if (member.mid !== room.leader) return reject("leader_only");
        const trip = validatePartyTrip(packet.trip);
        if (!trip) return reject("bad_trip");
        room.trip = trip;
        for (const other of room.members.values()) other.ready = false;
      } else if (packet.t === "ready") member.ready = packet.ready === true;
      else if (packet.t === "start") {
        if (member.mid !== room.leader) return reject("leader_only");
        if (room.members.size < 2 || [...room.members.values()].some((other) => !other.ready || !live(other))) return reject("not_ready");
        room.phase = "running";
        room.run = opaque();
        room.host = room.leader;
        broadcast(room, { t: "start", room: view(room) });
      } else return reject("unknown_message");
      announce(room);
    });
  });
  const sweep = setInterval(() => {
    for (const room of rooms.values()) {
      if (now() - room.createdAt > roomLifetimeMs) {
        for (const member of room.members.values()) member.ws?.close(1008, "room expired");
        rooms.delete(room.code);
        continue;
      }
      for (const member of room.members.values()) {
        if (live(member) && now() - member.lastSeenAt > 15e3) member.ws.terminate();
        else if (live(member) && now() - member.lastSeenAt > 5e3) member.ws.ping();
        else if (!live(member) && member.disconnectedAt > 0 && now() - member.disconnectedAt > graceOf(room)) {
          log2(`party removed room=${room.code} mid=${member.mid} after=${graceOf(room)}ms phase=${room.phase}`);
          remove(room, member);
        }
      }
    }
    for (const [key, entry] of limits) if (now() - entry.at > 6e4) limits.delete(key);
  }, 1e3);
  sweep.unref();
  return {
    server,
    rooms,
    async listen(port = 0, host2 = "127.0.0.1") {
      await new Promise((resolve2, reject) => {
        server.once("error", reject);
        server.listen(port, host2, resolve2);
      });
      return `http://${host2}:${server.address().port}`;
    },
    async close() {
      clearInterval(sweep);
      for (const ws of sockets.clients) ws.terminate();
      await new Promise((resolve2) => sockets.close(resolve2));
      await new Promise((resolve2) => server.close(resolve2));
    }
  };
}
if (define_process_argv_default[1] && resolve(define_process_argv_default[1]) === fileURLToPath(import.meta.url)) {
  const app = createPartyServer({ origins: (define_process_env_default.ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean), allowLocal: true, maxRooms: Number(define_process_env_default.MAX_ROOMS ?? 32), log: (message) => console.log(message) });
  const address = await app.listen(Number(define_process_env_default.PORT ?? 8787), define_process_env_default.HOST ?? "127.0.0.1");
  console.log(`Party room service listening at ${address}`);
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => app.close().then(() => process.exit(0)));
}

// ip-party/host/plaza.mjs
var PLAZA_PATH = "/ws";
var NAME = /^[\p{L}\p{N} _-]{1,16}$/u;
var CHANNELS = /* @__PURE__ */ new Set(["local", "general", "trade"]);
var isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
var control = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
var text = (v, n) => typeof v === "string" ? Array.from(v.normalize("NFC").replace(control, " ").trim()).slice(0, n).join("") : "";
var whole = (v) => typeof v === "number" && Number.isFinite(v) ? Math.round(v) : v;
var slug = (v) => typeof v === "string" && /^[a-z0-9_]{1,32}$/.test(v);
function cleanLook(look) {
  if (!isRecord(look) || JSON.stringify(look).length > 1200) return null;
  if (!slug(look.job) || !["m", "f"].includes(look.gender)) return null;
  const out = { job: look.job, gender: look.gender };
  for (const key of ["hair", "hairColor", "cloth"]) if (look[key] !== void 0) {
    if (!isInt(look[key], 0, 999)) return null;
    out[key] = look[key];
  }
  if (look.promotion !== void 0) {
    if (!slug(look.promotion)) return null;
    out.promotion = look.promotion;
  }
  if (look.peco !== void 0) out.peco = look.peco === true;
  if (look.pet !== void 0 && look.pet !== null) {
    if (!slug(look.pet)) return null;
    out.pet = look.pet;
  }
  if (look.equip !== void 0) {
    if (!isRecord(look.equip) || Object.keys(look.equip).length > 16) return null;
    out.equip = {};
    for (const [k, v] of Object.entries(look.equip)) {
      if (!/^[A-Za-z]{1,16}$/.test(k)) return null;
      if (!isInt(v, 0, 9999999)) return null;
      out.equip[k] = v;
    }
  }
  return out;
}
var PARTY_MAX = 3;
var PARTY_ASK_MS = 3e4;
var PARTY_CHECK_MS = 3e4;
var PARTY_GHOST_MS = 10 * 60 * 1e3;
function createPlaza({ allowedOrigin = () => true, maxPlayers = 100, tickMs = 100, msgPerSecond = 60, validateTrip = (t) => isRecord(t) && typeof t.stage === "string" ? t : null, partyMax = PARTY_MAX, askMs = PARTY_ASK_MS, checkMs = PARTY_CHECK_MS, ghostMs = PARTY_GHOST_MS } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false });
  const players = /* @__PURE__ */ new Map();
  const moved = /* @__PURE__ */ new Set();
  let nextId = 1;
  const send = (p, m) => {
    if (p.ws.readyState === WebSocket.OPEN && p.ws.bufferedAmount < 1 << 20) p.ws.send(JSON.stringify(m));
  };
  const everyone = (m, except = 0) => {
    for (const p of players.values()) if (p.id !== except) send(p, m);
  };
  const pub = (p) => ({ id: p.id, name: p.name, look: p.look, x: p.x, y: p.y, f: p.f });
  const parties = /* @__PURE__ */ new Set();
  const lname = (n) => n.toLowerCase();
  const memberOf = (p) => p.party?.members.find((m) => m.player === p);
  const partyView = (party, m) => ({
    me: m.mid,
    leader: party.leader,
    members: party.members.map((x) => ({ mid: x.mid, id: x.player?.id ?? 0, name: x.name, job: x.look.job, promotion: x.look.promotion, gender: x.look.gender, level: (x.player ?? x).level ?? 1, gs: (x.player ?? x).gs ?? 0, online: !!x.player, channel: 1, inRun: x.inRun }))
  });
  const pushParty = (party) => {
    for (const m of party.members) if (m.player) send(m.player, { t: "party", p: partyView(party, m) });
  };
  const toParty = (party, msg, except = null) => {
    for (const m of party.members) if (m.player && m.player !== except) send(m.player, msg);
  };
  const endCheck = (party, why, name = "") => {
    if (!party.check) return;
    clearTimeout(party.check.timer);
    party.check = null;
    toParty(party, { t: "partyCheckEnd", why, name });
  };
  const dropMember = (party, m, why) => {
    clearTimeout(m.ghost);
    if (party.check) endCheck(party, "gone", m.name);
    party.members = party.members.filter((x) => x !== m);
    if (m.player) {
      m.player.party = null;
      send(m.player, why ? { t: "partyErr", why, name: "" } : { t: "party", p: null });
      if (why) send(m.player, { t: "party", p: null });
    }
    if (party.members.length < 2) {
      for (const x of party.members) {
        clearTimeout(x.ghost);
        if (x.player) {
          x.player.party = null;
          send(x.player, { t: "partyErr", why: "gone", name: m.name });
          send(x.player, { t: "party", p: null });
        }
      }
      party.members = [];
      parties.delete(party);
      return;
    }
    if (party.leader === m.mid) party.leader = party.members.find((x) => x.player)?.mid ?? party.members[0].mid;
    pushParty(party);
  };
  const clearAsk = (target) => {
    if (target.ask) {
      clearTimeout(target.ask.timer);
      target.ask = null;
    }
  };
  const startRun = (party) => {
    const trip = party.check.trip;
    clearTimeout(party.check.timer);
    party.check = null;
    for (const m of party.members) m.inRun = true;
    toParty(party, { t: "partyStart", trip });
    pushParty(party);
  };
  const partyMsg = (me, m) => {
    const party = me.party, mine = memberOf(me);
    switch (m.t) {
      case "partyInvite": {
        if (!isInt(m.id, 1, 1e9)) return;
        if (party && mine.mid !== party.leader) return send(me, { t: "partyErr", why: "notLeader", name: "" });
        if (party && party.members.length >= partyMax) return send(me, { t: "partyErr", why: "full", name: "" });
        const target = players.get(m.id);
        if (!target || target === me) return;
        if (target.party || target.ask || me.invited) return send(me, { t: "partyErr", why: "busy", name: target.name });
        const timer2 = setTimeout(() => {
          if (target.ask?.from !== me) return;
          target.ask = null;
          me.invited = null;
          send(target, { t: "partyErr", why: "timeout", name: "" });
          send(me, { t: "partyErr", why: "timeout", name: target.name });
        }, askMs);
        timer2.unref?.();
        target.ask = { from: me, timer: timer2 };
        me.invited = target;
        send(target, { t: "partyAsk", id: me.id, name: me.name });
        return;
      }
      case "partyReply": {
        const ask = me.ask;
        if (!ask) return;
        const from = ask.from;
        clearAsk(me);
        if (from.invited === me) from.invited = null;
        if (m.ok !== true) return send(from, { t: "partyErr", why: "declined", name: me.name });
        if (players.get(from.id) !== from) return send(me, { t: "partyErr", why: "gone", name: from.name });
        let p = from.party;
        if (p && (memberOf(from).mid !== p.leader || p.members.length >= partyMax)) return send(from, { t: "partyErr", why: "full", name: "" });
        if (me.party) return;
        if (!p) {
          p = { leader: 1, nextMid: 2, members: [{ mid: 1, player: from, name: from.name, look: from.look, inRun: false }], check: null };
          from.party = p;
          parties.add(p);
        }
        p.members.push({ mid: p.nextMid++, player: me, name: me.name, look: me.look, inRun: false });
        me.party = p;
        if (p.check) endCheck(p, "cancel");
        pushParty(p);
        return;
      }
      case "partyLeave":
        if (party) dropMember(party, mine, null);
        return;
      case "partyKick": {
        if (!party || mine.mid !== party.leader) return;
        const t = party.members.find((x) => x.mid === m.mid && x !== mine);
        if (t) dropMember(party, t, "kicked");
        return;
      }
      case "partyLead": {
        if (!party || mine.mid !== party.leader) return;
        const t = party.members.find((x) => x.mid === m.mid && x.player && x !== mine);
        if (!t) return;
        party.leader = t.mid;
        endCheck(party, "cancel");
        pushParty(party);
        return;
      }
      case "partyGo": {
        if (!party || mine.mid !== party.leader || party.check) return;
        const trip = validateTrip(m.trip);
        if (!trip) return;
        const away = party.members.find((x) => !x.player || x.inRun);
        if (away) return send(me, { t: "partyCheckEnd", why: "away", name: away.name });
        party.check = { trip, ready: /* @__PURE__ */ new Set([mine.mid]), timer: setTimeout(() => endCheck(party, "timeout"), checkMs) };
        party.check.timer.unref?.();
        if (party.members.every((x) => party.check.ready.has(x.mid))) return startRun(party);
        toParty(party, { t: "partyCheck", trip, ready: [...party.check.ready] });
        return;
      }
      case "partyReady": {
        if (!party || !party.check) return;
        if (m.ok !== true) return endCheck(party, mine.mid === party.leader ? "cancel" : "declined", mine.name);
        party.check.ready.add(mine.mid);
        if (party.members.every((x) => party.check.ready.has(x.mid))) return startRun(party);
        toParty(party, { t: "partyCheck", trip: party.check.trip, ready: [...party.check.ready] });
        return;
      }
      case "pcode": {
        if (!party || mine.mid !== party.leader || typeof m.code !== "string" || !/^[A-Z2-9]{6}$/.test(m.code)) return;
        toParty(party, { t: "pcode", code: m.code }, me);
        return;
      }
    }
  };
  const partyDisconnect = (me) => {
    if (me.ask) {
      const from = me.ask.from;
      clearAsk(me);
      if (from.invited === me) from.invited = null;
      send(from, { t: "partyErr", why: "gone", name: me.name });
    }
    if (me.invited) {
      clearAsk(me.invited);
      me.invited = null;
    }
    const party = me.party, m = memberOf(me);
    if (!party || !m) return;
    m.level = me.level;
    m.gs = me.gs;
    m.player = null;
    me.party = null;
    if (party.check) endCheck(party, "gone", m.name);
    if (!m.inRun) return dropMember(party, m, null);
    m.ghost = setTimeout(() => {
      if (parties.has(party) && party.members.includes(m) && !m.player) dropMember(party, m, null);
    }, ghostMs);
    m.ghost.unref?.();
    pushParty(party);
  };
  const partyReattach = (me) => {
    for (const party of parties) {
      const m = party.members.find((x) => !x.player && lname(x.name) === lname(me.name));
      if (!m) continue;
      clearTimeout(m.ghost);
      m.player = me;
      m.inRun = false;
      m.look = me.look;
      me.party = party;
      pushParty(party);
      return;
    }
  };
  wss.on("connection", (ws) => {
    let me = null;
    const hello = setTimeout(() => {
      if (!me) ws.close(1008, "hello");
    }, 1e4);
    let tokens = msgPerSecond, last = Date.now(), chatAt = 0, chatBurst = 0;
    const alive = { v: true };
    ws.on("pong", () => {
      alive.v = true;
    });
    ws.on("message", (raw2) => {
      const now = Date.now();
      tokens = Math.min(msgPerSecond, tokens + (now - last) * msgPerSecond / 1e3);
      last = now;
      if (--tokens < 0) return ws.close(1008, "rate");
      let m;
      try {
        m = JSON.parse(raw2.toString());
      } catch {
        return;
      }
      if (!isRecord(m) || typeof m.t !== "string") return;
      if (!me) {
        if (m.t !== "hello") return;
        const name = text(m.name, 16);
        const look = cleanLook(m.look);
        const hx = whole(m.x), hy = whole(m.y), hf = whole(m.f ?? 0);
        if (!NAME.test(name) || !look || !isInt(hx, -1e5, 1e5) || !isInt(hy, -1e5, 1e5) || !isInt(hf, 0, 511)) return ws.close(1008, "hello");
        if (players.size >= maxPlayers) return ws.close(1013, "full");
        clearTimeout(hello);
        me = { id: nextId++, ws, name, look, x: hx, y: hy, f: hf, cn: text(typeof m.cn === "string" ? m.cn : "", 8) || void 0 };
        send(me, { t: "welcome", id: me.id, players: [...players.values()].map(pub), gm: false, channel: 1 });
        players.set(me.id, me);
        everyone({ t: "join", p: pub(me) }, me.id);
        partyReattach(me);
        return;
      }
      switch (m.t) {
        case "move": {
          const x = whole(m.x), y = whole(m.y), f = whole(m.f);
          if (!isInt(x, -1e5, 1e5) || !isInt(y, -1e5, 1e5) || !isInt(f, 0, 511)) return;
          me.x = x;
          me.y = y;
          me.f = f;
          moved.add(me.id);
          return;
        }
        case "channels":
          send(me, { t: "channels", c: [[1, players.size]], me: 1 });
          return;
        // 只有一個廣場（頻道 1）
        case "look": {
          const look = cleanLook(m.look);
          if (!look) return;
          me.look = look;
          everyone({ t: "look", id: me.id, look }, me.id);
          return;
        }
        case "chat": {
          const body = text(m.text, 160);
          if (!body || !(CHANNELS.has(m.ch) || m.ch === "party" && me.party)) return;
          if (now - chatAt > 5e3) {
            chatAt = now;
            chatBurst = 0;
          }
          if (++chatBurst > 8) return;
          const out = { t: "chat", ch: m.ch, name: me.name, text: body, id: me.id, c: me.cn, gm: false };
          if (m.ch === "party") toParty(me.party, out);
          else everyone(out);
          return;
        }
        case "whisper": {
          const body = text(m.text, 160), to = text(m.to, 16).toLowerCase();
          if (!body || !to) return;
          const target = [...players.values()].find((p) => p.id !== me.id && p.name.toLowerCase() === to);
          if (!target) return send(me, { t: "whisperErr", name: text(m.to, 16) });
          send(target, { t: "whisper", out: false, name: me.name, text: body, id: me.id, c: me.cn, gm: false });
          send(me, { t: "whisper", out: true, name: target.name, text: body, id: target.id, c: target.cn, gm: false });
          return;
        }
        case "emote":
          if (isInt(m.e, 0, 200)) everyone({ t: "emote", id: me.id, e: m.e });
          return;
        case "profile": {
          const p = m.p;
          if (!isRecord(p)) return;
          if (JSON.stringify(p).length <= 12e3) me.profile = p;
          if (isInt(p.level, 1, 999)) me.level = p.level;
          if (isInt(p.gs, 0, 1e7)) me.gs = p.gs;
          if (me.party) pushParty(me.party);
          return;
        }
        case "inspect": {
          const target = isInt(m.id, 1, 1e9) ? players.get(m.id) : null;
          send(me, target?.profile ? { t: "profile", id: target.id, p: target.profile, name: target.name, look: target.look } : { t: "profile", id: m.id, p: null });
          return;
        }
        default:
          if (m.t.startsWith("party") || m.t === "pcode") partyMsg(me, m);
          return;
      }
    });
    ws.on("close", () => {
      clearTimeout(hello);
      if (me && players.get(me.id) === me) {
        partyDisconnect(me);
        players.delete(me.id);
        moved.delete(me.id);
        everyone({ t: "leave", id: me.id });
      }
    });
    ws.on("error", () => ws.terminate());
    ws.alive = alive;
  });
  const tick = setInterval(() => {
    if (!moved.size) return;
    const batch = [...moved].map((id) => players.get(id)).filter(Boolean).map((p) => [p.id, p.x, p.y, p.f]);
    moved.clear();
    for (const p of players.values()) {
      const mine = batch.filter((entry) => entry[0] !== p.id);
      if (mine.length) send(p, { t: "moves", m: mine });
    }
  }, tickMs);
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.alive && !ws.alive.v) {
        ws.terminate();
        continue;
      }
      if (ws.alive) ws.alive.v = false;
      ws.ping();
    }
  }, 25e3);
  tick.unref();
  beat.unref();
  return {
    players,
    upgrade(req, socket, head) {
      if (!allowedOrigin(req.headers.origin)) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return socket.destroy();
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    },
    close() {
      clearInterval(tick);
      clearInterval(beat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    }
  };
}

// ip-party/src/host-core.js
import { validatePartyTrip as validatePartyTrip2 } from "./standalone-party-protocol.js";
function createHost({ origin, log: log2 = () => {
} } = {}) {
  const party = createPartyServer({ origins: [origin], allowLocal: true, maxRooms: 32, log: log2 });
  const plaza = createPlaza({ allowedOrigin: () => true, validateTrip: validatePartyTrip2 });
  const original = party.server.listeners("upgrade");
  party.server.removeAllListeners("upgrade");
  party.server.on("upgrade", (req, socket, head) => {
    if (new URL(req.url, "http://x").pathname === PLAZA_PATH) return plaza.upgrade(req, socket, head);
    for (const listener of original) listener.call(party.server, req, socket, head);
  });
  function accept(path, tx) {
    let ws = null;
    const socket = { tx, write() {
    }, destroy() {
      try {
        tx.close(1006, "rejected");
      } catch {
      }
    }, attach(w) {
      ws = w;
    } };
    party.server.emit("upgrade", { url: path, headers: { origin } }, socket, null);
    return ws ? { in: (d) => ws._in(d), gone: (c, r) => ws._gone(c, r) } : null;
  }
  async function request(method, path, body, peer) {
    const chunks = body === void 0 ? [] : [new TextEncoder().encode(JSON.stringify(body))];
    const req = { method, url: path, headers: { origin }, socket: { remoteAddress: peer }, async *[Symbol.asyncIterator]() {
      yield* chunks;
    } };
    return await new Promise((done) => {
      let status = 200, ended = false;
      const res = {
        setHeader() {
        },
        writeHead(s) {
          status = s;
        },
        end(data) {
          if (ended) return;
          ended = true;
          let json = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch {
          }
          done({ status, body: json });
        }
      };
      Promise.resolve(party.server.handle(req, res)).catch(() => res.end(JSON.stringify({ error: "internal" })));
    });
  }
  return { accept, request, party, plaza, async close() {
    plaza.close();
    await party.close();
  } };
}

// ip-party/src/p2p.js
var VHOST = "ro-p2p.invalid";
var VORIGIN = `https://${VHOST}`;
var STUN = [{ urls: "stun:stun.l.google.com:19302" }];
var MAX_PEERS = 7;
var CHUNK = 16e3;
var MAX_PARTS = 64;
var log = (...a) => {
  try {
    console.info("[p2p]", ...a);
  } catch {
  }
};
var mode = null;
var host = null;
var link = null;
var peerCount = 0;
var lost = false;
var p2pMode = () => mode;
var p2pActive = () => mode !== null;
var p2pInfo = () => ({ mode, peers: peerCount, lost, connected: mode === "host" || mode === "guest" && !!link });
var change = () => {
  globalThis.dispatchEvent?.(new Event("ro-p2p-change"));
};
var isVirtualUrl = (url) => {
  try {
    return new URL(String(url?.url ?? url)).hostname === VHOST;
  } catch {
    return false;
  }
};
var b64 = (bytes) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
var unb64 = (t) => {
  const p = t.replace(/-/g, "+").replace(/_/g, "/");
  const s = atob(p + "=".repeat((4 - p.length % 4) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
var pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
var SETUPS = ["actpass", "active", "passive"];
var hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0"));
var fromHex = (text2) => Uint8Array.from(text2.split(":").map((h) => parseInt(h, 16)));
function ip6bytes(text2) {
  const [head, tail = null] = text2.split("::");
  const a = head ? head.split(":") : [], b = tail === null ? [] : tail ? tail.split(":") : [];
  if (tail === null ? a.length !== 8 : a.length + b.length > 7) return null;
  const groups = tail === null ? a : [...a, ...Array(8 - a.length - b.length).fill("0"), ...b];
  const out = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    if (!/^[0-9a-f]{1,4}$/i.test(groups[i])) return null;
    const v = parseInt(groups[i], 16);
    out[i * 2] = v >> 8;
    out[i * 2 + 1] = v & 255;
  }
  return out;
}
var ip6text = (bytes) => Array.from({ length: 8 }, (_, i) => (bytes[i * 2] << 8 | bytes[i * 2 + 1]).toString(16)).join(":");
var checksum = (bytes) => {
  let a = 1, b = 0;
  for (const x of bytes) {
    a = (a + x) % 251;
    b = (b + a) % 251;
  }
  return [a, b];
};
function packSdp(sdp, t) {
  try {
    const lines = sdp.split(/\r?\n/).filter(Boolean);
    if (lines.filter((l) => l.startsWith("m=")).length !== 1 || !lines.some((l) => l.startsWith("m=application"))) return null;
    const get = (prefix) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length);
    const ufrag = get("a=ice-ufrag:"), pwd = get("a=ice-pwd:"), setup = SETUPS.indexOf(get("a=setup:"));
    const fp = /^sha-256 ([0-9A-Fa-f:]{95})$/.exec(get("a=fingerprint:") ?? "")?.[1];
    if (!ufrag || !pwd || ufrag.length > 255 || pwd.length > 255 || setup < 0 || !fp) return null;
    const cands = [];
    for (const line of lines) {
      if (!line.startsWith("a=candidate:")) continue;
      const f = line.slice(12).split(" ");
      if (f[1] !== "1" || f[2].toLowerCase() !== "udp" || f[6] !== "typ" || !["host", "srflx"].includes(f[7])) continue;
      const port = Number(f[5]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
      let kind, addr;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.local$/i.test(f[4])) {
        kind = 2;
        addr = Uint8Array.from(f[4].slice(0, 36).replace(/-/g, "").match(/../g).map((h) => parseInt(h, 16)));
      } else if (/^\d+\.\d+\.\d+\.\d+$/.test(f[4])) {
        const o = f[4].split(".").map(Number);
        if (o.some((n) => n > 255)) continue;
        kind = 0;
        addr = Uint8Array.from(o);
      } else if (f[4].includes(":")) {
        if (/^fe80/i.test(f[4])) continue;
        addr = ip6bytes(f[4]);
        if (!addr) continue;
        kind = 1;
      } else continue;
      cands.push([f[7] === "srflx" ? 1 : 0, kind, addr, port]);
      if (cands.length >= 12) break;
    }
    if (!cands.length) return null;
    const enc2 = new TextEncoder(), u = enc2.encode(ufrag), w = enc2.encode(pwd), fb = fromHex(fp);
    if (fb.length !== 32) return null;
    const out = [(t === "a" ? 1 : 0) | setup << 1 | cands.length << 3, u.length, ...u, w.length, ...w, ...fb];
    for (const [srf, kind, addr, port] of cands) out.push(srf | kind << 1, ...addr, port >> 8, port & 255);
    return Uint8Array.from([...out, ...checksum(out)]);
  } catch {
    return null;
  }
}
function unpackSdp(all) {
  if (all.length < 40) throw 0;
  const bytes = all.slice(0, -2);
  if (checksum(bytes).some((v, i2) => v !== all[all.length - 2 + i2])) throw 0;
  let i = 0;
  const take = (n2) => {
    if (i + n2 > bytes.length) throw 0;
    const v = bytes.slice(i, i + n2);
    i += n2;
    return v;
  };
  const head = take(1)[0], t = head & 1 ? "a" : "o", setup = SETUPS[head >> 1 & 3], n = head >> 3;
  const dec2 = new TextDecoder();
  const ufrag = dec2.decode(take(take(1)[0])), pwd = dec2.decode(take(take(1)[0]));
  const fp = hex(take(32)).join(":").toUpperCase();
  if (!setup || !n || !/^[\x21-\x7e]+$/.test(ufrag + pwd)) throw 0;
  const cand = [];
  for (let k = 0; k < n; k++) {
    const flag = take(1)[0], kind = flag >> 1 & 3, srf = flag & 1;
    const addr = take(kind === 0 ? 4 : 16), port = take(1)[0] << 8 | take(1)[0];
    let host2;
    if (kind === 0) host2 = [...addr].join(".");
    else if (kind === 1) host2 = ip6text(addr);
    else if (kind === 2) {
      const h = hex(addr).join("");
      host2 = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`;
    } else throw 0;
    const prio = (srf ? 100 : 126) * 2 ** 24 + (65535 - k << 8) + 255;
    cand.push(`a=candidate:${k + 1} 1 udp ${prio} ${host2} ${port} typ ${srf ? "srflx raddr 0.0.0.0 rport 0" : "host"}`);
  }
  const sdp = [
    "v=0",
    "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    `a=fingerprint:sha-256 ${fp}`,
    `a=setup:${setup}`,
    "a=mid:0",
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    ...cand,
    "a=end-of-candidates",
    ""
  ].join("\r\n");
  return { v: 1, t, sdp };
}
async function encodeCode(obj) {
  const packed = packSdp(obj.sdp, obj.t);
  if (packed) return "RO2-" + b64(packed);
  const raw2 = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === "function") return "RO1-" + b64(await pipe(raw2, new CompressionStream("deflate-raw")));
  return "RO0-" + b64(raw2);
}
async function decodeCode(text2) {
  const t = String(text2 ?? "").replace(/\s+/g, "");
  const m = /^RO([012])-([A-Za-z0-9_-]{20,20000})$/.exec(t);
  if (!m) throw new Error("連線碼格式不正確，請完整複製（含開頭 RO2-）。");
  try {
    let bytes = unb64(m[2]);
    if (m[1] === "2") return unpackSdp(bytes);
    if (m[1] === "1") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (!obj || obj.v !== 1 || typeof obj.sdp !== "string" || !["o", "a"].includes(obj.t) || obj.sdp.length > 2e4) throw 0;
    return obj;
  } catch {
    throw new Error("連線碼無法讀取，請重新複製（確認有複製到最後一個字）。");
  }
}
var gathered = (pc) => new Promise((done) => {
  if (pc.iceGatheringState === "complete") return done();
  const timer2 = setTimeout(done, 6e3);
  pc.addEventListener("icegatheringstatechange", () => {
    if (pc.iceGatheringState === "complete") {
      clearTimeout(timer2);
      done();
    }
  });
});
function channel(dc, onFrame, onDead) {
  let seq = 0, lastRx = Date.now();
  const parts = /* @__PURE__ */ new Map();
  const handle = (text2) => {
    let f;
    try {
      f = JSON.parse(text2);
    } catch {
      return;
    }
    if (f && typeof f === "object" && !Array.isArray(f)) onFrame(f);
  };
  dc.onmessage = (e) => {
    lastRx = Date.now();
    const t = e.data;
    if (typeof t !== "string") return;
    if (t[0] !== "~") return handle(t);
    const a = t.indexOf("|"), b = t.indexOf("|", a + 1), c = t.indexOf("|", b + 1);
    const id = t.slice(1, a), i = Number(t.slice(a + 1, b)), n = Number(t.slice(b + 1, c));
    if (!(n >= 1 && n <= MAX_PARTS && i >= 0 && i < n)) return;
    let list = parts.get(id);
    if (!list) {
      list = [];
      parts.set(id, list);
      if (parts.size > 16) parts.delete(parts.keys().next().value);
    }
    list[i] = t.slice(c + 1);
    if (list.filter((x) => x !== void 0).length === n) {
      parts.delete(id);
      handle(list.join(""));
    }
  };
  const beat = setInterval(() => {
    if (dc.readyState !== "open") {
      clearInterval(beat);
      return;
    }
    try {
      dc.send('{"k":"hb"}');
    } catch {
    }
    if (Date.now() - lastRx > 13e3) {
      clearInterval(beat);
      try {
        dc.close();
      } catch {
      }
      onDead?.();
    }
  }, 4e3);
  dc.addEventListener("close", () => clearInterval(beat));
  return {
    send(frame) {
      if (dc.readyState !== "open") return false;
      const s = JSON.stringify(frame);
      try {
        if (s.length <= CHUNK) dc.send(s);
        else {
          const id = (++seq).toString(36), n = Math.ceil(s.length / CHUNK);
          for (let i = 0; i < n; i++) dc.send(`~${id}|${i}|${n}|${s.slice(i * CHUNK, (i + 1) * CHUNK)}`);
        }
      } catch {
        return false;
      }
      return true;
    }
  };
}
var randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
function startHosting() {
  if (mode === "guest") throw new Error("目前已連到別人的房間，請先中斷。");
  if (!host) host = createHost({ origin: location.origin });
  mode = "host";
  lost = false;
  change();
}
function attachPeer(dc, pc) {
  const peerId = randomId(), socks = /* @__PURE__ */ new Map();
  const ch = channel(dc, (f) => {
    switch (f.k) {
      case "open": {
        if (!Number.isInteger(f.s) || socks.has(f.s) || socks.size >= 8 || typeof f.path !== "string" || f.path.length > 100) return;
        const s = f.s;
        const endpoint = host.accept(f.path, { send: (d) => ch.send({ k: "msg", s, d }), close: (code, reason) => {
          socks.delete(s);
          ch.send({ k: "close", s, code, reason: String(reason ?? "") });
        } });
        if (endpoint) {
          socks.set(s, endpoint);
          ch.send({ k: "opened", s });
        }
        return;
      }
      case "msg":
        if (typeof f.d === "string") socks.get(f.s)?.in(f.d);
        return;
      case "close": {
        const e = socks.get(f.s);
        socks.delete(f.s);
        e?.gone(Number(f.code) || 1005, String(f.reason ?? ""));
        return;
      }
      case "req": {
        if (!Number.isInteger(f.r) || !["GET", "POST", "OPTIONS"].includes(f.method) || typeof f.path !== "string" || f.path.length > 100) return;
        host.request(f.method, f.path, f.body, peerId).then((res) => ch.send({ k: "res", r: f.r, status: res.status, body: res.body }));
        return;
      }
    }
  }, () => drop());
  peerCount++;
  change();
  let gone = false;
  const drop = () => {
    if (gone) return;
    gone = true;
    peerCount = Math.max(0, peerCount - 1);
    for (const e of socks.values()) e.gone(1006, "peer left");
    socks.clear();
    try {
      pc.close();
    } catch {
    }
    change();
  };
  dc.onclose = () => {
    log("host: peer channel closed");
    drop();
  };
  log("host: peer attached");
  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") drop();
    if (pc.connectionState === "disconnected") setTimeout(() => {
      if (pc.connectionState === "disconnected") {
        try {
          dc.close();
        } catch {
        }
        drop();
      }
    }, 1e4);
  });
}
async function createInvite() {
  if (mode !== "host") startHosting();
  if (peerCount >= MAX_PEERS) throw new Error(`最多同時連接 ${MAX_PEERS} 位朋友。`);
  const pc = new RTCPeerConnection({ iceServers: STUN });
  const dc = pc.createDataChannel("ro", { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  const code = await encodeCode({ v: 1, t: "o", sdp: pc.localDescription.sdp });
  let opened;
  const ready = new Promise((ok, no) => {
    opened = { ok, no };
  });
  dc.onopen = () => {
    attachPeer(dc, pc);
    opened.ok();
  };
  pc.addEventListener("connectionstatechange", () => log("host: pc", pc.connectionState));
  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "failed") opened.no(new Error("連線失敗：雙方網路可能無法直連（嚴格 NAT／公司網路）。"));
  });
  return {
    code,
    ready,
    async accept(answerCode) {
      const answer = await decodeCode(answerCode);
      if (answer.t !== "a") throw new Error("這是邀請碼，不是朋友的回應碼。");
      await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
      await Promise.race([ready, new Promise((_, no) => setTimeout(() => no(new Error("等不到朋友連線（逾時）。請重新產生邀請碼再試一次。")), 3e4))]);
    },
    cancel() {
      if (dc.readyState !== "open") try {
        pc.close();
      } catch {
      }
    }
  };
}
async function joinInvite(offerCode) {
  if (mode === "host") throw new Error("你目前是房主，請先中斷。");
  const offer = await decodeCode(offerCode);
  if (offer.t !== "o") throw new Error("這是回應碼，不是房主的邀請碼。");
  const pc = new RTCPeerConnection({ iceServers: STUN });
  let opened;
  const connected = new Promise((ok, no) => {
    opened = { ok, no };
  });
  pc.ondatachannel = (e) => {
    const dc = e.channel;
    const socks = /* @__PURE__ */ new Map(), reqs = /* @__PURE__ */ new Map();
    let sid = 0, rid = 0;
    const ch = channel(dc, (f) => {
      switch (f.k) {
        case "opened":
          socks.get(f.s)?.open();
          return;
        case "msg":
          if (typeof f.d === "string") socks.get(f.s)?.message(f.d);
          return;
        case "close": {
          const h = socks.get(f.s);
          socks.delete(f.s);
          h?.close(Number(f.code) || 1005, String(f.reason ?? ""));
          return;
        }
        case "res": {
          const r = reqs.get(f.r);
          reqs.delete(f.r);
          r?.(f);
          return;
        }
      }
    }, () => finish());
    const finish = () => {
      if (link?.dc !== dc) return;
      link = null;
      lost = true;
      for (const h of [...socks.values()]) h.close(1006, "host left");
      socks.clear();
      for (const r of reqs.values()) r(null);
      reqs.clear();
      change();
    };
    const ready = () => {
      log("guest: channel open");
      link = {
        dc,
        open(path, h) {
          const s = ++sid;
          socks.set(s, h);
          ch.send({ k: "open", s, path });
          return { send: (d) => ch.send({ k: "msg", s, d }), close: (code, reason) => {
            if (socks.delete(s)) ch.send({ k: "close", s, code, reason });
          } };
        },
        request(method, path, body) {
          return new Promise((done) => {
            const r = ++rid;
            const t = setTimeout(() => {
              reqs.delete(r);
              done(null);
            }, 15e3);
            reqs.set(r, (f) => {
              clearTimeout(t);
              done(f);
            });
            if (!ch.send({ k: "req", r, method, path, body })) {
              clearTimeout(t);
              reqs.delete(r);
              done(null);
            }
          });
        }
      };
      mode = "guest";
      lost = false;
      change();
      opened.ok();
    };
    if (dc.readyState === "open") ready();
    else dc.onopen = ready;
    dc.onclose = () => {
      log("guest: channel closed");
      finish();
    };
  };
  pc.addEventListener("connectionstatechange", () => {
    log("guest: pc", pc.connectionState);
    if (pc.connectionState === "failed") opened.no(new Error("連線失敗：雙方網路可能無法直連（嚴格 NAT／公司網路）。"));
    if (pc.connectionState === "disconnected") setTimeout(() => {
      if (pc.connectionState === "disconnected") pc.close();
    }, 1e4);
  });
  await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  const answer = await encodeCode({ v: 1, t: "a", sdp: pc.localDescription.sdp });
  return { answer, connected: Promise.race([connected, new Promise((_, no) => setTimeout(() => no(new Error("等不到房主貼上回應碼（逾時）。請重新開始。")), 12e4))]), cancel() {
    if (!link) try {
      pc.close();
    } catch {
    }
  } };
}
globalThis.__roP2pDrop = () => {
  try {
    link?.dc.close();
  } catch {
  }
};
globalThis.__roP2p = { drop() {
  try {
    link?.dc.close();
  } catch {
  }
} };
async function stopP2P() {
  const h = host;
  host = null;
  mode = null;
  peerCount = 0;
  lost = false;
  const l = link;
  link = null;
  try {
    l?.dc.close();
  } catch {
  }
  try {
    await h?.close();
  } catch {
  }
  change();
}
function openSocket(path, h) {
  if (mode === "host" && host) {
    const tx = { send: (d) => queueMicrotask(() => h.message(d)), close: (code, reason) => queueMicrotask(() => h.close(code, reason)) };
    const endpoint = host.accept(path, tx);
    log("socket open (host)", path.split("?")[0], !!endpoint);
    if (!endpoint) {
      queueMicrotask(() => h.close(1006, "rejected"));
      return null;
    }
    queueMicrotask(() => h.open());
    return { send: (d) => queueMicrotask(() => endpoint.in(d)), close: (code, reason) => queueMicrotask(() => endpoint.gone(code, reason)) };
  }
  if (mode === "guest" && link) {
    log("socket open (guest)", path.split("?")[0]);
    return link.open(path, h);
  }
  log("socket refused: no link", mode);
  queueMicrotask(() => h.close(1006, "offline"));
  return null;
}
var VirtualWebSocket = class extends EventTarget {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  CONNECTING = 0;
  OPEN = 1;
  CLOSING = 2;
  CLOSED = 3;
  constructor(url) {
    super();
    this.url = String(url);
    this.readyState = 0;
    this.bufferedAmount = 0;
    this.protocol = "";
    this.extensions = "";
    this.binaryType = "blob";
    this.onopen = this.onmessage = this.onclose = this.onerror = null;
    let path = "/";
    try {
      const u = new URL(this.url);
      path = u.pathname + u.search;
    } catch {
    }
    const fire = (type, event) => {
      this.dispatchEvent(event);
      try {
        this["on" + type]?.(event);
      } catch {
      }
    };
    const end = (code, reason) => {
      if (this.readyState === 3) return;
      const wasOpen = this.readyState !== 0;
      this.readyState = 3;
      if (!wasOpen) fire("error", new Event("error"));
      fire("close", new CloseEvent("close", { code, reason: String(reason ?? ""), wasClean: code === 1e3 }));
    };
    this._tx = openSocket(path, {
      open: () => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        fire("open", new Event("open"));
      },
      message: (d) => {
        if (this.readyState === 1) fire("message", new MessageEvent("message", { data: d }));
      },
      close: end
    });
    this._end = end;
  }
  send(data) {
    if (this.readyState === 0) throw new DOMException("Still in CONNECTING state", "InvalidStateError");
    if (this.readyState !== 1) return;
    this._tx?.send(typeof data === "string" ? data : String(data));
  }
  close(code = 1e3, reason = "") {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    this._tx?.close(code, reason);
    queueMicrotask(() => this._end(code === void 0 ? 1005 : code, reason));
  }
};
var RealWebSocket = globalThis.WebSocket;
if (RealWebSocket && !globalThis.__roP2pWs) {
  globalThis.__roP2pWs = true;
  const Patched = function WebSocket2(url, protocols) {
    return isVirtualUrl(url) ? new VirtualWebSocket(url) : new RealWebSocket(url, protocols);
  };
  Patched.prototype = RealWebSocket.prototype;
  Object.assign(Patched, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  globalThis.WebSocket = Patched;
}
async function virtualFetch(input, init = {}) {
  const url = new URL(String(input?.url ?? input));
  const method = String(init?.method ?? input?.method ?? "GET").toUpperCase();
  let body;
  if (typeof init?.body === "string") {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = void 0;
    }
  }
  const path = url.pathname + url.search;
  let result = null;
  if (mode === "host" && host) result = await host.request(method, path, body, "self");
  else if (mode === "guest" && link) result = await link.request(method, path, body);
  if (!result) throw new TypeError("Failed to fetch");
  const status = result.status;
  return new Response(status === 204 || status === 205 ? null : JSON.stringify(result.body), { status, headers: { "content-type": "application/json" } });
}

// ip-party/src/p2p-ui.js
var css = `
#ro-p2p-overlay{position:fixed;inset:0;z-index:100000;background:rgba(10,8,20,.72);display:flex;align-items:center;justify-content:center;padding:12px;font:14px/1.5 system-ui,"Noto Sans TC",sans-serif}
#ro-p2p-overlay .p{background:#fffaf0;color:#2b2118;border:3px solid #6b4a2b;border-radius:10px;max-width:520px;width:100%;max-height:92vh;overflow:auto;padding:14px 16px;box-shadow:0 8px 30px #000a}
#ro-p2p-overlay h3{margin:0 0 6px;font-size:18px}
#ro-p2p-overlay p{margin:6px 0}
#ro-p2p-overlay textarea{width:100%;box-sizing:border-box;height:84px;font:12px/1.3 ui-monospace,monospace;word-break:break-all;border:2px solid #b89a6a;border-radius:6px;padding:6px;background:#fff;color:#222}
#ro-p2p-overlay button{font:inherit;font-weight:700;padding:6px 12px;margin:4px 6px 4px 0;border:2px solid #6b4a2b;border-radius:6px;background:#f3d58a;color:#2b2118;cursor:pointer}
#ro-p2p-overlay button:disabled{opacity:.5;cursor:default}
#ro-p2p-overlay .quiet{background:#eee}
#ro-p2p-overlay .msg{min-height:1.4em;font-weight:700}
#ro-p2p-overlay .err{color:#b3261e}.ok{color:#17692f}
#ro-p2p-overlay .small{font-size:12px;color:#6b5a48}
/* 右側、戰鬥小地圖下方：不遮住聊天視窗與輸入列 */
#ro-p2p-pill{position:fixed;right:8px;top:210px;z-index:12;max-width:150px;padding:3px 10px;border:2px solid #6b4a2b;border-radius:14px;background:#f3d58a;color:#2b2118;font:700 12px/1.3 system-ui,"Noto Sans TC",sans-serif;cursor:pointer;box-shadow:0 2px 6px #0006;opacity:.9}
#ro-p2p-pill.bad{background:#f4b4ae}
.sp-p2p{display:grid;gap:6px;margin-bottom:10px}
.sp-p2p button{font:inherit;font-weight:700;padding:8px;cursor:pointer}
.sp-p2p .sp-p2p-state{font-weight:700;min-height:1.2em}
`;
var styled = false;
var style = () => {
  if (styled) return;
  styled = true;
  const s = document.createElement("style");
  s.textContent = css;
  document.head.append(s);
};
var el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
var copy = async (text2, note) => {
  try {
    await navigator.clipboard.writeText(text2);
    note("已複製。");
  } catch {
    note("無法自動複製，請手動全選後複製。");
  }
};
var overlay = null;
var escListener = null;
function closeP2PDialog() {
  overlay?.remove();
  overlay = null;
  if (escListener) {
    document.removeEventListener("keydown", escListener, true);
    escListener = null;
  }
}
function shell(title) {
  style();
  closeP2PDialog();
  overlay = el("div", { id: "ro-p2p-overlay", role: "dialog", ariaModal: "true" });
  const panel = el("div", { className: "p", lang: "zh-Hant" }, el("h3", {}, title));
  overlay.append(panel);
  escListener = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      closeP2PDialog();
    }
  };
  document.addEventListener("keydown", escListener, true);
  overlay.addEventListener("keydown", (e) => e.stopPropagation());
  document.body.append(overlay);
  return panel;
}
function openHostDialog() {
  try {
    startHosting();
  } catch (reason) {
    alert(reason.message);
    return;
  }
  const panel = shell("我來當房主");
  const status = el("p", { className: "msg" });
  const count = () => {
    status.textContent = `目前已連線的朋友：${p2pInfo().peers} 位。請保持這個分頁開著，關閉分頁大家就會斷線。`;
  };
  const intro = el("p", { className: "small" }, "每位朋友需要來回貼一次連線碼：①你按「產生邀請碼」並傳給朋友 → ②朋友貼上後會得到「回應碼」傳回給你 → ③你貼上並按「連線」。完成後朋友以「訪客」進入遊戲，就會在噴泉廣場看到你。");
  const gen = el("button", { type: "button" }, "產生邀請碼（給一位朋友）");
  const box = el("div"), note = el("p", { className: "msg" });
  const say = (text2, bad) => {
    note.textContent = text2;
    note.className = "msg " + (bad ? "err" : "ok");
  };
  const stop = el("button", { type: "button", className: "quiet" }, "結束房間");
  const close = el("button", { type: "button", className: "quiet" }, "關閉視窗");
  stop.onclick = async () => {
    await stopP2P();
    closeP2PDialog();
  };
  close.onclick = closeP2PDialog;
  const refresh2 = () => {
    if (overlay && overlay.contains(status)) count();
  };
  globalThis.addEventListener("ro-p2p-change", refresh2);
  gen.onclick = async () => {
    gen.disabled = true;
    box.replaceChildren();
    say("產生中…（最多約 6 秒）");
    try {
      const invite = await createInvite();
      const out = el("textarea", { readOnly: true, value: invite.code, ariaLabel: "邀請碼" });
      const copyBtn = el("button", { type: "button" }, "複製邀請碼");
      copyBtn.onclick = () => copy(invite.code, say);
      const back = el("textarea", { placeholder: "貼上朋友傳回來的「回應碼」（RO2-…）", ariaLabel: "回應碼" });
      const go = el("button", { type: "button" }, "連線");
      go.onclick = async () => {
        go.disabled = true;
        say("連線中…");
        try {
          await invite.accept(back.value);
          say("朋友已連線 ✓ 可以再按上方按鈕邀請下一位。");
          box.replaceChildren();
          count();
        } catch (reason) {
          say(reason.message, true);
          go.disabled = false;
        }
      };
      box.append(el("p", {}, "① 把這串傳給朋友："), out, copyBtn, el("p", {}, "② 貼上朋友傳回來的回應碼："), back, go);
      say("");
    } catch (reason) {
      say(reason.message, true);
    } finally {
      gen.disabled = false;
    }
  };
  panel.append(intro, status, gen, box, note, el("p", { className: "small" }, "提醒：WebRTC 的特性是雙方的瀏覽器彼此可取得對方網路位址，只有你信任的朋友才給連線碼。遊戲畫面不會顯示任何位址。"), stop, close);
  count();
}
function openJoinDialog(onConnected, again = false) {
  const panel = shell(again ? "重新連線到房主" : "加入朋友的房間");
  const input = el("textarea", { placeholder: "貼上房主給你的「邀請碼」（RO2-…）", ariaLabel: "邀請碼" });
  const go = el("button", { type: "button" }, "產生回應碼");
  const note = el("p", { className: "msg" }), box = el("div");
  const say = (text2, bad) => {
    note.textContent = text2;
    note.className = "msg " + (bad ? "err" : "ok");
  };
  const close = el("button", { type: "button", className: "quiet" }, "關閉視窗");
  close.onclick = closeP2PDialog;
  go.onclick = async () => {
    go.disabled = true;
    say("產生中…（最多約 6 秒）");
    box.replaceChildren();
    try {
      const join = await joinInvite(input.value);
      const out = el("textarea", { readOnly: true, value: join.answer, ariaLabel: "回應碼" });
      const copyBtn = el("button", { type: "button" }, "複製回應碼");
      copyBtn.onclick = () => copy(join.answer, say);
      box.append(el("p", {}, "把這串傳回給房主，房主按「連線」後會自動接上："), out, copyBtn);
      say("等待房主連線…");
      await join.connected;
      say("已連線！關閉視窗，選好角色用「訪客」開始遊戲，就會在噴泉廣場看到房主。");
      onConnected?.();
    } catch (reason) {
      say(reason.message, true);
      go.disabled = false;
    }
  };
  panel.append(el("p", { className: "small" }, again ? "與房主的連線中斷了。請房主點左下角「房主」按鈕 →「產生邀請碼」給你，貼在下面取得回應碼再傳回；連上後廣場會自動重連。" : "朋友（房主）會先給你一串邀請碼。貼上後取得回應碼，再傳回給房主。"), input, go, box, note, close);
}
function installPill() {
  if (typeof document === "undefined") return;
  const update = () => {
    style();
    let pill = document.getElementById("ro-p2p-pill");
    const info = p2pInfo();
    if (!info.mode) {
      pill?.remove();
      return;
    }
    if (!pill) {
      pill = el("button", { id: "ro-p2p-pill", type: "button" });
      document.body.append(pill);
    }
    pill.classList.toggle("bad", info.mode === "guest" && !info.connected);
    pill.textContent = info.mode === "host" ? `房主・${info.peers} 位朋友` : info.connected ? "已連線房主" : "與房主的連線已中斷";
    pill.onclick = () => p2pMode() === "host" ? openHostDialog() : info.connected ? openGuestStatus() : openJoinDialog(null, true);
  };
  globalThis.addEventListener("ro-p2p-change", update);
  update();
}
function openGuestStatus() {
  const panel = shell("房主連線");
  const info = p2pInfo();
  const leave = el("button", { type: "button" }, "離開房間");
  leave.onclick = async () => {
    await stopP2P();
    closeP2PDialog();
  };
  const close = el("button", { type: "button", className: "quiet" }, "關閉視窗");
  close.onclick = closeP2PDialog;
  const rejoin = el("button", { type: "button" }, "重新加入（貼上房主新的邀請碼）");
  rejoin.onclick = () => openJoinDialog(() => setTimeout(closeP2PDialog, 1500));
  panel.append(el("p", { className: "msg " + (info.connected ? "ok" : "err") }, info.connected ? "目前與房主連線中。" : "與房主的連線已中斷。請房主按小按鈕「房主・N 位朋友」重新產生邀請碼，你貼上後即可回到廣場，不必重新開始遊戲。"), ...info.connected ? [] : [rejoin], leave, close);
}
function bindTitlePane(form) {
  if (!form || form.dataset.p2p) return;
  form.dataset.p2p = "1";
  style();
  const state = el("div", { className: "sp-p2p-state", role: "status" });
  const host2 = el("button", { type: "button", className: "sp-btn" }, "我來當房主（網頁內，免安裝）");
  const join = el("button", { type: "button", className: "sp-btn" }, "加入朋友的房間（貼上邀請碼）");
  const stop = el("button", { type: "button", className: "sp-link" }, "中斷連線，回到單機");
  const box = el("div", { className: "sp-p2p" }, host2, join, state, stop);
  form.prepend(box);
  const update = () => {
    const i = p2pInfo();
    state.textContent = i.mode === "host" ? `房主模式 ●（${i.peers} 位朋友已連線）` : i.mode === "guest" ? i.connected ? "已連線到房主 ●" : "與房主的連線已中斷" : "";
    stop.hidden = !i.mode;
  };
  host2.onclick = openHostDialog;
  join.onclick = () => openJoinDialog();
  stop.onclick = () => stopP2P();
  globalThis.addEventListener("ro-p2p-change", update);
  update();
}

// ip-party/src/invite.js
function readPartyInvitation(address) {
  try {
    const value = new URLSearchParams(new URL(address).hash.slice(1)).get("party")?.trim().toUpperCase();
    return validRoomCode2(value) ? value : null;
  } catch {
    return null;
  }
}
function partyInvitationURL(address, code, plaza = false) {
  if (!validRoomCode2(code)) throw Error("Invalid party invitation");
  const url = new URL(address);
  if (url.username || url.password || !(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))) throw Error("Invalid game URL");
  url.search = "";
  url.hash = new URLSearchParams({ party: code, ...plaza ? partyServerInviteParam() : {} }).toString();
  return url.href;
}
function consumePartyInvitation(location2 = globalThis.location, history2 = globalThis.history) {
  const code = readPartyInvitation(location2.href);
  if (!code) return null;
  const url = new URL(location2.href), params = new URLSearchParams(url.hash.slice(1));
  params.delete("party");
  url.hash = params.toString();
  history2.replaceState(history2.state, "", url.href);
  globalThis.dispatchEvent?.(new Event("ro-party-invitation-consumed"));
  return code;
}
function installPartyInvitationHint(root = document.getElementById("charselect")) {
  if (!root || root.querySelector(".party-invite-hint")) return;
  const hint = document.createElement("p");
  hint.className = "party-invite-hint";
  hint.setAttribute("role", "status");
  hint.textContent = "收到隊伍邀請。選好自己的角色並進入噴泉廣場（或南門），即可確認加入隊伍。";
  (root.querySelector(".select-window > .ro-body") ?? root).prepend(hint);
  const update = () => {
    hint.hidden = !readPartyInvitation(location.href);
  };
  window.addEventListener("hashchange", update);
  window.addEventListener("ro-party-invitation-consumed", update);
  update();
}
var KEY = "ro.party-server";
var LOCAL_HOSTS = ["localhost", "127.0.0.1"];
var store = () => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};
var fail = (code, hint) => Object.assign(new Error(code), { hint });
function normalizePartyAddress(input) {
  let text2 = String(input ?? "").trim();
  if (!text2 || text2.length > 200) throw fail("empty", "請輸入房主提供的位址。");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text2)) {
    const host2 = text2.split(/[/:?#]/)[0].toLowerCase();
    text2 = (LOCAL_HOSTS.includes(host2) ? "http://" : "https://") + text2;
  }
  let url;
  try {
    url = new URL(text2);
  } catch {
    throw fail("bad", "位址格式不正確。");
  }
  if (url.username || url.password || url.search || url.hash) throw fail("bad", "位址格式不正確。");
  if (!(url.protocol === "https:" || url.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname))) {
    throw fail("insecure", "遊戲網頁是 HTTPS，只能連 https 位址（本機測試除外）。請房主用網域與 TLS 提供服務。");
  }
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url.href;
}
function getPartyServer() {
  if (p2pActive()) return VORIGIN + "/";
  try {
    const value = store()?.getItem(KEY);
    return value ? normalizePartyAddress(value) : null;
  } catch {
    return null;
  }
}
function setPartyServer(address) {
  try {
    address ? store()?.setItem(KEY, normalizePartyAddress(address)) : store()?.removeItem(KEY);
  } catch {
  }
  refresh();
}
var toB64 = (text2) => btoa(text2).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var fromB64 = (text2) => {
  const pad = text2.replace(/-/g, "+").replace(/_/g, "/");
  return atob(pad + "=".repeat((4 - pad.length % 4) % 4));
};
var partyServerInviteParam = () => {
  if (p2pActive()) return {};
  const server = getPartyServer();
  return server ? { srv: toB64(server) } : {};
};
var nativeFetch = globalThis.fetch?.bind(globalThis);
if (nativeFetch && !globalThis.__roIpPartyFetch) {
  globalThis.__roIpPartyFetch = true;
  globalThis.fetch = (input, init) => {
    if (isVirtualUrl(input)) return virtualFetch(input, init);
    const server = getPartyServer();
    if (server) {
      let url = "";
      try {
        url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url ?? "";
      } catch {
      }
      if (/\/standalone-party-config\.json\?plaza=1(?:[&#]|$)/.test(url)) {
        return Promise.resolve(new Response(JSON.stringify({ enabled: true, serverUrl: server }), { status: 200, headers: { "content-type": "application/json" } }));
      }
    }
    return nativeFetch(input, init);
  };
}
globalThis.__roPartyServer = () => getPartyServer();
globalThis.__roPlazaUrl = (lobbyId) => {
  const server = getPartyServer();
  if (!server) return null;
  const url = new URL("ws", server);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("l", String(lobbyId || 1));
  return url.href;
};
async function probePartyServer(base, fetchImpl = nativeFetch) {
  let response, info;
  try {
    response = await fetchImpl(new URL("health", base), { credentials: "omit", signal: AbortSignal.timeout(8e3) });
    info = await response.json();
  } catch {
    throw fail("unreachable", "連不上這個位址。請確認房主服務已啟動，且位址正確。");
  }
  if (!response.ok || info?.ok !== true) throw fail("unreachable", "這個位址不是戰鬥服務。");
  if (info.v !== PARTY_VERSION2) throw fail("version", "房主的服務版本與你的遊戲不同，請雙方更新到相同版本。");
  return info;
}
function takeInviteServer() {
  if (typeof location === "undefined") return;
  let params;
  try {
    params = new URLSearchParams(location.hash.slice(1));
  } catch {
    return;
  }
  const raw2 = params.get("srv");
  if (raw2 === null) return;
  params.delete("srv");
  let base = null;
  try {
    base = normalizePartyAddress(fromB64(raw2));
  } catch {
  }
  const approved = base && base !== getPartyServer() ? confirm(`這個邀請要連到私人戰鬥服務「${new URL(base).host}」。
只有信任發出邀請的人時，才選「確定」。`) : !!base;
  if (approved && base) setPartyServer(base);
  else params.delete("party");
  const url = new URL(location.href);
  url.hash = params.toString();
  history.replaceState(history.state, "", url.href);
}
takeInviteServer();
globalThis.addEventListener?.("hashchange", takeInviteServer);
function refresh() {
  if (typeof document === "undefined") return;
  const ok = document.getElementById("sp-ip-ok"), reset = document.getElementById("sp-ip-reset");
  if (!ok) return;
  const on = !!getPartyServer();
  ok.hidden = !on;
  ok.textContent = on ? "已使用私人戰鬥服務 ●" : "";
  if (reset) reset.hidden = !on;
  document.getElementById("splash")?.classList.toggle("sp-ip-on", on);
}
function bind() {
  const form = document.getElementById("sp-ip-form");
  if (!form || form.dataset.bound) return;
  form.dataset.bound = "1";
  bindTitlePane(form);
  const input = document.getElementById("sp-ip-address"), error = document.getElementById("sp-ip-error"), show = document.getElementById("sp-ip-show");
  const submit = form.querySelector("button[type=submit]"), reset = document.getElementById("sp-ip-reset");
  show.onchange = () => {
    input.type = show.checked ? "text" : "password";
  };
  reset.onclick = () => {
    setPartyServer(null);
    error.textContent = "";
    input.value = "";
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (submit.disabled) return;
    error.textContent = "";
    submit.disabled = true;
    submit.textContent = "連線測試中…";
    try {
      const base = normalizePartyAddress(input.value);
      await probePartyServer(base);
      setPartyServer(base);
      input.value = "";
    } catch (reason) {
      error.textContent = reason.hint ?? "無法使用這個位址。";
    } finally {
      submit.disabled = false;
      submit.textContent = "連線";
    }
  };
  refresh();
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true });
  else bind();
}
if (typeof document !== "undefined") installPill();
export {
  consumePartyInvitation,
  getPartyServer,
  installPartyInvitationHint,
  normalizePartyAddress,
  partyInvitationURL,
  partyServerInviteParam,
  probePartyServer,
  readPartyInvitation,
  setPartyServer
};
