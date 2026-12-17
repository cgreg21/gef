import { resolve } from 'node:path';
import { generationUsage, parseGenerationOptions } from '../generation/options.js';
import { executeGenerationPlan } from '../generation/plan.js';
import type { CliIO } from '../index.js';

export async function runGenerate(
  [type, name, ...args]: readonly string[],
  io: Pick<CliIO, 'mkdir' | 'writeFile' | 'fileExists' | 'stdout' | 'stderr'>,
): Promise<number> {
    const suffix = type === 'directive' ? 'Directive' : type === 'service' ? 'Service' : type === 'pipe' ? 'Pipe' : '';
    const supported = type === 'component' || Boolean(suffix);
    const baseName = suffix && name?.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
    if (!supported || !name || !baseName || !/^[A-Z][A-Za-z0-9]*$/.test(baseName)) {
      io.stderr(`Usage: ${generationUsage.generate}`);
      return 2;
    }
    const className = type === 'component' ? name : baseName + suffix;
    const fileName = baseName.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    const options = parseGenerationOptions('generate', args);
    if ('error' in options) {
      io.stderr(options.error);
      return 2;
    }
    const { dryRun, force } = options;
    const directory = resolve(options.directory ?? '.');
    const files: Readonly<Record<string, string>> = type === 'component' ? {
      [`${fileName}/${fileName}.component.ts`]: `import { Component, Input } from 'gnome-extension-framework/runtime';

@Component({
  selector: 'app-${fileName}',
  templateUrl: './${fileName}.component.gtpl',
  imports: [],
})
export class ${className} {
  @Input() title = '${className}';
}
`,
      [`${fileName}/${fileName}.component.gtpl`]: `<StBox>
  <StLabel>{{ title }}</StLabel>
</StBox>
`,
    } : type === 'directive' ? {
      [`${fileName}.directive.ts`]: `import { Directive } from 'gnome-extension-framework/runtime';

@Directive({ selector: '[app${baseName}]' })
export class ${className} {}
`,
    } : type === 'service' ? {
      [`${fileName}.service.ts`]: `export class ${className} {}
`,
    } : {
      [`${fileName}.pipe.ts`]: `import { Pipe } from 'gnome-extension-framework/runtime';

@Pipe({ name: '${baseName[0]!.toLowerCase() + baseName.slice(1)}' })
export class ${className} {
  transform(value: unknown): string {
    return String(value);
  }
}
`,
    };
    try {
      await executeGenerationPlan(io, directory, files, {
        title: `Generation plan for ${type} ${className}`,
        target: 'generated files',
        dryRun,
        force,
      });
    } catch (error) {
      io.stderr(`Unable to generate ${type}: ${error instanceof Error ? error.message : String(error)}`);
      return 2;
    }
    if (!dryRun) io.stdout(`Generated ${type} ${className} in ${directory}`);
    return 0;
}
