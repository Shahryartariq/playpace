import type { ListData, Video } from './youtube/types';

/** A video with its position in the combined list (1-based) and which list it came from. */
export interface Item extends Video {
  n: number;
  src: number;
}

export type Mode = 'all' | 'range' | 'from';

export interface Selection {
  mode: Mode;
  /** First video (1-based) for range and from modes. */
  from: number;
  /** Last video (1-based) for range mode. */
  to: number;
}

export const SPEED_PRESETS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 16;

export function clampSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(value * 100) / 100));
}

/** Joins several lists into one numbered list, in the order they were pasted. */
export function combine(lists: ListData[]): Item[] {
  const items: Item[] = [];
  lists.forEach((list, src) => {
    for (const v of list.videos) items.push({ ...v, n: items.length + 1, src });
  });
  return items;
}

/** Normalises a selection against a list of `count` videos so from/to are always valid. */
export function normalizeSelection(sel: Selection, count: number): Selection {
  const max = Math.max(1, count);
  const clamp = (n: number) => Math.min(max, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1)));
  let from = clamp(sel.from);
  let to = clamp(sel.to || max);
  if (sel.mode === 'range' && from > to) [from, to] = [to, from];
  return { mode: sel.mode, from, to: sel.mode === 'range' ? to : max };
}

export function inSelection(n: number, sel: Selection): boolean {
  if (sel.mode === 'all') return true;
  if (sel.mode === 'from') return n >= sel.from;
  return n >= sel.from && n <= sel.to;
}

export const isCountable = (v: Video) => !v.s && v.d > 0;

export interface Totals {
  /** Videos inside the selection. */
  inRange: number;
  /** Videos counted toward the total (playable, not marked watched). */
  counted: number;
  /** Seconds at 1x of the counted videos. */
  seconds: number;
  /** Seconds at 1x already marked watched inside the selection. */
  watchedSeconds: number;
  watchedCount: number;
  /** Private, deleted or blocked videos inside the selection. */
  unavailable: number;
  /** Live streams and premieres inside the selection (no fixed length). */
  live: number;
  average: number;
  longest: Item | null;
  shortest: Item | null;
}

export function computeTotals(items: Item[], sel: Selection, watched: ReadonlySet<string> = new Set()): Totals {
  const t: Totals = {
    inRange: 0,
    counted: 0,
    seconds: 0,
    watchedSeconds: 0,
    watchedCount: 0,
    unavailable: 0,
    live: 0,
    average: 0,
    longest: null,
    shortest: null,
  };
  for (const item of items) {
    if (!inSelection(item.n, sel)) continue;
    t.inRange += 1;
    if (item.s === 'live') {
      t.live += 1;
      continue;
    }
    if (!isCountable(item)) {
      t.unavailable += 1;
      continue;
    }
    if (watched.has(item.id)) {
      t.watchedCount += 1;
      t.watchedSeconds += item.d;
      continue;
    }
    t.counted += 1;
    t.seconds += item.d;
    if (!t.longest || item.d > t.longest.d) t.longest = item;
    if (!t.shortest || item.d < t.shortest.d) t.shortest = item;
  }
  t.average = t.counted ? t.seconds / t.counted : 0;
  return t;
}

export function atSpeed(seconds: number, speed: number): number {
  return seconds / clampSpeed(speed);
}

/** A piece of one video watched on a given day, in seconds of the video itself (1x). */
export interface Segment {
  n: number;
  start: number;
  end: number;
  /** Full length of the video. */
  length: number;
}

export interface PlanDay {
  index: number;
  date: Date;
  segments: Segment[];
  /** Watching time that day at the chosen speed. */
  seconds: number;
}

export interface PlanOptions {
  /** Watching time per day, in real minutes (at the chosen speed). */
  minutesPerDay: number;
  speed: number;
  start: Date;
  weekdaysOnly?: boolean;
}

/** Ten years of days is plenty for any real plan and keeps the work bounded. */
export const MAX_PLAN_DAYS = 3650;
export const MAX_MINUTES_PER_DAY = 24 * 60;

/** Whole seconds of video a day at a speed. Whole numbers, so splitting a video never leaves a rounding error behind. */
function dailyBudget(minutesPerDay: number, speed: number): number {
  return Math.max(1, Math.floor(Math.max(1, minutesPerDay) * 60 * clampSpeed(speed) + 1e-6));
}

