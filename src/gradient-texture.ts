export const GRADIENT_TEXTURE_SIZE = 128;

/** Builds a tintable alpha gradient whose fade starts at a fraction of the radius. */
export function createGradientTexture(innerRadius: number, innerOpacity: number, edgeOpacity: number) {
  const canvas = document.createElement('canvas');
  canvas.width = GRADIENT_TEXTURE_SIZE;
  canvas.height = GRADIENT_TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return;

  const center = GRADIENT_TEXTURE_SIZE / 2;
  const gradient = context.createRadialGradient(center, center, center * innerRadius, center, center, center);
  gradient.addColorStop(0, `rgba(255, 255, 255, ${innerOpacity})`);
  gradient.addColorStop(1, `rgba(255, 255, 255, ${edgeOpacity})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, GRADIENT_TEXTURE_SIZE, GRADIENT_TEXTURE_SIZE);
  return canvas.toDataURL();
}
