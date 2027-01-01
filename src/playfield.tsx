import { AnimationContext, BlendModes, PixiContainer, PixiSprite, PixiTilingSprite, type Area, type ParentContext } from '@mcastiello/pixi-reactive';
import { PixiParticles } from '@mcastiello/pixi-reactive-particles';
import { useCallback, useContext, useMemo, useState, type ContextType, type ReactNode, type RefObject } from 'react';
import { explosion, lifePickupGlow, rocketThruster, shieldPickupGlow, shipThruster } from './effects';
import {
  ALIEN_SIZE,
  ASTEROID_CRACK_HITS,
  ASTEROID_SIZE,
  hitBoxes,
  PLAYER_SHIELD_RADIUS,
  PLAYER_SIZE,
  type Asteroid,
  type CollidableEntity,
  type Entity,
  type Game,
  type LifePickup,
  type PlayerBounds,
  type ShieldPickup,
} from './game';
import { ShieldDisc } from './shield-visual';

export type PlayerContainer = ContextType<typeof ParentContext>['parent'];

interface ExhaustParticle {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  texture: { orig: PlayerBounds };
}

interface Viewport {
  width: number;
  height: number;
  scale: number;
  portrait: boolean;
}

const hulls = {
  player: { texture: 'spaceship', width: PLAYER_SIZE.width },
  alien: { texture: 'enemy-ship', width: ALIEN_SIZE.width },
  rocket: { texture: 'large-missile', width: hitBoxes.rocket.width },
  torpedo: { texture: 'enemy-missile', width: hitBoxes.torpedo.width },
};
const shipContactClasses = { player: 'player-hull', alien: 'alien-hull' };
const shipContactFilters = { player: [shipContactClasses.alien], alien: [shipContactClasses.player] };
const shipContactWidth = 108;
const shipContactHeight = 84;
const asteroidContactInset = 12;
const pickupClassPrefix = 'pickup:';
const inactiveShieldTargets = ['shield-no-target'];
const shieldBlinkWindowMs = 4000;
const shieldBlinkIntervalMs = 250;
const lifePulsePeriodMs = 2500;
const maxLifeHaloDiameter = 96;

const pausedAnimation = {
  frameId: 0,
  elapsed: 0,
  fps: 0,
  averageFps: 0,
  minFps: 0,
  maxFps: 0,
  history: [],
};

/** Supplies the shared frame clock to active emitters and freezes inactive ones in place. */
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

