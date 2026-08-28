export type ControlSize = 'small' | 'medium' | 'large';

export const controlSizes: Record<ControlSize, number> = {
  small: 38,
  medium: 42,
  large: 48,
} as const;
