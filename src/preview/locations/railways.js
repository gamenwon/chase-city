// DESERT MINE: the mining railways, their short wooden trestles and the
// ore conveyor up the cliff (world/mine-assets.js lays them out).
//
//   track      sleepers and two rails on the ground, following it (level
//              crossings where a road crosses): drawn once, one mesh
//   trestles   where a line crosses a dry wash: bents of thick posts with
//              a cap beam and X braces, each down to the ground under it,
//              stringers, sleepers and rails on top, a cart or two on it
//   conveyor   a covered belt on bents from the mill's yard below up over
//              the cliff edge
// A hard hit on a bent's leg (a few lighter ones add up) or a blast beside
// one brings the whole span down: the deck breaks into its lengths, which
// drop to the ground under them and tip, the bents topple, the carts fall
// with it (an explosive cart goes off where it lands, setting off what is
// near: the shared blast system). Cars under it are hit, loose things
// thrown. The wreckage stays for the run; the legs' stumps stay solid
// (nothing new is solid, no route closes).
import * as THREE from "three";
import { hurt } from "../../game/durability.js";
import { B, cyl, bake } from "./parts.js";

const WOOD = 0x6b4a2e, DARK = 0x4a3426, IRON = 0x3a3836, TIE = 0x5a3a22, RED = 0xd62f2a, ORE = [0x8a7e6e, 0x6e6458, 0xa0583a];
const drop = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t);

// A box from a to b (world points), w wide, h high.
function beam(g, a, b, w, h, color) {
  const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const m = B(g, w, h, L, color, 0, 0, 0);
  m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  m.lookAt(b.x, b.y, b.z);
  return m;
}
function track(g, a, b, sleepers = true) {
  const L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, nx = -uz, nz = ux;
  if (sleepers)
    for (let s = 0.4; s < L; s += 0.95) {
      const t = s / L, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
      const m = B(g, 2.0, 0.13, 0.28, TIE, x, y - 0.05, z);
      m.rotation.y = Math.atan2(nx, nz);
    }
  for (const o of [-0.55, 0.55]) beam(g, { x: a.x + nx * o, y: a.y + 0.14, z: a.z + nz * o }, { x: b.x + nx * o, y: b.y + 0.14, z: b.z + nz * o }, 0.09, 0.11, IRON);
}
function bentMesh(g, bent, top) {
  // Two thick posts, a cap beam, a sill, X braces; adapted to the ground
  // under each leg.
  const [l0, l1] = bent.legs;
  for (const l of bent.legs) {
    beam(g, { x: l.x, y: l.ground - 0.3, z: l.z }, { x: l.x, y: top, z: l.z }, 0.36, 0.36, WOOD);
    B(g, 0.7, 0.3, 0.7, 0x8a7e6e, l.x, l.ground - 0.05, l.z);
  }
  const ext = (l, k) => ({ x: bent.x + (l.x - bent.x) * k, y: top, z: bent.z + (l.z - bent.z) * k });
  beam(g, ext(l0, 1.25), ext(l1, 1.25), 0.4, 0.34, DARK);
  const lowY = Math.max(l0.ground, l1.ground) + 0.4;
  if (top - lowY > 1.2) {
    beam(g, { x: l0.x, y: lowY, z: l0.z }, { x: l1.x, y: top - 0.3, z: l1.z }, 0.2, 0.2, WOOD);
    beam(g, { x: l1.x, y: lowY, z: l1.z }, { x: l0.x, y: top - 0.3, z: l0.z }, 0.2, 0.2, WOOD);
  }
}
function cartMesh(g, c) {
  const p = new THREE.Group();
  p.position.set(c.x, c.y, c.z);
  p.rotation.y = c.ry;
  for (const x of [-0.6, 0.6]) for (const z of [-0.55, 0.55]) {
    const w = cyl(p, 0.27, 0.27, 0.12, IRON, 0, 0, 0, 8);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.42, z);
  }
  B(p, 1.9, 0.85, 1.25, 0x7a5232, 0, 0.55, 0);
  B(p, 2.0, 0.12, 1.35, IRON, 0, 1.38, 0);
  if (c.type === "cart") {
    for (const x of [-0.45, 0.45]) B(p, 0.8, 0.42, 0.95, RED, x, 1.4, 0);
  } else for (let i = 0; i < 5; i++) B(p, 0.55, 0.35, 0.5, ORE[i % 3], -0.6 + i * 0.3, 1.35 + (i % 2) * 0.15, (i % 3) * 0.2 - 0.2);
  g.add(p);
  return p;
}

