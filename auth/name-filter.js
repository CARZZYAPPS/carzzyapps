// Word filter shared by usernames (/auth/username.js) and Carzzy Football
// custom team and player names (games/sports/football/js/engine/names.js), so nothing rude,
// hateful or adult shows up on the site.
// The word lists are ROT13-encoded so they aren't readable in the page source.

const ANYWHERE = "shpx shx spx cuhpx fuvg fulg phag avtt avttn avtn avte sntt snttbg sntbg ovgpu ovngpu olgpu juber fyhg nffubyr nefrubyr onfgneq obyybpx jnaxre gjng qvyqb wvmm cbea cravf intvan chffl oybjwbo unaqwbo obare betnfz znfgheo rerpgvba grfgvpyr fpebghz uragnv anmv uvgyre fjnfgvxn xxx xyhk juvgrcbjre fvrturvy wvunq greebevf ergneq puvax xvxr jrgonpx ornare enturnq gbjryurnq genaal furznyr pbpxfhpx zbgures qhzonff wnpxnff fznegnff onqnff qbhpur fxnax ubbxre fgevccre pbpnvar znevwhnan ahgfnpx onyyfnpx fcrez zbyrfg crqbcuvy vaprfg orfgvnyvgl arpebcuvy trabpvqr fynirel ylapuvat cuhx cuhd sipx shxx ovngpu ayttre ayttn a1ttre sngnff ohggurnq nmmubyr nffung shuere xvyywrj wvmm ovaynqra jrgonpx qvpxjrrq phzfubg oybjzr";
const WORDS = "nff nefr nany nahf ohgg ohggf pbpx pbpxf qvpx qvpxf qvx cevpx phz phzf gvg gvgf gvggl obbo obbof ahqr ahqrf anxrq frk frkl ubeal ubr ubrf ub snt sntf tnl tnlf ubzb ubzbf dhrre qlxr qlxrf pbba pbbaf fcvp fcvpf tbbx tbbxf cnxv cnxvf wnc wncf arteb artebf anmvf encr encrq encrf encvfg encvfgf zheqre zheqrere zheqreref fhvpvqr penc qnza uryy cvff cvffrq cbbc cbb crr sneg snegf gheq gheqf jgs fgsh qeht qehtf obbmr orre ibqxn juvfxrl qehax qehaxf penpxurnq whaxvr penpx zrgu jrrq vfvf crqb crqbf frzra fchax jnax jnaxf urebva fgbare fgbaref guht guhtf fynir fynirf tnatfgn nmm nmmrf ovtnff fug ogpu frxf frxm pbx zvys zvysf gubg gubgf urvy nqbys xlf fgsh shx shd shk qvx qvxf chfl";
// Joke names: only blocked when they are the whole name, first and last read together (parts of them are real names).
const JOKES = "oraqbire oraqure zvxruhag zvxrunjx zvxrbkybat zvxrbkynetr zvxrbkznhy zvxryvgbevf uhtuwnahf uhtuwnff uhtuwnefr uhtuterpgvba qvkvrabezbhf qvkvrabezhf zbryrfgre cuvyzppenpxra cuvyzppenpxva cuvyzpenpx urljbbqwnoybzr unljbbqwnoybzr wnpxzrubss wnpxbss wnpxvabss frlzbheohggf frlzbheohgg oneelzppbpxvare oneelzpbpxvare uneelonyyf unvelonyyf onyyfqrrc fhpxvg fhpxzr fhpxzl navgnqvpx jvyznqvpxsvg grffgvpyrf byvirepybgurfbss vinanuhzcnybg qvymavpx qvyqbr qrrmahgf qrrmahgm qrmahgf yvtzn yvtznonyyf fhtbaqrfr";

const rot13 = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
const ANY = ANYWHERE.split(" ").map(rot13);
const WHOLE = new Set(WORDS.split(" ").map(rot13));
const JOKE = new Set(JOKES.split(" ").map(rot13));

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
  const plain = String(parts.join("")).normalize("NFKD").toLowerCase().replace(/[^a-z]/g, "");
  if (JOKE.has(joined) || JOKE.has(plain) || JOKE.has(squeeze(plain))) return true;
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
