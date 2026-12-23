import { tonnes } from '@wms/contracts';

export interface LayerEventRow {
  inventoryLayer: 'aggregate' | 'bucket';
  packagesDelta: number;
  weightDeltaGrams: number;
  piecesDelta: number | null;
  pieceWeightGrams: number | null;
  piecesBefore: number | null;
  piecesAfter: number | null;
}

export function layerLabel(row: Pick<LayerEventRow, 'inventoryLayer'>): string {
  return row.inventoryLayer === 'bucket' ? '按件重登记' : '按包数和吨数登记';
}

export function layerDelta(row: LayerEventRow): { packages: string; weight: string; unit: '包' | '件' } {
  if (row.inventoryLayer === 'bucket') {
    const pieces = row.piecesDelta ?? 0;
    return {
      packages: String(pieces),
      weight: tonnes(pieces * (row.pieceWeightGrams ?? 0)),
      unit: '件',
    };
  }
  return { packages: String(row.packagesDelta), weight: tonnes(row.weightDeltaGrams), unit: '包' };
}

export function layerBefore(row: LayerEventRow): string | null {
  if (row.inventoryLayer === 'bucket')
    return row.piecesBefore === null ? null : `${row.piecesBefore} 件 / ${tonnes(row.piecesBefore * (row.pieceWeightGrams ?? 0))} 吨`;
  return null;
}

export function layerAfter(row: LayerEventRow): string | null {
  if (row.inventoryLayer === 'bucket')
    return row.piecesAfter === null ? null : `${row.piecesAfter} 件 / ${tonnes(row.piecesAfter * (row.pieceWeightGrams ?? 0))} 吨`;
  return null;
}
