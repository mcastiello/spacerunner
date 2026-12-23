import {
  AnimationContext,
  CursorType,
  FillStyle,
  FontWeight,
  PixiContainer,
  PixiGraphics,
  PixiSprite,
  PixiText,
  PixiTilingSprite,
  Rectangle,
  TextAlign,
  TextureContext,
  type TextStyle,
} from '@mcastiello/pixi-reactive';
import { PixiParticles } from '@mcastiello/pixi-reactive-particles';
import { useContext, useEffect, useRef, useState } from 'react';
import { hyperspace } from './effects';
import { ParticleAnimation } from './playfield';

const buttonStyle: TextStyle = {
  fontFamily: 'Orbitron',
  fontSize: 36,
  fontWeight: FontWeight.Bold,
  fill: 'white',
  stroke: 'black',
  strokeThickness: 6,
  align: TextAlign.Center,
};

const menuButtons = [
  { label: 'Start', centerY: 300 },
  { label: 'Exit', centerY: 535 },
];

interface IntroProps {
  active: boolean;
  ready: boolean;
  progress: number;
  onStart: () => void;
}

export function Intro({ active, ready, progress, onStart }: IntroProps) {
  const { textures } = useContext(TextureContext);
  const { frameId, elapsed } = useContext(AnimationContext);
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
  const titleY = 177 - fadeFrames * (15 - 0.375 * (fadeFrames - 1));

  return (
    <PixiContainer visible={active} sortableChildren zIndex={1} name="intro">
      {ready && (
        <PixiContainer sortableChildren zIndex={0} name="menu">
          <PixiTilingSprite texture="galaxy" width={800} height={600} tileY={galaxyY} zIndex={0} />
          <ParticleAnimation active={active}>
            <PixiParticles textures="particle" config={hyperspace} zIndex={1} />
          </ParticleAnimation>
          <PixiSprite texture="controls" x={-112} y={-212} zIndex={2} />
          {menuButtons.map(({ label, centerY }, index) => (
            <PixiContainer key={label} x={300} y={centerY - 50} zIndex={index + 3}>
              <PixiSprite
                texture="button"
                interactive
                cursor={CursorType.Pointer}
                onClick={label === 'Exit' ? exit : onStart}
                zIndex={0}
              />
              <PixiText
                x={100}
                y={50}
                anchorX={0.5}
                anchorY={0.5}
                style={buttonStyle}
                zIndex={1}
              >
                {label}
              </PixiText>
            </PixiContainer>
          ))}
        </PixiContainer>
      )}
      <PixiGraphics alpha={splashAlpha} zIndex={1}>
        <Rectangle x={0} y={0} width={800} height={600}>
          <FillStyle color={0} />
        </Rectangle>
      </PixiGraphics>
      <PixiSprite texture="title" x={200} y={titleY} zIndex={2} />
      {splashAlpha > 0 && (
        <PixiContainer alpha={splashAlpha} x={200} y={400} zIndex={3}>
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

function exit() {
  window.location.href = 'https://github.com/mcastiello/spacerunner';
}
