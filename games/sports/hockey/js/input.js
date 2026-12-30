// Keyboard, mouse, gamepad and touch input (touch.js fills in this.touch). The mouse steers toward the pointer until a
// movement key is pressed, and moving the mouse takes over again. Each frame it becomes what the engine takes:
// { mx, mz, sprint, pressed: Set, held: Set, mouse, aim }, with the actions shoot, pass, check, dekeL, dekeR (left and
// right), deke (whichever way he's steering, for one button), saucer (a pass over sticks), cancel (a pass being held), change, pull and goalie (in and out of the net). In net, holding sprint is
// also held "fly" (the butterfly). A second shoot press right after the first
// also adds slap.
const KEYS = {
  Space: "shoot", KeyR: "pass", KeyT: "saucer", KeyF: "check", KeyQ: "dekeL", KeyE: "dekeR", KeyC: "change", KeyG: "pull", KeyX: "goalie",
  KeyJ: "shoot", KeyK: "pass", KeyL: "check", KeyI: "deke", KeyO: "saucer",
};
const MOVE = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const MOUSE = { 0: "shoot", 2: "pass", 1: "check" };
// gamepad buttons (standard layout)
const PAD = { 0: "pass", 1: "check", 2: "shoot", 3: "saucer", 4: "dekeL", 5: "dekeR", 7: "shoot", 8: "change", 11: "goalie", 12: "pull" };
const DOUBLE = 280;   // ms between the two presses of a slap shot
const PAD_MENU = { 0: "Enter", 1: "Escape", 9: "Escape", 12: "ArrowUp", 13: "ArrowDown", 14: "ArrowLeft", 15: "ArrowRight" };

