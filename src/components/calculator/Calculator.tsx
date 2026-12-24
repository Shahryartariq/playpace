'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  clampSpeed,
  combine,
  computeTotals,
  normalizeSelection,
  SPEED_PRESETS,
  type Mode,
  type Selection,
} from '@/lib/calc';
import type { Example } from '@/lib/examples';
import { fill } from '@/lib/format';
import { readShareQuery, shareQuery, sourceToLink, type ShareState } from '@/lib/share';
import { historyStore, watchedStore, type HistoryEntry } from '@/lib/storage';
import { estimateSeconds } from '@/lib/youtube/client';
import { MAX_SOURCES, parseInput, sourceToken } from '@/lib/youtube/parse-input';
import type { ErrorCode, ListData, Source, StreamEvent } from '@/lib/youtube/types';
import { LazyResults, preloadResults } from './LazyResults';
import type { Ui } from './types';
import { useFormat } from './useFormat';

interface Props {
  ui: Ui;
  tag: string;
  examples: Example[];
}

interface FormProps extends Props {
  /** Calculation encoded in the page address (?q=…). */
  initial: ShareState | null;
  /** Puts a finished calculation in the page address. */
  onAddress: (query: string) => void;
}

type Status = 'idle' | 'loading' | 'done' | 'error';

/** Where "From video N" came from, when the person didn't type it. */
type StartOrigin = 'link' | 'row' | null;

interface Progress {
  list: number;
  lists: number;
  title: string;
  loaded: number;
  total: number;
  estimate: number;
}

class CalcError extends Error {
  constructor(public code: ErrorCode | 'network') {
    super(code);
  }
}

/** Reads one list from /api/playlist, reporting progress as the stream arrives. */
async function streamList(
  source: Source,
  signal: AbortSignal,
  onEvent: (event: StreamEvent) => void,
): Promise<ListData> {
  let res: Response;
  try {
    res = await fetch(`/api/playlist?src=${encodeURIComponent(sourceToken(source))}`, { signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new CalcError('network');
  }
  if (!res.body) throw new CalcError('network');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line) continue;
        const event = JSON.parse(line) as StreamEvent;
        if (event.type === 'error') throw new CalcError(event.code);
        if (event.type === 'done') return event.data;
        onEvent(event);
      }
      if (done) break;
    }
  } catch (err) {
    if (err instanceof CalcError || (err as Error).name === 'AbortError') throw err;
    throw new CalcError('network');
  }
  throw new CalcError('network');
}

const DEFAULT_SPEED = 1;

const isPresetSpeed = (speed: number) => (SPEED_PRESETS as readonly number[]).includes(speed);

const sameSources = (a: Source[], b: Source[]) => a.map(sourceToken).join() === b.map(sourceToken).join();

/** The address's query in one spelling, so "q=p:X" and "q=p%3AX" compare as equal. */
const currentQuery = () => new URLSearchParams(window.location.search).toString();

/**
 * Keeps the calculator and the page address in step. The form writes each result into the address;
 * when the address changes for any other reason (Back, the logo, a link), a new form opens for it.
 */
export function Calculator(props: Props) {
  const params = useSearchParams();
  const [session, setSession] = useState(() => ({ id: 0, query: params.toString() }));
  /** The query this calculator last put in the address, or was opened with. */
  const known = useRef(session.query);

  useEffect(() => {
    const query = currentQuery();
    if (query === known.current) return;
    known.current = query;
    setSession((s) => ({ id: s.id + 1, query }));
  }, [params]);

  const onAddress = useCallback((query: string) => {
    if (query === currentQuery()) return;
    known.current = query;
    // Not history.state: Next ignores changes that carry its own state, and useSearchParams would go stale.
    window.history.replaceState(null, '', `${window.location.pathname}?${query}${window.location.hash}`);
  }, []);

  const initial = useMemo(() => readShareQuery(new URLSearchParams(session.query)), [session.query]);
  return <CalculatorForm key={session.id} {...props} initial={initial} onAddress={onAddress} />;
}