function nextStudyDay(date: Date, weekdaysOnly: boolean): Date {
  const d = new Date(date);
  while (weekdaysOnly && (d.getDay() === 0 || d.getDay() === 6)) d.setDate(d.getDate() + 1);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Splits the videos into days. Whole videos stay together when they fit; a video longer than a whole
 * day's budget is split across days. Times are measured at the chosen speed.
 */
export function planDays(items: Item[], opts: PlanOptions): PlanDay[] {
  const speed = clampSpeed(opts.speed);
  const budget = dailyBudget(opts.minutesPerDay, speed);
  const weekdaysOnly = !!opts.weekdaysOnly;
  const days: PlanDay[] = [];
  let date = nextStudyDay(opts.start, weekdaysOnly);
  let current: Segment[] = [];
  let used = 0;

  const close = () => {
    if (!current.length || days.length >= MAX_PLAN_DAYS) return;
    days.push({ index: days.length + 1, date, segments: current, seconds: used / speed });
    date = nextStudyDay(addDays(date, 1), weekdaysOnly);
    current = [];
    used = 0;
  };

  for (const item of items) {
    if (days.length >= MAX_PLAN_DAYS) break;
    const length = item.d;
    if (length <= 0) continue;
    if (used > 0 && used + length > budget) close();
    if (length <= budget - used) {
      current.push({ n: item.n, start: 0, end: length, length });
      used += length;
      continue;
    }
    // Longer than what's left of an empty day: split it.
    let start = 0;
    while (start < length && days.length < MAX_PLAN_DAYS) {
      const take = Math.min(budget - used, length - start);
      current.push({ n: item.n, start, end: start + take, length });
      used += take;
      start += take;
      if (used >= budget) close();
    }
  }
  close();
  return days;
}

/** How many days `planDays` needs, without its ten-year limit. One step per video, however long the plan is. */
export function planLength(items: Item[], minutesPerDay: number, speed: number): number {
  const budget = dailyBudget(minutesPerDay, speed);
  let days = 0;
  let used = 0;
  for (const { d: length } of items) {
    if (length <= 0) continue;
    if (used > 0 && used + length <= budget) {
      used += length;
      continue;
    }
    // Starts a new day, and fills as many as it needs.
    days += Math.ceil(length / budget);
    used = length % budget || budget;
  }
  return days;
}

/**
 * The fewest whole minutes a day that finish the videos in `studyDays` days, or null when a whole day
 * of watching isn't enough. More time a day never makes a plan longer, so a binary search finds it.
 */
export function minutesToFinishBy(items: Item[], speed: number, studyDays: number): number | null {
  if (studyDays < 1 || planLength(items, MAX_MINUTES_PER_DAY, speed) > studyDays) return null;
  let lo = 1;
  let hi = MAX_MINUTES_PER_DAY;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (planLength(items, mid, speed) <= studyDays) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Study days between two dates, inclusive of both, optionally weekdays only. */
export function countStudyDays(from: Date, to: Date, weekdaysOnly: boolean): number {
  // UTC dates, so a day with a clock change still counts as one day.
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  const total = day(to) - day(from) + 1;
  if (total <= 0) return 0;
  if (!weekdaysOnly) return total;
  let count = Math.floor(total / 7) * 5;
  for (let i = 0; i < total % 7; i++) {
    const weekday = (from.getDay() + i) % 7;
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

/** Where each video starts and ends inside the selection, at a given speed (for the "ends at" column). */
export function cumulativeEnds(items: Item[], sel: Selection, watched: ReadonlySet<string>, speed: number): Map<number, number> {
  const ends = new Map<number, number>();
  let running = 0;
  for (const item of items) {
    if (!inSelection(item.n, sel) || !isCountable(item) || watched.has(item.id)) continue;
    running += item.d;
    ends.set(item.n, running / clampSpeed(speed));
  }
  return ends;
}

/** YouTube's speed limits: anyone can go up to 2×, YouTube Premium up to 4×, both in 0.05× steps. */
export const YOUTUBE_FREE_MAX = 2;
export const YOUTUBE_PREMIUM_MAX = 4;
export const YOUTUBE_STEP = 0.05;

export type FitKind = 'normal' | 'free' | 'premium' | 'impossible';

export interface Fit {
  kind: FitKind;
  /** The slowest YouTube speed that finishes in time (1 when normal speed is enough). */
  speed: number;
  /** How long watching takes at that speed, in seconds. */
  watch: number;
  /** Time left over, in seconds (0 when impossible). */
  spare: number;
}

/**
 * The slowest playback speed YouTube can actually be set to that fits `seconds` of video into
 * `available` seconds. Speeds are rounded up to YouTube's 0.05× steps, so the answer always fits.
 */
export function speedToFit(seconds: number, available: number): Fit | null {
  if (!(seconds > 0) || !(available > 0)) return null;
  if (seconds <= available) return { kind: 'normal', speed: 1, watch: seconds, spare: available - seconds };
  const exact = seconds / available;
  // Round up to the next 0.05 step; the small epsilon keeps 1.5 from becoming 1.55 through float error.
  const speed = Math.round(Math.ceil(exact / YOUTUBE_STEP - 1e-9) * YOUTUBE_STEP * 100) / 100;
  if (speed > YOUTUBE_PREMIUM_MAX) {
    return { kind: 'impossible', speed: YOUTUBE_PREMIUM_MAX, watch: seconds / YOUTUBE_PREMIUM_MAX, spare: 0 };
  }
  const watch = seconds / speed;
  return { kind: speed > YOUTUBE_FREE_MAX ? 'premium' : 'free', speed, watch, spare: Math.max(0, available - watch) };
}
