import { AnimationContext, PixiCanvas, RenderingContext } from '@mcastiello/pixi-reactive';
import { useCallback, useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { setupMobileFullscreen } from './fullscreen';
import { Game, MOBILE_JOYSTICK_INSET, MOBILE_JOYSTICK_RADIUS } from './game';
import { Intro, menuScale } from './intro';
import { MobileJoystick } from './mobile-joystick';
import { playerBounds, Playfield, type PlayerContainer } from './playfield';
import { SCORE_HUD_FONT_SIZE, ScoreHud, ScoreScreen } from './score-screen';
import { createShieldTexture, shieldTextureName } from './shield-visual';
import { ShipControls } from './ship-controls';

const assetNames = [
  'title', 'progress', 'bar', 'button', 'controls', 'enemy-missile', 'enemy-ship',
  'fast-stars', 'fire', 'galaxy', 'large-missile', 'particle', 'slow-stars', 'spaceship',
  'asteroid', 'asteroid-cracked',
];

const textures = Object.fromEntries(assetNames.map((name) => [name, `./assets/${name}.png`]));
const shieldTexture = createShieldTexture();
if (shieldTexture) textures[shieldTextureName] = shieldTexture;

/** Identifies phones, tablets with a desktop user agent, and other touch-first devices. */
function hasMobileControls() {
  const { maxTouchPoints, userAgent } = navigator;
  return /android|iphone|ipad|ipod|mobile/i.test(userAgent)
    || (maxTouchPoints > 0 && (
      /macintosh/i.test(userAgent) || window.matchMedia('(pointer: coarse)').matches
    ));
}

/**
 * Connects the Pixi frame clock and React UI to one Game instance.
 * The simulation advances during play and the final explosion. After that,
 * the results screen offers Back to return to the start menu.
 */
function Scene({ ready, progress }: { ready: boolean; progress: number }) {
  const [game] = useState(() => new Game());
  const [hudTextHeight, setHudTextHeight] = useState(SCORE_HUD_FONT_SIZE);
  const animation = useAnimationClock();
  const { frameId, elapsed } = animation;
  const { width, height } = useContext(RenderingContext);
  // Keep world x along the flight path. Only the playfield rotates in portrait.
  const portrait = width < height;
  const along = portrait ? height : width;
  const across = portrait ? width : height;
  const scale = Math.min(along / 800, across / 600) || 1;
  const fieldWidth = along / scale;
  const fieldHeight = across / scale;
  // Convert the HUD icon's screen height back to playfield units for life drops.
  const lifeIconHeight = hudTextHeight * menuScale(width, height) / scale;
  const ship = useRef<PlayerContainer | null>(null);
  // Game mutates its own state. Redraw reflects those changes in the Pixi components.
  const [, redraw] = useReducer((previous: number) => previous + 1, 0);
  const lastFrame = useRef(0);
  const { phase, score, lives, shieldRemainingMs } = game;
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
    // Update simulation bounds before the next frame uses the resized playfield.
    if (fieldWidth && fieldHeight) {
      game.resize(fieldWidth, fieldHeight, portrait, scale);
      redraw();
    }
  }, [game, fieldWidth, fieldHeight, portrait, scale]);

  useEffect(() => {
    // Asset and layout changes can rerender React during the same Pixi frame.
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
          lifeIconHeight={lifeIconHeight}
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
      {inRound && (
        <ScoreHud
          width={width}
          height={height}
          score={score}
          lives={lives}
          shieldSeconds={Math.ceil(shieldRemainingMs / 1000)}
          textHeight={hudTextHeight}
          onTextHeightChange={setHudTextHeight}
        />
      )}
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
        <ScoreScreen width={width} height={height} score={score} onBack={back} onExit={exitGame} />
      )}
    </AnimationContext.Provider>
  );
}

/** Gives the simulation, splash, and particle effects the same frame and elapsed time. */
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

/** Owns the Pixi canvas and forwards asset readiness to the splash and playfield. */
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

/** Handles Exit from either menu and leaves game fullscreen before navigating away. */
async function exitGame() {
  if (leaveFullscreen) await leaveFullscreen();
  window.location.href = 'https://github.com/mcastiello/spacerunner';
}

const app = createRoot(root);
const render = () => app.render(<SpaceRunner />);
// Give the font time to load before Pixi measures its text. A font error still lets the game start.
void document.fonts.load('36px Orbitron').then(render, render);
