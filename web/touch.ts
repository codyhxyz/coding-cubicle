/** On a phone or tablet. */
export const fingers = matchMedia("(pointer: coarse)").matches;

/** Further than this and it was a drag, in pixels. */
const TAP = 10;

/** Fingers instead of a mouse: drag to look, tap to go. */
export function touch(canvas: HTMLCanvasElement, on: { down: () => void; drag: (dx: number, dy: number) => void; tap: (x: number, y: number) => void }) {
  let finger: { id: number; x: number; y: number; travelled: number } | null = null;
  canvas.addEventListener("pointerdown", ({ pointerId, clientX, clientY }) => {
    if (finger) return;
    finger = { id: pointerId, x: clientX, y: clientY, travelled: 0 };
    on.down();
  });
  canvas.addEventListener("pointermove", ({ pointerId, clientX, clientY }) => {
    if (finger?.id !== pointerId) return;
    const [dx, dy] = [clientX - finger.x, clientY - finger.y];
    Object.assign(finger, { x: clientX, y: clientY, travelled: finger.travelled + Math.hypot(dx, dy) });
    if (finger.travelled > TAP) on.drag(dx, dy);
  });
  canvas.addEventListener("pointerup", ({ pointerId, clientX, clientY }) => {
    if (finger?.id !== pointerId) return;
    if (finger.travelled <= TAP) on.tap(clientX, clientY);
    finger = null;
  });
  canvas.addEventListener("pointercancel", ({ pointerId }) => {
    if (finger?.id === pointerId) finger = null;
  });
}
