// The compared looks. "old" is the game as it is, nothing added; the other
// three are the quality options. post: the picture goes through buffers of
// its own (post.js); without it LOW draws straight to the screen, with the
// same colours worked out in each surface's own shader.
export const PRESETS = {
  old: { name: "기존", on: false, post: false, car: "old", house: null },
  low: { name: "LOW", on: true, post: false, car: "low", house: "low", bloom: 0, grade: true, baked: true, env: false, walls: false, fit: true, police: true, budget: 0.45, light: false, tiers: "low" },
  standard: { name: "STANDARD", on: true, post: true, car: "mid", house: "auto", bloom: 0.55, grade: true, baked: true, env: true, walls: false, fit: true, police: true, budget: 0.7, light: false, tiers: "standard" },
  high: { name: "HIGH", on: true, post: true, car: "high", house: "high", bloom: 0.62, grade: true, baked: true, env: true, walls: true, fit: true, police: true, budget: 1, light: true, tiers: "high" },
};
// Steps the picture can take down when the device cannot keep up. Models
// and light stay; only fineness goes. pr: most pixels per point.
export const TIERS = {
  low: (phone) => [{ pr: phone ? 1.5 : 1.7, shadow: 1024 }, { pr: 1.2, shadow: 1024 }, { pr: 1, shadow: 768 }],
  standard: (phone) => [
    { pr: phone ? 1.6 : 1.7, samples: 4, scale: 0.25, levels: 4, shadow: phone ? 1536 : 2048 },
    { pr: phone ? 1.3 : 1.35, samples: 4, scale: 0.25, levels: 4, shadow: 1536 },
    { pr: 1.1, samples: 2, scale: 0.25, levels: 3, shadow: 1024 },
  ],
  high: (phone) => [
    { pr: 2, samples: 4, scale: 0.5, levels: 5, shadow: phone ? 2048 : 4096 },
    { pr: 1.6, samples: 4, scale: 0.25, levels: 4, shadow: 2048 },
  ],
};
export const TIER_NAMES = ["상", "중", "하"];
// Keeps the frame rate by moving one step at a time: down after about a
// second of slow frames, up again only after a long easy stretch. stuck:
// slow even on the last step (the page then suggests the next lower option).
export class Governor {
  constructor(change) { (this.change = change), this.reset(1); }
  reset(count, at = 0) { (this.count = count), (this.at = at), (this.slow = this.easy = 0), (this.wait = 1.5), (this.failed = Infinity), (this.stuck = false); }
  frame(dt) {
    if (dt > 0.2) return;
    if ((this.wait -= dt) > 0) return;
    if (dt > 1 / 50) (this.slow += dt), (this.easy = 0);
    else (this.slow = Math.max(0, this.slow - dt * 0.6)), (this.easy += dt);
    if (this.easy > 6) this.stuck = false;
    if (this.slow > 1 && this.at < this.count - 1) (this.failed = this.at), this.move(1);
    else if (this.slow > 3) (this.stuck = true), (this.slow = 0);
    else if (this.easy > 12 && this.at > 0 && this.at - 1 > this.failed) this.move(-1);
  }
  move(d) { (this.at += d), (this.slow = this.easy = 0), (this.wait = 1.5), this.change(this.at); }
}
