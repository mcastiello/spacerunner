/** The final hit transitions from active play through the defeat animation to results. */
export type Phase = 'intro' | 'playing' | 'defeat' | 'results';

export interface PlayerBounds {
  width: number;
  height: number;
}

interface Position {
  x: number;
  y: number;
}

interface EntityPosition extends Position {
  id: number;
}

type Player = EntityPosition & { kind: 'player' };
type Missile = EntityPosition & { kind: 'rocket' | 'torpedo' };
type Explosion = EntityPosition & { kind: 'explosion'; remainingMs: number };

interface Alien extends EntityPosition {
  kind: 'alien';
  direction: number;
  steer: number;
  changeCounter: number;
  shootTimer?: number;
}

/** Asteroids use their center for movement, rotation, and the explosion origin. */
export interface Asteroid extends EntityPosition {
  kind: 'asteroid';
  rotation: number;
  hits: number;
  flashFrames: number;
  startX: number;
}

export type LifePickup = EntityPosition & { kind: 'life' };
export type ShieldPickup = EntityPosition & { kind: 'shield' };
/** Pickups follow the asteroid's path from their center. */
export type Pickup = LifePickup | ShieldPickup;

type ShipOrMissile = Player | Alien | Missile;
export type CollidableEntity = ShipOrMissile | Asteroid;
export type Entity = CollidableEntity | Explosion | Pickup;

type Control = 'ArrowLeft' | 'ArrowUp' | 'ArrowRight' | 'ArrowDown' | ' ';

export const PLAYER_SIZE: Readonly<PlayerBounds> = { width: 140, height: 118 };
export const PLAYER_SHIELD_RADIUS = Math.ceil(Math.hypot(PLAYER_SIZE.width, PLAYER_SIZE.height) / 2) + 12;
export const ALIEN_SIZE: Readonly<PlayerBounds> = { width: 140, height: 115 };
export const ASTEROID_SIZE = 144;
export const ASTEROID_CRACK_HITS = 12;
export const EXPLOSION_TIMING = { emission: 0.3, particles: 0.8 } as const;
export const PLAYER_START_X = 30;
export const MOBILE_JOYSTICK_RADIUS = PLAYER_SIZE.width;
export const MOBILE_JOYSTICK_INSET = MOBILE_JOYSTICK_RADIUS + 10;
const MOBILE_PLAYER_START_X = MOBILE_JOYSTICK_INSET + MOBILE_JOYSTICK_RADIUS + 20;
const PLAYER_SPEED = 5;
const STARTING_LIVES = 3;
const MAX_LIVES = 5;
const LIFE_DROP_CHANCE = 0.33;
const SHIELD_DROP_CHANCE = 0.33;
const SHIELD_DURATION_MS = 20_000;
// Allow the particle trail to clear the edge before removing a pickup.
const PICKUP_EXIT_MARGIN = 64;
const RESPAWN_ENTRY_DURATION = 600;
const RESPAWN_INVULNERABILITY_DURATION = 5000;
const RESPAWN_BLINK_INTERVAL = 200;
const JOYSTICK_FIRE_INTERVAL = 240;
const FRAME_DURATION = 1000 / 60;
const ALIEN_SPEED = 5 / FRAME_DURATION;
const MAX_ALIEN_STEP_MS = 50;
const ALIEN_SPAWN_OFFSET = 50;
const ALIEN_EDGE_INSET = 10;
const ALIEN_ENTRY_BANDS = 5;
const ALIEN_GAP_PX = 10;
const INITIAL_ALIEN_SPAWN_DELAY = 2000;
const ALIEN_SPAWN_DELAY_STEP = 20;
const ALIEN_MIN_SHOT_DELAY = 200;
const ALIEN_INITIAL_MAX_SHOT_DELAY = 1000;
const ALIEN_FINAL_MAX_SHOT_DELAY = 400;
const ALIEN_SHOT_RAMP_MS = 180_000;
const ASTEROID_RADIUS = ASTEROID_SIZE / 2;
const ASTEROID_MIN_SPAWN_DELAY = 30_000;
const ASTEROID_MAX_SPAWN_DELAY = 45_000;
const ASTEROID_HITS_TO_DESTROY = 20;
const ASTEROID_FLASH_FRAMES = 2;
const ASTEROID_SCORE = 100;
const EXPLOSION_DURATION_MS = (EXPLOSION_TIMING.emission + EXPLOSION_TIMING.particles) * 1000;
const MAX_POOLED_ENTITIES = 64;
// Allow the rocket's short exhaust trail to clear the edge after its hull.
const ROCKET_EXHAUST_LENGTH = 30;
/**
 * Projectile collision rectangles in local sprite coordinates. The renderer transforms them
 * for ImpactContext, and the simulation uses the ship rectangles to center explosions.
 */
