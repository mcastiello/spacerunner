import { PixiText, type TextStyle } from '@mcastiello/pixi-reactive';
import { useMemo, type ComponentProps } from 'react';

export const TEXT_RASTER_SCALE = 2;

export type GameTextStyle = TextStyle & { fontSize: number; strokeThickness: number };

type GameTextProps = Omit<ComponentProps<typeof PixiText>, 'style'> & { style: GameTextStyle };

/** Oversamples the font and outline while keeping the requested on-screen scale. */
export function GameText({ style, scaleX = 1, scaleY = 1, ...props }: GameTextProps) {
  const rasterStyle = useMemo(() => ({
    ...style,
    fontSize: style.fontSize * TEXT_RASTER_SCALE,
    strokeThickness: style.strokeThickness * TEXT_RASTER_SCALE,
  }), [style]);

  return (
    <PixiText
      {...props}
      style={rasterStyle}
      scaleX={scaleX / TEXT_RASTER_SCALE}
      scaleY={scaleY / TEXT_RASTER_SCALE}
    />
  );
}
