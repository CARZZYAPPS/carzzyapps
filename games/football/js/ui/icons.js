// Inline SVG icons in the site's style (no Unicode arrows or symbol characters as icons).
const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';
const FILL = 'fill="currentColor"';

const PATHS = {
  right: [STROKE, '<path d="M3 8h10M9 4l4 4-4 4"/>'],
  left: [STROKE, '<path d="M13 8H3M7 4L3 8l4 4"/>'],
  up: [STROKE, '<path d="M8 13V3M4 7l4-4 4 4"/>'],
  down: [STROKE, '<path d="M8 3v10M4 9l4 4 4-4"/>'],
  close: [STROKE, '<path d="M4 4l8 8M12 4l-8 8"/>'],
  check: [STROKE, '<path d="M3 8.5l3.2 3.2L13 4.5"/>'],
  flip: [STROKE, '<path d="M2.5 5.5h11M10.5 2.5l3 3-3 3M13.5 10.5h-11M5.5 7.5l-3 3 3 3"/>'],
  chevL: [STROKE, '<path d="M10 3L5 8l5 5"/>'],
  chevR: [STROKE, '<path d="M6 3l5 5-5 5"/>'],
  play: [FILL, '<path d="M4.5 2.5v11l9-5.5z"/>'],
  star: [FILL, '<path d="M8 1.6l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2l-3.9 2.2.9-4.3-3.3-3 4.4-.5z"/>'],
  // the X-Factor badge
  xf: [STROKE, '<path d="M8 1.3l5.8 3.3v6.8L8 14.7l-5.8-3.3V4.6z"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8"/>'],
  diamond: [FILL, '<path d="M8 2l5 6-5 6-5-6z"/>'],
  lock: [STROKE, '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>'],
  unlock: [STROKE, '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 014.8-1"/>'],
  ball: [STROKE, '<ellipse cx="8" cy="8" rx="6.5" ry="3.8" transform="rotate(-35 8 8)"/><path d="M6 10l4-4M7 7.4l1.6 1.6M8.4 6l1.6 1.6M5.6 8.8l1.6 1.6"/>'],
  trophy: [STROKE, '<path d="M5 2.5h6v3.5a3 3 0 01-6 0zM5 3.5H2.5a2.5 2.5 0 002.7 3M11 3.5h2.5a2.5 2.5 0 01-2.7 3M8 9v3M5.5 13.5h5"/>'],
  puck: [STROKE, '<ellipse cx="8" cy="6" rx="6" ry="2.8"/><path d="M2 6v4c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V6"/>'],
  stick: [STROKE, '<path d="M12.5 1.5L7 12.2a1.6 1.6 0 01-1.4.8H2.5M9.5 14.2h3"/>'],
  plus: [STROKE, '<path d="M8 3v10M3 8h10"/>'],
  user: [STROKE, '<circle cx="8" cy="5.5" r="2.8"/><path d="M2.8 14a5.2 5.2 0 0110.4 0"/>'],
  gear: [STROKE, '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>'],
  mouse: [STROKE, '<rect x="4" y="1.5" width="8" height="13" rx="4"/><path d="M8 1.5v4.5M4 6h8"/>'],
  help: [STROKE, '<circle cx="8" cy="8" r="6.2"/><path d="M6.2 6.2a1.9 1.9 0 113 1.5c-.8.5-1.2.9-1.2 1.8M8 11.6v.1"/>'],
  pause: [FILL, '<rect x="3.5" y="2.5" width="3" height="11" rx=".8"/><rect x="9.5" y="2.5" width="3" height="11" rx=".8"/>'],
  camera: [STROKE, '<path d="M2 5.5h2.5L6 3.5h4l1.5 2H14v7.5H2z"/><circle cx="8" cy="9" r="2.3"/>'],
  replay: [STROKE, '<path d="M3 8a5 5 0 105-5H5.5M7 1.2L5.2 3 7 4.8"/>'],
  shield: [STROKE, '<path d="M8 1.8l5 2v4c0 3.2-2.2 5.3-5 6.4-2.8-1.1-5-3.2-5-6.4v-4z"/>'],
  bolt: [FILL, '<path d="M9.2 1.5L3.5 9h3.8l-1 5.5L12.5 7H8.6z"/>'],
  flame: [STROKE, '<path d="M8 14.2c-2.7 0-4.5-1.8-4.5-4.3 0-2.6 2-3.9 2.6-6.4 1.2.9 1.6 2.2 1.6 3.3.9-.6 1.4-1.6 1.5-2.6 1.9 1.5 3.3 3.6 3.3 5.7 0 2.5-1.8 4.3-4.5 4.3z"/>'],
  clock: [STROKE, '<circle cx="8" cy="8.8" r="5.4"/><path d="M8 6v2.9l2 1.3M6.4 1.6h3.2"/>'],
  target: [STROKE, '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="3.2"/><circle cx="8" cy="8" r=".9" fill="currentColor"/>'],
  dice: [STROKE, '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><circle cx="5.6" cy="5.6" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="10.4" cy="10.4" r=".9" fill="currentColor"/>'],
  medal: [STROKE, '<path d="M5 1.8l2 4.4M11 1.8l-2 4.4"/><circle cx="8" cy="10.2" r="3.8"/>'],
  crown: [STROKE, '<path d="M2.5 12.5h11L14 5l-3.5 2.8L8 3.2 5.5 7.8 2 5z"/>'],
  ticket: [STROKE, '<path d="M2 4.5h12v2.2a1.6 1.6 0 000 3.2v2.2H2V9.9a1.6 1.6 0 000-3.2zM10 4.5v7.6"/>'],
  chart: [STROKE, '<path d="M2.5 2.5v11h11M4.5 10.5l3-3.2 2.2 2 3.8-4.6M10.5 4.7h3v3"/>'],
  gem: [STROKE, '<path d="M4.5 2.5h7L14 6l-6 7.5L2 6zM2 6h12M6.2 2.5L5.3 6 8 13.5 10.7 6l-.9-3.5"/>'],
  trash: [STROKE, '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9M6.8 7v4.5M9.2 7v4.5"/>'],
  globe: [STROKE, '<circle cx="8" cy="8" r="6.2"/><path d="M1.8 8h12.4M8 1.8c1.8 1.8 2.6 3.9 2.6 6.2S9.8 12.4 8 14.2M8 1.8C6.2 3.6 5.4 5.7 5.4 8s.8 4.4 2.6 6.2"/>'],
    share: [STROKE, '<circle cx="12" cy="3.5" r="1.8"/><circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="12.5" r="1.8"/><path d="M5.6 7.1l4.8-2.7M5.6 8.9l4.8 2.7"/>'],
  copy: [STROKE, '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5V3.7a1.2 1.2 0 00-1.2-1.2H3.7a1.2 1.2 0 00-1.2 1.2v5.6a1.2 1.2 0 001.2 1.2h1.8"/>'],
  castle: [STROKE, '<path d="M2.5 14V4h2v1.8h2V4h3v1.8h2V4h2v10zM6.5 14v-3a1.5 1.5 0 013 0v3"/>'],
};

export function svg(name, extra = "") {
  const [attrs, body] = PATHS[name] || PATHS.close;
  return `<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em${extra ? ";" + extra : ""}" ${attrs}>${body}</svg>`;
}

// Element version (for the h() helper).
export function icon(name, extra = "") {
  const span = document.createElement("span");
  span.className = "ic";
  span.innerHTML = svg(name, extra);
  return span.firstChild;
}
