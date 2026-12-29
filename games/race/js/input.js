// Keyboard, mouse, gamepad, touch and tilting, all turned into the same few controls.
import { clamp } from "./engine/util.js";

const KEYS = {
  ArrowUp: "gas", KeyW: "gas", ArrowDown: "brake", KeyS: "brake", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ShiftLeft: "drift", ShiftRight: "drift", Space: "nitro", KeyE: "nitro", KeyQ: "back",
};
const MOUSE = ["drift", "brake", "nitro"];       // left, middle and right button
const TILT = 24;                                  // degrees of tilt for a full turn
const PRESSES = { KeyC: "view", KeyR: "reset", KeyP: "pause", Escape: "pause", KeyM: "mute" };

// From -1 to 1, with a still spot in the middle and gentler close to it.
export const bend = (v, still, power) => Math.sign(v) * clamp((Math.abs(v) - still) / (1 - still), 0, 1) ** power;

export class Input {
  // on: { view, reset, pause, mute, wake }: what to do on a press. active: () => is a race being driven?
  // mouseOn: () => may the mouse steer?
  constructor(on, active, mouseOn = () => true) {
    this.held = new Set(); this.touch = new Set(); this.pad = {}; this.buttons = new Set(); this.pointer = 0; this.slide = 0; this.tilt = 0; this.device = matchMedia("(pointer: coarse)").matches ? "touch" : "keys";
    const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName || "");
    addEventListener("keydown", (e) => {
      on.wake();
      if (typing(e) && e.target.type !== "range") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = KEYS[e.code], p = PRESSES[e.code];
      if (k && active()) {
        e.preventDefault(); this.held.add(e.code); this.keyAt = e.timeStamp;
        if (this.device !== "mouse" || k === "left" || k === "right") this.setDevice("keys");       // the other keys work along with the mouse
      }
      else if (p && !e.repeat) { if (on[p]()) e.preventDefault(); }
    });
    addEventListener("keyup", (e) => this.held.delete(e.code));
    addEventListener("blur", () => this.release());
    let touchAt = -1e4, moved = 0, movedAt = 0;
    addEventListener("pointerdown", (e) => { on.wake(); if (e.pointerType !== "mouse") { touchAt = e.timeStamp; this.setDevice("touch"); } }, true);
    // The mouse: where it is steers. A nudge doesn't take over from the keys, a real move or a click does.
    const area = document.getElementById("race-app"), aim = (e) => { const b = area.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2; this.pointer = bend(x / Math.min(b.width * 0.36, 430), 0.05, 1.35); };
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || !mouseOn()) return;
      aim(e);
      if (this.device === "mouse" || !active()) return;
      if (e.timeStamp - movedAt > 400) moved = 0;
      movedAt = e.timeStamp; moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (moved > 90 && !this.held.size && e.timeStamp - (this.keyAt ?? -1e4) > 700) this.setDevice("mouse");
    });
    addEventListener("mousedown", (e) => {     // (not pointerdown, which only tells of the first button)
      if (!mouseOn() || !active() || e.timeStamp - touchAt < 1000 || !MOUSE[e.button] || !area.contains(e.target) || e.target.closest("button, a")) return;
      e.preventDefault(); aim(e); this.buttons.add(MOUSE[e.button]); this.setDevice("mouse");
    });
    addEventListener("mouseup", (e) => this.buttons.delete(MOUSE[e.button]));
    addEventListener("contextmenu", (e) => { if (active() && area.contains(e.target)) e.preventDefault(); });
    this.on = on;
  }
  setDevice(d) { if (d === this.device) return; this.device = d; this.onDevice?.(d); }
  release() { this.held.clear(); this.touch.clear(); this.buttons.clear(); this.slide = 0; }
  down(name) { for (const c of this.held) if (KEYS[c] === name) return true; return this.touch.has(name) || this.buttons.has(name); }

  // Steering by tilting the phone. iPhones ask first, and only right after a tap. Tells whether it works here.
  async startTilt() {
    if (this.tilting) return true;
    const D = window.DeviceOrientationEvent;
    if (!D) return false;
    try { if (D.requestPermission && (await D.requestPermission()) === "denied") return false; } catch { return false; }
    return new Promise((done) => {
      const read = (e) => {
        if (e.beta == null || e.gamma == null) return;
        // which way is down, seen on the screen however it's turned: to the right of it is a right turn
        const R = Math.PI / 180, b = e.beta * R, c = e.gamma * R, a = (screen.orientation?.angle ?? window.orientation ?? 0) * R, x = Math.cos(b) * Math.sin(c), y = -Math.sin(b);
        this.tilt = bend(Math.asin(clamp(x * Math.cos(a) - y * Math.sin(a), -1, 1)) / R / TILT, 0.07, 1.2);
        this.tilting = true; done(true);
      };
      addEventListener("deviceorientation", read);
      setTimeout(() => { if (!this.tilting) { removeEventListener("deviceorientation", read); done(false); } }, 1500);
    });
  }

  readPad() {
    const g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.mapping === "standard"), was = this.pad;
    if (!g) { this.pad = {}; return; }
    const b = (i) => g.buttons[i]?.value || 0, x = g.axes[0] || 0, steer = Math.abs(x) > 0.12 ? Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.4 : b(15) - b(14);
    this.pad = { steer, gas: b(7), brake: b(6), nitro: b(0) > 0.5, drift: b(5) > 0.5 || b(2) > 0.5, back: b(1) > 0.5, view: b(3) > 0.5, reset: b(8) > 0.5, pause: b(9) > 0.5 };
    if (this.pad.gas > 0.2 || Math.abs(steer) > 0.3 || this.pad.nitro || this.pad.drift) this.setDevice("pad");
    for (const p of ["view", "reset", "pause"]) if (this.pad[p] && !was[p]) this.on[p]();
  }

  // The controls right now, for the race.
  // touchSteer: buttons, slide or tilt.
  read(autoGas, touchSteer = "buttons") {
    const P = this.pad, touching = this.device === "touch", mouse = this.device === "mouse", brake = Math.max(this.down("brake") ? 1 : 0, P.brake || 0);
    return {
      steer: clamp((this.down("right") ? 1 : 0) - (this.down("left") ? 1 : 0) + (P.steer || 0) + (mouse ? this.pointer : touching ? (touchSteer === "tilt" ? this.tilt : this.slide) : 0), -1, 1),
      gas: Math.max(this.down("gas") || ((mouse || (touching && autoGas)) && !brake) ? 1 : 0, P.gas || 0), brake,
      drift: this.down("drift") || !!P.drift, nitro: this.down("nitro") || !!P.nitro, back: this.down("back") || !!P.back,
    };
  }
}
