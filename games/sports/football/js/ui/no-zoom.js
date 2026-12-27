// Keeps phones from zooming in on fast taps or a pinch: quick taps are part of playing. The stylesheet's touch-action
// does it in most browsers, but iPhones still zoom on a double tap, so the second tap's own action is stopped here
// and its click is sent by hand.
export function stopZoom() {
  let last = null, from = null, many = false;
  const typing = (el) => el?.closest?.("input, textarea, select, [contenteditable]");
  addEventListener("touchstart", (e) => { const t = e.touches[0]; if (e.touches.length === 1) many = false; else many = true; from = { x: t.clientX, y: t.clientY }; }, { capture: true, passive: true });
  document.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0], now = { x: t.clientX, y: t.clientY, at: e.timeStamp }, moved = !from || Math.hypot(now.x - from.x, now.y - from.y) > 12;
    const twice = last && now.at - last.at < 400 && Math.hypot(now.x - last.x, now.y - last.y) < 60;
    last = now;
    if (!twice || !e.cancelable || e.defaultPrevented || typing(e.target)) return;
    e.preventDefault();
    if (!moved && !many) e.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: now.x, clientY: now.y }));
  }, { passive: false });
  document.addEventListener("dblclick", (e) => { if (!typing(e.target)) e.preventDefault(); });
  for (const t of ["gesturestart", "gesturechange"]) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });   // iPhone pinches
}
