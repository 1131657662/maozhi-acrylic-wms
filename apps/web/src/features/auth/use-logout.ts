import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '../../api/client';
import { isSessionMissingError } from './session-error';

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await request('/me/logout', z.null(), { method: 'POST' });
      } catch (error) {
        if (!isSessionMissingError(error)) throw error;
      }
    },
    onSuccess: () => {
      client.clear();
      window.location.assign('/user/login');
    },
  });
}
