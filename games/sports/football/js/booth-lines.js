// How a line in a commentary-lines.js (Football's and Hockey's) is filled in and cut into the pieces that are recorded.
export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// The values a slot is recorded with. lists: the game's named lists of values (LISTS).
export function slotValues(slot, lists = {}) {
  if (slot.includes("/")) return slot.split(":")[1].split("/");
  const m = /:(\d+)-(\d+)$/.exec(slot);
  return m ? range(+m[1], +m[2]).map(String) : lists[slot].map(String);
}

// A line with its slots filled in, as pieces to play one after the other, or null when a
// value is missing or was never recorded. Each piece: { key, cap, end } (end: it closes a
// sentence, so a longer pause follows). vars: { p: { cap, say }, n: 7, ... }. loud: the line
// is a big moment, so the names in it are shouted.
export function fill(tpl, vars, loud = false, lists = {}) {
  const out = [];
  let buf = { say: "", cap: "" };
  const add = (key, cap) => out.push({ key, cap, end: /[.!?]$/.test(cap) && !cap.endsWith("...") });
  const flush = () => {
    if (buf.say.trim()) add(buf.say.trim(), buf.cap.replace(/\[\w+\] ?/g, "").trim());
    buf = { say: "", cap: "" };
  };
  const parts = tpl.split(/(\{[^}]+\}|\|)/);
  for (let i = 0; i < parts.length; i++) {
    const s = parts[i];
    if (s === "|") { flush(); continue; }
    if (s[0] !== "{") { buf.say += s; buf.cap += s; continue; }
    const slot = s.slice(1, -1), v = vars[slot.split(":")[0]];
    if (v == null || v === "" || v.say === "") return null;
    const say = String(v.say ?? v), cap = String(v.cap ?? v);
    if (/^[pqtu]$/.test(slot)) {
      flush();
      // punctuation after a name is only for the caption
      const mark = /^[.!?,]+/.exec(parts[i + 1] || "")?.[0] || "";
      parts[i + 1] = (parts[i + 1] || "").slice(mark.length);
      const team = slot === "t" || slot === "u";
      add(`${team ? "team" : "name"}:${say}:${loud || mark === "!" ? "hi" : "lo"}`, (team ? "the " : "") + cap + mark);
      continue;
    }
    if (!slotValues(slot, lists).includes(say)) return null;
    buf.say += say; buf.cap += cap;
  }
  flush();
  // a team that opens a sentence gets its capital
  out.forEach((p, i) => { if (!i || out[i - 1].end) p.cap = p.cap[0].toUpperCase() + p.cap.slice(1); });
  return out;
}