export class MineRails {
  constructor(scene, layout, runtime) {
    this.rt = runtime;
    this.scene = scene;
    this.list = [];
    this.stats = { collapsed: 0, hits: 0 };
    const lines = layout.railways || [];
    // The track on the ground: one mesh.
    const ground = new THREE.Group();
    for (const line of lines) {
      const spanSeg = (k) => line.spans.some((sp) => k - 1 >= sp.k0 && k <= sp.k1);
      for (let k = 1; k < line.pts.length; k++) if (!spanSeg(k)) track(ground, line.pts[k - 1], line.pts[k]);
    }
    if (ground.children.length) {
      this.ground = bake(ground);
      scene.add(this.ground);
    }
    // Each trestle span and the conveyor: standing as one mesh.
    const solids = (layout.obstacles || []).filter((o) => o.kind === "railBent");
    for (const line of lines)
      for (const sp of line.spans) {
        const pts = line.pts.slice(sp.k0, sp.k1 + 1);
        this.list.push(this.build(scene, { kind: "trestle", id: sp.id, pts, bents: sp.bents || [], carts: sp.carts || [], feet: solids.filter((s) => s.span === sp.id) }));
      }
    const cv = layout.conveyor;
    if (cv?.pts?.length) this.list.push(this.build(scene, { kind: "conveyor", id: cv.id, pts: cv.pts, bents: cv.bents || [], carts: [], feet: solids.filter((s) => s.span === cv.id) }));
  }
  // The pieces: the deck in lengths (one per segment), the bents, the
  // carts. Standing, they are baked into one mesh.
  pieces(a) {
    const out = [];
    for (let k = 1; k < a.pts.length; k++) {
      const p = a.pts[k - 1], q = a.pts[k], g = new THREE.Group();
      if (a.kind === "conveyor") {
        // The belt's housing on two stringers, a roof over the belt.
        beam(g, { ...p, y: p.y - 0.2 }, { ...q, y: q.y - 0.2 }, 1.7, 0.35, DARK);
        beam(g, { ...p, y: p.y + 0.25 }, { ...q, y: q.y + 0.25 }, 1.2, 0.12, 0x2a2624);
        beam(g, { ...p, y: p.y + 1.25 }, { ...q, y: q.y + 1.25 }, 1.9, 0.12, 0x9a4a2a);
        for (const o of [-0.85, 0.85]) {
          const L = Math.hypot(q.x - p.x, q.z - p.z), nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L;
          beam(g, { x: p.x + nx * o, y: p.y + 0.2, z: p.z + nz * o }, { x: q.x + nx * o, y: q.y + 0.2, z: q.z + nz * o }, 0.12, 0.6, WOOD);
          for (const e of [p, q]) beam(g, { x: e.x + nx * o, y: e.y - 0.2, z: e.z + nz * o }, { x: e.x + nx * o, y: e.y + 1.25, z: e.z + nz * o }, 0.14, 0.14, WOOD);
        }
      } else {
        const L = Math.hypot(q.x - p.x, q.z - p.z), nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L;
        for (const o of [-0.75, 0.75]) beam(g, { x: p.x + nx * o, y: p.y - 0.12, z: p.z + nz * o }, { x: q.x + nx * o, y: q.y - 0.12, z: q.z + nz * o }, 0.32, 0.36, DARK);
        track(g, p, q);
      }
      const c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 };
      const gr = Math.min(p.ground, q.ground);
      out.push({ g, c, to: Math.max(gr, Math.min(p.ground, q.ground)) + 0.45, fall: k });
    }
    for (const bent of a.bents) {
      const g = new THREE.Group();
      bentMesh(g, bent, bent.y - (a.kind === "conveyor" ? 0.4 : 0.3));
      const gr = Math.min(...bent.legs.map((l) => l.ground));
      out.push({ g, c: { x: bent.x, y: gr, z: bent.z }, bent, to: gr });
    }
    for (const c of a.carts) {
      const g = new THREE.Group();
      cartMesh(g, c);
      out.push({ g, c: { x: c.x, y: c.y, z: c.z }, cart: c, to: c.y });
    }
    return out;
  }
  build(scene, a) {
    const whole = new THREE.Group();
    for (const p of this.pieces(a)) whole.add(p.g);
    a.mesh = bake(whole);
    scene.add(a.mesh);
    a.state = "up";
    a.damage = 0;
    // The ground under the middle (for the cars hit when it lands).
    return a;
  }
  reset() {
    for (const a of this.list) {
      if (a.wreck) {
        this.scene.remove(a.wreck.root);
        a.wreck.root.traverse((o) => o.geometry?.dispose?.());
        a.wreck = null;
      }
      a.mesh.visible = true;
      a.mesh.rotation.set(0, 0, 0);
      a.state = "up";
      a.damage = 0;
      a.anim = null;
    }
    this.stats = { collapsed: 0, hits: 0 };
  }
  // A car against a bent's leg (env: its destruction power).
  touch(sim, car, radius, env = 1) {
    for (const a of this.list) {
      if (a.state !== "up") continue;
      for (const s of a.feet) {
        if ((car.y || 0) > s.yMax) continue;
        const dx = s.x - car.x, dz = s.z - car.z, d = Math.hypot(dx, dz);
        if (d > radius + 0.95 || d < 1e-6) continue;
        const closing = (((car.vx || 0) * dx + (car.vz || 0) * dz) / d) * env;
        if (closing < 2.5 || (a.lastHit && sim.elapsed - a.lastHit < 0.4)) continue;
        a.lastHit = sim.elapsed;
        a.damage += closing / 8;
        this.stats.hits++;
        if (a.damage >= 1) this.collapse(sim, a, s, car);
        else {
          a.wobble = { at: sim.elapsed, amp: Math.min(0.03, closing * 0.004) };
          sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "hit", x: s.x, z: s.z, strength: 8, sound: "crack" });
        }
        break;
      }
    }
  }
  blast(sim, e, R, s) {
    for (const a of this.list) {
      if (a.state !== "up" || s < 0.6) continue;
      const foot = a.feet.find((q) => Math.hypot(q.x - e.x, q.z - e.z) < R * 0.6);
      if (foot) this.collapse(sim, a, foot, { x: e.x, z: e.z, vx: foot.x - e.x, vz: foot.z - e.z }, true);
    }
  }
  collapse(sim, a, foot, car, byBlast = false) {
    a.state = "falling";
    this.stats.collapsed++;
    sim.stats.trestlesDown = (sim.stats.trestlesDown || 0) + 1;
    // The pieces, each its own mesh, round its own centre.
    const root = new THREE.Group();
    const parts = this.pieces(a).map((p) => {
      const holder = new THREE.Group();
      holder.position.set(p.c.x, p.c.y, p.c.z);
      p.g.position.set(-p.c.x, -p.c.y, -p.c.z);
      holder.add(p.g);
      const mesh = bake(holder);
      root.add(mesh);
      return { ...p, mesh, y0: p.c.y };
    });
    this.scene.add(root);
    a.mesh.visible = false;
    // Which way it goes: away from the hit (across the line).
    const dir = Math.atan2(car.vx || foot.x - car.x, car.vz || foot.z - car.z);
    a.wreck = { root, parts, t0: sim.elapsed, dir, landed: false, byPlayer: car === sim.player && !byBlast, seed: Math.round(foot.x * 7 + foot.z * 13) };
    a.anim = true;
    sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "break", x: foot.x, z: foot.z, strength: 14, sound: "crack", byPlayer: car === sim.player });
  }
  step(sim, now) {
    for (const a of this.list) {
      if (a.wobble && a.state === "up") {
        const t = now - a.wobble.at, k = t < 1.2 ? a.wobble.amp * Math.sin(t * 14) * Math.exp(-t * 3.5) : 0;
        a.mesh.rotation.z = k;
        if (t >= 1.2) (a.wobble = null), (a.mesh.rotation.z = 0);
      }
      if (!a.anim || !a.wreck) continue;
      const w = a.wreck, t = now - w.t0;
      let rnd = w.seed;
      const R = () => ((rnd = (rnd * 16807 + 11) % 2147483647) / 2147483647);
      for (const p of w.parts) {
        // Each length a moment after the next (the break runs along it).
        const delay = p.fall != null ? Math.abs(p.fall - a.pts.length / 2) * 0.03 : p.bent ? 0.05 : 0.12;
        const u = drop((t - delay) / 0.75);
        if (p.bent) {
          // Bents topple over, sideways, as they buckle.
          p.mesh.rotation.set(Math.cos(w.dir) * 1.25 * u, 0, -Math.sin(w.dir) * 1.25 * u);
          p.mesh.scale.y = 1 - 0.35 * u;
        } else {
          p.mesh.position.y = (p.to - p.y0) * u;
          const tip = (R() - 0.5) * 0.9 + (p.cart ? 1.3 : 0);
          p.mesh.rotation.set(tip * u * 0.4, (R() - 0.5) * 0.3 * u, Math.sin(w.dir) * 0.35 * u + (p.cart ? 1.4 * u : 0));
        }
      }
      if (!w.landed && t >= 0.9) {
        w.landed = true;
        this.land(sim, a);
      }
      if (t > 1.6) a.anim = null;
    }
  }
  // Down: cars under it hit, loose things thrown, dust; an explosive cart
  // goes off.
  land(sim, a) {
    const pts = a.pts;
    const under = (car) => {
      if (car.level > 0) return false;
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k - 1], q = pts[k], L2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((car.x - p.x) * (q.x - p.x) + (car.z - p.z) * (q.z - p.z)) / L2));
        if (Math.hypot(car.x - p.x - (q.x - p.x) * t, car.z - p.z - (q.z - p.z) * t) < 2.6 && (car.y || 0) < p.y) return true;
      }
      return false;
    };
    for (const c of sim.police) if (c.state === "active" && under(c)) (c.health -= 70), (c.lastDamageCause = "trestle");
    for (const c of sim.city?.traffic || []) if (c.state !== "wreck" && under(c)) c.health = (c.health ?? 100) - 80;
    if (under(sim.player)) hurt(sim, "heavy", 6, "trestle");
    const rt = this.rt;
    for (let k = 0; k < pts.length; k += 3) {
      const q = pts[k];
      rt?.blast?.(sim, { x: q.x, z: q.z, id: -1, cause: "crane" }, 4, 0.6, (s, run) => rt.pending?.push({ at: sim.elapsed + s, run }), 1);
      rt?.fx?.push({ kind: "dust", x: q.x, z: q.z, born: sim.elapsed, size: 1.1 });
      for (let i = 0; i < 3; i++) rt?.throwChunk?.(1, q.x, q.z, 3 + Math.random() * 3, Math.random() * 6.3);
    }
    sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "break", x: pts[0].x, z: pts[0].z, strength: 15, sound: "rumble", kick: 0.6 });
    for (const c of a.carts) {
      if (c.type !== "cart") continue;
      sim.events.push({ id: ++sim.eventId, type: "explosion", cause: "cart", strength: 1.8, x: c.x, z: c.z, angle: 0, time: sim.elapsed, delay: 0.05, chainDepth: 1, playerX: sim.player.x, playerZ: sim.player.z });
      sim.stats.explosions = (sim.stats.explosions || 0) + 1;
    }
  }
}
