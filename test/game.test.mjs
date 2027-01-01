import assert from 'node:assert/strict';
import test from 'node:test';
import { ALIEN_SIZE, ASTEROID_CRACK_HITS, ASTEROID_SIZE, Game, MOBILE_JOYSTICK_INSET, MOBILE_JOYSTICK_RADIUS, PLAYER_SHIELD_RADIUS, PLAYER_SIZE } from '../src/game.ts';

function createGame(t, { width = 800, height = 600, portrait = false, mobile = false, scale = 1 } = {}) {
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
  game.resize(width, height, portrait, scale);
  game.start(mobile);
  t.after(() => {
    game.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  function runTimeout(id) {
    const timer = timeouts.get(id);
    assert.ok(timer, 'expected a scheduled timeout');
    timeouts.delete(id);
    timer.callback();
    return timer.delay;
  }

  function roundTimeouts() {
    const shots = new Set(game.entities.filter((entity) => entity.kind === 'alien').map((alien) => alien.shootTimer));
    return [...timeouts.entries()].filter(([id]) => !shots.has(id));
  }

  function runNextTimeout() {
    const [next] = roundTimeouts();
    assert.ok(next, 'expected a scheduled round timeout');
    return runTimeout(next[0]);
  }

  return { game, intervals, timeouts, roundTimeouts, runTimeout, runNextTimeout };
}

function advanceGame(game, duration, startTime = 0) {
  for (let elapsed = 0; elapsed < duration; elapsed += 50) {
    const frameDuration = Math.min(duration - elapsed, 50);
    game.step(undefined, startTime + elapsed + frameDuration, frameDuration);
  }
}

function createPlayfield(t, options) {
  const timers = createGame(t, options);
  const { game, runNextTimeout } = timers;
  runNextTimeout();
  advanceGame(game, 700);
  runNextTimeout();
  const [shooter, otherAlien] = game.entities.filter((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ ...timers, shooter });
  game.pressControl(' ');
  const rocket = game.entities.find((entity) => entity.kind === 'rocket');

  return { ...timers, shooter, otherAlien, torpedo, rocket };
}

function fireTorpedo({ game, shooter, runTimeout }) {
  runTimeout(shooter.shootTimer);
  return game.entities.at(-1);
}

function reportImpact(game, source, target) {
  game.reportImpact(target.id, [String(source.id)]);
}

function hitPlayer(playfield, now) {
  const { game } = playfield;
  reportImpact(game, fireTorpedo(playfield), game.player);
  game.step(undefined, now);
}

function loseAllLives(playfield) {
  for (const now of [0, 5000, 10000]) hitPlayer(playfield, now);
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

test('a destroyed ship costs one life and its replacement flies in from the player edge', (t) => {
  const { game, shooter, torpedo } = createPlayfield(t, { mobile: true, portrait: true });
  const original = game.player;
  const { x: startX, y: startY } = original;
  original.x += 120;
  original.y += 30;
  assert.equal(game.lives, 3);

  reportImpact(game, torpedo, original);
  reportImpact(game, original, torpedo);
  game.step(undefined, 0);

  assert.equal(game.phase, 'playing');
  assert.equal(game.lives, 2);
  assert.notEqual(game.player.id, original.id);
  assert.ok(game.entities.includes(game.player));
  assert.ok(game.entities.includes(shooter));
  assert.ok(!game.entities.includes(original));
  assert.ok(!game.entities.includes(torpedo));
  assert.equal(game.entities.filter((entity) => entity.kind === 'explosion').length, 1);

  const edgeX = game.player.x;
  assert.ok(edgeX + PLAYER_SIZE.width <= 0);
  assert.equal(game.player.y, startY);
  game.step(undefined, 300);
  assert.ok(game.player.x > edgeX && game.player.x < startX);
  game.step(undefined, 600);
  assert.equal(game.player.x, startX);
});

test('the replacement blinks and ignores impacts for five seconds', (t) => {
  const playfield = createPlayfield(t);
  const { game, shooter } = playfield;
  hitPlayer(playfield, 0);
  const replacement = game.player;
  const torpedo = fireTorpedo(playfield);

  assert.equal(game.playerAlpha, 1);
  reportImpact(game, torpedo, replacement);
  reportImpact(game, replacement, shooter);
  game.step(undefined, 200);
  assert.equal(game.playerAlpha, 0.5);
  assert.equal(game.lives, 2);
  assert.ok(game.entities.includes(torpedo));
  assert.ok(game.entities.includes(shooter));

  game.step(undefined, 400);
  assert.equal(game.playerAlpha, 1);
  reportImpact(game, replacement, torpedo);
  game.step(undefined, 4999);
  assert.equal(game.playerAlpha, 1);
  assert.equal(game.lives, 2);
  assert.ok(game.entities.includes(torpedo));
  assert.equal(game.entities.filter((entity) => entity.kind === 'explosion').length, 1);

  reportImpact(game, replacement, torpedo);
  game.step(undefined, 5000);
  assert.equal(game.lives, 1);
  assert.equal(game.playerAlpha, 1);
  assert.notEqual(game.player.id, replacement.id);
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

test('the score carries over between lives, freezes at final defeat, and resets on the next start', (t) => {
  const playfield = createPlayfield(t);
  const { game, otherAlien, rocket, torpedo, runNextTimeout } = playfield;
  reportImpact(game, rocket, torpedo);
  game.step(undefined, 0);
  assert.equal(game.score, 1);

  hitPlayer(playfield, 0);
  assert.equal(game.score, 1);
  assert.equal(game.lives, 2);
  assert.equal(game.phase, 'playing');
  hitPlayer(playfield, 5000);
  assert.equal(game.score, 1);
  assert.equal(game.lives, 1);
  assert.equal(game.phase, 'playing');
  hitPlayer(playfield, 10000);
  assert.equal(game.lives, 0);
  assert.equal(game.phase, 'defeat');

  const remainingRocket = game.entities.find((entity) => entity.kind === 'rocket');
  reportImpact(game, remainingRocket, otherAlien);
  game.step();
  assert.equal(game.score, 1);

  assert.equal(runNextTimeout(), 2000);
  assert.equal(game.phase, 'results');
  assert.equal(game.score, 1);
  assert.deepEqual(game.entities, []);

  game.backToIntro();
  assert.equal(game.phase, 'intro');
  game.start();
  assert.equal(game.phase, 'playing');
  assert.equal(game.score, 0);
  assert.equal(game.lives, 3);
  assert.equal(game.playerAlpha, 1);
});

test('portrait controls follow screen directions and use the resized playfield', (t) => {
  const { game, otherAlien } = createPlayfield(t, { width: 1000, height: 800, portrait: true });
  assert.equal(game.player.y, 341);
  assert.equal(otherAlien.x, 1050);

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

test('final defeat and disposal clear joystick input', (t) => {
  const playfield = createPlayfield(t, { mobile: true });
  const { game, intervals, runNextTimeout } = playfield;
  const existingTimers = new Set(intervals.keys());
  game.startJoystickFire();
  game.setJoystick(10, 0);

  const [fireTimerId] = [...intervals.keys()].filter((id) => !existingTimers.has(id));
  loseAllLives(playfield);
  assert.equal(game.phase, 'defeat');
  assert.ok(!intervals.has(fireTimerId));

  game.startJoystickFire();
  assert.ok([...intervals.keys()].every((id) => existingTimers.has(id)));

  runNextTimeout();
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

for (const { scale, minimumDelay } of [{ scale: 1, minimumDelay: 667 }, { scale: 0.5, minimumDelay: 700 }]) {
  test(`alien spawning ramps to the entry clearance time at scale ${scale}`, (t) => {
    const { game, roundTimeouts, runNextTimeout } = createGame(t, { scale });

    for (let delay = 2000; delay >= minimumDelay; delay -= 20) {
      advanceGame(game, delay);
      assert.equal(runNextTimeout(), delay);
      assert.equal(roundTimeouts().length, 1);
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const entering = game.entities.findLast((entity) => entity.kind === 'alien');
      advanceGame(game, minimumDelay);
      const edgeGap = (800 - (entering.x + 140)) * scale;
      assert.ok(edgeGap >= 10 && edgeGap < 11);
      assert.equal(runNextTimeout(), minimumDelay);
      const next = game.entities.at(-1);
      assert.notEqual(next, entering);
      assert.equal(next.kind, 'alien');
      assert.equal(next.x, 850);
    }
  });
}

test('an alien waits for physical entry clearance when animation steps run late', (t) => {
  const { game, runNextTimeout } = createGame(t);
  assert.equal(runNextTimeout(), 2000);
  const first = game.entities.at(-1);

  game.step(undefined, undefined, 1980);
  assert.equal(first.x, 835);
  assert.equal(runNextTimeout(), 1980);
  assert.equal(game.entities.at(-1), first);

  advanceGame(game, 600);
  assert.equal(runNextTimeout(), 617);
  assert.equal(game.entities.at(-1), first);

  advanceGame(game, 17);
  assert.equal(runNextTimeout(), 17);
  assert.equal(game.entities.at(-1).kind, 'alien');
  assert.notEqual(game.entities.at(-1), first);
  advanceGame(game, 1960);
  assert.equal(runNextTimeout(), 1960);
});

test('alien spawn capacity follows the scaled flight span and frees slots after exit', (t) => {
  const { game, runNextTimeout } = createGame(t, { width: 1200, portrait: true, scale: 0.5 });
  const aliens = () => game.entities.filter((entity) => entity.kind === 'alien');

  for (let count = 1; count <= 7; count++) {
    runNextTimeout();
    assert.equal(aliens().length, count);
    aliens().at(-1).x = (count - 1) * 160;
  }
  const firstSeven = aliens();
  runNextTimeout();
  assert.deepEqual(aliens(), firstSeven);

  game.resize(1200, 600, false, 1);
  runNextTimeout();
  const firstEight = aliens();
  assert.equal(firstEight.length, 8);
  assert.deepEqual(firstEight.slice(0, 7), firstSeven);
  firstEight.forEach((alien, index) => { alien.x = index * 150; });

  firstEight[0].x = -139;
  runNextTimeout();
  assert.deepEqual(aliens(), firstEight);

  firstEight[0].x = -140;
  runNextTimeout();
  const visibleOrEntering = aliens().filter((alien) => alien.x + 140 > 0);
  assert.equal(visibleOrEntering.length, 8);
  assert.deepEqual(visibleOrEntering.slice(0, 7), firstEight.slice(1));
});

test('alien spawn pace survives a respawn, then resets after final defeat', (t) => {
  const { game, timeouts, roundTimeouts, runTimeout, runNextTimeout } = createGame(t);
  assert.equal(runNextTimeout(), 2000);
  advanceGame(game, 700);
  assert.equal(runNextTimeout(), 1980);

  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const playfield = { game, shooter, runTimeout };
  hitPlayer(playfield, 0);
  advanceGame(game, 700);
  assert.equal(runNextTimeout(), 1960);
  hitPlayer(playfield, 5000);
  advanceGame(game, 700, 5000);
  assert.equal(runNextTimeout(), 1940);

  const [[pendingSpawn]] = roundTimeouts();
  hitPlayer(playfield, 10000);
  assert.equal(game.phase, 'defeat');
  assert.ok(!timeouts.has(pendingSpawn));
  assert.equal(timeouts.size, 1);

  assert.equal(runNextTimeout(), 2000);
  game.backToIntro();
  game.start();
  assert.equal(runNextTimeout(), 2000);

  game.dispose();
  assert.equal(timeouts.size, 0);
});

test('an explosion retires after its emission and particle lifetime', (t) => {
  const { game, shooter, rocket } = createPlayfield(t);
  reportImpact(game, rocket, shooter);
  game.step(undefined, 0, 0);

  const explosion = game.entities.find((entity) => entity.kind === 'explosion');
  assert.ok(explosion);
  advanceGame(game, 1099);
  assert.ok(game.entities.includes(explosion));

  game.step(undefined, 1100, 1);
  assert.ok(!game.entities.includes(explosion));
  assert.equal(game.phase, 'playing');
  assert.equal(game.score, 10);
});

test('repeated alien destruction retires the visuals and recycles ship and rocket records', (t) => {
  const { game, timeouts, runNextTimeout } = createGame(t);
  const ships = new Set();
  const rockets = new Set();
  const shipIds = new Set();

  for (let wave = 0; wave < 100; wave++) {
    runNextTimeout();
    const alien = game.entities.find((entity) => entity.kind === 'alien');
    ships.add(alien);
    shipIds.add(alien.id);

    game.pressControl(' ');
    const [hit, missed] = game.entities.filter((entity) => entity.kind === 'rocket');
    rockets.add(hit);
    rockets.add(missed);
    missed.x = 1100;
    reportImpact(game, hit, alien);

    const now = wave * 2000;
    game.step(undefined, now, 0);
    assert.ok(!game.entities.includes(alien));
    assert.ok(!game.entities.includes(hit));
    assert.equal(timeouts.size, 1);
    assert.equal(game.entities.filter((entity) => entity.kind === 'explosion').length, 1);

    advanceGame(game, 1200, now);
    assert.deepEqual(game.entities.filter((entity) => entity.kind !== 'asteroid'), [game.player]);
  }

  assert.equal(game.score, 1000);
  assert.equal(shipIds.size, 100);
  assert.equal(ships.size, 1);
  assert.equal(rockets.size, 2);
});

test('offscreen ships and missiles re-enter with clean state and fresh collision IDs', (t) => {
  const { game, timeouts, runTimeout, runNextTimeout } = createGame(t);
  runNextTimeout();
  const alien = game.entities.find((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ game, shooter: alien, runTimeout });
  const departedAlienId = alien.id;
  const departedTorpedoId = torpedo.id;
  const oldTimer = alien.shootTimer;
  const oldShot = timeouts.get(oldTimer).callback;

  alien.x = -1000;
  alien.y = -500;
  alien.direction = 91;
  alien.steer = -1;
  alien.changeCounter = 99;
  torpedo.x = -100;
  torpedo.y = -500;
  advanceGame(game, 100);

  assert.deepEqual(game.entities, [game.player]);
  assert.ok(!timeouts.has(oldTimer));
  oldShot();
  assert.deepEqual(game.entities, [game.player]);

  runNextTimeout();
  assert.strictEqual(game.entities.at(-1), alien);
  assert.notEqual(alien.id, departedAlienId);
  assert.equal(alien.x, 850);
  assert.ok(alien.y >= 0);
  assert.ok(alien.direction === 1 || alien.direction === -1);
  assert.ok(alien.steer >= 10);
  assert.equal(alien.changeCounter, 0);
  assert.notEqual(alien.shootTimer, oldTimer);
  assert.equal(timeouts.size, 2);

  oldShot();
  assert.deepEqual(game.entities, [game.player, alien]);
  assert.strictEqual(fireTorpedo({ game, shooter: alien, runTimeout }), torpedo);
  assert.equal(torpedo.kind, 'torpedo');
  assert.notEqual(torpedo.id, departedTorpedoId);
  assert.equal(torpedo.x, alien.x - 10);
  assert.ok(torpedo.y >= alien.y);

  game.reportImpact(departedAlienId, [String(game.player.id)]);
  game.reportImpact(departedTorpedoId, [String(game.player.id)]);
  game.reportImpact(game.player.id, [String(departedAlienId), String(departedTorpedoId)]);
  game.step(undefined, 116);
  assert.deepEqual(game.entities, [game.player, alien, torpedo]);
  assert.equal(game.lives, 3);
  assert.equal(game.score, 0);
});

test('alien firing narrows its delay range over three minutes and resets between rounds', (t) => {
  let random = 0.999999;
  t.mock.method(Math, 'random', () => random);
  const timers = createGame(t);
  const { game, timeouts, runNextTimeout } = timers;
  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const playfield = { ...timers, shooter };
  const delay = () => timeouts.get(shooter.shootTimer).delay;

  assert.equal(delay(), 1000);
  random = 0;
  fireTorpedo(playfield);
  assert.equal(delay(), 200);

  random = 0.999999;
  game.step(undefined, undefined, 90000);
  fireTorpedo(playfield);
  assert.equal(delay(), 700);

  game.step(undefined, undefined, 90000);
  fireTorpedo(playfield);
  assert.equal(delay(), 400);

  game.step(undefined, undefined, 90000);
  fireTorpedo(playfield);
  assert.equal(delay(), 400);
  random = 0;
  fireTorpedo(playfield);
  assert.equal(delay(), 200);

  loseAllLives(playfield);
  assert.equal(game.phase, 'defeat');
  assert.equal(shooter.shootTimer, undefined);
  assert.equal(timeouts.size, 1);
  runNextTimeout();
  game.backToIntro();
  game.start();
  random = 0.999999;
  runNextTimeout();

  const nextShooter = game.entities.find((entity) => entity.kind === 'alien');
  assert.equal(timeouts.get(nextShooter.shootTimer).delay, 1000);
});

for (const portrait of [false, true]) {
  test(`alien entries visit every band in ${portrait ? 'portrait' : 'landscape'}`, (t) => {
    t.mock.method(Math, 'random', () => 0.5);
    const { game, runNextTimeout } = createGame(t, { portrait });
    const bandHeight = (600 - ALIEN_SIZE.height - 20) / 5;

    for (let group = 0; group < 2; group++) {
      const bands = [];
      for (let count = 0; count < 5; count++) {
        runNextTimeout();
        const alien = game.entities.find((entity) => entity.kind === 'alien');
        const entryY = alien.y;
        bands.push(Math.floor((entryY - 10) / bandHeight));
        game.step(undefined, undefined, 0);
        assert.equal(alien.y, entryY);

        alien.x = -ALIEN_SIZE.width;
        game.step(undefined, undefined, 0);
      }
      assert.deepEqual(bands.sort(), [0, 1, 2, 3, 4]);
    }
  });
}

test('an alien reverses direction when it reaches either steering boundary', (t) => {
  const { game, runNextTimeout } = createGame(t);
  runNextTimeout();
  const alien = game.entities.find((entity) => entity.kind === 'alien');
  alien.x = 400;

  const maxY = 600 - 10 - ALIEN_SIZE.height;
  for (const [edge, direction] of [[10, -1], [maxY, 1]]) {
    alien.y = edge;
    alien.direction = direction;
    game.step(undefined, undefined, 0);
    assert.equal(alien.direction, -direction);
    game.step(undefined, undefined, 0);
    assert.equal(alien.y, edge - direction);
  }
});

test('a ship impact destroys both hulls, costs one life, and awards no points', (t) => {
  const { game, runNextTimeout, timeouts } = createGame(t);
  runNextTimeout();
  const player = game.player;
  const alien = game.entities.find((entity) => entity.kind === 'alien');
  const timer = alien.shootTimer;
  reportImpact(game, alien, player);
  game.step(undefined, 0, 0);

  assert.equal(game.lives, 2);
  assert.equal(game.score, 0);
  assert.ok(game.playerInvulnerable);
  assert.ok(!game.entities.includes(player));
  assert.ok(!game.entities.includes(alien));
  assert.ok(!timeouts.has(timer));
  assert.equal(game.entities.filter((entity) => entity.kind === 'explosion').length, 2);
});

test('asteroids spawn within the round, cross in a straight line, and complete one turn', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const { game } = createGame(t, { portrait: true });
  const radius = ASTEROID_SIZE / 2;
  const speed = 0.1;
  const travel = 800 + ASTEROID_SIZE;
  const transit = travel / speed;
  const asteroidInPlay = () => game.entities.find((entity) => entity.kind === 'asteroid');

  advanceGame(game, 37_499);
  assert.equal(asteroidInPlay(), undefined);
  game.step(undefined, 37_500, 1);
  const asteroid = asteroidInPlay();
  assert.ok(asteroid);
  assert.equal(asteroid.x, 800 + radius);
  assert.equal(asteroid.rotation, 0);
  assert.ok(asteroid.y >= radius && asteroid.y <= 600 - radius);

  const startingY = asteroid.y;
  advanceGame(game, 4_000, 37_500);
  assert.ok(Math.abs(asteroid.x - (800 + radius - speed * 4_000)) < 1e-6);
  assert.equal(asteroid.y, startingY);
  assert.ok(Math.abs(asteroid.rotation - 2 * Math.PI * speed * 4_000 / travel) < 1e-6);

  advanceGame(game, transit - 4_001, 41_500);
  assert.equal(asteroidInPlay(), asteroid);
  assert.ok(asteroid.x > -radius);
  assert.ok(asteroid.rotation > 2 * Math.PI - 0.001);
  game.step(undefined, 37_500 + transit + 1, 2);
  assert.equal(asteroidInPlay(), undefined);
});

test('asteroid spawn intervals are counted from the previous spawn', (t) => {
  let random = 0.999999;
  t.mock.method(Math, 'random', () => random);
  const { game } = createGame(t);
  const asteroidInPlay = () => game.entities.find((entity) => entity.kind === 'asteroid');

  advanceGame(game, 44_999);
  assert.equal(asteroidInPlay(), undefined);
  random = 0;
  game.step(undefined, 45_000, 1);
  const first = asteroidInPlay();
  assert.ok(first);

  advanceGame(game, 29_999, 45_000);
  assert.equal(asteroidInPlay(), undefined);
  game.step(undefined, 75_000, 1);
  const next = asteroidInPlay();
  assert.ok(next);
  assert.notEqual(next.id, first.id);
});

function spawnFirstAsteroid(game) {
  advanceGame(game, 30_000);
  const asteroid = game.entities.find((entity) => entity.kind === 'asteroid');
  assert.ok(asteroid);
  return asteroid;
}

function asteroidRocket(game) {
  let rocket = game.entities.find((entity) => entity.kind === 'rocket');
  if (!rocket) {
    game.pressControl(' ');
    rocket = game.entities.find((entity) => entity.kind === 'rocket');
  }
  assert.ok(rocket);
  return rocket;
}

test('twenty rocket hits destroy an asteroid and award 100 points, with two flash frames per hit', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);

  assert.equal(ASTEROID_CRACK_HITS, 12);
  for (let hit = 1; hit <= 20; hit++) {
    const rocket = asteroidRocket(game);
    reportImpact(game, rocket, asteroid);
    reportImpact(game, asteroid, rocket);
    const now = 30_000 + hit * 3;
    game.step(undefined, now, 0);

    assert.ok(!game.entities.includes(rocket));
    if (hit < 20) {
      assert.equal(asteroid.hits, hit);
      assert.ok(game.entities.includes(asteroid));
      assert.equal(game.score, 0);
      assert.equal(asteroid.flashFrames, 2);
    }

    if (hit === 1) {
      game.step(undefined, now + 1, 0);
      assert.equal(asteroid.flashFrames, 1);
      game.step(undefined, now + 2, 0);
      assert.equal(asteroid.flashFrames, 0);
    }
  }

  assert.ok(!game.entities.includes(asteroid));
  assert.equal(game.score, 100);
  const explosions = game.entities.filter((entity) => entity.kind === 'explosion');
  assert.equal(explosions.length, 1);
  assert.equal(explosions[0].x, asteroid.x);
  assert.equal(explosions[0].y, asteroid.y);
});

test('an asteroid ignores aliens and enemy torpedoes in both impact directions', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game, runNextTimeout, runTimeout } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ game, shooter, runTimeout });

  for (const enemy of [shooter, torpedo]) {
    reportImpact(game, enemy, asteroid);
    reportImpact(game, asteroid, enemy);
  }
  game.step(undefined, 30_000, 0);

  assert.deepEqual(game.entities, [game.player, asteroid, shooter, torpedo]);
  assert.equal(asteroid.hits, 0);
  assert.equal(asteroid.flashFrames, 0);
  assert.equal(game.score, 0);
});

test('ramming an asteroid deals three hits, respects immunity, and can score on the final life', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game, runNextTimeout } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  for (let hit = 1; hit <= 11; hit++) {
    reportImpact(game, asteroidRocket(game), asteroid);
    game.step(undefined, 30_000 + hit, 0);
  }
  assert.equal(asteroid.hits, 11);

  function ram(now) {
    reportImpact(game, asteroid, game.player);
    reportImpact(game, game.player, asteroid);
    game.step(undefined, now, 0);
  }

  ram(30_100);
  assert.equal(asteroid.hits, 14);
  assert.equal(game.lives, 2);
  assert.equal(game.phase, 'playing');
  assert.ok(game.playerInvulnerable);

  ram(35_099);
  assert.equal(asteroid.hits, 14);
  assert.equal(game.lives, 2);

  ram(35_100);
  assert.equal(asteroid.hits, 17);
  assert.equal(game.lives, 1);
  assert.equal(game.score, 0);

  ram(40_100);
  assert.equal(asteroid.hits, 20);
  assert.equal(game.lives, 0);
  assert.equal(game.phase, 'defeat');
  assert.ok(!game.entities.includes(asteroid));
  assert.equal(game.score, 100);
  assert.equal(findLifePickup(game), undefined);
  assert.equal(findShieldPickup(game), undefined);

  runNextTimeout();
  assert.equal(game.phase, 'results');
  assert.equal(game.score, 100);
});

