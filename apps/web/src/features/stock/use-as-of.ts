import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { asOfKeys, type AsOfModelOptionsInput, type AsOfParams, type AsOfPreviewInput } from './as-of-keys';

/** 截止库存只读查询；切换条件时保留上一份结果，避免表格闪空。 */
export function useStockAsOf(params: AsOfParams, enabled = true) {
  return useQuery({
    ...asOfKeys.view(params),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });
}

/**
 * 导出前统一预览：返回文件名、行数、货主数与同一版本令牌。
 * 不使用旧结果占位——令牌与当前条件必须同源，否则下载会被判失效。
 */
export function useAsOfPreview(input: AsOfPreviewInput, enabled = true) {
  return useQuery({ ...asOfKeys.preview(input), enabled, staleTime: 0, retry: false });
}

/** P19：截止型号候选（按当前日期/货主/仓库/层/口径联动）；不占位旧候选，避免把上一范围商品误选进来。 */
export function useAsOfModelOptions(input: AsOfModelOptionsInput, enabled = true) {
  return useQuery({ ...asOfKeys.modelOptions(input), enabled, staleTime: 0, retry: false });
}
