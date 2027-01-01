// Map trophy popup : shown over the result screen when a
// clear earns a trophy (each trophy is awarded once, progress.js). Tap or
// wait: it goes; nothing else waits on it.
import { TROPHIES } from "../game/modes.js";
import { MAPS } from "../world/maps.js";
import { icon } from "./icons.js";

export function showTrophies(mapId, ids = [], { hold = 4.5 } = {}) {
  document.getElementById("trophy-pop")?.remove();
  if (!ids.length) return null;
  const box = document.createElement("div");
  box.id = "trophy-pop";
  box.className = "v2";
  box.setAttribute("role", "status");
  const list = ids.map((id) => TROPHIES.find((t) => t.id === id)).filter(Boolean);
  box.innerHTML = `<div class="tp-card"><h3 class="v2-pt">TROPHY</h3><small></small><div class="tp-list"></div><button type="button" class="primary">OK</button></div>`;
  box.querySelector("small").textContent = `${MAPS[mapId]?.name || mapId} · 트로피 획득!`;
  const row = box.querySelector(".tp-list");
  for (const t of list) {
    const el = document.createElement("div");
    el.className = `tp-item ${t.id}`;
    el.dataset.trophy = t.id;
    el.style.setProperty("--tc", t.color);
    el.innerHTML = `<b>${icon("trophy")}</b><strong></strong><span></span>`;
    el.querySelector("strong").textContent = t.label;
    el.querySelector("span").textContent = t.text;
    row.append(el);
  }
  const close = () => box.remove();
  box.querySelector("button").addEventListener("click", close);
  box.addEventListener("click", (e) => e.target === box && close());
  document.body.append(box);
  setTimeout(close, hold * 1000);
  return box;
}