export class Input {
  constructor(canvas) {
    this.down = new Set(); this.queue = new Set(); this.listeners = [];
    this.padPrev = []; this.usingPad = false; this.shotAt = -1e9;
    this.touch = { x: 0, y: 0, sprint: false, held: new Set() };
    this.mouse = new Set();
    this.menu = true;             // nobody's playing: the keys belong to the page
    this.mouseSteer = true;       // the setting
    this.steer = "mouse";         // what steers right now: the mouse, or the keys
    this.cursor = null; this.nudge = 0; this.movedAt = 0;
    // moving the mouse takes over from the keys, but a bump of the desk doesn't
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      this.cursor = { x: e.clientX, y: e.clientY };
      const now = performance.now();
      if (now - this.movedAt > 400) this.nudge = 0;
      this.movedAt = now;
      if ([...this.down].some((k) => MOVE[k])) { this.nudge = 0; return; }
      this.nudge += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.nudge > 60) { this.steer = "mouse"; this.usingPad = false; this.setTouchMode(false); }
    });
    this.setTouchMode(matchMedia("(pointer: coarse)").matches);
    // show the touch controls to whoever is using a touch screen right now
    addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") { this.usingPad = false; this.setTouchMode(true); } else if (e.pointerType === "mouse") this.setTouchMode(false);
    }, true);
    addEventListener("keydown", (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName || "") || e.metaKey) return;
      // Alt cancels a pass, and Ctrl with a right click is a saucer pass, so he still has to skate while they're down
      const playing = !this.menu, alt = e.key === "Alt";
      if (alt && playing) { e.preventDefault(); if (!e.repeat) this.press("cancel"); return; }
      if (e.ctrlKey || e.altKey) { if (!playing || !MOVE[e.code]) return; e.preventDefault(); }
      if (KEYS[e.code] || MOVE[e.code]) this.setTouchMode(false);
      if (MOVE[e.code]) this.steer = "keys";
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (!this.down.has(e.code)) {
        if (KEYS[e.code]) this.press(KEYS[e.code]);
        for (const fn of this.listeners) fn(e.code);
      }
      this.down.add(e.code);
      this.usingPad = false;
    });
    addEventListener("keyup", (e) => { this.down.delete(e.code); if (e.key === "Alt" && !this.menu) e.preventDefault(); });
    // Ctrl and W together would close the page in the middle of a game
    addEventListener("beforeunload", (e) => { if (!this.menu && this.ctrl) e.preventDefault(); });
    for (const t of ["keydown", "keyup"]) addEventListener(t, (e) => { this.ctrl = e.ctrlKey; }, true);
    addEventListener("blur", () => this.clear());
    // mouse on the ice: left shoots, right passes, the wheel button checks
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || !MOUSE[e.button]) return;
      e.preventDefault();
      // on a Mac, Ctrl and a click is a right click
      const act = MOUSE[e.button];
      if (e.ctrlKey && (act === "pass" || (act === "shoot" && /Mac/.test(navigator.platform)))) { this.press("saucer"); this.mouse.add("saucer"); this.flipBy = e.button; }
      else { this.press(act); this.mouse.add(act); }
      this.usingPad = false;
    });
    addEventListener("pointerup", (e) => { if (e.pointerType !== "touch") { this.mouse.delete(MOUSE[e.button]); if (e.button === this.flipBy) this.mouse.delete("saucer"); } });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  // what the player is using: "touch", "pad", "mouse" or "keys"
  get device() { return this.touchMode ? "touch" : this.usingPad ? "pad" : this.mouseSteer && this.steer === "mouse" ? "mouse" : "keys"; }
  setTouchMode(on) { this.touchMode = on; document.documentElement.classList.toggle("gp-touch", on); }
  press(act, to = this.queue) {
    to.add(act);
    if (act !== "shoot") return;
    const now = performance.now(), twice = now - this.shotAt < DOUBLE;
    if (twice) to.add("slap");
    this.shotAt = twice ? -1e9 : now;
  }
  onKey(fn) { this.listeners.push(fn); }
  clear() { this.down.clear(); this.ctrl = false; this.queue.clear(); this.mouse.clear(); }

  // basis: the camera's directions on the ice ({ fx, fz, rx, rz }), so up on the stick is away from the camera.
  // menu: a gamepad's buttons work the menus instead. toward(x, y): how to steer to that point of the screen.
  poll(basis, menu, toward) {
    let ix = 0, iy = 0, sprint = this.down.has("ShiftLeft") || this.down.has("ShiftRight");
    const pressed = new Set(this.queue), held = new Set([...this.mouse, ...this.touch.held]);
    this.queue.clear(); this.menu = menu;
    for (const k of this.down) { const v = MOVE[k]; if (v) { ix += v[0]; iy += v[1]; } if (KEYS[k]) held.add(KEYS[k]); }
    if (sprint) held.add("fly");      // from the Shift key, not the edge of the touch stick
    ix += this.touch.x; iy += this.touch.y; sprint ||= this.touch.sprint;
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected);
    if (pad) {
      const on = (i) => !!pad.buttons[i]?.pressed, [ax = 0, ay = 0] = pad.axes;
      if (Math.hypot(ax, ay) > 0.22) { ix += ax; iy -= ay; this.usingPad = true; }
      if (pad.buttons.some((b) => b.pressed)) { this.usingPad = true; this.setTouchMode(false); }
      const edge = pad.buttons.map((b, i) => b.pressed && !this.padPrev[i]);
      if (menu) { for (const i in PAD_MENU) if (edge[i]) for (const fn of this.listeners) fn(PAD_MENU[i]); }
      else {
        for (const i in PAD) { if (edge[i]) this.press(PAD[i], pressed); if (on(+i)) held.add(PAD[i]); }
        if (edge[9]) for (const fn of this.listeners) fn("Escape");
        if (edge[10]) for (const fn of this.listeners) fn("KeyV");
        if (on(6)) { sprint = true; held.add("fly"); }
      }
      this.padPrev = pad.buttons.map((b) => b.pressed);
    }
    const l = Math.hypot(ix, iy);
    if (!menu && l < 0.05 && this.cursor && this.device === "mouse") {
      const m = toward?.(this.cursor.x, this.cursor.y);
      if (m) return { ...m, sprint: sprint || m.sprint, mouse: true, pressed, held };
    }
    if (l > 1) { ix /= l; iy /= l; }
    return { mx: basis.rx * ix + basis.fx * iy, mz: basis.rz * ix + basis.fz * iy, sprint, pressed, held };
  }
}
