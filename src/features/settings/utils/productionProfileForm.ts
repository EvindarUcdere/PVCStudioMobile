import {
  ProfileCatalogItem,
  ProfileVerificationStatus,
  ProductionCuttingRule,
  ProductionProfileSystem,
  TechnicalValue,
  TechnicalValueStatus,
  TechnicalValueUnit,
  WeldingAllowanceMode,
} from '../../../domain/production-calculation/types';

export type AdjustmentOperation = 'ADD' | 'SUBTRACT' | 'NONE';

export type AdjustmentFormValue = {
  operation: AdjustmentOperation;
  valueMm: string;
};

export type ProductionProfileFormValues = {
  displayName: string;
  brand: string;
  seriesName: string;
  version: string;
  frameProfileCode: string;
  sashProfileCode: string;
  mullionProfileCode: string;
  transomProfileCode: string;
  glazingBeadProfileCode: string;
  gasketCode: string;
  hardwareSetCode: string;
  stockLengthMm: string;
  horizontalFrameAdjustment: AdjustmentFormValue;
  verticalFrameAdjustment: AdjustmentFormValue;
  horizontalCutAngleDeg: string;
  verticalCutAngleDeg: string;
  sawKerfMm: string;
  startTrimMm: string;
  endTrimMm: string;
  weldingAllowanceMode: WeldingAllowanceMode;
  weldingAllowanceMmPerEnd: string;
  fixedGlassDeductionLeftMm: string;
  fixedGlassDeductionRightMm: string;
  fixedGlassDeductionTopMm: string;
  fixedGlassDeductionBottomMm: string;
  glazingBeadHorizontalDeductionMm: string;
  glazingBeadVerticalDeductionMm: string;
  steelFrameDeductionMm: string;
  steelSashDeductionMm: string;
  mullionDeductionMm: string;
  transomDeductionMm: string;
  cuttingWastePercent: string;
  screwCountPerWindow: string;
  source: string;
  verificationStatus: ProfileVerificationStatus;
  sourceManufacturer: string;
  sourceCatalogName: string;
  sourcePublicationDate: string;
  sourcePageNumber: string;
  sourcePdfUrl: string;
  sourceOfficialWebsite: string;
  profileCatalog: ProfileCatalogItem[];
  cuttingRules: ProductionCuttingRule[];
  note: string;
  markVerified: boolean;
};

export type CompletionSummary = {
  completed: number;
  total: number;
  missingLabels: string[];
};

export const emptyProductionProfileFormValues: ProductionProfileFormValues = {
  displayName: '',
  brand: '',
  seriesName: '',
  version: '1.0.0',
  frameProfileCode: '',
  sashProfileCode: '',
  mullionProfileCode: '',
  transomProfileCode: '',
  glazingBeadProfileCode: '',
  gasketCode: '',
  hardwareSetCode: '',
  stockLengthMm: '',
  horizontalFrameAdjustment: { operation: 'NONE', valueMm: '' },
  verticalFrameAdjustment: { operation: 'NONE', valueMm: '' },
  horizontalCutAngleDeg: '',
  verticalCutAngleDeg: '',
  sawKerfMm: '',
  startTrimMm: '',
  endTrimMm: '',
  weldingAllowanceMode: 'INCLUDED_BY_MACHINE',
  weldingAllowanceMmPerEnd: '',
  fixedGlassDeductionLeftMm: '',
  fixedGlassDeductionRightMm: '',
  fixedGlassDeductionTopMm: '',
  fixedGlassDeductionBottomMm: '',
  glazingBeadHorizontalDeductionMm: '',
  glazingBeadVerticalDeductionMm: '',
  steelFrameDeductionMm: '',
  steelSashDeductionMm: '',
  mullionDeductionMm: '',
  transomDeductionMm: '',
  cuttingWastePercent: '',
  screwCountPerWindow: '',
  source: '',
  verificationStatus: 'draft',
  sourceManufacturer: '',
  sourceCatalogName: '',
  sourcePublicationDate: '',
  sourcePageNumber: '',
  sourcePdfUrl: '',
  sourceOfficialWebsite: '',
  profileCatalog: [],
  cuttingRules: [],
  note: '',
  markVerified: false,
};

