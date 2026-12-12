import type { Workbench } from '@wms/contracts';

/**
 * P13-2：删除「今天先处理」摘要条（WORKBENCH_SPEC §P13.5，取代 P7-1 第 3 条）。
 * 「全 0」语义并入单据队列空态；此导出仅为保持 page.tsx 编译，P13-4 移除引用后删除本文件。
 */
export function TodayFirst(_props: { block: Workbench['pending'] }) {
  return null;
}
