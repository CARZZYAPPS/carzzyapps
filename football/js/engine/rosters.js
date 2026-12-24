// Clubs with real, hand-made rosters (see TEAMS `fixed` in data.js).
//
// Each player: name, number, main position (`pos`), other positions he can
// play (`alt`), and his ratings. Ratings that aren't listed are filled in to
// fit the rest of his game. Several ratings merge into one attribute:
//   change of direction -> agi, man coverage -> cov, zone coverage -> zcv,
//   catching / interceptions -> cth, accuracy -> tha, arm strength -> thp,
//   quarterback awareness -> awr, sack -> pwm (power moves),
//   line moves / getting past the O-line -> fnm (finesse moves),
//   shed blocking -> shd.
// skin: 0 light, 1 tan, 2 dark tan (render/players.js SKIN).
// `fill`: generated players added at each position; the first `start` of them
// are good enough to start.
// `starters`: players who always start at a position, by last name (null: the
// best player left). A receiver listed at CB starts on both sides of the ball.

export const FIXED_ROSTERS = {
  TWI: {
    players: [
      { first: "AJ", last: "Yudewitz", num: 11, pos: "QB", captain: "Offense",
        r: { spd: 95, tha: 93, bsk: 90, thp: 90, awr: 88 } },
      { first: "Shua", last: "Yachnes", num: 13, pos: "LB", alt: ["WR", "QB"], skin: 1,
        r: {
          spd: 86, tha: 85, bsk: 84, thp: 85, awr: 83, cth: 84, btk: 82, juk: 84, agi: 90,
          tak: 83, cov: 84, zcv: 83, shd: 80, pwm: 78, fnm: 81
        } },
      { first: "Daniel", last: "Kamienny", num: 19, pos: "RB", alt: ["WR"],
        r: { spd: 97, cth: 82, btk: 79, juk: 83, agi: 91 } },
      { first: "Naftali", last: "Gilbert", num: 2, pos: "WR", alt: ["CB"],
        r: { spd: 94, cth: 96, btk: 87, juk: 93, agi: 93, cov: 96, zcv: 94, fnm: 88 } },
      { first: "Sam", last: "Schochet", num: 1, pos: "WR",
        r: { spd: 95, cth: 93, btk: 82, juk: 95, agi: 90 } },
      { first: "Ezra", last: "Stulberger", num: 4, pos: "RB", alt: ["WR"], skin: 1,
        r: { spd: 96, cth: 91, btk: 81, juk: 97, agi: 88 } },
      { first: "David", last: "Wishnivetski", num: 8, pos: "WR", skin: 1,
        r: { spd: 96, cth: 90, btk: 80, juk: 85, agi: 88 } },
      { first: "Ephraim", last: "Sugerman", num: 3, pos: "WR",
        r: { spd: 94, cth: 90, juk: 88, btk: 87 } },
      { first: "Meir", last: "Morgan", num: 17, pos: "WR",
        r: { spd: 85, cth: 84, btk: 82, juk: 82, agi: 87 } },
      { first: "Avner", last: "Joseph", num: 15, pos: "WR", skin: 2,
        r: { spd: 87, cth: 83, btk: 81, juk: 84, agi: 89 } },
      { first: "Yehuda", last: "Waxman", num: 24, pos: "WR",
        r: { spd: 86, cth: 83, btk: 71, juk: 82, agi: 84 } },
      { first: "Yosef Chaim", last: "Shabtai", num: 0, pos: "WR",
        r: { spd: 83, cth: 83, btk: 81, juk: 82, snp: 86 } },
      { first: "Judah", last: "Frieden", num: 10, pos: "TE", alt: ["WR", "OL", "DL"], skin: 1,
        r: { spd: 84, cth: 92, btk: 93, juk: 81, agi: 85, blk: 87, pwm: 88, fnm: 87, shd: 88, tak: 90, tip: 86 } },
      { first: "Natee", last: "Hofstatter", num: 7, pos: "TE", alt: ["OL", "DL"],
        r: { spd: 79, cth: 87, btk: 88, juk: 78, agi: 79, blk: 85, pwm: 85, fnm: 86, shd: 85, tak: 88, tip: 86 } },
      { first: "Elchanan", last: "Greenbaum", num: 85, pos: "OL", alt: ["TE", "DL"],
        r: { spd: 82, cth: 84, btk: 90, juk: 81, agi: 81, blk: 89, pwm: 87, fnm: 86, shd: 88, tak: 88, tip: 84, snp: 84 } },
      { first: "Shlomo", last: "Bahar", num: 6, pos: "DL", skin: 1,
        r: { pwm: 87, fnm: 91, shd: 86, tak: 87, tip: 95 } },
      { first: "Pinny", last: "Kessock", num: 18, pos: "LB", alt: ["TE", "OL"], captain: "Defense",
        r: { spd: 83, cth: 84, btk: 87, juk: 81, blk: 83, tak: 87, pwm: 86, fnm: 84, zcv: 84, cov: 82 } },
      { first: "Yosef", last: "Muschel", num: 5, pos: "LB", alt: ["WR"],
        r: { spd: 89, cth: 84, btk: 80, juk: 85, agi: 84, tak: 82, pwm: 72, cov: 84, fnm: 79 } },
      { first: "Chaim", last: "Weisz", num: 12, pos: "CB",
        r: { spd: 93, cth: 92, cov: 95, zcv: 91, fnm: 83 } },
    ],
    fill: { RB: 1, OL: 4, DL: 2, LB: 2, CB: 3, S: 3, K: 1, P: 1 },
    start: { OL: 2, LB: 1, CB: 1, S: 2, K: 1, P: 1 },
    starters: { RB: ["Stulberger"], CB: [null, "Gilbert"] },
  },
};
