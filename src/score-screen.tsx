import { FillStyle, PixiContainer, PixiGraphics, PixiText, Rectangle, TextAlign, type TextStyle } from '@mcastiello/pixi-reactive';
import { gameFont, MenuButton, menuScale } from './intro';

const scoreFont: TextStyle = {
  ...gameFont,
  fill: '#ffff00',
  stroke: 'black',
  strokeThickness: 3,
};

const hudStyle: TextStyle = { ...scoreFont, fontSize: 24, align: TextAlign.Right };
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

export function ScoreHud({ width, height, score }: ScoreHudProps) {
  const scale = menuScale(width, height);
  const inset = 16 * scale;

  return (
    <PixiText x={width - inset} y={inset} scaleX={scale} scaleY={scale} anchorX={1} style={hudStyle} zIndex={2} name="score-hud">
      {`Points: ${formatScore(score)}`}
    </PixiText>
  );
}

interface ScoreScreenProps extends ScoreHudProps {
  onBack: () => void;
}

export function ScoreScreen({ width, height, score, onBack }: ScoreScreenProps) {
  const scale = menuScale(width, height);
  const centerX = width / 2;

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
      <MenuButton label="Back" x={centerX} y={height - 65 * scale} scale={scale} zIndex={2} onClick={onBack} />
    </PixiContainer>
  );
}
