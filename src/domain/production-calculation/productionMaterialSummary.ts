import { AccessoryBomRow } from './accessoryCalculation';
import { GlassBomRow } from './glazingCalculation';
import { ReinforcementBomRow } from './reinforcementCalculation';
import { CalculatedCutResult, FrameCutPiece, ProductionProfileType } from './types';

export type ProductionMaterialProfileRow = {
  profileId?: string | null | undefined;
  stockCode?: string | undefined;
  profileType: ProductionProfileType | string;
  cutLengthMm: number;
  quantity: number;
  angleStartDeg?: number | null | undefined;
  angleEndDeg?: number | null | undefined;
  sourceIds: string[];
};

export type ProductionMaterialGlassRow = GlassBomRow;

export type ProductionMaterialReinforcementRow = ReinforcementBomRow;

export type ProductionMaterialAccessoryRow = AccessoryBomRow;

export type ProductionMaterialSummary = {
  profileRows: ProductionMaterialProfileRow[];
  glassRows: ProductionMaterialGlassRow[];
  reinforcementRows: ProductionMaterialReinforcementRow[];
  accessoryRows: ProductionMaterialAccessoryRow[];
  warnings: string[];
  blockers: string[];
};

export function buildProductionMaterialSummary({
  frameCuts = [],
  cutResults = [],
  extraProfileRows = [],
  glassRows = [],
  reinforcementRows = [],
  accessoryRows = [],
  warnings = [],
  blockers = [],
}: {
  frameCuts?: FrameCutPiece[] | undefined;
  cutResults?: CalculatedCutResult[] | undefined;
  extraProfileRows?: ProductionMaterialProfileRow[] | undefined;
  glassRows?: GlassBomRow[] | undefined;
  reinforcementRows?: ReinforcementBomRow[] | undefined;
  accessoryRows?: AccessoryBomRow[] | undefined;
  warnings?: string[] | undefined;
  blockers?: string[] | undefined;
}): ProductionMaterialSummary {
  return {
    profileRows: aggregateProfileRows(
      [
        ...(frameCuts.length > 0 ? frameCuts.map(profileRowFromFrameCut) : cutResults.flatMap(profileRowsFromCutResult)),
        ...extraProfileRows,
      ],
    ),
    glassRows: [...glassRows],
    reinforcementRows: [...reinforcementRows],
    accessoryRows: [...accessoryRows],
    warnings: [...warnings],
    blockers: [...blockers],
  };
}

function profileRowFromFrameCut(piece: FrameCutPiece): ProductionMaterialProfileRow {
  const readyCut = piece.cutResult?.status === 'SUCCESS' ? piece.cutResult : null;
  const pieceLabel = piece.calculationTrace.find((item) => item.label === 'Parca')?.value;
  return {
    profileId: readyCut?.profileId ?? piece.cutResult?.profileId,
    stockCode: piece.profileCode,
    profileType: readyCut?.profileType ?? piece.cutResult?.profileType ?? 'CASE',
    cutLengthMm: readyCut?.finalCutLengthMm ?? piece.cutLengthMm,
    quantity: piece.quantity,
    angleStartDeg: piece.angleStartDeg,
    angleEndDeg: piece.angleEndDeg,
    sourceIds: [typeof pieceLabel === 'string' ? pieceLabel : piece.component],
  };
}

function profileRowsFromCutResult(result: CalculatedCutResult): ProductionMaterialProfileRow[] {
  if (result.status !== 'SUCCESS') {
    return [];
  }

  return [{
    profileId: result.profileId,
    stockCode: result.profileId ?? undefined,
    profileType: result.profileType,
    cutLengthMm: result.finalCutLengthMm,
    quantity: 1,
    angleStartDeg: result.horizontalCutAngleDeg,
    angleEndDeg: result.verticalCutAngleDeg,
    sourceIds: [result.snapshot.ruleId],
  }];
}

function aggregateProfileRows(rows: ProductionMaterialProfileRow[]): ProductionMaterialProfileRow[] {
  const map = new Map<string, ProductionMaterialProfileRow>();

  rows.forEach((row) => {
    const key = [
      row.profileId ?? '',
      row.stockCode ?? '',
      row.profileType,
      row.cutLengthMm,
      row.angleStartDeg ?? '',
      row.angleEndDeg ?? '',
    ].join('|');
    const existing = map.get(key);

    if (existing) {
      existing.quantity += row.quantity;
      row.sourceIds.forEach((sourceId) => {
        if (!existing.sourceIds.includes(sourceId)) {
          existing.sourceIds.push(sourceId);
        }
      });
      return;
    }

    map.set(key, { ...row, sourceIds: [...row.sourceIds] });
  });

  return [...map.values()];
}
