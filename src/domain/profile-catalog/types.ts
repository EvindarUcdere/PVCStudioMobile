export type ProfileCatalogVerificationStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'PARTIALLY_VERIFIED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'ARCHIVED'
  | 'CONFLICTED';

export type ProfileCatalogSourceType =
  | 'OFFICIAL_TECHNICAL_CATALOG'
  | 'OFFICIAL_WEBSITE'
  | 'OFFICIAL_CAD_FILE'
  | 'OFFICIAL_PRICE_LIST'
  | 'AUTHORIZED_DEALER_DOCUMENT'
  | 'PHYSICAL_CATALOG'
  | 'SUPPLIER_DOCUMENT'
  | 'USER_PROVIDED_DOCUMENT'
  | 'SECONDARY_SOURCE'
  | 'UNKNOWN';

export type ProfileCatalogReliabilityLevel = 'PRIMARY' | 'SECONDARY' | 'UNVERIFIED';

export type ProfileCatalogRecordStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export type ProfileCatalogSystemType =
  | 'WINDOW_DOOR'
  | 'SLIDING'
  | 'LIFT_SLIDE'
  | 'FOLDING'
  | 'DOOR'
  | 'SHUTTER'
  | 'AUXILIARY'
  | 'OTHER';

export type ProfileCatalogGasketSystem =
  | 'NONE'
  | 'DOUBLE_GASKET'
  | 'TRIPLE_GASKET'
  | 'MIDDLE_GASKET'
  | 'UNKNOWN';

export type ProfileCatalogProfileType =
  | 'FRAME'
  | 'SASH'
  | 'DOOR_SASH'
  | 'MULLION'
  | 'TRANSOM'
  | 'GLAZING_BEAD'
  | 'ADAPTER'
  | 'EXTENSION'
  | 'CONNECTOR'
  | 'CORNER_PROFILE'
  | 'COUPLING_PROFILE'
  | 'SILL'
  | 'DRIP_PROFILE'
  | 'THRESHOLD'
  | 'SLIDING_FRAME'
  | 'SLIDING_SASH'
  | 'FLYSCREEN_FRAME'
  | 'SHUTTER_PROFILE'
  | 'COVER_PROFILE'
  | 'SUPPORT_PROFILE'
  | 'DECORATIVE_PROFILE'
  | 'AUXILIARY_PROFILE'
  | 'OTHER';

export type ProfileCatalogMaterialType = 'PVC' | 'ALUMINUM' | 'STEEL' | 'OTHER';
export type ProfileCatalogUsageType = 'MAIN' | 'AUXILIARY' | 'ACCESSORY_PROFILE';

export type ProfileCompatibilityType =
  | 'FRAME'
  | 'SASH'
  | 'DOOR_SASH'
  | 'MULLION'
  | 'GLAZING_BEAD'
  | 'REINFORCEMENT'
  | 'TRIM'
  | 'ADAPTER'
  | 'CONNECTOR'
  | 'OTHER';

export type CutRuleReference = 
  | 'FRAME'
  | 'SASH'
  | 'DOOR_SASH'
  | 'MULLION'
  | 'GLASS_OPENING'
  | 'INNER_OPENING'
  | 'OUTER_DIMENSION'
  | 'PROFILE_LENGTH'
  | 'OTHER';

export type CutRuleOperation = 'ADD' | 'SUBTRACT';

export type ReinforcementRuleCalculationType =
  | 'PROFILE_LENGTH_MINUS'
  | 'PROFILE_LENGTH_PLUS'
  | 'FIXED_LENGTH'
  | 'CUSTOM';

export type ProfileCatalogRuleVerificationStatus = 'DRAFT' | 'VERIFIED' | 'LEGACY';

