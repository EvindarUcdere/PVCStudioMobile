export type TechnicalValueUnit = 'MM' | 'DEGREE' | 'PERCENT' | 'PIECE';

export type TechnicalValueStatus = 'DRAFT' | 'VERIFIED';

export type ProfileVerificationStatus =
  | 'verified_official'
  | 'verified_catalog'
  | 'verified_distributor'
  | 'measured'
  | 'draft';

export type ProfileSourceReference = {
  manufacturer: string;
  catalogName: string;
  publicationDate?: string | undefined;
  pageNumber?: string | undefined;
  pdfUrl?: string | undefined;
  officialWebsite?: string | undefined;
  note?: string | undefined;
};

export type ProfileCategory =
  | 'frame'
  | 'sash'
  | 'door_sash'
  | 'mullion'
  | 'static_mullion'
  | 't_frame'
  | 'glazing_bead'
  | 'adapter'
  | 'connector'
  | 'corner'
  | 'trim'
  | 'sill'
  | 'sliding'
  | 'insect_screen'
  | 'steel'
  | 'gasket'
  | 'accessory'
  | 'other';

export type ProfileCatalogItem = {
  id: string;
  code: string;
  name: string;
  category: ProfileCategory;
  verificationStatus: ProfileVerificationStatus;
  sourceReferenceId?: string | undefined;
  sectionImageUrl?: string | undefined;
  cadFileUrl?: string | undefined;
  stockLengthMm?: number | undefined;
  weightKgPerMeter?: number | undefined;
  compatibleSeries?: string[] | undefined;
  notes?: string | undefined;
};

export type TechnicalValue = {
  value: number;
  unit: TechnicalValueUnit;
  status: TechnicalValueStatus;
  source?: string | undefined;
  note?: string | undefined;
  verifiedAt?: string | undefined;
};

export type ProductionProfileSystemStatus = 'DRAFT' | 'VERIFIED' | 'ARCHIVED';

export type WeldingAllowanceMode = 'ADD_TO_CUT_LENGTH' | 'INCLUDED_BY_MACHINE' | 'NOT_APPLICABLE';

export type ProductionRuleComponent =
  | 'GLAZING_BEAD_HORIZONTAL'
  | 'GLAZING_BEAD_VERTICAL'
  | 'STEEL_FRAME_HORIZONTAL'
  | 'STEEL_FRAME_VERTICAL'
  | 'STEEL_SASH_HORIZONTAL'
  | 'STEEL_SASH_VERTICAL'
  | 'MULLION'
  | 'TRANSOM'
  | 'SCREW';

export type ProductionRuleBaseDimension = 'OUTER_WIDTH' | 'OUTER_HEIGHT' | 'GLASS_WIDTH' | 'GLASS_HEIGHT' | 'NONE';

export type ProductionRuleOperation = 'NONE' | 'ADD_TECHNICAL_VALUE' | 'SUBTRACT_TECHNICAL_VALUE';

export type ProductionCuttingRule = {
  id: string;
  label: string;
  component: ProductionRuleComponent;
  status: TechnicalValueStatus;
  baseDimension: ProductionRuleBaseDimension;
  operation: ProductionRuleOperation;
  technicalValueField?: keyof ProfileSystemTechnicalValues | undefined;
  quantity: number;
  source?: string | undefined;
  note?: string | undefined;
  verifiedAt?: string | undefined;
};

export type ProfileSystemTechnicalValues = {
  stockLengthMm: TechnicalValue;
  horizontalFrameAdjustmentMm: TechnicalValue;
  verticalFrameAdjustmentMm: TechnicalValue;
  horizontalCutAngleDeg: TechnicalValue;
  verticalCutAngleDeg: TechnicalValue;
  sawKerfMm: TechnicalValue;
  startTrimMm: TechnicalValue;
  endTrimMm: TechnicalValue;
  weldingAllowanceMmPerEnd: TechnicalValue;
  fixedGlassDeductionLeftMm?: TechnicalValue | undefined;
  fixedGlassDeductionRightMm?: TechnicalValue | undefined;
  fixedGlassDeductionTopMm?: TechnicalValue | undefined;
  fixedGlassDeductionBottomMm?: TechnicalValue | undefined;
  glazingBeadHorizontalDeductionMm?: TechnicalValue | undefined;
  glazingBeadVerticalDeductionMm?: TechnicalValue | undefined;
  steelFrameDeductionMm?: TechnicalValue | undefined;
  steelSashDeductionMm?: TechnicalValue | undefined;
  mullionDeductionMm?: TechnicalValue | undefined;
  transomDeductionMm?: TechnicalValue | undefined;
  cuttingWastePercent?: TechnicalValue | undefined;
  screwCountPerWindow?: TechnicalValue | undefined;
};

