import fs from 'node:fs';
import path from 'node:path';

export type HerokuExecutable = { file: string; prefixArgs: string[] };

/**
 * Resolves what to spawn (without a shell) to run the Heroku CLI.
 *
 * POSIX: `heroku` is resolved from PATH by spawn.
 * Windows: Node refuses to spawn `.cmd` files without a shell (CVE-2024-27980)
 * so we locate `heroku.exe`, or the bundled node + `bin/run` of the CLI install.
 *
 * @param platform The platform to resolve for (injectable for tests)
 * @param pathEnv The PATH value to search (injectable for tests)
 * @param exists File existence check (injectable for tests)
 * @returns The file to spawn and any args that must precede the CLI args
 */
export function resolveHerokuExecutable(
  platform: NodeJS.Platform = process.platform,
  pathEnv: string = process.env.PATH ?? process.env.Path ?? '',
  exists: (p: string) => boolean = fs.existsSync
): HerokuExecutable {
  if (platform !== 'win32') {
    return { file: 'heroku', prefixArgs: [] };
  }
  for (const dir of pathEnv.split(';').filter(Boolean)) {
    const exe = path.win32.join(dir, 'heroku.exe');
    if (exists(exe)) {
      return { file: exe, prefixArgs: [] };
    }
    // Official installer layout: <root>\bin\heroku.cmd, <root>\client\bin\node.exe, <root>\bin\run
    if (exists(path.win32.join(dir, 'heroku.cmd'))) {
      const root = path.win32.dirname(dir);
      const node = path.win32.join(root, 'client', 'bin', 'node.exe');
      const run = path.win32.join(root, 'bin', 'run');
      if (exists(node) && exists(run)) {
        return { file: node, prefixArgs: [run] };
      }
    }
  }
  throw new Error('Unable to locate the Heroku CLI executable on PATH.');
}
