export function calculateArcLength(widthMm: number, heightMm: number) {
  if (widthMm <= 0 || heightMm <= 0) {
    throw new Error('Width and height must be greater than 0.');
  }

  const radiusMm = widthMm ** 2 / (8 * heightMm) + heightMm / 2;
  const theta = 2 * Math.asin(widthMm / (2 * radiusMm));
  const arcLengthMm = radiusMm * theta;

  return {
    radiusMm,
    arcLengthMm,
  };
}

export function calculateCircularArchYAtX(
  pointX: number,
  widthMm: number,
  heightMm: number,
): number {
  const { radiusMm } = calculateArcLength(widthMm, heightMm);
  const clampedX = Math.min(widthMm, Math.max(0, pointX));
  const dx = clampedX - widthMm / 2;
  const y = radiusMm - Math.sqrt(Math.max(0, radiusMm ** 2 - dx ** 2));

  return y;
}