export type ProductionProfileSystem = {
  id: string;
  companyId: string;
  displayName: string;
  brand: string;
  seriesName: string;
  version: string;
  status: ProductionProfileSystemStatus;
  verificationStatus: ProfileVerificationStatus;
  sourceReferences: ProfileSourceReference[];
  profileCatalog: ProfileCatalogItem[];
  frameProfileCode: string;
  sashProfileCode?: string | undefined;
  mullionProfileCode?: string | undefined;
  transomProfileCode?: string | undefined;
  glazingBeadProfileCode?: string | undefined;
  gasketCode?: string | undefined;
  hardwareSetCode?: string | undefined;
  weldingAllowanceMode: WeldingAllowanceMode;
  technicalValues: ProfileSystemTechnicalValues;
  cuttingRules: ProductionCuttingRule[];
  createdAt: string;
  updatedAt: string;
};

export type CalculationMode = 'ESTIMATE' | 'PRODUCTION';

export type ProductionCalculationErrorCode =
  | 'PROFILE_SYSTEM_NOT_FOUND'
  | 'PROFILE_SYSTEM_NOT_VERIFIED'
  | 'PROFILE_SYSTEM_VERSION_MISMATCH'
  | 'FRAME_PROFILE_NOT_FOUND'
  | 'TECHNICAL_VALUE_MISSING'
  | 'TECHNICAL_VALUE_NOT_VERIFIED'
  | 'INVALID_WIDTH'
  | 'INVALID_HEIGHT'
  | 'INVALID_CUT_LENGTH'
  | 'INVALID_GLASS_SIZE';

export type ProductionCalculationIssue = {
  code: ProductionCalculationErrorCode;
  message: string;
  field?: keyof ProfileSystemTechnicalValues | 'widthMm' | 'heightMm' | 'frameProfileCode';
};

export type CalculationTraceItem = {
  label: string;
  operation: 'INPUT' | 'ADD' | 'SUBTRACT' | 'CHECK' | 'RESULT';
  value: number | string;
  unit?: TechnicalValueUnit | 'TEXT';
  field?: keyof ProfileSystemTechnicalValues | 'widthMm' | 'heightMm' | 'frameProfileCode';
};

export type FixedGlassPiece = {
  component: 'FIXED_GLASS';
  reference: 'GLASS_ORDER_SIZE';
  widthMm: number;
  heightMm: number;
  areaSquareMeters: number;
  quantity: number;
  calculationTrace: CalculationTraceItem[];
};

export type ProductionRecipeReadinessItem = {
  field: keyof ProfileSystemTechnicalValues;
  label: string;
  status: 'READY' | 'MISSING' | 'DRAFT';
  value?: number | undefined;
  unit?: TechnicalValueUnit | undefined;
};

export type ProductionRecipeReadiness = {
  ok: boolean;
  message: string;
  items: ProductionRecipeReadinessItem[];
  rules: ProductionCuttingRule[];
};

export type FrameCutPiece = {
  component: 'OUTER_FRAME';
  profileCode: string;
  reference: 'PRE_WELD_CUT_LENGTH';
  orientation: 'HORIZONTAL' | 'VERTICAL';
  cutLengthMm: number;
  quantity: number;
  angleStartDeg: number;
  angleEndDeg: number;
  calculationTrace: CalculationTraceItem[];
};

export type ProductionCalculationInput = {
  calculationMode: 'PRODUCTION';
  designId: string;
  widthMm: number;
  heightMm: number;
  profileSystemId: string;
  profileSystemVersion: string;
};

export type ProductionCalculationSuccess = {
  ok: true;
  calculationMode: 'PRODUCTION';
  designId: string;
  engineVersion: string;
  calculatedAt: string;
  profileSystemSnapshot: ProductionProfileSystem;
  frameCuts: FrameCutPiece[];
  fixedGlass?: FixedGlassPiece | undefined;
  materialRecipeReadiness?: ProductionRecipeReadiness | undefined;
};

export type ProductionCalculationFailure = {
  ok: false;
  calculationMode: 'PRODUCTION';
  designId: string;
  engineVersion: string;
  calculatedAt: string;
  issues: ProductionCalculationIssue[];
};

export type ProductionCalculationResult = ProductionCalculationSuccess | ProductionCalculationFailure;
