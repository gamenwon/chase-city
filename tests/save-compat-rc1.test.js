// RC1 save compatibility: a save from any earlier V2.0 build loads with
// everything kept; a damaged save (a field null or of the wrong type,
// credits that are not a plain number) never stops the game from starting;
// the car purchase rules hold to the exact point.
import test from "node:test";
import assert from "node:assert/strict";
import { Progress, PROGRESS_KEY, emptyProgress } from "../src/game/progress.js";
import { Economy, ECONOMY } from "../src/game/economy.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";

const storage = (raw) => {
  const data = new Map();
  if (raw !== undefined) data.set(PROGRESS_KEY, raw);
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
};
// What main.js does on start: the saved car back to the coupe when it is
// not in the lineup or not owned.
const boot = (s) => {
  const p = new Progress(s);
  if (!PLAYER_LINEUP.includes(p.selectedVehicle)) p.selectVehicle("starter");
  const e = new Economy(p);
  if (!e.owns(p.selectedVehicle)) p.selectVehicle("starter");
  return { p, e };
};
// Everything a home screen, a run and a result screen read or write.
const play = ({ p, e }) => {
  p.missionRecord("coinRush");
  p.standardStatus("downtown");
  p.chaosRecord("downtown");
  p.chaosRecord("downtown", "starter");
  p.vehicleRecord("coinRush", "starter");
  e.beginRun("t:1");
  p.pay("t:1", "base", 100);
  p.recordRun("coinRush", { success: true, time: 50 });
  p.recordVehicleRun("coinRush", "starter", { success: true, score: 5, bigCoins: 0, time: 50 });
  p.recordStandard("downtown", "coin", "starter");
  p.recordChaos("downtown", "starter", { score: 1, time: 1 });
  p.recordScore("cityChaos", 3);
};
const saved = (o) => JSON.stringify({ ...emptyProgress(), ...o });

// A save as the 7th round build (and every build since the shop, same
// version 1 format) wrote it after some play and shopping.
const OLD_SAVE = {
  version: 1,
  credits: 2500,
  missions: {
    coinRush: { plays: 2, clears: 1, bestTime: 71.5, byVehicle: { starter: { plays: 1, clears: 1, bestScore: 840, bestTime: 71.5, best: { score: 840, bigCoins: 3, success: true, time: 71.5 } } } },
    cityChaos: { plays: 1, clears: 0, bestTime: null, bestScore: 15230, best: { time: 200, wanted: 4, vehicle: "starter", score: 15230 } },
  },
  vehicles: { owned: ["starter", "mini", "monster"], selected: "monster" },
  lastMission: "cargoRun",
  lastMap: "port",
  paidRuns: ["s1:1:base", "s1:2:base"],
  standard: { downtown: { coin: { starter: 1 }, cargo: { starter: 1 }, escape: { starter: 1 }, target: { starter: 1 } } },
  trophies: { downtown: { bronze: { at: 1, reward: { points: 0, customization: null, paid: false } }, silver: { at: 1, reward: { points: 0, customization: null, paid: false } }, gold: { at: 1, reward: { points: 0, customization: null, paid: false } } } },
  chaos: { downtown: { plays: 1, best: { score: 22000, time: 341, missions: 5, combo: 7, police: 12, buildings: 9, vehicle: "starter" }, byVehicle: { starter: { score: 22000, time: 341, missions: 5, combo: 7, police: 12, buildings: 9, vehicle: "starter" } } } },
  shop: { stock: { repair: 4, shield: 1, exclusive: 0 }, pass: { left: 9, lastRun: "s1:4" }, ads: ["ad-1"] },
};

test("an earlier build's save loads unchanged: credits, cars, selection, records, trophies, shop", () => {
  const s = storage(JSON.stringify(OLD_SAVE));
  const { p, e } = boot(s);
  for (const k of Object.keys(OLD_SAVE)) assert.deepEqual(p.data[k], OLD_SAVE[k], k);
  assert.equal(e.points, 2500);
  assert.equal(p.selectedVehicle, "monster");
  assert.equal(p.chaosUnlocked("downtown"), true);
  // An old run is not paid again; a new one is.
  assert.equal(p.pay("s1:1", "base", 1200), 0);
  assert.equal(p.pay("rc:1", "base", 100), 100);
  // Written by RC1, read by RC1 again.
  const again = boot(s);
  assert.deepEqual(again.p.data, p.data);
});

