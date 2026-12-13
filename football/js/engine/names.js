// Checks custom team names (city, nickname, abbreviation) before they're used,
// so nothing rude, hateful or adult shows up on the field or in the league.
// The word lists are ROT13-encoded so they aren't readable in the page source.

const ANYWHERE = "shpx shx spx cuhpx fuvg fulg phag avtt avttn avtn avte sntt snttbg sntbg ovgpu ovngpu olgpu juber fyhg nffubyr nefrubyr onfgneq obyybpx jnaxre gjng qvyqb wvmm cbea cravf intvan chffl oybjwbo unaqwbo obare betnfz znfgheo rerpgvba grfgvpyr fpebghz uragnv anmv uvgyre fjnfgvxn xxx xyhk juvgrcbjre fvrturvy wvunq greebevf ergneq puvax xvxr jrgonpx ornare enturnq gbjryurnq genaal furznyr pbpxfhpx zbgures qhzonff wnpxnff fznegnff onqnff qbhpur fxnax ubbxre fgevccre pbpnvar znevwhnan ahgfnpx onyyfnpx fcrez zbyrfg crqbcuvy vaprfg orfgvnyvgl arpebcuvy trabpvqr fynirel ylapuvat";
const WORDS = "nff nefr nany nahf ohgg ohggf pbpx pbpxf qvpx qvpxf qvx cevpx phz phzf gvg gvgf gvggl obbo obbof ahqr ahqrf anxrq frk frkl ubeal ubr ubrf ub snt sntf tnl tnlf ubzb ubzbf dhrre qlxr qlxrf pbba pbbaf fcvp fcvpf tbbx tbbxf cnxv cnxvf wnc wncf arteb artebf anmvf encr encrq encrf encvfg encvfgf zheqre zheqrere zheqreref fhvpvqr penc qnza uryy cvff cvffrq cbbc cbb crr sneg snegf gheq gheqf jgs fgsh qeht qehtf obbmr orre ibqxn juvfxrl qehax qehaxf penpxurnq whaxvr penpx zrgu jrrq vfvf crqb crqbf frzra fchax jnax jnaxf urebva fgbare fgbaref guht guhtf fynir fynirf tnatfgn";

const rot13 = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
const ANY = ANYWHERE.split(" ").map(rot13);
const WHOLE = new Set(WORDS.split(" ").map(rot13));

export const LIMITS = { city: 16, name: 16, abbrMin: 2, abbrMax: 4 };

const LEET = { 0: "o", 1: "i", 2: "z", 3: "e", 4: "a", 5: "s", 6: "g", 7: "t", 8: "b", 9: "g", "@": "a", $: "s", "!": "i", "|": "l", "+": "t" };

function letters(s) {
  return String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[0-9@$!|+]/g, (c) => LEET[c] || c);
}
const squeeze = (s) => s.replace(/(.)\1+/g, "$1");

// True if the text (or several pieces of text read together) contains something inappropriate.
export function isInappropriate(...parts) {
  const text = letters(parts.join(" "));
  const joined = text.replace(/[^a-z]/g, "");
  const variants = [joined, squeeze(joined)];
  for (const v of variants) for (const w of ANY) if (v.includes(w)) return true;
  // whole words, also with single letters spelled out ("s e x") joined back up
  const tokens = text.split(/[^a-z]+/).filter(Boolean);
  const words = new Set();
  for (const t of tokens) { words.add(t); words.add(squeeze(t)); if (t.endsWith("s")) words.add(t.slice(0, -1)); }
  let run = "";
  for (const t of [...tokens, " "]) {
    if (t.length === 1 && t !== " ") run += t;
    else { if (run.length > 1) words.add(run); run = ""; }
  }
  words.add(joined);
  for (const w of words) if (WHOLE.has(w)) return true;
  return false;
}

const NAME_RE = /^[A-Za-z][A-Za-z .'\-]*$/;

// Tidies spacing and capitalizes each word ("san  antonio" -> "San Antonio").
export function tidyName(s) {
  return String(s || "").replace(/\s+/g, " ").trim()
    .replace(/(^|[ \-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

// Returns an error message, or "" if the custom team is fine.
// `others` are the league's other teams, so abbreviations and names stay unique.
export function validateTeamIdentity({ city, name, abbr, primary, secondary, accent, logo }, others = []) {
  if (!city) return "Enter a city or region.";
  if (!name) return "Enter a team name.";
  if (!abbr) return "Enter an abbreviation.";
  if (city.length > LIMITS.city) return `City can be at most ${LIMITS.city} characters.`;
  if (name.length > LIMITS.name) return `Team name can be at most ${LIMITS.name} characters.`;
  if (!NAME_RE.test(city) || !NAME_RE.test(name)) return "Use letters, spaces, hyphens, apostrophes and periods only.";
  if (!/^[A-Z]+$/.test(abbr) || abbr.length < LIMITS.abbrMin || abbr.length > LIMITS.abbrMax) return `The abbreviation must be ${LIMITS.abbrMin} to ${LIMITS.abbrMax} letters.`;
  for (const c of [primary, secondary, accent]) if (!/^#[0-9a-f]{6}$/i.test(c || "")) return "Pick a color for each slot.";
  if (!logo || typeof logo.shape !== "string" || typeof logo.emblem !== "string") return "Pick a badge shape and an emblem.";
  if (logo.emblem === "upload" && !/^https:\/\/res\.cloudinary\.com\/u5bvfdsm\/image\/upload\/[^\s"'<>\\]+$/.test(logo.url || "")) return "Upload your logo again, or pick an emblem.";
  if (isInappropriate(city) || isInappropriate(name) || isInappropriate(abbr) || isInappropriate(city, name)) return "That name isn't allowed. Please pick something else.";
  for (const t of others) {
    if (t.abbr === abbr || t.id === abbr) return `${abbr} is already used by the ${t.city} ${t.name}.`;
    if (t.name.toLowerCase() === name.toLowerCase()) return `There's already a team called the ${t.name}.`;
  }
  return "";
}
