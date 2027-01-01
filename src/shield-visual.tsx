import { PixiSprite } from '@mcastiello/pixi-reactive';
import { createGradientTexture } from './gradient-texture';

export const shieldTextureName = 'shield-gradient';

/** Generates the common shield texture for the asset loader before the round starts. */
export function createShieldTexture() {
  return createGradientTexture([
    [0, 0.22],
    [0.76, 0.26],
    [0.88, 0.36],
    [0.96, 0.9],
    [1, 0.9],
  ]);
}

interface ShieldDiscProps {
  radius: number;
  name?: string;
  zIndex?: number;
}

/** Shares a translucent blue fill and a brighter, 90%-opaque rim across all shield sizes. */
export function ShieldDisc({ radius, name, zIndex }: ShieldDiscProps) {
  return (
    <PixiSprite
      texture={shieldTextureName}
      name={name}
      zIndex={zIndex}
      anchorX={0.5}
      anchorY={0.5}
      width={radius * 2}
      height={radius * 2}
      tint={0x329dff}
    />
  );
}
