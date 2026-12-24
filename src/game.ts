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

export type CollidableEntity = Player | Alien | Missile;
export type Entity = CollidableEntity | Explosion;

type Control = 'ArrowLeft' | 'ArrowUp' | 'ArrowRight' | 'ArrowDown' | ' ';

export const PLAYER_SIZE: Readonly<PlayerBounds> = { width: 140, height: 118 };
export const ALIEN_SIZE: Readonly<PlayerBounds> = { width: 140, height: 115 };
export const EXPLOSION_TIMING = { emission: 0.3, particles: 0.8 } as const;
export const PLAYER_START_X = 30;
export const MOBILE_JOYSTICK_RADIUS = PLAYER_SIZE.width;
export const MOBILE_JOYSTICK_INSET = MOBILE_JOYSTICK_RADIUS + 10;
const MOBILE_PLAYER_START_X = MOBILE_JOYSTICK_INSET + MOBILE_JOYSTICK_RADIUS + 20;
const PLAYER_SPEED = 5;
const STARTING_LIVES = 3;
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
const EXPLOSION_DURATION_MS = (EXPLOSION_TIMING.emission + EXPLOSION_TIMING.particles) * 1000;
const MAX_POOLED_ENTITIES = 64;
// Allow the rocket's short exhaust trail to clear the edge after its hull.
const ROCKET_EXHAUST_LENGTH = 30;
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
} satisfies Record<CollidableEntity['kind'], CollidableEntity['kind']>;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(minimum, value), maximum);
}

export class Game {
  phase: Phase = 'intro';
  score = 0;
  lives = STARTING_LIVES;
  player: Player = { kind: 'player', id: 0, x: PLAYER_START_X, y: 241 };
  readonly entities: Entity[] = [];
  readonly background = { galaxy: 0, slowStars: 0, fastStars: 0 };

  private readonly impactTargets = new Map<number, Set<number>>();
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
  private defeatTimer?: number;

  get playerAlpha(): number {
    return this.respawn && Math.floor(this.respawn.elapsed / RESPAWN_BLINK_INTERVAL) % 2 === 1 ? 0.5 : 1;
  }

  get playerInvulnerable(): boolean {
    return this.respawn !== undefined;
  }

  private get playerEntering(): boolean {
    return this.respawn !== undefined && this.respawn.elapsed < RESPAWN_ENTRY_DURATION;
  }

  start(mobile = false): void {
    if (this.phase !== 'intro') return;

    this.score = 0;
    this.lives = STARTING_LIVES;
    this.alienEntryBands.length = 0;
    this.alienFireElapsed = 0;
    this.playerStartX = mobile ? MOBILE_PLAYER_START_X : PLAYER_START_X;
    this.phase = 'playing';
    this.placePlayer(this.playerStartX);
    this.scheduleAlienSpawn();
  }

  resize(width: number, height: number, portrait: boolean, scale = 1): void {
    this.width = width;
    this.height = height;
    this.portrait = portrait;
    this.scale = scale;
    this.impactTargets.clear();
  }

  backToIntro(): void {
    if (this.phase === 'results') this.phase = 'intro';
  }

