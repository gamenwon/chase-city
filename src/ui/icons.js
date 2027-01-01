// The menus' icon set (V2.0 art): every icon with the same dark edge
// as the lettering beside it (--t, art-v20.css). PATHS: plain signs in the text colour (arrows, gear, close);
// ART (icon-art.js): small coloured pictures (car, shop, missions, items). icon(name)
// gives the SVG's markup; fillIcons(root) fills every element that names
// one in data-ic.
import { ART } from "./icon-art.js";
const E = 'fill-rule="evenodd"';
const PATHS = {
  play: '<path d="M6 3l15 9-15 9z"/>',
  back: '<path d="M10.5 4.5L3 12l7.5 7.5 2.1-2.1L8.7 13.5H21v-3H8.7l3.9-3.9z"/>',
  left: '<path d="M15.5 3L6.5 12l9 9 2.5-2.5L11.5 12 18 5.5z"/>',
  right: '<path d="M8.5 3l9 9-9 9L6 18.5 12.5 12 6 5.5z"/>',
  close: '<path d="M5.5 3.4L12 9.9l6.5-6.5 2.1 2.1L14.1 12l6.5 6.5-2.1 2.1L12 14.1l-6.5 6.5-2.1-2.1L9.9 12 3.4 5.5z"/>',
  check: '<path d="M9.5 19L3 12.5l2.6-2.6 3.9 3.9L18.4 5 21 7.6z"/>',
  gear: `<path ${E} d="M10 1.5h4l.6 2.7 1.7.7 2.4-1.5 2.8 2.8-1.5 2.4.7 1.7 2.7.6v4l-2.7.6-.7 1.7 1.5 2.4-2.8 2.8-2.4-1.5-1.7.7-.6 2.7h-4l-.6-2.7-1.7-.7-2.4 1.5-2.8-2.8L4 17.2l-.7-1.7-2.7-.6v-4l2.7-.6L4 8.6 2.5 6.2l2.8-2.8 2.4 1.5 1.7-.7zM12 8.2a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8z"/>`,
  cart: '<path d="M1.5 3h4l.8 3H22l-2.3 8.5H8.5l.4 1.7h10.6v2.3H7L3.8 5.3H1.5z"/><circle cx="9" cy="20.7" r="1.8"/><circle cx="17.5" cy="20.7" r="1.8"/>',
  exit: `<path ${E} d="M3 2.5h11v5h-3v-2H6v13h5v-2h3v5H3zM15.5 6.200l6.5 5.800-6.5 5.800v-3.700H9v-4.200h6.5z"/>`,
  retry: '<path d="M12 3a9 9 0 0 1 7.5 4l2.5-2v8h-8l3.2-2.8A5.8 5.8 0 1 0 17.3 15l2.8 1.4A9 9 0 1 1 12 3z"/>',
  home: '<path d="M12 2L1.5 11.5 3.5 13.5 5 12.2V21.5h5v-6h4v6h5v-9.3l1.5 1.3 2-2z"/>',
};
export const ICONS = Object.freeze([...new Set([...Object.keys(PATHS), ...Object.keys(ART)])]);
// The edge is stroked in screen pixels, so it is as thick on a small icon as
// on a big one, and equal to the lettering's.
const made = new Map();
function draw(name) {
  const art = ART[name], sign = PATHS[name] || PATHS.gear;
  const body = art ? art.map(([c, d]) => `<path fill="${c || "currentColor"}" fill-rule="evenodd" d="${d}"/>`).join("") : `<g class="ic-sign">${sign}</g>`;
  const back = art ? art.filter((q) => q[2] !== 0).map(([, d]) => `<path d="${d}"/>`).join("") : sign;
  return `<svg class="ic ic-${name}${art ? " art" : ""}" viewBox="${art ? "0 0 64 64" : "-.6 -.6 25.2 25.2"}" fill="currentColor" aria-hidden="true" focusable="false"><g class="ic-edge">${back}</g>${body}</svg>`;
}
export function icon(name) {
  if (!made.has(name)) made.set(name, draw(name));
  return made.get(name);
}
export function fillIcons(root = document) {
  for (const e of root.querySelectorAll("[data-ic]")) if (!e.firstElementChild?.classList?.contains("ic")) e.insertAdjacentHTML("afterbegin", icon(e.dataset.ic));
}
