/** Packages the g-os widget of the current directory (see package-gos-widget.mjs). */
export function packageGosWidget(options?: { project?: string; output?: string }): Promise<void>;
/** Zips the staged package for a release, and prints its entry for the `widgets.lock.json` of g-os. */
export function releaseGosWidget(options?: { project?: string }): Promise<{ archive: string; entry: Record<string, { repository: string; version: string; sha256: string }> }>;
/** The tests every g-os widget has in common, for `node --test`. */
export function testGosWidget(project: URL): Promise<void>;
