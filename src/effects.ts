import type { ParticleEmitterConfig } from '@mcastiello/pixi-reactive-particles';
import { EXPLOSION_TIMING } from './game';

/** Configures continuous exhaust at an actor-local nozzle position, with lifetimes in seconds. */
function thruster(radius: number, lifetime: number, x: number, y: number): ParticleEmitterConfig {
  return {
    alpha: { start: 0.62, end: 0 },
    scale: { start: 0.25, end: 0.25 },
    color: { start: 'fff191', end: 'ff622c' },
    speed: { start: 500, end: 500 },
    startRotation: { min: 175, max: 185 },
    rotationSpeed: { min: 50, max: 50 },
    lifetime: { min: 0.05, max: lifetime },
    blendMode: 'normal',
    frequency: 0.001,
    emitterLifetime: 0,
    maxParticles: 500,
    pos: { x, y },
    spawnType: 'circle',
    spawnCircle: { x: 0, y: 0, r: radius },
  };
}

export const shipThruster = thruster(8, 0.25, 60, 59);
/** Keep this trail within the game's rocket cleanup margin when tuning its speed or lifetime. */
export const rocketThruster = thruster(1, 0.05, 5, 15);

/** Fades a gold trail towards positive world x as the pickup drifts left. */
export const lifePickupGlow: ParticleEmitterConfig = {
  alpha: { start: 0.88, end: 0 },
  scale: { start: 0.5, end: 0.15 },
  color: { start: 'fff4b8', end: 'ffb100' },
  speed: { start: 160, end: 55 },
  startRotation: { min: -30, max: 30 },
  lifetime: { min: 0.16, max: 0.28 },
  blendMode: 'add',
  frequency: 0.018,
  maxParticles: 24,
  spawnType: 'circle',
  spawnCircle: { x: 0, y: 0, r: 5 },
};

/** Highlights a shield pickup with a short blue trail behind its flight path. */
export const shieldPickupGlow: ParticleEmitterConfig = {
  ...lifePickupGlow,
  scale: { start: 0.6, end: 0.15 },
  color: { start: 'a8edff', end: '237aff' },
  speed: { start: 145, end: 50 },
};

/** Shares timing with the game so the explosion is removed once its last particles have faded. */
export const explosion: ParticleEmitterConfig = {
  alpha: { start: 0.8, end: 0.1 },
  scale: { start: 1, end: 0.3 },
  color: { start: 'fd1111', end: 'f7a134' },
  speed: { start: 200, end: 200 },
  startRotation: { min: 0, max: 0 },
  rotationSpeed: { min: 0, max: 0 },
  lifetime: { min: EXPLOSION_TIMING.particles, max: EXPLOSION_TIMING.particles },
  frequency: 0.05,
  emitterLifetime: EXPLOSION_TIMING.emission,
  maxParticles: 1000,
  spawnType: 'burst',
  particlesPerWave: 20,
  particleSpacing: 0,
  angleStart: 0,
};

export const hyperspace: ParticleEmitterConfig = {
  alpha: { start: 1, end: 1 },
  scale: { start: 0.1, end: 0.01 },
  // The original emitter applied acceleration in place of its speed curve.
  speed: { start: 200, end: 200, minimumSpeedMultiplier: 1.1 },
  acceleration: { x: 2, y: 0 },
  startRotation: { min: 0, max: 360 },
  noRotation: true,
  rotationSpeed: { min: 0, max: 0 },
  lifetime: { min: 1.01, max: 5 },
  blendMode: 'normal',
  frequency: 0.001,
  emitterLifetime: 0,
  maxParticles: 1000,
  pos: { x: 400, y: 500 },
  spawnType: 'circle',
  spawnCircle: { x: 0, y: 0, r: 0 },
};
