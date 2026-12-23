import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from '../src/game.ts';

function createPlayfield(t) {
  const intervals = new Map();
  let nextTimer = 1;
  const previousWindow = globalThis.window;
  globalThis.window = {
    setInterval(callback) {
      const id = nextTimer++;
      intervals.set(id, callback);
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout() {
      return nextTimer++;
    },
    clearTimeout() {},
  };

  const game = new Game();
  game.start();
  t.after(() => {
    game.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  const spawnAlien = intervals.values().next().value;
  spawnAlien();
  spawnAlien();
  const [shooter, otherAlien] = game.entities.filter((entity) => entity.kind === 'alien');
  intervals.get(shooter.shootTimer)();
  const torpedo = game.entities.find((entity) => entity.kind === 'torpedo');
  game.pressControl(' ');
  const rocket = game.entities.find((entity) => entity.kind === 'rocket');

  return { game, shooter, otherAlien, torpedo, rocket };
}

function reportImpact(game, source, target) {
  game.reportImpact(target.id, [String(source.id)]);
}

for (const sourceIsMissile of [true, false]) {
  const direction = sourceIsMissile ? 'missile as source' : 'ship as source';

  test(`alien torpedo passes both alien ships with the ${direction}`, (t) => {
    const { game, shooter, otherAlien, torpedo } = createPlayfield(t);

    for (const alien of [shooter, otherAlien]) {
      const [source, target] = sourceIsMissile ? [torpedo, alien] : [alien, torpedo];
      reportImpact(game, source, target);
    }
    game.step();

    assert.ok(game.entities.includes(shooter));
    assert.ok(game.entities.includes(otherAlien));
    assert.ok(game.entities.includes(torpedo));
    assert.ok(!game.entities.some((entity) => entity.kind === 'explosion'));
  });

  test(`player rocket passes the player with the ${direction}`, (t) => {
    const { game, rocket } = createPlayfield(t);
    const [source, target] = sourceIsMissile ? [rocket, game.player] : [game.player, rocket];

    reportImpact(game, source, target);
    game.step();

    assert.equal(game.phase, 'playing');
    assert.ok(game.entities.includes(game.player));
    assert.ok(game.entities.includes(rocket));
  });
}

test('a rocket destroys an alien when the player is also reported as a target', (t) => {
  const { game, shooter, rocket } = createPlayfield(t);

  reportImpact(game, rocket, game.player);
  reportImpact(game, rocket, shooter);
  game.step();

  assert.ok(game.entities.includes(game.player));
  assert.ok(!game.entities.includes(shooter));
  assert.ok(!game.entities.includes(rocket));
  assert.ok(game.entities.some((entity) => entity.kind === 'explosion'));
});

test('an alien torpedo can hit the player', (t) => {
  const { game, shooter, torpedo } = createPlayfield(t);

  reportImpact(game, torpedo, game.player);
  game.step();

  assert.equal(game.phase, 'defeat');
  assert.ok(game.entities.includes(shooter));
  assert.ok(!game.entities.includes(game.player));
  assert.ok(!game.entities.includes(torpedo));
});

test('a torpedo and rocket can collide when an alien is also reported as a target', (t) => {
  const { game, shooter, torpedo, rocket } = createPlayfield(t);

  reportImpact(game, torpedo, shooter);
  reportImpact(game, torpedo, rocket);
  game.step();

  assert.ok(game.entities.includes(shooter));
  assert.ok(!game.entities.includes(torpedo));
  assert.ok(!game.entities.includes(rocket));
});
