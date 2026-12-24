'use client';

import { useEffect } from 'react';
import { startAnalytics } from '@/lib/analytics';

/** Google Analytics, without the lists people look up. Rendered only when GA_MEASUREMENT_ID is set. */
export function Analytics({ id }: { id: string }) {
  useEffect(() => startAnalytics(id), [id]);
  return null;
}
