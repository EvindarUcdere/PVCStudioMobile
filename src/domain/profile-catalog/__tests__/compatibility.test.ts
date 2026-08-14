import { describe, expect, it } from 'vitest';

import {
  assertCanCreateProfileCompatibility,
  createProfileCompatibilityId,
  getCompatibleProfileResults,
  ProfileCompatibilityError,
} from '../compatibility';
import { ProfileCatalogProfile, ProfileCompatibility } from '../types';

describe('profile compatibility', () => {
  it('creates CASE to SASH relation successfully', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(caseToSashInput(), {
        sourceProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
        targetProfile: profile({ id: 'sash-1', profileType: 'SASH' }),
      }),
    ).not.toThrow();
  });

  it('prevents duplicate active relation', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(caseToSashInput(), {
        sourceProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
        targetProfile: profile({ id: 'sash-1', profileType: 'SASH' }),
        existingCompatibility: compatibility(),
      }),
    ).toThrowError(ProfileCompatibilityError);
  });

  it('prevents self reference', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(
        { ...caseToSashInput(), targetProfileId: 'case-1' },
        {
          sourceProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
          targetProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
        },
      ),
    ).toThrowError(expect.objectContaining({ code: 'SELF_REFERENCE' }));
  });

  it('prevents cross-system relation', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(caseToSashInput(), {
        sourceProfile: profile({ id: 'case-1', profileType: 'FRAME', systemId: 'garnet-70' }),
        targetProfile: profile({ id: 'sash-1', profileType: 'SASH', systemId: 'safir-70' }),
      }),
    ).toThrowError(expect.objectContaining({ code: 'SYSTEM_MISMATCH' }));
  });

  it('prevents compatibility type and target profile type mismatch', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(caseToSashInput(), {
        sourceProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
        targetProfile: profile({ id: 'sash-1', profileType: 'FRAME' }),
      }),
    ).toThrowError(expect.objectContaining({ code: 'PROFILE_TYPE_MISMATCH' }));
  });

  it('prevents archived target profile relation', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(caseToSashInput(), {
        sourceProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
        targetProfile: profile({ id: 'sash-1', profileType: 'SASH', verificationStatus: 'ARCHIVED' }),
      }),
    ).toThrowError(expect.objectContaining({ code: 'ARCHIVED_PROFILE' }));
  });

  it('lists relations by source profile', () => {
    const results = getCompatibleProfileResults(
      [compatibility()],
      [profile({ id: 'sash-1', profileType: 'SASH' })],
      { systemId: 'garnet-70', sourceProfileId: 'case-1' },
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.profile.id).toBe('sash-1');
  });

  it('filters relations by compatibility type', () => {
    const compatibilities = [
      compatibility(),
      compatibility({ targetProfileId: 'mullion-1', compatibilityType: 'MULLION' }),
    ];
    const profiles = [
      profile({ id: 'sash-1', profileType: 'SASH' }),
      profile({ id: 'mullion-1', profileType: 'MULLION' }),
    ];

    expect(getCompatibleProfileResults(compatibilities, profiles, {
      systemId: 'garnet-70',
      sourceProfileId: 'case-1',
      compatibilityType: 'SASH',
    })).toHaveLength(1);
  });

  it('does not show archived relation in active query', () => {
    expect(getCompatibleProfileResults(
      [compatibility({ status: 'ARCHIVED' })],
      [profile({ id: 'sash-1', profileType: 'SASH' })],
      { systemId: 'garnet-70', sourceProfileId: 'case-1' },
    )).toEqual([]);
  });

  it('does not crash when legacy target profile type is missing', () => {
    expect(() =>
      assertCanCreateProfileCompatibility(caseToSashInput(), {
        sourceProfile: profile({ id: 'case-1', profileType: 'FRAME' }),
        targetProfile: { ...profile({ id: 'sash-1', profileType: 'SASH' }), profileType: undefined } as unknown as ProfileCatalogProfile,
      }),
    ).not.toThrow();
  });

  it('uses deterministic document ids for duplicate prevention', () => {
    expect(createProfileCompatibilityId(caseToSashInput())).toBe('garnet-70__case-1__sash-1__SASH');
  });
});

function caseToSashInput() {
  return {
    systemId: 'garnet-70',
    sourceProfileId: 'case-1',
    targetProfileId: 'sash-1',
    compatibilityType: 'SASH' as const,
  };
}

function compatibility(overrides: Partial<ProfileCompatibility> = {}): ProfileCompatibility {
  return {
    id: 'garnet-70__case-1__sash-1__SASH',
    systemId: 'garnet-70',
    sourceProfileId: 'case-1',
    targetProfileId: 'sash-1',
    compatibilityType: 'SASH',
    sourceId: null,
    sourcePage: null,
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    isTestData: true,
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    ...overrides,
  };
}

function profile(overrides: Partial<ProfileCatalogProfile> = {}): ProfileCatalogProfile {
  return {
    id: 'profile-1',
    systemId: 'garnet-70',
    manufacturerProfileCode: 'P-001',
    normalizedProfileCode: 'P001',
    name: 'Demo profil',
    normalizedName: 'demo-profil',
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
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}