export const hitBoxes = {
  player: { x: 35, y: 30, width: 50, height: 59 },
  alien: { x: 35, y: 29, width: 70, height: 58 },
  rocket: { x: 0, y: 0, width: 46, height: 30 },
  torpedo: { x: 0, y: 0, width: 42, height: 24 },
};

const friendlyMissilePairs = {
  alien: 'torpedo',
  torpedo: 'alien',
  player: 'rocket',
  rocket: 'player',
} satisfies Record<ShipOrMissile['kind'], ShipOrMissile['kind']>;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(minimum, value), maximum);
}

/**
 * Owns round state, movement, scoring, and timers. Positions stay in an unscaled horizontal
 * playfield, and the React scene rotates that playfield for portrait displays.
 * Losing a life respawns the player within the round until the final life is gone.
 */
export class Game {
  phase: Phase = 'intro';
  score = 0;
  lives = STARTING_LIVES;
  shieldRemainingMs = 0;
  player: Player = { kind: 'player', id: 0, x: PLAYER_START_X, y: 241 };
  readonly entities: Entity[] = [];
  readonly background = { galaxy: 0, slowStars: 0, fastStars: 0 };

  private readonly impactTargets = new Map<number, Set<number>>();
  private readonly pickupContacts = new Map<number, number>();
  private readonly shieldContacts = new Set<number>();
  private shieldExpiresAt?: number;
  private readonly availableAliens: Alien[] = [];
  private readonly availableMissiles: Missile[] = [];
  private readonly alienEntryBands: number[] = [];
  private nextId = 1;
  private moveX = 0;
  private moveY = 0;
  private joystickMovement?: Position;
  private joystickFireTimer?: number;
  private width = 800;
  private height = 600;
  private portrait = false;
  private scale = 1;
  private playerStartX = PLAYER_START_X;
  private respawn?: { startedAt: number; elapsed: number };
  private alienSpawnTimer?: number;
  private alienFireElapsed = 0;
  private asteroid?: Asteroid;
  private asteroidSpawnIn = 0;
  private defeatTimer?: number;

  get playerAlpha(): number {
    return this.respawn && Math.floor(this.respawn.elapsed / RESPAWN_BLINK_INTERVAL) % 2 === 1 ? 0.5 : 1;
  }

  get playerInvulnerable(): boolean {
    return this.respawn !== undefined;
  }

  get shieldActive(): boolean {
    return this.shieldRemainingMs > 0;
  }

  private get playerEntering(): boolean {
    return this.respawn !== undefined && this.respawn.elapsed < RESPAWN_ENTRY_DURATION;
  }

  /** Start a fresh round and make room for the joystick when using touch controls. */
  start(mobile = false): void {
    if (this.phase !== 'intro') return;

    this.score = 0;
    this.lives = STARTING_LIVES;
    this.clearShield();
    this.alienEntryBands.length = 0;
    this.alienFireElapsed = 0;
    this.playerStartX = mobile ? MOBILE_PLAYER_START_X : PLAYER_START_X;
    this.phase = 'playing';
    this.asteroidSpawnIn = this.randomAsteroidDelay();
    this.placePlayer(this.playerStartX);
    this.scheduleAlienSpawn();
  }

