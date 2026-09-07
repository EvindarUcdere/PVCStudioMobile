import { z } from 'zod';

import {
  ProfileCatalogItem,
  ProfileCategory,
  ProfileSourceReference,
  ProfileVerificationStatus,
  ProductionCuttingRule,
  CompanyProductionRule,
  CompanyProfileCompatibility,
  ProductionMaterialType,
  ProductionProfileSystem,
  ProductionProfileType,
  ProductionTechnicalSourceType,
  ProfileSystemTechnicalValues,
  WeldingAllowanceMode,
} from './types';

export const technicalValueSchema = z.object({
  value: z.number().refine(Number.isFinite, 'Technical value must be finite'),
  unit: z.enum(['MM', 'DEGREE', 'PERCENT', 'PIECE', 'KG_PER_METER']),
  status: z.enum(['DRAFT', 'VERIFIED']),
  source: z.string().optional(),
  note: z.string().optional(),
  verifiedAt: z.string().optional(),
});

export const technicalValuesSchema: z.ZodType<ProfileSystemTechnicalValues> = z.object({
  stockLengthMm: technicalValueSchema,
  horizontalFrameAdjustmentMm: technicalValueSchema,
  verticalFrameAdjustmentMm: technicalValueSchema,
  horizontalCutAngleDeg: technicalValueSchema,
  verticalCutAngleDeg: technicalValueSchema,
  sawKerfMm: technicalValueSchema,
  startTrimMm: technicalValueSchema,
  endTrimMm: technicalValueSchema,
  weldingAllowanceMmPerEnd: technicalValueSchema,
  fixedGlassDeductionLeftMm: technicalValueSchema.optional(),
  fixedGlassDeductionRightMm: technicalValueSchema.optional(),
  fixedGlassDeductionTopMm: technicalValueSchema.optional(),
  fixedGlassDeductionBottomMm: technicalValueSchema.optional(),
  glazingBeadHorizontalDeductionMm: technicalValueSchema.optional(),
  glazingBeadVerticalDeductionMm: technicalValueSchema.optional(),
  steelFrameDeductionMm: technicalValueSchema.optional(),
  steelSashDeductionMm: technicalValueSchema.optional(),
  mullionDeductionMm: technicalValueSchema.optional(),
  transomDeductionMm: technicalValueSchema.optional(),
  cuttingWastePercent: technicalValueSchema.optional(),
  screwCountPerWindow: technicalValueSchema.optional(),
  sectionWidthMm: technicalValueSchema.optional(),
  sectionHeightMm: technicalValueSchema.optional(),
  wallThicknessMm: technicalValueSchema.optional(),
  materialThicknessMm: technicalValueSchema.optional(),
  weightKgPerMeter: technicalValueSchema.optional(),
  glassMinMm: technicalValueSchema.optional(),
  glassMaxMm: technicalValueSchema.optional(),
}).superRefine((values, context) => {
  addPositiveTechnicalIssue(context, values.sectionWidthMm, 'sectionWidthMm');
  addPositiveTechnicalIssue(context, values.sectionHeightMm, 'sectionHeightMm');
  addPositiveTechnicalIssue(context, values.wallThicknessMm, 'wallThicknessMm');
  addPositiveTechnicalIssue(context, values.materialThicknessMm, 'materialThicknessMm');
  addPositiveTechnicalIssue(context, values.weightKgPerMeter, 'weightKgPerMeter');
  addNonNegativeTechnicalIssue(context, values.glassMinMm, 'glassMinMm');
  addNonNegativeTechnicalIssue(context, values.glassMaxMm, 'glassMaxMm');

  if (
    values.glassMinMm &&
    values.glassMaxMm &&
    values.glassMaxMm.value < values.glassMinMm.value
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'glassMaxMm must be greater than or equal to glassMinMm',
      path: ['glassMaxMm', 'value'],
    });
  }
});

export const verificationStatusSchema: z.ZodType<ProfileVerificationStatus> = z.enum([
  'verified_official',
  'verified_catalog',
  'verified_distributor',
  'measured',
  'draft',
]);

export const productionProfileTypeSchema: z.ZodType<ProductionProfileType> = z.enum([
  'CASE',
  'SASH',
  'DOOR_SASH',
  'MULLION',
  'GLAZING_BEAD',
  'TRIM',
  'REINFORCEMENT',
  'ADAPTER',
  'CONNECTOR',
  'OTHER',
]);

export const productionMaterialTypeSchema: z.ZodType<ProductionMaterialType> = z.enum([
  'PVC',
  'STEEL',
  'ALUMINUM',
  'OTHER',
]);

