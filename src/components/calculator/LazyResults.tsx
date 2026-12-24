'use client';

import { memo, useEffect, useState, type ComponentType } from 'react';
import type { ResultsProps } from './Results';

/** The results panels are only needed after a lookup, so their code loads then. */
const load = () => import('./Results');

/** Starts loading the results code early. A failure is dealt with when the results are shown. */
export function preloadResults(): void {
  load().catch(() => {});
}

let loaded: ComponentType<ResultsProps> | null = null;

/**
 * Shows the results once their code has arrived. If it can't load (offline, or a new version of the
 * site was published meanwhile), only this part says so and can be tried again; the form stays usable.
 */
export function LazyResults(props: ResultsProps) {
  const [Results, setResults] = useState<ComponentType<ResultsProps> | null>(() => loaded);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (loaded) return;
    let live = true;
    load().then(
      (m) => {
        // Memoised, so typing in the links box doesn't redraw a long list.
        const component = (loaded ??= memo(m.Results));
        if (live) setResults(() => component);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  if (Results) return <Results {...props} />;
  if (!failed) return null;
  const t = props.ui.failed;
  return (
    <div className="panel results-failed" role="alert">
      <p>{t.text}</p>
      <button
        type="button"
        className="button button--secondary"
        onClick={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      >
        {t.retry}
      </button>
    </div>
  );
}
