import { ProductionProfileSystem, ProductionWeldingAllowanceMethod } from './types';

export type ProductionReadinessMissingReason =
  | 'WELDING_ALLOWANCE_MISSING'
  | 'WELDING_ALLOWANCE_SCOPE_MISSING'
  | 'SAW_KERF_INVALID'
  | 'STOCK_LENGTH_INVALID'
  | 'TRIMMING_ALLOWANCE_INVALID'
  | 'CUT_ANGLE_INVALID';

export type ProductionReadinessResult =
  | {
      status: 'READY';
      missing: [];
    }
  | {
      status: 'MISSING_DATA';
      missing: ProductionReadinessMissingReason[];
    };

export function getProductionReadiness(profileSystem: ProductionProfileSystem): ProductionReadinessResult {
  const overrides = profileSystem.productionOverrides;
  const missing: ProductionReadinessMissingReason[] = [];
  const weldingMethod = getEffectiveWeldingAllowanceMethod(profileSystem);
  const weldingAllowanceMm = overrides?.weldingAllowanceMm ?? null;

  if (weldingMethod === 'ADD_TO_CUT' && weldingAllowanceMm === null) {
    missing.push('WELDING_ALLOWANCE_MISSING');
  }

  if (weldingMethod === 'ADD_TO_CUT' && weldingAllowanceMm !== null && !overrides?.weldingAllowanceScope) {
    missing.push('WELDING_ALLOWANCE_SCOPE_MISSING');
  }

  if (isInvalidNonNegative(overrides?.sawKerfMm)) {
    missing.push('SAW_KERF_INVALID');
  }

  if (isInvalidPositive(overrides?.stockLengthMm)) {
    missing.push('STOCK_LENGTH_INVALID');
  }

  if (isInvalidNonNegative(overrides?.trimmingAllowanceMm)) {
    missing.push('TRIMMING_ALLOWANCE_INVALID');
  }

  if (isInvalidAngle(overrides?.horizontalCutAngleDeg) || isInvalidAngle(overrides?.verticalCutAngleDeg)) {
    missing.push('CUT_ANGLE_INVALID');
  }

  return missing.length > 0 ? { status: 'MISSING_DATA', missing } : { status: 'READY', missing: [] };
}

export function getEffectiveWeldingAllowanceMethod(
  profileSystem: ProductionProfileSystem,
): ProductionWeldingAllowanceMethod | null {
  const method = profileSystem.productionOverrides?.weldingAllowanceMethod;
  if (method) {
    return method;
  }

  switch (profileSystem.weldingAllowanceMode) {
    case 'ADD_TO_CUT_LENGTH':
      return 'ADD_TO_CUT';
    case 'INCLUDED_BY_MACHINE':
      return 'MACHINE_HANDLES';
    case 'NOT_APPLICABLE':
      return 'NONE';
    default:
      return null;
  }
}

function isInvalidNonNegative(value: number | null | undefined): boolean {
  return value !== null && value !== undefined && value < 0;
}

function isInvalidPositive(value: number | null | undefined): boolean {
  return value !== null && value !== undefined && value <= 0;
}

function isInvalidAngle(value: number | null | undefined): boolean {
  return value !== null && value !== undefined && (value < 0 || value > 180);
}
