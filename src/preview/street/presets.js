// The compared looks. "old" is the game as it is, nothing added.
export const PRESETS = {
  old: { name: "기존", on: false, car: "old", house: null },
  high: { name: "고품질", on: true, car: "high", house: "high", bloom: 0.62, grade: true, baked: true, env: true, fit: true, police: true, budget: 1, light: true, tiers: "high" },
  balanced: { name: "균형", on: true, car: "mid", house: "auto", bloom: 0.55, grade: true, baked: true, env: true, fit: true, police: true, budget: 0.7, light: false, tiers: "balanced" },
};
// Steps the picture can take down when the device cannot keep up. Models
// and light stay; only fineness goes. pr: most pixels per point.
export const TIERS = {
  high: (phone) => [{ pr: phone ? 2 : 2, samples: 4, scale: 0.5, levels: 5, shadow: phone ? 2048 : 4096 }],
  balanced: (phone) => [
    { pr: phone ? 1.6 : 1.7, samples: 4, scale: 0.5, levels: 5, shadow: 2048 },
    { pr: phone ? 1.3 : 1.35, samples: 4, scale: 0.25, levels: 4, shadow: phone ? 1536 : 2048 },
    { pr: 1.1, samples: 2, scale: 0.25, levels: 4, shadow: 1024 },
    { pr: 0.9, samples: 0, scale: 0.25, levels: 3, shadow: 1024 },
  ],
};
export const TIER_NAMES = ["상", "중", "하", "최소"];
// Keeps the frame rate by moving one step at a time: down after about a
// second of slow frames, up again only after a long easy stretch.
export class Governor {
  constructor(change) { (this.change = change), this.reset(1); }
  reset(count, at = 0) { (this.count = count), (this.at = at), (this.slow = this.easy = 0), (this.wait = 1.5), (this.failed = Infinity); }
  frame(dt) {
    if (this.count < 2 || dt > 0.2) return;
    if ((this.wait -= dt) > 0) return;
    if (dt > 1 / 50) (this.slow += dt), (this.easy = 0);
    else (this.slow = Math.max(0, this.slow - dt * 0.6)), (this.easy += dt);
    if (this.slow > 1 && this.at < this.count - 1) (this.failed = this.at), this.move(1);
    else if (this.easy > 12 && this.at > 0 && this.at - 1 > this.failed) this.move(-1);
  }
  move(d) { (this.at += d), (this.slow = this.easy = 0), (this.wait = 1.5), this.change(this.at); }
}
