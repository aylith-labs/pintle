import { expect, test } from 'bun:test';
import { buildHash, DEF, parseHash, type View, viewFromHash } from '../src/state';

test('old routes redirect to the new tabs', () => {
	const cases: [string, string][] = [
		['', 'routes'],
		['#/', 'routes'],
		['#/dashboard', 'routes'],
		['#/activity', 'requests'],
		['#/architecture', 'system'],
		['#/glossary', 'guide'],
		['#/endpoints', 'guide'],
		['#/nonsense', 'routes'],
	];
	for (const [hash, tab] of cases) {
		expect(parseHash(hash)).toMatchObject({ tab, canonical: false });
	}
	expect(parseHash('#/system')).toMatchObject({ tab: 'system', canonical: true });
});

test('a hash carries only non-default keys and round-trips awkward hostnames', () => {
	const view = { ...DEF, host: '(unrouted)', q: '*.example.test & co', prob: 1, dw: 512 } as View;
	const hash = buildHash('routes', view);
	expect(hash.startsWith('#/routes?')).toBe(true);
	expect(hash).not.toContain('grp=');
	const parsed = parseHash(hash);
	expect(parsed.tab).toBe('routes');
	expect(viewFromHash(parsed.params)).toEqual(view);
	expect(buildHash('guide', { ...DEF } as View)).toBe('#/guide');
});

test('a malformed number in the hash falls back to the default', () => {
	expect(viewFromHash(new URLSearchParams('dw=wide&prob=1')).dw).toBe(DEF.dw);
});

test("a tab's hash carries only that tab's keys, so a shared link holds no other tab's filters", () => {
	const view = { ...DEF, prob: 1, host: 'app.example.test', rq: '/api', fail: 1, topic: 'pass' } as View;
	expect(buildHash('system', view)).toBe('#/system');
	expect(buildHash('guide', view)).toBe('#/guide?topic=pass');
	expect(buildHash('requests', view)).toBe('#/requests?rq=%2Fapi&fail=1');
	expect(buildHash('routes', view)).toBe('#/routes?prob=1&host=app.example.test');
});

test('values no control can produce fall back to what a control would show', async () => {
	const { cleanView } = await import('../src/sanitize');
	const { DEF } = await import('../src/state');
	const view = { ...DEF, grp: 'nope', dur: '-5', range: '99d', scls: '9xx,4xx', cols: 'nothing', rcols: 'path,when' };
	expect(cleanView(view)).toEqual({ grp: 'source', dur: '', range: '', scls: '4xx', cols: DEF.cols, rcols: 'host,path,when' });
	expect(cleanView({ ...DEF })).toEqual({});
});
