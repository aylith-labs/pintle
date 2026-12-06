import { describe, expect, test } from 'bun:test';
import { filtered, groupHosts, hostPath, model, passTarget, reqFiltered, sortHosts, statusOf } from '../src/model';
import { DEF, type View } from '../src/state';
import type { BackendProbe, ProxyRequest, ProxySelf, ProxyStats, ProxyTopology, RouteStats } from '../src/types';

function topology(patch: Partial<ProxyTopology> = {}): ProxyTopology {
	return {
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
	};
}

const counted = (totalRequests: number, errorCount: number): RouteStats => ({
	totalRequests,
	errorCount,
	avgDurationMs: 10,
	lastRequestAt: 1,
});

function stats(hostStats: Record<string, RouteStats>, edgeStats: Record<string, RouteStats> = {}): ProxyStats {
	return { uptime: 60, totalRequests: 0, hostStats, edgeStats };
}

function self(patch: Partial<ProxySelf> = {}): ProxySelf {
	return {
		version: 'test',
		uptimeSec: 120,
		inDocker: true,
		container: {},
		staticOnly: false,
		routesFile: '/config/routes.yaml',
		certsDir: '/certs',
		certDomains: null,
		baseDomain: 'lvh.me',
		dashboardHost: 'pintle.lvh.me',
		dockerNetwork: 'traefik',
		labelPrefix: 'pintle',
		labelDialects: null,
		restartCommand: 'docker compose up -d',
		expected: null,
		...patch,
	};
}

const probe = (hostname: string, state: BackendProbe['state']): BackendProbe => ({
	hostname,
	pool: hostname,
	path: '/',
	targetOrigin: `http://127.0.0.1:${state.length}`,
	state,
	lastCheckAgeMs: 100,
	ageCapped: false,
});

const route = (hostname: string, path = '/', target = `http://${hostname}:80`) => ({
	hostname,
	path,
	target,
	stripPath: false,
	source: 'docker' as const,
});

const view = (patch: Partial<View> = {}): View => ({ ...DEF, ...patch }) as View;

describe('status rules', () => {
	const base = { expected: undefined, source: 'docker' as const, probes: [] as BackendProbe[], rate: null };
	test('order: notrouted > all down > some down > idle > failing > errors > answering', () => {
		expect(statusOf({ ...base, source: 'expect', expected: { host: 'x', routed: false }, rate: 0.9 })).toBe(
			'notrouted',
		);
		expect(statusOf({ ...base, probes: [probe('a', 'down'), probe('a', 'down')], rate: 0 })).toBe('down');
		expect(statusOf({ ...base, probes: [probe('a', 'down'), probe('a', 'ready')], rate: 0.9 })).toBe('degraded');
		expect(statusOf({ ...base, probes: [probe('a', 'ready')], rate: null })).toBe('idle');
		expect(statusOf({ ...base, rate: 0.51 })).toBe('failing');
		expect(statusOf({ ...base, rate: 0.5 })).toBe('errors');
		expect(statusOf({ ...base, rate: 0.11 })).toBe('errors');
		expect(statusOf({ ...base, rate: 0.1 })).toBe('ok');
		expect(statusOf({ ...base, rate: 0 })).toBe('ok');
	});
	test('an unknown probe state is not down', () => {
		expect(statusOf({ ...base, probes: [probe('a', 'unknown')], rate: 0 })).toBe('ok');
	});
});

describe('model', () => {
	test('keeps every path of a host, in topology order, with per-edge figures', () => {
		const result = model(
			topology({
				routes: [route('app.lvh.me', '/', 'http://web:5173'), route('app.lvh.me', '/api', 'http://api:8080')],
			}),
			stats({ 'app.lvh.me': counted(10, 0) }, { 'app.lvh.me->http://api:8080': counted(4, 1) }),
			null,
		);
		expect(result.hosts).toHaveLength(1);
		expect(result.hosts[0].paths.map((path) => path.path)).toEqual(['/', '/api']);
		expect(result.hosts[0].paths[1].stats?.errorCount).toBe(1);
		expect(result.hosts[0].paths[0].stats).toBeUndefined();
	});

	test('TCP routes become rows with a unique key, even beside an HTTP host of the same name', () => {
		const result = model(
			topology({
				routes: [route('db.lvh.me')],
				tcpRoutes: [
					{ hostname: 'db.lvh.me', listenPort: 5432, target: 'pg:5432', source: 'traefik', containerName: 'pg' },
					{ hostname: 'db.lvh.me', listenPort: 6379, target: 'redis:6379', source: 'traefik' },
				],
			}),
			null,
			null,
		);
		const tcp = result.hosts.filter((host) => host.kind === 'tcp');
		expect(tcp.map((host) => host.paths[0].path)).toEqual([':5432', ':6379']);
		expect(new Set(result.hosts.map((host) => host.key)).size).toBe(3);
		expect(tcp[0].containers).toEqual(['pg']);
		expect(tcp[0].status).toBe('idle');
	});

	test('an unrouted expect: host is a Not routed problem row; a routed one annotates its host', () => {
		const result = model(
			topology({ routes: [route('up.lvh.me')] }),
			null,
			self({
				expected: [
					{ host: 'up.lvh.me', why: 'needed', routed: true },
					{ host: 'gone.lvh.me', why: 'hooks post here', routed: false },
				],
			}),
		);
		const gone = result.hosts.find((host) => host.host === 'gone.lvh.me');
		expect(gone?.status).toBe('notrouted');
		expect(gone?.source).toBe('expect');
		expect(gone?.problem).toBe(true);
		expect(result.hosts.find((host) => host.host === 'up.lvh.me')?.expected?.why).toBe('needed');
		expect(result.problems).toBe(1);
	});

	test('passthrough domains become rows; the unrouted counter adds one problem and no row', () => {
		const result = model(
			topology({ traefik: { ip: '172.18.0.2', port: 443, domains: ['*.example.test'] } }),
			stats({ '(unrouted)': counted(7, 7), 'a.lvh.me': counted(2, 0) }),
			null,
		);
		expect(result.hosts.map((host) => [host.kind, host.host])).toEqual([['pass', '*.example.test']]);
		expect(result.hosts[0].paths[0].target).toBe('Traefik 172.18.0.2:443');
		expect(result.unrouted?.totalRequests).toBe(7);
		expect(result.problems).toBe(1);
		expect(result.errs).toBe(0);
	});

	test('a zero unrouted counter is no problem', () => {
		expect(model(topology(), stats({ '(unrouted)': counted(0, 0) }), null).problems).toBe(0);
	});

	test('stats and self may both be missing', () => {
		const result = model(topology({ routes: [route('a.lvh.me')] }), null, null);
		expect(result.hosts[0].status).toBe('idle');
		expect(result.uptime).toBe(0);
		expect(result.total).toBe(0);
	});

	test('probes mark a pool down or degraded', () => {
		const result = model(
			topology({
				routes: [route('api.lvh.me')],
				backendHealth: {
					generation: 1,
					running: true,
					backends: [probe('api.lvh.me', 'down'), probe('api.lvh.me', 'ready')],
				},
			}),
			stats({ 'api.lvh.me': counted(100, 60) }),
			null,
		);
		expect(result.hosts[0].status).toBe('degraded');
	});
});

