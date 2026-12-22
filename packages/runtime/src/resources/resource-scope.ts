import { disconnect, type SignalEmitter } from './signal-disconnect.js';

/**
 * Owns cleanup callbacks for resources created by one runtime object.
 *
 * Cleanup runs once, in reverse registration order. Disposing continues after
 * an individual cleanup fails, then rethrows the first error.
 */
export class ResourceScope {
  readonly #cleanups: Array<() => void> = [];
  #disposed = false;

  get disposed(): boolean {
    return this.#disposed;
  }

  add(cleanup: () => void): void {
    if (this.#disposed) {
      cleanup();
      return;
    }

    this.#cleanups.push(cleanup);
  }

  /**
   * Listens to a signal until the scope is disposed, or until the returned function is called. Nothing is
   * disconnected from an actor that was destroyed meanwhile: its handlers are already gone.
   */
  connect(emitter: SignalEmitter, signal: string, callback: (...args: any[]) => unknown): () => void {
    const cleanup = disconnect(emitter, emitter.connect(signal, callback));
    this.add(cleanup);
    return cleanup;
  }

  dispose(): void {
    if (this.#disposed) return;

    this.#disposed = true;
    let firstError: unknown;
    let hasError = false;

    for (let index = this.#cleanups.length - 1; index >= 0; index -= 1) {
      try {
        this.#cleanups[index]?.();
      } catch (error) {
        if (!hasError) {
          firstError = error;
          hasError = true;
        }
      }
    }

    this.#cleanups.length = 0;
    if (hasError) throw firstError;
  }
}
