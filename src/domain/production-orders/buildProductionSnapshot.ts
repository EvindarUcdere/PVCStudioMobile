import { DesignProject } from '../designs/entities/DesignProject';
import { QuotePdfData, WorkshopPdfData } from '../pdf/pdfViewModels';
import { ProductionSafetyResult } from '../production-calculation/productionSafety';
import { ProductionOrder, ProductionOrderPosition, ProductionSnapshot } from './entities/ProductionOrder';
import { productionOrderPositionSchema, productionSnapshotSchema } from './productionOrderSchema';

export type ProductionSnapshotBuildInput = {
  workshopPdfData: WorkshopPdfData;
  quotePdfData: QuotePdfData;
  productionSafety: ProductionSafetyResult;
};

export function buildProductionSnapshot({
  design,
  prepared,
  calculatedAt = new Date().toISOString(),
}: {
  design: DesignProject;
  prepared: ProductionSnapshotBuildInput;
  calculatedAt?: string | undefined;
}): ProductionSnapshot {
  const productionMaterials = prepared.workshopPdfData.productionMaterialSummary ?? {
    profileRows: [],
    glassRows: [],
    reinforcementRows: [],
    accessoryRows: [],
    warnings: [],
    blockers: ['Uretim malzeme ozeti bulunmuyor.'],
  };
  const serializableBase = sanitizeForSnapshot({
    calculationVersion: 'production-order-v1',
    calculatedAt,
    design: {
      id: design.id,
      name: design.name,
      width: design.width,
      height: design.height,
      quantity: design.quantity,
      unit: design.unit,
      jobId: design.jobId,
      jobName: design.jobName,
      customerId: design.customerId,
      profileSystem: design.profileSystem,
      defaultGlass: design.defaultGlass,
      accessories: design.accessories,
      rootNode: design.rootNode,
      sourceUpdatedAt: design.updatedAt,
      sourceVersion: design.version,
    },
    profiles: productionMaterials.profileRows,
    cuts: prepared.workshopPdfData.cutRows,
    glazing: productionMaterials.glassRows,
    reinforcement: productionMaterials.reinforcementRows,
    accessories: productionMaterials.accessoryRows,
    productionMaterials,
    stockOptimization: prepared.workshopPdfData.stockPlans,
    stockAvailability: prepared.workshopPdfData.stockAvailability ?? [],
    pricing: prepared.quotePdfData,
    productionSafety: prepared.productionSafety,
    workshopPdfData: prepared.workshopPdfData,
    quotePdfData: prepared.quotePdfData,
  });
  const fingerprint = createSnapshotFingerprint(serializableBase);

  return productionSnapshotSchema.parse({
    ...serializableBase,
    fingerprint,
  });
}

export function buildProductionOrderPosition({
  positionNo,
  design,
  prepared,
  calculatedAt,
}: {
  positionNo: number;
  design: DesignProject;
  prepared: ProductionSnapshotBuildInput;
  calculatedAt?: string | undefined;
}): ProductionOrderPosition {
  const snapshot = buildProductionSnapshot({ design, prepared, calculatedAt });

  return productionOrderPositionSchema.parse({
    id: `position-${positionNo}`,
    positionNo,
    designId: design.id,
    quantity: design.quantity,
    sourceDesignVersion: design.version,
    sourceDesignUpdatedAt: design.updatedAt,
    designSnapshot: snapshot.design,
    productionOutputs: {
      calculationVersion: snapshot.calculationVersion,
      calculatedAt: snapshot.calculatedAt,
      profiles: snapshot.profiles,
      cuts: snapshot.cuts,
      glazing: snapshot.glazing,
      reinforcement: snapshot.reinforcement,
      accessories: snapshot.accessories,
      productionMaterials: snapshot.productionMaterials,
      stockOptimization: snapshot.stockOptimization,
      stockAvailability: snapshot.stockAvailability,
      pricing: snapshot.pricing,
      productionSafety: snapshot.productionSafety,
      workshopPdfData: snapshot.workshopPdfData,
      quotePdfData: snapshot.quotePdfData,
    },
    snapshotFingerprint: snapshot.fingerprint,
  });
}

export function needsNewProductionRevision(input: {
  designVersion: number;
  currentProductionOrderSourceDesignVersion?: number | null | undefined;
}): boolean {
  return (
    typeof input.currentProductionOrderSourceDesignVersion === 'number'
    && input.designVersion > input.currentProductionOrderSourceDesignVersion
  );
}

export function needsNewJobProductionRevision(input: {
  designs: DesignProject[];
  currentProductionOrder?: ProductionOrder | null | undefined;
}): boolean {
  if (!input.currentProductionOrder) {
    return input.designs.length > 0;
  }

  const positionsByDesignId = new Map(
    input.currentProductionOrder.positions.map((position) => [position.designId, position]),
  );

  return input.designs.some((design) =>
    needsNewProductionRevision({
      designVersion: design.version,
      currentProductionOrderSourceDesignVersion: positionsByDesignId.get(design.id)?.sourceDesignVersion,
    }),
  );
}

export function createJobSnapshotFingerprint(positions: ProductionOrderPosition[]): string {
  return createSnapshotFingerprint(positions.map((position) => ({
    designId: position.designId,
    positionNo: position.positionNo,
    quantity: position.quantity,
    sourceDesignVersion: position.sourceDesignVersion,
    snapshotFingerprint: position.snapshotFingerprint,
  })));
}

export function createJobDesignVersionSetFingerprint(designs: DesignProject[]): string {
  return createSnapshotFingerprint(
    [...designs]
      .sort(compareDesignsForProductionPosition)
      .map((design) => ({
        designId: design.id,
        sourceDesignVersion: design.version,
      })),
  );
}

export function compareDesignsForProductionPosition(first: DesignProject, second: DesignProject): number {
  return first.createdAt.localeCompare(second.createdAt)
    || first.name.localeCompare(second.name)
    || first.id.localeCompare(second.id);
}

export function sanitizeForSnapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, entry) => {
    if (entry === undefined) {
      return undefined;
    }

    if (typeof entry === 'number' && !Number.isFinite(entry)) {
      return null;
    }

    return entry;
  })) as T;
}

export function createSnapshotFingerprint(value: unknown): string {
  const stable = stableStringify(value);
  let hash = 2166136261;

  for (let index = 0; index < stable.length; index += 1) {
    hash ^= stable.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(',')}}`;
  }

  return JSON.stringify(value);
}
