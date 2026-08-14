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

  it('does not allow another company workspace to save the rule', async () => {
    const { createCompanyProductionRule } = await import('../companyProductionRuleCloudService');

    const saved = await createCompanyProductionRule(companyRule({ companyId: 'company-2' }));

    expect(saved).toBeNull();
    expect(setDocMock).not.toHaveBeenCalled();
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
