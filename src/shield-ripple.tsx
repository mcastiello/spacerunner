import { AnimationContext } from '@mcastiello/pixi-reactive';
import { PixiParticles, type ParticleEmitterConfig } from '@mcastiello/pixi-reactive-particles';
import { useContext, useMemo, useState } from 'react';

const fullTurn = 2 * Math.PI;
const waveSpeed = 0.00055;

/** Rotates a narrow wave of blue sparks along the shield rim at both ship and icon sizes. */
export function ShieldRipple({ radius }: { radius: number }) {
  const { frameId, elapsed } = useContext(AnimationContext);
  const [wave, setWave] = useState({ frameId, rotation: 0 });
  const config = useMemo<ParticleEmitterConfig>(() => {
    // Keep the icon's sparks about two pixels wide with fewer bends along its shorter rim.
    const compact = radius < 24;
    const scale = compact ? 0.46 : 1;
    const lobes = compact ? 4 : 8;
    const segments = lobes * 12;
    // Repeat the first angle at the end so the particle path closes around the shield.
    const spawnPolygon = Array.from({ length: segments + 1 }, (_, index) => {
      const angle = index / segments * fullTurn;
      const distance = radius + scale * (1.5 + 2.6 * Math.sin(lobes * angle));
      return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
    });

    return {
      spawnPolygon,
      spawnType: 'polygonalChain',
      blendMode: 'add',
      alpha: { start: 0.82, end: 0 },
      color: { start: 'a8eaff', end: '329dff' },
      scale: { start: 0.11 * scale, end: 0.035 * scale },
      lifetime: { min: 0.32, max: 0.32 },
      frequency: compact ? 0.015 : 0.0035,
      maxParticles: compact ? 22 : 96,
    };
  }, [radius]);

  // A React rerender between canvas frames must not advance the ripple a second time.
  if (wave.frameId !== frameId) {
    setWave({ frameId, rotation: (wave.rotation + elapsed * waveSpeed) % fullTurn });
  }

  return <PixiParticles textures="particle" config={config} rotation={wave.rotation} name="shield-ripple" zIndex={1} />;
}
