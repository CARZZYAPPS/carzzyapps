// Inline SVG icons in the site's style.
const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"', FILL = 'fill="currentColor"';
const PATHS = {
  right: [STROKE, '<path d="M3 8h10M9 4l4 4-4 4"/>'], left: [STROKE, '<path d="M13 8H3M7 4L3 8l4 4"/>'], up: [STROKE, '<path d="M8 13V3M4 7l4-4 4 4"/>'], down: [STROKE, '<path d="M8 3v10M4 9l4 4 4-4"/>'],
  close: [STROKE, '<path d="M4 4l8 8M12 4l-8 8"/>'], check: [STROKE, '<path d="M3 8.5l3.2 3.2L13 4.5"/>'],
  pause: [FILL, '<rect x="3.5" y="2.5" width="3" height="11" rx=".8"/><rect x="9.5" y="2.5" width="3" height="11" rx=".8"/>'],
  lock: [STROKE, '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>'],
  gear: [STROKE, '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>'],
  help: [STROKE, '<circle cx="8" cy="8" r="6.2"/><path d="M6.2 6.2a1.9 1.9 0 113 1.5c-.8.5-1.2.9-1.2 1.8M8 11.6v.1"/>'],
  bolt: [FILL, '<path d="M9.2 1.5L3.5 9h3.8l-1 5.5L12.5 7H8.6z"/>'],
  trophy: [STROKE, '<path d="M5 2.5h6v3.5a3 3 0 01-6 0zM5 3.5H2.5a2.5 2.5 0 002.7 3M11 3.5h2.5a2.5 2.5 0 01-2.7 3M8 9v3M5.5 13.5h5"/>'],
  car: [STROKE, '<path d="M2 11.5V9l1.6-.8L5 5h6l1.4 3.2L14 9v2.5zM3.6 8.2h8.8"/><circle cx="4.9" cy="11.6" r="1.4"/><circle cx="11.1" cy="11.6" r="1.4"/>'],
  engine: [STROKE, '<path d="M3 6h2l1.4-1.8h3.4V6H11l1 1.5h1.8v4H12l-1.2 1.6H5.6L4.2 11.4H3zM1.4 7v3.6M7 4.2V2.6M5.6 2.6h3"/>'],
  turbo: [STROKE, '<circle cx="7.4" cy="8.6" r="4.9"/><circle cx="7.4" cy="8.6" r="1.5"/><path d="M7.4 3.7h6.4v3.2h-1.9"/>'],
  tires: [STROKE, '<circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="8" r="2.9"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6"/>'],
  tank: [STROKE, '<path d="M5.4 5.4h5.2v7a1.8 1.8 0 01-1.8 1.8H7.2a1.8 1.8 0 01-1.8-1.8zM6.8 5.4V3.6h2.4v1.8M6 2.2h4M5.4 9.2h5.2"/>'],
  reset: [STROKE, '<path d="M3 8a5 5 0 105-5H5.5M7 1.2L5.2 3 7 4.8"/>'], camera: [STROKE, '<path d="M2 5.5h2.5L6 3.5h4l1.5 2H14v7.5H2z"/><circle cx="8" cy="9" r="2.3"/>'],
  medal: [STROKE, '<circle cx="8" cy="10" r="3.8"/><path d="M5.6 7L3.6 1.8h3L8 5l1.4-3.2h3L10.4 7"/>'], people: [STROKE, '<circle cx="5.8" cy="5.4" r="2.4"/><path d="M1.6 13c.2-2.6 1.9-4 4.2-4s4 1.4 4.2 4M10.6 3.2a2.4 2.4 0 010 4.4M12 9.4c1.5.5 2.3 1.7 2.4 3.6"/>'],
  crown: [FILL, '<path d="M2 4.5l3 2.6L8 2.6l3 4.5 3-2.6-1.2 8.3H3.2z"/>'], day: [STROKE, '<rect x="2.4" y="3.4" width="11.2" height="10" rx="1.4"/><path d="M2.4 6.6h11.2M5.4 1.9v2.6M10.6 1.9v2.6M5.6 10l1.7 1.6 3-3"/>'],
  copy: [STROKE, '<rect x="5.5" y="5.5" width="8" height="8" rx="1.3"/><path d="M10.5 5.5V3.8a1.3 1.3 0 00-1.3-1.3H3.8a1.3 1.3 0 00-1.3 1.3v5.4a1.3 1.3 0 001.3 1.3h1.7"/>'], star: [FILL, '<path d="M8 1.6l1.9 4.2 4.5.5-3.3 3 .9 4.5L8 11.6l-4 2.2.9-4.5-3.3-3 4.5-.5z"/>'],
  drift: [STROKE, '<path d="M3 13c5 0 8.5-2 8.5-6.4V3.4M8.8 6l2.7-2.8L14.2 6"/><path d="M2 9.4c2.4 0 4-.7 4.8-2"/>'],
};
export function svg(name) {
  if (name === "coin") return '<svg class="coin" width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em"><circle cx="8" cy="8" r="7" fill="#ffc72e"/><circle cx="8" cy="8" r="5.2" fill="none" stroke="#c98a00" stroke-width="1.1"/><path d="M8 4.7l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="#fff3c9"/></svg>';
  const [attrs, body] = PATHS[name] || PATHS.close;
  return `<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" ${attrs}>${body}</svg>`;
}
export function icon(name) { const s = document.createElement("span"); s.innerHTML = svg(name); return s.firstChild; }
