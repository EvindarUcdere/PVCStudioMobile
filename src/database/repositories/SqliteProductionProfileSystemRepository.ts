import { z } from 'zod';

import { RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import {
  ProfileCatalogItem,
  ProfileSourceReference,
  ProfileVerificationStatus,
  ProductionCuttingRule,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
  WeldingAllowanceMode,
} from '../../domain/production-calculation/types';
import {
  ProductionProfileSystemRepository,
  SaveProductionProfileSystemInput,
} from './ProductionProfileSystemRepository';
import { SqliteDatabaseLike } from './SqliteDesignRepository';

type ProductionProfileSystemRow = {
  id: string;
  company_id: string;
  display_name: string;
  brand: string;
  series_name: string;
  version: string;
  status: ProductionProfileSystem['status'];
  verification_status?: ProfileVerificationStatus | null;
  frame_profile_code: string;
  welding_allowance_mode: WeldingAllowanceMode;
  technical_values_json: string;
  source_references_json?: string | null;
  profile_catalog_json?: string | null;
  cutting_rules_json?: string | null;
  created_at: string;
  updated_at: string;
};

const technicalValueSchema = z.object({
  value: z.number(),
  unit: z.enum(['MM', 'DEGREE', 'PERCENT', 'PIECE', 'KG_PER_METER']),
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
  id: z.string(),
  code: z.string(),
  name: z.string(),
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
  verificationStatus: z.enum([
    'verified_official',
    'verified_catalog',
    'verified_distributor',
    'measured',
    'draft',
  ]),
  sourceReferenceId: z.string().optional(),
  sectionImageUrl: z.string().optional(),
  cadFileUrl: z.string().optional(),
  stockLengthMm: z.number().optional(),
  weightKgPerMeter: z.number().optional(),
  compatibleSeries: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const cuttingRuleSchema: z.ZodType<ProductionCuttingRule> = z.object({
  id: z.string(),
  label: z.string(),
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

export class SqliteProductionProfileSystemRepository implements ProductionProfileSystemRepository {
  constructor(private readonly database: SqliteDatabaseLike) {}

  async save(input: SaveProductionProfileSystemInput): Promise<ProductionProfileSystem> {
    const now = createIsoTimestamp();
    const createdAt = input.createdAt ?? (await this.getById(input.id))?.createdAt ?? now;
    const technicalValues = technicalValuesSchema.parse(input.technicalValues);

    if (
      !input.id.trim() ||
      !input.companyId.trim() ||
      !input.displayName.trim() ||
      !input.brand.trim() ||
      !input.seriesName.trim()
    ) {
      throw new RepositoryError('Production profile system identity fields are required.');
    }

    await this.database.runAsync(
      `
        INSERT OR REPLACE INTO production_profile_systems
        (id, company_id, display_name, brand, series_name, version, status, verification_status,
         frame_profile_code, welding_allowance_mode, technical_values_json, source_references_json,
         profile_catalog_json, cutting_rules_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `,
      [
        input.id,
        input.companyId,
        input.displayName.trim(),
        input.brand.trim(),
        input.seriesName.trim(),
        input.version.trim(),
        input.status,
        input.verificationStatus,
        input.frameProfileCode.trim(),
        input.weldingAllowanceMode,
        JSON.stringify(technicalValues),
        JSON.stringify(input.sourceReferences),
        JSON.stringify(input.profileCatalog),
        JSON.stringify(input.cuttingRules),
        createdAt,
        input.updatedAt ?? now,
      ],
    );

    const saved = await this.getById(input.id);
    if (!saved) {
      throw new RepositoryError('Saved production profile system could not be read.');
    }

    return saved;
  }

  async getById(id: string): Promise<ProductionProfileSystem | null> {
    const row = await this.database.getFirstAsync<ProductionProfileSystemRow>(
      'SELECT * FROM production_profile_systems WHERE id = ? LIMIT 1;',
      [id],
    );

    return row ? toDomain(row) : null;
  }

  async list(companyId: string): Promise<ProductionProfileSystem[]> {
    const rows = await this.database.getAllAsync<ProductionProfileSystemRow>(
      `
        SELECT * FROM production_profile_systems
        WHERE company_id = ?
        ORDER BY updated_at DESC;
      `,
      [companyId],
    );

    return rows.map(toDomain);
  }
}

function toDomain(row: ProductionProfileSystemRow): ProductionProfileSystem {
  return {
    id: row.id,
    companyId: row.company_id,
    displayName: row.display_name,
    brand: row.brand,
    seriesName: row.series_name,
    version: row.version,
    status: row.status,
    verificationStatus: row.verification_status ?? 'draft',
    sourceReferences: parseJsonArray(row.source_references_json, sourceReferenceSchema),
    profileCatalog: parseJsonArray(row.profile_catalog_json, profileCatalogItemSchema),
    cuttingRules: parseJsonArray(row.cutting_rules_json, cuttingRuleSchema),
    frameProfileCode: row.frame_profile_code,
    weldingAllowanceMode: row.welding_allowance_mode,
    technicalValues: technicalValuesSchema.parse(JSON.parse(row.technical_values_json)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseJsonArray<T>(value: string | null | undefined, schema: z.ZodType<T>): T[] {
  if (!value) {
    return [];
  }

  const parsed = z.array(schema).safeParse(JSON.parse(value));
  return parsed.success ? parsed.data : [];
}
