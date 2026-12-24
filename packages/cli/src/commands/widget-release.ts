import type { CliIO } from '../index.js';

/** `gef widget-release`: the archive of a g-os widget, from the package that `gef package` staged. */
export async function runWidgetRelease(io: Pick<CliIO, 'stderr'>): Promise<number> {
  const { releaseGosWidget } = await import('../../../../scripts/package-gos-widget.mjs');
  try {
    await releaseGosWidget();
    return 0;
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
