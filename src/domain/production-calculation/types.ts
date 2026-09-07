export type TechnicalValueUnit = 'MM' | 'DEGREE' | 'PERCENT' | 'PIECE' | 'KG_PER_METER';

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

export type ProductionProfileType =
  | 'CASE'
  | 'SASH'
  | 'DOOR_SASH'
  | 'MULLION'
  | 'GLAZING_BEAD'
  | 'TRIM'
  | 'REINFORCEMENT'
  | 'ADAPTER'
  | 'CONNECTOR'
  | 'OTHER';

export type ProductionMaterialType = 'PVC' | 'STEEL' | 'ALUMINUM' | 'OTHER';

export type ProductionTechnicalSourceType =
  | 'OFFICIAL_CATALOG'
  | 'WORKSHOP_VERIFIED'
  | 'MANUAL'
  | 'LEGACY_CATALOG'
  | 'LEGACY';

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

export type CompanyProductionRuleType = 'CUT' | 'REINFORCEMENT' | 'GLAZING' | 'ACCESSORY' | 'PROCESSING';

export type CutReferenceContext =
  | 'OUTER_DIMENSION'
  | 'INNER_OPENING'
  | 'FRAME'
  | 'SASH'
  | 'DOOR_SASH'
  | 'MULLION'
  | 'GLASS_OPENING'
  | 'PROFILE_LENGTH'
  | 'OTHER';

export type CompanyProductionRuleOperation = 'ADD' | 'SUBTRACT';

export type GlazingContext =
  | 'FRAME_OPENING'
  | 'SASH_INNER_OPENING'
  | 'MULLION_OPENING'
  | 'FIXED_GLAZING_OPENING'
  | 'DOOR_GLAZING_OPENING'
  | 'OTHER';

export type ReinforcementRequirement = 'REQUIRED' | 'NOT_REQUIRED' | 'UNKNOWN';

export type ReinforcementReferenceContext =
  | 'PVC_FINAL_CUT_LENGTH'
  | 'PVC_BASE_CUT_LENGTH'
  | 'PROFILE_LENGTH'
  | 'OTHER';

export type ReinforcementQuantityRule = 'ONE_PER_SOURCE_PIECE' | 'NONE' | 'CUSTOM';

export type AccessoryCategory =
  | 'HANDLE'
  | 'HINGE'
  | 'ESPAGNOLETTE'
  | 'LOCK'
  | 'STRIKER'
  | 'SCREW'
  | 'CORNER'
  | 'GASKET'
  | 'SEAL'
  | 'ROLLER'
  | 'MECHANISM'
  | 'OTHER';

export type AccessoryUnit = 'PIECE' | 'METER' | 'SET';

export type AccessoryTargetContext =
  | 'WINDOW'
  | 'FIXED_WINDOW'
  | 'SASH'
  | 'DOOR'
  | 'DOOR_SASH'
  | 'TILT_SASH'
  | 'TURN_SASH'
  | 'TILT_AND_TURN_SASH'
  | 'SLIDING_SASH'
  | 'MULLION'
  | 'OTHER';

export type AccessoryQuantityCalculationType =
  | 'FIXED_PER_TARGET'
  | 'PER_SASH'
  | 'PER_DOOR'
  | 'PER_METER'
  | 'CUSTOM';

export type AccessoryRequirement = 'REQUIRED' | 'NOT_REQUIRED' | 'UNKNOWN';

export type CompanyProductionRuleSourceType = 'MANUAL' | 'WORKSHOP_VERIFIED' | 'OFFICIAL_CATALOG_REFERENCE' | 'LEGACY';

export type CompanyProfileCompatibilitySourceType = 'MANUAL' | 'WORKSHOP_VERIFIED' | 'OFFICIAL_CATALOG' | 'LEGACY';

export type CompanyProductionRuleVerificationStatus = 'DRAFT' | 'VERIFIED' | 'LEGACY';

export type CompanyProductionRuleStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export type ProductionWeldingAllowanceMethod = 'ADD_TO_CUT' | 'MACHINE_HANDLES' | 'NONE';

export type WeldingAllowanceScope = 'PER_CUT_END' | 'PER_PIECE_TOTAL';

export type KerfStrategy = 'PER_PIECE_CUT' | 'BETWEEN_PIECES_ONLY';

