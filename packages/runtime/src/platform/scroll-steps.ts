/**
 * How far a wheel or two fingers scrolled, in steps of a wheel: negative upwards and to the left, 0 when the fingers are
 * lifted, null for an event to ignore. `hand` follows the movement of the hand instead of the content, for a level that goes up with it.
 */
export function scrollSteps(event: any, Clutter: any, hand = false): number | null {
  // A step of the wheel comes twice, once in this form.
  if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED) return null;
  const { UP, DOWN, LEFT, RIGHT, SMOOTH } = Clutter.ScrollDirection;
  const direction = event.get_scroll_direction();
  let steps = 0;
  if (direction === UP || direction === LEFT) steps = -1;
  else if (direction === DOWN || direction === RIGHT) steps = 1;
  else if (direction === SMOOTH) {
    const [x, y] = event.get_scroll_delta();
    steps = Math.abs(y) >= Math.abs(x) ? y : x;
  }
  return hand && event.get_scroll_flags() & Clutter.ScrollFlags.INVERTED ? -steps : steps;
}