  /**
   * Update the logical playfield size and its display transform. Discard reports from the
   * previous layout because ImpactContext measured those overlaps in screen coordinates.
   */
  resize(width: number, height: number, portrait: boolean, scale = 1): void {
    this.width = width;
    this.height = height;
    this.portrait = portrait;
    this.scale = scale;
    this.impactTargets.clear();
    this.pickupContacts.clear();
    this.shieldContacts.clear();
  }

  backToIntro(): void {
    if (this.phase === 'results') this.phase = 'intro';
  }

  /**
   * Advance movement and effects before the next scene redraw. The defeat phase still runs
   * this step so the final explosion and remaining actors can animate until results.
   * @param playerBounds Size in playfield units, including the exhaust when measured.
   * @param now Current monotonic time in milliseconds for respawn and shield timing.
   * @param elapsedMs Frame delta in milliseconds, used for alien travel, effects, and firing difficulty.
   */
  step(playerBounds: PlayerBounds = PLAYER_SIZE, now = performance.now(), elapsedMs = FRAME_DURATION): void {
    if (this.phase === 'intro' || this.phase === 'results') return;

    if (this.phase === 'playing') this.alienFireElapsed += elapsedMs;
    this.advanceRespawn(now);
    this.advanceShield(now);
    this.background.galaxy -= 0.05;
    this.background.slowStars -= 1;
    this.background.fastStars -= 15;

    // Advance all alien hulls together so an impact cannot interrupt their spacing.
    const movementMs = Math.min(elapsedMs, MAX_ALIEN_STEP_MS);
    const alienTravel = ALIEN_SPEED * movementMs;
    const asteroidTravel = alienTravel / 3;
    if (this.asteroid) this.advanceAsteroid(this.asteroid, asteroidTravel);
    for (let index = this.entities.length - 1; index >= 0; index--) {
      const entity = this.entities[index];
      if (entity.kind === 'alien') entity.x -= alienTravel;
      if (entity.kind === 'life' || entity.kind === 'shield') this.advancePickup(entity, asteroidTravel, now);
      if (entity.kind === 'explosion') {
        // Match the emitter and particle lifetimes so finished effects leave the scene.
        entity.remainingMs -= elapsedMs;
        if (entity.remainingMs <= 0) this.remove(entity);
      }
    }

    this.pickupContacts.clear();
    if (this.shieldActive) this.resolveShieldImpacts(now);

    // Impacts can remove the current entity or append an explosion during this pass.
    for (const entity of this.entities) {
      this.update(entity, playerBounds);
      this.resolveImpact(entity, now);
    }
    // Resolving a hit can shift the next source in the entity list. Process any
    // remaining asteroid hits so adjacent rockets can both count in this frame.
    for (const [sourceId, targets] of this.impactTargets) {
      const source = this.entities.find((entity) => entity.id === sourceId);
      if (!source) this.impactTargets.delete(sourceId);
      else if ((source.kind === 'rocket' || source.kind === 'player') && this.asteroid && targets.has(this.asteroid.id)) {
        this.resolveImpact(source, now);
      }
    }

    if (this.phase === 'playing') {
      // Keep the spawn cadence on the round clock even when movement is capped.
      this.asteroidSpawnIn = Math.max(0, this.asteroidSpawnIn - elapsedMs);
      if (!this.asteroid && this.asteroidSpawnIn === 0) this.spawnAsteroid();
    }
  }

  pressControl(key: Control): void {
    if (this.phase !== 'playing') return;

    switch (key) {
      case 'ArrowLeft': this.moveX = -PLAYER_SPEED; break;
      case 'ArrowUp': this.moveY = -PLAYER_SPEED; break;
      case 'ArrowRight': this.moveX = PLAYER_SPEED; break;
      case 'ArrowDown': this.moveY = PLAYER_SPEED; break;
      case ' ': this.fireRockets(); break;
    }
  }

  stopMoving(): void {
    this.moveX = 0;
    this.moveY = 0;
  }

  /** Normalize the touch offset so every nonzero deflection moves at the same speed. */
  setJoystick(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;

    const distance = Math.hypot(dx, dy);
    this.joystickMovement = distance > 0 && Number.isFinite(distance)
      ? { x: (dx / distance) * PLAYER_SPEED, y: (dy / distance) * PLAYER_SPEED }
      : undefined;
  }

