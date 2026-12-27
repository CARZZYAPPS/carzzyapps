// Picks a game's weather. It only snows in cold cities, and in a season only in winter.

// Real cities where winter games get snow: the league's own, and ones people name custom teams after.
// Any other city never gets snow.
const COLD_CITIES = [
  "boston", "chicago", "detroit", "denver", "kansas city",
  "albany", "anchorage", "ann arbor", "boise", "buffalo", "calgary", "cincinnati", "cleveland", "colorado", "columbus",
  "des moines", "duluth", "edmonton", "fargo", "foxborough", "grand rapids", "green bay", "hartford", "indianapolis",
  "jersey city", "madison", "milwaukee", "minneapolis", "minnesota", "montreal", "new england", "new jersey", "new york", "newark",
  "omaha", "ottawa", "philadelphia", "pittsburgh", "providence", "quebec", "rochester", "salt lake city",
  "st. paul", "st paul", "syracuse", "toronto", "utah", "winnipeg", "wisconsin",
  "alaska", "michigan", "maine", "vermont", "brooklyn", "bronx", "queens", "manhattan", "long island",
];
// The regular season starts in September, so week 13 (12 here, counting from 0) is about December.
const WINTER_WEEK = 12;

// Can it snow at this team's stadium?
export function canSnow(home) {
  const city = ` ${String(home?.city || "").toLowerCase().replace(/\s+/g, " ").trim()} `;
  return COLD_CITIES.some((c) => city.includes(` ${c} `));
}

// Is this league's current week in winter? (The playoffs always are.)
export function isWinter(L) {
  return L.phase === "playoffs" || (L.phase === "regular" && L.week >= WINTER_WEEK);
}

// home: the home team. winter: false when it's too early in the season for snow.
export function pickWeather(home, { winter = true } = {}) {
  const r = Math.random();
  if (r < 0.2 && winter && canSnow(home)) return "snow";
  const x = Math.random();
  return x < 0.54 ? "clear" : x < 0.74 ? "cloudy" : x < 0.9 ? "rain" : "wind";
}
