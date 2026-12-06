import { type RequestColumn, requestClass, requestId, splitList } from '../../model';
import type { View } from '../../state';
import type { ProxyRequest } from '../../types';

export const ROW_H = 34;

/** Grid track and the narrowest it may get (px), per column. */
const TRACK: Record<RequestColumn, { css: string; min: number }> = {
	host: { css: 'minmax(150px,1.1fr)', min: 150 },
	path: { css: 'minmax(160px,2fr)', min: 160 },
	status: { css: '76px', min: 76 },
	ms: { css: '130px', min: 130 },
	when: { css: '110px', min: 110 },
	method: { css: '84px', min: 84 },
	size: { css: '110px', min: 110 },
	target: { css: 'minmax(150px,1fr)', min: 150 },
};

export function gridTemplate(cols: RequestColumn[]): string {
	return cols.map((key) => TRACK[key].css).join(' ');
}

export function gridMinWidth(cols: RequestColumn[]): number {
	return cols.reduce((sum, key) => sum + TRACK[key].min, 0);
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

const DURATION_LABEL: Record<string, string> = { lt100: 'Under 100 ms', lt1s: 'Under 1 s', gt1s: '1 s or slower' };
const RANGE_LABEL: Record<string, string> = {
	'1m': 'Last minute',
	'5m': 'Last 5 min',
	'15m': 'Last 15 min',
	'1h': 'Last hour',
};
export const CLASS_LABEL: Record<string, string> = { '499': 'Client closed (499)' };

export const DURATION_OPTIONS = [
	{ value: '', label: 'Any' },
	{ value: 'lt100', label: '< 100 ms' },
	{ value: 'lt1s', label: '< 1 s' },
	{ value: 'gt1s', label: '≥ 1 s' },
];
export const RANGE_OPTIONS = [
	{ value: '', label: 'All kept' },
	{ value: '1m', label: '1 min' },
	{ value: '5m', label: '5 min' },
	{ value: '15m', label: '15 min' },
	{ value: '1h', label: '1 h' },
];
export const CLASSES = ['2xx', '3xx', '4xx', '499', '5xx'];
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
export function anchoredScroll(prevIds: string[], ids: string[], scrollTop: number): number | null {
	if (scrollTop < ROW_H || !prevIds.length) return null;
	const was = Math.min(prevIds.length - 1, Math.floor(scrollTop / ROW_H));
	const now = ids.indexOf(prevIds[was]);
	if (now < 0 || now === was) return null;
	return Math.max(0, scrollTop + (now - was) * ROW_H);
}

export function statusMeaning(status: number): string {
	if (status === 499) return ' — the client closed the connection first';
	if (status === 502) return ' — the upstream did not answer';
	return '';
}