test('a due asteroid waits for the current asteroid to leave the screen', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game } = createGame(t, { width: 6000 });
  const first = spawnFirstAsteroid(game);
  const asteroidsInPlay = () => game.entities.filter((entity) => entity.kind === 'asteroid');

  advanceGame(game, 30_000, 30_000);
  assert.deepEqual(asteroidsInPlay(), [first]);

  advanceGame(game, 32_000, 60_000);
  const [next] = asteroidsInPlay();
  assert.ok(next);
  assert.notEqual(next.id, first.id);
  assert.equal(asteroidsInPlay().length, 1);
});

test('both rockets in a volley can hit the same asteroid in one step', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  game.pressControl(' ');
  const rockets = game.entities.filter((entity) => entity.kind === 'rocket');
  assert.equal(rockets.length, 2);

  game.reportImpact(asteroid.id, rockets.map((rocket) => String(rocket.id)));
  for (const rocket of rockets) reportImpact(game, asteroid, rocket);
  game.step(undefined, 30_001, 0);

  assert.deepEqual(game.entities, [game.player, asteroid]);
  assert.equal(asteroid.hits, 2);
  assert.equal(asteroid.flashFrames, 2);
});

function destroyAsteroid(game, asteroid, now = 30_000) {
  for (let hit = 1; hit <= 20; hit++) {
    reportImpact(game, asteroidRocket(game), asteroid);
    game.step(undefined, now + hit, 0);
  }
  assert.ok(!game.entities.includes(asteroid));
}