export const productionTechnicalSourceTypeSchema: z.ZodType<ProductionTechnicalSourceType> = z.enum([
  'OFFICIAL_CATALOG',
  'WORKSHOP_VERIFIED',
  'MANUAL',
  'LEGACY_CATALOG',
  'LEGACY',
]);

export const profileCategorySchema: z.ZodType<ProfileCategory> = z.enum([
  'frame',
  'sash',
  'door_sash',
  'mullion',
  'static_mullion',
  't_frame',
  'glazing_bead',
  'adapter',
  'connector',
  'corner',
  'trim',
  'sill',
  'sliding',
  'insect_screen',
  'steel',
  'gasket',
  'accessory',
  'other',
]);

export const sourceReferenceSchema: z.ZodType<ProfileSourceReference> = z.object({
  manufacturer: z.string(),
  catalogName: z.string(),
  publicationDate: z.string().optional(),
  pageNumber: z.string().optional(),
  pdfUrl: z.string().optional(),
  officialWebsite: z.string().optional(),
  note: z.string().optional(),
});

export const profileCatalogItemSchema: z.ZodType<ProfileCatalogItem> = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  category: profileCategorySchema,
  verificationStatus: verificationStatusSchema,
  sourceReferenceId: z.string().optional(),
  sectionImageUrl: z.string().optional(),
  cadFileUrl: z.string().optional(),
  stockLengthMm: z.number().optional(),
  weightKgPerMeter: z.number().optional(),
  compatibleSeries: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

export const cuttingRuleSchema: z.ZodType<ProductionCuttingRule> = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  component: z.enum([
    'GLAZING_BEAD_HORIZONTAL',
    'GLAZING_BEAD_VERTICAL',
    'STEEL_FRAME_HORIZONTAL',
    'STEEL_FRAME_VERTICAL',
    'STEEL_SASH_HORIZONTAL',
    'STEEL_SASH_VERTICAL',
    'MULLION',
    'TRANSOM',
    'SCREW',
  ]),
  status: z.enum(['DRAFT', 'VERIFIED']),
  baseDimension: z.enum(['OUTER_WIDTH', 'OUTER_HEIGHT', 'GLASS_WIDTH', 'GLASS_HEIGHT', 'NONE']),
  operation: z.enum(['NONE', 'ADD_TECHNICAL_VALUE', 'SUBTRACT_TECHNICAL_VALUE']),
  technicalValueField: z.string().optional() as z.ZodType<ProductionCuttingRule['technicalValueField']>,
  quantity: z.number().positive(),
  source: z.string().optional(),
  note: z.string().optional(),
  verifiedAt: z.string().optional(),
});

const finiteNumberSchema = z.number().refine(Number.isFinite, 'Value must be finite');

