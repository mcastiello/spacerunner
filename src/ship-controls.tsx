import { SpecialKeys, useKeyboard } from '@mcastiello/pixi-reactive';
import { useEffect, useRef } from 'react';
import type { Game } from './game';

const controls = [
  SpecialKeys.ArrowLeft,
  SpecialKeys.ArrowUp,
  SpecialKeys.ArrowRight,
  SpecialKeys.ArrowDown,
  SpecialKeys.Space,
] as const;

export function ShipControls({ game }: { game: Game }) {
  const pressed = useKeyboard(...controls);
  const previous = useRef<boolean[]>([]);

  useEffect(() => {
    const releasedDirection = controls.some(
      (key, index) => key !== SpecialKeys.Space && previous.current[index] && !pressed[index],
    );
    if (releasedDirection) game.stopMoving();

    for (const [index, key] of controls.entries()) {
      if (pressed[index] && !previous.current[index]) game.pressControl(key);
    }

    // useKeyboard mutates the previous reducer array when updating a key.
    previous.current = [...pressed];
  }, [game, pressed]);

  return null;
}