/** Measures the hull and exhaust in ship-local units for the player's movement limits. */
export function playerBounds(ship: PlayerContainer | null): PlayerBounds {
  if (!ship) return PLAYER_SIZE;

  // PixiJS particle batches skip automatic bounds. The original ship's
  // movement limits include the exhaust, so measure it in ship coordinates.
  let left = 0;
  let right = PLAYER_SIZE.width;
  let top = 0;
  let bottom = PLAYER_SIZE.height;

  for (const child of ship.children) {
    for (const batch of child.children) {
      if (!isParticleBatch(batch)) continue;

      for (const particle of batch.particleChildren) {
        const halfWidth = particle.texture.orig.width * particle.scaleX / 2;
        const halfHeight = particle.texture.orig.height * particle.scaleY / 2;
        // Project the rotated particle's half-width and half-height onto the ship's axes.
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

interface PlayfieldProps {
  game: Game;
  ship: RefObject<PlayerContainer | null>;
  viewport: Viewport;
  lifeIconHeight: number;
}

/**
 * Renders the game's active entities and scrolling background as Pixi scene nodes.
 * Each spawn has a unique ID, so retiring an entity unmounts its visuals and collision
 * registrations even when the game later reuses the underlying object.
 *
 * The simulation keeps positive X as the flight direction. In portrait, the playfield
 * rotates and shifts as a unit so positive X points toward the top of the screen.
 */
export function Playfield({ game, ship, viewport, lifeIconHeight }: PlayfieldProps) {
  const { phase, player, playerAlpha, entities, background } = game;
  const { width, height, portrait, scale } = viewport;
  const playing = phase === 'playing';
  const pickupClasses = entities
    .filter((entity) => entity.kind === 'life' || entity.kind === 'shield')
    .map((pickup) => `${pickupClassPrefix}${pickup.id}`);
  // Remount collision components when their registered geometry needs a new viewport transform.
  const impactLayout = `${width}:${height}:${scale}:${portrait}`;

  return (
    <PixiContainer
      visible={playing || phase === 'defeat'}
      y={portrait ? width * scale : 0}
      rotation={portrait ? -Math.PI / 2 : 0}
      scaleX={scale}
      scaleY={scale}
      zIndex={0}
      name="playfield"
    >
      <PixiTilingSprite texture="galaxy" width={width} height={height} tileX={background.galaxy} zIndex={0} />
      <PixiTilingSprite texture="slow-stars" width={width} height={height} tileX={background.slowStars} zIndex={1} />
      <PixiTilingSprite texture="fast-stars" width={width} height={height} tileX={background.fastStars} alpha={0.7} zIndex={2} />
      <PixiContainer
        key={player.id}
        name="player"
        x={player.x}
        y={player.y}
        alpha={playerAlpha}
        visible={playing}
        sortableChildren
        zIndex={3}
      >
        <ParticleAnimation active={playing}>
          <PixiParticles
            textures="particle fire"
            config={shipThruster}
            emit={playing}
            onAdded={(parent: PlayerContainer) => { ship.current = parent; }}
            onRemoved={(parent: PlayerContainer) => {
              if (ship.current === parent) ship.current = null;
            }}
            zIndex={0}
          />
        </ParticleAnimation>
        {playing && game.shieldActive && <PlayerShield key={`shield:${impactLayout}`} game={game} />}
        {playing && <Hull key={impactLayout} game={game} entity={player} viewport={viewport} />}
        {playing && pickupClasses.length > 0 && (
          <PlayerPickupCollector key={`pickup-collector:${impactLayout}`} game={game} viewport={viewport} pickupClasses={pickupClasses} />
        )}
        {playing && !game.playerInvulnerable && !game.shieldActive && (
          <ShipContact key={`contact:${impactLayout}`} game={game} entity={player} viewport={viewport} />
        )}
      </PixiContainer>
      {entities.map((entity) => {
        if (entity.kind === 'player') return null;
        if (entity.kind === 'life') {
          return <LifePickupActor key={`${entity.id}:${impactLayout}`} pickup={entity} height={lifeIconHeight} portrait={portrait} />;
        }
        if (entity.kind === 'shield') {
          return <ShieldPickupActor key={`${entity.id}:${impactLayout}`} pickup={entity} radius={lifeIconHeight / 2} />;
        }
        return <Actor key={entity.id} entity={entity} game={game} viewport={viewport} impactLayout={impactLayout} />;
      })}
    </PixiContainer>
  );
}

interface ActorProps {
  entity: Exclude<Entity, { kind: 'player' | 'life' | 'shield' }>;
  game: Game;
  viewport: Viewport;
  impactLayout: string;
}

function Actor({ entity, game, viewport, impactLayout }: ActorProps) {
  const { kind, id, x, y } = entity;
  return (
    <PixiContainer x={x} y={y} name={kind} zIndex={kind === 'asteroid' ? Number.MAX_SAFE_INTEGER : id + 3}>
      {kind === 'rocket' && <PixiParticles textures="particle" config={rocketThruster} zIndex={0} />}
      {kind !== 'asteroid' && kind !== 'explosion' && (
        <Hull key={impactLayout} game={game} entity={entity} viewport={viewport} />
      )}
      {kind === 'asteroid' && <AsteroidSprites key={impactLayout} game={game} asteroid={entity} viewport={viewport} />}
      {kind === 'alien' && game.phase === 'playing' && !game.playerInvulnerable && (
        <ShipContact key={`contact:${impactLayout}`} game={game} entity={entity} viewport={viewport} />
      )}
      {kind === 'explosion' && <PixiParticles textures="particle" config={explosion} />}
    </PixiContainer>
  );
}

interface LifePickupActorProps {
  pickup: LifePickup;
  height: number;
  portrait: boolean;
}

function LifePickupActor({ pickup, height, portrait }: LifePickupActorProps) {
  const [attached, setAttached] = useState(false);
  const [pulseStartedAt] = useState(() => performance.now());
  const iconScale = height / PLAYER_SIZE.width;
  // Keep the pulse smooth across frame rates without a separate animation loop.
  const angle = (performance.now() - pulseStartedAt) * 2 * Math.PI / lifePulsePeriodMs;
  const pulse = (1 - Math.cos(angle)) / 2;
  const green = Math.round(248 - 40 * pulse);
  const blue = Math.round(220 - 128 * pulse);
  const tint = 0xff0000 | (green << 8) | blue;
  const haloDiameter = Math.min(height * 2, maxLifeHaloDiameter);

  return (
    <PixiContainer x={pickup.x} y={pickup.y} name="life" zIndex={pickup.id + 3}>
      <PixiSprite
        name="life-halo"
        texture="particle"
        anchorX={0.5}
        anchorY={0.5}
        width={haloDiameter}
        height={haloDiameter}
        tint={0xffbb28}
        alpha={0.52 + 0.22 * pulse}
        blendMode={BlendModes.Add}
        zIndex={0}
      />
      <PixiParticles textures="particle" config={lifePickupGlow} zIndex={1} />
      <PixiSprite
        texture="spaceship"
        anchorX={0.5}
        anchorY={0.5}
        scaleX={iconScale}
        scaleY={iconScale}
        rotation={portrait ? 0 : -Math.PI / 2}
        tint={tint}
        zIndex={2}
        onAdded={() => setAttached(true)}
        impactClassName={`${pickupClassPrefix}${pickup.id}`}
        detectImpacts={attached}
      />
    </PixiContainer>
  );
}

function ShieldPickupActor({ pickup, radius }: { pickup: ShieldPickup; radius: number }) {
  return (
    <PixiContainer x={pickup.x} y={pickup.y} name="shield" zIndex={pickup.id + 3}>
      <PixiParticles textures="particle" config={shieldPickupGlow} zIndex={0} />
      <ShieldDisc radius={radius} name="shield-pickup-disc" zIndex={1} />
      <ShieldImpactArea radius={radius} impactClassName={`${pickupClassPrefix}${pickup.id}`} />
    </PixiContainer>
  );
}

/** Shares the circular shield's bounds with ImpactContext using an attached, transparent sprite. */
function ShieldImpactArea({ radius, impactClassName, impactFilter, onImpact }: {
  radius: number;
  impactClassName: string;
  impactFilter?: string[];
  onImpact?: (sources: string[]) => void;
}) {
  const [attached, setAttached] = useState(false);
  return (
    <PixiSprite
      texture="particle"
      anchorX={0.5}
      anchorY={0.5}
      width={radius * 2}
      height={radius * 2}
      alpha={0}
      onAdded={() => setAttached(true)}
      impactClassName={impactClassName}
      impactFilter={impactFilter}
      detectImpacts={attached}
      onImpact={onImpact}
    />
  );
}

/** Reports threats entering the bubble's bounds for the simulation's circular contact check. */
function PlayerShield({ game }: { game: Game }) {
  const { id } = game.player;
  const warningElapsed = shieldBlinkWindowMs - game.shieldRemainingMs;
  const dimmed = warningElapsed >= 0 && Math.floor(warningElapsed / shieldBlinkIntervalMs) % 2 === 0;
  const threatClasses = game.entities
    .filter((entity) => entity.kind === 'alien' || entity.kind === 'torpedo')
    .map((entity) => String(entity.id));
  const reportImpact = useCallback((sources: string[]) => game.reportShieldImpact(id, sources), [game, id]);

  return (
    <PixiContainer x={PLAYER_SIZE.width / 2} y={PLAYER_SIZE.height / 2} name="player-shield" zIndex={2}>
      <ShieldDisc radius={PLAYER_SHIELD_RADIUS} name="shield-bubble" alpha={dimmed ? 0.3 : 1} />
      <ShieldImpactArea
        radius={PLAYER_SHIELD_RADIUS}
        impactClassName="shield-bubble"
        impactFilter={threatClasses.length > 0 ? threatClasses : inactiveShieldTargets}
        onImpact={reportImpact}
      />
    </PixiContainer>
  );
}

interface PlayerPickupCollectorProps {
  game: Game;
  viewport: Viewport;
  pickupClasses: string[];
}

/** Collects power-ups with the player's hull, including during respawn immunity. */
function PlayerPickupCollector({ game, viewport, pickupClasses }: PlayerPickupCollectorProps) {
  const { portrait, scale } = viewport;
  const { id } = game.player;
  const [attached, setAttached] = useState(false);
  const impactArea = useMemo(() => screenImpactArea({
    x: (PLAYER_SIZE.width - shipContactWidth) / 2,
    y: (PLAYER_SIZE.height - shipContactHeight) / 2,
    width: shipContactWidth,
    height: shipContactHeight,
  }, PLAYER_SIZE.width, portrait, scale), [portrait, scale]);
  const reportPickup = useCallback((sources: string[]) => {
    for (const source of sources) {
      if (source.startsWith(pickupClassPrefix)) {
        game.reportPickup(Number(source.slice(pickupClassPrefix.length)), id);
      }
    }
  }, [game, id]);

  // Detect the smaller pickup's corners inside the hull. Register only after attachment.
  return (
    <PixiSprite
      texture={hulls.player.texture}
      alpha={0}
      onAdded={() => setAttached(true)}
      impactClassName="pickup-collector"
      impactArea={attached ? impactArea : undefined}
      impactFilter={pickupClasses}
      detectImpacts={attached}
      onImpact={reportPickup}
    />
  );
}

interface AsteroidSpritesProps {
  game: Game;
  asteroid: Asteroid;
  viewport: Viewport;
}

function AsteroidSprites({ game, asteroid, viewport }: AsteroidSpritesProps) {
  const { id, hits, flashFrames, rotation } = asteroid;
  const { scale } = viewport;
  const playerId = game.player.id;
  const [attached, setAttached] = useState(false);
  const impactArea = useMemo(() => {
    const inset = asteroidContactInset * scale;
    const diameter = (ASTEROID_SIZE - 2 * asteroidContactInset) * scale;
    return { x: inset, y: inset, width: diameter, height: diameter };
  }, [scale]);
  const reportImpact = useCallback((sources: string[]) => {
    // The wider player hull uses a named class. Report it with the player's spawn ID.
    game.reportImpact(id, sources.map((source) => source === shipContactClasses.player ? String(playerId) : source));
  }, [game, id, playerId]);

  return (
    <>
      <PixiSprite
        texture={hits >= ASTEROID_CRACK_HITS ? 'asteroid-cracked' : 'asteroid'}
        width={ASTEROID_SIZE}
        height={ASTEROID_SIZE}
        anchorX={0.5}
        anchorY={0.5}
        rotation={rotation}
        tint={flashFrames > 0 ? 0xff4242 : 0xffffff}
      />
      {/* Keep the collision area centered and steady as the visible artwork spins. */}
      <PixiSprite
        texture="asteroid"
        width={ASTEROID_SIZE}
        height={ASTEROID_SIZE}
        anchorX={0.5}
        anchorY={0.5}
        alpha={0}
        onAdded={() => setAttached(true)}
        impactArea={attached ? impactArea : undefined}
        impactClassName={String(id)}
        detectImpacts={attached}
        onImpact={reportImpact}
      />
    </>
  );
}

/**
 * Converts a ship-local hitbox to pixel offsets from the sprite's transformed bounds.
 * After a portrait quarter turn, the sprite's right edge becomes its top edge, so
 * the vertical offset is measured from that edge to the right side of the hitbox.
 */
function screenImpactArea(box: Area, width: number, portrait: boolean, scale: number): Area {
  return portrait
    ? {
        x: box.y * scale,
        y: (width - box.x - box.width) * scale,
        width: box.height * scale,
        height: box.width * scale,
      }
    : { x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale };
}

interface ShipContactProps {
  game: Game;
  entity: Extract<CollidableEntity, { kind: 'player' | 'alien' }>;
  viewport: Viewport;
}

/**
 * Registers a wider area for ramming. Matching area dimensions let ImpactContext's
 * corner checks catch hull overlaps. Each contact class accepts only the opposite
 * ship type. The alien reports its own spawn ID as the source of the impact.
 *
 * The alpha-zero sprite supplies texture bounds as soon as it attaches, even for a
 * stationary ship. Contact sprites unmount during respawn immunity so they
 * measure fresh bounds when collisions resume.
 */
function ShipContact({ game, entity, viewport }: ShipContactProps) {
  const { id, kind } = entity;
  const { portrait, scale } = viewport;
  const playerId = game.player.id;
  const [attached, setAttached] = useState(false);
  const reportContact = useCallback(() => game.reportImpact(playerId, [String(id)]), [game, id, playerId]);
  const size = kind === 'player' ? PLAYER_SIZE : ALIEN_SIZE;
  const impactArea = useMemo(() => screenImpactArea({
    x: (size.width - shipContactWidth) / 2,
    y: (size.height - shipContactHeight) / 2,
    width: shipContactWidth,
    height: shipContactHeight,
  }, size.width, portrait, scale), [size, portrait, scale]);

  // Omit local offsets initially so ImpactContext registers only measured world bounds.
  return (
    <PixiSprite
      texture={hulls[kind].texture}
      alpha={0}
      onAdded={() => setAttached(true)}
      impactArea={attached ? impactArea : undefined}
      impactClassName={shipContactClasses[kind]}
      impactFilter={shipContactFilters[kind]}
      detectImpacts={attached}
      onImpact={kind === 'alien' ? reportContact : undefined}
    />
  );
}

/**
 * Draws the sprite and registers its smaller collision box after attachment. The
 * spawn ID is the collision class so the game can resolve reports against live
 * entities. The player's box stays out of the registry during respawn immunity.
 */
function Hull({ game, entity, viewport }: { game: Game; entity: Exclude<CollidableEntity, Asteroid>; viewport: Viewport }) {
  const { id, kind } = entity;
  const { portrait, scale } = viewport;
  const [attached, setAttached] = useState(false);
  const detectImpacts = attached && (kind !== 'player' || !game.playerInvulnerable);
  const reportImpact = useCallback((sources: string[]) => game.reportImpact(id, sources), [game, id]);

  const impactArea = useMemo(
    () => screenImpactArea(hitBoxes[kind], hulls[kind].width, portrait, scale),
    [kind, portrait, scale],
  );

  return (
    <PixiSprite
      texture={hulls[kind].texture}
      zIndex={1}
      onAdded={() => setAttached(true)}
      impactArea={detectImpacts ? impactArea : undefined}
      impactClassName={String(id)}
      detectImpacts={detectImpacts}
      onImpact={reportImpact}
    />
  );
}