function findLifePickup(game) {
  return game.entities.find((entity) => entity.kind === 'life');
}

test('a life drops at the asteroid explosion center and travels offscreen at asteroid speed', (t) => {
  let roll = 0;
  t.mock.method(Math, 'random', () => roll);
  const { game } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  asteroid.x = 500;
  roll = 0.329999;
  destroyAsteroid(game, asteroid);

  const pickup = findLifePickup(game);
  const explosion = game.entities.find((entity) => entity.kind === 'explosion');
  assert.ok(pickup);
  assert.ok(explosion);
  assert.equal(pickup.x, explosion.x);
  assert.equal(pickup.y, explosion.y);
  assert.equal(game.lives, 3);

  advanceGame(game, 100, 30_020);
  assert.equal(pickup.x, explosion.x - 10);
  assert.equal(pickup.y, explosion.y);

  advanceGame(game, 10_000, 30_120);
  assert.equal(findLifePickup(game), undefined);
  assert.equal(game.lives, 3);
});

for (const { title, roll, lives, pickups } of [
  { title: 'a life roll drops only one life', roll: 0.329999, lives: 3, pickups: ['life'] },
  { title: 'a shield roll drops only one shield', roll: 0.33, lives: 3, pickups: ['shield'] },
  { title: 'a shield can drop at five lives', roll: 0.659999, lives: 5, pickups: ['shield'] },
  { title: 'a roll of 0.66 drops nothing', roll: 0.66, lives: 3, pickups: [] },
  { title: 'a life roll drops a shield at five lives', roll: 0.329999, lives: 5, pickups: ['shield'] },
  { title: 'a roll of 0.66 still drops nothing at five lives', roll: 0.66, lives: 5, pickups: [] },
]) {
  test(title, (t) => {
    let rollValue = 0;
    const random = t.mock.method(Math, 'random', () => rollValue);
    const { game } = createGame(t);
    const asteroid = spawnFirstAsteroid(game);
    rollValue = roll;
    game.lives = lives;
    const randomCalls = random.mock.callCount();
    destroyAsteroid(game, asteroid);

    assert.deepEqual(
      game.entities.filter(({ kind }) => kind === 'life' || kind === 'shield').map(({ kind }) => kind),
      pickups,
    );
    assert.equal(random.mock.callCount(), randomCalls + 1);
    assert.equal(game.score, 100);
    assert.equal(game.lives, lives);
  });
}

