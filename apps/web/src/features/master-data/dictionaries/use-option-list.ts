import { useQuery } from '@tanstack/react-query';
import { masterOptionKeys, type MasterOptionListQuery } from './queries';

export function useMasterOptionList(query: Partial<MasterOptionListQuery>) {
  return useQuery({ ...masterOptionKeys.list(query), retry: false });
}
