import { DesignNode } from './DesignNode';

export type ArchTopShape = {
  type: 'arch-top';
  archHeight: number;
};

export type TriangleTopShape = {
  type: 'triangle-top';
  peakRatio?: number;
};

export type GableTopShape = {
  type: 'gable-top';
  peakRatio?: number;
  shoulderRatio?: number;
};

export type FrameShape = 'rect' | 'arch-top' | ArchTopShape | TriangleTopShape | GableTopShape;

export type RollerShutterBox = {
  enabled: boolean;
  height: number;
};

export type FrameNode = {
  id: string;
  type: 'frame';
  shape?: FrameShape;
  rollerShutter?: RollerShutterBox | null;
  child: DesignNode;
};
