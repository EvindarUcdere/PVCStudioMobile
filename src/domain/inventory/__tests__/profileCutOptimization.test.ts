import { describe, expect, it } from 'vitest';

import {
  cutsFromCalculationResults,
  cutsFromFramePieces,
  groupCutsByProfile,
  optimizeGroupedProfileCuts,
  optimizeProfileCuts,
  ProfileCutForOptimization,
} from '../profileCutOptimization';
import { CalculatedCutResult } from '../../production-calculation/types';

describe('profileCutOptimization', () => {
  it('packs exact cuts into one bar with zero kerf', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 0,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([2000, 2000, 2000]),
    });

    expect(result).toMatchObject({
      status: 'COMPLETE',
      totalBars: 1,
      totalCutLengthMm: 6000,
      totalKerfLossMm: 0,
      totalWasteMm: 0,
      requiredBars: 1,
    });
  });

  it('applies kerf to stock consumption without changing cut lengths', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 50,
      kerfStrategy: 'BETWEEN_PIECES_ONLY',
      cuts: cuts([2000, 2000, 1900]),
    });

    expect(result.status).toBe('COMPLETE');
    if (result.status !== 'COMPLETE') {
      throw new Error('Expected complete result.');
    }

    expect(result.bars).toHaveLength(1);
    expect(result.bars[0]).toMatchObject({
      usedMaterialMm: 6000,
      kerfLossMm: 100,
      remainingMm: 0,
    });
    expect(result.bars[0]?.cuts.map((cut) => cut.lengthMm)).toEqual([2000, 2000, 1900]);
  });

  it('uses multiple bars when cuts do not fit together', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 0,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([3500, 3500]),
    });

    expect(result).toMatchObject({
      status: 'COMPLETE',
      totalBars: 2,
      requiredBars: 2,
    });
  });

  it('blocks oversized cuts', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 0,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([6200]),
    });

    expect(result).toMatchObject({
      status: 'BLOCKED',
      issues: [expect.objectContaining({ code: 'CUT_LONGER_THAN_STOCK' })],
    });
  });

  it('does not default missing stock length to 6000', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: null,
      sawKerfMm: 0,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([1000]),
    });

    expect(result).toMatchObject({
      status: 'BLOCKED',
      issues: [expect.objectContaining({ code: 'MISSING_STOCK_LENGTH' })],
    });
  });

  it('does not treat null saw kerf as zero', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: null,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([1000]),
    });

    expect(result).toMatchObject({
      status: 'BLOCKED',
      issues: [expect.objectContaining({ code: 'MISSING_SAW_KERF' })],
    });
  });

  it('accepts explicit zero saw kerf', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 0,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([1000]),
    });

    expect(result).toMatchObject({
      status: 'COMPLETE',
      totalKerfLossMm: 0,
    });
  });

  it('blocks when kerf strategy is unknown', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 5,
      kerfStrategy: null,
      cuts: cuts([1000]),
    });

    expect(result).toMatchObject({
      status: 'BLOCKED',
      issues: [expect.objectContaining({ code: 'KERF_STRATEGY_UNKNOWN' })],
    });
  });

  it('groups cuts by profile, color and variant', () => {
    const grouped = groupCutsByProfile([
      cut('a-1', 'profile-a', 1000, 'white'),
      cut('a-2', 'profile-a', 1000, 'anthracite'),
      cut('b-1', 'profile-b', 1000, 'white'),
      cut('a-3', 'profile-a', 1000, 'white'),
    ]);

    expect(grouped.map((group) => group.map((item) => item.cutId))).toEqual([
      ['a-1', 'a-3'],
      ['a-2'],
      ['b-1'],
    ]);
  });

  it('returns partial grouped optimization when one profile is blocked', () => {
    const result = optimizeGroupedProfileCuts([
      {
        profileId: 'profile-a',
        stockLengthMm: 6000,
        sawKerfMm: 0,
        kerfStrategy: 'PER_PIECE_CUT',
        cuts: cuts([1000]),
      },
      {
        profileId: 'profile-b',
        stockLengthMm: null,
        sawKerfMm: 0,
        kerfStrategy: 'PER_PIECE_CUT',
        cuts: cuts([1000], 'profile-b'),
      },
    ]);

    expect(result.status).toBe('PARTIAL');
  });

  it('is deterministic for the same input', () => {
    const input = {
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 5,
      kerfStrategy: 'PER_PIECE_CUT' as const,
      cuts: cuts([1300, 2400, 900, 2400, 1300]),
    };

    expect(optimizeProfileCuts(input)).toEqual(optimizeProfileCuts(input));
  });

  it('keeps decimal precision', () => {
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 0,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: cuts([1436.5]),
    });

    expect(result.status === 'COMPLETE' ? result.totalCutLengthMm : null).toBe(1436.5);
    expect(result.status === 'COMPLETE' ? result.bars[0]?.cuts[0]?.lengthMm : null).toBe(1436.5);
  });

  it('uses Faz 8 final cut lengths without reapplying rule or welding', () => {
    const faz8Cut = successfulCutResult(1442);
    const optimizedCuts = cutsFromCalculationResults([faz8Cut]);
    const result = optimizeProfileCuts({
      profileId: 'profile-a',
      stockLengthMm: 6000,
      sawKerfMm: 5,
      kerfStrategy: 'PER_PIECE_CUT',
      cuts: optimizedCuts,
    });

    expect(optimizedCuts[0]?.lengthMm).toBe(1442);
    expect(result.status === 'COMPLETE' ? result.bars[0]?.cuts[0]?.lengthMm : null).toBe(1442);
    expect(result.status === 'COMPLETE' ? result.bars[0]?.usedMaterialMm : null).toBe(1447);
  });

  it('expands frame cut quantity before stock optimization', () => {
    const optimizedCuts = cutsFromFramePieces([
      {
        component: 'OUTER_FRAME',
        profileCode: 'FRAME-001',
        reference: 'PRE_WELD_CUT_LENGTH',
        orientation: 'HORIZONTAL',
        cutLengthMm: 1442,
        quantity: 2,
        angleStartDeg: 45,
        angleEndDeg: 45,
        calculationTrace: [],
        cutResult: successfulCutResult(1442),
      },
    ]);

    expect(optimizedCuts).toHaveLength(2);
    expect(optimizedCuts.map((cut) => cut.lengthMm)).toEqual([1442, 1442]);
  });
});

