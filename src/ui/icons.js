// The menus' icon set (V2.0 art): one 24-unit grid, every icon with a thick
// dark edge. PATHS: plain signs in the text colour (arrows, gear, close);
// ART: small coloured pictures (car, shop, missions, items). icon(name)
// gives the SVG's markup; fillIcons(root) fills every element that names
// one in data-ic.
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
// Coloured pictures: [fill, path] from back to front. "" = the text colour.
const INK = "#0e1c36";
const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const pile = (x, y) => [["#d98a0c", `M${x - 5} ${y}v2.6c0 1.3 2.2 2.3 5 2.3s5-1 5-2.3V${y}z`], ["#ffc83a", `M${x - 5} ${y}a5 2.3 0 1 0 10 0a5 2.3 0 1 0 -10 0z`], ["#fff0a0", `M${x - 2.8} ${y}a2.8 1.05 0 1 0 5.6 0a2.8 1.05 0 1 0 -5.6 0z`]];
const ART = {
  car: [["#15171f", "M16.8 17h5v4.2h-5z"], ["#ffd84a", "M6.5 2.8L14 2.3 17.2 3.5 9.6 4.2z"], ["#f2a90c", "M1.2 9.6L3 8.6 6.5 2.8 9.6 4.2 11.6 11.3 12 19.8 1.2 15.8z"], ["#274a6e", "M6.8 4.3L8.7 5.1 10.2 10.1 4.4 8.5z"], ["#ffc21a", "M9.6 4.2L17.2 3.5 20.7 10 23 12.2V17.5L12 19.8 11.6 11.3z"], ["#8fd8ff", "M10.7 5.3L16.6 4.7 19.2 9.7 12.3 10.7z"], ["#e4f7ff", "M10.7 5.3L13.6 5 12.9 10.6 12.3 10.7z"], ["#ffe06a", "M11.7 11.7L20.6 10.4 22.4 12.1 12.1 13.9z"], ["#15171f", "M12.7 14.7L22.5 12.9V15.6L12.7 17.6zM11.7 17.7L23.3 15.4V18L11.7 20.7z"], ["#fff6d0", `${disc(14.5, 15.9, 1.25)}${disc(20.8, 14.6, 1.2)}`], ["#15171f", "M2.1 15.2a1.9 2.7 0 1 0 3.8 0a1.9 2.7 0 1 0-3.8 0zM7.5 17.8a2 2.9 0 1 0 4 0a2 2.9 0 1 0-4 0z"], ["#cfd6e2", "M3.2 15.2a.9 1.5 0 1 0 1.8 0a.9 1.5 0 1 0-1.8 0zM8.6 17.8a1 1.6 0 1 0 2 0a1 1.6 0 1 0-2 0z"]],
  shop: [["#e7edf6", "M2.5 7h19v15h-19z"], ["#b9c5d6", "M2.5 7h2.4v15H2.5zM19.1 7h2.4v15h-2.4z"], ["#1b2436", "M4.9 10.5h14.2V22H4.9z"], ["#93a2b8", "M4.9 10h14.2v1.3H4.9zM4.9 11.8h14.2V13H4.9z"], ["#ffc21a", "M7 18l1.7-3.4h6.6L17 18v3H7z"], ["#8fd8ff", "M9.3 15.3h5.4l1 2.3H8.3z"], ["#fff6d0", `${disc(8.7, 19.3, .9)}${disc(15.3, 19.3, .9)}`], ["#0b0e16", "M7.3 21h2.4v1.2H7.3zM14.3 21h2.4v1.2h-2.4z"], ["#ff4b3e", "M1 2h22v7H1z"], ["#ff8a74", "M1 2h22v1.5H1z"], ["#ffffff", "M7.7 3.3a2.5 2.5 0 0 1 2.3 1.6h4a2.5 2.5 0 0 1 4.3-1l-1.8.8v1.6l1.8.8a2.5 2.5 0 0 1-4.3-1h-4a2.5 2.5 0 0 1-4.3 1l1.8-.8V4.7l-1.8-.8a2.5 2.5 0 0 1 2-.6z"]],
  license: [["#f4f8ff", "M.8 4h22.4v16H.8z"], ["#2f86f0", "M.8 4h22.4v4.2H.8z"], ["#ffffff", "M2.8 5.4h8.5v1.5H2.8z"], ["#ffc21a", disc(20.3, 6.1, 1.3)], ["#9fd8ff", "M2.8 9.8h7.4v8.4H2.8z"], ["#27304a", "M4.4 11.8a2.1 2.1 0 0 1 4.2 0v1.2H4.4z"], ["#f2b37c", "M4.9 12.2h3.2v1a1.6 1.9 0 0 1-3.2 0z"], ["#ff4b3e", "M3.4 18.2v-.6a3.1 2.3 0 0 1 6.2 0v.6z"], ["#8293ad", "M12 10.2h9.2v1.6H12zM12 13.1h6.4v1.5H12z"], ["#2fb457", "M12 16h9.2v2.2H12z"]],
  lock: [["#c6d0de", "M6.8 11V7.5a5.2 5.2 0 0 1 10.4 0V11h-2.8V7.5a2.4 2.4 0 0 0-4.8 0V11z"], ["#8492a8", "M4.5 10.2h15v11.3h-15z"], ["#a7b4c7", "M4.5 10.2h15v2.5h-15z"], ["#1b2943", "M12 13.7a1.8 1.8 0 0 1 1 3.3v2.3h-2V17a1.8 1.8 0 0 1 1-3.3z"]],
  music: [["#5cd0ff", "M8.2 5L21 2v14a3.3 3.3 0 1 1-3-3.2V7.5l-6.8 1.6v9.7a3.3 3.3 0 1 1-3-3.2z"], ["#c9f0ff", "M8.2 5L21 2v2.3L8.2 7.3z"]],
  sound: [["#5cd0ff", "M2 8.3h4.5L13 3v18l-6.5-5.3H2z"], ["#c9f0ff", "M2 8.3h4.5L13 3v4L7.2 11.3H2z"], ["#ffffff", "M15.3 8a5.5 5.5 0 0 1 0 8zM17.4 4.2a9.5 9.5 0 0 1 0 15.6l-1.3-2a7.2 7.2 0 0 0 0-11.6z"]],
  coins: [...pile(16.5, 14.8), ...pile(16.5, 11), ...pile(16.5, 7.2), ...pile(7.5, 17), ...pile(7.5, 13.2)],
  box: [["#e9b06a", "M12 1.8l9.5 4.7L12 11.2 2.5 6.5z"], ["#c98540", "M2.5 6.5l9.5 4.7v11L2.5 17.5z"], ["#9c5f29", "M21.5 6.5L12 11.2v11l9.5-4.7z"], ["#fff0cf", "M7.8 3.9l9.5 4.7v3.7l-3 1.5v-3.7L4.8 5.4z"]],
  police: [["#1c2536", "M3 17.5h4.5v4H3zM16.5 17.5H21v4h-4.5z"], ["#ff4b45", "M7.5 2.2H12v2.9H7.5z"], ["#3f9bff", "M12 2.2h4.5v2.9H12z"], ["#ffffff", "M6.8 5h10.4l2.9 6H3.9z"], ["#22406b", "M7.9 6.5h8.2l1.7 4H6.2z"], ["#2b57b8", "M3.8 10.5h16.4l2.1 2.2v6.3H1.7v-6.3z"], ["#ffffff", "M8 10.5h8v8.5H8z"], ["#ffd23f", "M3 13h3.7v2.6H3zM17.3 13H21v2.6h-3.7z"], ["#1c2536", "M9.3 13.2h5.4v2.3H9.3z"]],
  target: [["#ff4b45", disc(12, 12, 10)], ["#ffffff", disc(12, 12, 7)], ["#ff4b45", disc(12, 12, 4.3)], ["#ffd23f", disc(12, 12, 1.7)]],
  chaos: [["#ffc020", "M14 1L3.5 13.7h6.3L7.5 23l13-13.3h-7z"], ["#fff0a0", "M14 1L3.5 13.7h3.2z"]],
  drive: [["#c3cfdf", `${disc(12, 12, 10.3)}M4.8 12a7.2 7.2 0 0 0 14.4 0a7.2 7.2 0 0 0-14.4 0z`], ["#8190a8", "M4 10.6h16v3h-5.3l-1.2 6.9h-3l-1.2-6.9H4z"], ["#ff4b45", disc(12, 12, 2.7)]],
  trophy: [["", "M6 2h12v2h4v4.5a5 5 0 0 1-4.7 5A6.5 6.5 0 0 1 13.5 16v2.5H17V22H7v-3.5h3.5V16a6.5 6.5 0 0 1-3.8-2.5A5 5 0 0 1 2 8.5V4h4zM4.3 6.2v2.3A2.7 2.7 0 0 0 6 11V6.2zm15.4 0H18V11a2.7 2.7 0 0 0 1.7-2.5z"], ["#ffffff80", "M7.5 3.5h2.5v7.5a5 5 0 0 1-2.5-3z"]],
  wrench: [["#d5deea", "M15.2 1.5a6 6 0 0 0-5.7 8L2 17a3 3 0 0 0 0 4.2l.8.8a3 3 0 0 0 4.2 0l7.5-7.5a6 6 0 0 0 7.7-7.7L18.5 10.5l-4-.9-1-4L17.2 1.8a6 6 0 0 0-2-.3z"], ["#63d471", "M9.5 11.6l2.9 2.9L6.6 20.3a2 2 0 0 1-2.9-2.9z"]],
  shield: [["#e9f6ff", "M12 1.3l9.3 3.2v7c0 5.5-3.9 9.7-9.3 11.3-5.4-1.6-9.3-5.8-9.3-11.3v-7z"], ["#35a8ff", "M12 3.8l7 2.4v5.3c0 4.2-2.8 7.3-7 8.7z"], ["#7dcbff", "M12 3.8L5 6.2v5.3c0 4.2 2.8 7.3 7 8.7z"]],
  heart: [["#ff4b45", "M12 21.8L2 12.5V6.5a5.3 5.3 0 0 1 10-2.4 5.3 5.3 0 0 1 10 2.4v6z"], ["#ffb0a8", "M4.3 7.5a3 3 0 0 1 3-3v2.2a1.2 1.2 0 0 0-1.2 1.2v2H4.3z"]],
  clock: [["#ff4b45", "M9.5 1h5v3.5h-5z"], ["#dfe8f4", disc(12, 13, 9.5)], ["#ffffff", disc(12, 13, 6.8)], ["#1b2943", "M10.9 8h2.2v4.5l3 1.9-1.2 1.8-4-2.5z"]],
  star: [["#ffc020", "M12 1.3l3.3 6.9 7.5 1-5.5 5.2 1.4 7.5L12 18.3l-6.7 3.6 1.4-7.5L1.2 9.2l7.5-1z"], ["#fff0a0", "M12 1.3v9.7L6.7 14.4 1.2 9.2l7.5-1z"]],
  ticket: [["#b14cf0", "M1.5 5h21v5a2 2 0 0 0 0 4v5h-21v-5a2 2 0 0 0 0-4z"], ["#dca4ff", "M1.5 5h21v2.3h-21z"], ["#ffffff", "M8.5 8.8l1.2 2.3 2.5.4-1.8 1.8.4 2.5-2.3-1.1-2.3 1.1.4-2.5L4.8 11.5l2.5-.4zM15 8.5h1.7v2H15zM15 11.7h1.7v2H15zM15 14.9h1.7v2H15z"]],
};
export const ICONS = Object.freeze([...new Set([...Object.keys(PATHS), ...Object.keys(ART)])]);
const edge = (inner) => `<g fill="${INK}" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round">${inner}</g>`;
export function icon(name) {
  const body = ART[name] ? ART[name].map(([c, d]) => `<path fill="${c || "currentColor"}" fill-rule="evenodd" d="${d}"/>`).join("") : PATHS[name] || PATHS.gear;
  const back = ART[name] ? ART[name].map(([, d]) => `<path d="${d}"/>`).join("") : body;
  return `<svg class="ic ic-${name}${ART[name] ? " art" : ""}" viewBox="-1.7 -1.7 27.4 27.4" fill="currentColor" aria-hidden="true" focusable="false">${edge(back)}${body}</svg>`;
}
export function fillIcons(root = document) {
  for (const e of root.querySelectorAll("[data-ic]")) if (!e.firstElementChild?.classList?.contains("ic")) e.insertAdjacentHTML("afterbegin", icon(e.dataset.ic));
}
