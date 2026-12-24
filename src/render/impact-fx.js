// V2.0 6th round: impact feedback - what makes the player's own crashes,
// a building coming down and a chain reaction land on screen. Render only:
// it reads cues the game already leaves (sim.impacts, sim.structureHit,
// sim.structureFall, sim.events explosions) and never changes the game.
//
//   the player's crash      a camera kick by how hard it was (a wall, a
//                           police car), sparks at the hit from 12 m/s
//   a building hit          a kick, chips and a shock ring at the face, and
//                           how many more hits it takes ("균열" on the first)
//   a building comes down   a big kick, a ring, a short screen flash - more
//                           when the player's BULLDOZER / GIANT did it
//   a chain reaction        each link near the player flashes the screen a
//                           little more (capped)
// The flash is one fixed full-screen element, faded by opacity only
// (gentler with prefers-reduced-motion).
export const IMPACT_FX = Object.freeze({
  crashFrom: 7, // m/s: a crash below this gives no kick
  crashRef: 30, // m/s for the full crash kick
  crashKick: 0.5,
  hitKick: 0.22, // + hitKickPer x the hit's strength (0..1)
  hitKickPer: 0.3,
  fallKick: 0.9,
  itemFallKick: 1.1,
  fallNear: 70, // m: a collapse further off gives no flash
  flashFall: 0.32, // screen flash opacity at its peak
  flashItem: 0.45,
  flashChain: 0.12, // per chain link (depth), capped
  flashChainMax: 0.36,
  chainNear: 45,
  flashLife: 0.28, // s
  // (A cue older than this when a frame comes is not played: a frame
  // after a long hitch, not an old one. Slow frames still play it.)
  stale: 1,
});

export class ImpactFx {
  constructor(cameraRig, hitFx) {
    this.cameraRig = cameraRig;
    this.hitFx = hitFx;
    this.flashEl = null;
    this.reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.reset();
  }
  reset(sim = null) {
    this.sim = sim;
    this.impactSeen = sim?.impactId ?? 0;
    this.eventSeen = sim?.eventId ?? 0;
    this.hitAt = sim?.structureHit?.at ?? -1;
    this.fallAt = sim?.structureFall?.at ?? -1;
    this.flash = 0;
    this.flashColor = "255,244,214";
    if (this.flashEl) this.flashEl.style.opacity = "0";
  }
  kick(k) {
    if (k > 0) this.cameraRig?.kick?.(this.reduced ? k * 0.5 : k);
  }
  flashUp(level, color) {
    const v = this.reduced ? level * 0.4 : level;
    if (v > this.flash) {
      this.flash = v;
      this.flashColor = color;
    }
  }
  element() {
    if (this.flashEl || typeof document === "undefined") return this.flashEl;
    const el = document.createElement("div");
    el.id = "impact-flash";
    el.setAttribute("aria-hidden", "true");
    document.body.append(el);
    return (this.flashEl = el);
  }
  update(sim, dt) {
    if (sim !== this.sim) this.reset(sim);
    const p = sim.player, now = sim.elapsed;
    const near = (x, z, r) => Math.hypot(x - p.x, z - p.z) < r;
    // The player's crashes (police cars, walls): a kick by strength.
    let crash = 0, at = null;
    for (const im of sim.impacts || []) {
      if (im.id <= this.impactSeen) continue;
      this.impactSeen = im.id;
      if (!String(im.kind).startsWith("player") || now - im.time > IMPACT_FX.stale) continue;
      if (im.strength > crash) (crash = im.strength), (at = im);
    }
    if (crash > IMPACT_FX.crashFrom) {
      this.kick(IMPACT_FX.crashKick * Math.min(1, (crash - IMPACT_FX.crashFrom) / (IMPACT_FX.crashRef - IMPACT_FX.crashFrom)));
      if (crash >= 12) this.hitFx?.burst(at.x, p.y || 0, at.z, Math.min(14, 4 + Math.round(crash / 3)), now, { speed: 6 });
    }
    // A building hit that did not bring it down: kick, chips, a ring, and
    // how many more hits it takes.
    const h = sim.structureHit;
    if (h && h.at > this.hitAt) {
      this.hitAt = h.at;
      if (now - h.at < IMPACT_FX.stale) {
        this.kick(IMPACT_FX.hitKick + IMPACT_FX.hitKickPer * (h.strength || 0));
        this.hitFx?.ring(h.x, p.y || 0, h.z, now);
        this.hitFx?.burst(h.x, p.y || 0, h.z, 6, now, { color: 0xcfc4b0, speed: 6, chunks: 4 });
        if (h.hitsLeft > 0) this.hitFx?.number(h.hitsLeft === 1 ? "1 MORE!" : `${h.hitsLeft} MORE`, h.x, (p.y || 0) + 4, h.z, now, { color: "#ffd23a" });
      }
    }
    // A building coming down near the player.
    const f = sim.structureFall;
    if (f && f.at > this.fallAt) {
      this.fallAt = f.at;
      if (now - f.at < IMPACT_FX.stale && near(f.x, f.z, IMPACT_FX.fallNear)) {
        const d = Math.hypot(f.x - p.x, f.z - p.z), k = Math.max(0.35, 1 - d / IMPACT_FX.fallNear);
        this.kick((f.item ? IMPACT_FX.itemFallKick : IMPACT_FX.fallKick) * k * (f.byPlayer ? 1 : 0.6));
        this.flashUp((f.item ? IMPACT_FX.flashItem : IMPACT_FX.flashFall) * k * (f.byPlayer ? 1 : 0.5), f.item ? "255,214,120" : "255,244,214");
        this.hitFx?.ring(f.x, 0, f.z, now);
        this.hitFx?.burst(f.x, 0, f.z, 10, now, { color: 0xb9ab92, speed: 9, chunks: 8 });
        if (f.byPlayer) this.hitFx?.number(f.item ? "SMASH!" : "COLLAPSE!", f.x, Math.min(14, f.h * 0.6 + 3), f.z, now, { color: "#ffd23a", big: true });
      }
    }
    // Chain reactions: each link near the player flashes a little more.
    for (const e of sim.events || []) {
      if (e.id <= this.eventSeen) continue;
      this.eventSeen = e.id;
      if (e.type !== "explosion" || !(e.chainDepth > 0) || now - e.time > IMPACT_FX.stale) continue;
      if (!near(e.x, e.z, IMPACT_FX.chainNear)) continue;
      this.flashUp(Math.min(IMPACT_FX.flashChainMax, IMPACT_FX.flashChain * e.chainDepth), "255,176,80");
    }
    // The flash fades.
    const el = this.flash > 0.005 || this.flashEl ? this.element() : null;
    if (el) {
      el.style.background = `rgb(${this.flashColor})`;
      el.style.opacity = this.flash > 0.005 ? this.flash.toFixed(3) : "0";
    }
    this.flash = Math.max(0, this.flash - (dt / IMPACT_FX.flashLife) * Math.max(this.flash, 0.2));
  }
}