export function shouldShowWeldingAllowance(mode: WeldingAllowanceMode): boolean {
  return mode === 'ADD_TO_CUT_LENGTH';
}

export function parseDecimal(value: string): number | null {
  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

export function toSignedAdjustment(adjustment: AdjustmentFormValue): number | null {
  if (adjustment.operation === 'NONE') {
    return 0;
  }

  const parsed = parseDecimal(adjustment.valueMm);
  if (parsed === null || parsed < 0) {
    return null;
  }

  return adjustment.operation === 'SUBTRACT' ? -parsed : parsed;
}

export function fromSignedAdjustment(value: number): AdjustmentFormValue {
  if (value > 0) {
    return { operation: 'ADD', valueMm: String(value) };
  }

  if (value < 0) {
    return { operation: 'SUBTRACT', valueMm: String(Math.abs(value)) };
  }

  return { operation: 'NONE', valueMm: '' };
}

export function getCompletionSummary(values: ProductionProfileFormValues): CompletionSummary {
  const requiredChecks: { label: string; complete: boolean }[] = [
    { label: 'Profil sistemi adı eksik', complete: Boolean(values.displayName.trim()) },
    { label: 'Marka eksik', complete: Boolean(values.brand.trim()) },
    { label: 'Seri adı eksik', complete: Boolean(values.seriesName.trim()) },
    { label: 'Sürüm eksik', complete: Boolean(values.version.trim()) },
    { label: 'Kasa profil kodu eksik', complete: Boolean(values.frameProfileCode.trim()) },
    { label: 'Profil stok boyu eksik', complete: isNonNegativeNumber(values.stockLengthMm) },
    { label: 'Kaynak yöntemi eksik', complete: Boolean(values.weldingAllowanceMode) },
    {
      label: 'Yatay kesim açısı eksik',
      complete: isNonNegativeNumber(values.horizontalCutAngleDeg),
    },
    {
      label: 'Dikey kesim açısı eksik',
      complete: isNonNegativeNumber(values.verticalCutAngleDeg),
    },
    {
      label: 'Kaynak belge veya açıklama eksik',
      complete: Boolean(values.source.trim() || values.note.trim()),
    },
    {
      label: 'Sabit cam sol dusum eksik',
      complete: isNonNegativeNumber(values.fixedGlassDeductionLeftMm),
    },
    {
      label: 'Dogrulama durumu taslak',
      complete: values.verificationStatus !== 'draft',
    },
    {
      label: 'Kaynak uretici eksik',
      complete: Boolean(values.sourceManufacturer.trim() || values.brand.trim()),
    },
    {
      label: 'Katalog veya teknik foy adi eksik',
      complete: Boolean(values.sourceCatalogName.trim() || values.source.trim()),
    },
    {
      label: 'Sabit cam sag dusum eksik',
      complete: isNonNegativeNumber(values.fixedGlassDeductionRightMm),
    },
    {
      label: 'Sabit cam ust dusum eksik',
      complete: isNonNegativeNumber(values.fixedGlassDeductionTopMm),
    },
    {
      label: 'Sabit cam alt dusum eksik',
      complete: isNonNegativeNumber(values.fixedGlassDeductionBottomMm),
    },
  ];

  if (shouldShowWeldingAllowance(values.weldingAllowanceMode)) {
    requiredChecks.push({
      label: 'Her uç için kaynak payı eksik',
      complete: isNonNegativeNumber(values.weldingAllowanceMmPerEnd),
    });
  }

  return {
    completed: requiredChecks.filter((check) => check.complete).length,
    total: requiredChecks.length,
    missingLabels: requiredChecks.filter((check) => !check.complete).map((check) => check.label),
  };
}

export function canVerifyProfileSystem(values: ProductionProfileFormValues): {
  canVerify: boolean;
  missingLabels: string[];
} {
  const completion = getCompletionSummary(values);
  return {
    canVerify: completion.missingLabels.length === 0,
    missingLabels: completion.missingLabels,
  };
}

export function shouldDowngradeVerifiedEdit(
  previous: ProductionProfileSystem | null,
  values: ProductionProfileFormValues,
): boolean {
  if (!previous || previous.status !== 'VERIFIED' || values.markVerified) {
    return false;
  }

  return true;
}

export function toProductionProfileSystem(
  values: ProductionProfileFormValues,
  companyId: string,
  id: string,
  previous: ProductionProfileSystem | null,
  now: string,
): ProductionProfileSystem | null {
  const requestedVerified = values.markVerified && canVerifyProfileSystem(values).canVerify;
  const parseRequiredTechnicalNumber = requestedVerified ? parseDecimal : parseDraftDecimal;
  const stockLengthMm = parseRequiredTechnicalNumber(values.stockLengthMm);
  const horizontalAdjustment = toSignedAdjustment(values.horizontalFrameAdjustment);
  const verticalAdjustment = toSignedAdjustment(values.verticalFrameAdjustment);
  const horizontalCutAngleDeg = parseRequiredTechnicalNumber(values.horizontalCutAngleDeg);
  const verticalCutAngleDeg = parseRequiredTechnicalNumber(values.verticalCutAngleDeg);
  const sawKerfMm = parseRequiredTechnicalNumber(values.sawKerfMm);
  const startTrimMm = parseRequiredTechnicalNumber(values.startTrimMm);
  const endTrimMm = parseRequiredTechnicalNumber(values.endTrimMm);
  const weldingAllowanceMmPerEnd = shouldShowWeldingAllowance(values.weldingAllowanceMode)
    ? parseRequiredTechnicalNumber(values.weldingAllowanceMmPerEnd)
    : 0;
  const fixedGlassDeductionLeftMm = parseRequiredTechnicalNumber(values.fixedGlassDeductionLeftMm);
  const fixedGlassDeductionRightMm = parseRequiredTechnicalNumber(values.fixedGlassDeductionRightMm);
  const fixedGlassDeductionTopMm = parseRequiredTechnicalNumber(values.fixedGlassDeductionTopMm);
  const fixedGlassDeductionBottomMm = parseRequiredTechnicalNumber(values.fixedGlassDeductionBottomMm);
  const glazingBeadHorizontalDeductionMm = parseOptionalDecimal(values.glazingBeadHorizontalDeductionMm);
  const glazingBeadVerticalDeductionMm = parseOptionalDecimal(values.glazingBeadVerticalDeductionMm);
  const steelFrameDeductionMm = parseOptionalDecimal(values.steelFrameDeductionMm);
  const steelSashDeductionMm = parseOptionalDecimal(values.steelSashDeductionMm);
  const mullionDeductionMm = parseOptionalDecimal(values.mullionDeductionMm);
  const transomDeductionMm = parseOptionalDecimal(values.transomDeductionMm);
  const cuttingWastePercent = parseOptionalDecimal(values.cuttingWastePercent);
  const screwCountPerWindow = parseOptionalDecimal(values.screwCountPerWindow);

  if (
    !values.displayName.trim() ||
    !values.brand.trim() ||
    !values.seriesName.trim() ||
    !values.version.trim() ||
    !values.frameProfileCode.trim() ||
    stockLengthMm === null ||
    horizontalAdjustment === null ||
    verticalAdjustment === null ||
    horizontalCutAngleDeg === null ||
    verticalCutAngleDeg === null ||
    sawKerfMm === null ||
    startTrimMm === null ||
    endTrimMm === null ||
    weldingAllowanceMmPerEnd === null ||
    fixedGlassDeductionLeftMm === null ||
    fixedGlassDeductionRightMm === null ||
    fixedGlassDeductionTopMm === null ||
    fixedGlassDeductionBottomMm === null ||
    glazingBeadHorizontalDeductionMm === null ||
    glazingBeadVerticalDeductionMm === null ||
    steelFrameDeductionMm === null ||
    steelSashDeductionMm === null ||
    mullionDeductionMm === null ||
    transomDeductionMm === null ||
    cuttingWastePercent === null ||
    screwCountPerWindow === null ||
    stockLengthMm < 0 ||
    horizontalCutAngleDeg < 0 ||
    verticalCutAngleDeg < 0 ||
    sawKerfMm < 0 ||
    startTrimMm < 0 ||
    endTrimMm < 0 ||
    weldingAllowanceMmPerEnd < 0 ||
    fixedGlassDeductionLeftMm < 0 ||
    fixedGlassDeductionRightMm < 0 ||
    fixedGlassDeductionTopMm < 0 ||
    fixedGlassDeductionBottomMm < 0 ||
    isNegativeOptional(glazingBeadHorizontalDeductionMm) ||
    isNegativeOptional(glazingBeadVerticalDeductionMm) ||
    isNegativeOptional(steelFrameDeductionMm) ||
    isNegativeOptional(steelSashDeductionMm) ||
    isNegativeOptional(mullionDeductionMm) ||
    isNegativeOptional(transomDeductionMm) ||
    isNegativeOptional(cuttingWastePercent) ||
    isNegativeOptional(screwCountPerWindow)
  ) {
    return null;
  }

  const status: TechnicalValueStatus = requestedVerified ? 'VERIFIED' : 'DRAFT';
  const verificationStatus: ProfileVerificationStatus = requestedVerified ? values.verificationStatus : 'draft';
  const sourceReference = {
    manufacturer: optionalTrim(values.sourceManufacturer) ?? values.brand.trim(),
    catalogName: optionalTrim(values.sourceCatalogName) ?? values.source.trim(),
    ...(optionalTrim(values.sourcePublicationDate) ? { publicationDate: values.sourcePublicationDate.trim() } : {}),
    ...(optionalTrim(values.sourcePageNumber) ? { pageNumber: values.sourcePageNumber.trim() } : {}),
    ...(optionalTrim(values.sourcePdfUrl) ? { pdfUrl: values.sourcePdfUrl.trim() } : {}),
    ...(optionalTrim(values.sourceOfficialWebsite) ? { officialWebsite: values.sourceOfficialWebsite.trim() } : {}),
    ...(optionalTrim(values.note) ? { note: values.note.trim() } : {}),
  };
  const sourceReferences = sourceReference.catalogName ? [sourceReference] : [];
  const source = sourceReferences[0]
    ? `${sourceReferences[0].manufacturer} - ${sourceReferences[0].catalogName}${
        sourceReferences[0].pageNumber ? ` s.${sourceReferences[0].pageNumber}` : ''
      }`
    : values.source.trim();
  const note = values.note.trim();

  return {
    id,
    companyId,
    displayName: values.displayName.trim(),
    brand: values.brand.trim(),
    seriesName: values.seriesName.trim(),
    version: values.version.trim(),
    status,
    verificationStatus,
    sourceReferences,
    profileCatalog: values.profileCatalog,
    frameProfileCode: values.frameProfileCode.trim(),
    sashProfileCode: optionalTrim(values.sashProfileCode),
    mullionProfileCode: optionalTrim(values.mullionProfileCode),
    transomProfileCode: optionalTrim(values.transomProfileCode),
    glazingBeadProfileCode: optionalTrim(values.glazingBeadProfileCode),
    gasketCode: optionalTrim(values.gasketCode),
    hardwareSetCode: optionalTrim(values.hardwareSetCode),
    weldingAllowanceMode: values.weldingAllowanceMode,
    technicalValues: {
      stockLengthMm: createTechnicalValue(stockLengthMm, 'MM', status, source, note, now),
      horizontalFrameAdjustmentMm: createTechnicalValue(horizontalAdjustment, 'MM', status, source, note, now),
      verticalFrameAdjustmentMm: createTechnicalValue(verticalAdjustment, 'MM', status, source, note, now),
      horizontalCutAngleDeg: createTechnicalValue(horizontalCutAngleDeg, 'DEGREE', status, source, note, now),
      verticalCutAngleDeg: createTechnicalValue(verticalCutAngleDeg, 'DEGREE', status, source, note, now),
      sawKerfMm: createTechnicalValue(sawKerfMm, 'MM', status, source, note, now),
      startTrimMm: createTechnicalValue(startTrimMm, 'MM', status, source, note, now),
      endTrimMm: createTechnicalValue(endTrimMm, 'MM', status, source, note, now),
      weldingAllowanceMmPerEnd: createTechnicalValue(weldingAllowanceMmPerEnd, 'MM', status, source, note, now),
      fixedGlassDeductionLeftMm: createTechnicalValue(
        fixedGlassDeductionLeftMm,
        'MM',
        status,
        source,
        note,
        now,
      ),
      fixedGlassDeductionRightMm: createTechnicalValue(
        fixedGlassDeductionRightMm,
        'MM',
        status,
        source,
        note,
        now,
      ),
      fixedGlassDeductionTopMm: createTechnicalValue(
        fixedGlassDeductionTopMm,
        'MM',
        status,
        source,
        note,
        now,
      ),
      fixedGlassDeductionBottomMm: createTechnicalValue(
        fixedGlassDeductionBottomMm,
        'MM',
        status,
        source,
        note,
        now,
      ),
      ...(glazingBeadHorizontalDeductionMm !== undefined
        ? {
            glazingBeadHorizontalDeductionMm: createTechnicalValue(
              glazingBeadHorizontalDeductionMm,
              'MM',
              status,
              source,
              note,
              now,
            ),
          }
        : {}),
      ...(glazingBeadVerticalDeductionMm !== undefined
        ? {
            glazingBeadVerticalDeductionMm: createTechnicalValue(
              glazingBeadVerticalDeductionMm,
              'MM',
              status,
              source,
              note,
              now,
            ),
          }
        : {}),
      ...(steelFrameDeductionMm !== undefined
        ? { steelFrameDeductionMm: createTechnicalValue(steelFrameDeductionMm, 'MM', status, source, note, now) }
        : {}),
      ...(steelSashDeductionMm !== undefined
        ? { steelSashDeductionMm: createTechnicalValue(steelSashDeductionMm, 'MM', status, source, note, now) }
        : {}),
      ...(mullionDeductionMm !== undefined
        ? { mullionDeductionMm: createTechnicalValue(mullionDeductionMm, 'MM', status, source, note, now) }
        : {}),
      ...(transomDeductionMm !== undefined
        ? { transomDeductionMm: createTechnicalValue(transomDeductionMm, 'MM', status, source, note, now) }
        : {}),
      ...(cuttingWastePercent !== undefined
        ? { cuttingWastePercent: createTechnicalValue(cuttingWastePercent, 'PERCENT', status, source, note, now) }
        : {}),
      ...(screwCountPerWindow !== undefined
        ? { screwCountPerWindow: createTechnicalValue(screwCountPerWindow, 'PIECE', status, source, note, now) }
        : {}),
    },
    cuttingRules: values.cuttingRules.map((rule) => ({
      ...rule,
      label: rule.label.trim(),
      quantity: Number.isFinite(rule.quantity) && rule.quantity > 0 ? rule.quantity : 1,
      ...(rule.status === 'VERIFIED' ? { verifiedAt: rule.verifiedAt ?? now } : { verifiedAt: undefined }),
    })),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
}

export function toProductionProfileFormValues(
  profileSystem: ProductionProfileSystem,
): ProductionProfileFormValues {
  const technicalValues = profileSystem.technicalValues;
  const firstValue = technicalValues.stockLengthMm;
  const firstSource = profileSystem.sourceReferences[0];

  return {
    displayName: profileSystem.displayName,
    brand: profileSystem.brand,
    seriesName: profileSystem.seriesName,
    version: profileSystem.version,
    frameProfileCode: profileSystem.frameProfileCode,
    sashProfileCode: profileSystem.sashProfileCode ?? '',
    mullionProfileCode: profileSystem.mullionProfileCode ?? '',
    transomProfileCode: profileSystem.transomProfileCode ?? '',
    glazingBeadProfileCode: profileSystem.glazingBeadProfileCode ?? '',
    gasketCode: profileSystem.gasketCode ?? '',
    hardwareSetCode: profileSystem.hardwareSetCode ?? '',
    stockLengthMm: String(technicalValues.stockLengthMm.value),
    horizontalFrameAdjustment: fromSignedAdjustment(technicalValues.horizontalFrameAdjustmentMm.value),
    verticalFrameAdjustment: fromSignedAdjustment(technicalValues.verticalFrameAdjustmentMm.value),
    horizontalCutAngleDeg: String(technicalValues.horizontalCutAngleDeg.value),
    verticalCutAngleDeg: String(technicalValues.verticalCutAngleDeg.value),
    sawKerfMm: String(technicalValues.sawKerfMm.value),
    startTrimMm: String(technicalValues.startTrimMm.value),
    endTrimMm: String(technicalValues.endTrimMm.value),
    weldingAllowanceMode: profileSystem.weldingAllowanceMode,
    weldingAllowanceMmPerEnd: String(technicalValues.weldingAllowanceMmPerEnd.value),
    fixedGlassDeductionLeftMm: optionalTechnicalValueToString(technicalValues.fixedGlassDeductionLeftMm),
    fixedGlassDeductionRightMm: optionalTechnicalValueToString(technicalValues.fixedGlassDeductionRightMm),
    fixedGlassDeductionTopMm: optionalTechnicalValueToString(technicalValues.fixedGlassDeductionTopMm),
    fixedGlassDeductionBottomMm: optionalTechnicalValueToString(technicalValues.fixedGlassDeductionBottomMm),
    glazingBeadHorizontalDeductionMm: optionalTechnicalValueToString(technicalValues.glazingBeadHorizontalDeductionMm),
    glazingBeadVerticalDeductionMm: optionalTechnicalValueToString(technicalValues.glazingBeadVerticalDeductionMm),
    steelFrameDeductionMm: optionalTechnicalValueToString(technicalValues.steelFrameDeductionMm),
    steelSashDeductionMm: optionalTechnicalValueToString(technicalValues.steelSashDeductionMm),
    mullionDeductionMm: optionalTechnicalValueToString(technicalValues.mullionDeductionMm),
    transomDeductionMm: optionalTechnicalValueToString(technicalValues.transomDeductionMm),
    cuttingWastePercent: optionalTechnicalValueToString(technicalValues.cuttingWastePercent),
    screwCountPerWindow: optionalTechnicalValueToString(technicalValues.screwCountPerWindow),
    source: firstValue.source ?? firstSource?.catalogName ?? '',
    verificationStatus: profileSystem.verificationStatus ?? 'draft',
    sourceManufacturer: firstSource?.manufacturer ?? profileSystem.brand,
    sourceCatalogName: firstSource?.catalogName ?? '',
    sourcePublicationDate: firstSource?.publicationDate ?? '',
    sourcePageNumber: firstSource?.pageNumber ?? '',
    sourcePdfUrl: firstSource?.pdfUrl ?? '',
    sourceOfficialWebsite: firstSource?.officialWebsite ?? '',
    profileCatalog: profileSystem.profileCatalog ?? [],
    cuttingRules: profileSystem.cuttingRules ?? [],
    note: firstValue.note ?? firstSource?.note ?? '',
    markVerified: profileSystem.status === 'VERIFIED',
  };
}

function optionalTechnicalValueToString(value: TechnicalValue | undefined): string {
  return value ? String(value.value) : '';
}

function optionalTrim(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function parseOptionalDecimal(value: string): number | null | undefined {
  if (!value.trim()) {
    return undefined;
  }

  return parseDecimal(value);
}

function parseDraftDecimal(value: string): number | null {
  if (!value.trim()) {
    return 0;
  }

  return parseDecimal(value);
}

function isNegativeOptional(value: number | undefined): boolean {
  return value !== undefined && value < 0;
}

function createTechnicalValue(
  value: number,
  unit: TechnicalValueUnit,
  status: TechnicalValueStatus,
  source: string,
  note: string,
  verifiedAt: string,
): TechnicalValue {
  return {
    value,
    unit,
    status,
    ...(source ? { source } : {}),
    ...(note ? { note } : {}),
    ...(status === 'VERIFIED' ? { verifiedAt } : {}),
  };
}

function isNonNegativeNumber(value: string): boolean {
  const parsed = parseDecimal(value);
  return parsed !== null && parsed >= 0;
}
