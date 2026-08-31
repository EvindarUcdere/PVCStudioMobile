import { FrameNode } from '../entities/FrameNode';

export function isArchTopFrame(frame: FrameNode): boolean {
  return (
    frame.shape === 'arch-top' ||
    (typeof frame.shape === 'object' && frame.shape.type === 'arch-top')
  );
}

export function isTriangleTopFrame(frame: FrameNode): boolean {
  return typeof frame.shape === 'object' && frame.shape.type === 'triangle-top';
}

export function isGableTopFrame(frame: FrameNode): boolean {
  return typeof frame.shape === 'object' && frame.shape.type === 'gable-top';
}

export function isSlopedTopFrame(frame: FrameNode): boolean {
  return typeof frame.shape === 'object' && frame.shape.type === 'sloped-top';
}

export function getArchHeight(frame: FrameNode, designHeight: number): number {
  if (frame.shape && typeof frame.shape === 'object') {
    if (frame.shape.type !== 'arch-top') {
      return Math.round(designHeight * 0.32);
    }

    return frame.shape.archHeight;
  }

  return Math.round(designHeight * 0.32);
}

export function getTrianglePeakRatio(frame: FrameNode): number {
  if (
    frame.shape &&
    typeof frame.shape === 'object' &&
    (frame.shape.type === 'triangle-top' || frame.shape.type === 'gable-top')
  ) {
    return Math.min(0.8, Math.max(0.2, frame.shape.peakRatio ?? 0.5));
  }

  return 0.5;
}

export function getGableShoulderRatio(frame: FrameNode): number {
  if (frame.shape && typeof frame.shape === 'object' && frame.shape.type === 'gable-top') {
    return Math.min(0.6, Math.max(0.15, frame.shape.shoulderRatio ?? 0.34));
  }

  return 0.34;
}

export function getSlopedHighSide(frame: FrameNode): 'left' | 'right' {
  if (frame.shape && typeof frame.shape === 'object' && frame.shape.type === 'sloped-top') {
    return frame.shape.highSide ?? 'left';
  }

  return 'left';
}

export function getSlopedShoulderRatio(frame: FrameNode): number {
  if (frame.shape && typeof frame.shape === 'object' && frame.shape.type === 'sloped-top') {
    return Math.min(0.75, Math.max(0.02, frame.shape.shoulderRatio ?? 0.24));
  }

  return 0.24;
}

export function withArchHeight(frame: FrameNode, archHeight: number): FrameNode {
  return {
    ...frame,
    shape: {
      type: 'arch-top',
      archHeight,
    },
  };
}
