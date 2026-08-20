import { QuotePdfData, WorkshopPdfData } from '../../pdf/pdfViewModels';

export type ProductionOrderStatus =
  | 'DRAFT'
  | 'READY_FOR_PRODUCTION'
  | 'STOCK_RESERVED'
  | 'IN_PRODUCTION'
  | 'READY'
  | 'DELIVERED'
  | 'CANCELLED';

export type ProductionSnapshotDesign = {
  id: string;
  name: string;
  width: number;
  height: number;
  quantity: number;
  unit: 'mm';
  jobId: string | null;
  jobName: string | null;
  customerId: string | null;
  profileSystem: unknown | null;
  defaultGlass: unknown | null;
  accessories: unknown[];
  rootNode: unknown;
  sourceUpdatedAt: string;
  sourceVersion: number;
};

export type ProductionSnapshot = {
  calculationVersion: 'production-order-v1';
  calculatedAt: string;
  design: ProductionSnapshotDesign;
  profiles: WorkshopPdfData['productionMaterialSummary'] extends { profileRows: infer T } ? T : unknown[];
  cuts: WorkshopPdfData['cutRows'];
  glazing: WorkshopPdfData['productionMaterialSummary'] extends { glassRows: infer T } ? T : unknown[];
  reinforcement: WorkshopPdfData['productionMaterialSummary'] extends { reinforcementRows: infer T } ? T : unknown[];
  accessories: WorkshopPdfData['productionMaterialSummary'] extends { accessoryRows: infer T } ? T : unknown[];
  productionMaterials: NonNullable<WorkshopPdfData['productionMaterialSummary']>;
  stockOptimization: WorkshopPdfData['stockPlans'];
  stockAvailability: NonNullable<WorkshopPdfData['stockAvailability']>;
  pricing: QuotePdfData;
  productionSafety: NonNullable<WorkshopPdfData['productionSafety']>;
  workshopPdfData: WorkshopPdfData;
  quotePdfData: QuotePdfData;
  fingerprint: string;
};

export type ProductionPositionOutputs = Omit<ProductionSnapshot, 'design' | 'fingerprint'>;

export type ProductionOrderPosition = {
  id: string;
  positionNo: number;
  designId: string;
  quantity: number;
  sourceDesignVersion: number;
  sourceDesignUpdatedAt: string;
  designSnapshot: ProductionSnapshotDesign;
  productionOutputs: ProductionPositionOutputs;
  snapshotFingerprint: string;
};

export type ProductionOrder = {
  id: string;
  companyId: string;
  jobId: string;
  quoteId: string | null;
  productionNumber: string;
  revisionNumber: number;
  status: ProductionOrderStatus;
  positions: ProductionOrderPosition[];
  jobSnapshotFingerprint: string;
  createdAt: string;
  createdByUserId: string | null;
  updatedAt: string;
  supersedesProductionOrderId: string | null;
};
