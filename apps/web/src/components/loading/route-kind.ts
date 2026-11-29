export type PageKind = 'list' | 'detail' | 'form' | 'dashboard' | 'login';

/**
 * Picks a skeleton shape from the incoming URL while its route chunk is still loading.
 * It only distinguishes list / detail / form / dashboard / login, never business rules.
 */
export function routeKind(pathname: string): PageKind {
  if (pathname === '/user/login') return 'login';
  if (pathname === '/' || pathname === '/dashboard') return 'dashboard';
  const [head, second, third] = pathname.split('/').filter(Boolean);
  if (head === 'inbound') return second === 'new' ? 'form' : second ? 'detail' : 'list';
  if (head === 'outbound') return second === 'new' || third === 'edit' ? 'form' : second ? 'detail' : 'list';
  if (head === 'stocktakes') return second === 'new' ? 'form' : second ? 'detail' : 'list';
  return 'list';
}
