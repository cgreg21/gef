import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const source = 'packages/examples/kitchen-sink';
const output = 'dist/examples/kitchen-sink';
const templates = ['template.gtpl', ...readdirSync(join(source, 'demos'))
  .filter((name) => name.endsWith('.gtpl')).sort().map((name) => join('demos', name))];

for (const template of templates) {
  const result = spawnSync(process.execPath, [
    'dist/cli/src/index.js', 'compile', join(source, template),
    join(output, template.replace(/\.gtpl$/, '.js')),
  ], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
