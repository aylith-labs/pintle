import { type RequestColumn, requestClass, requestId, splitList } from '../../model';
import type { View } from '../../state';
import type { ProxyRequest } from '../../types';

export const ROW_H = 34;
/** A phone row: host over path, and a 44 px touch target. */
export const STACK_ROW_H = 46;

/**
 * Grid track, the narrowest it may get and the widest it is worth (px), per column. The grid stops
 * growing at the sum of the widest, so on a wide screen a row's numbers stay beside its text instead
 * of a screen away; the rest of the list is left empty.
 */
const TRACK: Record<RequestColumn, { css: string; min: number; max: number }> = {
	host: { css: 'minmax(128px,1.1fr)', min: 128, max: 360 },
	path: { css: 'minmax(160px,2fr)', min: 160, max: 720 },
	status: { css: '76px', min: 76, max: 76 },
	ms: { css: '130px', min: 130, max: 130 },
	when: { css: '96px', min: 96, max: 96 },
	method: { css: '100px', min: 100, max: 100 },
	size: { css: '110px', min: 110, max: 110 },
	target: { css: 'minmax(150px,1fr)', min: 150, max: 420 },
};

export function gridTemplate(cols: RequestColumn[]): string {
	return cols.map((key) => TRACK[key].css).join(' ');
}

export function gridMinWidth(cols: RequestColumn[]): number {
	return cols.reduce((sum, key) => sum + TRACK[key].min, 0);
}

export function gridMaxWidth(cols: RequestColumn[]): number {
	return cols.reduce((sum, key) => sum + TRACK[key].max, 0);
}

/** The shown columns: known keys only, Host always first, no repeats. */
export function visibleColumns(value: string, known: Record<string, unknown>): RequestColumn[] {
	const keys = value.split(',').filter((key, at, all) => key in known && all.indexOf(key) === at && key !== 'host');
	return ['host', ...keys] as RequestColumn[];
}

/**
 * Ids for a request list, in list order. The API carries none, so two identical records (same
 * millisecond, host, path, status and duration) would share one: the later ones get a `~2`, `~3`… suffix.
 */
export function assignIds(requests: ProxyRequest[]): Map<ProxyRequest, string> {
	const seen = new Map<string, number>();
	const ids = new Map<ProxyRequest, string>();
	for (const request of requests) {
		const base = requestId(request);
		const count = (seen.get(base) ?? 0) + 1;
		seen.set(base, count);
		ids.set(request, count === 1 ? base : `${base}~${count}`);
	}
	return ids;
}

const SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;
const quote = (text: string) => (SAFE.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`);

/** `curl` for a recorded request. The query string was never kept, and no body is sent. */
export function curlOf(request: Pick<ProxyRequest, 'method' | 'hostname' | 'path'>): string {
	const url = quote(`https://${request.hostname}${request.path}`);
	// `-X HEAD` makes curl wait for a body that never comes; `-I` is the right flag.
	if (request.method === 'HEAD') return `curl -skI ${url}`;
	return `curl -sk -X ${quote(request.method)} ${url}`;
}

export type FilterKey = 'meth' | 'scls' | 'dur' | 'range';
export type Pill = { key: string; label: string };

export const CLASS_LABEL: Record<string, string> = { '499': 'Client closed (499)', '0xx': 'No status' };

/** A pill reads exactly as the option that set it. */
export const DURATION_OPTIONS = [
	{ value: '', label: 'Any' },
	{ value: 'lt100', label: 'Under 100 ms' },
	{ value: 'lt1s', label: 'Under 1 s' },
	{ value: 'gt1s', label: '1 s or slower' },
];
/** Under the heading "Received in the last"; a pill adds "Last" (it stands alone), the options would not fit with it. */
export const RANGE_OPTIONS = [
	{ value: '', label: 'All kept' },
	{ value: '1m', label: '1 min' },
	{ value: '5m', label: '5 min' },
	{ value: '15m', label: '15 min' },
	{ value: '1h', label: '1 h' },
];
const DURATION_LABEL: Record<string, string> = Object.fromEntries(DURATION_OPTIONS.map((o) => [o.value, o.label]));
const RANGE_LABEL: Record<string, string> = Object.fromEntries(RANGE_OPTIONS.map((o) => [o.value, `Last ${o.label}`]));
/** Status classes in filter order. `1xx` and `0xx` (no status) are offered only when present or chosen. */
export const CLASSES = ['1xx', '2xx', '3xx', '4xx', '499', '5xx', '0xx'];
export const RARE_CLASSES = ['1xx', '0xx'];
const STANDARD_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** One removable pill per active filter; the key is `<filter>:<value>`. */
export function filterPills(view: Pick<View, FilterKey>): Pill[] {
	return [
		...splitList(view.meth).map((value) => ({ key: `meth:${value}`, label: value })),
		...splitList(view.scls).map((value) => ({ key: `scls:${value}`, label: CLASS_LABEL[value] ?? value })),
		...(view.dur ? [{ key: `dur:${view.dur}`, label: DURATION_LABEL[view.dur] ?? view.dur }] : []),
		...(view.range ? [{ key: `range:${view.range}`, label: RANGE_LABEL[view.range] ?? view.range }] : []),
	];
}

