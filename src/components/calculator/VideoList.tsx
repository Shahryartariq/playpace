'use client';

import { memo, useDeferredValue, useMemo, useState } from 'react';
import { atSpeed, inSelection, type Item, type Selection } from '@/lib/calc';
import { fill } from '@/lib/format';
import { watchedStore } from '@/lib/storage';
import type { Ui } from './types';
import type { Fmt } from './useFormat';

interface Props {
  ui: Ui;
  f: Fmt;
  items: Item[];
  selection: Selection;
  watched: ReadonlySet<string>;
  ends: Map<number, number>;
  speed: number;
  onStartHere: (n: number) => void;
}

const PAGE = 100;

type Order = 'list' | 'longest' | 'shortest';

/** Longest or shortest first; videos without a length stay at the end, in list order. */
function sortItems(items: Item[], order: Order): Item[] {
  if (order === 'list') return items;
  const sign = order === 'longest' ? -1 : 1;
  return [...items].sort((a, b) => {
    if (!a.d || !b.d) return a.d ? -1 : b.d ? 1 : a.n - b.n;
    return sign * (a.d - b.d) || a.n - b.n;
  });
}

function statusLabel(item: Item, ui: Ui): string | null {
  switch (item.s) {
    case 'live':
      return ui.list.statusLive;
    case 'private':
      return ui.list.statusPrivate;
    case 'deleted':
      return ui.list.statusDeleted;
    case 'unavailable':
      return ui.list.statusUnavailable;
    default:
      return null;
  }
}

function setWatched(ids: string[], on: boolean) {
  const current = new Set(watchedStore.read());
  for (const id of ids) {
    if (on) current.add(id);
    else current.delete(id);
  }
  watchedStore.write([...current]);
}

interface RowProps {
  ui: Ui;
  f: Fmt;
  item: Item;
  speed: number;
  /** Counted in the total. */
  inside: boolean;
  isWatched: boolean;
  /** Counting starts at this video. */
  isStart: boolean;
  end: number | undefined;
  onStartHere: (n: number) => void;
}

