export const GRADIENT_TEXTURE_SIZE = 128;

/** Builds a tintable texture from alpha stops at fractions of the radius. */
export function createGradientTexture(stops: ReadonlyArray<readonly [offset: number, opacity: number]>) {
  const canvas = document.createElement('canvas');
  canvas.width = GRADIENT_TEXTURE_SIZE;
  canvas.height = GRADIENT_TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return;

  const center = GRADIENT_TEXTURE_SIZE / 2;
  const gradient = context.createRadialGradient(center, center, 0, center, center, center);
  for (const [offset, opacity] of stops) {
    gradient.addColorStop(offset, `rgba(255, 255, 255, ${opacity})`);
  }
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(center, center, center, 0, 2 * Math.PI);
  context.fill();
  return canvas.toDataURL();
}
