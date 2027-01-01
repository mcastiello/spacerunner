import {
  FillStyle,
  PixiContainer,
  PixiGraphics,
  PixiSprite,
  Rectangle,
  TextAlign,
  TextureContext,
  type ParentContext,
  type TextStyle,
} from '@mcastiello/pixi-reactive';
import { useContext, useRef, useState, type ContextType } from 'react';
import { PLAYER_SIZE } from './game';
import { GameText, TEXT_RASTER_SCALE, type GameTextStyle } from './game-text';
import { gameFont, MenuButton, menuScale } from './intro';
import { ShieldDisc } from './shield-visual';

const scoreFont = {
  ...gameFont,
  fill: '#ffff00',
  stroke: 'black',
  strokeThickness: 3,
} satisfies TextStyle;

export const SCORE_HUD_FONT_SIZE = 24;
const hudStyle: GameTextStyle = { ...scoreFont, fontSize: SCORE_HUD_FONT_SIZE, align: TextAlign.Right };
const shieldHudStyle: GameTextStyle = { ...hudStyle, fill: '#60ebff', align: TextAlign.Left };
const resultLabelStyle: GameTextStyle = { ...scoreFont, fontSize: 52, align: TextAlign.Center };
const resultScoreStyle: GameTextStyle = { ...scoreFont, fontSize: 76, align: TextAlign.Center };
const shareNoticeStyle: GameTextStyle = { ...scoreFont, fontSize: 18, align: TextAlign.Center };
const gameUrl = 'https://mcastiello.github.io/spacerunner/';

interface ScoreDisplayProps {
  width: number;
  height: number;
  score: number;
}

interface ScoreHudProps extends ScoreDisplayProps {
  lives: number;
  shieldSeconds: number;
  textHeight: number;
  onTextHeightChange: (height: number) => void;
}

function formatScore(score: number) {
  return String(score).padStart(6, '0');
}

type HudParent = ContextType<typeof ParentContext>['parent'];

