// Checks custom team names (city, nickname, abbreviation) before they're used,
// so nothing rude, hateful or adult shows up on the field or in the league.
// The word filter itself is shared with usernames (/auth/name-filter.js).

import { isInappropriate } from "/auth/name-filter.js?v=1";

export { isInappropriate };

export const LIMITS = { city: 16, name: 16, abbrMin: 2, abbrMax: 4 };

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
  if (logo.emblem === "upload" && !/^(https:\/\/res\.cloudinary\.com\/u5bvfdsm\/image\/upload\/[^\s"'<>\\]+|\/games\/sports\/(football|hockey)\/img\/[\w-]+\.png)$/.test(logo.url || "")) return "Upload your logo again, or pick an emblem.";
  if (isInappropriate(city) || isInappropriate(name) || isInappropriate(abbr) || isInappropriate(city, name)) return "That name isn't allowed. Please pick something else.";
  for (const t of others) {
    if (t.abbr === abbr || t.id === abbr) return `${abbr} is already used by the ${t.city} ${t.name}.`;
    if (t.name.toLowerCase() === name.toLowerCase()) return `There's already a team called the ${t.name}.`;
  }
  return "";
}

export const PLAYER_NAME_MAX = 14;

// Returns an error message, or "" if a created player's name is fine (Be a Pro).
export function validatePlayerName(first, last) {
  if (!first) return "Enter a first name.";
  if (!last) return "Enter a last name.";
  if (first.length > PLAYER_NAME_MAX || last.length > PLAYER_NAME_MAX) return `Names can be at most ${PLAYER_NAME_MAX} characters.`;
  if (!NAME_RE.test(first) || !NAME_RE.test(last)) return "Use letters, spaces, hyphens, apostrophes and periods only.";
  if (isInappropriate(first) || isInappropriate(last) || isInappropriate(first, last) || isInappropriate(first + last)) return "That name isn't allowed. Please pick something else.";
  return "";
}
