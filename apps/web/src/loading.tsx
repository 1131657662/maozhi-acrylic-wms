import { RouteSkeleton } from './components/loading/route-skeleton';
import { routeKind } from './components/loading/route-kind';

/**
 * Umi renders `src/loading.tsx` as the Suspense fallback of every lazy route.
 * The ProLayout header and sider keep their place; only this content area shows a page skeleton.
 */
export default function Loading() {
  return <RouteSkeleton kind={routeKind(window.location.pathname)} />;
}
