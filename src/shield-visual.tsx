import { Circle, FillStyle, PixiGraphics, ShapeTexture } from '@mcastiello/pixi-reactive';
import { useState } from 'react';
import { createGradientTexture, GRADIENT_TEXTURE_SIZE } from './gradient-texture';

interface ShieldDiscProps {
  radius: number;
  alpha?: number;
  name?: string;
  zIndex?: number;
}

/** Shares the cyan, edge-fading shield graphic between the pickup, hull, and HUD. */
export function ShieldDisc({ radius, alpha = 0.72, name, zIndex }: ShieldDiscProps) {
  const [gradient] = useState(() => createGradientTexture(0.25, 1, 0));
  const textureScale = radius * 2 / GRADIENT_TEXTURE_SIZE;

  return (
    <PixiGraphics name={name} zIndex={zIndex}>
      <Circle x={0} y={0} radius={radius}>
        <FillStyle color={0x60ebff} alpha={alpha}>
          <ShapeTexture src={gradient} x={-radius} y={-radius} scaleX={textureScale} scaleY={textureScale} />
        </FillStyle>
      </Circle>
    </PixiGraphics>
  );
}
