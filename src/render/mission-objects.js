// CHAOS MODE mission objects (5th round): what the player has to reach,
// drawn so it reads from the high top-down camera and is never lost
// behind a building or a car.
//   cargo       the delivery's crate: a big orange crate with a dark
//               outline, an orange ground disc and ring, a light column
//               and a crate icon over it
//   explosive   the "chain" mission's drums (game/chaos-missions.js
//               EXPLOSIVE): three red drums with a yellow-black hazard
//               band and a dark outline, a red ground disc and a bomb icon
//   drop / checkpoint   (drawn by pickups.js / checkpoints) get their icon
//   near        within 20 m of the mission's target (not HIDDEN OBJECT,
//               which is found by looking): a bouncing arrow right over
//               the object itself
// The icons and the arrow are drawn over everything (depthTest off), so a
// target behind a building or under a car still shows where it is.
// Render only: nothing here touches the simulation.
import * as THREE from "three";
import { chaosRunView } from "../game/chaos-run.js";

export const NEAR = 20; // m: the arrow over the object from this close

const ICONS = new Map();
// An icon: a white-rimmed disc in the kind's colour with its glyph, drawn
// with shapes (no emoji font needed).
export function iconTexture(kind) {
  if (ICONS.has(kind)) return ICONS.get(kind);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const col = { cargo: "#f08a3c", explosive: "#e8322a", drop: "#f08a3c", checkpoint: "#2fbf86" }[kind] || "#ffcc33";
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fillStyle = "#111";
  g.fill();
  g.beginPath();
  g.arc(64, 64, 54, 0, Math.PI * 2);
  g.fillStyle = "#fff";
  g.fill();
  g.beginPath();
  g.arc(64, 64, 47, 0, Math.PI * 2);
  g.fillStyle = col;
  g.fill();
  g.lineJoin = "round";
  g.lineWidth = 5;
  g.strokeStyle = "#1a1a1a";
  if (kind === "cargo") {
    // A crate: front face and top, tape across.
    g.fillStyle = "#ffd9a8";
    g.beginPath();
    g.moveTo(34, 50); g.lineTo(64, 36); g.lineTo(94, 50); g.lineTo(64, 64); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = "#e9a560";
    g.beginPath();
    g.moveTo(34, 50); g.lineTo(64, 64); g.lineTo(64, 96); g.lineTo(34, 82); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = "#c97f3c";
    g.beginPath();
    g.moveTo(94, 50); g.lineTo(64, 64); g.lineTo(64, 96); g.lineTo(94, 82); g.closePath();
    g.fill(); g.stroke();
    g.strokeStyle = "#fff6e0";
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(49, 43); g.lineTo(79, 57); g.lineTo(79, 89); g.stroke();
  } else if (kind === "explosive") {
    // A round bomb with a lit fuse.
    g.fillStyle = "#1c1c1c";
    g.beginPath(); g.arc(58, 72, 25, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff";
    g.beginPath(); g.arc(49, 63, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#1c1c1c";
    g.fillRect(66, 40, 14, 12);
    g.strokeStyle = "#f2e3b5"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(74, 40); g.quadraticCurveTo(80, 26, 92, 28); g.stroke();
    g.fillStyle = "#ffe14d";
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.beginPath(); g.moveTo(94, 27); g.lineTo(94 + Math.cos(a) * 12, 27 + Math.sin(a) * 12); g.lineTo(94 + Math.cos(a + 0.3) * 5, 27 + Math.sin(a + 0.3) * 5); g.fill();
    }
  } else if (kind === "drop") {
    // A flag on a pole.
    g.strokeStyle = "#1a1a1a"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(44, 98); g.lineTo(44, 30); g.stroke();
    g.fillStyle = "#fff"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(46, 32); g.lineTo(92, 46); g.lineTo(46, 62); g.closePath(); g.fill(); g.stroke();
  } else if (kind === "checkpoint") {
    // A chequered flag.
    g.strokeStyle = "#1a1a1a"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(40, 98); g.lineTo(40, 30); g.stroke();
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      g.fillStyle = (i + j) % 2 ? "#1a1a1a" : "#fff";
      g.fillRect(43 + i * 12, 32 + j * 11, 12, 11);
    }
    g.lineWidth = 3; g.strokeRect(43, 32, 48, 33);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  ICONS.set(kind, t);
  return t;
}

const overlay = (mat) => Object.assign(mat, { depthTest: false, depthWrite: false, transparent: true });

// The dark rim round a model: its back faces, a little larger, in black.
function outlined(mesh, grow = 1.08) {
  const rim = new THREE.Mesh(mesh.geometry, OUTLINE);
  rim.scale.setScalar(grow);
  rim.position.copy(mesh.position);
  rim.rotation.copy(mesh.rotation);
  return rim;
}
const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.BackSide });

