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

/** Bridges keyboard transitions to the game, including a single volley per Space press. */
export function ShipControls({ game }: { game: Game }) {
  const pressed = useKeyboard(...controls);
  const previous = useRef<boolean[]>([]);

  useEffect(() => {
    const releasedDirection = controls.some(
      (key, index) => key !== SpecialKeys.Space && previous.current[index] && !pressed[index],
    );
    // Apply the release before new directions so a newly pressed arrow can take effect in this update.
    if (releasedDirection) game.stopMoving();

    for (const [index, key] of controls.entries()) {
      if (pressed[index] && !previous.current[index]) game.pressControl(key);
    }

    // Keep an independent snapshot because useKeyboard mutates its previous array on key updates.
    previous.current = [...pressed];
  }, [game, pressed]);

  return null;
}
