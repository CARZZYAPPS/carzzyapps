// Keyboard, gamepad and touch buttons, all turned into the same few controls.
import { clamp } from "./engine/util.js";

const KEYS = {
  ArrowUp: "gas", KeyW: "gas", ArrowDown: "brake", KeyS: "brake", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ShiftLeft: "drift", ShiftRight: "drift", Space: "nitro", KeyE: "nitro", KeyQ: "back",
};
const PRESSES = { KeyC: "view", KeyR: "reset", KeyP: "pause", Escape: "pause", KeyM: "mute" };

export class Input {
  // on: { view, reset, pause, mute, wake }: what to do on a press. active: () => is a race being driven?
  constructor(on, active) {
    this.held = new Set(); this.touch = new Set(); this.pad = {}; this.device = matchMedia("(pointer: coarse)").matches ? "touch" : "keys";
    const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName || "");
    addEventListener("keydown", (e) => {
      on.wake();
      if (typing(e) && e.target.type !== "range") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = KEYS[e.code], p = PRESSES[e.code];
      if (k && active()) { e.preventDefault(); this.held.add(e.code); this.setDevice("keys"); }
      else if (p && !e.repeat) { if (on[p]()) e.preventDefault(); }
    });
    addEventListener("keyup", (e) => this.held.delete(e.code));
    addEventListener("blur", () => this.release());
    addEventListener("pointerdown", (e) => { on.wake(); if (e.pointerType === "touch") this.setDevice("touch"); }, true);
    this.on = on;
  }
  setDevice(d) { if (d === this.device) return; this.device = d; this.onDevice?.(d); }
  release() { this.held.clear(); this.touch.clear(); }
  down(name) { for (const c of this.held) if (KEYS[c] === name) return true; return this.touch.has(name); }

  readPad() {
    const g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.mapping === "standard"), was = this.pad;
    if (!g) { this.pad = {}; return; }
    const b = (i) => g.buttons[i]?.value || 0, x = g.axes[0] || 0, steer = Math.abs(x) > 0.12 ? Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.4 : b(15) - b(14);
    this.pad = { steer, gas: b(7), brake: b(6), nitro: b(0) > 0.5, drift: b(5) > 0.5 || b(2) > 0.5, back: b(1) > 0.5, view: b(3) > 0.5, reset: b(8) > 0.5, pause: b(9) > 0.5 };
    if (this.pad.gas > 0.2 || Math.abs(steer) > 0.3 || this.pad.nitro || this.pad.drift) this.setDevice("pad");
    for (const p of ["view", "reset", "pause"]) if (this.pad[p] && !was[p]) this.on[p]();
  }

  // The controls right now, for the race.
  read(autoGas) {
    const P = this.pad, touching = this.device === "touch", brake = Math.max(this.down("brake") ? 1 : 0, P.brake || 0);
    return {
      steer: clamp((this.down("right") ? 1 : 0) - (this.down("left") ? 1 : 0) + (P.steer || 0), -1, 1),
      gas: Math.max(this.down("gas") || (touching && autoGas && !brake) ? 1 : 0, P.gas || 0), brake,
      drift: this.down("drift") || !!P.drift, nitro: this.down("nitro") || !!P.nitro, back: this.down("back") || !!P.back,
    };
  }
}
