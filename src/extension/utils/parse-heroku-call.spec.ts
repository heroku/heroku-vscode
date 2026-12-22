import assert from 'node:assert';
import { parseHerokuCall } from './parse-heroku-call';

suite('parseHerokuCall', () => {
  test('expands assignments and strips quotes', () => {
    assert.deepEqual(parseHerokuCall('APP="my-app"; B=main; ', 'heroku ps -a $APP --branch ${B}'), [
      'ps',
      '-a',
      'my-app',
      '--branch',
      'main'
    ]);
  });

  test('keeps quoted values with metacharacters as one literal argument', () => {
    assert.deepEqual(parseHerokuCall('', `heroku config:set "A=x; & calc | y" 'B=$(id)'`), [
      'config:set',
      'A=x; & calc | y',
      'B=$(id)'
    ]);
  });

  test('keeps metacharacters inside an expanded variable literal', () => {
    assert.deepEqual(parseHerokuCall('APP="x\\" & calc & \\"y";', 'heroku ps -a $APP'), ['ps', '-a', 'x" & calc & "y']);
  });

  for (const bad of [
    'heroku apps; calc',
    'heroku apps & calc',
    'heroku apps | cat',
    'heroku apps > out',
    'heroku apps $(id)',
    'heroku apps `id`',
    'heroku apps\nid',
    'heroku apps $MISSING',
    'heroku apps "unterminated',
    'rm -rf /',
    'heroku2 apps'
  ]) {
    test(`rejects ${JSON.stringify(bad)}`, () => {
      assert.throws(() => parseHerokuCall('', bad));
    });
  }

  test('rejects non-assignment statements', () => {
    assert.throws(() => parseHerokuCall('calc;', 'heroku apps'));
  });
});
