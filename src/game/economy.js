// Shop & economy (test configuration). Spendable points are the saved game
// credits (Progress.credits, shown as 코인 / P); a run's score is separate
// and never spent. Everything adjustable is in ECONOMY below.
//
//   items     packs bought with points go to a saved stock, kept apart from
//             each game's free allowance; a game uses its free items first,
//             then the stock (what is left stays for later games)
//   ad        a rewarded ad (simulated until a real provider exists) adds
//             one of the chosen item to the stock, once per completed ad
//   pass      N games: while games are left, each game's free allowance is
//             the pass's (instead of the default); one game is taken when
//             a game starts (retries too), never twice for the same run;
//             what a game leaves unused is not carried over
//   vehicles  bought once, owned for good (BASIC free)
//
// Saved inside the progress save (version 1; an older save simply has no
// shop data yet and starts with an empty stock and no pass).
import { DEV_CONFIG } from "./dev-config.js";

export const ECONOMY = Object.freeze({
  // Free items every game (no pass): REPAIR, SHIELD, the car's own item.
  freePerGame: Object.freeze({ repair: 3, shield: 3, exclusive: 3 }),
  // Item packs: how many, for how many points.
  packs: Object.freeze({
    repair: Object.freeze({ amount: 5, price: 500 }),
    shield: Object.freeze({ amount: 5, price: 500 }),
    exclusive: Object.freeze({ amount: 5, price: 500 }),
  }),
  // One completed rewarded ad: this many of the chosen item.
  adReward: 1,
  // The simulated ad's length (s).
  adSeconds: 3,
  pass: Object.freeze({ price: 2500, games: 10, perGame: Object.freeze({ repair: 5, shield: 5, exclusive: 10 }) }),
  vehicles: Object.freeze({ starter: 0, super: 1500, mini: 1500, monster: 2500, armored: 3000 }),
  // Development: points added by the test grant.
  devGrant: 10000,
});
export const STOCK_KINDS = Object.freeze(["repair", "shield", "exclusive"]);
// A car's slot id -> stock kind (the third slot is the car's own item).
export const stockKind = (slotIndex) => STOCK_KINDS[Math.min(slotIndex, 2)];

const emptyShop = () => ({ stock: { repair: 0, shield: 0, exclusive: 0 }, pass: { left: 0, lastRun: null }, ads: [] });

export class Economy {
  constructor(progress, config = ECONOMY) {
    this.progress = progress;
    this.config = config;
    this.normalize();
  }
  // The shop data in the save, filled in where an older save has none
  // (also after the save was taken over from another tab: progress.watch).
  normalize() {
    const d = this.progress.data;
    const s = (d.shop && typeof d.shop === "object" ? d.shop : {});
    d.shop = { ...emptyShop(), ...s, stock: { ...emptyShop().stock, ...(s.stock || {}) }, pass: { ...emptyShop().pass, ...(s.pass || {}) }, ads: Array.isArray(s.ads) ? s.ads : [] };
    if (!Array.isArray(d.vehicles?.owned)) d.vehicles = { ...(d.vehicles || {}), owned: ["starter"] };
  }
  get shop() {
    return this.progress.data.shop;
  }
  get points() {
    return this.progress.data.credits;
  }
  get passLeft() {
    return this.shop.pass.left;
  }
  stock(kind) {
    return this.shop.stock[kind] || 0;
  }
  // Every purchase: refused (nothing changes) without enough points.
  spend(price) {
    if (!(price >= 0) || this.points < price) return false;
    this.progress.data.credits -= price;
    return true;
  }
  buyPack(kind) {
    const pack = this.config.packs[kind];
    if (!pack) return { ok: false, reason: "unknown" };
    if (!this.spend(pack.price)) return { ok: false, reason: "points" };
    this.shop.stock[kind] += pack.amount;
    this.progress.save();
    return { ok: true, kind, amount: pack.amount };
  }
  buyPass() {
    const p = this.config.pass;
    if (!this.spend(p.price)) return { ok: false, reason: "points" };
    this.shop.pass.left += p.games;
    this.progress.save();
    return { ok: true, games: p.games };
  }
  owns(vehicleId) {
    return !!(DEV_CONFIG.unlockAllVehicles || this.config.vehicles[vehicleId] === 0 || this.progress.data.vehicles.owned.includes(vehicleId));
  }
  price(vehicleId) {
    return this.config.vehicles[vehicleId] ?? null;
  }
  buyVehicle(id) {
    const price = this.price(id);
    if (price == null) return { ok: false, reason: "unknown" };
    if (this.progress.data.vehicles.owned.includes(id)) return { ok: false, reason: "owned" };
    if (!this.spend(price)) return { ok: false, reason: "points" };
    this.progress.data.vehicles.owned.push(id);
    this.progress.save();
    return { ok: true, id };
  }
  // A completed rewarded ad (token: that ad's own id): the reward once.
  claimAd(token, kind) {
    if (!token || !STOCK_KINDS.includes(kind) || this.shop.ads.includes(token)) return 0;
    this.shop.ads.push(token);
    if (this.shop.ads.length > 30) this.shop.ads.shift();
    this.shop.stock[kind] += this.config.adReward;
    this.progress.save();
    return this.config.adReward;
  }
  // A game starts (run: its key). The free allowance for it; the pass loses
  // one game, once per run.
  beginRun(run) {
    const pass = this.shop.pass;
    let usesPass = pass.lastRun === run && run != null;
    if (!usesPass && pass.left > 0) {
      pass.left--;
      pass.lastRun = run;
      usesPass = true;
      this.progress.save();
    }
    return { pass: usesPass, free: { ...(usesPass ? this.config.pass.perGame : this.config.freePerGame) }, stock: { ...this.shop.stock } };
  }
  // A bought item used in a game.
  useStock(kind) {
    if (!(this.shop.stock[kind] > 0)) return false;
    this.shop.stock[kind]--;
    this.progress.save();
    return true;
  }
  // Development / QA.
  devGrant(amount = this.config.devGrant) {
    this.progress.data.credits += amount;
    this.progress.save();
  }
  devReset() {
    this.progress.data.credits = 0;
    this.progress.data.shop = emptyShop();
    this.progress.data.vehicles = { owned: ["starter"], selected: "starter" };
    this.progress.save();
  }
}
