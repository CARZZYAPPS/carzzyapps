// Lists what the commentators have to record, as JSON for make-voices.py: one take per job.
// { who: "cal"|"duke", tone: "hi"|"lo", items: [{ key, text }] }
// Long pieces are a take of their own. Short ones (names, numbers) are said a few in a row,
// which sounds more natural than one lonely word, and cut apart afterward. A short one with a pause
// of its own ("SCORES! HE SCORES!") is said alone, or it could be cut there.
const { CAL, DUKE, TALK, PLAYERS, CLUBS, TEAM_NAMES, fillLine, valuesOf } = await import(`../../${process.argv[2]}/js/commentary-lines.js`);   // football or hockey

const GROUP = 5, SHORT = 24;
const jobs = [], done = new Set(), short = {};

function add(who, tone, key, text) {
  const id = /^(team|name):/.test(key) ? key : `${who}|${key}`;
  if (done.has(id)) return;
  done.add(id);
  if (text.length >= SHORT || /\[|[.!?] /.test(text)) jobs.push({ who, tone, items: [{ key: id, text }] });
  else (short[`${who} ${tone} ${/^name:/.test(key) ? "name" : /\d/.test(text) ? text.replace(/\d+/, "#") : "word"}`] ||= []).push({ key: id, text: /[.!?,]$/.test(text) ? text : `${text}...` });   // the rest of the sentence follows: his voice stays up
}

function combos(tpl) {
  const slots = [...tpl.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]).filter((s) => !/^[pqtu]$/.test(s));
  const n = Math.max(1, ...slots.map((s) => valuesOf(s).length));
  return Array.from({ length: n }, (_, i) => Object.fromEntries(slots.map((s) => { const v = valuesOf(s); return [s.split(":")[0], v[i % v.length]]; })));
}

function lines(who, tpl, loud) {
  for (const v of combos(tpl)) {
    const pieces = fillLine(tpl, { p: "x", q: "x", t: "x", u: "x", ...v }, loud);
    if (!pieces) throw new Error(`Can't fill: ${tpl}`);
    for (const p of pieces) if (!/^(team|name):/.test(p.key)) add(who, loud ? "hi" : "lo", p.key, p.key);
  }
}

for (const [who, all] of [["cal", CAL], ["duke", DUKE]])
  for (const [k, list] of Object.entries(all)) for (const tpl of list) lines(who, tpl, k[0] === "!");
for (const list of Object.values(TALK)) for (const talk of list) for (const [who, text] of talk) lines(who, text, false);

for (const [tone, mark] of [["lo", "."], ["hi", "!"]]) {
  // likely names for custom teams: a take each, because one of several said together often comes out wrong
  for (const t of CLUBS.filter((c) => !TEAM_NAMES.includes(c))) jobs.push({ who: "cal", tone, items: [{ key: `team:${t}:${tone}`, text: `The ${t}${mark}`, own: true }] });
  for (const t of TEAM_NAMES) add("cal", tone, `team:${t}:${tone}`, `The ${t}${mark}`);
  // a player whose name isn't recorded (one someone typed in) goes by his number
  for (const p of [...PLAYERS, ...Array.from({ length: 100 }, (_, i) => `number ${i}`)]) add("cal", tone, `name:${p}:${tone}`, p[0].toUpperCase() + p.slice(1) + mark);
}
for (const [k, list] of Object.entries(short)) {
  const [who, tone] = k.split(" ");
  while (list.length) jobs.push({ who, tone, items: list.splice(0, GROUP) });
}
process.stdout.write(JSON.stringify(jobs));
