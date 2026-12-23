import { Circle, FillStyle, PixiContainer, PixiGraphics, PointerContext } from '@mcastiello/pixi-reactive';
import { useCallback, useContext, useEffect, useState } from 'react';
import type { Game } from './game';

interface MobileJoystickProps {
  x: number;
  y: number;
  radius: number;
  game: Game;
}

export function MobileJoystick({ x, y, radius, game }: MobileJoystickProps) {
  const pointer = useContext(PointerContext);
  const [pressed, setPressed] = useState(false);
  const active = pressed && pointer.selected && pointer.over;
  const deltaX = active ? pointer.x - x : 0;
  const deltaY = active ? pointer.y - y : 0;
  const distance = Math.hypot(deltaX, deltaY);
  const thumbRadius = radius / 2;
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

  useEffect(() => {
    if (!pointer.selected || !pointer.over) release();
  }, [pointer.selected, pointer.over, release]);

  useEffect(() => {
    if (active) game.setJoystick(deltaX, deltaY);
  }, [active, deltaX, deltaY, game]);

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
          <FillStyle color={0xffffff} alpha={0.25} />
        </Circle>
      </PixiGraphics>
      <PixiGraphics name="joystick-thumb" x={x + deltaX * scale} y={y + deltaY * scale} zIndex={1}>
        <Circle x={0} y={0} radius={thumbRadius}>
          <FillStyle color={0xff0000} alpha={0.4} />
        </Circle>
      </PixiGraphics>
    </PixiContainer>
  );
}
