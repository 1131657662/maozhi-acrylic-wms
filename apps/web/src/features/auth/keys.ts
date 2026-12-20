import { createQueryKeys } from '@lukemorales/query-key-factory';
import { sessionSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { isSessionMissingError } from './session-error';
export const authKeys = createQueryKeys('auth', {
  session: {
    queryKey: null,
    queryFn: async () => {
      try {
        return await request('/auth/me', sessionSchema);
      } catch (error) {
        if (isSessionMissingError(error)) return null;
        throw error;
      }
    },
  },
});
