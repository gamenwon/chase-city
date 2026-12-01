// (Joystick mode: how far the finger drags for full deflection, px.)
const STICK_RADIUS = 56;
export class Input {
  constructor(onPause) {
    this.keys = new Set();
    this.pointers = new Map();
    this.onPause = onPause;
    window.addEventListener("keydown", (e) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key))
        e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat && (e.code === "KeyP" || e.code === "Escape")) onPause();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.clear());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.clear();
    });
    // Touch steering: the lower screen is split into a left and a right
    // half (#touch). Each finger steers by the half it is in *now*, read
    // from the live screen width, so sliding across the middle switches
    // and a rotated screen needs nothing recomputed. The two arrow buttons
    // only show which side is held.
    // Joystick mode (C): the same zone, a floating stick: where the finger
    // comes down is the stick's centre, the drag is its direction (#stick
    // shows it).
    this.mode = "A";
    this.sticks = new Map(); // pointerId -> { x0, y0, x, y }
    const zone = typeof document !== "undefined" ? document.querySelector("#touch") : null;
    if (zone) {
      const side = (e) => (e.clientX < window.innerWidth / 2 ? "left" : "right");
      zone.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        try {
          if (e.isTrusted) zone.setPointerCapture(e.pointerId);
        } catch {}
        if (this.mode === "C") this.sticks.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
        else this.pointers.set(e.pointerId, side(e));
        this.mark();
      });
      zone.addEventListener("pointermove", (e) => {
        const st = this.sticks.get(e.pointerId);
        if (st) {
          st.x = e.clientX;
          st.y = e.clientY;
          this.mark();
          return;
        }
        if (!this.pointers.has(e.pointerId)) return;
        this.pointers.set(e.pointerId, side(e));
        this.mark();
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
        zone.addEventListener(type, (e) => {
          this.pointers.delete(e.pointerId);
          this.sticks.delete(e.pointerId);
          this.mark();
        });
      zone.addEventListener("contextmenu", (e) => e.preventDefault());
    }
  }
  setMode(mode) {
    this.mode = mode;
    this.clear();
  }
  mark() {
    const held = new Set(this.pointers.values());
    for (const b of document.querySelectorAll("[data-control]")) b.classList.toggle("pressed", held.has(b.dataset.control));
    // The joystick: base where the finger came down, knob toward the drag.
    const el = typeof document !== "undefined" ? document.querySelector("#stick") : null;
    if (!el) return;
    const st = [...this.sticks.values()].at(-1);
    el.classList.toggle("active", !!st);
    if (st) {
      const R = STICK_RADIUS, dx = st.x - st.x0, dy = st.y - st.y0, d = Math.hypot(dx, dy), k = d > R ? R / d : 1;
      el.style.left = `${st.x0}px`;
      el.style.top = `${st.y0}px`;
      el.querySelector("i").style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    } else el.style.left = el.style.top = "";
  }
  clear() {
    this.keys.clear();
    this.pointers.clear();
    this.sticks?.clear();
    if (typeof document !== "undefined") this.mark?.();
    document
      .querySelectorAll(".pressed")
      .forEach((b) => b.classList.remove("pressed"));
  }
  // Joystick mode (C): the stick (x right, y up, length 0..1) from the
  // finger, or the arrow keys / WASD (eight directions); null when idle.
  get stick() {
    if (this.mode !== "C") return null;
    const st = [...this.sticks.values()].at(-1);
    if (st) {
      const dx = (st.x - st.x0) / STICK_RADIUS, dy = -(st.y - st.y0) / STICK_RADIUS, d = Math.hypot(dx, dy);
      return d > 1 ? { x: dx / d, y: dy / d } : { x: dx, y: dy };
    }
    const k = (...c) => c.some((x) => this.keys.has(x));
    const x = (k("ArrowRight", "KeyD") ? 1 : 0) - (k("ArrowLeft", "KeyA") ? 1 : 0);
    const y = (k("ArrowUp", "KeyW") ? 1 : 0) - (k("ArrowDown", "KeyS") ? 1 : 0);
    if (!x && !y) return null;
    const d = Math.hypot(x, y);
    return { x: x / d, y: y / d };
  }
  get left() {
    if (this.mode === "C") return false;
    return (
      this.keys.has("ArrowLeft") ||
      this.keys.has("KeyA") ||
      [...this.pointers.values()].includes("left")
    );
  }
  get right() {
    if (this.mode === "C") return false;
    return (
      this.keys.has("ArrowRight") ||
      this.keys.has("KeyD") ||
      [...this.pointers.values()].includes("right")
    );
  }
}
