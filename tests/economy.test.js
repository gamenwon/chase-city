// Shop & economy: purchases, insufficient points, free-then-bought item
// use, the bought stock kept across games, the rewarded-ad reward (once,
// none when cancelled), the 10-game pass (replaces the free allowance,
// one game per run, no carry-over), car ownership, saving.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { createLayout } from "../src/world/layout.js";
import { Progress } from "../src/game/progress.js";
import { Economy, ECONOMY } from "../src/game/economy.js";
import { applyAllowance, useItem, grantItem } from "../src/game/items.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";

function store() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
const fresh = (s = store()) => {
  const p = new Progress(s);
  return { s, p, e: new Economy(p) };
};
// A game with the shop's allowance (as main.js starts one).
function game(e, run, vehicle = "starter") {
  const sim = new Simulation(createLayout(), { reinforcements: false, barricades: false, vehicle });
  sim.start();
  sim.onStockUse = (kind) => e.useStock(kind);
  const a = e.beginRun(run);
  applyAllowance(sim, a.free, a.stock);
  return { sim, a };
}

test("config: prices, amounts, pass and cars as specified", () => {
  assert.deepEqual(ECONOMY.freePerGame, { repair: 3, shield: 3, exclusive: 3 });
  for (const k of ["repair", "shield", "exclusive"]) assert.deepEqual({ ...ECONOMY.packs[k] }, { amount: 5, price: 500 });
  assert.equal(ECONOMY.pass.price, 2500);
  assert.equal(ECONOMY.pass.games, 10);
  assert.deepEqual({ ...ECONOMY.pass.perGame }, { repair: 5, shield: 5, exclusive: 10 });
  assert.deepEqual({ ...ECONOMY.vehicles }, { starter: 0, super: 1500, mini: 1500, monster: 2500, armored: 3000 });
});

test("purchases: points spent, refused without enough, nothing changes then", () => {
  const { p, e } = fresh();
  assert.deepEqual(e.buyPack("repair"), { ok: false, reason: "points" });
  assert.equal(e.stock("repair"), 0);
  p.data.credits = 1200;
  assert.equal(e.buyPack("repair").ok, true);
  assert.equal(e.buyPack("exclusive").ok, true);
  assert.equal(e.points, 200);
  assert.equal(e.stock("repair"), 5);
  assert.equal(e.stock("exclusive"), 5);
  assert.equal(e.buyPack("shield").ok, false);
  assert.equal(e.points, 200);
  assert.equal(e.stock("shield"), 0);
});

test("items: a new game starts at 3/3/3 free; free ones first, then bought; unused bought ones stay", () => {
  const { p, e } = fresh();
  p.data.credits = 500;
  e.buyPack("exclusive"); // CLEAR for the BASIC car
  const { sim } = game(e, "r1");
  assert.deepEqual(Object.values(sim.items).map((x) => x.count), [3, 3, 8]);
  for (let i = 0; i < 3; i++) assert.equal(useItem(sim, "clear").ok, true);
  assert.equal(e.stock("exclusive"), 5, "the three free ones used first");
  assert.equal(useItem(sim, "clear").ok, true);
  assert.equal(e.stock("exclusive"), 4, "then a bought one");
  assert.equal(sim.items.clear.count, 4);
  // Next game: free allowance reset to 3, the 4 bought still there.
  const g2 = game(e, "r2").sim;
  assert.equal(g2.items.clear.count, 3 + 4);
  assert.equal(g2.items.repair.count, 3);
  // Saved.
  assert.equal(new Economy(new Progress(e.progress.storage)).stock("exclusive"), 4);
});

test("items: CHAOS-style top-up caps the free part only; unlimited (dev) uses nothing", () => {
  const { p, e } = fresh();
  p.data.credits = 500;
  e.buyPack("shield");
  const { sim } = game(e, "r1");
  assert.equal(sim.items.shield.count, 8);
  assert.equal(grantItem(sim, "shield", 1), 0, "free part already at the cap of 3");
  DEV_CONFIG.unlimitedItems = true;
  try {
    const g = game(e, "r2").sim;
    g.itemsUnlimited = true;
    for (let i = 0; i < 10; i++) useItem(g, "clear");
    assert.equal(e.stock("shield"), 5);
  } finally {
    DEV_CONFIG.unlimitedItems = false;
  }
});

