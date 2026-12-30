// 10th round (continuous play): the game open in two tabs. Each tab kept
// the save it had loaded and wrote all of it back on every change, so the
// tab that wrote last erased the other tab's credits, cars and items.
// Progress.watch takes over a save another tab wrote (the browser's
// "storage" event) before this tab's next change.
import test from "node:test";
import assert from "node:assert/strict";
import { Progress, PROGRESS_KEY } from "../src/game/progress.js";
import { Economy } from "../src/game/economy.js";

// One storage shared by two "tabs"; a write by one sends the storage event
// to the other tab only (as browsers do).
function browser() {
  const data = new Map();
  const tabs = [];
  const storage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem(k, v) {
      data.set(k, String(v));
      for (const t of tabs) if (t !== storage.writer) t.dispatchEvent(Object.assign(new Event("storage"), { key: k, storageArea: storage }));
    },
  };
  const tab = () => {
    const win = new EventTarget();
    tabs.push(win);
    const p = new Progress(storage);
    // (Writes made through this tab's Progress come from this tab.)
    const save = p.save.bind(p);
    p.save = () => {
      storage.writer = win;
      save();
      storage.writer = null;
    };
    return { win, p, e: new Economy(p) };
  };
  return { storage, tab, saved: () => JSON.parse(data.get(PROGRESS_KEY)) };
}

test("two tabs: what either tab earns or buys is kept (no tab erases the other's)", () => {
  const b = browser();
  const A = b.tab(), B = b.tab();
  assert.ok(A.p.watch(A.win) && B.p.watch(B.win));
  A.p.pay("a:1", "base", 1000);
  B.p.pay("b:1", "coins-0", 40);
  A.p.pay("a:2", "base", 500);
  assert.equal(b.saved().credits, 1540);
  assert.equal(A.p.credits, 1540);
  assert.equal(B.p.credits, 1540);
  // A purchase in one tab, then a payout in the other.
  assert.equal(B.e.buyPack("repair").ok, true);
  A.p.pay("a:3", "coins-0", 10);
  assert.equal(b.saved().credits, 1540 - 500 + 10);
  assert.equal(b.saved().shop.stock.repair, 5);
  assert.equal(A.e.stock("repair"), 5);
  // A car bought in one tab is owned in the other.
  A.p.pay("a:4", "base", 5000);
  assert.equal(A.e.buyVehicle("mini").ok, true);
  B.p.pay("b:2", "coins-0", 1);
  assert.ok(b.saved().vehicles.owned.includes("mini"));
  assert.ok(B.p.data.vehicles.owned.includes("mini"));
  assert.equal(b.saved().credits, 1050 + 5000 - 1500 + 1);
});

test("without watch a tab still keeps its own save (the old behaviour is unchanged for a single tab)", () => {
  const b = browser();
  const A = b.tab();
  A.p.pay("a:1", "base", 70);
  assert.equal(b.saved().credits, 70);
  assert.equal(new Progress(b.storage).credits, 70);
});

test("watch: other keys are ignored; the change hook is told; a payout already made is not made again", () => {
  const b = browser();
  const A = b.tab(), B = b.tab();
  B.p.watch(B.win);
  let told = 0;
  B.p.onExternalChange = () => told++;
  B.win.dispatchEvent(Object.assign(new Event("storage"), { key: "chase-city-bgm", storageArea: b.storage }));
  assert.equal(told, 0);
  A.p.pay("a:1", "base", 100);
  assert.equal(told, 1);
  // (The same run's payout reaching the other tab's Progress: paid once.)
  assert.equal(B.p.pay("a:1", "base", 100), 0);
  assert.equal(b.saved().credits, 100);
  // A second watch() call adds nothing.
  assert.equal(B.p.watch(B.win), false);
});