test("a damaged save never stops the game: the damaged field starts over, the rest is kept", () => {
  const cases = {
    "vehicles null": { vehicles: null },
    "vehicles array": { vehicles: [] },
    "missions null": { missions: null },
    "missions array": { missions: [] },
    "paidRuns null": { paidRuns: null },
    "paidRuns object": { paidRuns: {} },
    "chaos map without byVehicle": { chaos: { downtown: { plays: 1, best: { score: 5 } } } },
    "chaos map with plays null": { chaos: { downtown: { plays: null, best: null, byVehicle: {} } } },
  };
  for (const [name, fields] of Object.entries(cases)) {
    const s = storage(saved({ credits: 777, lastMap: "port", ...fields }));
    let game;
    assert.doesNotThrow(() => (game = boot(s)), name);
    assert.doesNotThrow(() => play(game), name);
    assert.equal(game.p.selectedVehicle, "starter", name);
    assert.equal(game.p.data.lastMap, "port", name);
    assert.equal(game.p.credits, 877, name); // (777 kept, +100 paid)
  }
  // The CHAOS best of a map whose per-car table was missing is kept.
  const s = storage(saved({ chaos: { downtown: { plays: 1, best: { score: 5000, vehicle: "starter" } } } }));
  const { p } = boot(s);
  assert.equal(p.chaosRecord("downtown", "starter"), null);
  p.recordChaos("downtown", "mini", { score: 10, time: 1 });
  assert.equal(p.chaosRecord("downtown").score, 5000);
  assert.equal(p.chaosRecord("downtown", "mini").score, 10);
});

test("saved credits are a plain, finite, non-negative number (never text, Infinity or below zero)", () => {
  const cases = [
    [saved({ credits: 2500 }), 2500],
    [saved({ credits: 0 }), 0],
    [saved({ credits: "5000" }), 5000],
    [saved({ credits: "abc" }), 0],
    [saved({ credits: null }), 0],
    [saved({ credits: -500 }), 0],
    [saved({ credits: true }), 0],
    ['{"version":1,"credits":1e400}', 0],
    [JSON.stringify({ version: 1 }), 0],
  ];
  for (const [raw, want] of cases) {
    const { p, e } = boot(storage(raw));
    assert.equal(p.credits, want, raw);
    assert.equal(typeof p.credits, "number");
    // A paid run adds (not text joined on).
    p.pay("c:1", "base", 100);
    assert.equal(p.credits, want + 100, raw);
    assert.equal(e.buyVehicle("armored").ok, want + 100 >= 3000);
  }
});

test("unreadable or other-version saves start a fresh save without throwing; blocked storage keeps the session", () => {
  for (const raw of ["{version:1,", "", "null", "5", "[1]", saved({ version: 2, credits: 9 }), saved({ version: "1", credits: 9 })]) {
    let game;
    assert.doesNotThrow(() => (game = boot(storage(raw))), raw);
    assert.deepEqual(game.p.data.vehicles, { owned: ["starter"], selected: "starter" });
    assert.equal(game.p.credits, 0);
    assert.doesNotThrow(() => play(game));
  }
  const blocked = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceededError"); } };
  const p = new Progress(blocked);
  assert.equal(p.pay("b:1", "base", 1600), 1600);
  const e = new Economy(p);
  assert.equal(e.buyVehicle("mini").ok, true);
  assert.equal(e.owns("mini"), true);
  // Quota full on write: the session keeps going with what it has.
  const full = storage(saved({ credits: 1500 }));
  full.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  const g = boot(full);
  assert.equal(g.e.buyVehicle("super").ok, true);
  assert.equal(g.p.credits, 0);
});

test("cars: prices as specified; exact points buy, one short is refused; bought once; selection kept on reload", () => {
  assert.deepEqual({ ...ECONOMY.vehicles }, { starter: 0, super: 1500, mini: 1500, monster: 2500, armored: 3000 });
  for (const id of ["mini", "super", "monster", "armored"]) {
    const price = ECONOMY.vehicles[id];
    // One short: refused, nothing changes.
    const short = boot(storage(saved({ credits: price - 1 })));
    assert.deepEqual(short.e.buyVehicle(id), { ok: false, reason: "points" }, id);
    assert.equal(short.p.credits, price - 1);
    assert.equal(short.e.owns(id), false);
    // Exactly enough: bought, 0 left, owned for good, not twice.
    const s = storage(saved({ credits: price }));
    const { p, e } = boot(s);
    assert.deepEqual(e.buyVehicle(id), { ok: true, id });
    assert.equal(p.credits, 0);
    p.pay("x:1", "base", 5000);
    assert.deepEqual(e.buyVehicle(id), { ok: false, reason: "owned" });
    assert.equal(p.credits, 5000);
    p.selectVehicle(id);
    const again = boot(s);
    assert.equal(again.p.selectedVehicle, id);
    assert.equal(again.e.owns(id), true);
    assert.equal(again.p.credits, 5000);
    assert.deepEqual(again.p.data.vehicles.owned, ["starter", id]);
  }
  // BASIC is free and cannot be bought; an unknown car cannot be bought.
  const { e } = boot(storage(saved({ credits: 10000 })));
  assert.equal(e.owns("starter"), true);
  assert.equal(e.buyVehicle("starter").reason, "owned");
  assert.equal(e.buyVehicle("tank").reason, "unknown");
  assert.equal(e.points, 10000);
});