  startJoystickFire(): void {
    if (this.phase !== 'playing' || this.joystickFireTimer !== undefined) return;

    this.fireRockets();
    this.joystickFireTimer = window.setInterval(() => this.fireRockets(), JOYSTICK_FIRE_INTERVAL);
  }

  stopJoystickFire(): void {
    window.clearInterval(this.joystickFireTimer);
    this.joystickFireTimer = undefined;
  }

  /**
   * Queue reports from a target's ImpactContext callback. Group target IDs by source so a
   * projectile overlapping several objects can resolve against one eligible target.
   */
  reportImpact(targetId: number, sources: string[]): void {
    if (this.phase === 'intro' || this.phase === 'results') return;

    for (const source of sources) {
      const sourceId = Number(source);
      if (!Number.isInteger(sourceId)) continue;

      // Both sprites can report the same overlap. Key asteroid hits by the
      // incoming rocket or player so each can damage the asteroid only once.
      const asteroidIsSource = sourceId === this.asteroid?.id;
      const movingSourceId = asteroidIsSource ? targetId : sourceId;
      const hitTargetId = asteroidIsSource ? sourceId : targetId;
      const targets = this.impactTargets.get(movingSourceId) ?? new Set<number>();
      targets.add(hitTargetId);
      this.impactTargets.set(movingSourceId, targets);
    }
  }

  /** Queue contact reported by the current player's dedicated pickup collider. */
  reportPickup(pickupId: number, playerId: number): void {
    if (this.phase === 'playing' && this.player.id === playerId) {
      this.pickupContacts.set(pickupId, playerId);
    }
  }

  /** Track enemy overlaps reported by the shield's broad ImpactContext collider. */
  reportShieldImpact(playerId: number, sources: string[]): void {
    if (this.phase !== 'playing' || !this.shieldActive || this.player.id !== playerId) return;

    const reported = new Set(sources.map(Number));
    for (const entity of this.entities) {
      if ((entity.kind === 'alien' || entity.kind === 'torpedo') && reported.has(entity.id)) {
        this.shieldContacts.add(entity.id);
      }
    }
  }

  /** Release round timers, queued impacts, and pooled objects when the scene unmounts. */
  dispose(): void {
    window.clearTimeout(this.alienSpawnTimer);
    window.clearTimeout(this.defeatTimer);
    this.alienSpawnTimer = undefined;
    this.defeatTimer = undefined;
    this.respawn = undefined;
    this.clearShield();
    this.clearEntities();
    this.availableAliens.length = 0;
    this.availableMissiles.length = 0;
    this.stopMoving();
    this.joystickMovement = undefined;
    this.stopJoystickFire();
    this.phase = 'intro';
  }

  private update(entity: Entity, playerBounds: PlayerBounds): void {
    switch (entity.kind) {
      case 'player': {
        if (this.playerEntering) break;

        const moveX = this.joystickMovement?.x ?? this.moveX;
        const moveY = this.joystickMovement?.y ?? this.moveY;
        // Invert the portrait quarter-turn to keep keyboard and touch movement screen-relative.
        const worldMoveX = this.portrait ? -moveY : moveX;
        const worldMoveY = this.portrait ? moveX : moveY;
        entity.x = clamp(entity.x + worldMoveX, 30, this.width - 30 - playerBounds.width);
        entity.y = clamp(entity.y + worldMoveY, 10, this.height - 10 - playerBounds.height);
        break;
      }
      case 'alien':
        this.updateAlien(entity);
        break;
      case 'rocket':
        entity.x += 15;
        if (entity.x >= this.width + ROCKET_EXHAUST_LENGTH) this.remove(entity);
        break;
      case 'torpedo':
        entity.x -= 15;
        if (entity.x + hitBoxes.torpedo.width <= 0) this.remove(entity);
        break;
      case 'asteroid':
      case 'life':
      case 'shield':
      case 'explosion':
        break;
    }
  }

