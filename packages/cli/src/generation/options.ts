export const generationUsage = {
  new: 'gef new <project-name> [directory] [--type application|extension|g-os-widget] [--dry-run] [--force]',
  generate: 'gef generate <component|directive|service|pipe> <PascalCaseName> [directory] [--dry-run] [--force]',
} as const;

export type ProjectType = 'application' | 'extension' | 'g-os-widget';

interface GenerationOptions {
  directory: string | undefined;
  projectType: ProjectType | undefined;
  dryRun: boolean;
  force: boolean;
}

export function parseGenerationOptions(
  command: keyof typeof generationUsage,
  args: readonly string[],
): GenerationOptions | { error: string } {
  let directory: string | undefined;
  let projectType: ProjectType | undefined;
  let dryRun = false;
  let force = false;

  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === '--dry-run') {
      if (dryRun) return { error: `Duplicate option: ${arg}` };
      dryRun = true;
    } else if (arg === '--force') {
      if (force) return { error: `Duplicate option: ${arg}` };
      force = true;
    } else if (arg === '--type' && command === 'new') {
      if (projectType !== undefined) return { error: `Duplicate option: ${arg}` };
      const value = args[++index];
      if (value !== 'application' && value !== 'extension' && value !== 'g-os-widget') return { error: '--type expects application, extension or g-os-widget.' };
      projectType = value;
    } else if (arg.startsWith('-') || directory !== undefined) {
      return { error: `Unexpected argument: ${arg}` };
    } else if (arg === '') {
      return { error: 'Output directory must not be empty.' };
    } else {
      directory = arg;
    }
  }
  return { directory, projectType, dryRun, force };
}