function CalculatorForm({ ui, tag, examples, initial, onAddress }: FormProps) {
  const f = useFormat(ui, tag);
  const [input, setInput] = useState(() => initial?.sources.map(sourceToLink).join('\n') ?? '');
  const [mode, setMode] = useState<Mode>(initial?.selection.mode ?? 'all');
  const [from, setFrom] = useState(String(initial?.selection.from ?? 1));
  const [to, setTo] = useState(initial?.selection.to ? String(initial.selection.to) : '');
  const [speed, setSpeed] = useState<number>(initial?.speed ?? DEFAULT_SPEED);
  const [customSpeed, setCustomSpeed] = useState(() =>
    initial && !isPresetSpeed(initial.speed) ? String(initial.speed) : '',
  );
  const [status, setStatus] = useState<Status>(initial ? 'loading' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [lists, setLists] = useState<ListData[]>([]);
  const [sources, setSources] = useState<Source[]>([]);

  /** Counts finished lookups; the results move into view each time it changes. */
  const [run, setRun] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const startOrigin = useRef<StartOrigin>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const watchedIds = useSyncExternalStore(watchedStore.subscribe, watchedStore.read, watchedStore.server);
  const watched = useMemo(() => new Set(watchedIds), [watchedIds]);
  const history = useSyncExternalStore(historyStore.subscribe, historyStore.read, historyStore.server);

  const items = useMemo(() => combine(lists), [lists]);
  const selection: Selection = useMemo(
    () =>
      normalizeSelection(
        { mode, from: Number.parseInt(from, 10) || 1, to: Number.parseInt(to, 10) || items.length },
        items.length,
      ),
    [mode, from, to, items.length],
  );

  const errorMessage = useCallback(
    (code: ErrorCode | 'network'): string => (code === 'network' ? ui.errors.network : ui.errors[code]),
    [ui.errors],
  );

  const calculate = useCallback(
    async (text: string, scope: 'keep' | 'whole' | 'shared' = 'keep') => {
      // A new request replaces whatever is running, including when the new input turns out to be invalid.
      abortRef.current?.abort();
      const parsed = parseInput(text);
      const pending: string[] = [];
      if (!text.trim()) {
        setStatus('error');
        setError(ui.errors.empty);
        return;
      }
      if (!parsed.sources.length) {
        const reason = parsed.rejected[0]?.reason;
        setStatus('error');
        setError(reason && reason !== 'unknown' ? ui.errors[reason] : ui.errors.noValid);
        return;
      }
      preloadResults();
      for (const r of parsed.rejected) {
        pending.push(r.reason === 'unknown' ? fill(ui.errors.unknown, { text: r.text }) : ui.errors[r.reason]);
      }
      if (parsed.dropped) pending.push(fill(ui.errors.tooMany, { n: f.int(MAX_SOURCES) }));
      // The start position to switch to once the lookup succeeds; a failed one leaves the last result alone.
      let startAt: number | null = null;
      if (scope === 'keep' && parsed.startIndex) {
        startAt = parsed.startIndex;
        pending.push(fill(ui.form.startIndexNote, { n: f.int(startAt) }));
      }
      // A start taken from a link or from "Start here" belongs to that list: don't carry it over to another.
      const stale =
        startOrigin.current === 'link' || (startOrigin.current === 'row' && !sameSources(parsed.sources, sources));
      const whole = scope === 'whole' || (scope === 'keep' && stale);

      const controller = new AbortController();
      abortRef.current = controller;
      setStatus('loading');
      setError(null);
      setNotices([]);
      setProgress({ list: 1, lists: parsed.sources.length, title: '', loaded: 0, total: 0, estimate: 0 });

      const loaded: ListData[] = [];
      const loadedSources: Source[] = [];
      for (const [i, source] of parsed.sources.entries()) {
        try {
          const data = await streamList(source, controller.signal, (event) => {
            if (event.type === 'meta') {
              setProgress({
                list: i + 1,
                lists: parsed.sources.length,
                title: event.meta.title,
                loaded: 0,
                total: event.meta.itemCount,
                estimate: event.cached ? 0 : estimateSeconds(event.meta.itemCount),
              });
            } else if (event.type === 'progress') {
              setProgress((p) => (p ? { ...p, loaded: event.loaded, total: event.total } : p));
            }
          });
          loaded.push(data);
          loadedSources.push(source);
        } catch (err) {
          if ((err as Error).name === 'AbortError') return;
          const code = err instanceof CalcError ? err.code : 'network';
          if (parsed.sources.length === 1) {
            setStatus('error');
            setError(errorMessage(code));
            setProgress(null);
            return;
          }
          pending.push(`${fill(ui.errors.partial, { title: sourceToLink(source) })} ${errorMessage(code)}`);
        }
      }
      if (controller.signal.aborted) return;
      setProgress(null);
      if (!loaded.length) {
        setStatus('error');
        setError(pending.at(-1) ?? ui.errors.upstream);
        return;
      }

      if (startAt) {
        setMode('from');
        setFrom(String(startAt));
        startOrigin.current = 'link';
      } else if (whole) {
        setMode('all');
        setFrom('1');
        setTo('');
        startOrigin.current = null;
      }
      setLists(loaded);
      setSources(loadedSources);
      setNotices([...new Set(pending)]);
      setStatus('done');
      setRun((n) => n + 1);

      const seconds = loaded.reduce((sum, l) => sum + l.videos.reduce((s, v) => s + (v.s ? 0 : v.d), 0), 0);
      const entry: HistoryEntry = {
        q: loadedSources.map(sourceToken).join(','),
        title: loaded.map((l) => l.meta.title).join(' + '),
        seconds,
        count: loaded.reduce((sum, l) => sum + l.videos.length, 0),
        at: Date.now(),
      };
      historyStore.write([entry, ...historyStore.read().filter((h) => h.q !== entry.q)].slice(0, 8));
    },
    [errorMessage, f, sources, ui],
  );

  // Open a shared link (?q=…): start the calculation the form was already filled in for.
  // Runs once per form; in development StrictMode mounts twice, and the cleanup cancels the first.
  const openShared = useEffectEvent(() => {
    if (initial) void calculate(initial.sources.map(sourceToLink).join('\n'), 'shared');
  });
  useEffect(() => {
    const start = setTimeout(() => openShared(), 0);
    return () => {
      clearTimeout(start);
      abortRef.current?.abort();
    };
  }, []);

  // Browsers without CSS field-sizing (Firefox, Safari) don't grow the box as links are added; do it here.
  useEffect(() => {
    const el = inputRef.current;
    if (!el || (typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content'))) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 3, 260)}px`;
  }, [input]);

  const query = useMemo(
    () => (sources.length ? shareQuery({ sources, selection, speed }) : ''),
    [sources, selection, speed],
  );

  // Keep the address bar in step with the result, so refresh, Back and bookmarks reopen it.
  // (Malwarebytes Browser Guard's block was caused by SVG <title> tooltips, fixed in PR #4, not by this.)
  const loading = status === 'loading';
  useEffect(() => {
    if (!loading && query) onAddress(query);
  }, [loading, onAddress, query]);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void calculate(input);
  };

  const cancel = () => {
    abortRef.current?.abort();
    setStatus(lists.length ? 'done' : 'idle');
    setProgress(null);
  };

  /** Sets the speed and shows it in the form: as a selected chip, or in the custom box when it isn't one of them. */
  const pickSpeed = useCallback((value: number) => {
    const next = clampSpeed(value);
    setSpeed(next);
    setCustomSpeed(isPresetSpeed(next) ? '' : String(next));
  }, []);

  const onCustomSpeed = (value: string) => {
    setCustomSpeed(value);
    const n = Number.parseFloat(value.replace(',', '.'));
    if (Number.isFinite(n) && n > 0) setSpeed(clampSpeed(n));
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setInput((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
    } catch {
      // Clipboard permission refused: the person can still paste with the keyboard.
    }
    inputRef.current?.focus();
  };

  const runExample = (link: string) => {
    setInput(link);
    void calculate(link, 'whole');
  };

  const runHistory = (entry: HistoryEntry) => {
    const state = readShareQuery(new URLSearchParams({ q: entry.q }));
    if (!state) return;
    const text = state.sources.map(sourceToLink).join('\n');
    setInput(text);
    void calculate(text, 'whole');
  };

  const startedAt = selection.mode === 'from' ? selection.from : null;
  const startHere = useCallback(
    (n: number) => {
      // Pressing it again on the same video goes back to the whole list.
      const undo = startedAt === n;
      startOrigin.current = undo ? null : 'row';
      setMode(undo ? 'all' : 'from');
      setFrom(undo ? '1' : String(n));
    },
    [startedAt],
  );

  const totals = useMemo(() => computeTotals(items, selection, watched), [items, selection, watched]);
  const isPreset = isPresetSpeed(speed) && !customSpeed;
  const exampleLabel = { course: ui.form.exampleCourse, music: ui.form.exampleMusic, channel: ui.form.exampleChannel };
  const progressPct = progress && progress.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0;

  return (
    <div className="calculator" id="calculator">
      <form className="panel calc-form" onSubmit={onSubmit} noValidate aria-busy={loading}>
        <div className="field">
          <div className="field__head">
            <label htmlFor="links" className="field__label">
              {ui.form.label}
            </label>
            <div className="field__tools">
              <button type="button" className="text-button" onClick={paste}>
                {ui.form.paste}
              </button>
              {input ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setInput('');
                    inputRef.current?.focus();
                  }}
                >
                  {ui.form.clear}
                </button>
              ) : null}
            </div>
          </div>
          <textarea
            id="links"
            ref={inputRef}
            className="links-input"
            name="links"
            rows={1}
            dir="ltr"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            inputMode="url"
            placeholder={ui.form.placeholder}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void calculate(input);
              }
            }}
            aria-describedby={status === 'error' ? 'links-error links-help' : 'links-help'}
            aria-invalid={status === 'error' ? true : undefined}
          />
          <p id="links-help" className="field__help">
            {ui.form.help}
          </p>
          <p className="examples">
            <span>{ui.form.examples}</span>{' '}
            {examples.map((ex) => (
              <button key={ex.key} type="button" className="chip chip--quiet" onClick={() => runExample(ex.link)}>
                {exampleLabel[ex.key]}
              </button>
            ))}
          </p>
        </div>

        <div className="calc-form__options">
          <fieldset className="field">
            <legend className="field__label">{ui.form.mode}</legend>
            <div className="segmented" role="radiogroup" aria-label={ui.form.mode}>
              {(
                [
                  ['all', ui.form.modeAll],
                  ['range', ui.form.modeRange],
                  ['from', ui.form.modeFrom],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="segmented__option">
                  <input
                    type="radio"
                    name="mode"
                    value={value}
                    checked={mode === value}
                    onChange={() => {
                      startOrigin.current = null;
                      setMode(value);
                    }}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {mode !== 'all' ? (
              <div className="range-inputs">
                <label>
                  <span>{mode === 'range' ? ui.form.rangeFrom : ui.form.fromLabel}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={from}
                    onChange={(e) => {
                      startOrigin.current = null;
                      setFrom(e.target.value);
                    }}
                    className="number-input"
                  />
                </label>
                {mode === 'range' ? (
                  <label>
                    <span>{ui.form.rangeTo}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={to}
                      placeholder={items.length ? String(items.length) : ''}
                      onChange={(e) => setTo(e.target.value)}
                      className="number-input"
                    />
                  </label>
                ) : null}
              </div>
            ) : null}
          </fieldset>

          <fieldset className="field">
            <legend className="field__label">{ui.form.speed}</legend>
            <div className="speed-chips" role="radiogroup" aria-label={ui.form.speed}>
              {SPEED_PRESETS.map((s) => (
                <label key={s} className="chip-radio">
                  <input type="radio" name="speed" checked={isPreset && speed === s} onChange={() => pickSpeed(s)} />
                  <span>{f.speed(s)}</span>
                </label>
              ))}
              <label className="custom-speed">
                <span className="visually-hidden">{ui.form.customSpeed}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0.25}
                  max={16}
                  step={0.05}
                  placeholder={ui.form.customSpeed}
                  value={customSpeed}
                  onChange={(e) => onCustomSpeed(e.target.value)}
                  // An emptied box would leave no speed selected, so show the one in use again.
                  onBlur={() => pickSpeed(speed)}
                  className="number-input"
                  aria-label={ui.form.customSpeed}
                />
                <span className="custom-speed__unit" aria-hidden="true">×</span>
              </label>
            </div>
          </fieldset>
        </div>

        <div className="calc-form__submit">
          <button type="submit" className="button button--primary" disabled={loading}>
            {loading ? ui.form.submitting : ui.form.submit}
          </button>
        </div>

        <p className="visually-hidden" role="status" aria-live="polite">
          {loading && progress?.title ? fill(ui.progress.reading, { title: progress.title }) : ''}
        </p>
        {loading && progress ? (
          <div className="progress">
            <div className="progress__text">
              <span className="progress__title">
                {progress.title ? fill(ui.progress.reading, { title: progress.title }) : ui.form.submitting}
                {progress.lists > 1 ? ` (${fill(ui.progress.listOf, { n: f.int(progress.list), total: f.int(progress.lists) })})` : ''}
              </span>
              {progress.total ? (
                <span className="progress__count">
                  {fill(ui.progress.count, { loaded: f.int(progress.loaded), total: f.int(progress.total) })}
                  {progress.estimate > 2 && progressPct < 100
                    ? `, ${fill(ui.progress.estimate, { seconds: f.int(progress.estimate) })}`
                    : ''}
                </span>
              ) : progress.loaded ? (
                <span className="progress__count">{f.count(ui.plurals.videos, progress.loaded)}</span>
              ) : null}
            </div>
            <progress
              className="progress__bar"
              max={100}
              value={progressPct || undefined}
              aria-label={ui.form.submitting}
            />
            <button type="button" className="text-button" onClick={cancel}>
              {ui.progress.cancel}
            </button>
          </div>
        ) : null}
        <div role="alert" className="calc-form__alert">
          {status === 'error' && error ? (
            <p id="links-error" className="alert alert--error">
              {error}
            </p>
          ) : null}
        </div>

        {history.length && status !== 'loading' ? (
          <div className="recent">
            <h2 className="recent__title">{ui.form.recent}</h2>
            <ul className="recent__list" role="list">
              {history.map((h) => (
                <li key={h.q}>
                  <button type="button" className="chip chip--quiet recent__item" onClick={() => runHistory(h)}>
                    <span className="recent__name" dir="auto">
                      {h.title}
                    </span>
                    <span className="recent__time">{f.dur(h.seconds, false)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="text-button" onClick={() => historyStore.write([])}>
              {ui.form.clearRecent}
            </button>
          </div>
        ) : null}
      </form>

      {!loading && lists.length ? (
        <LazyResults
          ui={ui}
          f={f}
          lists={lists}
          items={items}
          selection={selection}
          totals={totals}
          watched={watched}
          speed={speed}
          notices={notices}
          query={query}
          run={run}
          onSpeed={pickSpeed}
          onStartHere={startHere}
        />
      ) : null}
    </div>
  );
}
