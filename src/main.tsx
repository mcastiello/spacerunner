import { AnimationContext, PixiCanvas } from '@mcastiello/pixi-reactive';
import { useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Game } from './game';
import { Intro } from './intro';
import { playerBounds, Playfield, type PlayerContainer } from './playfield';
import { ShipControls } from './ship-controls';

const assetNames = [
  'title', 'progress', 'bar', 'button', 'controls', 'enemy-missile', 'enemy-ship',
  'fast-stars', 'fire', 'galaxy', 'large-missile', 'particle', 'slow-stars', 'spaceship',
];

const textures = Object.fromEntries(assetNames.map((name) => [name, `./assets/${name}.png`]));

function Scene({ ready, progress }: { ready: boolean; progress: number }) {
  const [game] = useState(() => new Game());
  const animation = useAnimationClock();
  const { frameId } = animation;
  const ship = useRef<PlayerContainer | null>(null);
  const [, redraw] = useReducer((previous: number) => previous + 1, 0);
  const lastFrame = useRef(0);
  const intro = game.phase === 'intro';

  const start = useCallback(() => {
    game.start();
    redraw();
  }, [game]);

  useEffect(() => () => game.dispose(), [game]);

  useEffect(() => {
    if (frameId === lastFrame.current) return;
    lastFrame.current = frameId;
    if (intro) return;
    game.step(game.phase === 'playing' ? playerBounds(ship.current) : undefined);
    redraw();
  }, [frameId, game, intro]);

  return (
    <AnimationContext.Provider value={animation}>
      {ready && <Playfield game={game} ship={ship} />}
      {game.phase === 'playing' && <ShipControls game={game} />}
      <Intro active={intro} ready={ready} progress={progress} onStart={start} />
    </AnimationContext.Provider>
  );
}

function useAnimationClock() {
  const animation = useContext(AnimationContext);
  const { frameId, elapsed } = animation;
  const [frame, setFrame] = useState(() => ({ frameId, elapsed, time: performance.now() }));

  if (frame.frameId !== frameId) {
    const time = performance.now();
    const wallElapsed = time - frame.time;

    // Preserve elapsed time when the wrapper caps long gaps or React skips a frame.
    setFrame({ frameId, time, elapsed: wallElapsed > 100 ? Math.max(elapsed, wallElapsed) : elapsed });
  }

  return frame.elapsed === elapsed ? animation : { ...animation, elapsed: frame.elapsed };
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

const app = createRoot(root);
const render = () => app.render(<SpaceRunner />);
void document.fonts.load('36px Orbitron').then(render, render);