function cuts(lengths: number[], profileId = 'profile-a'): ProfileCutForOptimization[] {
  return lengths.map((lengthMm, index) => cut(`cut-${index}`, profileId, lengthMm));
}

function cut(cutId: string, profileId: string, lengthMm: number, color?: string): ProfileCutForOptimization {
  return {
    cutId,
    profileId,
    color,
    lengthMm,
  };
}

function successfulCutResult(finalCutLengthMm: number): Extract<CalculatedCutResult, { status: 'SUCCESS' }> {
  return {
    status: 'SUCCESS',
    profileId: 'profile-a',
    profileType: 'CASE',
    referenceContext: 'OUTER_DIMENSION',
    referenceMeasurementMm: 1500,
    baseCutLengthMm: 1436,
    weldingAllowanceAppliedMm: 6,
    finalCutLengthMm,
    ruleTrace: {
      ruleId: 'rule-1',
      ruleSource: 'COMPANY',
      referenceContext: 'OUTER_DIMENSION',
      operation: 'SUBTRACT',
      valueMm: 64,
    },
    weldingAllowance: {
      method: 'ADD_TO_CUT',
      scope: 'PER_PIECE_TOTAL',
      valueMm: 6,
      appliedTotalMm: 6,
    },
    snapshot: {
      profileId: 'profile-a',
      ruleId: 'rule-1',
      operation: 'SUBTRACT',
      ruleValueMm: 64,
      referenceMeasurementMm: 1500,
      baseCutLengthMm: 1436,
      weldingMethod: 'ADD_TO_CUT',
      weldingScope: 'PER_PIECE_TOTAL',
      weldingValueMm: 6,
      finalCutLengthMm,
    },
  };
}