export type CompanyProductionRule = {
  id: string;
  companyId: string;
  productionProfileSystemId: string;
  ruleType: CompanyProductionRuleType;
  resultProfileType?: ProductionProfileType | null | undefined;
  resultProfileId?: string | null | undefined;
  sourceProfileId?: string | null | undefined;
  targetProfileId?: string | null | undefined;
  referenceContext: CutReferenceContext;
  operation: CompanyProductionRuleOperation;
  valueMm: number;
  targetContext?: GlazingContext | null | undefined;
  widthOperation?: CompanyProductionRuleOperation | null | undefined;
  widthValueMm?: number | null | undefined;
  heightOperation?: CompanyProductionRuleOperation | null | undefined;
  heightValueMm?: number | null | undefined;
  glazingBeadProfileId?: string | null | undefined;
  sourceProfileType?: ProductionProfileType | null | undefined;
  reinforcementProfileId?: string | null | undefined;
  reinforcementReferenceContext?: ReinforcementReferenceContext | null | undefined;
  quantityRule?: ReinforcementQuantityRule | null | undefined;
  accessoryTargetContext?: AccessoryTargetContext | null | undefined;
  accessoryOpeningType?: string | null | undefined;
  accessoryId?: string | null | undefined;
  accessoryCategory?: AccessoryCategory | null | undefined;
  accessoryUnit?: AccessoryUnit | null | undefined;
  quantityCalculationType?: AccessoryQuantityCalculationType | null | undefined;
  quantity?: number | null | undefined;
  minWidthMm?: number | null | undefined;
  maxWidthMm?: number | null | undefined;
  minHeightMm?: number | null | undefined;
  maxHeightMm?: number | null | undefined;
  sourceType: CompanyProductionRuleSourceType;
  verificationStatus: CompanyProductionRuleVerificationStatus;
  verifiedAt?: string | null | undefined;
  verifiedByUserId?: string | null | undefined;
  verificationNote?: string | null | undefined;
  status: CompanyProductionRuleStatus;
  note?: string | null | undefined;
  createdAt: string;
  updatedAt: string;
};

export type CompanyProfileCompatibility = {
  id: string;
  companyId: string;
  productionProfileSystemId: string;
  sourceProfileId: string;
  targetProfileId: string;
  compatibilityType: ProductionProfileType;
  sourceType: CompanyProfileCompatibilitySourceType;
  verificationStatus: CompanyProductionRuleVerificationStatus;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
};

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
  sectionWidthMm?: TechnicalValue | undefined;
  sectionHeightMm?: TechnicalValue | undefined;
  wallThicknessMm?: TechnicalValue | undefined;
  materialThicknessMm?: TechnicalValue | undefined;
  weightKgPerMeter?: TechnicalValue | undefined;
  glassMinMm?: TechnicalValue | undefined;
  glassMaxMm?: TechnicalValue | undefined;
};

