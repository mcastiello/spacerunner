import { AnimationContext, PixiCanvas, RenderingContext } from '@mcastiello/pixi-reactive';
import { useCallback, useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { setupMobileFullscreen } from './fullscreen';
import { Game, MOBILE_JOYSTICK_INSET, MOBILE_JOYSTICK_RADIUS } from './game';
import { Intro } from './intro';
import { MobileJoystick } from './mobile-joystick';
import { playerBounds, Playfield, type PlayerContainer } from './playfield';
import { ScoreHud, ScoreScreen } from './score-screen';
import { ShipControls } from './ship-controls';

const assetNames = [
  'title', 'progress', 'bar', 'button', 'controls', 'enemy-missile', 'enemy-ship',
  'fast-stars', 'fire', 'galaxy', 'large-missile', 'particle', 'slow-stars', 'spaceship',
];

const textures = Object.fromEntries(assetNames.map((name) => [name, `./assets/${name}.png`]));

function hasMobileControls() {
  const { maxTouchPoints, userAgent } = navigator;
  return /android|iphone|ipad|ipod|mobile/i.test(userAgent)
    || (maxTouchPoints > 0 && (
      /macintosh/i.test(userAgent) || window.matchMedia('(pointer: coarse)').matches
    ));
}

function Scene({ ready, progress }: { ready: boolean; progress: number }) {
  const [game] = useState(() => new Game());
  const animation = useAnimationClock();
  const { frameId, elapsed } = animation;
  const { width, height } = useContext(RenderingContext);
  const portrait = width < height;
  const along = portrait ? height : width;
  const across = portrait ? width : height;
  const scale = Math.min(along / 800, across / 600) || 1;
  const fieldWidth = along / scale;
  const fieldHeight = across / scale;
  const ship = useRef<PlayerContainer | null>(null);
  const [, redraw] = useReducer((previous: number) => previous + 1, 0);
  const lastFrame = useRef(0);
  const { phase, score, lives } = game;
  const playing = phase === 'playing';
  const inRound = playing || phase === 'defeat';
  const joystickRadius = MOBILE_JOYSTICK_RADIUS * scale;
  const joystickInset = MOBILE_JOYSTICK_INSET * scale;

  const start = useCallback(() => {
    if (game.phase !== 'intro') return;

    game.start(mobile);
    redraw();
  }, [game]);

  const back = useCallback(() => {
    game.backToIntro();
    redraw();
  }, [game]);

  useEffect(() => () => game.dispose(), [game]);

  useLayoutEffect(() => {
    if (fieldWidth && fieldHeight) {
      game.resize(fieldWidth, fieldHeight, portrait, scale);
      redraw();
    }
  }, [game, fieldWidth, fieldHeight, portrait, scale]);

  useEffect(() => {
    if (frameId === lastFrame.current) return;
    lastFrame.current = frameId;
    if (!inRound) return;
    game.step(playing ? playerBounds(ship.current) : undefined, undefined, elapsed);
    redraw();
  }, [elapsed, frameId, game, inRound, playing]);

  if (!width || !height) return null;

  return (
    <AnimationContext.Provider value={animation}>
      {ready && (
        <Playfield
          game={game}
          ship={ship}
          viewport={{ width: fieldWidth, height: fieldHeight, scale, portrait }}
        />
      )}
      {playing && <ShipControls game={game} />}
      <Intro
        active={phase === 'intro'}
        ready={ready}
        progress={progress}
        width={width}
        height={height}
        onStart={start}
        onExit={exitGame}
      />
      {inRound && <ScoreHud width={width} height={height} score={score} lives={lives} />}
      {playing && mobile && (
        <MobileJoystick
          key={portrait ? 'portrait' : 'landscape'}
          game={game}
          x={portrait ? width / 2 : joystickInset}
          y={portrait ? height - joystickInset : height / 2}
          radius={joystickRadius}
        />
      )}
      {phase === 'results' && (
        <ScoreScreen width={width} height={height} score={score} mobile={mobile} onBack={back} onExit={exitGame} />
      )}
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

const mobile = hasMobileControls();
const leaveFullscreen = mobile ? setupMobileFullscreen(root) : undefined;

async function exitGame() {
  if (leaveFullscreen) await leaveFullscreen();
  window.location.href = 'https://github.com/mcastiello/spacerunner';
}

const app = createRoot(root);
const render = () => app.render(<SpaceRunner />);
void document.fonts.load('36px Orbitron').then(render, render);
