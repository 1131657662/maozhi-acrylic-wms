import { OWNER_CAPABILITY_SEARCH_RESULTS_MAX, type LineMeasureMode } from '@wms/contracts';

export const MAX_SEARCH_RESULT_FIELDS = OWNER_CAPABILITY_SEARCH_RESULTS_MAX;

export const measureModeOptions: { label: string; value: LineMeasureMode }[] = [
  { label: '按包/吨', value: 'package_tonne' },
  { label: '按件重', value: 'piece_weight' },
];

export function measureModeLabel(mode: LineMeasureMode | null | undefined): string {
  if (!mode) return '不预选';
  return mode === 'piece_weight' ? '按件重' : '按包/吨';
}

/** 货主当前能力中被允许的计量方式；无能力版本时保持两项都允许。 */
export function allowedMeasureModes(allowed?: readonly LineMeasureMode[]): LineMeasureMode[] {
  return allowed?.length ? [...allowed] : ['package_tonne', 'piece_weight'];
}
