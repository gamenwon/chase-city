import * as THREE from "three";
import { segmentHitsBuilding } from "./occlusion.js";
// 13th round look-ahead (phones), see aheadOffset. rest / x / y: the car's
// place on the drawn screen (NDC, -1..1; y up) at rest and how far from the
// middle, against the heading, at `full` m/s and over.
export const AHEAD = Object.freeze({ rest: [0, -0.2], x: 0.5, y: 0.6, minSpeed: 4, full: 30, ease: 2.2, turnRate: 4, turnSlow: 1.5 });
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export class ChaseCamera {
  constructor(width = 1100, height = 740) {
    this.camera = new THREE.PerspectiveCamera(43, width / height, 0.1, 350);
    this.follow = new THREE.Vector3(0, 0, 8);
    this.lead = new THREE.Vector3();
    this.point = new THREE.Vector3();
    // HUD safe area (setSafeArea): the part of the screen the car must
    // stay in, as NDC; a smoothed offset keeps it inside a slightly smaller
    // comfort box, a hard stop keeps it inside the safe box itself.
    this.safe = null;
    this.safeOffset = new THREE.Vector3();
    this.safeWant = new THREE.Vector3();
    this.ndc = new THREE.Vector3();
    this.ray = new THREE.Vector3();
    this.safeStats = { corrections: 0, hard: 0 };
    this.viewZoom = 1; // (how much closer the drawn picture is: view-test.js)
    // 13th round: look-ahead by direction and speed (phones). The car's
    // place on the DRAWN screen (NDC) eases away from its heading, so the
    // road ahead gets the room; at rest the old framing (a little below the
    // middle). lookAhead false: the earlier camera (?cam=classic).
    this.lookAhead = true;
    this.heading = new THREE.Vector3(0, 0, -1);
    this.aim = new THREE.Vector2(0, NaN);
    this.aimWant = new THREE.Vector2();
    // The drawn view = the rules' view moved by drawOffset (scene.js).
    // The rules (police just out of sight, spawns, what is hidden) keep the
    // view as it was, so a run plays the same with either camera.
    this.drawOffset = new THREE.Vector3();
    this.resize(width, height);
  }
  // Screen rectangle (CSS px from the top left) free of HUD, for a screen
  // width x height. Recomputed by the game on resize / rotation.
  setSafeArea(rect, width, height) {
    if (!rect || !(width > 0) || !(height > 0)) {
      this.safe = null;
      return;
    }
    const z = this.viewZoom, nx = (px) => ((px / width) * 2 - 1) / z, ny = (py) => (1 - (py / height) * 2) / z;
    this.safe = { left: nx(rect.left), right: nx(rect.right), top: ny(rect.top), bottom: ny(rect.bottom), px: { ...rect, width, height } };
    this.safeOffset.set(0, 0, 0);
  }
  // How far (world x, z) the view must move so the car's screen box
  // (centre and a body-sized margin, at its height) sits inside box b
  // (NDC): 0 when it already does.
  safeShift(player, b, out) {
    out.set(0, 0, 0);
    const cam = this.camera, y = (player.y || 0) + (player.climbY || 0) + 1;
    const c = this.ndc.set(player.x, y, player.z).project(cam);
    // (Behind the view or past its depth: bring it back to the middle.)
    const lost = !(c.z <= 1 && c.z >= -1);
    const cx = lost ? 9 : c.x, cy = lost ? 9 : c.y;
    // (Half the car's size on screen: a 2.6 m radius each way, its roof.)
    const r = this.ray.set(player.x + 2.6, y, player.z).project(cam);
    // (+15 %: the roof and the corners of a turned car reach a bit further.)
    const hx = Math.abs(r.x - cx) * 1.15 + 0.01;
    const up = this.ray.set(player.x, y + 1.6, player.z - 2.6).project(cam);
    const hyTop = Math.abs(up.y - cy) + 0.01;
    const dn = this.ray.set(player.x, y - 1, player.z + 2.6).project(cam);
    const hyBot = Math.abs(cy - dn.y) + 0.01;
    let tx = cx, ty = cy;
    if (lost) (tx = (b.left + b.right) / 2), (ty = (b.top + b.bottom) / 2);
    else if (b.right - b.left > 2 * hx) tx = Math.min(b.right - hx, Math.max(b.left + hx, cx));
    if (!lost && b.top - b.bottom > hyTop + hyBot) ty = Math.min(b.top - hyTop, Math.max(b.bottom + hyBot, cy));
    if (tx === cx && ty === cy) return out;
    // Where the car should be on screen, back on its own height plane:
    // moving the view by (car - that point) puts it exactly there.
    const v = this.ray.set(tx, ty, 0.5).unproject(cam).sub(cam.position);
    if (Math.abs(v.y) < 1e-6) return out;
    const k = (y - cam.position.y) / v.y;
    out.set(player.x - (cam.position.x + v.x * k), 0, player.z - (cam.position.z + v.z * k));
    return out;
  }
  // Keep the car out from under the HUD: called after the view is placed.
  // (Camera position only: nothing about driving or collisions changes.)
  applySafeArea(player, dt) {
    const s = this.safe;
    if (!s) return;
    const cam = this.camera;
    // Comfort box: the safe box less a margin (about 6 % of the screen).
    const mx = Math.min(0.12, (s.right - s.left) * 0.08), my = Math.min(0.12, (s.top - s.bottom) * 0.08);
    const comfort = { left: s.left + mx, right: s.right - mx, top: s.top - my, bottom: s.bottom + my };
    // What the view as placed this frame needs (the smoothed offset eases
    // toward it, and back to nothing when the car is well inside again).
    this.safeShift(player, comfort, this.safeWant);
    if (this.safeWant.lengthSq() > 0) this.safeStats.corrections++;
    this.safeOffset.lerp(this.safeWant, dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    cam.position.add(this.safeOffset);
    cam.updateMatrixWorld(true);
    // Hard stop: never under the HUD, even in a sudden swerve or a crash.
    const hard = this.safeShift(player, s, this.point);
    if (hard.lengthSq() > 1e-6) {
      this.safeStats.hard++;
      cam.position.add(hard);
      this.safeOffset.add(hard);
      cam.updateMatrixWorld(true);
    }
  }
  // Where the car is on screen (NDC -1..1, and CSS px when known).
  playerScreen(player) {
    const cam = this.camera;
    cam.position.add(this.drawOffset), cam.updateMatrixWorld(true);
    const c = this.ndc.set(player.x, (player.y || 0) + (player.climbY || 0) + 1, player.z).project(cam);
    cam.position.sub(this.drawOffset), cam.updateMatrixWorld(true);
    (c.x *= this.viewZoom), (c.y *= this.viewZoom);
    const px = this.safe?.px;
    return { x: c.x, y: c.y, ...(px ? { px: ((c.x + 1) / 2) * px.width, py: ((1 - c.y) / 2) * px.height } : {}) };
  }
  // Phones (either orientation) and desktop. The view keeps its angle
  // everywhere; desktop keeps its framing (fov 43). Phones (mobile test
  // build, after play on real phones):
  //   - about 28 % closer than before (cars look ~1.4x bigger)
  //   - landscape fov 48; portrait fov widens up to 64 and the camera moves
  //     back up to 15 % as the screen narrows (side view)
  //   - the view is shifted forward (8 m landscape, 12 m portrait) so the
  //     car sits a little below the middle of the screen, plus a small
  //     look-ahead along the car's motion
  //   - at the city edge the view stops instead of showing the empty
  //     ground beyond (bounds, set by the renderer)
  resize(width, height) {
    const aspect = width / height;
    this.phone = Math.min(width, height) < 600;
    this.mobile = this.phone || width < 700;
    this.portrait = aspect < 1;
    const t = this.mobile ? Math.min(1, Math.max(0, (1.2 - aspect) / 0.75)) : 0;
    this.distance = this.mobile ? 0.72 * (1 + 0.15 * t) : 1;
    this.shift = this.mobile ? 8 + 4 * t : 0;
    this.leadMax = this.mobile ? 3.5 : 0;
    this.camera.aspect = aspect;
    this.camera.fov = this.mobile ? 48 + 16 * t : 43;
    this.camera.updateProjectionMatrix();
    this.footprint = null;
  }
  // Ground the view covers around its look-at point (offsets in x and z
  // to the middle of each screen edge), for the edge stop.
  measureFootprint() {
    const d = this.distance, cam = this.camera;
    const pos = new THREE.Vector3(26 * d, 64 * d, 40 * d);
    const probe = new THREE.PerspectiveCamera(cam.fov, cam.aspect, 0.1, 400);
    probe.position.copy(pos);
    probe.lookAt(0, 0, 0);
    probe.updateMatrixWorld(true);
    const f = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    const v = new THREE.Vector3();
    for (const [x, y] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
      v.set(x, y, 0.5).unproject(probe).sub(pos);
      if (v.y >= -1e-6) continue;
      const k = -pos.y / v.y, gx = pos.x + v.x * k, gz = pos.z + v.z * k;
      f.minX = Math.min(f.minX, gx);
      f.maxX = Math.max(f.maxX, gx);
      f.minZ = Math.min(f.minZ, gz);
      f.maxZ = Math.max(f.maxZ, gz);
    }
    return f;
  }
  reset() {
    this.follow.set(0, 0, 8);
    this.lead.set(0, 0, 0);
    this.aim.set(0, NaN);
    this.headingAngle = NaN;
    this.drawOffset.set(0, 0, 0);
    this.safeOffset.set(0, 0, 0);
    this.shake = 0;
  }
  // V1.8 crash shake. It is only added around the actual draw call (see
  // withShake), so spawning/visibility maths never see a shaken camera.
  kick(amount) {
    this.shake = Math.min(1.1, (this.shake || 0) + amount);
  }
  withShake(dt, time, draw) {
    this.shake = (this.shake || 0) * Math.exp(-dt * 5);
    if (this.shake < 0.01) return draw();
    const s = this.shake,
      offset = this.point.set(
        Math.sin(time * 53) * s,
        Math.sin(time * 41) * s * 0.6,
        Math.cos(time * 47) * s,
      ),
      x = offset.x,
      y = offset.y,
      z = offset.z;
    this.camera.position.x += x;
    this.camera.position.y += y;
    this.camera.position.z += z;
    this.camera.updateMatrixWorld(true);
    try {
      return draw();
    } finally {
      this.camera.position.x -= x;
      this.camera.position.y -= y;
      this.camera.position.z -= z;
      this.camera.updateMatrixWorld(true);
    }
  }
  update(player, dt) {
    // (V2.1: rises with the car on an overpass.)
    this.follow.lerp(
      this.point.set(player.x, (player.y || 0) + (player.climbY || 0), player.z),
      1 - Math.exp(-dt * 5),
    );
    if (!this.mobile) {
      this.camera.position.set(this.follow.x + 30, 60 + this.follow.y, this.follow.z + 40);
      this.camera.lookAt(this.follow.x, this.follow.y, this.follow.z - 6);
      this.camera.updateMatrixWorld(true);
      this.applySafeArea(player, dt);
      this.drawOffset.set(0, 0, 0);
      return;
    }
    const sp = Math.hypot(player.vx || 0, player.vz || 0);
    // 13th round: the DRAWN view's middle (look-ahead), worked out first;
    // the rules' view below stays as it was.
    let ax = 0, az = 0;
    if (this.lookAhead) {
      const o = this.aheadOffset(player, sp, dt);
      (ax = this.follow.x + o.x), (az = this.follow.z + o.z);
    }
    // Phones: a short look-ahead along the car's motion.
    const k = (Math.min(1, sp / 24) * this.leadMax) / (sp || 1);
    this.point.set((player.vx || 0) * k, 0, (player.vz || 0) * k);
    this.lead.lerp(this.point, dt ? 1 - Math.exp(-dt * 1.6) : 1);
    let fx = this.follow.x + this.lead.x, fz = this.follow.z + this.lead.z - this.shift;
    // Edge stop: keep the covered ground inside the city (a little of the
    // outskirts may show), never moving the view more than part of the
    // way from the car (it stays on screen).
    if (this.bounds) {
      const f = (this.footprint ||= this.measureFootprint()), B = this.bounds;
      // (The far edge, at the top of the screen, may show more of the
      // outskirts: it is small and hazy up there.)
      const clampAxis = (c, lo, hi, cap, farAllow = 0) => {
        let n = c;
        if (hi - lo <= 2 * B + farAllow) {
          if (c + lo < -B - farAllow) n = -B - farAllow - lo;
          if (c + hi > B) n = B - hi;
        } else n = 0;
        return Math.max(c - cap, Math.min(c + cap, n));
      };
      fx = clampAxis(fx, f.minX, f.maxX, (f.maxX - f.minX) * 0.2);
      fz = clampAxis(fz, f.minZ, f.maxZ, (f.maxZ - f.minZ) * 0.2, 28);
      if (this.lookAhead) {
        // (The drawn view has the look of the ground the zoom leaves on
        // screen: the same stop, a little less tight.)
        ax = clampAxis(ax, f.minX, f.maxX, (f.maxX - f.minX) * 0.3);
        az = clampAxis(az, f.minZ, f.maxZ, (f.maxZ - f.minZ) * 0.3, 28);
      }
    }
    const d = this.distance;
    this.camera.position.set(fx + 26 * d, 64 * d + this.follow.y, fz + 40 * d);
    this.camera.lookAt(fx, this.follow.y, fz);
    this.camera.updateMatrixWorld(true);
    this.applySafeArea(player, dt);
    // What the drawn view adds to the rules' (same angle: a move only).
    const P = this.camera.position;
    if (this.lookAhead) {
      this.drawOffset.set(ax + 26 * d - P.x, 64 * d + this.follow.y - P.y, az + 40 * d - P.z);
      // Hard stop, as for the rules' view: the drawn car never under the
      // HUD, even in a crash, a jump or a sudden swerve. (The safe box is
      // kept in unzoomed NDC, so the unzoomed view, moved, is tested.)
      if (this.safe) {
        P.add(this.drawOffset), this.camera.updateMatrixWorld(true);
        const hard = this.safeShift(player, this.safe, this.point);
        P.sub(this.drawOffset), this.camera.updateMatrixWorld(true);
        if (hard.lengthSq() > 1e-6) this.drawOffset.add(hard), this.safeStats.hard++;
      }
    } else this.drawOffset.set(0, 0, 0);
  }
  // 13th round: where the view's middle goes (x, z from the followed
  // point) so the car stands at `aim` on the drawn screen. The aim: at rest
  // AHEAD.rest (a little below the middle, as before); with speed it moves
  // away from the heading as seen on screen, up to AHEAD.x / AHEAD.y (NDC)
  // at AHEAD.full m/s - the faster, the more road ahead. It eases there
  // (AHEAD.ease per s; slower still while the heading swings round, so a
  // sharp turn or a U-turn glides the car across instead of jumping).
  // Drawing only (drawOffset): nothing the rules see changes.
  aheadOffset(player, sp, dt) {
    const A = AHEAD, cam = this.camera, d = this.distance, z = this.viewZoom || 1;
    // The heading, smoothed as an angle (so a full reverse turns round
    // too), ignored when crawling: a reverse or a bump.
    if (sp > A.minSpeed) {
      const want = Math.atan2(player.vx, player.vz);
      if (!Number.isFinite(this.headingAngle)) this.headingAngle = want;
      let diff = want - this.headingAngle;
      diff -= Math.round(diff / (2 * Math.PI)) * 2 * Math.PI;
      this.turning = Math.abs(diff) / Math.PI; // 0 straight .. 1 reversed
      this.headingAngle += diff * (dt ? 1 - Math.exp(-dt * A.turnRate) : 1);
      this.heading.set(Math.sin(this.headingAngle), 0, Math.cos(this.headingAngle));
    }
    // The heading on screen: from a view placed on the car (as it will be).
    const f = this.follow;
    cam.position.set(f.x + 26 * d, 64 * d + f.y, f.z + 40 * d);
    cam.lookAt(f.x, f.y, f.z);
    cam.updateMatrixWorld(true);
    const a = this.ndc.set(f.x, f.y, f.z).project(cam), ax = a.x, ay = a.y;
    const b = this.ray.set(f.x + this.heading.x * 10, f.y, f.z + this.heading.z * 10).project(cam);
    // (In screen pixels, not NDC, so a diagonal is a diagonal.)
    let hx = (b.x - ax) * cam.aspect, hy = b.y - ay;
    const hl = Math.hypot(hx, hy) || 1;
    (hx /= hl), (hy /= hl);
    const k = smooth(A.minSpeed, A.full, sp);
    // Against the heading, inside the box (the drawn screen's NDC).
    const wx = A.rest[0] * (1 - k) - hx * A.x * k, wy = A.rest[1] * (1 - k) - hy * A.y * k;
    this.aimWant.set(wx, wy);
    // (Inside the HUD-free part of the screen, with room for the car.)
    const S = this.safe;
    if (S) {
      const l = S.left * z + 0.2, r = S.right * z - 0.2, b = S.bottom * z + 0.16, t = S.top * z - 0.16;
      if (r > l) this.aimWant.x = Math.min(r, Math.max(l, wx));
      if (t > b) this.aimWant.y = Math.min(t, Math.max(b, wy));
    }
    if (Number.isNaN(this.aim.y)) this.aim.copy(this.aimWant);
    const rate = A.ease / (1 + A.turnSlow * (this.turning || 0));
    this.aim.lerp(this.aimWant, dt ? 1 - Math.exp(-dt * rate) : 1);
    // The ground point that must be at the screen's middle for the car to
    // stand at aim: the car's own height plane, unprojected.
    const v = this.ray.set(this.aim.x / z, this.aim.y / z, 0.5).unproject(cam).sub(cam.position);
    if (Math.abs(v.y) < 1e-6) return this.point.set(0, 0, 0);
    // (The car itself, not the lagging followed point, goes to aim: the
    // aim's easing is the smoothing.)
    const t = (f.y - cam.position.y) / v.y;
    return this.point.set(player.x - (cam.position.x + v.x * t), 0, player.z - (cam.position.z + v.z * t));
  }
  visible(point, entries, player = null) {
    const target = { x: point.x, y: point.y ?? 1.1, z: point.z };
    const ndc = this.point
      .set(target.x, target.y, target.z)
      .project(this.camera);
    if (
      Math.abs(ndc.x) > 0.98 ||
      Math.abs(ndc.y) > 0.98 ||
      ndc.z < -1 ||
      ndc.z > 1
    )
      return false;
    return !entries.some((entry) => {
      const bounds = entry.bounds || entry;
      if (entry.opacity !== undefined && entry.opacity < 0.6) return false;
      if (
        player &&
        entry.opacity === undefined &&
        segmentHitsBuilding(
          this.camera.position,
          { x: player.x, y: 1, z: player.z },
          bounds,
        )
      )
        return false;
      return (
        segmentHitsBuilding(
          this.camera.position,
          target,
          bounds,
          entry.visualBounds,
        ) &&
        (!entry.intersects || entry.intersects(this.camera.position, target))
      );
    });
  }
}