describe('filter, sort, group', () => {
	const result = model(
		topology({
			routes: [route('ok.lvh.me'), route('bad.lvh.me'), route('quiet.lvh.me')],
			tcpRoutes: [{ hostname: 'db.lvh.me', listenPort: 5432, target: 'pg:5432', source: 'traefik' }],
		}),
		stats({ 'ok.lvh.me': counted(10, 0), 'bad.lvh.me': counted(10, 9) }),
		null,
	);
	test('problems first by default sort', () => {
		expect(sortHosts(result.hosts, 'status', 'asc')[0].host).toBe('bad.lvh.me');
	});
	test('filters by problem, kind and search across host, target and container', () => {
		expect(filtered(result.hosts, view({ prob: 1 })).map((host) => host.host)).toEqual(['bad.lvh.me']);
		expect(filtered(result.hosts, view({ kind: 'tcp' })).map((host) => host.host)).toEqual(['db.lvh.me']);
		expect(filtered(result.hosts, view({ q: 'PG:5432' })).map((host) => host.host)).toEqual(['db.lvh.me']);
		expect(
			filtered(result.hosts, view({ stf: 'idle' }))
				.map((host) => host.host)
				.sort(),
		).toEqual(['db.lvh.me', 'quiet.lvh.me']);
	});
	test('groups by source with TCP apart', () => {
		const groups = groupHosts(result.hosts, view());
		expect(groups.map(([key]) => key)).toEqual(['pintle labels', 'TCP services']);
		expect(groupHosts(result.hosts, view({ grp: 'none' }))).toHaveLength(1);
	});
});

test('hostPath maps through the longest mount, and only on a path boundary', () => {
	const config = self({ container: { mounts: { '/config': '/home/u/.config/pintle', '/config/x': '/elsewhere' } } });
	expect(hostPath(config, '/config/routes.yaml')).toBe('/home/u/.config/pintle/routes.yaml');
	expect(hostPath(config, '/config/x/a')).toBe('/elsewhere/a');
	expect(hostPath(config, '/configs/a')).toBe('');
	expect(hostPath(null, '/config/a')).toBe('');
});

test('request failures exclude 499 and the time range is relative to now', () => {
	const at = (timestamp: number, status: number): ProxyRequest => ({
		timestamp,
		method: 'GET',
		hostname: 'a.lvh.me',
		path: '/',
		target: 't',
		status,
		durationMs: 5,
	});
	const list = [at(1000, 200), at(2000, 499), at(3000, 502), at(100_000, 404)];
	expect(reqFiltered(list, view({ fail: 1 }), 100_000).map((request) => request.status)).toEqual([502, 404]);
	expect(reqFiltered(list, view({ range: '1m' }), 100_000).map((request) => request.status)).toEqual([404]);
	expect(reqFiltered(list, view({ scls: '499' }), 100_000).map((request) => request.status)).toEqual([499]);
});

test('passTarget names an explicit host:port, and the fallback when Traefik is not found', () => {
	const explicit = topology({
		traefik: {
			ip: null,
			port: 0,
			domains: ['*.a.test', '*.b.test'],
			targets: { '*.a.test': '10.0.0.5:8443', '*.b.test': 'traefik' },
		},
	});
	expect(passTarget(explicit, '*.a.test')).toBe('10.0.0.5:8443');
	expect(passTarget(explicit, '*.b.test')).toBe('Traefik, not found: served by pintle instead');
});
