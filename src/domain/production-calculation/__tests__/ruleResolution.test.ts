import { describe, expect, it } from 'vitest';

import { CutRule } from '../../profile-catalog/types';
import {
  buildCompanyProductionRuleSummary,
  getCompanyProductionRuleScope,
  resolveCompanyCutRule,
} from '../ruleResolution';
import { CompanyProductionRule } from '../types';

describe('ruleResolution', () => {
  it('returns MISSING_RULE instead of guessing a default value', () => {
    expect(
      resolveCompanyCutRule({
        companyId: 'company-1',
        productionProfileSystemId: 'system-1',
        resultProfileType: 'SASH',
        referenceContext: 'OUTER_DIMENSION',
      }),
    ).toMatchObject({
      status: 'MISSING',
      code: 'MISSING_RULE',
      ruleType: 'CUT',
    });
  });

  it('uses company cut rule before verified global rule', () => {
    const resolved = resolveCompanyCutRule({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      resultProfileType: 'SASH',
      referenceContext: 'OUTER_DIMENSION',
      companyRules: [companyRule({ valueMm: 64 })],
      verifiedGlobalRules: [globalRule({ valueMm: 62 })],
    });

    expect(resolved).toMatchObject({
      status: 'FOUND',
      source: 'COMPANY',
      rule: expect.objectContaining({ valueMm: 64 }),
    });
  });

  it('uses verified global rule when company rule is absent', () => {
    expect(
      resolveCompanyCutRule({
        companyId: 'company-1',
        productionProfileSystemId: 'system-1',
        resultProfileType: 'SASH',
        verifiedGlobalRules: [globalRule({ id: 'global-rule', verificationStatus: 'VERIFIED' })],
      }),
    ).toMatchObject({
      status: 'FOUND',
      source: 'VERIFIED_GLOBAL',
      rule: expect.objectContaining({ id: 'global-rule' }),
    });
  });

  it('does not use archived company rule', () => {
    expect(
      resolveCompanyCutRule({
        companyId: 'company-1',
        productionProfileSystemId: 'system-1',
        companyRules: [companyRule({ status: 'ARCHIVED' })],
      }),
    ).toMatchObject({ status: 'MISSING' });
  });

  it('prefers specific resultProfileId over type-level rule', () => {
    const resolved = resolveCompanyCutRule({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      resultProfileType: 'SASH',
      resultProfileId: 'sash-2',
      companyRules: [
        companyRule({ id: 'type-rule', valueMm: 64, resultProfileId: null }),
        companyRule({ id: 'specific-rule', valueMm: 66, resultProfileId: 'sash-2' }),
      ],
    });

    expect(resolved).toMatchObject({
      status: 'FOUND',
      rule: expect.objectContaining({ id: 'specific-rule', valueMm: 66 }),
    });
  });

  it('builds a stable duplicate scope key', () => {
    expect(getCompanyProductionRuleScope(companyRule())).toBe(
      'company-1|system-1|CUT|SASH||OUTER_DIMENSION||',
    );
  });

  it('creates a human readable summary', () => {
    expect(buildCompanyProductionRuleSummary(companyRule({ valueMm: 64 }))).toBe(
      'Kanat - Dis olcuden 64 mm cikar',
    );
  });
});

function companyRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'company-rule',
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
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

function globalRule(overrides: Partial<CutRule> = {}): CutRule {
  return {
    id: 'global-rule',
    systemId: 'catalog-system-1',
    resultProfileType: 'SASH',
    resultProfileId: null,
    referenceFrom: 'FRAME',
    referenceTo: 'SASH',
    operation: 'SUBTRACT',
    valueMm: 62,
    sourceId: 'source-1',
    sourcePage: 12,
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    isTestData: true,
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    ...overrides,
  };
}