test('only current player contact collects a life and repeat reports cannot add more lives', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game, runNextTimeout, runTimeout } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  destroyAsteroid(game, asteroid);
  const pickup = findLifePickup(game);
  assert.ok(pickup);

  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ game, shooter, runTimeout });
  const rocket = asteroidRocket(game);
  for (const other of [shooter, torpedo, rocket]) {
    reportImpact(game, other, pickup);
    reportImpact(game, pickup, other);
    game.reportPickup(pickup.id, other.id);
  }
  game.step(undefined, 30_021, 0);
  assert.equal(findLifePickup(game), pickup);
  assert.equal(game.lives, 3);
  for (const other of [shooter, torpedo, rocket]) assert.ok(game.entities.includes(other));

  game.reportPickup(pickup.id, game.player.id);
  game.reportPickup(pickup.id, game.player.id);
  game.step(undefined, 30_022, 0);
  assert.equal(findLifePickup(game), undefined);
  assert.equal(game.lives, 4);
  assert.equal(game.score, 100);

  game.reportPickup(pickup.id, game.player.id);
  game.step(undefined, 30_023, 0);
  assert.equal(game.lives, 4);
});

test('a life can be collected during respawn immunity with the replacement ship', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game, runNextTimeout, runTimeout } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  destroyAsteroid(game, asteroid);
  const pickup = findLifePickup(game);
  assert.ok(pickup);

  const originalPlayerId = game.player.id;
  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ game, shooter, runTimeout });
  reportImpact(game, torpedo, game.player);
  game.step(undefined, 30_021, 0);
  assert.equal(game.lives, 2);
  assert.notEqual(game.player.id, originalPlayerId);

  game.reportPickup(pickup.id, originalPlayerId);
  game.step(undefined, 30_721, 0);
  assert.ok(game.playerInvulnerable);
  assert.equal(findLifePickup(game), pickup);
  assert.equal(game.lives, 2);

  game.reportPickup(pickup.id, game.player.id);
  game.step(undefined, 30_722, 0);
  assert.equal(findLifePickup(game), undefined);
  assert.equal(game.lives, 3);
  assert.ok(game.playerInvulnerable);
});