function groundMarks(color, r) {
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false }));
  disc.position.y = 0.14;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.7, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.position.y = 0.16;
  // (Through a building's edge or a car over it: a faint ring drawn on top.)
  const ghost = new THREE.Mesh(ring.geometry, overlay(new THREE.MeshBasicMaterial({ color, opacity: 0.35 })));
  ghost.position.y = 0.17;
  ghost.renderOrder = 3;
  return { disc, ring, ghost };
}

function cargoModel() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.7, 2.2), new THREE.MeshStandardMaterial({ color: 0xf08a3c, roughness: 0.6 }));
  body.position.y = 1.05;
  body.castShadow = true;
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.8 });
  const bands = [];
  for (const y of [0.32, 1.78]) for (const [w, d] of [[2.28, 0.22], [0.22, 2.28]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), dark);
    b.position.y = y;
    bands.push(b);
  }
  const tape = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.74, 0.5), new THREE.MeshStandardMaterial({ color: 0xfff1cf, roughness: 0.7 }));
  tape.position.y = 1.05;
  g.add(outlined(body, 1.09), body, tape, ...bands);
  return g;
}

function explosiveModel() {
  const g = new THREE.Group();
  const drum = new THREE.CylinderGeometry(0.62, 0.62, 1.5, 18);
  const red = new THREE.MeshStandardMaterial({ color: 0xd9241c, roughness: 0.45, metalness: 0.15 });
  const band = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.5 });
  const lid = new THREE.MeshStandardMaterial({ color: 0x5a1210, roughness: 0.5 });
  const bandGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.42, 18, 1, true);
  const lidGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 18);
  for (const [x, z, h] of [[-0.62, 0.38, 1], [0.62, 0.38, 1], [0, -0.68, 1.25]]) {
    const d = new THREE.Mesh(drum, red);
    d.scale.y = h;
    d.position.set(x, 0.75 * h, z);
    d.castShadow = true;
    const b = new THREE.Mesh(bandGeo, band);
    b.position.set(x, 0.8 * h, z);
    const l = new THREE.Mesh(lidGeo, lid);
    l.position.set(x, 1.5 * h + 0.03, z);
    g.add(outlined(d, 1.1), d, b, l);
  }
  return g;
}
let HAZARD = null;
function hazardTexture() {
  if (HAZARD) return HAZARD;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 32;
  const g = c.getContext("2d");
  g.fillStyle = "#ffd21f";
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = "#151515";
  for (let x = -32; x < 160; x += 32) {
    g.beginPath();
    g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.closePath();
    g.fill();
  }
  HAZARD = new THREE.CanvasTexture(c);
  HAZARD.wrapS = THREE.RepeatWrapping;
  HAZARD.repeat.set(3, 1);
  HAZARD.colorSpace = THREE.SRGBColorSpace;
  return HAZARD;
}

function iconSprite(kind, size = 3.4) {
  const s = new THREE.Sprite(overlay(new THREE.SpriteMaterial({ map: iconTexture(kind) })));
  s.scale.set(size, size, 1);
  s.renderOrder = 6;
  return s;
}

// The near arrow: a fat downward arrow, yellow with a black rim, drawn on
// top of everything.
function nearArrow() {
  const g = new THREE.Group();
  const fill = overlay(new THREE.MeshBasicMaterial({ color: 0xffe14d }));
  const rim = overlay(new THREE.MeshBasicMaterial({ color: 0x111111 }));
  const shaft = new THREE.BoxGeometry(0.8, 1.6, 0.8), head = new THREE.ConeGeometry(1.35, 1.5, 4);
  const mk = (geo, mat, y, flip, scale, order) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    if (flip) m.rotation.x = Math.PI;
    m.scale.setScalar(scale);
    m.renderOrder = order;
    return m;
  };
  g.add(mk(shaft, rim, 1.55, false, 1.22, 7), mk(head, rim, 0, true, 1.22, 7), mk(shaft, fill, 1.55, false, 1, 8), mk(head, fill, 0, true, 1, 8));
  return g;
}

