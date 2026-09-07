import { describe, expect, it } from 'vitest';

import { createEmptyDesignProject } from '../../designs/factories/createEmptyDesignProject';
import { DesignProject } from '../../designs/entities/DesignProject';
import { DesignNode } from '../../designs/entities/DesignNode';
import { calculateDesignMaterialSummary } from '../../designs/measurement/calculateDesignMaterialSummary';
import { buildProductionMaterialSummary } from '../productionMaterialSummary';
import { createAccessoryTargetsFromMaterialSummary } from '../accessoryTargets';
import { calculateFullDesignProduction } from '../fullDesignProductionEngine';
import {
  CompanyProductionRule,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
  TechnicalValue,
} from '../types';

describe('calculateFullDesignProduction', () => {
  it.each([
    ['fixed window', panel('fixed'), { sashes: 0, doors: 0, mullions: 0, glass: ['FIXED_GLAZING_OPENING'] }],
    ['single sash', panel('open-left'), { sashes: 2, doors: 0, mullions: 0, glass: ['SASH_INNER_OPENING'] }],
    [
      'fixed + sash',
      split('vertical', panel('fixed'), panel('open-right')),
      { sashes: 2, doors: 0, mullions: 1, glass: ['FIXED_GLAZING_OPENING', 'SASH_INNER_OPENING'] },
    ],
    [
      'mullion',
      split('horizontal', panel('fixed'), panel('fixed')),
      { sashes: 0, doors: 0, mullions: 1, glass: ['FIXED_GLAZING_OPENING', 'FIXED_GLAZING_OPENING'] },
    ],
    [
      'double sash',
      split('vertical', panel('open-left'), panel('open-right')),
      { sashes: 4, doors: 0, mullions: 1, glass: ['SASH_INNER_OPENING', 'SASH_INNER_OPENING'] },
    ],
    ['door', panel('door-right'), { sashes: 0, doors: 2, mullions: 0, glass: ['DOOR_GLAZING_OPENING'] }],
    [
      'door + glass + pvc panel',
      split('horizontal', panel('fixed'), panel('door-left', 'pvc-panel')),
      { sashes: 0, doors: 2, mullions: 1, glass: ['FIXED_GLAZING_OPENING', 'DOOR_GLAZING_OPENING'] },
    ],
  ] as const)('connects full design tree for %s', (_name, child, expected) => {
    const result = calculateFullDesignProduction(design(child), profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    expect(result.productionResult.overallStatus).toBe('COMPLETE');
    expect(result.productionResult.frameCuts.filter((piece) => piece.component === 'OUTER_FRAME')).toHaveLength(2);
    expect(result.productionResult.frameCuts.filter((piece) => piece.component === 'SASH')).toHaveLength(expected.sashes);
    expect(result.productionResult.frameCuts.filter((piece) => piece.component === 'DOOR_SASH')).toHaveLength(expected.doors);
    expect(result.productionResult.frameCuts.filter((piece) => piece.component === 'MULLION')).toHaveLength(expected.mullions);
    expect(result.glassCalculation.results.map((row) => row.glazingContext).sort()).toEqual([...expected.glass].sort());
    expect(result.reinforcementCalculation.bomRows.length).toBeGreaterThan(0);

    const summary = buildProductionMaterialSummary({
      frameCuts: result.productionResult.frameCuts,
      cutResults: result.productionResult.cutResults,
      glassRows: result.glassCalculation.bomRows,
      reinforcementRows: result.reinforcementCalculation.bomRows,
    });
    expect(summary.profileRows.length).toBeGreaterThan(0);
    expect(summary.glassRows.length).toBeGreaterThan(0);
    expect(summary.reinforcementRows.length).toBeGreaterThan(0);
  });

  it('does not silently drop missing child rules', () => {
    const system = profileSystem({ withoutSashRule: true });
    const result = calculateFullDesignProduction(design(panel('open-left')), system);

    expect(result.productionResult.ok).toBe(false);
    if (!result.productionResult.ok) {
      expect(result.productionResult.issues.some((issue) => issue.code === 'MISSING_CUT_RULE')).toBe(true);
    }
  });

  it('does not require sash or mullion codes for a fixed single-panel design', () => {
    const system = profileSystem({ sashProfileCode: '', mullionProfileCode: '' });
    const result = calculateFullDesignProduction(design(panel('fixed')), system);

    expect(result.productionResult.ok).toBe(true);
  });

  it('blocks opening designs when sash profile code is missing', () => {
    const system = profileSystem({ sashProfileCode: '' });
    const result = calculateFullDesignProduction(design(panel('open-left')), system);

    expect(result.productionResult.ok).toBe(false);
    if (!result.productionResult.ok) {
      expect(result.productionResult.issues).toContainEqual(
        expect.objectContaining({ code: 'SASH_PROFILE_NOT_FOUND', field: 'sashProfileCode' }),
      );
    }
  });

  it('blocks split designs when mullion profile code is missing', () => {
    const system = profileSystem({ mullionProfileCode: '' });
    const result = calculateFullDesignProduction(design(split('vertical', panel('fixed'), panel('fixed'))), system);

    expect(result.productionResult.ok).toBe(false);
    if (!result.productionResult.ok) {
      expect(result.productionResult.issues).toContainEqual(
        expect.objectContaining({ code: 'MULLION_PROFILE_NOT_FOUND', field: 'mullionProfileCode' }),
      );
    }
  });

  it('cuts mullion and T profiles straight', () => {
    const result = calculateFullDesignProduction(design(split('horizontal', panel('fixed'), panel('fixed'))), profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    const mullionCuts = result.productionResult.frameCuts.filter((piece) => piece.component === 'MULLION');
    expect(mullionCuts).toHaveLength(1);
    expect(mullionCuts[0]).toMatchObject({ angleStartDeg: 90, angleEndDeg: 90 });
  });

  it('uses the door sash profile code for door leaf cuts', () => {
    const result = calculateFullDesignProduction(design(panel('door-right')), profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    const doorCuts = result.productionResult.frameCuts.filter((piece) => piece.component === 'DOOR_SASH');
    expect(doorCuts).toHaveLength(2);
    expect(doorCuts.every((piece) => piece.profileCode === 'DOOR_SASH')).toBe(true);
  });

  it('keeps profile production but skips glazing for glassless production designs', () => {
    const glassless = {
      ...design(split('vertical', panel('fixed'), panel('open-right'))),
      rootNode: {
        id: 'glassless-frame',
        type: 'frame' as const,
        productType: 'glassless_production' as const,
        child: split('vertical', panel('fixed'), panel('open-right')),
      },
    };
    const result = calculateFullDesignProduction(glassless, profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    expect(result.productionResult.frameCuts.length).toBeGreaterThan(0);
    expect(result.glassCalculation.results).toEqual([]);
    expect(result.glassCalculation.bomRows).toEqual([]);
    expect(result.glassCalculation.overallStatus).toBe('COMPLETE');
    expect(result.reinforcementCalculation.bomRows.length).toBeGreaterThan(0);
  });

  it('splits one-side sloped outer frames into separate straight and angled cuts', () => {
    const sloped = {
      ...design(panel('fixed')),
      width: 1200,
      height: 1800,
      rootNode: {
        id: 'sloped-frame',
        type: 'frame' as const,
        shape: { type: 'sloped-top' as const, highSide: 'left' as const, shoulderRatio: 0.25 },
        child: panel('fixed'),
      },
    };
    const result = calculateFullDesignProduction(sloped, profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    const outerFrameCuts = result.productionResult.frameCuts.filter((piece) => piece.component === 'OUTER_FRAME');
    const topCut = outerFrameCuts.find((piece) =>
      piece.calculationTrace.some((item) => String(item.value).includes('Ust egimli')),
    );

    expect(outerFrameCuts).toHaveLength(4);
    expect(outerFrameCuts.filter((piece) => piece.orientation === 'HORIZONTAL')).toHaveLength(2);
    expect(outerFrameCuts.filter((piece) => piece.orientation === 'VERTICAL')).toHaveLength(2);
    expect(topCut?.cutResult?.referenceMeasurementMm).toBeGreaterThan(sloped.width);
    expect(topCut?.angleStartDeg).not.toBe(topCut?.angleEndDeg);

    const summary = buildProductionMaterialSummary({
      frameCuts: result.productionResult.frameCuts,
      cutResults: result.productionResult.cutResults,
      glassRows: result.glassCalculation.bomRows,
      reinforcementRows: result.reinforcementCalculation.bomRows,
    });
    expect(
      summary.profileRows.some((row) => row.sourceIds.some((sourceId) => sourceId.includes('Ust egimli kasa profili'))),
    ).toBe(true);
  });

  it('splits arched outer frames into bottom, side and curved top cuts', () => {
    const child = split(
      'horizontal',
      split('vertical', panel('fixed'), split('vertical', panel('fixed'), panel('fixed'))),
      split('vertical', panel('fixed'), panel('fixed')),
    );
    const arched = {
      ...design(child),
      width: 1600,
      height: 1900,
      rootNode: {
        id: 'arched-frame',
        type: 'frame' as const,
        shape: { type: 'arch-top' as const, archHeight: 620 },
        child,
      },
    };
    const result = calculateFullDesignProduction(arched, profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    const outerFrameCuts = result.productionResult.frameCuts.filter((piece) => piece.component === 'OUTER_FRAME');
    const archCut = outerFrameCuts.find((piece) =>
      piece.calculationTrace.some((item) => String(item.value).includes('Ust kemer kasa profili')),
    );
    const sideCut = outerFrameCuts.find((piece) =>
      piece.calculationTrace.some((item) => String(item.value).includes('Yan dik kasa profili')),
    );

    expect(outerFrameCuts).toHaveLength(3);
    expect(archCut?.quantity).toBe(1);
    expect(archCut?.shapeLabel).toBe('Kavisli bukum');
    expect(archCut?.cutResult?.referenceMeasurementMm).toBeGreaterThan(arched.width);
    expect(sideCut?.quantity).toBe(2);
    expect(sideCut?.cutResult?.referenceMeasurementMm).toBe(arched.height - 620);
    expect(
      result.productionResult.frameCuts.some(
        (piece) =>
          piece.component === 'MULLION' &&
          (piece.cutResult?.referenceMeasurementMm ?? Number.POSITIVE_INFINITY) < 900,
      ),
    ).toBe(true);
    expect(
      buildProductionMaterialSummary({
        frameCuts: result.productionResult.frameCuts,
        cutResults: result.productionResult.cutResults,
        glassRows: result.glassCalculation.bomRows,
        reinforcementRows: result.reinforcementCalculation.bomRows,
      }).profileRows.some((row) => row.sourceIds.some((sourceId) => sourceId.includes('Ust kemer kasa profili'))),
    ).toBe(true);
  });

  it('creates accessory targets from real opening types without treating doors as normal sashes', () => {
    const materialSummary = calculateDesignMaterialSummary(design(split('vertical', panel('fixed'), panel('door-left'))));
    const targets = createAccessoryTargetsFromMaterialSummary(materialSummary, accessoryRules());

    expect(targets.map((target) => target.context).sort()).toEqual(['DOOR', 'DOOR_SASH', 'FIXED_WINDOW'].sort());
  });

  it('uses measured split sizes for production glass and mullion cut references', () => {
    const measuredRoot = {
      id: 'frame-measured',
      type: 'frame' as const,
      child: {
        id: 'split-horizontal-measured',
        type: 'split' as const,
        direction: 'horizontal' as const,
        ratio: 1585 / 2220,
        sizesMm: [1585, 635] as [number, number],
        first: split(
          'vertical',
          panel('fixed'),
          split('vertical', panel('fixed'), panel('fixed'), 734 / 1467, [734, 733]),
          733 / 2200,
          [733, 1467],
        ),
        second: panel('fixed'),
      },
    };
    const measuredDesign = {
      ...design(panel('fixed')),
      width: 2200,
      height: 2220,
      rootNode: measuredRoot,
    };

    const result = calculateFullDesignProduction(measuredDesign, profileSystem());

    expect(result.productionResult.ok).toBe(true);
    if (!result.productionResult.ok) {
      return;
    }

    const mullionCuts = result.productionResult.frameCuts.filter((piece) => piece.component === 'MULLION');
    expect(mullionCuts.map((piece) => piece.cutResult?.referenceMeasurementMm).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
      1585,
      1585,
      2200,
    ]);
    expect(mullionCuts.map((piece) =>
      piece.cutResult?.status === 'SUCCESS' ? piece.cutResult.finalCutLengthMm : null,
    ).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1509, 1509, 2124]);
    expect(result.glassCalculation.bomRows).toEqual([
      expect.objectContaining({ widthMm: 633, heightMm: 1485, quantity: 2 }),
      expect.objectContaining({ widthMm: 634, heightMm: 1485, quantity: 1 }),
      expect.objectContaining({ widthMm: 2100, heightMm: 535, quantity: 1 }),
    ]);
  });
});

function design(child: DesignNode): DesignProject {
  return {
    ...createEmptyDesignProject({ name: 'Full tree', width: 1600, height: 2100 }),
    id: 'design-full-tree',
    rootNode: {
      id: 'frame-1',
      type: 'frame',
      child,
    },
    defaultGlass: {
      glassTypeId: 'double-glass',
      formula: '4+16+4',
      thickness: 24,
      color: null,
      pattern: null,
      lowE: false,
      tempered: false,
      laminated: false,
      decorativeBar: null,
    },
  };
}

function split(
  direction: 'horizontal' | 'vertical',
  first: DesignNode,
  second: DesignNode,
  ratio = 0.5,
  sizesMm?: [number, number],
): DesignNode {
  return {
    id: `split-${direction}-${Math.random().toString(36).slice(2)}`,
    type: 'split',
    direction,
    ratio,
    first,
    second,
    ...(sizesMm ? { sizesMm } : null),
  };
}

function panel(openingType: DesignProject['rootNode'] extends never ? never : 'fixed' | 'open-left' | 'open-right' | 'door-left' | 'door-right', glassTypeId = 'double-glass'): DesignNode {
  return {
    id: `panel-${openingType}-${Math.random().toString(36).slice(2)}`,
    type: 'panel',
    openingType,
    insectScreen: null,
    glass: {
      glassTypeId,
      formula: glassTypeId === 'pvc-panel' ? 'PVC Panel' : '4+16+4',
      thickness: glassTypeId === 'pvc-panel' ? 24 : 24,
      color: null,
      pattern: null,
      lowE: false,
      tempered: false,
      laminated: false,
      decorativeBar: null,
    },
    accessories: [],
    notes: null,
  };
}

function profileSystem(
  options: { withoutSashRule?: boolean } & Partial<Pick<ProductionProfileSystem, 'sashProfileCode' | 'doorSashProfileCode' | 'mullionProfileCode'>> = {},
): ProductionProfileSystem {
  return {
    id: 'system-1',
    companyId: 'company-1',
    catalogProfileId: 'case-1',
    displayName: 'Full Tree System',
    brand: 'Test',
    seriesName: 'Tree',
    version: '1.0.0',
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: 'CASE',
    sashProfileCode: options.sashProfileCode ?? 'SASH',
    doorSashProfileCode: options.doorSashProfileCode ?? 'DOOR_SASH',
    mullionProfileCode: options.mullionProfileCode ?? 'MULLION',
    glazingBeadProfileCode: 'BEAD',
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH',
    productionOverrides: {
      weldingAllowanceMethod: 'ADD_TO_CUT',
      weldingAllowanceMm: 4,
      weldingAllowanceScope: 'PER_PIECE_TOTAL',
      sawKerfMm: 3,
      kerfStrategy: 'PER_PIECE_CUT',
      stockLengthMm: 6000,
      horizontalCutAngleDeg: 45,
      verticalCutAngleDeg: 45,
    },
    companyProductionRules: [
      cutRule('case-cut', 'CASE', 'case-1', 'OUTER_DIMENSION', 64),
      ...(options.withoutSashRule ? [] : [cutRule('sash-cut', 'SASH', 'SASH', 'SASH', 120)]),
      cutRule('door-cut', 'DOOR_SASH', 'DOOR_SASH', 'DOOR_SASH', 140),
      cutRule('mullion-cut', 'MULLION', 'MULLION', 'MULLION', 80),
      glazingRule('fixed-glass', 'FIXED_GLAZING_OPENING', 100),
      glazingRule('sash-glass', 'SASH_INNER_OPENING', 150),
      glazingRule('door-glass', 'DOOR_GLAZING_OPENING', 170),
      reinforcementRule(),
      ...accessoryRules(),
    ],
    technicalValues: technicalValues(),
    cuttingRules: [],
    createdAt: '2026-08-20T00:00:00.000Z',
    updatedAt: '2026-08-20T00:00:00.000Z',
  };
}

function cutRule(
  id: string,
  resultProfileType: CompanyProductionRule['resultProfileType'],
  resultProfileId: string,
  referenceContext: CompanyProductionRule['referenceContext'],
  valueMm: number,
): CompanyProductionRule {
  return baseRule({
    id,
    ruleType: 'CUT',
    resultProfileType,
    resultProfileId,
    referenceContext,
    operation: 'SUBTRACT',
    valueMm,
  });
}

function glazingRule(id: string, targetContext: NonNullable<CompanyProductionRule['targetContext']>, valueMm: number): CompanyProductionRule {
  return baseRule({
    id,
    ruleType: 'GLAZING',
    referenceContext: 'GLASS_OPENING',
    targetContext,
    widthOperation: 'SUBTRACT',
    widthValueMm: valueMm,
    heightOperation: 'SUBTRACT',
    heightValueMm: valueMm,
    operation: 'SUBTRACT',
    valueMm,
  });
}

function reinforcementRule(): CompanyProductionRule {
  return baseRule({
    id: 'reinforcement',
    ruleType: 'REINFORCEMENT',
    referenceContext: 'PROFILE_LENGTH',
    sourceProfileType: null,
    reinforcementProfileId: 'steel-1',
    reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
    quantityRule: 'ONE_PER_SOURCE_PIECE',
    operation: 'SUBTRACT',
    valueMm: 40,
  });
}

function accessoryRules(): CompanyProductionRule[] {
  return [
    accessoryRule('fixed-accessory', 'FIXED_WINDOW', 'OTHER'),
    accessoryRule('door-accessory', 'DOOR', 'HINGE'),
    accessoryRule('door-sash-accessory', 'DOOR_SASH', 'HANDLE'),
  ];
}

function accessoryRule(
  id: string,
  context: NonNullable<CompanyProductionRule['accessoryTargetContext']>,
  category: NonNullable<CompanyProductionRule['accessoryCategory']>,
): CompanyProductionRule {
  return baseRule({
    id,
    ruleType: 'ACCESSORY',
    referenceContext: 'OTHER',
    accessoryTargetContext: context,
    accessoryId: id,
    accessoryCategory: category,
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity: 1,
    operation: 'ADD',
    valueMm: 0,
  });
}

function baseRule(overrides: Partial<CompanyProductionRule> & Pick<CompanyProductionRule, 'id' | 'ruleType'>): CompanyProductionRule {
  return {
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
    resultProfileType: null,
    resultProfileId: null,
    referenceContext: 'OTHER',
    operation: 'SUBTRACT',
    valueMm: 0,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: '2026-08-20T00:00:00.000Z',
    verifiedByUserId: 'test',
    status: 'ACTIVE',
    createdAt: '2026-08-20T00:00:00.000Z',
    updatedAt: '2026-08-20T00:00:00.000Z',
    ...overrides,
  };
}

function technicalValues(): ProfileSystemTechnicalValues {
  return {
    stockLengthMm: tv(6000, 'MM'),
    horizontalFrameAdjustmentMm: tv(0, 'MM'),
    verticalFrameAdjustmentMm: tv(0, 'MM'),
    horizontalCutAngleDeg: tv(45, 'DEGREE'),
    verticalCutAngleDeg: tv(45, 'DEGREE'),
    sawKerfMm: tv(3, 'MM'),
    startTrimMm: tv(0, 'MM'),
    endTrimMm: tv(0, 'MM'),
    weldingAllowanceMmPerEnd: tv(2, 'MM'),
  };
}

function tv(value: number, unit: TechnicalValue['unit']): TechnicalValue {
  return {
    value,
    unit,
    status: 'VERIFIED',
  };
}
