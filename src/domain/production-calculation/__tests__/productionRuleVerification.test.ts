import { describe, expect, it } from 'vitest';

import {
  applyRuleVerificationTransition,
  removeCompanyProductionRuleVerification,
  verifyCompanyProductionRule,
} from '../productionRuleVerification';
import { CompanyProductionRule } from '../types';

describe('productionRuleVerification', () => {
  it('marks a manual rule as workshop verified with audit fields', () => {
    const verified = verifyCompanyProductionRule({
      next: companyRule({ verificationStatus: 'DRAFT' }),
      now: '2026-08-14T10:00:00.000Z',
      userId: 'user-1',
      verificationNote: 'Atolyede denendi.',
    });

    expect(verified).toMatchObject({
      sourceType: 'WORKSHOP_VERIFIED',
      verificationStatus: 'VERIFIED',
      verifiedAt: '2026-08-14T10:00:00.000Z',
      verifiedByUserId: 'user-1',
      verificationNote: 'Atolyede denendi.',
    });
  });

  it('downgrades verified rule when production-affecting value changes', () => {
    const previous = companyRule({
      sourceType: 'WORKSHOP_VERIFIED',
      verificationStatus: 'VERIFIED',
      verifiedAt: '2026-08-14T10:00:00.000Z',
      verifiedByUserId: 'user-1',
    });
    const next = applyRuleVerificationTransition({
      previous,
      next: { ...previous, valueMm: 65 },
    });

    expect(next).toMatchObject({
      sourceType: 'MANUAL',
      verificationStatus: 'DRAFT',
      verifiedAt: null,
      verifiedByUserId: null,
    });
  });

  it('downgrades verified glazing rule when width value changes', () => {
    const previous = companyRule({
      ruleType: 'GLAZING',
      sourceType: 'WORKSHOP_VERIFIED',
      verificationStatus: 'VERIFIED',
      targetContext: 'FIXED_GLAZING_OPENING',
      widthOperation: 'SUBTRACT',
      widthValueMm: 20,
      heightOperation: 'SUBTRACT',
      heightValueMm: 20,
      glazingBeadProfileId: 'bead-1',
      verifiedAt: '2026-08-14T10:00:00.000Z',
      verifiedByUserId: 'user-1',
    });
    const next = applyRuleVerificationTransition({
      previous,
      next: { ...previous, widthValueMm: 22 },
    });

    expect(next).toMatchObject({
      sourceType: 'MANUAL',
      verificationStatus: 'DRAFT',
      verifiedAt: null,
      verifiedByUserId: null,
    });
  });

  it('downgrades verified reinforcement rule when cut value changes', () => {
    const previous = companyRule({
      ruleType: 'REINFORCEMENT',
      resultProfileType: 'REINFORCEMENT',
      sourceProfileType: 'CASE',
      reinforcementProfileId: 'steel-1',
      reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
      quantityRule: 'ONE_PER_SOURCE_PIECE',
      sourceType: 'WORKSHOP_VERIFIED',
      verificationStatus: 'VERIFIED',
      valueMm: 100,
      verifiedAt: '2026-08-14T10:00:00.000Z',
      verifiedByUserId: 'user-1',
    });
    const next = applyRuleVerificationTransition({
      previous,
      next: { ...previous, valueMm: 110 },
    });

    expect(next).toMatchObject({
      sourceType: 'MANUAL',
      verificationStatus: 'DRAFT',
      verifiedAt: null,
      verifiedByUserId: null,
    });
  });

  it('keeps verification when only note changes', () => {
    const previous = companyRule({
      sourceType: 'WORKSHOP_VERIFIED',
      verificationStatus: 'VERIFIED',
      verifiedAt: '2026-08-14T10:00:00.000Z',
      verifiedByUserId: 'user-1',
    });
    const next = applyRuleVerificationTransition({
      previous,
      next: { ...previous, note: 'Yeni aciklama' },
    });

    expect(next.verificationStatus).toBe('VERIFIED');
    expect(next.verifiedAt).toBe('2026-08-14T10:00:00.000Z');
  });

  it('can remove verification without deleting the rule', () => {
    const draft = removeCompanyProductionRuleVerification(companyRule({
      sourceType: 'WORKSHOP_VERIFIED',
      verificationStatus: 'VERIFIED',
    }));

    expect(draft.verificationStatus).toBe('DRAFT');
    expect(draft.status).toBe('ACTIVE');
  });
});

function companyRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'rule-1',
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
    ruleType: 'CUT',
    resultProfileType: 'CASE',
    resultProfileId: null,
    referenceContext: 'OUTER_DIMENSION',
    operation: 'SUBTRACT',
    valueMm: 64,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    createdAt: '2026-08-14T00:00:00.000Z',
    updatedAt: '2026-08-14T00:00:00.000Z',
    ...overrides,
  };
}