  /** Start steering once the alien enters the playfield and turn inward at the side boundaries. */
  private updateAlien(alien: Alien): void {
    if (alien.x >= this.width) return;

    const maxY = this.alienMaxY;
    alien.y = clamp(alien.y + alien.direction, ALIEN_EDGE_INSET, maxY);
    if (alien.y === ALIEN_EDGE_INSET) alien.direction = 1;
    else if (alien.y === maxY) alien.direction = -1;

    if (alien.changeCounter === 10) {
      if (Math.round(Math.random() * 10000) % alien.steer === 0) alien.direction *= -1;
      alien.changeCounter = 0;
    }
    alien.changeCounter++;

    if (alien.x + ALIEN_SIZE.width <= 0) this.remove(alien);
  }

  private resolveImpact(source: Entity, now: number): void {
    const targets = this.impactTargets.get(source.id);
    if (!targets) return;
    this.impactTargets.delete(source.id);
    if (source.kind === 'asteroid' || source.kind === 'explosion' || source.kind === 'life' || source.kind === 'shield') return;
    const playerProtected = this.playerInvulnerable || this.shieldActive;
    if (playerProtected && source.kind === 'player') return;

    // Choose the first eligible target after shield contacts have been resolved.
    const target = this.entities.find((entity): entity is CollidableEntity =>
      entity.kind !== 'explosion'
        && entity.kind !== 'life'
        && entity.kind !== 'shield'
        && targets.has(entity.id)
        && (entity.kind === 'asteroid'
          ? source.kind === 'rocket' || source.kind === 'player'
          : entity.kind !== friendlyMissilePairs[source.kind])
        && !(playerProtected && entity.kind === 'player'),
    );
    if (!target) return;

    if (target.kind === 'asteroid') {
      // Award a lethal ram before the player's impact can freeze the final score.
      const destroyed = this.damageAsteroid(target, source.kind === 'player' ? 3 : 1);
      this.impact(source, now);
      if (destroyed) this.tryDropPickup(target.x, target.y);
      return;
    }

    if (this.phase === 'playing' && (source.kind === 'rocket' || target.kind === 'rocket')) {
      const destroyed = source.kind === 'rocket' ? target : source;
      if (destroyed.kind === 'torpedo') this.score += 1;
      if (destroyed.kind === 'alien') this.score += 10;
    }

    this.impact(target, now);
    this.impact(source, now);
  }

  private impact(entity: ShipOrMissile, now: number): void {
    if (entity.kind === 'player' || entity.kind === 'alien') {
      const box = hitBoxes[entity.kind];
      this.spawnExplosion(entity.x + box.x + box.width / 2, entity.y + box.y + box.height / 2);
    }

    this.remove(entity);
    if (entity.kind !== 'player') return;

    this.lives--;
    if (this.lives === 0) {
      this.defeat();
    } else {
      this.respawn = { startedAt: now, elapsed: 0 };
      this.placePlayer(-PLAYER_SIZE.width);
    }
  }

  private spawnExplosion(x: number, y: number): void {
    this.entities.push({ kind: 'explosion', id: this.nextId++, x, y, remainingMs: EXPLOSION_DURATION_MS });
  }

  private randomAsteroidDelay(): number {
    return ASTEROID_MIN_SPAWN_DELAY
      + Math.round(Math.random() * (ASTEROID_MAX_SPAWN_DELAY - ASTEROID_MIN_SPAWN_DELAY));
  }

  private spawnAsteroid(): void {
    const inset = ASTEROID_RADIUS + ALIEN_EDGE_INSET;
    const startX = this.width + ASTEROID_RADIUS;
    const asteroid: Asteroid = {
      kind: 'asteroid',
      id: this.nextId++,
      x: startX,
      y: inset + Math.random() * Math.max(0, this.height - 2 * inset),
      rotation: 0,
      hits: 0,
      flashFrames: 0,
      startX,
    };

    this.asteroid = asteroid;
    this.asteroidSpawnIn = this.randomAsteroidDelay();
    this.entities.push(asteroid);
  }

