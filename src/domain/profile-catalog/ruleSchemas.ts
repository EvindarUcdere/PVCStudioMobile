import { z } from 'zod';

import {
  CutRule,
  GlazingRule,
  ProcessingRule,
  ProfileCatalogRecordStatus,
  ProfileCatalogRuleVerificationStatus,
  ProfileCompatibility,
  ProfileCompatibilityType,
  ReinforcementRule,
  ReinforcementRuleCalculationType,
  CutRuleOperation,
  CutRuleReference,
} from './types';

export const profileCatalogRecordStatusSchema: z.ZodType<ProfileCatalogRecordStatus> = z.enum([
  'ACTIVE',
  'INACTIVE',
  'ARCHIVED',
]);

export const profileCatalogRuleVerificationStatusSchema: z.ZodType<ProfileCatalogRuleVerificationStatus> = z.enum([
  'DRAFT',
  'VERIFIED',
  'LEGACY',
]);

export const profileCompatibilityTypeSchema: z.ZodType<ProfileCompatibilityType> = z.enum([
  'FRAME',
  'SASH',
  'DOOR_SASH',
  'MULLION',
  'GLAZING_BEAD',
  'REINFORCEMENT',
  'TRIM',
  'ADAPTER',
  'CONNECTOR',
  'OTHER',
]);

export const cutRuleReferenceSchema: z.ZodType<CutRuleReference> = z.enum([
  'FRAME',
  'SASH',
  'DOOR_SASH',
  'MULLION',
  'GLASS_OPENING',
  'INNER_OPENING',
  'OUTER_DIMENSION',
  'PROFILE_LENGTH',
  'OTHER',
]);

export const cutRuleOperationSchema: z.ZodType<CutRuleOperation> = z.enum(['ADD', 'SUBTRACT']);

export const reinforcementRuleCalculationTypeSchema: z.ZodType<ReinforcementRuleCalculationType> = z.enum([
  'PROFILE_LENGTH_MINUS',
  'PROFILE_LENGTH_PLUS',
  'FIXED_LENGTH',
  'CUSTOM',
]);

const baseRuleFields = {
  sourceId: z.string().nullable(),
  sourcePage: z.number().int().positive().nullable(),
  verificationStatus: profileCatalogRuleVerificationStatusSchema,
  status: profileCatalogRecordStatusSchema,
  isTestData: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
};

export const profileCompatibilitySchema: z.ZodType<ProfileCompatibility> = z.object({
  id: z.string().min(1),
  systemId: z.string().min(1),
  sourceProfileId: z.string().min(1),
  targetProfileId: z.string().min(1),
  compatibilityType: profileCompatibilityTypeSchema,
  ...baseRuleFields,
});

export const cutRuleSchema: z.ZodType<CutRule> = z.object({
  id: z.string().min(1),
  systemId: z.string().min(1),
  resultProfileType: profileCompatibilityTypeSchema,
  resultProfileId: z.string().nullable(),
  referenceFrom: cutRuleReferenceSchema,
  referenceTo: cutRuleReferenceSchema,
  operation: cutRuleOperationSchema,
  valueMm: z.number().nonnegative(),
  ...baseRuleFields,
});

export const reinforcementRuleSchema: z.ZodType<ReinforcementRule> = z.object({
  id: z.string().min(1),
  systemId: z.string().min(1),
  sourceProfileId: z.string().nullable(),
  sourceProfileType: profileCompatibilityTypeSchema.nullable(),
  reinforcementProfileId: z.string().nullable(),
  calculationType: reinforcementRuleCalculationTypeSchema,
  offsetMm: z.number().nonnegative().nullable(),
  fixedLengthMm: z.number().positive().nullable(),
  startClearanceMm: z.number().nonnegative().nullable(),
  endClearanceMm: z.number().nonnegative().nullable(),
  maxScrewSpacingMm: z.number().positive().nullable(),
  ...baseRuleFields,
});

export const glazingRuleSchema: z.ZodType<GlazingRule> = z.object({
  id: z.string().min(1),
  systemId: z.string().min(1),
  glazingBeadProfileId: z.string().min(1),
  minGlassThicknessMm: z.number().positive().nullable(),
  maxGlassThicknessMm: z.number().positive().nullable(),
  compatibleProfileIds: z.array(z.string().min(1)),
  ...baseRuleFields,
});

export const processingRuleSchema: z.ZodType<ProcessingRule> = z.object({
  id: z.string().min(1),
  systemId: z.string().min(1),
  ruleType: z.enum(['DRAINAGE', 'VENTILATION', 'ROUTING', 'OTHER']),
  minWidthMm: z.number().nonnegative().nullable(),
  maxWidthMm: z.number().nonnegative().nullable(),
  holeCount: z.number().int().positive().nullable(),
  offsetBetweenChannelsMm: z.number().nonnegative().nullable(),
  ...baseRuleFields,
});
