import assert from 'node:assert/strict';
import test from 'node:test';
import { Game, MOBILE_JOYSTICK_INSET, MOBILE_JOYSTICK_RADIUS, PLAYER_SIZE } from '../src/game.ts';

function createPlayfield(t, { width = 800, height = 600, portrait = false, mobile = false } = {}) {
  const intervals = new Map();
  const timeouts = new Map();
  let nextTimer = 1;
  const previousWindow = globalThis.window;
  globalThis.window = {
    setInterval(callback, delay) {
      const id = nextTimer++;
      intervals.set(id, { callback, delay });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout(callback, delay) {
      const id = nextTimer++;
      timeouts.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
  };

  const game = new Game();
  game.resize(width, height, portrait);
  game.start(mobile);
  t.after(() => {
    game.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  const { callback: spawnAlien } = intervals.values().next().value;
  spawnAlien();
  spawnAlien();
  const [shooter, otherAlien] = game.entities.filter((entity) => entity.kind === 'alien');
  intervals.get(shooter.shootTimer).callback();
  const torpedo = game.entities.find((entity) => entity.kind === 'torpedo');
  game.pressControl(' ');
  const rocket = game.entities.find((entity) => entity.kind === 'rocket');

  return { game, shooter, otherAlien, torpedo, rocket, intervals, timeouts };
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
  assert.equal(game.score, 10);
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
  assert.equal(game.score, 1);
});

test('scoring counts rocket hits in either impact order and counts each destruction once', (t) => {
  const { game, shooter, torpedo, rocket } = createPlayfield(t);
  const secondRocket = game.entities.find((entity) => entity.kind === 'rocket' && entity !== rocket);
  reportImpact(game, shooter, rocket);
  game.step();
  assert.equal(game.score, 10);

  reportImpact(game, secondRocket, torpedo);
  reportImpact(game, torpedo, secondRocket);
  game.step();
  game.step();
  assert.equal(game.score, 11);
});

test('collisions without a player rocket and projectiles leaving the world award no points', (t) => {
  const { game, shooter, otherAlien, rocket, torpedo } = createPlayfield(t);
  reportImpact(game, shooter, otherAlien);
  torpedo.x = -100;
  rocket.x = 1100;
  game.step();
  game.step();

  assert.ok(!game.entities.includes(torpedo));
  assert.ok(!game.entities.includes(rocket));
  assert.equal(game.score, 0);
});

test('the score freezes at defeat, stays visible in results, and resets on the next start', (t) => {
  const { game, shooter, otherAlien, rocket, torpedo, timeouts } = createPlayfield(t);
  reportImpact(game, rocket, torpedo);
  game.step();
  assert.equal(game.score, 1);

  reportImpact(game, shooter, game.player);
  game.step();
  assert.equal(game.phase, 'defeat');

  const remainingRocket = game.entities.find((entity) => entity.kind === 'rocket');
  reportImpact(game, remainingRocket, otherAlien);
  game.step();
  assert.equal(game.score, 1);

  const [resultsTimer] = timeouts.values();
  assert.equal(resultsTimer.delay, 2000);
  resultsTimer.callback();
  assert.equal(game.phase, 'results');
  assert.equal(game.score, 1);
  assert.deepEqual(game.entities, []);

  game.backToIntro();
  assert.equal(game.phase, 'intro');
  game.start();
  assert.equal(game.phase, 'playing');
  assert.equal(game.score, 0);
});

test('portrait controls follow screen directions and use the resized playfield', (t) => {
  const { game, shooter } = createPlayfield(t, { width: 1000, height: 800, portrait: true });
  assert.equal(game.player.y, 341);
  assert.equal(shooter.x, 1050);

  game.pressControl('ArrowUp');
  game.pressControl('ArrowRight');
  game.step();
  assert.equal(game.player.x, 35);
  assert.equal(game.player.y, 346);

  game.resize(900, 650, false);
  game.step();
  assert.equal(game.player.x, 40);
  assert.equal(game.player.y, 341);

  game.player.x = 2000;
  game.player.y = 2000;
  game.step();
  assert.equal(game.player.x, 730);
  assert.equal(game.player.y, 522);
});

test('a viewport scale change drops pending reports even when logical dimensions stay the same', (t) => {
  const { game, shooter, rocket } = createPlayfield(t);
  reportImpact(game, rocket, shooter);

  game.resize(800, 600, false);
  game.step();
  assert.ok(game.entities.includes(shooter));
  assert.ok(game.entities.includes(rocket));
  assert.equal(game.score, 0);
});

test('mobile launch moves the ship ahead of the joystick and follows screen-relative angles', (t) => {
  const { game } = createPlayfield(t, { width: 1000, height: 800, mobile: true });
  const start = { ...game.player };
  assert.equal(MOBILE_JOYSTICK_RADIUS, PLAYER_SIZE.width);
  assert.ok(MOBILE_JOYSTICK_INSET >= MOBILE_JOYSTICK_RADIUS);
  assert.ok(start.x > MOBILE_JOYSTICK_INSET + MOBILE_JOYSTICK_RADIUS);
  assert.equal(start.y, (800 - PLAYER_SIZE.height) / 2);

  game.setJoystick(6, 8);
  game.pressControl('ArrowLeft');
  game.stopMoving();
  game.step();
  assert.equal(game.player.x, start.x + 3);
  assert.equal(game.player.y, start.y + 4);

  game.resize(1000, 800, true);
  game.step();
  assert.equal(game.player.x, start.x - 1);
  assert.equal(game.player.y, start.y + 7);

  game.setJoystick(0, 0);
  game.step();
  assert.equal(game.player.x, start.x - 1);
  assert.equal(game.player.y, start.y + 7);
});

test('joystick press fires immediately and repeats until release', (t) => {
  const { game, intervals } = createPlayfield(t, { mobile: true });
  const existingTimers = new Set(intervals.keys());
  const rockets = () => game.entities.filter((entity) => entity.kind === 'rocket');
  const originalCount = rockets().length;
  const { x, y } = game.player;

  game.startJoystickFire();
  assert.deepEqual(rockets().slice(-2).map(({ x, y }) => [x, y]), [[x + 95, y + 5], [x + 95, y + 85]]);
  assert.equal(rockets().length, originalCount + 2);

  const [fireTimerId] = [...intervals.keys()].filter((id) => !existingTimers.has(id));
  const timer = intervals.get(fireTimerId);
  assert.equal(timer.delay, 240);

  game.startJoystickFire();
  assert.equal(rockets().length, originalCount + 2);
  assert.equal(intervals.size, existingTimers.size + 1);

  timer.callback();
  assert.equal(rockets().length, originalCount + 4);

  game.stopJoystickFire();
  assert.deepEqual(new Set(intervals.keys()), existingTimers);
});

test('defeat and disposal clear joystick input', (t) => {
  const { game, torpedo, intervals, timeouts } = createPlayfield(t, { mobile: true });
  const existingTimers = new Set(intervals.keys());
  game.startJoystickFire();
  game.setJoystick(10, 0);

  const [fireTimerId] = [...intervals.keys()].filter((id) => !existingTimers.has(id));
  reportImpact(game, torpedo, game.player);
  game.step();
  assert.equal(game.phase, 'defeat');
  assert.ok(!intervals.has(fireTimerId));

  game.startJoystickFire();
  assert.ok([...intervals.keys()].every((id) => existingTimers.has(id)));

  const [resultsTimer] = timeouts.values();
  resultsTimer.callback();
  game.backToIntro();
  game.start(true);
  const position = { ...game.player };
  game.step();
  assert.deepEqual(game.player, position);

  game.setJoystick(10, 0);
  game.startJoystickFire();
  game.dispose();
  assert.equal(intervals.size, 0);
  assert.equal(game.phase, 'intro');
});