  /** Tie the turn to distance from entry so frame-rate changes preserve one full rotation. */
  private advanceAsteroid(asteroid: Asteroid, travel: number): void {
    asteroid.x = Math.max(-ASTEROID_RADIUS, asteroid.x - travel);
    asteroid.rotation = 2 * Math.PI * (asteroid.startX - asteroid.x) / (asteroid.startX + ASTEROID_RADIUS);
    asteroid.flashFrames = Math.max(0, asteroid.flashFrames - 1);
    if (asteroid.x === -ASTEROID_RADIUS) this.remove(asteroid);
  }

  private damageAsteroid(asteroid: Asteroid, hits: number): boolean {
    asteroid.hits += hits;
    asteroid.flashFrames = ASTEROID_FLASH_FRAMES;
    if (asteroid.hits < ASTEROID_HITS_TO_DESTROY) return false;

    if (this.phase === 'playing') this.score += ASTEROID_SCORE;
    this.spawnExplosion(asteroid.x, asteroid.y);
    this.remove(asteroid);
    return true;
  }

  /** A 66% drop roll selects one pickup. A capped life roll awards a shield. */
  private tryDropPickup(x: number, y: number): void {
    if (this.phase !== 'playing') return;

    const roll = Math.random();
    if (roll < LIFE_DROP_CHANCE && this.lives < MAX_LIVES) {
      this.entities.push({ kind: 'life', id: this.nextId++, x, y });
    } else if (roll < LIFE_DROP_CHANCE + SHIELD_DROP_CHANCE) {
      this.entities.push({ kind: 'shield', id: this.nextId++, x, y });
    }
  }

  /** Resolve pickups before combat so protection begins on the collection frame. */
  private advancePickup(pickup: Pickup, travel: number, now: number): void {
    if (this.phase === 'playing' && this.pickupContacts.get(pickup.id) === this.player.id) {
      if (pickup.kind === 'life') {
        this.lives = Math.min(MAX_LIVES, this.lives + 1);
      } else {
        this.shieldExpiresAt = now + SHIELD_DURATION_MS;
        this.shieldRemainingMs = SHIELD_DURATION_MS;
      }
      this.remove(pickup);
      return;
    }

    pickup.x -= travel;
    if (pickup.x <= -PICKUP_EXIT_MARGIN) this.remove(pickup);
  }

  private advanceShield(now: number): void {
    if (this.shieldExpiresAt === undefined) return;

    this.shieldRemainingMs = Math.max(0, this.shieldExpiresAt - now);
    if (!this.shieldActive) this.clearShield();
  }

  private clearShield(): void {
    this.shieldExpiresAt = undefined;
    this.shieldRemainingMs = 0;
    this.shieldContacts.clear();
  }

  private resolveShieldImpacts(now: number): void {
    const { id, x, y } = this.player;
    const centerX = x + PLAYER_SIZE.width / 2;
    const centerY = y + PLAYER_SIZE.height / 2;
    const playerTargets = this.impactTargets.get(id);
    const radius = PLAYER_SHIELD_RADIUS;

    for (let index = this.entities.length - 1; index >= 0; index--) {
      const enemy = this.entities[index];
      if (enemy.kind !== 'alien' && enemy.kind !== 'torpedo') continue;

      const hullContact = playerTargets?.has(enemy.id) || this.impactTargets.get(enemy.id)?.has(id);
      if (!hullContact) {
        if (!this.shieldContacts.has(enemy.id)) continue;

        const box = hitBoxes[enemy.kind];
        const left = enemy.x + box.x;
        const top = enemy.y + box.y;
        const dx = Math.max(left - centerX, centerX - left - box.width, 0);
        const dy = Math.max(top - centerY, centerY - top - box.height, 0);
        // Keep candidates in the square broad phase so they can reach the circle on a later frame.
        if (dx > radius || dy > radius) this.shieldContacts.delete(enemy.id);
        if (dx * dx + dy * dy > radius * radius) continue;
      }

      this.score += enemy.kind === 'alien' ? 10 : 1;
      this.impact(enemy, now);
    }
  }

  private placePlayer(x: number): void {
    this.player = { kind: 'player', id: this.nextId++, x, y: this.playerCenterY() };
    this.entities.push(this.player);
  }

