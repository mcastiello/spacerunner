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
type Torpedo = EntityPosition & { kind: 'torpedo'; firedBy: number };
type Explosion = EntityPosition & { kind: 'explosion' };

interface Alien extends EntityPosition {
  kind: 'alien';
  direction: number;
  steer: number;
  changeCounter: number;
  shootTimer: number;
}

export type CollidableEntity = Player | Alien | Rocket | Torpedo;
export type Entity = CollidableEntity | Explosion;

type Control = 'ArrowLeft' | 'ArrowUp' | 'ArrowRight' | 'ArrowDown' | ' ';

const PLAYER_SIZE = { width: 140, height: 118 };
const ALIEN_HEIGHT = 115;
export const hitBoxes = {
  player: { x: 35, y: 30, width: 50, height: 59 },
  alien: { x: 35, y: 29, width: 70, height: 58 },
  rocket: { x: 0, y: 0, width: 46, height: 30 },
  torpedo: { x: 0, y: 0, width: 42, height: 24 },
};

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(minimum, value), maximum);
}

export class Game {
  phase: Phase = 'intro';
  readonly player: Player = { kind: 'player', id: 0, x: 30, y: 241 };
  readonly entities: Entity[] = [];
  readonly background = { galaxy: 0, slowStars: 0, fastStars: 0 };

  private readonly impactTargets = new Map<number, Set<number>>();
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
      this.resolveImpact(entity, playerBounds);
    }
    // Removing an entity during a pass can defer the next source until the following frame.
    for (const sourceId of this.impactTargets.keys()) {
      if (!this.entities.some((entity) => entity.id === sourceId)) this.impactTargets.delete(sourceId);
    }
  }

  pressControl(key: Control): void {
    if (this.phase !== 'playing') return;

    switch (key) {
      case 'ArrowLeft': this.moveX = -5; break;
      case 'ArrowUp': this.moveY = -5; break;
      case 'ArrowRight': this.moveX = 5; break;
      case 'ArrowDown': this.moveY = 5; break;
      case ' ': {
        const { x, y } = this.player;
        this.spawnMissile({ kind: 'rocket', x: x + 95, y: y + 5 });
        this.spawnMissile({ kind: 'rocket', x: x + 95, y: y + 85 });
        break;
      }
    }
  }

  stopMoving(): void {
    this.moveX = 0;
    this.moveY = 0;
  }

  reportImpact(targetId: number, sources: string[]): void {
    if (this.phase === 'intro') return;

    // The target's ImpactContext callback reports the IDs of sources that hit it.
    for (const source of sources) {
      const sourceId = Number(source);
      const targets = this.impactTargets.get(sourceId) ?? new Set<number>();
      targets.add(targetId);
      this.impactTargets.set(sourceId, targets);
    }
  }

  dispose(): void {
    window.clearInterval(this.alienSpawnTimer);
    window.clearTimeout(this.returnToIntroTimer);
    this.alienSpawnTimer = undefined;
    this.returnToIntroTimer = undefined;
    this.clearEntities();
    this.stopMoving();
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

  private resolveImpact(source: Entity, playerBounds: PlayerBounds): void {
    const targets = this.impactTargets.get(source.id);
    if (!targets || source.kind === 'explosion') return;
    this.impactTargets.delete(source.id);

    // Preserve stage order when more than one target reports the same source.
    // The impact registry can report the torpedo and its launcher from different frames.
    const target = this.entities.find((entity) =>
      targets.has(entity.id)
      && !(source.kind === 'torpedo' && source.firedBy === entity.id)
      && !(entity.kind === 'torpedo' && entity.firedBy === source.id),
    );
    if (!target || target.kind === 'explosion') return;

    this.impact(target, playerBounds);
    this.impact(source, playerBounds);
  }

  private impact(entity: CollidableEntity, playerBounds: PlayerBounds): void {
    if (entity.kind === 'player' || entity.kind === 'alien') {
      const box = hitBoxes[entity.kind];
      this.entities.push({
        kind: 'explosion',
        id: this.nextId++,
        x: entity.x + box.x + box.width / 2,
        y: entity.y + box.y + box.height / 2,
      });
    }

    if (entity.kind === 'player') {
      this.stopMoving();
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
        this.spawnMissile({
          kind: 'torpedo',
          x: alien.x - 10,
          y: alien.y + ALIEN_HEIGHT / 2 - 10,
          firedBy: alien.id,
        });
      }, 200 + Math.round(Math.random() * 1000)),
    };
    this.entities.push(alien);
  }

  private spawnMissile(missile: Omit<Rocket, 'id'> | Omit<Torpedo, 'id'>): void {
    this.entities.push({ ...missile, id: this.nextId++ });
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
    this.impactTargets.clear();
  }
}
