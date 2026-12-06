import { afterEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { model } from '../src/model';
import { RoutesPage } from '../src/pages/RoutesPage';
import { checkCommand, filterPills, isPool, shellQuote } from '../src/pages/routes/helpers';
import { DEF, setView, type View } from '../src/state';
import type { BackendProbe, ProxySelf, ProxyStats, ProxyTopology } from '../src/types';

const topology = (patch: Partial<ProxyTopology>): ProxyTopology => ({
	mode: 'docker',
	sniRouter: null,
	httpsServer: { port: 9443 },
	httpRedirect: { port: 9080, redirectPort: 80 },
	traefik: { ip: null, port: 443, domains: null },
	routes: null,
	containers: null,
	staticRoutes: null,
	tcpRoutes: null,
	...patch,
});

const selfWith = (expected: ProxySelf['expected']): ProxySelf => ({
	version: 'test',
	uptimeSec: 60,
	inDocker: true,
	container: {},
	staticOnly: false,
	routesFile: '/config/routes.yaml',
	certsDir: '/certs',
	certDomains: null,
	baseDomain: 'lvh.me',
	dashboardHost: 'pintle.lvh.me',
	dockerNetwork: 'pintle',
	labelPrefix: 'pintle',
	labelDialects: null,
	restartCommand: 'docker compose restart',
	expected,
});

const stats: ProxyStats = { uptime: 60, totalRequests: 0, hostStats: {}, edgeStats: {} };
const probe = (target: string, state: BackendProbe['state']): BackendProbe => ({
	hostname: 'pool.lvh.me',
	pool: 'pool',
	path: '/health',
	targetOrigin: target,
	state,
	lastCheckAgeMs: 4000,
	ageCapped: false,
});
const replica = (target: string) => ({
	hostname: 'pool.lvh.me',
	path: '/',
	target,
	stripPath: false,
	source: 'docker' as const,
	containerName: target.replace('http://', ''),
});

const render = (patch: Partial<View>, topo: ProxyTopology, self: ProxySelf | null) => {
	setView({ ...DEF, ...patch } as View);
	const built = model(topo, stats, self);
	return renderToStaticMarkup(createElement(RoutesPage, { topology: topo, stats, self, model: built }));
};

afterEach(() => setView({ ...DEF } as View));

const pool = topology({
	routes: [replica('http://web-1:80'), replica('http://web-2:80'), replica('http://web-3:80')],
	backendHealth: {
		generation: 1,
		running: true,
		backends: [probe('http://web-1:80', 'ready'), probe('http://web-2:80', 'ready'), probe('http://web-3:80', 'down')],
	},
});

test('a pool of 3 with one probe down is "Replica down" in the list and explained in the detail', () => {
	const html = render({ host: 'pool.lvh.me', grp: 'none' }, pool, selfWith(null));
	expect(html).toContain('Replica down');
	expect(html).toContain('3 replicas');
	expect(html).toContain('1 of 3 replicas fails its readiness probe.');
	expect(html).toContain('Down');
	expect(html).toContain('Ready');
	expect(html).toContain('<h3>Replicas ');
	expect(html).toContain('aria-selected="true"');
});

test('with every probe down the callout counts them all', () => {
	const allDown = topology({
		...pool,
		backendHealth: {
			generation: 1,
			running: true,
			backends: ['web-1', 'web-2', 'web-3'].map((name) => probe(`http://${name}:80`, 'down')),
		},
	});
	const html = render({ host: 'pool.lvh.me' }, allDown, selfWith(null));
	expect(html).toContain('All replicas down');
	expect(html).toContain('3 of 3 replicas fail their readiness probe.');
});

test('an expect: host nobody routes is "Not routed" with its reason and project', () => {
	const self = selfWith([
		{ host: 'ghost.lvh.me', why: 'The billing UI must answer here', project: 'billing', routed: false },
	]);
	const html = render({ host: 'ghost.lvh.me' }, topology({}), self);
	expect(html).toContain('Not routed');
	expect(html).toContain('Declared in routes.yaml but nothing routes it.');
	expect(html).toContain('The billing UI must answer here');
	expect(html).toContain('billing');
	expect(html).toContain('Declared, not routed');
});

test('a selection the list does not have says so and keeps the list', () => {
	const html = render({ host: 'nowhere.lvh.me' }, pool, selfWith(null));
	expect(html).toContain('No route for');
	expect(html).toContain('Clear selection');
	expect(html).not.toContain('has-sel');
});

test('a selection the filters hide is still listed, with a notice', () => {
	const html = render({ host: 'pool.lvh.me', q: 'zzz-no-match' }, pool, selfWith(null));
	expect(html).toContain('your search or filters hide it');
	expect(html).toContain('Show it');
});

test('no routes at all is its own empty state, not "No hosts match"', () => {
	const html = render({}, topology({}), selfWith(null));
	expect(html).toContain('No routes yet');
	expect(html).not.toContain('No hosts match');
});

test('filters that hide everything name themselves and offer the way out', () => {
	const html = render({ q: 'zzz', prob: 1 }, pool, selfWith(null));
	expect(html).toContain('No hosts match');
	expect(html).toContain('Clear search');
	expect(html).toContain('Show all hosts');
});

test('the shell command quotes a hostname that tries to end the argument', () => {
	expect(shellQuote("a'b")).toBe(`'a'\\''b'`);
	const http = checkCommand({ host: "x';rm -rf ~;'", kind: 'http' });
	expect(http).toContain(`'https://x'\\'';rm -rf ~;'\\''/'`);
	expect(checkCommand({ host: 'db.lvh.me', kind: 'tcp', listenPort: 5432 })).toBe(
		"openssl s_client -connect 'db.lvh.me:5432' -servername 'db.lvh.me'",
	);
});

test('replicas share a path; different paths are paths; filters become pills', () => {
	const route = (path: string) => ({ path, target: 't', strip: false });
	expect(isPool([route('/'), route('/')])).toBe(true);
	expect(isPool([route('/'), route('/api')])).toBe(false);
	expect(isPool([route('/')])).toBe(false);
	expect(filterPills({ src: 'docker,expect', kind: 'tcp', stf: 'warn' }).map((pill) => pill.label)).toEqual([
		'pintle labels',
		'Declared only',
		'TCP',
		'Some errors or a replica down',
	]);
});
