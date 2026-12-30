// What a player owns: coins, cars with their upgrades and paint, maps and bests. Everything bought or won goes through here.
import { ALL_FREE, CARS, DIFFICULTIES, MAPS, MAX_LEVEL, PAINTS, UPGRADES, carById, mapById, statsOf, upgradeCost } from "./data.js";

const freshCar = (id) => ({ up: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])), paint: carById(id).paint });
export function newProfile() {
  return lend({ v: 1, coins: 0, earned: 0, races: 0, wins: 0, car: CARS[0].id, map: MAPS[0].id, diff: "easy", cars: { [CARS[0].id]: freshCar(CARS[0].id) }, maps: [MAPS[0].id], bests: {} });
}

const whole = (v, max = 1e9) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
const time = (v) => (Number.isFinite(v) && v > 0 && v < 36000 ? v : null);

// A saved profile, checked: anything missing, unknown or broken is replaced.
export function readProfile(raw) {
  const p = newProfile();
  if (!raw || typeof raw !== "object") return p;
  for (const k of ["coins", "earned", "races", "wins"]) p[k] = whole(raw[k]);
  for (const c of CARS) {
    const q = raw.cars?.[c.id];
    if (!q) continue;
    const mine = (p.cars[c.id] = freshCar(c.id));
    if (q.lent && c.price) mine.lent = true;
    for (const u of UPGRADES) mine.up[u.id] = whole(q.up?.[u.id], MAX_LEVEL);
    if (PAINTS.some((x) => x.id === q.paint)) mine.paint = q.paint;
  }
  if (Array.isArray(raw.maps)) p.maps = MAPS.filter((m) => !m.price || raw.maps.includes(m.id)).map((m) => m.id);
  for (const m of MAPS) {
    const b = raw.bests?.[m.id];
    if (!b) continue;
    const place = {};
    for (const d of DIFFICULTIES) { const v = whole(b.place?.[d.id], 6); if (v) place[d.id] = v; }
    p.bests[m.id] = { lap: time(b.lap), race: time(b.race), place };
  }
  if (owns(p, raw.car)) p.car = raw.car;
  if (MAPS.some((m) => m.id === raw.map) && hasMap(p, raw.map)) p.map = raw.map;
  if (DIFFICULTIES.some((d) => d.id === raw.diff)) p.diff = raw.diff;
  return p;
}

// While everything's free to try, cars that aren't bought are lent. They keep their upgrades and paint for when they are.
function lend(p) { if (ALL_FREE) for (const c of CARS) p.cars[c.id] ||= { ...freshCar(c.id), lent: true }; return p; }

// Joins what was played signed out with an account's own: nothing either had is lost.
export function joinProfiles(a, b) {
  const p = readProfile(a);
  for (const k of ["coins", "earned", "races", "wins"]) p[k] += b[k];
  for (const [id, c] of Object.entries(b.cars)) { if (!p.cars[id]) p.cars[id] = c; else { if (!c.lent) delete p.cars[id].lent; for (const u of UPGRADES) p.cars[id].up[u.id] = Math.max(p.cars[id].up[u.id], c.up[u.id]); } }
  p.maps = MAPS.filter((m) => p.maps.includes(m.id) || b.maps.includes(m.id)).map((m) => m.id);
  for (const [id, r] of Object.entries(b.bests)) p.bests[id] = p.bests[id] ? best(p.bests[id], r) : r;
  return p;
}
const least = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));
function best(a, b) { const place = { ...a.place }; for (const [d, v] of Object.entries(b.place)) place[d] = least(place[d], v); return { lap: least(a.lap, b.lap), race: least(a.race, b.race), place }; }

export const owns = (p, carId) => !!p.cars[carId] && (ALL_FREE || !p.cars[carId].lent);
export const hasMap = (p, mapId) => ALL_FREE || p.maps.includes(mapId);
export const myStats = (p, carId = p.car) => statsOf(carById(carId), p.cars[carId]?.up);

// Each of these does it and returns true, or changes nothing and returns false.
export function buyCar(p, id) { const c = carById(id); if (c.id !== id || owns(p, id) || p.coins < c.price) return false; p.coins -= c.price; if (p.cars[id]) delete p.cars[id].lent; else p.cars[id] = freshCar(id); p.car = id; return true; }
export function buyMap(p, id) { const m = mapById(id); if (m.id !== id || hasMap(p, id) || p.coins < m.price) return false; p.coins -= m.price; p.maps.push(id); p.map = id; return true; }
export function buyUpgrade(p, carId, upId) {
  const car = p.cars[carId], cost = car && upId in car.up ? upgradeCost(carById(carId), car.up[upId]) : null;
  if (cost == null || p.coins < cost) return false;
  p.coins -= cost; car.up[upId]++;
  return true;
}

export const wonBefore = (p, mapId) => Object.values(p.bests[mapId]?.place || {}).includes(1);
export function earn(p, coins) { p.coins += coins; p.earned += coins; }
// Keeps a finished race's bests. Returns which of them are new.
export function recordRace(p, mapId, diffId, { place, lap, race }) {
  const was = p.bests[mapId] || { lap: null, race: null, place: {} };
  p.races++; if (place === 1) p.wins++;
  p.bests[mapId] = best(was, { lap, race, place: { [diffId]: place } });
  return { lap: was.lap == null || lap < was.lap, race: was.race == null || race < was.race };
}
