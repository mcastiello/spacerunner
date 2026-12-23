import { AnimationContext, PixiCanvas } from '@mcastiello/pixi-reactive';
import { Container, Ticker } from 'pixi.js';
import { useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Game } from './game';
import { Intro } from './intro';
import { playerBounds, Playfield } from './playfield';

const assetNames = [
  'title', 'progress', 'bar', 'button', 'controls', 'enemy-missile', 'enemy-ship',
  'fast-stars', 'fire', 'galaxy', 'large-missile', 'particle', 'slow-stars', 'spaceship',
];

const textures = Object.fromEntries(assetNames.map((name) => [name, `./assets/${name}.png`]));

function Scene({ ready, progress }: { ready: boolean; progress: number }) {
  const { frameId } = useContext(AnimationContext);
  const [game] = useState(() => new Game());
  const [ship] = useState(() => new Container());
  const [, redraw] = useReducer((previous: number) => previous + 1, 0);
  const lastFrame = useRef(0);
  const intro = game.phase === 'intro';

  const start = useCallback(() => {
    game.start();
    redraw();
  }, [game]);

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => game.keyDown(event);
    const keyUp = (event: KeyboardEvent) => game.keyUp(event);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      game.dispose();
    };
  }, [game]);

  useEffect(() => {
    if (frameId === lastFrame.current) return;
    lastFrame.current = frameId;
    if (intro) return;
    game.step(game.phase === 'playing' ? playerBounds(ship) : undefined);
    redraw();
  }, [frameId, game, intro, ship]);

  return (
    <>
      {ready && <Playfield game={game} ship={ship} />}
      <Intro active={intro} ready={ready} progress={progress} onStart={start} />
    </>
  );
}

function SpaceRunner() {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  return (
    <PixiCanvas
      id="spaceRunner"
      width={800}
      height={600}
      textures={textures}
      onLoadProgress={setProgress}
      onAllTexturesLoaded={() => setReady(true)}
    >
      <Scene ready={ready} progress={progress} />
    </PixiCanvas>
  );
}

const root = document.getElementById('game');
if (!root) throw new Error('Missing Space Runner mount element.');

// The original animation loop used the full elapsed time between frames.
Ticker.shared.minFPS = 0;

const app = createRoot(root);
const render = () => app.render(<SpaceRunner />);
void document.fonts.load('36px Orbitron').then(render, render);
