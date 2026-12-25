'use client';

import './globals.css';
import { usePathname } from 'next/navigation';
import { ErrorScreen } from '@/components/ErrorScreen';
import { localeInfo, splitLocale } from '@/i18n/config';
import { failed } from '@/i18n/failed';

/** The layout itself broke, so this page brings its own document. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const { locale } = splitLocale(usePathname() ?? '/');
  return (
    <html lang={localeInfo[locale].tag} dir={localeInfo[locale].dir}>
      <head>
        <title>{`${failed[locale].h1} | Playpace`}</title>
      </head>
      <body>
        <ErrorScreen error={error} retry={() => retry()} text={failed[locale]} />
      </body>
    </html>
  );
}
