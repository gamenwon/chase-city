// The corner building brought down step by step for looking at, without
// driving: whole, struck, partly broken, fully collapsed, what is left. The
// blows are the game's own (game/buildings.js), only nobody drives.
import { hitWall, blastWalls } from "../../game/buildings.js";
import { clear } from "./lineup.js";
import { HERO } from "./site.js";

export const STEPS = [["whole", "정상", 1.4], ["struck", "충돌", 1.7], ["part", "부분 파괴", 3], ["fall", "완전 붕괴", 4.2], ["left", "잔해", 0]];
export class Show {
  // T: the page's tools (main.js).
  constructor(T) { Object.assign(this, { T, at: -1, t: 0, slow: 1, changed: () => {} }); }
  get on() { return this.at >= 0; }
  // From the start up to this step, then on by itself (once: just this one).
  play(id = "whole", once = false) {
    const { T } = this, n = STEPS.findIndex(([k]) => k === id);
    T.restart();
    const b = (this.b = T.sim.layout.buildings[HERO]), p = T.sim.player, tall = innerHeight > innerWidth; // (a phone held upright: the building in the middle)
    clear(T), Object.assign(p, { x: b.x + b.w / 2 + 6.5, z: b.z + b.d / 2 + 1.5, angle: 0.25, vx: 0, vz: 0, speed: 0 });
    T.view.cameraRig.reset(), T.view.cameraRig.update({ ...p, x: b.x + b.w / 2 - (tall ? 7 : 0.5), z: b.z + b.d / 2 + (tall ? 6 : 2) }, 5), T.settle(0);
    (this.once = once), (this.at = 0), (this.t = 0);
    // (Everything before it is over already: its moments run through unseen.)
    for (let i = 1; i <= n; i++) { this.blow(STEPS[i][0]); (this.at = i); if (i < n) for (let k = 0; k < 80; k++) T.settle(1 / 20); }
    this.changed();
  }
  stop() { (this.at = -1), this.changed(); }
  step(dt) {
    this.t += dt;
    const long = STEPS[this.at]?.[2];
    if (this.once || !long || this.t < long) return;
    (this.t = 0), this.at++, this.blow(STEPS[this.at][0]), this.changed();
  }
  blow(id) {
    const { sim } = this.T, b = this.b, X = b.x + b.w / 2, Z = b.z + b.d / 2, cells = sim.buildingCells.cells.filter((c) => c.building === HERO);
    const near = (x, z) => cells.filter((c) => c.alive).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
    const ram = (x, z, vx, vz, impact) => { const c = near(x, z); c && hitWall(sim, { x, z, vx, vz }, c, impact, 1, { x: vx, z: vz }); };
    if (id === "struck") ram(X - 1.2, Z + 1, 0, -11, 11.5);
    if (id === "part") ram(X + 0.6, Z + 0.8, -9, -14, 17);
    // (A blast inside it by the game's own rule, big enough for every part.)
    if (id === "fall") blastWalls(sim, { x: b.x, z: b.z }, 40, 1.6);
  }
}