  private playerCenterY(): number {
    return Math.round((this.height - PLAYER_SIZE.height) / 2);
  }

  /**
   * Fly the replacement ship in from offscreen. Movement and firing unlock after entry,
   * and the ship keeps blinking with collision immunity until the full respawn window ends.
   */
  private advanceRespawn(now: number): void {
    if (!this.respawn) return;

    const elapsed = now - this.respawn.startedAt;
    if (this.playerEntering) {
      const progress = Math.min(elapsed / RESPAWN_ENTRY_DURATION, 1);
      this.player.x = -PLAYER_SIZE.width + (this.playerStartX + PLAYER_SIZE.width) * progress;
      this.player.y = this.playerCenterY();
    }

    this.respawn.elapsed = elapsed;
    if (elapsed >= RESPAWN_INVULNERABILITY_DURATION) this.respawn = undefined;
  }

  /** Freeze the score, cancel spawns and firing, and show the final explosion before results. */
  private defeat(): void {
    this.phase = 'defeat';
    this.clearShield();
    this.stopMoving();
    this.joystickMovement = undefined;
    this.stopJoystickFire();
    window.clearTimeout(this.alienSpawnTimer);
    this.alienSpawnTimer = undefined;
    for (const entity of this.entities) {
      if (entity.kind === 'alien') this.stopAlienFire(entity);
    }
    this.defeatTimer = window.setTimeout(() => {
      this.clearEntities();
      this.phase = 'results';
      this.defeatTimer = undefined;
    }, 2000);
  }

  private get alienGap(): number {
    return ALIEN_GAP_PX / this.scale;
  }

  /** Time for a new hull to move in from offscreen and clear the entry edge by one gap. */
  private get minAlienSpawnDelay(): number {
    return Math.ceil((ALIEN_SPAWN_OFFSET + ALIEN_SIZE.width + this.alienGap) / ALIEN_SPEED);
  }

  /**
   * Increase spawn frequency as the round progresses. Cap the active ships by how many
   * hulls and gaps fit along the flight axis, then check whether the entry edge is clear.
   * @param delay Current interval in the spawn ramp, in milliseconds.
   * @param wait Actual delay before the next check, which can be a shorter clearance retry.
   */
  private scheduleAlienSpawn(
    delay = INITIAL_ALIEN_SPAWN_DELAY,
    wait = Math.max(this.minAlienSpawnDelay, delay),
  ): void {
    this.alienSpawnTimer = window.setTimeout(() => {
      if (this.phase !== 'playing') return;

      const gap = this.alienGap;
      const capacity = Math.floor((this.width + gap) / (ALIEN_SIZE.width + gap));
      const aliens = this.entities.filter((entity) => entity.kind === 'alien' && entity.x + ALIEN_SIZE.width > 0);
      if (aliens.length < capacity) {
        const clearX = this.width - ALIEN_SIZE.width - gap;
        const remaining = aliens.reduce((distance, alien) => Math.max(distance, alien.x - clearX), 0);
        if (remaining > 0) {
          // A slow frame or a resize can leave the entry edge occupied after the timer.
          this.scheduleAlienSpawn(delay, Math.ceil(Math.max(FRAME_DURATION, remaining / ALIEN_SPEED)));
          return;
        }
        this.spawnAlien();
      }

      this.scheduleAlienSpawn(Math.max(this.minAlienSpawnDelay, delay - ALIEN_SPAWN_DELAY_STEP));
    }, wait);
  }

  private get alienMaxY(): number {
    return Math.max(ALIEN_EDGE_INSET, this.height - ALIEN_EDGE_INSET - ALIEN_SIZE.height);
  }

  /** Draw an unused band, then pick a random position within it to spread entries across the edge. */
  private takeAlienEntryY(): number {
    if (this.alienEntryBands.length === 0) {
      for (let band = 0; band < ALIEN_ENTRY_BANDS; band++) this.alienEntryBands.push(band);
    }
    const index = Math.floor(Math.random() * this.alienEntryBands.length);
    const [band] = this.alienEntryBands.splice(index, 1);
    const position = (band + Math.random()) / ALIEN_ENTRY_BANDS;
    return ALIEN_EDGE_INSET + position * (this.alienMaxY - ALIEN_EDGE_INSET);
  }

