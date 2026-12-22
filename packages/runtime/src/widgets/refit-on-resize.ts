/** The parts of a widget API used to follow the size of an actor. */
export interface ResizeApi {
  connect(object: object, signal: string, callback: () => void): unknown;
  onCleanup(callback: () => void): void;
}

/**
 * Calls `refit` when the actor is shown, and after each change of its size. A size changes while the Shell lays out
 * the stage: a text restyled at that moment would miss its place in the frame, so the call waits for the end of the
 * layout. Several changes in a row give one call.
 */
export function refitOnResize(api: ResizeApi, actor: object, refit: () => void): void {
  let pending: ReturnType<typeof setTimeout> | null = null;
  const later = (): void => {
    pending ??= setTimeout(() => {
      pending = null;
      refit();
    }, 0);
  };
  api.connect(actor, 'notify::width', later);
  api.connect(actor, 'notify::height', later);
  // Shown on the stage: the first moment the text can be measured.
  api.connect(actor, 'notify::mapped', refit);
  api.onCleanup(() => {
    if (pending !== null) clearTimeout(pending);
    pending = null;
  });
}
