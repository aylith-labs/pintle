import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as realHooks from '../src/hooks';
import type { ProxyStats, ProxyTopology } from '../src/types';

type Read<T> = {
	data: T | null;
	isLoading: boolean;
	isRefreshing: boolean;
	error: string | null;
	failure: string | null;
	lastOkAt: number | null;
	attemptAt: number | null;
	nextAt: number | null;
	retry: () => void;
};

const read = <T>(patch: Partial<Read<T>>): Read<T> => ({
	data: null,
	isLoading: false,
	isRefreshing: false,
	error: null,
	failure: null,
	lastOkAt: null,
	attemptAt: null,
	nextAt: null,
	retry: () => {},
	...patch,
});

const topologyData: ProxyTopology = {
	mode: 'docker',
	sniRouter: null,
	httpsServer: { port: 9443 },
	httpRedirect: { port: 9080, redirectPort: 80 },
	traefik: { ip: null, port: 443, domains: null },
	routes: [{ hostname: 'app.lvh.me', path: '/', target: 'http://web:5173', stripPath: false, source: 'docker' }],
	containers: null,
	staticRoutes: null,
	tcpRoutes: null,
};
const statsData: ProxyStats = { uptime: 60, totalRequests: 3, hostStats: {}, edgeStats: {} };

let topologyRead = read<ProxyTopology>({
	error: 'No response after 5 s',
	failure: 'No response after 5 s',
	nextAt: Date.now() + 8000,
});
let statsRead = read<ProxyStats>({});

mock.module('../src/hooks', () => ({
	...realHooks,
	useTopology: () => topologyRead,
	useStats: () => statsRead,
	useSelf: () => read({}),
	useTheme: () => ({ theme: 'system', setTheme: () => {}, cycleTheme: () => {} }),
	useNow: () => Date.now(),
}));

Object.assign(globalThis, { window: { location: { hash: '#/routes', host: 'pintle.lvh.me' } } });

test('topology never loaded: the unreachable screen with its heading, answer and Retry', async () => {
	const { App } = await import('../src/App');
	const html = renderToStaticMarkup(createElement(App));
	expect(html).toContain('Can&#x27;t reach pintle');
	expect(html).toContain('GET https://pintle.lvh.me/api/topology');
	expect(html).toContain('No response after 5 s');
	expect(html).toContain('Retry now');
	expect(html).toContain('Copy pintle doctor');
	expect(html).not.toContain('role="alert"');
});

test('a retry after a failure keeps the unreachable screen up, saying it is trying', async () => {
	topologyRead = read<ProxyTopology>({ isLoading: true, failure: 'No response after 5 s' });
	const { App } = await import('../src/App');
	const html = renderToStaticMarkup(createElement(App));
	expect(html).toContain('reach pintle');
	expect(html).toContain('trying now');
	expect(html).not.toContain('aria-busy="true"');
});

test('first load: the skeleton, not the unreachable screen', async () => {
	topologyRead = read<ProxyTopology>({ isLoading: true });
	const { App } = await import('../src/App');
	const html = renderToStaticMarkup(createElement(App));
	expect(html).toContain('aria-busy="true"');
	expect(html).not.toContain('reach pintle');
});

test('a failed refresh with last-good data keeps the page and shows the stale banner', async () => {
	const lastOkAt = Date.now() - 25_000;
	topologyRead = read<ProxyTopology>({ data: topologyData, lastOkAt: Date.now() });
	statsRead = read<ProxyStats>({
		data: statsData,
		error: 'Proxy API request failed (503)',
		failure: 'Proxy API request failed (503)',
		lastOkAt,
	});
	const { App } = await import('../src/App');
	const html = renderToStaticMarkup(createElement(App));
	expect(html).toContain('role="alert"');
	expect(html).toContain('Figures stopped refreshing 25s ago.');
	expect(html).toContain('GET /api/stats: Proxy API request failed (503).');
	expect(html).toContain('Retry now');
	expect(html).toContain('Figures from <b>25s ago</b>');
	expect(html).not.toContain('reach pintle');
});