  private spawnAlien(): void {
    const alien: Alien = this.availableAliens.pop() ?? {
      kind: 'alien',
      id: 0,
      x: 0,
      y: 0,
      direction: 0,
      steer: 0,
      changeCounter: 0,
    };
    alien.id = this.nextId++;
    alien.x = this.width + ALIEN_SPAWN_OFFSET;
    alien.y = this.takeAlienEntryY();
    alien.direction = Math.round(Math.random() * 100) % 2 === 0 ? 1 : -1;
    alien.steer = Math.round(Math.random() * 50) + 10;
    alien.changeCounter = 0;
    this.entities.push(alien);
    this.scheduleAlienShot(alien);
  }

  /**
   * Pick a fresh delay for each shot. Its upper limit falls from 1,000 ms to 400 ms
   * over three minutes of play, while the 200 ms lower limit stays fixed.
   */
  private scheduleAlienShot(alien: Alien): void {
    const progress = Math.min(this.alienFireElapsed / ALIEN_SHOT_RAMP_MS, 1);
    const reduction = (ALIEN_INITIAL_MAX_SHOT_DELAY - ALIEN_FINAL_MAX_SHOT_DELAY) * progress;
    const maxDelay = Math.round(ALIEN_INITIAL_MAX_SHOT_DELAY - reduction);
    const delay = ALIEN_MIN_SHOT_DELAY + Math.floor(Math.random() * (maxDelay - ALIEN_MIN_SHOT_DELAY + 1));
    const id = alien.id;
    const timer = window.setTimeout(() => {
      // Only the pending shot for this spawn may fire, even if the ship object was reused.
      if (alien.id !== id || alien.shootTimer !== timer) return;
      this.spawnMissile('torpedo', alien.x - 10, alien.y + ALIEN_SIZE.height / 2 - 10);
      this.scheduleAlienShot(alien);
    }, delay);
    alien.shootTimer = timer;
  }

  private stopAlienFire(alien: Alien): void {
    window.clearTimeout(alien.shootTimer);
    alien.shootTimer = undefined;
  }

  private fireRockets(): void {
    if (this.phase !== 'playing' || this.playerEntering) return;

    const { x, y } = this.player;
    this.spawnMissile('rocket', x + 95, y + 5);
    this.spawnMissile('rocket', x + 95, y + 85);
  }

  private spawnMissile(kind: Missile['kind'], x: number, y: number): void {
    const missile = this.availableMissiles.pop() ?? { kind, id: 0, x: 0, y: 0 };
    missile.kind = kind;
    missile.id = this.nextId++;
    missile.x = x;
    missile.y = y;
    this.entities.push(missile);
  }

  private remove(entity: Entity): void {
    const index = this.entities.indexOf(entity);
    if (index < 0) return;

    this.entities.splice(index, 1);
    this.recycle(entity);
  }

  /**
   * Discard impacts queued from the departing object and cancel alien fire before pooling.
   * Pooled records receive fresh IDs on spawn so delayed callbacks cannot hit a later occupant.
   */
  private recycle(entity: Entity): void {
    this.impactTargets.delete(entity.id);
    this.shieldContacts.delete(entity.id);
    if (entity.kind === 'asteroid') {
      this.asteroid = undefined;
    } else if (entity.kind === 'alien') {
      this.stopAlienFire(entity);
      if (this.availableAliens.length < MAX_POOLED_ENTITIES) this.availableAliens.push(entity);
    } else if (entity.kind === 'rocket' || entity.kind === 'torpedo') {
      if (this.availableMissiles.length < MAX_POOLED_ENTITIES) this.availableMissiles.push(entity);
    }
  }

  private clearEntities(): void {
    for (const entity of this.entities) this.recycle(entity);
    this.entities.length = 0;
    this.impactTargets.clear();
    this.pickupContacts.clear();
    this.shieldContacts.clear();
  }
}
