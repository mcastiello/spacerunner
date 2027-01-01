import { Circle, FillStyle, PixiContainer, PixiGraphics, PointerContext, ShapeTexture } from '@mcastiello/pixi-reactive';
import { useCallback, useContext, useEffect, useState } from 'react';
import type { Game } from './game';
import { createGradientTexture, GRADIENT_TEXTURE_SIZE } from './gradient-texture';

interface MobileJoystickProps {
  x: number;
  y: number;
  radius: number;
  game: Game;
}

/** Converts a press on the joystick into screen-space movement and continuous fire while held. */
export function MobileJoystick({ x, y, radius, game }: MobileJoystickProps) {
  const pointer = useContext(PointerContext);
  const [pressed, setPressed] = useState(false);
  const [baseGradient] = useState(() => createGradientTexture([[0.5, 0], [1, 1]]));
  const [thumbGradient] = useState(() => createGradientTexture([[0.6, 1], [1, 0.5]]));
  // A pointer already held elsewhere on the canvas cannot take over the joystick.
  const active = pressed && pointer.selected && pointer.over;
  const deltaX = active ? pointer.x - x : 0;
  const deltaY = active ? pointer.y - y : 0;
  const distance = Math.hypot(deltaX, deltaY);
  const thumbRadius = radius / 2;
  const baseGradientScale = radius * 2 / GRADIENT_TEXTURE_SIZE;
  const thumbGradientScale = thumbRadius * 2 / GRADIENT_TEXTURE_SIZE;
  // Clamp the drawn thumb to the base rim while preserving the pointer's direction for movement.
  const maxOffset = radius - thumbRadius;
  const scale = distance > maxOffset ? maxOffset / distance : 1;

  function press({ isPrimary, button }: { isPrimary: boolean; button: number }) {
    if (!isPrimary || button !== 0) return;
    setPressed(true);
    game.startJoystickFire();
  }

  const release = useCallback(() => {
    setPressed(false);
    game.setJoystick(0, 0);
    game.stopJoystickFire();
  }, [game]);

  // Also release from the canvas-wide state when a pointer event misses the joystick itself.
  useEffect(() => {
    if (!pointer.selected || !pointer.over) release();
  }, [pointer.selected, pointer.over, release]);

  useEffect(() => {
    if (active) game.setJoystick(deltaX, deltaY);
  }, [active, deltaX, deltaY, game]);

  // The scene can unmount the joystick on rotation while the pointer is still held.
  useEffect(() => () => {
    game.setJoystick(0, 0);
    game.stopJoystickFire();
  }, [game]);

  return (
    <PixiContainer name="mobile-joystick" sortableChildren zIndex={3}>
      <PixiGraphics
        name="joystick-base"
        x={x}
        y={y}
        zIndex={0}
        interactive
        onPointerDown={press}
        onPointerUp={release}
        onPointerUpOutside={release}
        onPointerCancel={release}
      >
        <Circle x={0} y={0} radius={radius}>
          <FillStyle color={0xffffff} alpha={0.15}>
            <ShapeTexture
              src={baseGradient}
              x={-radius}
              y={-radius}
              scaleX={baseGradientScale}
              scaleY={baseGradientScale}
            />
          </FillStyle>
        </Circle>
      </PixiGraphics>
      <PixiGraphics name="joystick-thumb" x={x + deltaX * scale} y={y + deltaY * scale} zIndex={1}>
        <Circle x={0} y={0} radius={thumbRadius}>
          <FillStyle color={0xff0000} alpha={0.4}>
            <ShapeTexture
              src={thumbGradient}
              x={-thumbRadius}
              y={-thumbRadius}
              scaleX={thumbGradientScale}
              scaleY={thumbGradientScale}
            />
          </FillStyle>
        </Circle>
      </PixiGraphics>
    </PixiContainer>
  );
}
