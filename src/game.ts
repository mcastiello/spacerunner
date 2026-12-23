export type Phase = 'intro' | 'playing' | 'defeat';

export interface PlayerBounds {
  width: number;
  height: number;
}

interface Position {
  x: number;
  y: number;
}

interface EntityPosition extends Position {
  readonly id: number;
}

type Player = EntityPosition & { kind: 'player' };
type Rocket = EntityPosition & { kind: 'rocket' };
type Torpedo = EntityPosition & { kind: 'torpedo' };
type Explosion = EntityPosition & { kind: 'explosion' };

interface Alien extends EntityPosition {
  kind: 'alien';
  direction: number;
  steer: number;
  changeCounter: number;
  shootTimer: number;
}

export type Entity = Player | Alien | Rocket | Torpedo | Explosion;

type HitBox = Position & PlayerBounds;

const PLAYER_SIZE = { width: 140, height: 118 };
const ALIEN_HEIGHT = 115;
const HIT_BOXES = {
  player: { x: 35, y: 30, width: 50, height: 59 },
  alien: { x: 35, y: 29, width: 70, height: 58 },
  rocket: { x: 0, y: 0, width: 46, height: 30 },
  torpedo: { x: 0, y: 0, width: 42, height: 24 },
};

function hitBox(entity: Entity): HitBox | undefined {
  if (entity.kind === 'explosion') return;

  const box = HIT_BOXES[entity.kind];
  return { ...box, x: box.x + entity.x, y: box.y + entity.y };
}

function contains(box: HitBox, x: number, y: number): boolean {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

function hits(source: HitBox, target: HitBox): boolean {
  return contains(target, source.x, source.y)
    || contains(target, source.x, source.y + source.height)
    || contains(target, source.x + source.width, source.y + source.height)
    || contains(target, source.x + source.width, source.y);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(minimum, value), maximum);
}

export class Game {
  phase: Phase = 'intro';
  readonly player: Player = { kind: 'player', id: 0, x: 30, y: 241 };
  readonly entities: Entity[] = [];
  readonly background = { galaxy: 0, slowStars: 0, fastStars: 0 };

  private nextId = 1;
  private moveX = 0;
  private moveY = 0;
  private alienSpawnTimer?: number;
  private returnToIntroTimer?: number;

  start(): void {
    if (this.phase !== 'intro') return;

    this.phase = 'playing';
    this.entities.push(this.player);
    this.alienSpawnTimer = window.setInterval(() => this.spawnAlien(), 2000);
  }

  step(playerBounds: PlayerBounds = PLAYER_SIZE): void {
    if (this.phase === 'intro') return;

    this.background.galaxy -= 0.05;
    this.background.slowStars -= 1;
    this.background.fastStars -= 15;

    // Impacts can remove the current entity or append an explosion during this pass.
    for (const entity of this.entities) {
      this.update(entity, playerBounds);
      this.checkHits(entity, playerBounds);
    }
  }

  keyDown(event: KeyboardEvent): void {
    if (this.phase !== 'playing' || event.repeat) return;

    switch (event.key || event.code) {
      case 'ArrowLeft': this.moveX = -5; break;
      case 'ArrowUp': this.moveY = -5; break;
      case 'ArrowRight': this.moveX = 5; break;
      case 'ArrowDown': this.moveY = 5; break;
      case ' ':
      case 'Space': {
        const { x, y } = this.player;
        this.spawnMissile('rocket', x + 95, y + 5);
        this.spawnMissile('rocket', x + 95, y + 85);
        break;
      }
    }
  }

  keyUp(event: KeyboardEvent): void {
    switch (event.key || event.code) {
      case 'ArrowLeft':
      case 'ArrowUp':
      case 'ArrowRight':
      case 'ArrowDown':
        this.stopPlayer();
        break;
    }
  }

