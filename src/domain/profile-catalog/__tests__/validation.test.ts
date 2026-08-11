import { describe, expect, it } from 'vitest';

import {
  ProfileCatalogBrand,
  ProfileCatalogDimension,
  ProfileCatalogProfile,
  ProfileCatalogSource,
  ProfileCatalogSystem,
} from '../types';
import {
  normalizeProfileCode,
  normalizeSearchText,
  validateDimensionDraft,
  validateProfileDraft,
  validateProfileForProduction,
} from '../validation';

describe('profile catalog validation', () => {
  it('normalizes Turkish search text and profile codes without changing stored original values', () => {
    expect(normalizeSearchText('İç Kanat Çıtası')).toBe('ic-kanat-citasi');
    expect(normalizeProfileCode('12 561-A')).toBe('12561A');
    expect(normalizeProfileCode('12-561 A')).toBe('12561A');
  });

  it('rejects missing profile code and profile name', () => {
    const issues = validateProfileDraft({
      ...profile(),
      manufacturerProfileCode: '',
      normalizedProfileCode: '',
      name: '',
      normalizedName: '',
    });

    expect(issues.map((issue) => issue.code)).toContain('PROFILE_CODE_REQUIRED');
    expect(issues.map((issue) => issue.code)).toContain('PROFILE_NAME_REQUIRED');
  });

  it('does not allow zero or negative dimensions; unknown values stay null', () => {
    expect(validateDimensionDraft({ ...dimension(), widthMm: null })).toEqual([]);
    expect(validateDimensionDraft({ ...dimension(), widthMm: 0 })[0]).toMatchObject({
      code: 'INVALID_DIMENSION',
      field: 'widthMm',
    });
    expect(validateDimensionDraft({ ...dimension(), depthMm: -1 })[0]).toMatchObject({
      code: 'INVALID_DIMENSION',
      field: 'depthMm',
    });
  });

  it('blocks draft profiles from production usage', () => {
    const issues = validateProfileForProduction(profile(), dimension(), source());

    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'PRODUCTION_USAGE_NOT_ALLOWED',
      }),
    );
  });

  it('allows production only when profile, dimension and source are verified', () => {
    const issues = validateProfileForProduction(
      {
        ...profile(),
        verificationStatus: 'VERIFIED',
        productionUsageAllowed: true,
        calculationUsageAllowed: true,
      },
      {
        ...dimension(),
        verificationStatus: 'VERIFIED',
        sourceId: 'source-1',
      },
      {
        ...source(),
        reliabilityLevel: 'PRIMARY',
      },
    );

    expect(issues).toEqual([]);
  });
});

function brand(): ProfileCatalogBrand {
  return {
    id: 'brand-1',
    name: 'Demo Marka',
    normalizedName: 'demo-marka',
    slug: 'demo-marka',
    legalName: null,
    countryCode: null,
    websiteUrl: null,
    logoFileId: null,
    description: null,
    isActive: true,
    isTestData: true,
    createdAt: '2026-08-06T00:00:00.000Z',
    updatedAt: '2026-08-06T00:00:00.000Z',
    deletedAt: null,
  };
}

function system(): ProfileCatalogSystem {
  return {
    id: 'system-1',
    brandId: brand().id,
    name: 'Demo 70',
    normalizedName: 'demo-70',
    systemCode: null,
    slug: 'demo-70',
    systemType: 'WINDOW_DOOR',
    nominalSystemDepthMm: null,
    chamberCount: null,
    glazingMinMm: null,
    glazingMaxMm: null,
    gasketSystem: 'UNKNOWN',
    description: null,
    releaseYear: null,
    discontinuedAt: null,
    isActive: true,
    verificationStatus: 'DRAFT',
    isTestData: true,
    createdAt: '2026-08-06T00:00:00.000Z',
    updatedAt: '2026-08-06T00:00:00.000Z',
    deletedAt: null,
  };
}

function profile(): ProfileCatalogProfile {
  return {
    id: 'profile-1',
    systemId: system().id,
    manufacturerProfileCode: 'TEST-KASA-001',
    normalizedProfileCode: 'TESTKASA001',
    name: 'Demo kasa',
    normalizedName: 'demo-kasa',
    shortName: null,
    description: null,
    profileType: 'FRAME',
    profileSubType: null,
    materialType: 'PVC',
    usageType: 'MAIN',
    isStructural: true,
    isVisibleAfterAssembly: null,
    isActive: true,
    isDiscontinued: false,
    discontinuedAt: null,
    replacementProfileId: null,
    verificationStatus: 'DRAFT',
    productionUsageAllowed: false,
    calculationUsageAllowed: false,
    sourceCompletenessPercentage: 0,
    notes: null,
    isTestData: true,
    createdAt: '2026-08-06T00:00:00.000Z',
    updatedAt: '2026-08-06T00:00:00.000Z',
    deletedAt: null,
  };
}

function dimension(): ProfileCatalogDimension {
  return {
    id: 'dimension-1',
    profileId: profile().id,
    widthMm: null,
    heightMm: null,
    depthMm: null,
    faceWidthMm: null,
    installationDepthMm: null,
    rebateDepthMm: null,
    glazingRebateMm: null,
    visibleWidthMm: null,
    wallThicknessMinMm: null,
    wallThicknessMaxMm: null,
    chamberCount: null,
    weightKgPerMeter: null,
    areaMm2: null,
    perimeterMm: null,
    standardBarLengthMm: null,
    dimensionalToleranceMm: null,
    measurementNotes: null,
    sourceId: null,
    verificationStatus: 'DRAFT',
    createdAt: '2026-08-06T00:00:00.000Z',
    updatedAt: '2026-08-06T00:00:00.000Z',
  };
}

function source(): ProfileCatalogSource {
  return {
    id: 'source-1',
    sourceType: 'USER_PROVIDED_DOCUMENT',
    brandId: brand().id,
    title: 'Demo kaynak',
    documentCode: null,
    version: null,
    publicationDate: null,
    obtainedAt: '2026-08-06T00:00:00.000Z',
    url: null,
    fileId: null,
    supplierName: null,
    pageNumber: null,
    notes: null,
    reliabilityLevel: 'UNVERIFIED',
    checksumSha256: null,
    isActive: true,
    isTestData: true,
    createdAt: '2026-08-06T00:00:00.000Z',
    updatedAt: '2026-08-06T00:00:00.000Z',
  };
}
