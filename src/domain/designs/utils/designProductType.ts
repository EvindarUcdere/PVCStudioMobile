import { DesignProject } from '../entities/DesignProject';
import { DesignProductType } from '../entities/FrameNode';

export function getDesignProductType(design: DesignProject): DesignProductType {
  return design.rootNode.type === 'frame' ? design.rootNode.productType ?? 'standard' : 'standard';
}

export function isRollerShutterOnlyDesign(design: DesignProject): boolean {
  return getDesignProductType(design) === 'roller_shutter_only';
}

export function isGlasslessProductionDesign(design: DesignProject): boolean {
  return getDesignProductType(design) === 'glassless_production';
}