test('collecting a life never raises the counter beyond five', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { game } = createGame(t);
  const asteroid = spawnFirstAsteroid(game);
  game.lives = 4;
  destroyAsteroid(game, asteroid);
  const pickup = findLifePickup(game);
  assert.ok(pickup);

  game.lives = 5;
  game.reportPickup(pickup.id, game.player.id);
  game.step(undefined, 30_021, 0);
  assert.equal(game.lives, 5);
  assert.equal(findLifePickup(game), undefined);
});

function findShieldPickup(game) {
  return game.entities.find((entity) => entity.kind === 'shield');
}

function collectShield(game, now) {
  const pickup = findShieldPickup(game);
  assert.ok(pickup);
  game.reportPickup(pickup.id, game.player.id);
  game.step(undefined, now, 0);
  assert.ok(!game.entities.includes(pickup));
  assert.equal(game.shieldRemainingMs, 20_000);
}

function createShieldDrop(t) {
  let roll = 0;
  t.mock.method(Math, 'random', () => roll);
  const playfield = createGame(t);
  const { game } = playfield;
  const asteroid = spawnFirstAsteroid(game);
  roll = 0.33;
  destroyAsteroid(game, asteroid);
  roll = 0;
  return playfield;
}

function createShieldedGame(t) {
  const playfield = createShieldDrop(t);
  collectShield(playfield.game, 30_021);
  return playfield;
}

