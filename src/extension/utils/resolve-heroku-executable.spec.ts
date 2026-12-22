import assert from 'node:assert';
import { resolveHerokuExecutable } from './resolve-heroku-executable';

suite('resolveHerokuExecutable', () => {
  test('uses heroku from PATH on POSIX', () => {
    assert.deepEqual(resolveHerokuExecutable('linux', '/usr/bin', () => false), { file: 'heroku', prefixArgs: [] });
    assert.deepEqual(resolveHerokuExecutable('darwin', '/usr/bin', () => false), { file: 'heroku', prefixArgs: [] });
  });

  test('prefers heroku.exe on Windows', () => {
    const exe = 'C:\\heroku\\bin\\heroku.exe';
    assert.deepEqual(resolveHerokuExecutable('win32', 'C:\\x;C:\\heroku\\bin', (p) => p === exe), {
      file: exe,
      prefixArgs: []
    });
  });

  test('falls back to bundled node and bin/run, never a .cmd or shell', () => {
    const present = new Set([
      'C:\\heroku\\bin\\heroku.cmd',
      'C:\\heroku\\client\\bin\\node.exe',
      'C:\\heroku\\bin\\run'
    ]);
    const result = resolveHerokuExecutable('win32', 'C:\\heroku\\bin', (p) => present.has(p));
    assert.deepEqual(result, { file: 'C:\\heroku\\client\\bin\\node.exe', prefixArgs: ['C:\\heroku\\bin\\run'] });
  });

  test('throws when the CLI cannot be found on Windows', () => {
    assert.throws(() => resolveHerokuExecutable('win32', 'C:\\x', () => false));
  });
});
