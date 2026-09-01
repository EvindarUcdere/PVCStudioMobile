import { describe, expect, it } from 'vitest';

import { createAccessoryTargetsFromMaterialSummary } from '../accessoryTargets';
import { CompanyProductionRule } from '../types';

describe('accessoryTargets', () => {
  it('creates accessory BOM targets from design panel opening and dimensions', () => {
    const targets = createAccessoryTargetsFromMaterialSummary(
      {
        panels: [
          {
            panelId: 'panel-1',
            openingType: 'door-left',
            panelWidth: 900,
            panelHeight: 2100,
          },
        ],
      } as never,
      [accessoryRule({ accessoryTargetContext: 'DOOR' })],
    );

    expect(targets).toEqual([
      expect.objectContaining({
        targetId: 'panel-1:DOOR',
        context: 'DOOR',
        openingType: 'door-left',
        widthMm: 900,
        heightMm: 2100,
        lengthMm: 2100,
      }),
    ]);
  });

  it('does not create unrelated targets when no matching accessory context rule exists', () => {
    const targets = createAccessoryTargetsFromMaterialSummary(
      {
        panels: [
          {
            panelId: 'panel-1',
            openingType: 'fixed',
            panelWidth: 900,
            panelHeight: 1200,
          },
        ],
      } as never,
      [accessoryRule({ accessoryTargetContext: 'TURN_SASH' })],
    );

    expect(targets).toEqual([]);
  });

  it('creates sliding sash targets for sliding openings', () => {
    const targets = createAccessoryTargetsFromMaterialSummary(
      {
        panels: [
          {
            panelId: 'sliding-1',
            openingType: 'sliding-left',
            panelWidth: 800,
            panelHeight: 1400,
          },
        ],
      } as never,
      [accessoryRule({ accessoryTargetContext: 'SLIDING_SASH' })],
    );

    expect(targets).toEqual([
      expect.objectContaining({
        targetId: 'sliding-1:SLIDING_SASH',
        context: 'SLIDING_SASH',
        openingType: 'sliding-left',
        widthMm: 800,
        heightMm: 1400,
      }),
    ]);
  });
});

function accessoryRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'accessory-rule-1',
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
    ruleType: 'ACCESSORY',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OTHER',
    operation: 'SUBTRACT',
    valueMm: 0,
    accessoryTargetContext: 'TURN_SASH',
    accessoryOpeningType: null,
    accessoryId: 'handle-1',
    accessoryCategory: 'HANDLE',
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity: 1,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    createdAt: '2026-08-17T00:00:00.000Z',
    updatedAt: '2026-08-17T00:00:00.000Z',
    ...overrides,
  };
}