export type ProductionProfileSystem = {
  id: string;
  companyId: string;
  catalogProfileId?: string | null | undefined;
  stockCode?: string | undefined;
  manufacturerCode?: string | null | undefined;
  displayName: string;
  brand: string;
  seriesName: string;
  version: string;
  profileType?: ProductionProfileType | undefined;
  materialType?: ProductionMaterialType | null | undefined;
  color?: string | null | undefined;
  status: ProductionProfileSystemStatus;
  verificationStatus: ProfileVerificationStatus;
  sourceReferences: ProfileSourceReference[];
  profileCatalog: ProfileCatalogItem[];
  frameProfileCode: string;
  sashProfileCode?: string | undefined;
  doorSashProfileCode?: string | undefined;
  mullionProfileCode?: string | undefined;
  transomProfileCode?: string | undefined;
  glazingBeadProfileCode?: string | undefined;
  gasketCode?: string | undefined;
  hardwareSetCode?: string | undefined;
  sectionImageUrl?: string | null | undefined;
  technicalSourceType?: ProductionTechnicalSourceType | null | undefined;
  technicalSourceUrl?: string | null | undefined;
  technicalSourcePage?: string | null | undefined;
  technicalSourceNote?: string | null | undefined;
  productionOverrides?: {
    weldingAllowanceMethod?: ProductionWeldingAllowanceMethod | null | undefined;
    weldingAllowanceMm?: number | null | undefined;
    weldingAllowanceScope?: WeldingAllowanceScope | null | undefined;
    sawKerfMm?: number | null | undefined;
    kerfStrategy?: KerfStrategy | null | undefined;
    stockLengthMm?: number | null | undefined;
    trimmingAllowanceMm?: number | null | undefined;
    horizontalCutAngleDeg?: number | null | undefined;
    verticalCutAngleDeg?: number | null | undefined;
  } | undefined;
  companyProductionRules?: CompanyProductionRule[] | undefined;
  companyCompatibilities?: CompanyProfileCompatibility[] | undefined;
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
  | 'SASH_PROFILE_NOT_FOUND'
  | 'MULLION_PROFILE_NOT_FOUND'
  | 'TECHNICAL_VALUE_MISSING'
  | 'TECHNICAL_VALUE_NOT_VERIFIED'
  | 'MISSING_CUT_RULE'
  | 'MISSING_WELDING_ALLOWANCE'
  | 'MISSING_WELDING_ALLOWANCE_SCOPE'
  | 'WELDED_END_COUNT_UNKNOWN'
  | 'INVALID_WIDTH'
  | 'INVALID_HEIGHT'
  | 'INVALID_CUT_LENGTH'
  | 'INVALID_GLASS_SIZE';

export type ProductionCalculationIssue = {
  code: ProductionCalculationErrorCode;
  message: string;
  field?: keyof ProfileSystemTechnicalValues | 'widthMm' | 'heightMm' | 'frameProfileCode' | 'sashProfileCode' | 'doorSashProfileCode' | 'mullionProfileCode';
};

export type CalculationTraceItem = {
  label: string;
  operation: 'INPUT' | 'ADD' | 'SUBTRACT' | 'CHECK' | 'RESULT';
  value: number | string;
  unit?: TechnicalValueUnit | 'TEXT';
  field?: keyof ProfileSystemTechnicalValues | 'widthMm' | 'heightMm' | 'frameProfileCode' | 'sashProfileCode' | 'doorSashProfileCode' | 'mullionProfileCode';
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

export type CutRuleTrace = {
  ruleId: string;
  ruleSource: 'COMPANY' | 'VERIFIED_GLOBAL' | 'LEGACY';
  referenceContext: CutReferenceContext;
  operation: CompanyProductionRuleOperation;
  valueMm: number;
};

export type WeldingAllowanceTrace = {
  method: ProductionWeldingAllowanceMethod;
  scope?: WeldingAllowanceScope | null | undefined;
  valueMm?: number | null | undefined;
  weldedEndCount?: number | undefined;
  appliedTotalMm: number;
};

export type CalculatedCutResult =
  | {
      status: 'SUCCESS';
      profileId?: string | null | undefined;
      profileType: ProductionProfileType;
      referenceContext: CutReferenceContext;
      referenceMeasurementMm: number;
      baseCutLengthMm: number;
      weldingAllowanceAppliedMm: number;
      finalCutLengthMm: number;
      horizontalCutAngleDeg?: number | null | undefined;
      verticalCutAngleDeg?: number | null | undefined;
      ruleTrace: CutRuleTrace;
      weldingAllowance: WeldingAllowanceTrace;
      snapshot: {
        profileId?: string | null | undefined;
        ruleId: string;
        operation: CompanyProductionRuleOperation;
        ruleValueMm: number;
        verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
        verifiedAt?: string | null | undefined;
        verifiedByUserId?: string | null | undefined;
        referenceMeasurementMm: number;
        baseCutLengthMm: number;
        weldingMethod: ProductionWeldingAllowanceMethod;
        weldingScope?: WeldingAllowanceScope | null | undefined;
        weldingValueMm?: number | null | undefined;
        weldedEndCount?: number | undefined;
        finalCutLengthMm: number;
      };
    }
  | {
      status: 'MISSING_RULE' | 'INVALID_CUT_LENGTH' | 'MISSING_WELDING_ALLOWANCE' | 'MISSING_WELDING_ALLOWANCE_SCOPE' | 'WELDED_END_COUNT_UNKNOWN';
      profileId?: string | null | undefined;
      profileType: ProductionProfileType;
      referenceContext: CutReferenceContext;
      referenceMeasurementMm: number;
      errors: ProductionCalculationIssue[];
    };

export type ProductionCalculationOverallStatus = 'COMPLETE' | 'PARTIAL' | 'BLOCKED';

export type FrameCutPiece = {
  component: 'OUTER_FRAME' | 'SASH' | 'DOOR_SASH' | 'MULLION';
  sourceNodeId?: string | undefined;
  profileCode: string;
  reference: 'PRE_WELD_CUT_LENGTH';
  orientation: 'HORIZONTAL' | 'VERTICAL';
  cutLengthMm: number;
  quantity: number;
  angleStartDeg: number;
  angleEndDeg: number;
  shapeLabel?: string | undefined;
  calculationTrace: CalculationTraceItem[];
  cutResult?: CalculatedCutResult | undefined;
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
  cutResults?: CalculatedCutResult[] | undefined;
  overallStatus?: ProductionCalculationOverallStatus | undefined;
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
