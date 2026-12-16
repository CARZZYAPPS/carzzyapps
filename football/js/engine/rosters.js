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

export const FIXED_ROSTERS = {
  TWI: {
    players: [
      { first: "AJ", last: "Yudewitz", num: 11, pos: "QB", captain: "Offense",
        r: { spd: 97, tha: 95, bsk: 92, thp: 92, awr: 90 } },
      { first: "Shua", last: "Yachnes", num: 13, pos: "LB", alt: ["WR", "QB"], skin: 1,
        r: { 
          spd: 88, tha: 87, bsk: 86, thp: 87, awr: 85, cth: 86, btk: 84, juk: 86, agi: 92,
          tak: 85, cov: 86, zcv: 85, shd: 82, pwm: 80, fnm: 83 
        } },
      { first: "Daniel", last: "Kamienny", num: 19, pos: "RB", alt: ["WR"],
        r: { spd: 99, cth: 84, btk: 81, juk: 85, agi: 93 } },
      { first: "Naftali", last: "Gilbert", num: 2, pos: "WR", alt: ["CB"],
        r: { spd: 96, cth: 98, btk: 89, juk: 95, agi: 95, cov: 98, zcv: 96, fnm: 90 } },
      { first: "Sam", last: "Schochet", num: 1, pos: "WR",
        r: { spd: 97, cth: 95, btk: 84, juk: 97, agi: 92 } },
      { first: "Ezra", last: "Stulberger", num: 4, pos: "WR", alt: ["RB"], skin: 1,
        r: { spd: 98, cth: 93, btk: 83, juk: 99, agi: 90 } },
      { first: "David", last: "Wishnivetski", num: 3, pos: "WR", skin: 1,
        r: { spd: 98, cth: 92, btk: 82, juk: 87, agi: 90 } },
      { first: "Avner", last: "Joseph", num: 15, pos: "WR", skin: 2,
        r: { spd: 89, cth: 85, btk: 83, juk: 86, agi: 91 } },
      { first: "Yehuda", last: "Waxman", num: 24, pos: "WR",
        r: { spd: 88, cth: 85, btk: 73, juk: 84, agi: 86 } },
      { first: "Yosef Chaim", last: "Shabtai", num: 0, pos: "WR",
        r: { spd: 85, cth: 85, btk: 83, juk: 84, snp: 88 } },
      { first: "Judah", last: "Frieden", num: 10, pos: "TE", alt: ["WR", "OL", "DL"], skin: 1,
        r: { spd: 86, cth: 94, btk: 95, juk: 83, agi: 87, blk: 89, pwm: 90, fnm: 89, shd: 90, tak: 92, tip: 88 } },
      { first: "Natee", last: "Hofstatter", num: 7, pos: "TE", alt: ["OL", "DL"],
        r: { spd: 81, cth: 89, btk: 90, juk: 80, agi: 81, blk: 87, pwm: 87, fnm: 88, shd: 87, tak: 90, tip: 88 } },
      { first: "Elchanan", last: "Greenbaum", num: 85, pos: "OL", alt: ["TE", "DL"],
        r: { spd: 84, cth: 86, btk: 92, juk: 83, agi: 83, blk: 91, pwm: 89, fnm: 88, shd: 90, tak: 90, tip: 86, snp: 86 } },
      { first: "Shlomo", last: "Bahar", num: 67, pos: "DL", skin: 1,
        r: { pwm: 89, fnm: 93, shd: 88, tak: 89, tip: 97 } },
      { first: "Pinny", last: "Kessock", num: 18, pos: "LB", alt: ["TE", "OL"], captain: "Defense",
        r: { spd: 85, cth: 86, btk: 89, juk: 83, blk: 85, tak: 89, pwm: 88, fnm: 86, zcv: 86, cov: 84 } },
      { first: "Yosef", last: "Muschel", num: 5, pos: "LB", alt: ["WR"],
        r: { spd: 91, cth: 86, btk: 82, juk: 87, agi: 86, tak: 84, pwm: 74, cov: 86, fnm: 81 } },
      { first: "Chaim", last: "Weisz", num: 12, pos: "CB",
        r: { spd: 95, cth: 94, cov: 97, zcv: 93, fnm: 85 } },
    ],
    fill: { RB: 1, OL: 4, DL: 2, LB: 2, CB: 3, S: 3, K: 1, P: 1 },
    start: { OL: 2, LB: 1, CB: 1, S: 2, K: 1, P: 1 },
  },
};