export const companyProductionRuleSchema: z.ZodType<CompanyProductionRule> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  productionProfileSystemId: z.string().min(1),
  ruleType: z.enum(['CUT', 'REINFORCEMENT', 'GLAZING', 'ACCESSORY', 'PROCESSING']),
  resultProfileType: productionProfileTypeSchema.nullable().optional(),
  resultProfileId: z.string().nullable().optional(),
  sourceProfileId: z.string().nullable().optional(),
  targetProfileId: z.string().nullable().optional(),
  referenceContext: z.enum([
    'OUTER_DIMENSION',
    'INNER_OPENING',
    'FRAME',
    'SASH',
    'DOOR_SASH',
    'MULLION',
    'GLASS_OPENING',
    'PROFILE_LENGTH',
    'OTHER',
  ]),
  operation: z.enum(['ADD', 'SUBTRACT']),
  valueMm: z.number().nonnegative().refine(Number.isFinite, 'valueMm must be finite'),
  targetContext: z.enum([
    'FRAME_OPENING',
    'SASH_INNER_OPENING',
    'MULLION_OPENING',
    'FIXED_GLAZING_OPENING',
    'DOOR_GLAZING_OPENING',
    'OTHER',
  ]).nullable().optional(),
  widthOperation: z.enum(['ADD', 'SUBTRACT']).nullable().optional(),
  widthValueMm: z.number().nonnegative().refine(Number.isFinite, 'widthValueMm must be finite').nullable().optional(),
  heightOperation: z.enum(['ADD', 'SUBTRACT']).nullable().optional(),
  heightValueMm: z.number().nonnegative().refine(Number.isFinite, 'heightValueMm must be finite').nullable().optional(),
  glazingBeadProfileId: z.string().nullable().optional(),
  sourceProfileType: productionProfileTypeSchema.nullable().optional(),
  reinforcementProfileId: z.string().nullable().optional(),
  reinforcementReferenceContext: z.enum([
    'PVC_FINAL_CUT_LENGTH',
    'PVC_BASE_CUT_LENGTH',
    'PROFILE_LENGTH',
    'OTHER',
  ]).nullable().optional(),
  quantityRule: z.enum(['ONE_PER_SOURCE_PIECE', 'NONE', 'CUSTOM']).nullable().optional(),
  accessoryTargetContext: z.enum([
    'WINDOW',
    'FIXED_WINDOW',
    'SASH',
    'DOOR',
    'DOOR_SASH',
    'TILT_SASH',
    'TURN_SASH',
    'TILT_AND_TURN_SASH',
    'SLIDING_SASH',
    'MULLION',
    'OTHER',
  ]).nullable().optional(),
  accessoryOpeningType: z.string().nullable().optional(),
  accessoryId: z.string().nullable().optional(),
  accessoryCategory: z.enum([
    'HANDLE',
    'HINGE',
    'ESPAGNOLETTE',
    'LOCK',
    'STRIKER',
    'SCREW',
    'CORNER',
    'GASKET',
    'SEAL',
    'ROLLER',
    'MECHANISM',
    'OTHER',
  ]).nullable().optional(),
  accessoryUnit: z.enum(['PIECE', 'METER', 'SET']).nullable().optional(),
  quantityCalculationType: z.enum([
    'FIXED_PER_TARGET',
    'PER_SASH',
    'PER_DOOR',
    'PER_METER',
    'CUSTOM',
  ]).nullable().optional(),
  quantity: z.number().nonnegative().refine(Number.isFinite, 'quantity must be finite').nullable().optional(),
  minWidthMm: finiteNumberSchema.nonnegative().nullable().optional(),
  maxWidthMm: finiteNumberSchema.nonnegative().nullable().optional(),
  minHeightMm: finiteNumberSchema.nonnegative().nullable().optional(),
  maxHeightMm: finiteNumberSchema.nonnegative().nullable().optional(),
  sourceType: z.enum(['MANUAL', 'WORKSHOP_VERIFIED', 'OFFICIAL_CATALOG_REFERENCE', 'LEGACY']),
  verificationStatus: z.enum(['DRAFT', 'VERIFIED', 'LEGACY']),
  verifiedAt: z.string().nullable().optional(),
  verifiedByUserId: z.string().nullable().optional(),
  verificationNote: z.string().nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
  note: z.string().nullable().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
}).superRefine((rule, context) => {
  if (rule.ruleType === 'ACCESSORY') {
    if (!rule.accessoryTargetContext) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'accessoryTargetContext is required for accessory rules',
        path: ['accessoryTargetContext'],
      });
    }

    if (!rule.accessoryId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'accessoryId is required for accessory rules',
        path: ['accessoryId'],
      });
    }

    if (!rule.accessoryCategory) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'accessoryCategory is required for accessory rules',
        path: ['accessoryCategory'],
      });
    }

    if (!rule.accessoryUnit) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'accessoryUnit is required for accessory rules',
        path: ['accessoryUnit'],
      });
    }

    if (!rule.quantityCalculationType) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'quantityCalculationType is required for accessory rules',
        path: ['quantityCalculationType'],
      });
    }

    if (
      rule.quantityCalculationType &&
      rule.quantityCalculationType !== 'CUSTOM' &&
      (rule.quantity === null || rule.quantity === undefined)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'quantity is required for accessory rules',
        path: ['quantity'],
      });
    }

    addMinMaxIssue(context, rule.minWidthMm, rule.maxWidthMm, 'maxWidthMm');
    addMinMaxIssue(context, rule.minHeightMm, rule.maxHeightMm, 'maxHeightMm');
    return;
  }

  if (rule.ruleType !== 'GLAZING') {
    if (rule.ruleType === 'REINFORCEMENT') {
      if (!rule.reinforcementProfileId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'reinforcementProfileId is required for reinforcement rules',
          path: ['reinforcementProfileId'],
        });
      }

      if (!rule.reinforcementReferenceContext) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'reinforcementReferenceContext is required for reinforcement rules',
          path: ['reinforcementReferenceContext'],
        });
      }

      if (!rule.quantityRule) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'quantityRule is required for reinforcement rules',
          path: ['quantityRule'],
        });
      }
    }

    return;
  }

  if (!rule.targetContext) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'targetContext is required for glazing rules',
      path: ['targetContext'],
    });
  }

  if (!rule.widthOperation) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'widthOperation is required for glazing rules',
      path: ['widthOperation'],
    });
  }

  if (rule.widthValueMm === null || rule.widthValueMm === undefined || rule.widthValueMm < 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'widthValueMm must be zero or greater for glazing rules',
      path: ['widthValueMm'],
    });
  }

  if (!rule.heightOperation) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'heightOperation is required for glazing rules',
      path: ['heightOperation'],
    });
  }

  if (rule.heightValueMm === null || rule.heightValueMm === undefined || rule.heightValueMm < 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'heightValueMm must be zero or greater for glazing rules',
      path: ['heightValueMm'],
    });
  }
});