  step(playerBounds: PlayerBounds = PLAYER_SIZE, now = performance.now(), elapsedMs = FRAME_DURATION): void {
    if (this.phase === 'intro' || this.phase === 'results') return;

    if (this.phase === 'playing') this.alienFireElapsed += elapsedMs;
    this.advanceRespawn(now);
    this.background.galaxy -= 0.05;
    this.background.slowStars -= 1;
    this.background.fastStars -= 15;

    // Advance all alien hulls together so an impact cannot interrupt their spacing.
    const alienTravel = ALIEN_SPEED * Math.min(elapsedMs, MAX_ALIEN_STEP_MS);
    for (let index = this.entities.length - 1; index >= 0; index--) {
      const entity = this.entities[index];
      if (entity.kind === 'alien') entity.x -= alienTravel;
      if (entity.kind === 'explosion') {
        entity.remainingMs -= elapsedMs;
        if (entity.remainingMs <= 0) this.remove(entity);
      }
    }

    // Impacts can remove the current entity or append an explosion during this pass.
    for (const entity of this.entities) {
      this.update(entity, playerBounds);
      this.resolveImpact(entity, now);
    }
    // Removing an entity during a pass can defer the next source until the following frame.
    for (const sourceId of this.impactTargets.keys()) {
      if (!this.entities.some((entity) => entity.id === sourceId)) this.impactTargets.delete(sourceId);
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

  reportImpact(targetId: number, sources: string[]): void {
    if (this.phase === 'intro' || this.phase === 'results') return;

    // The target's ImpactContext callback reports the IDs of sources that hit it.
    for (const source of sources) {
      const sourceId = Number(source);
      if (!Number.isInteger(sourceId)) continue;

      const targets = this.impactTargets.get(sourceId) ?? new Set<number>();
      targets.add(targetId);
      this.impactTargets.set(sourceId, targets);
    }
  }

  dispose(): void {
    window.clearTimeout(this.alienSpawnTimer);
    window.clearTimeout(this.defeatTimer);
    this.alienSpawnTimer = undefined;
    this.defeatTimer = undefined;
    this.respawn = undefined;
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
      case 'explosion':
        break;
    }
  }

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
    if (!targets || source.kind === 'explosion') return;
    this.impactTargets.delete(source.id);
    if (this.playerInvulnerable && source.kind === 'player') return;

    // Preserve stage order when more than one target reports the same source.
    const target = this.entities.find((entity): entity is CollidableEntity =>
      entity.kind !== 'explosion'
        && targets.has(entity.id)
        && entity.kind !== friendlyMissilePairs[source.kind]
        && !(this.playerInvulnerable && entity.kind === 'player'),
    );
    if (!target) return;

    if (this.phase === 'playing' && (source.kind === 'rocket' || target.kind === 'rocket')) {
      const destroyed = source.kind === 'rocket' ? target : source;
      if (destroyed.kind === 'torpedo') this.score += 1;
      if (destroyed.kind === 'alien') this.score += 10;
    }

    this.impact(target, now);
    this.impact(source, now);
  }

  private impact(entity: CollidableEntity, now: number): void {
    if (entity.kind === 'player' || entity.kind === 'alien') {
      const box = hitBoxes[entity.kind];
      this.entities.push({
        kind: 'explosion',
        id: this.nextId++,
        x: entity.x + box.x + box.width / 2,
        y: entity.y + box.y + box.height / 2,
        remainingMs: EXPLOSION_DURATION_MS,
      });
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

  private placePlayer(x: number): void {
    this.player = { kind: 'player', id: this.nextId++, x, y: this.playerCenterY() };
    this.entities.push(this.player);
  }

  private playerCenterY(): number {
    return Math.round((this.height - PLAYER_SIZE.height) / 2);
  }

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

  private defeat(): void {
    this.phase = 'defeat';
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

  private get minAlienSpawnDelay(): number {
    return Math.ceil((ALIEN_SPAWN_OFFSET + ALIEN_SIZE.width + this.alienGap) / ALIEN_SPEED);
  }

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

  private takeAlienEntryY(): number {
    // Use every band in a random order before filling the entry edge again.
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

  private scheduleAlienShot(alien: Alien): void {
    const progress = Math.min(this.alienFireElapsed / ALIEN_SHOT_RAMP_MS, 1);
    const reduction = (ALIEN_INITIAL_MAX_SHOT_DELAY - ALIEN_FINAL_MAX_SHOT_DELAY) * progress;
    const maxDelay = Math.round(ALIEN_INITIAL_MAX_SHOT_DELAY - reduction);
    const delay = ALIEN_MIN_SHOT_DELAY + Math.floor(Math.random() * (maxDelay - ALIEN_MIN_SHOT_DELAY + 1));
    const id = alien.id;
    const timer = window.setTimeout(() => {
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

  private recycle(entity: Entity): void {
    // IDs follow a spawn, so delayed reports cannot target a recycled object.
    this.impactTargets.delete(entity.id);
    if (entity.kind === 'alien') {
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
  }
}
