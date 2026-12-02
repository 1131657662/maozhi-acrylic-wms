import { useQuery } from '@tanstack/react-query';
import { workListKeys } from './keys';

/** 读取当前作业清单（最新作业次）。刷新或重开页面都以服务端清单为准，已替换项不会复活。 */
export function useWorkList(orderId: string) {
  return useQuery(workListKeys.detail(orderId));
}