/** The five usual methods, plus any other in the buffer or already chosen (so a filter can always be undone). */
export function methodOptions(requests: ProxyRequest[], chosen: string[]): string[] {
	const extra = new Set<string>();
	for (const request of requests) if (!STANDARD_METHODS.includes(request.method)) extra.add(request.method);
	for (const method of chosen) if (!STANDARD_METHODS.includes(method)) extra.add(method);
	return [...STANDARD_METHODS, ...[...extra].sort()];
}

export function countBy(requests: ProxyRequest[], by: (request: ProxyRequest) => string): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const request of requests) {
		const key = by(request);
		counts[key] = (counts[key] ?? 0) + 1;
	}
	return counts;
}
export const classOf = (request: ProxyRequest) => requestClass(request.status);

/** Seconds between the oldest and newest kept request. */
export function bufferSpanSec(requests: ProxyRequest[]): number {
	if (requests.length < 2) return 0;
	let low = Number.POSITIVE_INFINITY;
	let high = Number.NEGATIVE_INFINITY;
	for (const { timestamp } of requests) {
		if (timestamp < low) low = timestamp;
		if (timestamp > high) high = timestamp;
	}
	return Math.max(0, Math.round((high - low) / 1000));
}

/** `51 s`, `4 min 5 s`, `2 h 3 min`. */
export function spanText(seconds: number): string {
	if (seconds < 60) return `${seconds} s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes} min${seconds % 60 ? ` ${seconds % 60} s` : ''}`;
	return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/**
 * New scrollTop that keeps the same row under the header after the list changed under it (new
 * requests land above). `null`: leave it. At the very top the list keeps following the newest.
 */
export function anchoredScroll(prevIds: string[], ids: string[], scrollTop: number, rowH = ROW_H): number | null {
	if (scrollTop < rowH || !prevIds.length) return null;
	const was = Math.min(prevIds.length - 1, Math.floor(scrollTop / rowH));
	const now = ids.indexOf(prevIds[was]);
	if (now < 0 || now === was) return null;
	return Math.max(0, scrollTop + (now - was) * rowH);
}

/** `<1` for a sub-millisecond duration, which rounding would show as a misleading 0. */
export function msText(ms: number, format: (value: number) => string): string {
	return ms > 0 && ms < 0.5 ? '<1' : format(Math.round(ms));
}

/** Seconds each Time option covers. */
export const RANGE_SEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600 };

/** A failed read in plain words: the browser's and the client's wording is not for people. */
export function plainFailure(failure: string): string {
	if (/failed to fetch|networkerror|load failed|network/i.test(failure)) return "Can't reach pintle (network error)";
	const code = /\((\d{3})\)/.exec(failure)?.[1];
	if (code) return `pintle answered with an error (${code})`;
	if (/timed? ?out|abort/i.test(failure)) return 'pintle did not answer in time';
	return `Couldn't read the list (${failure})`;
}

/** Shortens a search echoed back in a sentence. */
export function clip(text: string, max = 40): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** `a`, `a and b`, `a, b and c` (or `or`). */
export function joinWords(words: string[], last = 'and'): string {
	if (words.length < 2) return words.join('');
	return `${words.slice(0, -1).join(', ')} ${last} ${words[words.length - 1]}`;
}

export function statusMeaning(status: number): string {
	if (status === 499) return ' — the client closed the connection first';
	if (status === 502) return ' — the upstream did not answer';
	return '';
}
