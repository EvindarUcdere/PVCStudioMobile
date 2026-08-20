import { z } from 'zod';

import {
  ProductionOrder,
  ProductionOrderPosition,
  ProductionPositionOutputs,
  ProductionSnapshot,
  ProductionSnapshotDesign,
} from './entities/ProductionOrder';

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const jsonTyped = <T>() => z.custom<T>((value) => jsonValueSchema.safeParse(value).success);

export const productionOrderStatusSchema = z.enum([
  'DRAFT',
  'READY_FOR_PRODUCTION',
  'STOCK_RESERVED',
  'IN_PRODUCTION',
  'READY',
  'DELIVERED',
  'CANCELLED',
]);

const productionSnapshotDesignSchema: z.ZodType<ProductionSnapshotDesign> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  quantity: z.number().int().positive(),
  unit: z.literal('mm'),
  jobId: z.string().nullable(),
  jobName: z.string().nullable(),
  customerId: z.string().nullable(),
  profileSystem: jsonTyped<ProductionSnapshotDesign['profileSystem']>().nullable(),
  defaultGlass: jsonTyped<ProductionSnapshotDesign['defaultGlass']>().nullable(),
  accessories: z.array(jsonTyped<ProductionSnapshotDesign['accessories'][number]>()),
  rootNode: jsonTyped<ProductionSnapshotDesign['rootNode']>(),
  sourceUpdatedAt: z.string().min(1),
  sourceVersion: z.number().int().positive(),
});

const productionPositionOutputsSchema: z.ZodType<ProductionPositionOutputs> = z.object({
  calculationVersion: z.literal('production-order-v1'),
  calculatedAt: z.string().min(1),
  profiles: z.array(jsonTyped<ProductionSnapshot['profiles'][number]>()),
  cuts: z.array(jsonTyped<ProductionSnapshot['cuts'][number]>()),
  glazing: z.array(jsonTyped<ProductionSnapshot['glazing'][number]>()),
  reinforcement: z.array(jsonTyped<ProductionSnapshot['reinforcement'][number]>()),
  accessories: z.array(jsonTyped<ProductionSnapshot['accessories'][number]>()),
  productionMaterials: jsonTyped<ProductionSnapshot['productionMaterials']>(),
  stockOptimization: z.array(jsonTyped<ProductionSnapshot['stockOptimization'][number]>()),
  stockAvailability: z.array(jsonTyped<ProductionSnapshot['stockAvailability'][number]>()),
  pricing: jsonTyped<ProductionSnapshot['pricing']>(),
  productionSafety: jsonTyped<ProductionSnapshot['productionSafety']>(),
  workshopPdfData: jsonTyped<ProductionSnapshot['workshopPdfData']>(),
  quotePdfData: jsonTyped<ProductionSnapshot['quotePdfData']>(),
});

export const productionSnapshotSchema: z.ZodType<ProductionSnapshot> = z.object({
  calculationVersion: z.literal('production-order-v1'),
  calculatedAt: z.string().min(1),
  design: productionSnapshotDesignSchema,
  profiles: z.array(jsonTyped<ProductionSnapshot['profiles'][number]>()),
  cuts: z.array(jsonTyped<ProductionSnapshot['cuts'][number]>()),
  glazing: z.array(jsonTyped<ProductionSnapshot['glazing'][number]>()),
  reinforcement: z.array(jsonTyped<ProductionSnapshot['reinforcement'][number]>()),
  accessories: z.array(jsonTyped<ProductionSnapshot['accessories'][number]>()),
  productionMaterials: jsonTyped<ProductionSnapshot['productionMaterials']>(),
  stockOptimization: z.array(jsonTyped<ProductionSnapshot['stockOptimization'][number]>()),
  stockAvailability: z.array(jsonTyped<ProductionSnapshot['stockAvailability'][number]>()),
  pricing: jsonTyped<ProductionSnapshot['pricing']>(),
  productionSafety: jsonTyped<ProductionSnapshot['productionSafety']>(),
  workshopPdfData: jsonTyped<ProductionSnapshot['workshopPdfData']>(),
  quotePdfData: jsonTyped<ProductionSnapshot['quotePdfData']>(),
  fingerprint: z.string().min(1),
});

export const productionOrderPositionSchema: z.ZodType<ProductionOrderPosition> = z.object({
  id: z.string().min(1),
  positionNo: z.number().int().positive(),
  designId: z.string().min(1),
  quantity: z.number().int().positive(),
  sourceDesignVersion: z.number().int().positive(),
  sourceDesignUpdatedAt: z.string().min(1),
  designSnapshot: productionSnapshotDesignSchema,
  productionOutputs: productionPositionOutputsSchema,
  snapshotFingerprint: z.string().min(1),
});

export const productionOrderSchema: z.ZodType<ProductionOrder> = z.preprocess(normalizeLegacyProductionOrder, z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  jobId: z.string().min(1),
  quoteId: z.string().nullable(),
  productionNumber: z.string().min(1),
  revisionNumber: z.number().int().positive(),
  status: productionOrderStatusSchema,
  positions: z.array(productionOrderPositionSchema).min(1),
  jobSnapshotFingerprint: z.string().min(1),
  createdAt: z.string().min(1),
  createdByUserId: z.string().nullable(),
  updatedAt: z.string().min(1),
  supersedesProductionOrderId: z.string().nullable(),
}));

function normalizeLegacyProductionOrder(value: unknown): unknown {
  if (!value || typeof value !== 'object') {
    return value;
  }

  const order = value as Record<string, unknown>;
  if (Array.isArray(order.positions) || !order.snapshot || typeof order.snapshot !== 'object') {
    return value;
  }

  const snapshot = order.snapshot as ProductionSnapshot;
  const design = snapshot.design;
  if (!design) {
    return value;
  }

  return {
    id: order.id,
    companyId: order.companyId,
    jobId: order.jobId,
    quoteId: order.quoteId ?? null,
    productionNumber: order.productionNumber,
    revisionNumber: order.revisionNumber,
    status: order.status,
    positions: [
      {
        id: 'position-1',
        positionNo: 1,
        designId: order.designId ?? design.id,
        quantity: design.quantity,
        sourceDesignVersion: order.sourceDesignVersion ?? design.sourceVersion,
        sourceDesignUpdatedAt: order.sourceDesignUpdatedAt ?? design.sourceUpdatedAt,
        designSnapshot: design,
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
        snapshotFingerprint: order.snapshotFingerprint ?? snapshot.fingerprint,
      },
    ],
    jobSnapshotFingerprint: order.snapshotFingerprint ?? snapshot.fingerprint,
    createdAt: order.createdAt,
    createdByUserId: order.createdByUserId ?? null,
    updatedAt: order.updatedAt,
    supersedesProductionOrderId: order.supersedesProductionOrderId ?? null,
  };
}