export const companyProfileCompatibilitySchema: z.ZodType<CompanyProfileCompatibility> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  productionProfileSystemId: z.string().min(1),
  sourceProfileId: z.string().min(1),
  targetProfileId: z.string().min(1),
  compatibilityType: productionProfileTypeSchema,
  sourceType: z.enum(['MANUAL', 'WORKSHOP_VERIFIED', 'OFFICIAL_CATALOG', 'LEGACY']),
  verificationStatus: z.enum(['DRAFT', 'VERIFIED', 'LEGACY']),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const productionProfileSystemSchema: z.ZodType<ProductionProfileSystem> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  catalogProfileId: z.string().nullable().optional(),
  stockCode: z.string().optional(),
  manufacturerCode: z.string().nullable().optional(),
  displayName: z.string().min(1),
  brand: z.string(),
  seriesName: z.string(),
  version: z.string().min(1),
  profileType: productionProfileTypeSchema.optional(),
  materialType: productionMaterialTypeSchema.nullable().optional(),
  color: z.string().nullable().optional(),
  status: z.enum(['DRAFT', 'VERIFIED', 'ARCHIVED']),
  verificationStatus: verificationStatusSchema.default('draft'),
  sourceReferences: z.array(sourceReferenceSchema).default([]),
  profileCatalog: z.array(profileCatalogItemSchema).default([]),
  frameProfileCode: z.string(),
  sashProfileCode: z.string().optional(),
  doorSashProfileCode: z.string().optional(),
  mullionProfileCode: z.string().optional(),
  transomProfileCode: z.string().optional(),
  glazingBeadProfileCode: z.string().optional(),
  gasketCode: z.string().optional(),
  hardwareSetCode: z.string().optional(),
  sectionImageUrl: z.string().nullable().optional(),
  technicalSourceType: productionTechnicalSourceTypeSchema.nullable().optional(),
  technicalSourceUrl: z.string().nullable().optional(),
  technicalSourcePage: z.string().nullable().optional(),
  technicalSourceNote: z.string().nullable().optional(),
  productionOverrides: z.object({
    weldingAllowanceMethod: z.enum(['ADD_TO_CUT', 'MACHINE_HANDLES', 'NONE']).nullable().optional(),
    weldingAllowanceMm: finiteNumberSchema.nonnegative().nullable().optional(),
    weldingAllowanceScope: z.enum(['PER_CUT_END', 'PER_PIECE_TOTAL']).nullable().optional(),
    sawKerfMm: finiteNumberSchema.nonnegative().nullable().optional(),
    kerfStrategy: z.enum(['PER_PIECE_CUT', 'BETWEEN_PIECES_ONLY']).nullable().optional(),
    stockLengthMm: finiteNumberSchema.positive().nullable().optional(),
    trimmingAllowanceMm: finiteNumberSchema.nonnegative().nullable().optional(),
    horizontalCutAngleDeg: finiteNumberSchema.min(0).max(180).nullable().optional(),
    verticalCutAngleDeg: finiteNumberSchema.min(0).max(180).nullable().optional(),
  }).optional(),
  companyProductionRules: z.array(companyProductionRuleSchema).default([]).optional(),
  companyCompatibilities: z.array(companyProfileCompatibilitySchema).default([]).optional(),
  weldingAllowanceMode: z.enum(['ADD_TO_CUT_LENGTH', 'INCLUDED_BY_MACHINE', 'NOT_APPLICABLE']) as z.ZodType<WeldingAllowanceMode>,
  technicalValues: technicalValuesSchema,
  cuttingRules: z.array(cuttingRuleSchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

function addPositiveTechnicalIssue(
  context: z.RefinementCtx,
  value: { value: number } | undefined,
  field: keyof ProfileSystemTechnicalValues,
) {
  if (value && value.value <= 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${field} must be greater than zero when provided`,
      path: [field, 'value'],
    });
  }
}

function addNonNegativeTechnicalIssue(
  context: z.RefinementCtx,
  value: { value: number } | undefined,
  field: keyof ProfileSystemTechnicalValues,
) {
  if (value && value.value < 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${field} must be zero or greater when provided`,
      path: [field, 'value'],
    });
  }
}

function addMinMaxIssue(
  context: z.RefinementCtx,
  min: number | null | undefined,
  max: number | null | undefined,
  maxPath: keyof CompanyProductionRule,
) {
  if (typeof min === 'number' && typeof max === 'number' && max < min) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${String(maxPath)} must be greater than or equal to minimum value`,
      path: [maxPath],
    });
  }
}
