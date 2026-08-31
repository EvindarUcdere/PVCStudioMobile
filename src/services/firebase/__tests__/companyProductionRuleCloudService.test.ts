import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyProductionRule } from '../../../domain/production-calculation/types';

const documents = new Map<string, unknown>();
const setDocMock = vi.fn(async (ref: { path: string }, data: unknown) => {
  documents.set(ref.path, data);
});

vi.mock('firebase/firestore', () => ({
  collection: (...segments: unknown[]) => ({ path: segments.map(String).join('/') }),
  doc: (...segments: unknown[]) => ({ path: segments.map(String).join('/') }),
  getDoc: vi.fn(async (ref: { path: string }) => ({
    exists: () => documents.has(ref.path),
    data: () => documents.get(ref.path),
  })),
  getDocs: vi.fn(async (ref: { path: string }) => ({
    docs: Array.from(documents.entries())
      .filter(([path]) => path.startsWith(`${ref.path}/`))
      .map(([path, data]) => ({
        id: path.split('/').at(-1),
        data: () => data,
      })),
  })),
  serverTimestamp: () => 'SERVER_TIME',
  setDoc: setDocMock,
}));

vi.mock('../firebaseConfig', () => ({
  getFirebaseServices: () => ({ firestore: {} }),
}));

vi.mock('../companyWorkspaceService', () => ({
  ensureCompanyWorkspace: vi.fn(async () => 'company-1'),
  getCloudWorkspacePath: vi.fn(async () => ({
    rootCollection: 'companies',
    rootId: 'company-1',
    userId: 'user-1',
  })),
}));