test("rewarded ad: one item per completed ad, never twice for the same ad, nothing when cancelled", () => {
  const { e } = fresh();
  assert.equal(e.claimAd("ad-1", "shield"), 1);
  assert.equal(e.claimAd("ad-1", "shield"), 0);
  assert.equal(e.stock("shield"), 1);
  // (A cancelled ad never reaches claimAd: see ui/shop.js; covered in the browser test.)
  assert.equal(e.claimAd("", "shield"), 0);
  assert.equal(e.claimAd("ad-2", "nothing"), 0);
  assert.equal(e.stock("shield"), 1);
});

test("10-game pass: replaces the free allowance, one game per run (retries too, never twice), expires, no carry-over", () => {
  const { p, e } = fresh();
  p.data.credits = 3000;
  assert.equal(e.buyPass().ok, true);
  assert.equal(e.points, 500);
  assert.equal(e.passLeft, 10);
  const { sim, a } = game(e, "s:1", "super");
  assert.equal(a.pass, true);
  assert.deepEqual(Object.values(sim.items).map((x) => x.count), [5, 5, 10]);
  assert.equal(e.passLeft, 9);
  // The same run again (e.g. a second start call): no second deduction.
  assert.equal(e.beginRun("s:1").pass, true);
  assert.equal(e.passLeft, 9);
  // Use some; the next game is 5/5/10 again, not more.
  useItem(sim, "bomb");
  for (let r = 2; r <= 10; r++) {
    const g = game(e, `s:${r}`, "super");
    assert.deepEqual(Object.values(g.sim.items).map((x) => x.count), [5, 5, 10], `game ${r}`);
  }
  assert.equal(e.passLeft, 0);
  const after = game(e, "s:11", "super");
  assert.equal(after.a.pass, false);
  assert.deepEqual(Object.values(after.sim.items).map((x) => x.count), [3, 3, 3]);
  assert.equal(e.passLeft, 0);
});

test("cars: BASIC free, others bought once and kept; refused without points; dev override; saved", () => {
  const { s, p, e } = fresh();
  assert.equal(e.owns("starter"), true);
  assert.equal(e.owns("monster"), false);
  assert.deepEqual(e.buyVehicle("monster"), { ok: false, reason: "points" });
  p.data.credits = 2600;
  assert.equal(e.buyVehicle("monster").ok, true);
  assert.equal(e.points, 100);
  assert.equal(e.buyVehicle("monster").reason, "owned");
  assert.equal(new Economy(new Progress(s)).owns("monster"), true);
  DEV_CONFIG.unlockAllVehicles = true;
  try {
    assert.equal(e.owns("armored"), true);
  } finally {
    DEV_CONFIG.unlockAllVehicles = false;
  }
  assert.equal(e.owns("armored"), false);
});

test("save data: an older save keeps its records and credits; the shop data is added empty", () => {
  const s = store();
  s.setItem("chase-city-progress", JSON.stringify({ version: 1, credits: 777, missions: { coinRush: { plays: 4, clears: 2, bestTime: 50 } }, vehicles: { owned: ["starter"], selected: "starter" }, standard: { downtown: { coinRush: { starter: 1 } } } }));
  const { p, e } = fresh(s);
  assert.equal(e.points, 777);
  assert.equal(p.missionRecord("coinRush").clears, 2);
  assert.deepEqual(p.data.standard.downtown, { coinRush: { starter: 1 } });
  assert.deepEqual(p.data.shop.stock, { repair: 0, shield: 0, exclusive: 0 });
  assert.equal(e.passLeft, 0);
});

test("result reward paid once per run (existing pay)", () => {
  const { p } = fresh();
  assert.equal(p.pay("x:1", "base", 300), 300);
  assert.equal(p.pay("x:1", "base", 300), 0);
  assert.equal(p.credits, 300);
});

test("dev: test points and economy reset (records kept)", () => {
  const { p, e } = fresh();
  p.recordRun("coinRush", { success: true, time: 40 });
  e.devGrant();
  assert.equal(e.points, ECONOMY.devGrant);
  e.buyPass();
  e.buyVehicle("mini");
  e.devReset();
  assert.equal(e.points, 0);
  assert.equal(e.passLeft, 0);
  assert.equal(e.owns("mini"), false);
  assert.equal(p.missionRecord("coinRush").clears, 1);
});
