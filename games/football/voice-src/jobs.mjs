// Lists what the commentators have to record, as JSON for make-voices.py:
// one sentence per job, with the parts of it to cut out and keep.
// { who: "cal"|"duke"|"name", text, fast, cuts: [{ key, from, to }] } (from, to: characters)
import { CAL, DUKE, PLAYERS, CLUBS, fillLine, valuesOf } from "../js/commentary-lines.js";

const jobs = [], done = new Set();
// stand-ins that give the words around them a natural melody
const CARRIER = { p: "Townsend", q: "Franklin", t: "Admirals", u: "Hounds" };

function combos(tpl) {
  // values of one piece multiply; pieces on the two sides of a cut don't
  const slots = [...tpl.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]).filter((s) => !/^[pqtu]$/.test(s));
  if (!slots.length) return [{}];
  const n = Math.max(...slots.map((s) => valuesOf(s).length));
  return Array.from({ length: n }, (_, i) => Object.fromEntries(slots.map((s) => { const v = valuesOf(s); return [s.split(":")[0], v[i % v.length]]; })));
}

function add(who, tpl, vars, fast, want) {
  let pieces = fillLine(tpl, { ...CARRIER, ...vars });
  if (!pieces) throw new Error(`Can't fill: ${tpl}`);
  // leave out whole sentences there's nothing to keep from
  const needed = (p) => want(p.key) && !done.has(`${who === "name" ? "cal" : who}|${p.key}`);
  let sentence = [];
  const sentences = [sentence];
  for (const p of pieces) { sentence.push(p); if (p.end) sentences.push(sentence = []); }
  pieces = sentences.filter((s) => s.some(needed)).flat();
  let text = "";
  const cuts = [];
  for (const p of pieces) {
    const say = p.key.startsWith("team:") || p.key.startsWith("name:") ? p.cap : p.key;
    if (text) text += " ";
    const from = text.length;
    text += say;
    const key = `${who === "name" ? "cal" : who}|${p.key}`;
    if (!want(p.key) || done.has(key)) continue;
    done.add(key);
    cuts.push({ key: p.key, from, to: text.length });
  }
  if (cuts.length) jobs.push({ who, text, fast, cuts });
}

for (const [who, lines] of [["cal", CAL], ["duke", DUKE]])
  for (const [k, list] of Object.entries(lines)) for (const tpl of list)
    for (const v of combos(tpl)) add(who, tpl, v, k[0] === "!", (key) => !/^(team|name):/.test(key));

for (const t of CLUBS) {
  add("cal", "{t} take over| at midfield.", { t }, false, (k) => k.startsWith("team:"));
  add("cal", "Timeout called by {t}.", { t }, false, (k) => k.startsWith("team:"));
  add("cal", "Touchdown for {t}!", { t }, true, (k) => k.startsWith("team:"));
}
// a player whose name isn't recorded (one someone typed in) goes by his number
for (const p of [...PLAYERS, ...Array.from({ length: 100 }, (_, i) => `number ${i}`)]) {
  add("name", "{p} takes the handoff.", { p }, false, (k) => k.startsWith("name:"));
  add("name", "Handoff to {p}.", { p }, false, (k) => k.startsWith("name:"));
  add("name", "Picked off by {p}!", { p }, true, (k) => k.startsWith("name:"));
}
process.stdout.write(JSON.stringify(jobs));
