// A team's look (names, colors, badge) on its own, without players: what the team editor makes, what's saved
// with a coach's custom teams, and what's sent to an online opponent. Football and Hockey both use it.
import { validateTeamIdentity } from "./engine/names.js";
import { logoOf, isUploadedLogoUrl, isBuiltinLogoUrl } from "./render/logos.js";

export const MAX_SAVED_TEAMS = 8;
export const CUSTOM_PREFIX = "custom:";
export const isCustomKey = (k) => typeof k === "string" && k.startsWith(CUSTOM_PREFIX);


export const identityOf = (T) => ({ city: T.city, name: T.name, abbr: T.abbr || T.id, primary: T.primary, secondary: T.secondary, accent: T.accent, logo: { ...logoOf(T) } });

export const newSavedKey = () => Math.random().toString(36).slice(2, 10);

// The look sent to an online opponent. A picture is a Cloudinary URL, or a club's own;
// anything else in its place falls back to the team's letters.
export function onlineIdentity(ident) {
  const l = ident.logo || {};
  const logo = l.emblem !== "upload" ? { shape: l.shape, emblem: l.emblem }
    : isUploadedLogoUrl(l.url) || isBuiltinLogoUrl(l.url) ? { shape: l.shape, emblem: "upload", url: l.url }
    : { shape: l.shape === "none" ? "shield" : l.shape || "shield", emblem: "letters" };
  return { city: ident.city, name: ident.name, abbr: ident.abbr, primary: ident.primary, secondary: ident.secondary, accent: ident.accent, logo };
}

// A custom team look from the other player, checked like one made here; null if it isn't usable.
export function checkIdentity(raw) {
  if (!raw || typeof raw !== "object") return null;
  const str = (v) => (typeof v === "string" ? v : "");
  const ident = onlineIdentity({
    city: str(raw.city), name: str(raw.name), abbr: str(raw.abbr), primary: str(raw.primary), secondary: str(raw.secondary), accent: str(raw.accent),
    logo: raw.logo && typeof raw.logo === "object" ? { shape: str(raw.logo.shape), emblem: str(raw.logo.emblem), url: str(raw.logo.url) } : null,
  });
  if (!ident.logo.shape || !ident.logo.emblem) return null;
  return validateTeamIdentity(ident, []) ? null : ident;
}

// Two teams can't play each other if they're the same club or share an abbreviation or nickname.
export function teamsClash(a, b) {
  if (!a || !b) return false;
  return a.abbr === b.abbr || a.name.toLowerCase() === b.name.toLowerCase();
}
