import {
  AnimationContext,
  CursorType,
  FillStyle,
  FontWeight,
  PixiContainer,
  PixiGraphics,
  PixiSprite,
  PixiTilingSprite,
  Rectangle,
  TextAlign,
  TextureContext,
  type TextStyle,
} from '@mcastiello/pixi-reactive';
import { PixiParticles } from '@mcastiello/pixi-reactive-particles';
import { useContext, useEffect, useRef, useState } from 'react';
import { hyperspace } from './effects';
import { GameText, type GameTextStyle } from './game-text';
import { ParticleAnimation } from './playfield';

export const gameFont = {
  fontFamily: 'Orbitron',
  fontWeight: FontWeight.Bold,
} satisfies TextStyle;

const buttonStyle: GameTextStyle = {
  ...gameFont,
  fontSize: 36,
  fill: 'white',
  stroke: 'black',
  strokeThickness: 6,
  align: TextAlign.Center,
};

/** Scales the menu against the shorter viewport side so it fits either orientation. */
export function menuScale(width: number, height: number) {
  return Math.min(width, height) / 600;
}

interface MenuButtonProps {
  label: string;
  x: number;
  y: number;
  scale: number;
  zIndex: number;
  onClick: () => void;
}

/** Places an image-backed menu button at the given center in screen coordinates. */
export function MenuButton({ label, x, y, scale, zIndex, onClick }: MenuButtonProps) {
  return (
    <PixiContainer x={x - 100 * scale} y={y - 50 * scale} scaleX={scale} scaleY={scale} zIndex={zIndex}>
      <PixiSprite texture="button" interactive cursor={CursorType.Pointer} onPointerTap={onClick} zIndex={0} />
      <GameText x={100} y={50} anchorX={0.5} anchorY={0.5} style={buttonStyle} zIndex={1}>
        {label}
      </GameText>
    </PixiContainer>
  );
}

interface IntroProps {
  active: boolean;
  ready: boolean;
  progress: number;
  width: number;
  height: number;
  onStart: () => void;
  onExit: () => void;
}

/**
 * Plays the loading splash over the start menu. The component stays mounted
 * between rounds so returning from the score screen does not replay the splash.
 */
export function Intro({ active, ready, progress, width, height, onStart, onExit }: IntroProps) {
  const { textures } = useContext(TextureContext);
  const { frameId, elapsed } = useContext(AnimationContext);
  // The splash can draw as soon as its own textures are available.
  const hasSplash = ['title', 'progress', 'bar'].every((name) => {
    const texture = textures[name];
    return texture && !Array.isArray(texture);
  });
  const lastFrame = useRef(0);
  const [animation, setAnimation] = useState({
    loadingTime: 0,
    fadeFrames: 0,
    barX: 0,
    galaxyY: 0,
  });

  useEffect(() => {
    if (frameId === lastFrame.current) return;
    lastFrame.current = frameId;
    if (!active || !hasSplash) return;

    setAnimation((previous) => {
      // Map two seconds of animation to the progress percentage without overtaking the loader.
      const proposedTime = Math.min(2000, previous.loadingTime + elapsed);
      const loadingTime = Math.round(proposedTime / 20) <= Math.round(progress)
        ? proposedTime
        : previous.loadingTime;
      const fading = Math.round(loadingTime / 20) === 100;

      return {
        loadingTime,
        fadeFrames: Math.min(20, previous.fadeFrames + Number(fading)),
        barX: previous.barX - 2,
        galaxyY: previous.galaxyY - (ready ? 0.2 : 0),
      };
    });
  }, [active, elapsed, frameId, hasSplash, progress, ready]);

  if (!hasSplash) return null;

  const { loadingTime, fadeFrames, barX, galaxyY } = animation;
  const splashAlpha = 1 - fadeFrames / 20;
  // Ease the title upward by reducing its movement per frame as the splash fades.
  const titleY = 177 - fadeFrames * (15 - 0.375 * (fadeFrames - 1));
  const scale = menuScale(width, height);
  const controlsSize = Math.max(width, height, 1024 * scale);
  const centerX = width / 2;
  const centerY = height / 2;

  return (
    <PixiContainer visible={active} sortableChildren zIndex={1} name="intro">
      {ready && (
        <PixiContainer sortableChildren zIndex={0} name="menu">
          <PixiTilingSprite texture="galaxy" width={width} height={height} tileY={galaxyY} zIndex={0} />
          <PixiContainer x={centerX - 400 * scale} y={height - 600 * scale} scaleX={scale} scaleY={scale} zIndex={1}>
            <ParticleAnimation active={active}>
              <PixiParticles textures="particle" config={hyperspace} />
            </ParticleAnimation>
          </PixiContainer>
          <PixiSprite
            texture="controls"
            x={centerX - controlsSize / 2}
            y={centerY - controlsSize / 2}
            scaleX={controlsSize / 1024}
            scaleY={controlsSize / 1024}
            zIndex={2}
          />
          <MenuButton label="Start" x={centerX} y={centerY} scale={scale} zIndex={3} onClick={onStart} />
          <MenuButton label="Exit" x={centerX} y={height - 65 * scale} scale={scale} zIndex={4} onClick={onExit} />
        </PixiContainer>
      )}
      <PixiGraphics alpha={splashAlpha} zIndex={1}>
        <Rectangle x={0} y={0} width={width} height={height}>
          <FillStyle color={0} />
        </Rectangle>
      </PixiGraphics>
      <PixiSprite
        texture="title"
        x={centerX - 200 * scale}
        y={centerY + (titleY - 300) * scale}
        scaleX={scale}
        scaleY={scale}
        zIndex={2}
      />
      {splashAlpha > 0 && (
        <PixiContainer
          alpha={splashAlpha}
          x={centerX - 200 * scale}
          y={centerY + 100 * scale}
          scaleX={scale}
          scaleY={scale}
          zIndex={3}
        >
          <PixiTilingSprite
            texture="bar"
            width={Math.max(1, Math.round(loadingTime / 20) * 4)}
            height={20}
            tileX={barX}
            zIndex={0}
          />
          <PixiSprite texture="progress" zIndex={1} />
        </PixiContainer>
      )}
    </PixiContainer>
  );
}
