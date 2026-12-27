// Right after you score: a row of celebrations to pick from, for this one only (the default is in the settings).
// Football and Hockey both use it. A press goes to the engine as the action "celly0", "celly1" and so on, by place in
// the list, so an online guest's reaches the host like any other control.
import { h } from "./dom.js";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];
const CODES = [..."1234567890"].map((n) => `Digit${n}`).concat("Minus", "Equal");
const LEFT = 14, RIGHT = 15, Y = 3;   // gamepad buttons

export class CelebrationPicker {
  // list: [{ id, name }]; onPick(place in the list)
  constructor(list, onPick) {
    this.list = list; this.onPick = onPick;
    this.open = false; this.picked = false; this.at = -1; this.pad = [];
    this.keys = h("span", { class: "cele-how" });
    this.buttons = list.map((c, i) => {
      const b = h("button", { type: "button", tabindex: "-1" }, h("kbd", null, KEYS[i]), c.name);
      // on the press, and without taking the focus: Space belongs to the game
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); this.pick(i); });
      return b;
    });
    this.el = h("div", { class: "cele-pick hidden", role: "group", "aria-label": "Pick a celebration" }, h("div", { class: "cele-title" }, "Pick your celebration", this.keys), h("div", { class: "cele-row" }, this.buttons));
    document.getElementById("ui").appendChild(this.el);
  }
  pick(i) {
    if (!this.open || this.picked || !this.list[i]) return false;
    this.picked = true;
    this.show(false);
    this.onPick(i);
    return true;
  }
  key(code) { return this.pick(CODES.indexOf(code.replace("Numpad", "Digit"))); }
  show(on) { this.open = on; this.el.classList.toggle("hidden", !on); }
  // Every frame. can: there's a score to celebrate; hidden: something's in front of it; now: the one he's doing.
  update({ can, hidden = false, now = -1, pad = false }) {
    if (!can) { this.picked = false; this.at = -1; }
    const on = can && !hidden && !this.picked;
    if (on !== this.open) this.show(on);
    const gp = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), was = this.pad;
    this.pad = gp ? gp.buttons.map((b) => b.pressed) : [];
    if (!on) return;
    const edge = (i) => this.pad[i] && !was[i], n = this.list.length;
    if (this.at < 0) this.at = Math.max(0, now);
    if (edge(LEFT)) this.at = (this.at + n - 1) % n;
    if (edge(RIGHT)) this.at = (this.at + 1) % n;
    this.el.classList.toggle("pad", pad);
    this.keys.textContent = pad ? "D-pad, then Y" : "";
    this.buttons.forEach((b, i) => b.classList.toggle("on", i === (pad ? this.at : now)));
    if (edge(Y)) this.pick(this.at);
  }
}
