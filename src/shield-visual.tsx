import { PixiContainer, PixiSprite } from '@mcastiello/pixi-reactive';
import { createGradientTexture } from './gradient-texture';
import { ShieldRipple } from './shield-ripple';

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
  alpha?: number;
  name?: string;
  zIndex?: number;
}

/** Pairs the shield gradient with an animated rim for the pickup, HUD, and bubble. */
export function ShieldDisc({ radius, alpha, name, zIndex }: ShieldDiscProps) {
  return (
    <PixiContainer alpha={alpha} zIndex={zIndex} sortableChildren>
      <PixiSprite
        texture={shieldTextureName}
        name={name}
        anchorX={0.5}
        anchorY={0.5}
        width={radius * 2}
        height={radius * 2}
        tint={0x329dff}
      />
      <ShieldRipple radius={radius} />
    </PixiContainer>
  );
}
