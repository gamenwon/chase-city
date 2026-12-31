// Developer test account (?dev): its tools act on the developer save only;
// the player's own save is never read or written by them, and the shop's
// prices and rules stay as they are.
import test from "node:test";
import assert from "node:assert/strict";
import { Progress, PROGRESS_KEY, DEV_PROGRESS_KEY, emptyProgress } from "../src/game/progress.js";
import { Economy, ECONOMY } from "../src/game/economy.js";
import { modeOpen } from "../src/game/license.js";
import { MODE_IDS } from "../src/game/modes.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { applyDevProfile, devUnlockAll, devGiveVehicle, devGiveCredits, devSetCredits, devGiveStock, devGivePass, devGiveRunItems, devResetProfile, devProfileSummary } from "../src/game/dev-profile.js";

function memory() {
  const data = new Map();
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}
const saved = (st, key) => JSON.parse(st.getItem(key));
const keepConfig = () => {
  const was = { ...DEV_CONFIG };
  return () => Object.assign(DEV_CONFIG, was);
};
// A player with some progress of their own.
function player(st) {
  const p = new Progress(st);
  p.data.credits = 1234;
  p.data.vehicles.owned.push("mini");
  p.data.missions.coinRush = { plays: 3, clears: 1, bestTime: 50 };
  p.save();
  return st.getItem(PROGRESS_KEY);
}

test("dev mode and normal play keep separate saves", () => {
  const st = memory();
  const before = player(st);
  const dev = new Progress(st, DEV_PROGRESS_KEY);
  assert.equal(dev.key, DEV_PROGRESS_KEY);
  assert.equal(dev.data.credits, 0, "the developer save starts as a new player's, not a copy");
  dev.data.credits = 999;
  dev.save();
  assert.equal(st.getItem(PROGRESS_KEY), before, "writing the developer save leaves the player's save as it was");
  assert.equal(new Progress(st).data.credits, 1234);
  assert.equal(new Progress(st, DEV_PROGRESS_KEY).data.credits, 999);
});

test("every account tool refuses the player's own save and changes nothing", () => {
  const restore = keepConfig();
  const st = memory();
  const before = player(st);
  const p = new Progress(st);
  const e = new Economy(p);
  const sim = { slots: ["repair", "shield", "clear"], items: { repair: { count: 3 }, shield: { count: 3 }, clear: { count: 3 } } };
  for (const r of [devUnlockAll(p), devGiveVehicle(p, "monster"), devGiveCredits(p, 100), devSetCredits(p, 5), devGiveStock(p, e, "all", 5), devGivePass(p, e, 10), devGiveRunItems(p, sim, 5), devResetProfile(p, e)])
    assert.equal(r.ok, false);
  assert.equal(st.getItem(PROGRESS_KEY), before);
  assert.equal(p.data.credits, 1234);
  assert.equal(sim.items.repair.count, 3);
  assert.equal(applyDevProfile(p), false);
  restore();
});

test("unlock all: every car owned and every mode open without its licence, kept in the developer save across a reload", () => {
  const restore = keepConfig();
  DEV_CONFIG.unlockModes = false;
  const st = memory();
  const before = player(st);
  const p = new Progress(st, DEV_PROGRESS_KEY);
  const e = new Economy(p);
  assert.equal(modeOpen(p, "coin"), false);
  const r = devUnlockAll(p);
  assert.equal(r.ok, true);
  assert.deepEqual([...p.data.vehicles.owned].sort(), [...PLAYER_LINEUP].sort());
  for (const id of PLAYER_LINEUP) assert.equal(e.owns(id), true);
  for (const m of MODE_IDS) assert.equal(modeOpen(p, m), true);
  // A reload: the switch comes back from the developer save.
  DEV_CONFIG.unlockModes = false;
  const again = new Progress(st, DEV_PROGRESS_KEY);
  assert.equal(applyDevProfile(again), true);
  assert.equal(modeOpen(again, "coin"), true);
  assert.equal(st.getItem(PROGRESS_KEY), before);
  // (No trophies were made up for it: records stay a new player's.)
  assert.deepEqual(again.data.trophies, {});
  restore();
});