export type ProfileCatalogBrand = {
  id: string;
  name: string;
  normalizedName: string;
  slug: string;
  legalName: string | null;
  countryCode: string | null;
  websiteUrl: string | null;
  logoFileId: string | null;
  description: string | null;
  isActive: boolean;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type ProfileCatalogSystem = {
  id: string;
  brandId: string;
  name: string;
  normalizedName: string;
  systemCode: string | null;
  slug: string;
  systemType: ProfileCatalogSystemType;
  nominalSystemDepthMm: number | null;
  chamberCount: number | null;
  glazingMinMm: number | null;
  glazingMaxMm: number | null;
  gasketSystem: ProfileCatalogGasketSystem;
  description: string | null;
  releaseYear: number | null;
  discontinuedAt: string | null;
  isActive: boolean;
  verificationStatus: ProfileCatalogVerificationStatus;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type ProfileCatalogProfile = {
  id: string;
  systemId: string;
  manufacturerProfileCode: string;
  normalizedProfileCode: string;
  name: string;
  normalizedName: string;
  shortName: string | null;
  description: string | null;
  profileType: ProfileCatalogProfileType;
  profileSubType: string | null;
  materialType: ProfileCatalogMaterialType;
  usageType: ProfileCatalogUsageType;
  isStructural: boolean;
  isVisibleAfterAssembly: boolean | null;
  isActive: boolean;
  isDiscontinued: boolean;
  discontinuedAt: string | null;
  replacementProfileId: string | null;
  verificationStatus: ProfileCatalogVerificationStatus;
  productionUsageAllowed: boolean;
  calculationUsageAllowed: boolean;
  sourceCompletenessPercentage: number;
  notes: string | null;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type ProfileCatalogDimension = {
  id: string;
  profileId: string;
  widthMm: number | null;
  heightMm: number | null;
  depthMm: number | null;
  faceWidthMm: number | null;
  installationDepthMm: number | null;
  rebateDepthMm: number | null;
  glazingRebateMm: number | null;
  visibleWidthMm: number | null;
  wallThicknessMinMm: number | null;
  wallThicknessMaxMm: number | null;
  chamberCount: number | null;
  weightKgPerMeter: number | null;
  areaMm2: number | null;
  perimeterMm: number | null;
  standardBarLengthMm: number | null;
  dimensionalToleranceMm: number | null;
  measurementNotes: string | null;
  sourceId: string | null;
  verificationStatus: ProfileCatalogVerificationStatus;
  createdAt: string;
  updatedAt: string;
};

export type ProfileCatalogSource = {
  id: string;
  sourceType: ProfileCatalogSourceType;
  brandId: string | null;
  title: string;
  documentCode: string | null;
  version: string | null;
  publicationDate: string | null;
  obtainedAt: string;
  url: string | null;
  fileId: string | null;
  supplierName: string | null;
  pageNumber: string | null;
  notes: string | null;
  reliabilityLevel: ProfileCatalogReliabilityLevel;
  checksumSha256: string | null;
  isActive: boolean;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ProfileCompatibility = {
  id: string;
  systemId: string;
  sourceProfileId: string;
  targetProfileId: string;
  compatibilityType: ProfileCompatibilityType;
  sourceId: string | null;
  sourcePage: number | null;
  verificationStatus: ProfileCatalogRuleVerificationStatus;
  status: ProfileCatalogRecordStatus;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CutRule = {
  id: string;
  systemId: string;
  resultProfileType: ProfileCompatibilityType;
  resultProfileId: string | null;
  referenceFrom: CutRuleReference;
  referenceTo: CutRuleReference;
  operation: CutRuleOperation;
  valueMm: number;
  sourceId: string | null;
  sourcePage: number | null;
  verificationStatus: ProfileCatalogRuleVerificationStatus;
  status: ProfileCatalogRecordStatus;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ReinforcementRule = {
  id: string;
  systemId: string;
  sourceProfileId: string | null;
  sourceProfileType: ProfileCompatibilityType | null;
  reinforcementProfileId: string | null;
  calculationType: ReinforcementRuleCalculationType;
  offsetMm: number | null;
  fixedLengthMm: number | null;
  startClearanceMm: number | null;
  endClearanceMm: number | null;
  maxScrewSpacingMm: number | null;
  sourceId: string | null;
  sourcePage: number | null;
  verificationStatus: ProfileCatalogRuleVerificationStatus;
  status: ProfileCatalogRecordStatus;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
};

export type GlazingRule = {
  id: string;
  systemId: string;
  glazingBeadProfileId: string;
  minGlassThicknessMm: number | null;
  maxGlassThicknessMm: number | null;
  compatibleProfileIds: string[];
  sourceId: string | null;
  sourcePage: number | null;
  verificationStatus: ProfileCatalogRuleVerificationStatus;
  status: ProfileCatalogRecordStatus;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ProcessingRule = {
  id: string;
  systemId: string;
  ruleType: 'DRAINAGE' | 'VENTILATION' | 'ROUTING' | 'OTHER';
  minWidthMm: number | null;
  maxWidthMm: number | null;
  holeCount: number | null;
  offsetBetweenChannelsMm: number | null;
  sourceId: string | null;
  sourcePage: number | null;
  verificationStatus: ProfileCatalogRuleVerificationStatus;
  status: ProfileCatalogRecordStatus;
  isTestData: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ProfileCatalogVerification = {
  id: string;
  entityType: 'BRAND' | 'SYSTEM' | 'PROFILE' | 'DIMENSION' | 'FILE';
  entityId: string;
  fieldName: string | null;
  status: ProfileCatalogVerificationStatus;
  sourceId: string | null;
  verifiedByUserId: string | null;
  verifiedAt: string | null;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  reviewNotes: string | null;
  conflictDescription: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProfileCatalogListItem = {
  profile: ProfileCatalogProfile;
  system: ProfileCatalogSystem | null;
  brand: ProfileCatalogBrand | null;
  dimension: ProfileCatalogDimension | null;
  source: ProfileCatalogSource | null;
};
