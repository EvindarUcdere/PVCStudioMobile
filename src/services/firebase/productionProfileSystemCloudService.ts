import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import {
  ProfileCatalogItem,
  ProfileSourceReference,
  ProfileVerificationStatus,
  ProductionCuttingRule,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
  WeldingAllowanceMode,
} from '../../domain/production-calculation/types';
import { logger } from '../logger';
import { getFirebaseServices } from './firebaseConfig';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';

type CloudProductionProfileSystemDocument = {
  data: ProductionProfileSystem;
  updatedAt: string;
};

const technicalValueSchema = z.object({
  value: z.number(),
  unit: z.enum(['MM', 'DEGREE', 'PERCENT', 'PIECE']),
  status: z.enum(['DRAFT', 'VERIFIED']),
  source: z.string().optional(),
  note: z.string().optional(),
  verifiedAt: z.string().optional(),
});

const technicalValuesSchema: z.ZodType<ProfileSystemTechnicalValues> = z.object({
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
});

const verificationStatusSchema: z.ZodType<ProfileVerificationStatus> = z.enum([
  'verified_official',
  'verified_catalog',
  'verified_distributor',
  'measured',
  'draft',
]);

const sourceReferenceSchema: z.ZodType<ProfileSourceReference> = z.object({
  manufacturer: z.string(),
  catalogName: z.string(),
  publicationDate: z.string().optional(),
  pageNumber: z.string().optional(),
  pdfUrl: z.string().optional(),
  officialWebsite: z.string().optional(),
  note: z.string().optional(),
});

const profileCatalogItemSchema: z.ZodType<ProfileCatalogItem> = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  category: z.enum([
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
  ]),
  verificationStatus: verificationStatusSchema,
  sourceReferenceId: z.string().optional(),
  sectionImageUrl: z.string().optional(),
  cadFileUrl: z.string().optional(),
  stockLengthMm: z.number().optional(),
  weightKgPerMeter: z.number().optional(),
  compatibleSeries: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const cuttingRuleSchema: z.ZodType<ProductionCuttingRule> = z.object({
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

const productionProfileSystemSchema: z.ZodType<ProductionProfileSystem> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  displayName: z.string().min(1),
  brand: z.string().min(1),
  seriesName: z.string().min(1),
  version: z.string().min(1),
  status: z.enum(['DRAFT', 'VERIFIED', 'ARCHIVED']),
  verificationStatus: verificationStatusSchema.default('draft'),
  sourceReferences: z.array(sourceReferenceSchema).default([]),
  profileCatalog: z.array(profileCatalogItemSchema).default([]),
  frameProfileCode: z.string(),
  sashProfileCode: z.string().optional(),
  mullionProfileCode: z.string().optional(),
  transomProfileCode: z.string().optional(),
  glazingBeadProfileCode: z.string().optional(),
  gasketCode: z.string().optional(),
  hardwareSetCode: z.string().optional(),
  weldingAllowanceMode: z.enum(['ADD_TO_CUT_LENGTH', 'INCLUDED_BY_MACHINE', 'NOT_APPLICABLE']) as z.ZodType<WeldingAllowanceMode>,
  technicalValues: technicalValuesSchema,
  cuttingRules: z.array(cuttingRuleSchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export async function listProductionProfileSystemsFromCloud(
  companyId: string,
): Promise<ProductionProfileSystem[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== companyId) {
    return [];
  }

  try {
    const snapshots = await getDocs(collection(services.firestore, 'companies', workspace.rootId, 'productionProfileSystems'));
    return snapshots.docs
      .map((snapshot) => parseCloudProfile(snapshot.data()))
      .filter((profile): profile is ProductionProfileSystem => profile !== null)
      .sort((first, second) => {
        if (first.status === 'ARCHIVED' && second.status !== 'ARCHIVED') {
          return 1;
        }

        if (first.status !== 'ARCHIVED' && second.status === 'ARCHIVED') {
          return -1;
        }

        return new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime();
      });
  } catch (error) {
    logger.error('Production profile systems cloud list failed', error);
    return [];
  }
}

export async function getProductionProfileSystemFromCloud(
  companyId: string,
  profileSystemId: string,
): Promise<ProductionProfileSystem | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== companyId) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(services.firestore, 'companies', workspace.rootId, 'productionProfileSystems', profileSystemId),
    );
    return snapshot.exists() ? parseCloudProfile(snapshot.data()) : null;
  } catch (error) {
    logger.error('Production profile system cloud get failed', error);
    return null;
  }
}

export async function saveProductionProfileSystemToCloud(
  input: ProductionProfileSystem,
): Promise<ProductionProfileSystem | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const parsed = productionProfileSystemSchema.parse(input);
  const firestoreSafeProfile = removeUndefinedValues(parsed);

  try {
    await ensureCompanyWorkspace();
    await setDoc(
      doc(services.firestore, 'companies', workspace.rootId, 'productionProfileSystems', parsed.id),
      {
        data: firestoreSafeProfile,
        companyId: parsed.companyId,
        displayName: parsed.displayName,
        brand: parsed.brand,
        seriesName: parsed.seriesName,
        version: parsed.version,
        status: parsed.status,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  } catch (error) {
    logger.error('Production profile system cloud save failed', error);
    return null;
  }
}

function parseCloudProfile(value: unknown): ProductionProfileSystem | null {
  const document = value as Partial<CloudProductionProfileSystemDocument>;
  const parsed = productionProfileSystemSchema.safeParse(document.data ?? value);
  if (!parsed.success) {
    logger.error('Production profile system cloud document invalid', parsed.error);
    return null;
  }

  return parsed.data;
}

function removeUndefinedValues<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => removeUndefinedValues(item)) as T;
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entryValue]) => entryValue !== undefined)
        .map(([entryKey, entryValue]) => [entryKey, removeUndefinedValues(entryValue)]),
    ) as T;
  }

  return value;
}