export class MissionObjectRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    // The delivery's crate (one at a time).
    this.cargo = new THREE.Group();
    this.cargoModel = cargoModel();
    this.cargoMarks = groundMarks(0xf08a3c, 3);
    this.cargoBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 12, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffb36b, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    this.cargoBeam.position.y = 6;
    this.cargoIcon = iconSprite("cargo");
    this.cargo.add(this.cargoModel, this.cargoMarks.disc, this.cargoMarks.ring, this.cargoMarks.ghost, this.cargoBeam, this.cargoIcon);
    this.cargo.visible = false;
    // The drop zone's / checkpoint's icon (their ring is pickups.js').
    this.dropIcon = iconSprite("drop", 2.8);
    this.cpIcon = iconSprite("checkpoint", 2.8);
    this.dropIcon.visible = this.cpIcon.visible = false;
    // Explosives (up to a few).
    this.booms = [];
    this.arrow = nearArrow();
    this.arrow.scale.setScalar(1.5);
    this.arrow.visible = false;
    this.group.add(this.cargo, this.dropIcon, this.cpIcon, this.arrow);
    this.view = null;
  }
  boom(i) {
    if (this.booms[i]) return this.booms[i];
    const root = new THREE.Group();
    const model = explosiveModel();
    const marks = groundMarks(0xe8322a, 3.2);
    const icon = iconSprite("explosive");
    icon.position.y = 4.6;
    root.add(model, marks.disc, marks.ring, marks.ghost, icon);
    this.group.add(root);
    return (this.booms[i] = { root, model, marks, icon });
  }
  update(sim) {
    const now = sim.elapsed, live = sim.started && !sim.result;
    const pulse = 1 + 0.08 * Math.sin(now * 5);
    const bob = (i = 0) => 0.25 * Math.sin(now * 2.4 + i);
    // The mission's target close by (not HIDDEN OBJECT: its markers are
    // empty): the arrow over it, its icon lifted out of the arrow's way.
    const v = live && sim.chaosRun ? chaosRunView(sim) : null;
    const mk = v?.markers?.find((q) => q.object || q.label === "BIG COIN") || null;
    const p = sim.player;
    const d = mk ? Math.hypot(mk.x - p.x, mk.z - p.z) : Infinity;
    const near = !!mk && d <= NEAR;
    const lift = (x, z) => (near && Math.hypot(mk.x - x, mk.z - z) < 0.5 ? 3.6 : 0);
    this.arrow.visible = near;
    this.view = mk ? { near, distance: d, label: mk.label } : null;
    if (near) {
      const top = { cargo: 2.3, explosive: 2.8, drop: 1.0, checkpoint: 1.0 }[mk.object] ?? 2.4;
      this.arrow.position.set(mk.x, (mk.ground ?? 0) + top + 1.5 + 0.5 * Math.abs(Math.sin(now * 4)), mk.z);
      this.arrow.rotation.y = now * 1.5;
    }
    // Cargo: the chaos delivery's crate while it waits.
    const box = live ? (sim.pickups || []).find((q) => q.chaosCargo && !q.taken) : null;
    this.cargo.visible = !!box;
    if (box) {
      this.cargo.position.set(box.x, box.y || 0, box.z);
      this.cargoModel.rotation.y = now * 0.8;
      this.cargoModel.position.y = 0.15 * Math.sin(now * 3);
      this.cargoMarks.ring.scale.setScalar(pulse);
      this.cargoIcon.position.y = 4.6 + lift(box.x, box.z) + bob();
    }
    // Icons over the chaos drop zone (unlocked) and checkpoint.
    const drop = live ? (sim.pickups || []).find((q) => q.chaos && q.drop && q.name === "DROP" && !q.locked && !q.taken) : null;
    this.dropIcon.visible = !!drop;
    if (drop) this.dropIcon.position.set(drop.x, (drop.y || 0) + 5 + lift(drop.x, drop.z) + bob(), drop.z);
    const cp = live ? (sim.pickups || []).find((q) => q.chaos && q.name === "CHECKPOINT" && !q.taken) : null;
    this.cpIcon.visible = !!cp;
    if (cp) this.cpIcon.position.set(cp.x, (cp.y || 0) + 5 + lift(cp.x, cp.z) + bob(), cp.z);
    // Explosives still standing.
    const list = live ? (sim.explosives || []).filter((b) => b.alive) : [];
    list.forEach((b, i) => {
      const s = this.boom(i);
      s.root.visible = true;
      s.root.position.set(b.x, b.y || 0, b.z);
      s.model.scale.setScalar(1.35 * (1 + 0.03 * Math.sin(now * 9 + i)));
      s.marks.ring.scale.setScalar(pulse);
      s.icon.position.y = 4.8 + lift(b.x, b.z) + bob(i);
    });
    for (let i = list.length; i < this.booms.length; i++) this.booms[i].root.visible = false;
  }
  reset() {
    this.cargo.visible = this.dropIcon.visible = this.cpIcon.visible = this.arrow.visible = false;
    for (const b of this.booms) b.root.visible = false;
    this.view = null;
  }
}