test('a shield drops at the asteroid explosion center and travels offscreen at asteroid speed', (t) => {
  const { game } = createShieldDrop(t);
  const shield = findShieldPickup(game);
  const explosion = game.entities.find((entity) => entity.kind === 'explosion');
  assert.ok(shield);
  assert.ok(explosion);
  assert.equal(shield.x, explosion.x);
  assert.equal(shield.y, explosion.y);

  advanceGame(game, 100, 30_020);
  assert.equal(shield.x, explosion.x - 10);
  assert.equal(shield.y, explosion.y);

  advanceGame(game, 10_000, 30_120);
  assert.equal(findShieldPickup(game), undefined);
});

test('only current player contact collects a shield during respawn immunity', (t) => {
  const { game, runNextTimeout, runTimeout } = createShieldDrop(t);
  const shield = findShieldPickup(game);
  assert.ok(shield);

  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const originalPlayer = game.player;
  hitPlayer({ game, shooter, runTimeout }, 30_021);
  assert.equal(game.lives, 2);
  assert.ok(game.playerInvulnerable);

  const torpedo = fireTorpedo({ game, shooter, runTimeout });
  reportImpact(game, torpedo, shield);
  reportImpact(game, shield, torpedo);
  game.reportPickup(shield.id, torpedo.id);
  game.reportPickup(shield.id, originalPlayer.id);
  game.step(undefined, 30_722, 0);
  assert.ok(game.entities.includes(torpedo));
  assert.ok(game.entities.includes(shield));
  assert.equal(game.shieldRemainingMs, 0);

  game.reportPickup(shield.id, game.player.id);
  game.step(undefined, 30_723, 0);
  assert.equal(game.lives, 2);
  assert.equal(game.shieldRemainingMs, 20_000);
  assert.ok(game.playerInvulnerable);
  assert.equal(findShieldPickup(game), undefined);
});