/** One video. Memoised: ticking one off, or typing in the search box, doesn't redraw the others. */
const VideoRow = memo(function VideoRow({ ui, f, item, speed, inside, isWatched, isStart, end, onStartHere }: RowProps) {
  const status = statusLabel(item, ui);
  const titleId = `video-title-${item.n}`;
  const className = ['video-row', !inside && 'is-outside', isWatched && 'is-watched', status && 'is-unavailable']
    .filter(Boolean)
    .join(' ');
  return (
    <li className={className}>
      <label className="video-row__check">
        <input
          type="checkbox"
          checked={isWatched}
          disabled={!!status}
          onChange={(e) => setWatched([item.id], e.target.checked)}
          aria-label={fill(ui.list.markWatched, { title: item.t })}
        />
      </label>
      <span className="video-row__n">{f.int(item.n)}</span>
      {status ? (
        <span className="video-row__thumb video-row__thumb--empty" aria-hidden="true" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail sizes.
        <img
          className="video-row__thumb"
          src={`https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`}
          alt=""
          width={96}
          height={54}
          loading="lazy"
          decoding="async"
        />
      )}
      <span className="video-row__main">
        {status ? (
          <span className="video-row__title" dir="auto">
            {item.t}
          </span>
        ) : (
          <a
            id={titleId}
            className="video-row__title"
            dir="auto"
            href={`https://www.youtube.com/watch?v=${item.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {item.t}
          </a>
        )}
        {item.c || status ? (
          <span className="video-row__meta">
            {status ? <span className="badge">{status}</span> : item.c}
          </span>
        ) : null}
      </span>
      <span className="video-row__len" title={speed !== 1 ? f.dur(item.d) : undefined}>
        {status ? '–' : f.clock(atSpeed(item.d, speed))}
      </span>
      <span className="video-row__end">
        {end !== undefined ? (
          <>
            <span className="visually-hidden">{ui.list.doneBy} </span>
            {f.dur(end, false)}
          </>
        ) : null}
      </span>
      <span className="video-row__action">
        {!status ? (
          <button
            type="button"
            className="text-button"
            aria-pressed={isStart}
            aria-describedby={titleId}
            onClick={() => onStartHere(item.n)}
          >
            {ui.list.startHere}
          </button>
        ) : null}
      </span>
    </li>
  );
});

export function VideoList({ ui, f, items, selection, watched, ends, speed, onStartHere }: Props) {
  const [query, setQuery] = useState('');
  const [hideWatched, setHideWatched] = useState(false);
  const [order, setOrder] = useState<Order>('list');
  const [limit, setLimit] = useState(PAGE);
  const deferredQuery = useDeferredValue(query);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLocaleLowerCase(f.tag);
    return items.filter(
      (i) => (!hideWatched || !watched.has(i.id)) && (!q || i.t.toLocaleLowerCase(f.tag).includes(q) || String(i.n) === q),
    );
  }, [items, deferredQuery, hideWatched, watched, f.tag]);

  const progress = useMemo(() => {
    const ids: string[] = [];
    let seconds = 0;
    let total = 0;
    for (const item of items) {
      if (item.s || !item.d) continue;
      total += item.d;
      if (!watched.has(item.id)) continue;
      ids.push(item.id);
      seconds += item.d;
    }
    return { ids, seconds, total };
  }, [items, watched]);
  const sorted = useMemo(() => sortItems(filtered, order), [filtered, order]);
  const shown = sorted.slice(0, limit);

  return (
    <section className="panel videos" aria-labelledby="videos-heading">
      <div className="videos__head">
        <h3 id="videos-heading" className="panel__title">
          {ui.list.heading} <span className="panel__count">{f.int(items.length)}</span>
        </h3>
        <div className="videos__tools">
          <label className="search">
            <span className="visually-hidden">{ui.list.search}</span>
            <input
              type="search"
              placeholder={ui.list.search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE);
              }}
            />
          </label>
          <label className="sort">
            <span>{ui.list.sortLabel}</span>
            <select
              value={order}
              onChange={(e) => {
                setOrder(e.target.value as Order);
                setLimit(PAGE);
              }}
            >
              <option value="list">{ui.list.sortList}</option>
              <option value="longest">{ui.list.sortLongest}</option>
              <option value="shortest">{ui.list.sortShortest}</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={hideWatched} onChange={(e) => setHideWatched(e.target.checked)} />
            <span>{ui.list.hideWatched}</span>
          </label>
        </div>
      </div>

      {progress.ids.length ? (
        <div className="watched-progress">
          <p>
            {fill(ui.list.watchedProgress, {
              count: f.int(progress.ids.length),
              time: f.dur(progress.seconds, false),
              total: f.dur(progress.total, false),
            })}
          </p>
          <button type="button" className="text-button" onClick={() => setWatched(progress.ids, false)}>
            {ui.list.resetWatched}
          </button>
          <progress max={progress.total || 1} value={progress.seconds} className="watched-progress__bar" aria-hidden="true" />
        </div>
      ) : null}

      {shown.length ? (
        <div className="video-rows__head" aria-hidden="true">
          <span className="video-rows__n">{ui.list.number}</span>
          <span className="video-rows__title">{ui.list.title}</span>
          <span className="video-rows__len">{ui.list.duration}</span>
          <span className="video-rows__end">{ui.list.doneBy}</span>
        </div>
      ) : null}
      {shown.length ? (
        <ol className="video-rows" role="list">
          {shown.map((item) => (
            <VideoRow
              key={`${item.n}-${item.id}`}
              ui={ui}
              f={f}
              item={item}
              speed={speed}
              inside={inSelection(item.n, selection)}
              isWatched={watched.has(item.id)}
              isStart={selection.mode === 'from' && selection.from === item.n}
              end={ends.get(item.n)}
              onStartHere={onStartHere}
            />
          ))}
        </ol>
      ) : (
        <p className="empty">{query.trim() ? fill(ui.list.none, { q: query }) : ui.list.allWatched}</p>
      )}
      {filtered.length > limit ? (
        <button type="button" className="button button--secondary videos__more" onClick={() => setLimit((l) => l + PAGE)}>
          {fill(ui.list.more, { n: f.int(Math.min(PAGE, filtered.length - limit)) })}
        </button>
      ) : null}
    </section>
  );
}
