import { listFields, LIST_COLUMN_WIDTH, type ExportKind } from '@wms/contracts';
import type { ColumnStates } from '../../components/BusinessList/column-settings';

// Only business fields and wire-compatible widths belong in a preference request.
export function serverColumns(kind: ExportKind, columns: ColumnStates): ColumnStates {
  const result: ColumnStates = {};
  for (const { key } of listFields[kind]) {
    const settings = columns[key];
    if (!settings) continue;
    const { width, ...rest } = settings;
    result[key] = width !== undefined && width < LIST_COLUMN_WIDTH.min ? rest : settings;
  }
  return result;
}

export function restoreColumns(kind: ExportKind, cached: ColumnStates, received: ColumnStates): ColumnStates {
  const result = { ...received };
  const fields = new Set(listFields[kind].map(({ key }) => key));
  for (const [key, settings] of Object.entries(cached)) {
    if (!fields.has(key)) result[key] = settings;
    else if (
      result[key] && result[key].width === undefined &&
      settings.width !== undefined && settings.width < LIST_COLUMN_WIDTH.min
    ) {
      result[key] = { ...result[key], width: settings.width };
    }
  }
  return result;
}