test('a shield lasts twenty seconds and expires before collisions on the deadline', (t) => {
  const { game, runNextTimeout, runTimeout } = createShieldedGame(t);
  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const protectedPlayer = game.player;
  const torpedo = fireTorpedo({ game, shooter, runTimeout });
  torpedo.x = protectedPlayer.x + 60;
  torpedo.y = protectedPlayer.y + 45;
  reportImpact(game, torpedo, protectedPlayer);
  game.step(undefined, 50_020, 0);

  assert.equal(game.shieldRemainingMs, 1);
  assert.equal(game.lives, 3);
  assert.equal(game.score, 101);
  assert.ok(!game.entities.includes(torpedo));

  const nextTorpedo = fireTorpedo({ game, shooter, runTimeout });
  nextTorpedo.x = protectedPlayer.x + 60;
  nextTorpedo.y = protectedPlayer.y + 45;
  game.reportShieldImpact(protectedPlayer.id, [String(nextTorpedo.id)]);
  reportImpact(game, nextTorpedo, protectedPlayer);
  game.step(undefined, 50_021, 0);

  assert.equal(game.shieldRemainingMs, 0);
  assert.equal(game.lives, 2);
  assert.equal(game.score, 101);
  assert.notEqual(game.player.id, protectedPlayer.id);
});