test("free car: owned without spending points and selected", () => {
  const st = memory();
  const p = new Progress(st, DEV_PROGRESS_KEY);
  const e = new Economy(p);
  p.data.credits = 50;
  const r = devGiveVehicle(p, "armored");
  assert.deepEqual(r, { ok: true, id: "armored", added: true });
  assert.equal(e.owns("armored"), true);
  assert.equal(p.selectedVehicle, "armored");
  assert.equal(p.data.credits, 50, "no points spent");
  assert.equal(devGiveVehicle(p, "armored").added, false, "a second time: only selected");
  assert.equal(devGiveVehicle(p, "tank").ok, false);
  assert.equal(saved(st, DEV_PROGRESS_KEY).vehicles.selected, "armored");
});

test("credits: add or set, whole numbers in range only", () => {
  const p = new Progress(memory(), DEV_PROGRESS_KEY);
  assert.equal(devGiveCredits(p, 10000).credits, 10000);
  assert.equal(devGiveCredits(p, 500).credits, 10500);
  assert.equal(devSetCredits(p, 0).credits, 0);
  for (const bad of [0, -5, 1.5, NaN, 1e12]) assert.equal(devGiveCredits(p, bad).ok, false, `add ${bad}`);
  for (const bad of [-1, 2.5, NaN]) assert.equal(devSetCredits(p, bad).ok, false, `set ${bad}`);
  assert.equal(p.data.credits, 0);
});

test("items: saved stock per kind or all, pass games, and the game in play", () => {
  const p = new Progress(memory(), DEV_PROGRESS_KEY);
  const e = new Economy(p);
  assert.deepEqual(devGiveStock(p, e, "all", 7).stock, { repair: 7, shield: 7, exclusive: 7 });
  assert.equal(devGiveStock(p, e, "shield", 3).stock.shield, 10);
  assert.equal(devGiveStock(p, e, "rocket", 3).ok, false);
  assert.equal(devGiveStock(p, e, "all", 0).ok, false);
  assert.equal(devGivePass(p, e, 10).left, 10);
  // The next game draws on them through the shop's own rules.
  const run = e.beginRun("r1");
  assert.equal(run.pass, true);
  assert.deepEqual(run.free, { ...ECONOMY.pass.perGame });
  assert.equal(run.stock.repair, 7);
  // The game in play: each slot of the car gets more (free part).
  const sim = { slots: ["repair", "shield", "giant"], items: { repair: { count: 3, stock: 0 }, shield: { count: 1, stock: 0 }, giant: { count: 0, stock: 0 } } };
  const r = devGiveRunItems(p, sim, 5);
  assert.deepEqual(r.items, { repair: 8, shield: 6, giant: 5 });
  assert.equal(sim.items.repair.stock, 0, "nothing comes out of the saved stock for them");
  assert.equal(devGiveRunItems(p, {}, 5).ok, false);
});

test("reset: the developer save back to a new player's; the player's save untouched", () => {
  const restore = keepConfig();
  const st = memory();
  const before = player(st);
  const p = new Progress(st, DEV_PROGRESS_KEY);
  const e = new Economy(p);
  devUnlockAll(p);
  devGiveCredits(p, 5000);
  devGiveStock(p, e, "all", 5);
  devGivePass(p, e, 10);
  devGiveVehicle(p, "monster");
  p.recordRun("coinRush", { success: true, time: 40 });
  assert.equal(devResetProfile(p, e).ok, true);
  const fresh = { ...emptyProgress(), shop: { stock: { repair: 0, shield: 0, exclusive: 0 }, pass: { left: 0, lastRun: null }, ads: [] } };
  assert.deepEqual(saved(st, DEV_PROGRESS_KEY), fresh);
  assert.equal(e.points, 0);
  assert.equal(e.owns("monster"), false);
  assert.equal(DEV_CONFIG.unlockChaos, DEV_CONFIG.testBuild);
  assert.equal(st.getItem(PROGRESS_KEY), before);
  assert.deepEqual(devProfileSummary(p, e), { save: "dev", credits: 0, vehicles: ["starter"], selected: "starter", stock: { repair: 0, shield: 0, exclusive: 0 }, pass: 0, unlockChaos: DEV_CONFIG.unlockChaos });
  restore();
});

test("the shop's prices and rules are unchanged", () => {
  assert.deepEqual(ECONOMY.vehicles, { starter: 0, super: 1500, mini: 1500, monster: 2500, armored: 3000 });
  assert.deepEqual(ECONOMY.freePerGame, { repair: 3, shield: 3, exclusive: 3 });
  assert.equal(ECONOMY.pass.price, 2500);
  const p = new Progress(memory(), DEV_PROGRESS_KEY);
  const e = new Economy(p);
  devGiveCredits(p, 1000);
  assert.equal(e.buyVehicle("mini").reason, "points", "buying still costs the real price");
});
