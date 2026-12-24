import type { FailedText } from '@/i18n/failed';
import type { Dictionary } from '@/i18n/types';

/** The part of the dictionary the calculator needs in the browser. */
export type Ui = Pick<
  Dictionary,
  'form' | 'progress' | 'errors' | 'results' | 'fit' | 'planner' | 'list' | 'actions' | 'csv' | 'units' | 'plurals'
> & {
  /** Shown when the results code can't load. */
  failed: FailedText;
};
