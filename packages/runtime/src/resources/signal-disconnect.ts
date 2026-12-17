/** Cleanup that disconnects one signal handler: `scope.add(disconnect(object, object.connect(...)))`. */
export function disconnect(emitter: { disconnect(id: number): void }, id: number): () => void {
  return () => emitter.disconnect(id);
}
