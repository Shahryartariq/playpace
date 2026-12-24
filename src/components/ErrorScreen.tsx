'use client';

import { useEffect } from 'react';
import type { FailedText } from '@/i18n/failed';

/** Shown in place of a page that broke while rendering. */
export function ErrorScreen({ error, text, retry }: { error: unknown; text: FailedText; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main id="main" className="container not-found">
      <h1 className="hero__title">{text.h1}</h1>
      <p className="hero__lead" role="alert">
        {text.text}
      </p>
      <p>
        <button type="button" className="button button--primary" onClick={retry}>
          {text.retry}
        </button>
      </p>
    </main>
  );
}
