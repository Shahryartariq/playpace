'use client';

import { useParams } from 'next/navigation';
import { ErrorScreen } from '@/components/ErrorScreen';
import { defaultLocale, isLocale } from '@/i18n/config';
import { failed } from '@/i18n/failed';

/** A page broke. The header, footer and language stay, because they belong to the layout. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const { locale } = useParams<{ locale: string }>();
  return <ErrorScreen error={error} retry={() => retry()} text={failed[isLocale(locale) ? locale : defaultLocale]} />;
}