test('shield contact destroys every touching threat and awards points once', (t) => {
  const { game, runNextTimeout, runTimeout, timeouts } = createShieldedGame(t);
  runNextTimeout();
  const alien = game.entities.find((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ game, shooter: alien, runTimeout });
  const alienShot = alien.shootTimer;
  const rocket = asteroidRocket(game);
  const centerX = game.player.x + PLAYER_SIZE.width / 2;
  const centerY = game.player.y + PLAYER_SIZE.height / 2;
  alien.x = centerX + PLAYER_SHIELD_RADIUS - 50;
  alien.y = centerY - ALIEN_SIZE.height / 2;
  torpedo.x = centerX + PLAYER_SHIELD_RADIUS - 10;
  torpedo.y = centerY - 12;

  const sources = [alien, torpedo, rocket].map((entity) => String(entity.id));
  game.reportShieldImpact(game.player.id, sources);
  game.reportShieldImpact(game.player.id, sources);
  game.step(undefined, 30_022, 0);
  game.reportShieldImpact(game.player.id, sources);
  game.step(undefined, 30_023, 0);

  assert.ok(!game.entities.includes(alien));
  assert.ok(!game.entities.includes(torpedo));
  assert.ok(game.entities.includes(rocket));
  assert.ok(!timeouts.has(alienShot));
  assert.equal(game.lives, 3);
  assert.equal(game.score, 111);
});

test('a threat in the shield square corner can hit the circle later without a second report', (t) => {
  const { game, runNextTimeout, runTimeout } = createShieldedGame(t);
  runNextTimeout();
  const shooter = game.entities.find((entity) => entity.kind === 'alien');
  const torpedo = fireTorpedo({ game, shooter, runTimeout });
  const centerX = game.player.x + PLAYER_SIZE.width / 2;
  const centerY = game.player.y + PLAYER_SIZE.height / 2;
  torpedo.x = centerX + 0.9 * PLAYER_SHIELD_RADIUS;
  torpedo.y = centerY + 0.9 * PLAYER_SHIELD_RADIUS;

  game.reportShieldImpact(game.player.id, [String(torpedo.id)]);
  game.step(undefined, 30_022, 0);
  assert.ok(game.entities.includes(torpedo));
  assert.equal(game.score, 100);

  torpedo.y = centerY;
  game.step(undefined, 30_023, 0);
  assert.ok(!game.entities.includes(torpedo));
  assert.equal(game.score, 101);
});

test('another shield refreshes the timer and the shield prevents asteroid ram damage', (t) => {
  let roll = 0;
  t.mock.method(Math, 'random', () => roll);
  const { game } = createGame(t, { width: 6000 });
  const firstAsteroid = spawnFirstAsteroid(game);
  roll = 0.33;
  destroyAsteroid(game, firstAsteroid);
  roll = 0;
  advanceGame(game, 29_879, 30_020);
  collectShield(game, 59_900);

  advanceGame(game, 121, 59_900);
  const asteroid = game.entities.find((entity) => entity.kind === 'asteroid');
  assert.ok(asteroid);
  reportImpact(game, game.player, asteroid);
  reportImpact(game, asteroid, game.player);
  game.step(undefined, 60_021, 0);
  assert.equal(asteroid.hits, 0);
  assert.equal(game.lives, 3);

  roll = 0.33;
  destroyAsteroid(game, asteroid, 60_021);
  collectShield(game, 60_042);
  game.step(undefined, 79_901, 0);
  assert.equal(game.shieldRemainingMs, 141);
  game.step(undefined, 80_042, 0);
  assert.equal(game.shieldRemainingMs, 0);
});
