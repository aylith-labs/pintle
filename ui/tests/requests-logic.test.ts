import { expect, test } from 'bun:test';
import { isFailure, RQCOLS } from '../src/model';
import {
	anchoredScroll,
	assignIds,
	bufferSpanSec,
	curlOf,
	EARLY,
	failureParts,
	failuresTip,
	filterPills,
	filterRequests,
	gridMinWidth,
	idleWindows,
	methodOptions,
	ROW_H,
	spanText,
	statusCounts,
	visibleColumns,
} from '../src/pages/requests/logic';
import type { ProxyRequest } from '../src/types';

const request = (patch: Partial<ProxyRequest> = {}): ProxyRequest => ({
	timestamp: 1_000,
	method: 'GET',
	hostname: 'app.lvh.me',
	path: '/',
	target: 'http://web:5173',
	status: 200,
	durationMs: 3,
	...patch,
});

test('identical records get distinct ids, the first keeping the plain one', () => {
	const first = request();
	const second = request();
	const ids = assignIds([first, second, request({ path: '/x' })]);
	expect(ids.get(first)).not.toContain('~');
	expect(ids.get(second)).toBe(`${ids.get(first)}~2`);
	expect(new Set(ids.values()).size).toBe(3);
});

test('curl quotes anything the shell would read and avoids -X HEAD', () => {
	expect(curlOf(request({ path: '/api/v1/items' }))).toBe('curl -sk -X GET https://app.lvh.me/api/v1/items');
	expect(curlOf(request({ path: "/a b/it's;rm -rf" }))).toBe(
		`curl -sk -X GET 'https://app.lvh.me/a b/it'\\''s;rm -rf'`,
	);
	expect(curlOf(request({ method: 'HEAD' }))).toBe('curl -skI https://app.lvh.me/');
	expect(curlOf(request({ method: 'GET; id' }))).toContain("-X 'GET; id'");
});

test('columns: unknown and repeated keys drop, Host is first even when missing', () => {
	expect(visibleColumns('path,status,nope,path', RQCOLS)).toEqual(['host', 'path', 'status']);
	expect(visibleColumns('', RQCOLS)).toEqual(['host']);
	expect(gridMinWidth(['host', 'status'])).toBe(204);
});

test('pills name every active filter once, with a key that removes it', () => {
	const pills = filterPills({ meth: 'GET,POST', scls: '499', dur: 'lt1s', range: '5m' });
	expect(pills.map((pill) => pill.key)).toEqual(['meth:GET', 'meth:POST', 'scls:499', 'dur:lt1s', 'range:5m']);
	expect(pills[2].label).toBe('Client closed (499)');
	expect(filterPills({ meth: '', scls: '', dur: '', range: '' })).toEqual([]);
});

test('methods: the five usual, plus unusual ones present or already chosen', () => {
	expect(methodOptions([request({ method: 'OPTIONS' })], ['PURGE'])).toEqual([
		'GET',
		'POST',
		'PUT',
		'PATCH',
		'DELETE',
		'OPTIONS',
		'PURGE',
	]);
});

test('buffer span reads min to max, whatever the order', () => {
	expect(bufferSpanSec([])).toBe(0);
	expect(
		bufferSpanSec([request({ timestamp: 61_000 }), request({ timestamp: 1_000 }), request({ timestamp: 30_000 })]),
	).toBe(60);
	expect(spanText(51)).toBe('51 s');
	expect(spanText(245)).toBe('4 min 5 s');
	expect(spanText(7380)).toBe('2 h 3 min');
});

test('scroll holds the row being read when new requests land above it', () => {
	const before = ['a', 'b', 'c', 'd', 'e', 'f'];
	const after = ['n1', 'n2', ...before];
	expect(anchoredScroll(before, after, 3 * ROW_H)).toBe(5 * ROW_H);
	expect(anchoredScroll(before, after, 0)).toBeNull();
	expect(anchoredScroll(before, before, 3 * ROW_H)).toBeNull();
	expect(anchoredScroll(before, ['x', 'y'], 3 * ROW_H)).toBeNull();
});

test('a failure is 400 and up except 499, or any aborted request', () => {
	expect(isFailure({ status: 404 })).toBe(true);
	expect(isFailure({ status: 499 })).toBe(false);
	expect(isFailure({ status: 200, aborted: true })).toBe(true);
	expect(isFailure({ status: 302 })).toBe(false);
});

const NO_FILTERS = { rq: '', fail: 0, meth: '', scls: '', dur: '', range: '' };

test('Failures adds up against Filters › Status: 400 and up (not 499) plus the rest that ended early', () => {
	const kept = [
		request({ status: 200 }),
		request({ status: 404 }),
		request({ status: 502, aborted: true }), // counted once, under its status
		request({ status: 200, aborted: true }), // a stream the page closed
		request({ status: 499 }), // client closed: not a failure
		request({ status: 499, aborted: true }), // ended early: a failure, as the backend counts it
	];
	const parts = failureParts(kept);
	expect(parts).toEqual({ total: 4, byStatus: 2, earlyOnly: 2 });
	expect(parts.total).toBe(kept.filter((one) => isFailure(one)).length);
	const counts = statusCounts(kept);
	expect(counts[EARLY]).toBe(3);
	expect(counts['2xx']).toBe(2);
	expect(failuresTip(parts, String)).toContain('Counts 2 answered 400 or higher (not 499, client closed) and 2 more');
});

test('the Ended early option matches aborted requests of any status, OR-ed with the status classes', () => {
	const ok = request({ status: 200, path: '/ok' });
	const stream = request({ status: 200, path: '/events', aborted: true });
	const missing = request({ status: 404, path: '/missing' });
	const kept = [ok, stream, missing];
	expect(filterRequests(kept, { ...NO_FILTERS, scls: EARLY }, 2_000)).toEqual([stream]);
	expect(filterRequests(kept, { ...NO_FILTERS, scls: `4xx,${EARLY}` }, 2_000)).toEqual([stream, missing]);
	expect(filterRequests(kept, { ...NO_FILTERS, scls: '2xx' }, 2_000)).toEqual([ok, stream]);
	expect(filterRequests(kept, NO_FILTERS, 2_000)).toEqual(kept);
	expect(filterPills({ meth: '', scls: EARLY, dur: '', range: '' })).toEqual([
		{ key: `scls:${EARLY}`, label: 'Ended early' },
	]);
});

test('a time window is idle only when it reaches past the oldest kept request, measured from now', () => {
	const now = 10 * 60_000;
	// 30 s of traffic that ended just now: every window would show it all.
	const recent = [request({ timestamp: now - 30_000 }), request({ timestamp: now })];
	expect(idleWindows(recent, now)).toEqual(['1m', '5m', '15m', '1h']);
	// The same 30 s of traffic, but four minutes ago: 1 min would hide it all, so it is not idle.
	const quiet = [request({ timestamp: now - 270_000 }), request({ timestamp: now - 240_000 })];
	expect(idleWindows(quiet, now)).toEqual(['5m', '15m', '1h']);
	// Two hours back: every window narrows the list.
	expect(idleWindows([request({ timestamp: now - 7_200_000 }), request({ timestamp: now })], now)).toEqual([]);
	expect(idleWindows([], now)).toEqual([]);
});
