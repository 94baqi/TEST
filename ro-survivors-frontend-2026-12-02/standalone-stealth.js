// Hiding and Cloaking share visibility. Neither attacks nor refreshes reveal
// the player. The longest outstanding duration controls ordinary enemy attacks.
export function extendStealth(game, seconds, skill) {
  const until = game.time + seconds;
  if (until > game.hiddenUntil) {
    game.hiddenUntil = until;
    game.hideTotal = seconds;
  }
  if (skill === "cloaking" || skill === "hiding") {
    (game.pendingReveal ??= {})[skill] = true;
  }
}

// Run after all skills have had a chance to refresh stealth on this tick.
// Track one pending trigger per skill, even across multiple seamless recasts.
export function resolveReveal(game, ambushSeconds, throwFan) {
  const pending = game.pendingReveal;
  if (!pending || game.hiddenUntil > game.time) return;
  game.pendingReveal = undefined;
  const crit = game.stats.ext.cloakCrit;
  if (pending.cloaking && crit > 0) game.addBuff("cloakExitCrit", crit, 2, "cloaking");
  if (pending.hiding) {
    const skill = game.weapons.find(w => w.id === "hiding") ?? game.freeCasters?.get("hiding");
    if (skill) game.addBuff("ambush", skill.eff("dmg"), ambushSeconds * skill.dur(game), "hiding");
    if (game.stats.hideFan > 0) throwFan(game, game.stats.hideFan);
  }
}

// Separate the Assassin's short-lived buffs from the shared stat slots used
// by Shadowstep and other skills. The existing buff map is also checkpointed.
const separateStats = new Map([
  ["cloaking", ["damage", "speed", "crit"]],
  ["enchant_poison", ["damage", "speed", "crit"]],
  ["advanced_katar_mastery", ["damage", "crit"]],
  ["advanced_deadly_poison", ["damage"]],
]);
export function buffKey(stat, skill) {
  return separateStats.get(skill)?.includes(stat) ? skill + "." + stat : stat;
}

// The base bonuses and the on-cast talents of Cloaking have different
// durations even though the same skill triggers them.
const sources = new Map([
  ["damage", ["cloakDamage"]],
  ["speed", ["cloakSpeed"]],
  ["crit", ["cloakExitCrit"]],
]);
for (const [skill, stats] of separateStats) {
  for (const stat of stats) sources.get(stat).push(buffKey(stat, skill));
}
const statFor = new Map();
for (const [stat, keys] of sources) for (const key of keys) statFor.set(key, stat);

export function effectiveBuff(game, stat) {
  let best = game.buffs.get(stat);
  if (best && !(best.until > game.time)) best = undefined;
  const keys = sources.get(stat);
  if (keys) {
    for (const key of keys) {
      const buff = game.buffs.get(key);
      if (buff && buff.until > game.time && (!best || buff.value > best.value)) best = buff;
    }
  }
  return best;
}

// The HUD uses the same winner as combat, including when a shorter buff expires.
export function* visibleBuffs(game) {
  for (const [key, buff] of game.buffs) {
    if (!buff.skill || buff.until <= game.time) continue;
    const stat = statFor.get(key) ?? key;
    if (!sources.has(stat) || effectiveBuff(game, stat) === buff) yield [stat, buff];
  }
}