  dispose(): void {
    window.clearInterval(this.alienSpawnTimer);
    window.clearTimeout(this.returnToIntroTimer);
    this.alienSpawnTimer = undefined;
    this.returnToIntroTimer = undefined;
    this.clearEntities();
    this.stopPlayer();
    this.phase = 'intro';
  }

  private update(entity: Entity, playerBounds: PlayerBounds): void {
    switch (entity.kind) {
      case 'player':
        entity.x = clamp(entity.x + this.moveX, 30, 770 - playerBounds.width);
        entity.y = clamp(entity.y + this.moveY, 10, 590 - playerBounds.height);
        break;
      case 'alien':
        this.updateAlien(entity);
        break;
      case 'rocket':
      case 'torpedo':
        entity.x += entity.kind === 'rocket' ? 15 : -15;
        if (entity.x > 1000 || entity.x < -50) this.remove(entity);
        break;
      case 'explosion':
        break;
    }
  }

  private updateAlien(alien: Alien): void {
    alien.x -= 5;
    alien.y = clamp(alien.y + alien.direction, 10, 590 - ALIEN_HEIGHT);

    if (alien.changeCounter === 10) {
      if (Math.round(Math.random() * 10000) % alien.steer === 0) alien.direction *= -1;
      alien.changeCounter = 0;
    }
    alien.changeCounter++;

    if (alien.x < -150) this.remove(alien);
  }

  private checkHits(source: Entity, playerBounds: PlayerBounds): void {
    const sourceBox = hitBox(source);
    if (!sourceBox) return;

    for (const target of this.entities) {
      if (target === source) continue;

      const targetBox = hitBox(target);
      if (targetBox && hits(sourceBox, targetBox)) {
        this.impact(target, targetBox, playerBounds);
        this.impact(source, sourceBox, playerBounds);
        break;
      }
    }
  }

  private impact(entity: Entity, box: HitBox, playerBounds: PlayerBounds): void {
    if (entity.kind === 'player' || entity.kind === 'alien') {
      this.entities.push({
        kind: 'explosion',
        id: this.nextId++,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
      });
    }

    if (entity.kind === 'player') {
      this.stopPlayer();
      entity.x = 30;
      entity.y = Math.round(300 - playerBounds.height / 2);
      this.remove(entity);
      this.defeat();
      return;
    }

    this.remove(entity);
  }

  private defeat(): void {
    this.phase = 'defeat';
    window.clearInterval(this.alienSpawnTimer);
    this.alienSpawnTimer = undefined;
    this.returnToIntroTimer = window.setTimeout(() => {
      this.clearEntities();
      this.phase = 'intro';
      this.returnToIntroTimer = undefined;
    }, 2000);
  }

  private spawnAlien(): void {
    const alien: Alien = {
      kind: 'alien',
      id: this.nextId++,
      x: 850,
      y: Math.round((600 - ALIEN_HEIGHT) * Math.random()),
      direction: Math.round(Math.random() * 100) % 2 === 0 ? 1 : -1,
      steer: Math.round(Math.random() * 50) + 10,
      changeCounter: 0,
      shootTimer: window.setInterval(() => {
        this.spawnMissile('torpedo', alien.x - 10, alien.y + ALIEN_HEIGHT / 2 - 10);
      }, 200 + Math.round(Math.random() * 1000)),
    };
    this.entities.push(alien);
  }

  private spawnMissile(kind: 'rocket' | 'torpedo', x: number, y: number): void {
    this.entities.push({ kind, id: this.nextId++, x, y });
  }

  private stopPlayer(): void {
    this.moveX = 0;
    this.moveY = 0;
  }

  private remove(entity: Entity): void {
    const index = this.entities.indexOf(entity);
    if (index < 0) return;

    this.entities.splice(index, 1);
    if (entity.kind === 'alien') window.clearInterval(entity.shootTimer);
  }

  private clearEntities(): void {
    for (const entity of this.entities) {
      if (entity.kind === 'alien') window.clearInterval(entity.shootTimer);
    }
    this.entities.length = 0;
  }
}