/** Anchors lives and points in screen space so the overlay stays upright in portrait play. */
export function ScoreHud({ width, height, score, lives, shieldSeconds, textHeight, onTextHeightChange }: ScoreHudProps) {
  const scale = menuScale(width, height);
  const inset = 16 * scale;
  const iconScale = textHeight / PLAYER_SIZE.width;
  const iconWidth = PLAYER_SIZE.height * iconScale;
  const spacing = iconWidth + 6;
  const shieldIconRadius = iconWidth / 2;

  function measureScore(parent: HudParent) {
    // Match the life icons to the displayed score height after its text style is applied.
    queueMicrotask(() => {
      const bounds = parent.getChildByLabel('score-hud')?.getLocalBounds();
      if (bounds?.height) onTextHeightChange(bounds.height / TEXT_RASTER_SCALE);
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
        {shieldSeconds > 0 && (
          <PixiContainer y={textHeight + 5} name="shield-hud">
            <PixiContainer x={shieldIconRadius} y={shieldIconRadius}>
              <ShieldDisc radius={shieldIconRadius} name="shield-hud-icon" />
            </PixiContainer>
            <GameText x={spacing} y={shieldIconRadius} anchorY={0.5} style={shieldHudStyle} name="shield-countdown">
              {`${shieldSeconds}s`}
            </GameText>
          </PixiContainer>
        )}
      </PixiContainer>
      <GameText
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
      </GameText>
    </>
  );
}

type GameTexture = ContextType<typeof TextureContext>['textures'][string];

/** Reuses the decoded image or bitmap behind a loaded Pixi texture in Canvas2D. */
function imageResource(texture?: GameTexture) {
  const image = texture && !Array.isArray(texture) ? texture.source.resource : undefined;
  if (image instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)) {
    return image;
  }
}

/** Composes a square PNG from the game artwork and the HUD's zero-padded score. */
function createScoreCard(score: number, title: CanvasImageSource, galaxy: HTMLImageElement | ImageBitmap): File {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to draw the score card.');

  // Center-crop the galaxy so it fills the square without stretching.
  const crop = Math.min(galaxy.width, galaxy.height);
  context.drawImage(galaxy, (galaxy.width - crop) / 2, (galaxy.height - crop) / 2, crop, crop, 0, 0, size, size);
  context.fillStyle = 'rgba(0, 0, 0, 0.3)';
  context.fillRect(0, 0, size, size);

  const titleWidth = 880;
  const titleHeight = titleWidth * 146 / 400;
  const titleY = 285;
  const scoreY = titleY + titleHeight + 72;
  context.drawImage(title, (size - titleWidth) / 2, titleY, titleWidth, titleHeight);
  context.font = `${scoreFont.fontWeight.toLowerCase()} 72px ${scoreFont.fontFamily}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.strokeStyle = scoreFont.stroke;
  context.lineWidth = scoreFont.strokeThickness * 2;
  context.fillStyle = scoreFont.fill;
  const scoreLabel = `Score: ${formatScore(score)}`;
  context.strokeText(scoreLabel, size / 2, scoreY, titleWidth);
  context.fillText(scoreLabel, size / 2, scoreY, titleWidth);

  // Encode synchronously so navigator.share can use the current tap's transient activation.
  const encoded = canvas.toDataURL('image/png').split(',')[1];
  if (!encoded) throw new Error('Unable to encode the score card.');
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  return new File([bytes], `space-runner-score-${score}.png`, { type: 'image/png' });
}

interface ShareButtonProps {
  score: number;
  x: number;
  y: number;
  scale: number;
}

/** Sends the score card and game link through the browser's native share dialog. */
function ShareButton({ score, x, y, scale }: ShareButtonProps) {
  const { textures } = useContext(TextureContext);
  const [notice, setNotice] = useState('');
  const sharing = useRef(false);

  async function shareScore() {
    if (sharing.current) return;
    setNotice('');
    const unsupported = 'Image sharing is unavailable in this browser.';
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      setNotice(unsupported);
      return;
    }

    try {
      const title = imageResource(textures.title);
      const galaxy = imageResource(textures.galaxy);
      if (!title || !galaxy) throw new Error('Score card artwork is unavailable.');

      const files = [createScoreCard(score, title, galaxy)];
      // A browser can offer text sharing while rejecting image attachments.
      if (!navigator.canShare({ files })) {
        setNotice(unsupported);
        return;
      }

      sharing.current = true;
      await navigator.share({ files, text: `My score was ${score}! What about you? ${gameUrl}` });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setNotice('Could not share your score. Try again.');
      }
    } finally {
      sharing.current = false;
    }
  }

  return (
    <>
      {notice && (
        <GameText
          x={x}
          y={y - 58 * scale}
          scaleX={scale}
          scaleY={scale}
          anchorX={0.5}
          anchorY={1}
          style={shareNoticeStyle}
          zIndex={2}
        >
          {notice}
        </GameText>
      )}
      <MenuButton label="Share" x={x} y={y} scale={scale} zIndex={2} onClick={shareScore} />
    </>
  );
}

interface ScoreScreenProps extends ScoreDisplayProps {
  onBack: () => void;
  onExit: () => void;
}

/** Shows the final score and round-ending actions in a screen-space overlay. */
export function ScoreScreen({ width, height, score, onBack, onExit }: ScoreScreenProps) {
  const scale = menuScale(width, height);
  const centerX = width / 2;
  const buttonOffset = 112 * scale;
  const buttonY = height - 65 * scale;
  // Lift the score to leave room for both action rows across aspect ratios.
  const scoreY = height / 2 - 40 * scale;

  return (
    <PixiContainer sortableChildren zIndex={3} name="score-screen">
      <PixiGraphics zIndex={0}>
        <Rectangle x={0} y={0} width={width} height={height}>
          <FillStyle color={0} />
        </Rectangle>
      </PixiGraphics>
      <PixiContainer x={centerX} y={scoreY} scaleX={scale} scaleY={scale} zIndex={1}>
        <GameText y={-40} anchorX={0.5} anchorY={0.5} style={resultLabelStyle}>
          Your score is:
        </GameText>
        <GameText y={32} anchorX={0.5} anchorY={0.5} style={resultScoreStyle}>
          {formatScore(score)}
        </GameText>
      </PixiContainer>
      <ShareButton score={score} x={centerX} y={buttonY - 112 * scale} scale={scale} />
      <MenuButton label="Back" x={centerX - buttonOffset} y={buttonY} scale={scale} zIndex={2} onClick={onBack} />
      <MenuButton label="Exit" x={centerX + buttonOffset} y={buttonY} scale={scale} zIndex={2} onClick={onExit} />
    </PixiContainer>
  );
}
