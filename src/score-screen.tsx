import {
  FillStyle,
  PixiContainer,
  PixiGraphics,
  PixiSprite,
  PixiText,
  Rectangle,
  TextAlign,
  type ParentContext,
  type TextStyle,
} from '@mcastiello/pixi-reactive';
import { useState, type ContextType } from 'react';
import { PLAYER_SIZE } from './game';
import { gameFont, MenuButton, menuScale } from './intro';

const scoreFont: TextStyle = {
  ...gameFont,
  fill: '#ffff00',
  stroke: 'black',
  strokeThickness: 3,
};

const hudFontSize = 24;
const hudStyle: TextStyle = { ...scoreFont, fontSize: hudFontSize, align: TextAlign.Right };
const resultLabelStyle: TextStyle = { ...scoreFont, fontSize: 52, align: TextAlign.Center };
const resultScoreStyle: TextStyle = { ...scoreFont, fontSize: 76, align: TextAlign.Center };

interface ScoreHudProps {
  width: number;
  height: number;
  score: number;
}

function formatScore(score: number) {
  return String(score).padStart(6, '0');
}

type HudParent = ContextType<typeof ParentContext>['parent'];

export function ScoreHud({ width, height, score, lives }: ScoreHudProps & { lives: number }) {
  const [textHeight, setTextHeight] = useState(hudFontSize);
  const scale = menuScale(width, height);
  const inset = 16 * scale;
  const iconScale = textHeight / PLAYER_SIZE.width;
  const spacing = PLAYER_SIZE.height * iconScale + 6;

  function measureScore(parent: HudParent) {
    // PixiText applies its style during the same commit that attaches it.
    queueMicrotask(() => {
      const bounds = parent.getChildByLabel('score-hud')?.getLocalBounds();
      if (bounds?.height) setTextHeight(bounds.height);
    });
  }

  return (
    <>
      <PixiContainer x={inset} y={inset} scaleX={scale} scaleY={scale} zIndex={2} name="lives-hud">
        {Array.from({ length: lives }, (_, index) => (
          <PixiSprite
            key={index}
            texture="spaceship"
            x={index * spacing}
            anchorX={1}
            scaleX={iconScale}
            scaleY={iconScale}
            rotation={-Math.PI / 2}
          />
        ))}
      </PixiContainer>
      <PixiText
        x={width - inset}
        y={inset}
        scaleX={scale}
        scaleY={scale}
        anchorX={1}
        style={hudStyle}
        zIndex={2}
        name="score-hud"
        onAdded={measureScore}
      >
        {`Points: ${formatScore(score)}`}
      </PixiText>
    </>
  );
}

interface ScoreScreenProps extends ScoreHudProps {
  onBack: () => void;
  onExit: () => void;
}

export function ScoreScreen({ width, height, score, onBack, onExit }: ScoreScreenProps) {
  const scale = menuScale(width, height);
  const centerX = width / 2;
  const buttonOffset = 112 * scale;
  const buttonY = height - 65 * scale;

  return (
    <PixiContainer sortableChildren zIndex={3} name="score-screen">
      <PixiGraphics zIndex={0}>
        <Rectangle x={0} y={0} width={width} height={height}>
          <FillStyle color={0} />
        </Rectangle>
      </PixiGraphics>
      <PixiContainer x={centerX} y={height / 2} scaleX={scale} scaleY={scale} zIndex={1}>
        <PixiText y={-40} anchorX={0.5} anchorY={0.5} style={resultLabelStyle}>
          Your score is:
        </PixiText>
        <PixiText y={32} anchorX={0.5} anchorY={0.5} style={resultScoreStyle}>
          {formatScore(score)}
        </PixiText>
      </PixiContainer>
      <MenuButton label="Back" x={centerX - buttonOffset} y={buttonY} scale={scale} zIndex={2} onClick={onBack} />
      <MenuButton label="Exit" x={centerX + buttonOffset} y={buttonY} scale={scale} zIndex={2} onClick={onExit} />
    </PixiContainer>
  );
}
