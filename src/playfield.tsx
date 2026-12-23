import { AnimationContext, PixiContainer, PixiSprite, PixiTilingSprite, type ParentContext } from '@mcastiello/pixi-reactive';
import { PixiParticles } from '@mcastiello/pixi-reactive-particles';
import { useCallback, useContext, useState, type ContextType, type ReactNode, type RefObject } from 'react';
import { explosion, rocketThruster, shipThruster } from './effects';
import { hitBoxes, type CollidableEntity, type Entity, type Game, type PlayerBounds } from './game';

export type PlayerContainer = ContextType<typeof ParentContext>['parent'];

interface ExhaustParticle {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  texture: { orig: PlayerBounds };
}

const hullTextures = {
  player: 'spaceship',
  alien: 'enemy-ship',
  rocket: 'large-missile',
  torpedo: 'enemy-missile',
};

const shipSize = { width: 140, height: 118 };
const pausedAnimation = {
  frameId: 0,
  elapsed: 0,
  fps: 0,
  averageFps: 0,
  minFps: 0,
  maxFps: 0,
  history: [],
};

export function ParticleAnimation({ active, children }: { active: boolean; children: ReactNode }) {
  const animation = useContext(AnimationContext);
  return (
    <AnimationContext.Provider value={active ? animation : pausedAnimation}>
      {children}
    </AnimationContext.Provider>
  );
}

function isParticleBatch(batch: PlayerContainer): batch is PlayerContainer & { particleChildren: ExhaustParticle[] } {
  return 'particleChildren' in batch && Array.isArray(batch.particleChildren);
}

export function playerBounds(ship: PlayerContainer | null): PlayerBounds {
  if (!ship) return shipSize;

  // PixiJS particle batches skip automatic bounds. The original ship's
  // movement limits include the exhaust, so measure it in ship coordinates.
  let left = 0;
  let right = shipSize.width;
  let top = 0;
  let bottom = shipSize.height;

  for (const child of ship.children) {
    for (const batch of child.children) {
      if (!isParticleBatch(batch)) continue;

      for (const particle of batch.particleChildren) {
        const halfWidth = particle.texture.orig.width * particle.scaleX / 2;
        const halfHeight = particle.texture.orig.height * particle.scaleY / 2;
        const cos = Math.abs(Math.cos(particle.rotation));
        const sin = Math.abs(Math.sin(particle.rotation));
        const extentX = halfWidth * cos + halfHeight * sin;
        const extentY = halfWidth * sin + halfHeight * cos;

        left = Math.min(left, particle.x - extentX);
        right = Math.max(right, particle.x + extentX);
        top = Math.min(top, particle.y - extentY);
        bottom = Math.max(bottom, particle.y + extentY);
      }
    }
  }

  return { width: right - left, height: bottom - top };
}

export function Playfield({ game, ship }: { game: Game; ship: RefObject<PlayerContainer | null> }) {
  const { phase, player, entities, background } = game;
  const playing = phase === 'playing';
  return (
    <PixiContainer visible={phase !== 'intro'} zIndex={0} name="playfield">
      <PixiTilingSprite texture="galaxy" width={800} height={600} tileX={background.galaxy} zIndex={0} />
      <PixiTilingSprite texture="slow-stars" width={800} height={600} tileX={background.slowStars} zIndex={1} />
      <PixiTilingSprite texture="fast-stars" width={800} height={600} tileX={background.fastStars} alpha={0.7} zIndex={2} />
      <PixiContainer name="player" x={player.x} y={player.y} visible={playing} sortableChildren zIndex={3}>
        <ParticleAnimation active={playing}>
          <PixiParticles
            textures="particle fire"
            config={shipThruster}
            emit={playing}
            onAdded={(parent: PlayerContainer) => { ship.current = parent; }}
            onRemoved={() => { ship.current = null; }}
            zIndex={0}
          />
        </ParticleAnimation>
        {playing && <Hull game={game} entity={player} />}
      </PixiContainer>
      {entities.map((entity) => entity.kind !== 'player' && <Actor key={entity.id} entity={entity} game={game} />)}
    </PixiContainer>
  );
}

function Actor({ entity, game }: { entity: Exclude<Entity, { kind: 'player' }>; game: Game }) {
  const { kind, id, x, y } = entity;
  return (
    <PixiContainer x={x} y={y} name={kind} zIndex={id + 3}>
      {kind === 'rocket' && <PixiParticles textures="particle" config={rocketThruster} zIndex={0} />}
      {kind !== 'explosion' && <Hull game={game} entity={entity} />}
      {kind === 'explosion' && <PixiParticles textures="particle" config={explosion} />}
    </PixiContainer>
  );
}

function Hull({ game, entity }: { game: Game; entity: CollidableEntity }) {
  const { id, kind } = entity;
  const [attached, setAttached] = useState(false);
  const reportImpact = useCallback((sources: string[]) => game.reportImpact(id, sources), [game, id]);

  return (
    <PixiSprite
      texture={hullTextures[kind]}
      zIndex={1}
      onAdded={() => setAttached(true)}
      impactArea={attached ? hitBoxes[kind] : undefined}
      impactClassName={String(id)}
      detectImpacts={attached}
      onImpact={reportImpact}
    />
  );
}
