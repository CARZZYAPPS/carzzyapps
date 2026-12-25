// Keyboard, mouse, gamepad and touch input (touch.js fills in this.touch). Produces the engine's input contract each frame:
// { mx, mz, sprint, pressed:Set, held:Set, screenRight }

const KEYMAP = {
  Space: "action", Enter: "snap",
  Digit1: "p1", Digit2: "p2", Digit3: "p3", Digit4: "p4", Digit5: "p5",
  Numpad1: "p1", Numpad2: "p2", Numpad3: "p3", Numpad4: "p4", Numpad5: "p5",
  KeyQ: "jukeL", KeyE: "jukeR", KeyR: "spin", KeyF: "stiff", KeyX: "giveup", KeyG: "pump",
  Tab: "switch", KeyC: "cycle", KeyZ: "cycleBack", KeyO: "onside", KeyB: "block", KeyN: "audible",
  KeyT: "timeout", KeyP: "pause", Escape: "pause", KeyV: "camera", KeyH: "help", KeyY: "replay",
};
const MOVE = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const DIR_ACTION = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right" };

export class Input {
  constructor() {
    this.down = new Set();
    this.pressedQ = new Set();
    this.enabled = true;
    this.listeners = [];
    this.lastPad = null;
    this.padPrev = [];
    this.usingPad = false;
    // touch: the stick's direction, sprint, and the buttons held down
    this.touch = { x: 0, y: 0, sprint: false, held: new Set() };
    this.setTouchMode(typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
    // show the touch controls to whoever is using a touch screen right now
    window.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") { this.usingPad = false; this.setTouchMode(true); } else if (e.pointerType === "mouse") this.setTouchMode(false);
    }, true);
    this.onKey = (e) => {
      if (!this.enabled) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (KEYMAP[e.code] || MOVE[e.code]) this.setTouchMode(false);
      const code = e.code;
      if (code === "Tab" || code === "Space" || code.startsWith("Arrow")) e.preventDefault();
      if (!this.down.has(code)) {
        const a = KEYMAP[code];
        if (a) this.pressedQ.add(a);
        if (DIR_ACTION[code]) this.pressedQ.add(DIR_ACTION[code]);
        for (const fn of this.listeners) fn(code, e);
      }
      this.down.add(code);
      this.usingPad = false;
    };
    this.onKeyUp = (e) => { this.down.delete(e.code); };
    this.onBlur = () => { this.down.clear(); if (this.mouse) this.mouse.down = false; };
    // mouse on the field: left button runs toward the pointer (click a player
    // to take him over), right button is the same as SPACE
    this.mouse = { sx: 0, sy: 0, down: false, clicked: false, inside: false };
    const gl = document.getElementById("gl");
    if (gl) {
      gl.addEventListener("pointerdown", (e) => {
        if (!this.enabled || e.pointerType === "touch") return;
        this.mouse.sx = e.clientX; this.mouse.sy = e.clientY; this.mouse.inside = true;
        if (e.button === 0) { this.mouse.down = true; this.mouse.clicked = true; }
        else if (e.button === 2) this.pressedQ.add("action");
        this.usingPad = false;
      });
      gl.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; this.mouse.sx = e.clientX; this.mouse.sy = e.clientY; this.mouse.inside = true; });
      gl.addEventListener("contextmenu", (e) => e.preventDefault());
    }
    this.onMouseUp = (e) => { if (e.button === 0) this.mouse.down = false; };
    window.addEventListener("pointerup", this.onMouseUp);
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  setTouchMode(on) {
    this.touchMode = on;
    document.documentElement.classList.toggle("gp-touch", on);
  }

  fieldRect() { return document.getElementById("gl").getBoundingClientRect(); }

  onKeyDown(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; }

  // ctx: { basis: {fwd, right} from camera, passMode: bool }
  poll(ctx) {
    let ix = 0, iy = 0;
    for (const k of this.down) { const v = MOVE[k]; if (v) { ix += v[0]; iy += v[1]; } }
    const pressed = new Set(this.pressedQ);
    this.pressedQ.clear();
    const held = new Set();
    for (const k of this.down) { const a = KEYMAP[k]; if (a) held.add(a); }
    let sprint = this.down.has("ShiftLeft") || this.down.has("ShiftRight");
    const T = this.touch;
    ix += T.x; iy += T.y;
    for (const a of T.held) held.add(a);
    if (T.sprint) sprint = true;
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && [...pads].find((p) => p && p.connected);
    if (gp) {
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const dz = 0.22;
      if (Math.hypot(ax, ay) > dz) { ix += ax; iy -= ay; this.usingPad = true; this.setTouchMode(false); }
      const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      if (gp.buttons.some((b) => b.pressed)) this.setTouchMode(false);
      const prev = this.padPrev;
      const edge = (i) => btn(i) && !prev[i];
      const map = ctx?.passMode
        ? { 0: "p1", 1: "p2", 2: "p3", 3: "p4", 5: "p5" }
        : { 0: "action", 1: "spin", 2: "giveup", 3: "stiff", 5: "switch" };
      for (const [i, a] of Object.entries(map)) { if (edge(+i)) pressed.add(a); if (btn(+i)) held.add(a); }
      if (edge(4)) pressed.add(ctx?.passMode ? "giveup" : "cycle");
      // L3: pump fake while passing
      if (edge(10) && ctx?.passMode) pressed.add("pump");
      if (btn(7) || btn(6)) sprint = true;
      if (edge(9)) pressed.add("pause");
      if (edge(8)) pressed.add("timeout");
      if (edge(12)) pressed.add("up");
      if (edge(13)) pressed.add("down");
      if (edge(14)) pressed.add("left");
      if (edge(15)) pressed.add("right");
      // right stick flicks = jukes
      const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
      const flick = Math.hypot(rx, ry) > 0.75;
      if (flick && !this.flicked) {
        if (Math.abs(rx) > Math.abs(ry)) pressed.add(rx > 0 ? "jukeR" : "jukeL");
        else pressed.add(ry > 0 ? "giveup" : "stiff");
      }
      this.flicked = flick;
      this.padPrev = gp.buttons.map((b) => b.pressed);
      if (pressed.size && !this.touchMode) this.usingPad = true;
    }
    const l = Math.hypot(ix, iy);
    if (l > 1) { ix /= l; iy /= l; }
    const B = ctx?.basis || { fwd: { x: 0, z: 1 }, right: { x: -1, z: 0 } };
    let mx = B.right.x * ix + B.fwd.x * iy;
    let mz = B.right.z * ix + B.fwd.z * iy;
    // The camera turns around when your defense takes the ball away. Forward follows it, but if
    // you're holding back or sideways while it turns, your player keeps going the way he was.
    const H = this.hold;
    if (ctx?.turning && l > 0.2 && iy < 0.3 * Math.min(1, l)) {
      const a = Math.atan2(ix, iy);
      const turned = H ? Math.abs(Math.atan2(Math.sin(a - H.a), Math.cos(a - H.a))) : 9;
      if (turned > 0.35) this.hold = { a, B };
      const K = this.hold.B;
      mx = K.right.x * ix + K.fwd.x * iy;
      mz = K.right.z * ix + K.fwd.z * iy;
    } else this.hold = null;
    // mouse: screen position; main.js turns it into a spot on the field
    const M = this.mouse;
    const mouse = M && (M.down || M.clicked) ? { sx: M.sx, sy: M.sy, held: M.down, clicked: M.clicked } : null;
    if (M) M.clicked = false;
    return { mx, mz, sprint, pressed, held, screenRight: B.right, raw: { x: ix, y: iy }, mouse };
  }

  clear() { this.down.clear(); this.pressedQ.clear(); if (this.mouse) { this.mouse.down = false; this.mouse.clicked = false; } }
}