describe('companyProductionRuleCloudService', () => {
  beforeEach(() => {
    documents.clear();
    setDocMock.mockClear();
  });

  it('creates a company cut rule without requiring a global catalog id', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const saved = await createCompanyProductionRule(companyRule());
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(saved).toMatchObject({ productionProfileSystemId: 'TEST-SYSTEM-70', valueMm: 64 });
    expect(rules).toHaveLength(1);
  });

  it('updates same-scope active rule instead of creating duplicate', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const first = await createCompanyProductionRule(companyRule({ id: 'rule-1', valueMm: 64 }));
    const second = await createCompanyProductionRule(companyRule({ id: 'rule-2', valueMm: 65 }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(first?.id).toBe('rule-1');
    expect(second?.id).toBe('rule-1');
    expect(rules).toHaveLength(1);
    expect(rules[0]?.valueMm).toBe(65);
  });

  it('archives a rule so normal active lookup can ignore it', async () => {
    const { archiveCompanyProductionRule, createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import(
      '../companyProductionRuleCloudService'
    );

    await createCompanyProductionRule(companyRule({ id: 'rule-1' }));
    await archiveCompanyProductionRule('company-1', 'rule-1');
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(rules).toHaveLength(1);
    expect(rules[0]?.status).toBe('ARCHIVED');
  });

  it('creates a company glazing rule without requiring a catalog profile id', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const saved = await createCompanyProductionRule(glazingRule({ id: 'glazing-rule-1' }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(saved).toMatchObject({
      ruleType: 'GLAZING',
      targetContext: 'FIXED_GLAZING_OPENING',
      widthValueMm: 20,
      heightValueMm: 30,
      verificationStatus: 'DRAFT',
    });
    expect(rules).toHaveLength(1);
  });

  it('updates same-scope active glazing rule instead of creating duplicate', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const first = await createCompanyProductionRule(glazingRule({ id: 'glazing-rule-1', widthValueMm: 20 }));
    const second = await createCompanyProductionRule(glazingRule({ id: 'glazing-rule-2', widthValueMm: 22 }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(first?.id).toBe('glazing-rule-1');
    expect(second?.id).toBe('glazing-rule-1');
    expect(rules).toHaveLength(1);
    expect(rules[0]?.widthValueMm).toBe(22);
  });

  it('keeps bead-specific active glazing rules in separate scopes', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    await createCompanyProductionRule(glazingRule({ id: 'glazing-rule-1', glazingBeadProfileId: 'bead-1' }));
    await createCompanyProductionRule(glazingRule({ id: 'glazing-rule-2', glazingBeadProfileId: 'bead-2' }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(rules).toHaveLength(2);
  });

  it('creates a company reinforcement rule without requiring a catalog profile id', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const saved = await createCompanyProductionRule(reinforcementRule({ id: 'reinforcement-rule-1' }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(saved).toMatchObject({
      ruleType: 'REINFORCEMENT',
      reinforcementProfileId: 'steel-1',
      reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
      quantityRule: 'ONE_PER_SOURCE_PIECE',
    });
    expect(rules).toHaveLength(1);
  });

  it('updates same-scope active reinforcement rule instead of creating duplicate', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const first = await createCompanyProductionRule(reinforcementRule({ id: 'reinforcement-rule-1', valueMm: 100 }));
    const second = await createCompanyProductionRule(reinforcementRule({ id: 'reinforcement-rule-2', valueMm: 110 }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(first?.id).toBe('reinforcement-rule-1');
    expect(second?.id).toBe('reinforcement-rule-1');
    expect(rules).toHaveLength(1);
    expect(rules[0]?.valueMm).toBe(110);
  });

  it('creates a company accessory rule without requiring a catalog profile id', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const saved = await createCompanyProductionRule(accessoryRule({ id: 'accessory-rule-1' }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(saved).toMatchObject({
      ruleType: 'ACCESSORY',
      accessoryTargetContext: 'TURN_SASH',
      accessoryId: 'handle-1',
      quantityCalculationType: 'FIXED_PER_TARGET',
      quantity: 1,
    });
    expect(rules).toHaveLength(1);
  });

  it('updates same-scope active accessory rule instead of creating duplicate', async () => {
    const { createCompanyProductionRule, listCompanyProductionRulesBySystem } = await import('../companyProductionRuleCloudService');

    const first = await createCompanyProductionRule(accessoryRule({ id: 'accessory-rule-1', quantity: 1 }));
    const second = await createCompanyProductionRule(accessoryRule({ id: 'accessory-rule-2', quantity: 2 }));
    const rules = await listCompanyProductionRulesBySystem('company-1', 'TEST-SYSTEM-70');

    expect(first?.id).toBe('accessory-rule-1');
    expect(second?.id).toBe('accessory-rule-1');
    expect(rules).toHaveLength(1);
    expect(rules[0]?.quantity).toBe(2);
  });

  it('does not allow another company workspace to save the rule', async () => {
    const { createCompanyProductionRule } = await import('../companyProductionRuleCloudService');

    const saved = await createCompanyProductionRule(companyRule({ companyId: 'company-2' }));

    expect(saved).toBeNull();
    expect(setDocMock).not.toHaveBeenCalled();
  });

  it('returns null for Firestore permission denials without throwing', async () => {
    const { createCompanyProductionRule } = await import('../companyProductionRuleCloudService');
    setDocMock.mockRejectedValueOnce({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });

    await expect(createCompanyProductionRule(companyRule())).resolves.toBeNull();
  });
});

function companyRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'rule-1',
    companyId: 'company-1',
    productionProfileSystemId: 'TEST-SYSTEM-70',
    ruleType: 'CUT',
    resultProfileType: 'SASH',
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OUTER_DIMENSION',
    operation: 'SUBTRACT',
    valueMm: 64,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    note: null,
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    ...overrides,
  };
}

function glazingRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return companyRule({
    ruleType: 'GLAZING',
    resultProfileType: 'GLAZING_BEAD',
    referenceContext: 'GLASS_OPENING',
    operation: 'SUBTRACT',
    valueMm: 20,
    targetContext: 'FIXED_GLAZING_OPENING',
    widthOperation: 'SUBTRACT',
    widthValueMm: 20,
    heightOperation: 'SUBTRACT',
    heightValueMm: 30,
    glazingBeadProfileId: null,
    verificationStatus: 'DRAFT',
    ...overrides,
  });
}

function reinforcementRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return companyRule({
    ruleType: 'REINFORCEMENT',
    resultProfileType: 'REINFORCEMENT',
    sourceProfileType: 'CASE',
    referenceContext: 'PROFILE_LENGTH',
    operation: 'SUBTRACT',
    valueMm: 100,
    reinforcementProfileId: 'steel-1',
    reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
    quantityRule: 'ONE_PER_SOURCE_PIECE',
    verificationStatus: 'DRAFT',
    ...overrides,
  });
}

function accessoryRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return companyRule({
    ruleType: 'ACCESSORY',
    resultProfileType: null,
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
    verificationStatus: 'DRAFT',
    ...overrides,
  });
}
