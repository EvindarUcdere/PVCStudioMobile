import { describe, expect, it } from 'vitest';

import {
  Accessory,
  AccessoryBomTarget,
  aggregateAccessoryBom,
  calculateAccessoriesForTargets,
} from '../accessoryCalculation';
import { CompanyProductionRule } from '../types';

describe('accessoryCalculation', () => {
  it('calculates a verified fixed accessory rule for each target', () => {
    const result = calculateAccessoriesForTargets({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      targets: [
        target({ targetId: 'sash-1' }),
        target({ targetId: 'sash-2' }),
      ],
      accessories: [accessory()],
      companyRules: [rule({ quantity: 2 })],
    });

    expect(result.overallStatus).toBe('COMPLETE');
    expect(result.bomRows).toEqual([
      expect.objectContaining({
        accessoryId: 'handle-1',
        quantity: 4,
        sourceTargetIds: ['sash-1', 'sash-2'],
      }),
    ]);
  });

  it('does not invent accessory rows when a rule is missing', () => {
    const result = calculateAccessoriesForTargets({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      targets: [target()],
      accessories: [accessory()],
      companyRules: [],
    });

    expect(result.overallStatus).toBe('BLOCKED');
    expect(result.bomRows).toEqual([]);
    expect(result.issues[0]?.code).toBe('MISSING_ACCESSORY_RULE');
  });

  it('blocks when accessory catalog item is missing', () => {
    const result = calculateAccessoriesForTargets({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      targets: [target()],
      accessories: [],
      companyRules: [rule()],
    });

    expect(result.overallStatus).toBe('BLOCKED');
    expect(result.issues[0]?.code).toBe('MISSING_ACCESSORY');
  });

  it('blocks ambiguous rules instead of choosing silently', () => {
    const result = calculateAccessoriesForTargets({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      targets: [target()],
      accessories: [accessory()],
      companyRules: [rule({ id: 'rule-1' }), rule({ id: 'rule-2' })],
    });

    expect(result.overallStatus).toBe('BLOCKED');
    expect(result.issues[0]?.code).toBe('AMBIGUOUS_ACCESSORY_RULE');
  });

  it('allows multiple different accessories for the same target', () => {
    const result = calculateAccessoriesForTargets({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      targets: [target()],
      accessories: [
        accessory({ id: 'handle-1', stockCode: 'HND-001', category: 'HANDLE' }),
        accessory({ id: 'hinge-1', stockCode: 'HNG-001', name: 'Mentese', category: 'HINGE' }),
      ],
      companyRules: [
        rule({ accessoryId: 'handle-1', accessoryCategory: 'HANDLE', quantity: 1 }),
        rule({ id: 'hinge-rule', accessoryId: 'hinge-1', accessoryCategory: 'HINGE', quantity: 3 }),
      ],
    });

    expect(result.overallStatus).toBe('COMPLETE');
    expect(result.bomRows).toEqual([
      expect.objectContaining({ accessoryId: 'handle-1', quantity: 1 }),
      expect.objectContaining({ accessoryId: 'hinge-1', quantity: 3 }),
    ]);
  });

  it('calculates per meter quantities from target length', () => {
    const result = calculateAccessoriesForTargets({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      targets: [target({ lengthMm: 2500 })],
      accessories: [accessory({ id: 'seal-1', category: 'SEAL', unit: 'METER' })],
      companyRules: [
        rule({
          accessoryId: 'seal-1',
          accessoryCategory: 'SEAL',
          accessoryUnit: 'METER',
          quantityCalculationType: 'PER_METER',
          quantity: 1,
        }),
      ],
    });

    expect(result.bomRows[0]?.quantity).toBe(2.5);
  });

  it('aggregates calculated accessory rows by accessory and unit', () => {
    const rows = aggregateAccessoryBom([
      {
        status: 'SUCCESS',
        targetId: 'sash-1',
        targetContext: 'TURN_SASH',
        accessoryId: 'handle-1',
        stockCode: 'HND-001',
        name: 'Kol',
        category: 'HANDLE',
        unit: 'PIECE',
        quantity: 1,
        sourceTargetIds: ['sash-1'],
        ruleTrace: {
          ruleId: 'rule-1',
          source: 'COMPANY',
          targetContext: 'TURN_SASH',
          quantityCalculationType: 'FIXED_PER_TARGET',
          quantity: 1,
          verificationStatus: 'VERIFIED',
        },
      },
      {
        status: 'SUCCESS',
        targetId: 'sash-2',
        targetContext: 'TURN_SASH',
        accessoryId: 'handle-1',
        stockCode: 'HND-001',
        name: 'Kol',
        category: 'HANDLE',
        unit: 'PIECE',
        quantity: 1,
        sourceTargetIds: ['sash-2'],
        ruleTrace: {
          ruleId: 'rule-1',
          source: 'COMPANY',
          targetContext: 'TURN_SASH',
          quantityCalculationType: 'FIXED_PER_TARGET',
          quantity: 1,
          verificationStatus: 'VERIFIED',
        },
      },
    ]);

    expect(rows[0]).toMatchObject({ quantity: 2, sourceTargetIds: ['sash-1', 'sash-2'] });
  });
});

function target(overrides: Partial<AccessoryBomTarget> = {}): AccessoryBomTarget {
  return {
    targetId: 'sash-1',
    context: 'TURN_SASH',
    openingType: 'open-left',
    widthMm: 800,
    heightMm: 1200,
    ...overrides,
  };
}

function accessory(overrides: Partial<Accessory> = {}): Accessory {
  return {
    id: 'handle-1',
    companyId: 'company-1',
    stockCode: 'HND-001',
    name: 'Pencere kolu',
    category: 'HANDLE',
    unit: 'PIECE',
    isActive: true,
    ...overrides,
  };
}

function rule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'rule-1',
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
    accessoryOpeningType: 'open-left',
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
