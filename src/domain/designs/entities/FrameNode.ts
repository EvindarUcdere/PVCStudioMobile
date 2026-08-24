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

export type SlopedTopShape = {
  type: 'sloped-top';
  highSide?: 'left' | 'right';
  shoulderRatio?: number;
};

export type FrameShape =
  | 'rect'
  | 'arch-top'
  | ArchTopShape
  | TriangleTopShape
  | GableTopShape
  | SlopedTopShape;

export type RollerShutterBox = {
  enabled: boolean;
  height: number;
  colorId?: string;
  colorName?: string;
  qualityId?: string;
  qualityName?: string;
};

export type DesignProductType = 'standard' | 'roller_shutter_only' | 'glassless_production';

export type FrameNode = {
  id: string;
  type: 'frame';
  shape?: FrameShape;
  productType?: DesignProductType;
  rollerShutter?: RollerShutterBox | null;
  child: DesignNode;
};
