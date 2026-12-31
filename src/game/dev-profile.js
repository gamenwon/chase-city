// Developer test account: the developer test panel's account tools
// (unlock everything, free cars, credits, items, reset). They act ONLY on
// the developer save (progress.js DEV_PROGRESS_KEY, used with ?dev on the
// page URL): every function refuses a Progress on any other key, so the
// player's own save can never be changed from here. Prices, rewards and
// the shop rules (economy.js ECONOMY) are not touched: these tools write
// the developer save directly instead of buying.
import { DEV_PROGRESS_KEY, emptyProgress } from "./progress.js";
import { STOCK_KINDS } from "./economy.js";
import { PLAYER_LINEUP } from "./vehicles.js";
import { DEV_CONFIG } from "./dev-config.js";

export const DEV_LIMITS = Object.freeze({ credits: 100000000, stock: 9999, pass: 999, runItems: 99 });

const isDev = (progress) => progress?.key === DEV_PROGRESS_KEY;
const refuse = { ok: false, why: "개발자 전용 저장 데이터가 아닙니다 (?dev 로 실행)" };
const whole = (v, max, min = 0) => Number.isInteger(v) && v >= min && v <= max;

// The developer save's own switches (kept in it, so they survive a reload).
const flags = (progress) => (progress.data.dev && typeof progress.data.dev === "object" ? progress.data.dev : (progress.data.dev = {}));

// On loading the developer save: its switches back into the session.
export function applyDevProfile(progress) {
  if (!isDev(progress)) return false;
  if (flags(progress).unlockChaos) DEV_CONFIG.unlockChaos = DEV_CONFIG.unlockModes = true;
  return true;
}

// Every car owned, and every mode open without its licence (license.js). (Maps that are not
// built yet - world/maps.js ready: false - have nothing to play and stay
// shown as "준비 중".)
export function devUnlockAll(progress) {
  if (!isDev(progress)) return refuse;
  const owned = progress.data.vehicles.owned;
  const added = PLAYER_LINEUP.filter((id) => !owned.includes(id));
  owned.push(...added);
  flags(progress).unlockChaos = true;
  DEV_CONFIG.unlockChaos = DEV_CONFIG.unlockModes = true;
  progress.save();
  return { ok: true, added, vehicles: owned.length };
}

// A car for free (no points spent) and selected for the next game.
export function devGiveVehicle(progress, id) {
  if (!isDev(progress)) return refuse;
  if (!PLAYER_LINEUP.includes(id)) return { ok: false, why: `알 수 없는 차량: ${id}` };
  const owned = progress.data.vehicles.owned;
  const added = !owned.includes(id);
  if (added) owned.push(id);
  progress.selectVehicle(id); // (saves)
  return { ok: true, id, added };
}

// Credits (the shop's points, shown as 코인 / P): add, or set exactly.
export function devGiveCredits(progress, amount) {
  if (!isDev(progress)) return refuse;
  if (!whole(amount, DEV_LIMITS.credits, 1)) return { ok: false, why: `1-${DEV_LIMITS.credits.toLocaleString("ko-KR")} 사이 정수` };
  progress.data.credits = Math.min(DEV_LIMITS.credits, progress.data.credits + amount);
  progress.save();
  return { ok: true, credits: progress.data.credits };
}
export function devSetCredits(progress, amount) {
  if (!isDev(progress)) return refuse;
  if (!whole(amount, DEV_LIMITS.credits)) return { ok: false, why: `0-${DEV_LIMITS.credits.toLocaleString("ko-KR")} 사이 정수` };
  progress.data.credits = amount;
  progress.save();
  return { ok: true, credits: amount };
}

// Saved item stock (what packs add): one kind or "all"; and pass games.
export function devGiveStock(progress, economy, kind, amount) {
  if (!isDev(progress) || economy?.progress !== progress) return refuse;
  const kinds = kind === "all" ? STOCK_KINDS : STOCK_KINDS.includes(kind) ? [kind] : null;
  if (!kinds) return { ok: false, why: `알 수 없는 아이템: ${kind}` };
  if (!whole(amount, DEV_LIMITS.stock, 1)) return { ok: false, why: `1-${DEV_LIMITS.stock} 사이 정수` };
  for (const k of kinds) economy.shop.stock[k] = Math.min(DEV_LIMITS.stock, (economy.shop.stock[k] || 0) + amount);
  progress.save();
  return { ok: true, stock: { ...economy.shop.stock } };
}
export function devGivePass(progress, economy, games) {
  if (!isDev(progress) || economy?.progress !== progress) return refuse;
  if (!whole(games, DEV_LIMITS.pass, 1)) return { ok: false, why: `1-${DEV_LIMITS.pass} 사이 정수` };
  economy.shop.pass.left = Math.min(DEV_LIMITS.pass, economy.shop.pass.left + games);
  progress.save();
  return { ok: true, left: economy.shop.pass.left };
}

// The game in play: every item slot of the car gets `amount` more (the
// free part of the slot, so nothing is taken from the saved stock when
// they are used). Effects and their rules are the items' own.
export function devGiveRunItems(progress, sim, amount) {
  if (!isDev(progress)) return refuse;
  if (!sim?.items || !sim.slots?.length) return { ok: false, why: "게임 중에만" };
  if (!whole(amount, DEV_LIMITS.runItems, 1)) return { ok: false, why: `1-${DEV_LIMITS.runItems} 사이 정수` };
  for (const id of sim.slots) if (sim.items[id]) sim.items[id].count += amount;
  return { ok: true, items: Object.fromEntries(sim.slots.map((id) => [id, sim.items[id]?.count ?? 0])) };
}

// The developer save back to a new player's (credits, cars, records,
// trophies, shop, switches). The player's own save is not touched.
export function devResetProfile(progress, economy) {
  if (!isDev(progress) || economy?.progress !== progress) return refuse;
  const keep = progress.data;
  for (const k of Object.keys(keep)) delete keep[k];
  Object.assign(keep, emptyProgress());
  economy.devReset(); // (the shop's own empty state; saves)
  DEV_CONFIG.unlockChaos = DEV_CONFIG.testBuild; // (the build's default)
  return { ok: true };
}

// What the panel shows.
export function devProfileSummary(progress, economy) {
  const d = progress.data;
  return {
    save: isDev(progress) ? "dev" : "player",
    credits: d.credits,
    vehicles: [...d.vehicles.owned],
    selected: d.vehicles.selected,
    stock: { ...(economy?.shop.stock || {}) },
    pass: economy?.shop.pass.left ?? 0,
    unlockChaos: !!DEV_CONFIG.unlockChaos,
  };
}
