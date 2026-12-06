import { expect, test } from 'bun:test';
import { isFailure, RQCOLS } from '../src/model';
import {
	anchoredScroll,
	assignIds,
	bufferSpanSec,
	curlOf,
	filterPills,
	gridMinWidth,
	methodOptions,
	ROW_H,
	spanText,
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
