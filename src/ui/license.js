// The licence's screens (game/license.js has the practice itself):
//   LicencePage   over the car page, for that car: DRIVING and ITEM, what
//                 each practises and whether it is done; START practises
//                 what is left (or everything again), a tap on an area only
//                 that one. No car is chosen here.
//   showDone      after a practice or an exam: the licence card, what
//                 opened, and the next step
//   updateCoach   during one: what to do now (top centre, in the place of
//                 the mission card)
import { AREAS, AREA_LABEL, COURSES, courseTitles, licenceView } from "../game/license.js";
import { icon } from "./icons.js";
import { VEHICLE_CLASS, LICENSE_STATE } from "./menus.js";
import { vehicleImage } from "../render/vehicles/images.js";

const $ = (id) => document.getElementById(id);
// (13th round: C's pictures, rendered from the HIGH display models -
// render/vehicles/images.js. The art-polish pictures stay in public/vehicles.)
const thumb = (id) => vehicleImage(id, "card");
const day = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};

export class LicencePage {
  // state(id) -> carLicence; onStart(id, areas); onBack(id)
  constructor({ state, onStart, onBack }) {
    Object.assign(this, { state, onStart, onBack });
    this.page = $("license-page");
    this.car = null;
    $("license-back").addEventListener("click", () => this.back());
    $("license-start").addEventListener("click", () => {
      const s = this.state(this.car), left = AREAS.filter((a) => !s[a]);
      this.onStart(this.car, left.length ? left : [...AREAS]);
    });
    this.next = { ok: null, alt: null };
    for (const [id, key] of [["license-done-ok", "ok"], ["license-done-alt", "alt"]])
      $(id).addEventListener("click", () => {
        const run = this.next[key];
        $("license-done").hidden = true;
        run?.();
      });
  }
  get open() {
    return !this.page.hidden;
  }
  back() {
    this.hide();
    this.onBack(this.car);
  }
  hide() {
    this.page.hidden = true;
  }
  show(id) {
    this.car = id;
    const s = this.state(id), earned = s.state === "earned";
    $("license-img").src = thumb(id);
    $("license-class").textContent = VEHICLE_CLASS[id] || id;
    $("license-focus").textContent = COURSES[id]?.focus || "";
    $("license-state").textContent = LICENSE_STATE[s.state];
    $("license-state").classList.toggle("off", !earned);
    $("license-areas").replaceChildren(
      ...AREAS.map((a) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `lp-area${s[a] ? " done" : ""}`;
        b.dataset.area = a;
        b.innerHTML = `<span class="lp-ic">${icon(a === "driving" ? "drive" : "star")}</span><strong>${AREA_LABEL[a]}</strong><span class="lp-go">${icon(s[a] ? "check" : "play")}</span><ol></ol>`;
        b.querySelector("ol").append(...courseTitles(id, a).map((t) => Object.assign(document.createElement("li"), { textContent: t })));
        b.setAttribute("aria-label", `${AREA_LABEL[a]} 연습${s[a] ? " (완료)" : ""}`);
        b.addEventListener("click", () => this.onStart(id, [a]));
        return b;
      }),
    );
    $("license-note").textContent = earned ? "취득한 뒤에도 자유롭게 다시 연습할 수 있습니다." : "두 영역을 마치면 취득합니다. 라이센스 없이도 바로 플레이할 수 있습니다.";
    const go = $("license-start");
    go.textContent = earned ? "다시 연습" : s.driving || s.item ? "이어서 연습" : "START";
    this.page.hidden = false;
    document.body.classList.add("in-menu");
  }
  // { title, kind, name, vehicle, at (a licence card's date; null: no card,
  //   the picture only), text, ok: [label, run], alt: [label, run] }
  showDone({ title, kind = "", name = "", vehicle, at = null, text = "", ok, alt = null }) {
    $("license-done-title").textContent = title;
    $("license-done-img").src = thumb(vehicle);
    $("license-card").classList.toggle("issued", !!at);
    $("license-done-kind").textContent = kind;
    $("license-done-name").textContent = name;
    $("license-done-date").textContent = at ? day(at) : "";
    $("license-done-text").textContent = text;
    this.next = { ok: ok[1], alt: alt?.[1] };
    $("license-done-ok").textContent = ok[0];
    $("license-done-alt").hidden = !alt;
    if (alt) $("license-done-alt").textContent = alt[0];
    $("license-done").hidden = false;
    if (!matchMedia("(pointer: coarse)").matches) $("license-done-ok").focus({ preventScroll: true });
  }
}

// Every frame; writes only what changed. onMood: a task passed / failed.
let shown = "";
export function updateCoach(sim, onMood = null) {
  const v = licenceView(sim), key = v ? JSON.stringify(v) : "";
  if (key === shown) return;
  const mood = shown ? JSON.parse(shown).mood : "";
  shown = key;
  const box = $("coach");
  box.hidden = !v;
  document.body.classList.toggle("practicing", !!v);
  if (v?.item) document.body.dataset.coachItem = v.item === "repair" || v.item === "shield" ? v.item : "own"; // (its slot: the third is the car's own item)
  else delete document.body.dataset.coachItem;
  if (!v) return;
  $("coach-kicker").textContent = v.kicker;
  $("coach-step").textContent = v.step;
  $("coach-title").textContent = v.title;
  $("coach-text").textContent = v.text;
  box.dataset.mood = v.mood;
  if (v.mood && v.mood !== mood) onMood?.(v.mood);
}
