import { ProductionProfileSystem, ProfileSystemTechnicalValues } from './types';

export type TechnicalCompletenessKey =
  | 'SECTION_WIDTH'
  | 'SECTION_HEIGHT'
  | 'WALL_THICKNESS'
  | 'MATERIAL_THICKNESS'
  | 'WEIGHT_KG_PER_METER'
  | 'GLASS_MIN'
  | 'GLASS_MAX'
  | 'SECTION_IMAGE'
  | 'TECHNICAL_SOURCE';

export type TechnicalCompletenessStatus = 'EMPTY' | 'PARTIAL' | 'COMPLETE';

export type TechnicalCompleteness = {
  status: TechnicalCompletenessStatus;
  available: TechnicalCompletenessKey[];
  missing: TechnicalCompletenessKey[];
};

const profileValueChecks: { key: TechnicalCompletenessKey; field: keyof ProfileSystemTechnicalValues }[] = [
  { key: 'SECTION_WIDTH', field: 'sectionWidthMm' },
  { key: 'SECTION_HEIGHT', field: 'sectionHeightMm' },
  { key: 'WALL_THICKNESS', field: 'wallThicknessMm' },
  { key: 'MATERIAL_THICKNESS', field: 'materialThicknessMm' },
  { key: 'WEIGHT_KG_PER_METER', field: 'weightKgPerMeter' },
  { key: 'GLASS_MIN', field: 'glassMinMm' },
  { key: 'GLASS_MAX', field: 'glassMaxMm' },
];

export function getTechnicalCompleteness(profileSystem: ProductionProfileSystem): TechnicalCompleteness {
  const available: TechnicalCompletenessKey[] = [];
  const missing: TechnicalCompletenessKey[] = [];

  for (const check of profileValueChecks) {
    if (profileSystem.technicalValues[check.field]) {
      available.push(check.key);
    } else {
      missing.push(check.key);
    }
  }

  if (profileSystem.sectionImageUrl) {
    available.push('SECTION_IMAGE');
  } else {
    missing.push('SECTION_IMAGE');
  }

  if (profileSystem.technicalSourceUrl || profileSystem.technicalSourceNote || profileSystem.sourceReferences.length > 0) {
    available.push('TECHNICAL_SOURCE');
  } else {
    missing.push('TECHNICAL_SOURCE');
  }

  if (available.length === 0) {
    return { status: 'EMPTY', available, missing };
  }

  return missing.length === 0
    ? { status: 'COMPLETE', available, missing }
    : { status: 'PARTIAL', available, missing };
}
