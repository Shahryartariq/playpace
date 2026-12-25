'use client';

import { useEffect } from 'react';

/** Google Analytics, without the lists people look up. Rendered only when GA_MEASUREMENT_ID is set. */
export function Analytics({ id }: { id: string }) {
  useEffect(() => {
    // Loaded after the page, so it never delays it. If it can't load, the visit just isn't counted.
    import('@/lib/analytics').then((m) => m.startAnalytics(id)).catch(() => {});
  }, [id]);
  return null;
}
