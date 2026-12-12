interface InitialAnalysisRequest {
  started: number;
  query: string;
  result: Promise<{ response: Response } | { error: string }>;
}
declare global {
  interface Window {
    __wmsAnalysisRequest?: InitialAnalysisRequest;
    __wmsAnalysisSettled?: Promise<void>;
  }
}

// Umi injects this function verbatim into the HTML head. With no timeout it only exposes the pure parser.
export function startAnalysisRequest(timeoutMs?: number) {
  const { resolveQuery } = {
    resolveQuery(searchText: string, today: string, maxDays = 367): string | null {
      const search = new URLSearchParams(searchText),
        fromValues = search.getAll('fromDay'),
        toValues = search.getAll('toDay'),
        presetValues = search.getAll('preset'),
        basisValues = search.getAll('basis'),
        ownerValues = search.getAll('owner');
      if (fromValues.length > 1 || toValues.length > 1 || presetValues.length > 1 || basisValues.length > 1)
        return null;
      if (basisValues.some((basis) => basis !== 'posted' && basis !== 'restated')) return null;

      let fromDay = fromValues[0],
        toDay = toValues[0];
      if (fromDay === undefined && toDay === undefined) {
        const preset = presetValues[0];
        if (preset && preset !== 'currentMonth') {
          const todayDate = new Date(`${today}T00:00:00Z`),
            year = todayDate.getUTCFullYear(),
            month = todayDate.getUTCMonth();
          if (preset === 'previousMonth') {
            const end = new Date(Date.UTC(year, month, 0));
            fromDay = `${end.toISOString().slice(0, 7)}-01`;
            toDay = end.toISOString().slice(0, 10);
          } else if (preset === 'currentYear') {
            fromDay = `${year}-01-01`;
            toDay = today;
          } else if (preset === 'previousYear') {
            fromDay = `${year - 1}-01-01`;
            toDay = `${year - 1}-12-31`;
          } else return null;
        } else if (presetValues.length && preset !== 'currentMonth') return null;
        else {
          fromDay = `${today.slice(0, 7)}-01`;
          toDay = today;
        }
      }
      if (fromDay === undefined || toDay === undefined) return null;

      const fromDate = new Date(`${fromDay}T00:00:00Z`),
        toDate = new Date(`${toDay}T00:00:00Z`),
        dayCount = (toDate.getTime() - fromDate.getTime()) / 86_400_000 + 1;
      if (
        !Number.isFinite(dayCount) ||
        fromDate.toISOString().slice(0, 10) !== fromDay ||
        toDate.toISOString().slice(0, 10) !== toDay ||
        fromDay > toDay ||
        toDay > today ||
        dayCount > maxDays
      )
        return null;

      const owners = [
        ...new Set(
          ownerValues
            .flatMap((value) => value.split(','))
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ].sort();
      if (ownerValues.length && !owners.length) return null;
      if (owners.some((owner) => owner.length > 80) || owners.length > 100) return null;
      const query = new URLSearchParams({
        fromDay,
        toDay,
        basis: basisValues[0] === 'restated' ? 'restated' : 'posted',
      });
      if (owners.length) query.set('owner', owners.join(','));
      return query.toString();
    },
  };

  if (timeoutMs === undefined || window.location.pathname !== '/dashboard') return resolveQuery;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
    query = resolveQuery(window.location.search, today);
  if (!query) return resolveQuery;
  window.__wmsAnalysisRequest = {
    started: Date.now(),
    query,
    result: fetch('/api/v1/web/analysis?' + query, {
      credentials: 'include',
      signal: AbortSignal.timeout(timeoutMs),
    }).then(
      (response) => ({ response }),
      (error: unknown) => ({ error: error instanceof Error ? error.name : 'NetworkError' }),
    ),
  };
  window.__wmsAnalysisSettled = window.__wmsAnalysisRequest.result.then(() => undefined);
  return resolveQuery;
}

export const analysisSearchQuery = startAnalysisRequest();
