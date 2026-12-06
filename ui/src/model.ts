import type { View } from './state';
import type {
	BackendProbe,
	ExpectedHost,
	ProxyRequest,
	ProxySelf,
	ProxyStats,
	ProxyTopology,
	RouteSource,
	RouteStats,
} from './types';

export type HostKind = 'http' | 'tcp' | 'pass';
export type HostSource = RouteSource | 'passthrough' | 'expect';
export type HostStatus = 'notrouted' | 'down' | 'failing' | 'degraded' | 'errors' | 'ok' | 'idle';
export type Tone = 'err' | 'warn' | 'ok' | 'idle';

export type HostPath = {
	path: string;
	target: string;
	strip: boolean;
	container?: string;
	stats?: RouteStats;
};

export type ModelHost = {
	/** Unique per row: a TCP route can share its hostname with an HTTP host or another port. */
	key: string;
	/** The hostname; what selection (`view.host`) stores. */
	host: string;
	kind: HostKind;
	/** The first source; `sources` holds all of them. */
	source: HostSource;
	sources: HostSource[];
	containers: string[];
	/** Every route of the host, one per path or replica, in topology order. */
	paths: HostPath[];
	stats?: RouteStats;
	probes: BackendProbe[];
	expected?: ExpectedHost;
	listenPort?: number;
	/** Errors since start over requests since start; null with no requests. */
	rate: number | null;
	status: HostStatus;
	problem: boolean;
};

export type Model = {
	hosts: ModelHost[];
	/** The `(unrouted)` counter: requests for a hostname with no route. */
	unrouted?: RouteStats;
	uptime: number;
	total: number;
	/** Hosts with a problem, plus one when the unrouted counter is non-zero. */
	problems: number;
};

export const UNROUTED = '(unrouted)';

export const SRC: Record<string, string> = {
	docker: 'pintle labels',
	traefik: 'Traefik labels',
	caddy: 'Caddy labels',
	static: 'routes.yaml',
};
/** Severity: lower sorts first. Below 6 is a problem. */
export const SEV: Record<HostStatus, number> = {
	notrouted: 0,
	down: 1,
	failing: 2,
	degraded: 3,
	errors: 4,
	ok: 6,
	idle: 7,
};
export const STW: Record<HostStatus, string> = {
	notrouted: 'Not routed',
	down: 'All replicas down',
	failing: 'Failing',
	degraded: 'Replica down',
	errors: 'Some errors',
	ok: 'Answering',
	idle: 'Idle',
};
export const STC: Record<HostStatus, Tone> = {
	notrouted: 'err',
	down: 'err',
	failing: 'err',
	degraded: 'warn',
	errors: 'warn',
	ok: 'ok',
	idle: 'idle',
};

export function baseDomain(host: string): string {
	const parts = host.split('.');
	return parts.length <= 2 ? host : parts.slice(-2).join('.');
}

export function statusOf(host: Pick<ModelHost, 'expected' | 'source' | 'probes' | 'rate'>): HostStatus {
	const down = host.probes.filter((probe) => probe.state === 'down').length;
	if (host.expected && !host.expected.routed && host.source === 'expect') return 'notrouted';
	if (host.probes.length && down === host.probes.length) return 'down';
	if (down) return 'degraded';
	if (host.rate === null) return 'idle';
	if (host.rate > 0.5) return 'failing';
	if (host.rate > 0.1) return 'errors';
	return 'ok';
}

export function model(topology: ProxyTopology, stats: ProxyStats | null, self: ProxySelf | null): Model {
	const hostStats = stats?.hostStats ?? {};
	const edgeStats = stats?.edgeStats ?? {};
	const probes = topology.backendHealth?.backends ?? [];
	const expected = self?.expected ?? [];
	type Draft = Omit<ModelHost, 'rate' | 'status' | 'problem'>;
	const byHost = new Map<string, Draft>();
	for (const route of topology.routes ?? []) {
		let draft = byHost.get(route.hostname);
		if (!draft) {
			draft = {
				key: `http:${route.hostname}`,
				host: route.hostname,
				kind: 'http',
				source: route.source,
				sources: [],
				containers: [],
				paths: [],
				probes: [],
			};
			byHost.set(route.hostname, draft);
		}
		if (!draft.sources.includes(route.source)) draft.sources.push(route.source);
		if (route.containerName && !draft.containers.includes(route.containerName))
			draft.containers.push(route.containerName);
		draft.paths.push({
			path: route.path,
			target: route.target,
			strip: route.stripPath,
			container: route.containerName,
			stats: edgeStats[`${route.hostname}->${route.target}`],
		});
	}
	const drafts: Draft[] = [];
	for (const draft of byHost.values()) {
		draft.stats = hostStats[draft.host];
		draft.probes = probes.filter((probe) => probe.hostname === draft.host);
		draft.expected = expected.find((entry) => entry.host === draft.host);
		drafts.push(draft);
	}
	for (const route of topology.tcpRoutes ?? []) {
		drafts.push({
			key: `tcp:${route.hostname}:${route.listenPort}`,
			host: route.hostname,
			kind: 'tcp',
			source: route.source,
			sources: [route.source],
			containers: route.containerName ? [route.containerName] : [],
			paths: [{ path: `:${route.listenPort}`, target: route.target, strip: false, container: route.containerName }],
			listenPort: route.listenPort,
			probes: [],
		});
	}
	for (const domain of topology.traefik?.domains ?? []) {
		drafts.push({
			key: `pass:${domain}`,
			host: domain,
			kind: 'pass',
			source: 'passthrough',
			sources: ['passthrough'],
			containers: [],
			paths: [{ path: '*', target: passTarget(topology, domain), strip: false }],
			probes: [],
		});
	}
	for (const entry of expected) {
		if (entry.routed || byHost.has(entry.host)) continue;
		drafts.push({
			key: `expect:${entry.host}`,
			host: entry.host,
			kind: 'http',
			source: 'expect',
			sources: ['expect'],
			containers: [],
			paths: [],
			probes: [],
			expected: entry,
		});
	}
	const hosts: ModelHost[] = drafts.map((draft) => {
		const rate = draft.stats?.totalRequests ? draft.stats.errorCount / draft.stats.totalRequests : null;
		const status = statusOf({ ...draft, rate });
		return { ...draft, rate, status, problem: SEV[status] < 6 };
	});
	const unrouted = hostStats[UNROUTED];
	return {
		hosts,
		unrouted,
		uptime: self?.uptimeSec ?? stats?.uptime ?? 0,
		total: stats?.totalRequests ?? 0,
		problems: hosts.filter((host) => host.problem).length + (unrouted?.totalRequests ? 1 : 0),
	};
}

export function modeName(self: ProxySelf | null, topology?: ProxyTopology | null): string {
	if (self?.staticOnly) return 'Static-only';
	const inDocker = self ? self.inDocker : topology?.mode === 'docker';
	return inDocker ? 'Docker' : 'Host-native';
}

/** The facet value a host files under in the Source filter. */
export function sourceFacet(host: ModelHost): HostSource {
	return host.kind === 'pass' ? 'passthrough' : host.source;
}

export function srcLabel(host: ModelHost): string {
	if (host.kind === 'pass') return 'Passthrough';
	if (host.source === 'expect') return 'Declared only, under expect: in routes.yaml';
	const label = host.sources.map((source) => SRC[source] ?? source).join(', ');
	return host.kind === 'tcp' ? `${label} · TCP` : label;
}

export function hostMatches(host: ModelHost, query: string): boolean {
	if (!query) return true;
	const needle = query.toLowerCase();
	return (
		host.host.toLowerCase().includes(needle) ||
		host.paths.some(
			(path) => path.target.toLowerCase().includes(needle) || (path.container ?? '').toLowerCase().includes(needle),
		) ||
		host.containers.some((container) => container.toLowerCase().includes(needle))
	);
}

export const splitList = (value: string) => (value ? value.split(',') : []);

export type RouteFilters = Pick<View, 'q' | 'prob' | 'src' | 'kind' | 'stf'>;

export function filtered(hosts: ModelHost[], view: RouteFilters): ModelHost[] {
	const sources = splitList(view.src);
	const kinds = splitList(view.kind);
	const tones = splitList(view.stf);
	return hosts.filter(
		(host) =>
			hostMatches(host, view.q) &&
			(!view.prob || host.problem) &&
			(!sources.length || sources.includes(sourceFacet(host))) &&
			(!kinds.length || kinds.includes(host.kind)) &&
			(!tones.length || tones.includes(STC[host.status])),
	);
}

export type RouteColumn = 'host' | 'status' | 'source' | 'target' | 'rate' | 'reqs' | 'avg' | 'last' | 'cont';
export type RequestColumn = 'host' | 'path' | 'status' | 'ms' | 'when' | 'method' | 'size' | 'target';
export type ColumnDef = { label: string; short?: string; lock?: boolean; right?: boolean };

export const RCOLS: Record<RouteColumn, ColumnDef> = {
	host: { label: 'Host', lock: true },
	status: { label: 'Status' },
	source: { label: 'Source' },
	target: { label: 'Target' },
	rate: { label: 'Errors (since start)', short: 'Errors', right: true },
	reqs: { label: 'Requests', right: true },
	avg: { label: 'Avg time', right: true },
	last: { label: 'Last request' },
	cont: { label: 'Container' },
};
export const RQCOLS: Record<RequestColumn, ColumnDef> = {
	host: { label: 'Host', lock: true },
	path: { label: 'Path' },
	status: { label: 'Status', right: true },
	ms: { label: 'Duration (ms)', right: true },
	when: { label: 'When' },
	method: { label: 'Method' },
	size: { label: 'Size (bytes)', right: true },
	target: { label: 'Target' },
};
export const ROUTE_PRESETS: Record<string, string> = {
	Essential: 'host,status,source,target,rate',
	'All columns': 'host,status,source,target,rate,reqs,avg,last,cont',
};
export const REQUEST_PRESETS: Record<string, string> = {
	Essential: 'host,path,status,ms,when',
	'All columns': 'host,method,path,status,ms,size,when,target',
};
/** The column set under 760 px, chosen in JS rather than hidden with CSS. */
export const PHONE_COLS = { routes: 'host,status,rate', requests: 'host,status,when' };
/** Columns sorted descending on first click. */
export const ROUTE_DESC_FIRST: RouteColumn[] = ['rate', 'reqs', 'avg', 'last'];
export const REQUEST_DESC_FIRST: RequestColumn[] = ['when', 'ms', 'size', 'status'];

/** Where a passthrough domain's connections go, in words; an unreachable target falls back to pintle's HTTPS server. */
export function passTarget(topology: ProxyTopology, domain: string): string {
	const target = topology.traefik?.targets?.[domain] ?? 'traefik';
	if (target !== 'traefik') return target;
	const { ip, port } = topology.traefik;
	return ip ? `Traefik ${ip}:${port}` : 'Traefik, not found: served by pintle instead';
}

export function sortHosts(list: ModelHost[], sort: string, dir: string): ModelHost[] {
	const sign = dir === 'asc' ? 1 : -1;
	const value = (host: ModelHost): string | number => {
		switch (sort as RouteColumn) {
			case 'host':
				return host.host;
			case 'source':
				return srcLabel(host);
			case 'target':
				return host.paths[0]?.target ?? '';
			case 'rate':
				return host.rate ?? -1;
			case 'reqs':
				return host.stats?.totalRequests ?? -1;
			case 'avg':
				return host.stats?.avgDurationMs ?? -1;
			case 'last':
				return host.stats?.lastRequestAt ?? 0;
			case 'cont':
				return host.containers[0] ?? '';
			default:
				return SEV[host.status] * 1e9 - (host.rate ?? 0) * 1e6;
		}
	};
	return list.slice().sort((left, right) => {
		const leftValue = value(left);
		const rightValue = value(right);
		const order =
			typeof leftValue === 'string' ? leftValue.localeCompare(String(rightValue)) : leftValue - Number(rightValue);
		return order * sign || left.host.localeCompare(right.host) || left.key.localeCompare(right.key);
	});
}

export type Grouping = 'none' | 'source' | 'domain' | 'prefix' | 'status';
export const GROUPINGS: Record<Grouping, string> = {
	none: 'None',
	source: 'Source',
	domain: 'Domain',
	prefix: 'Name prefix',
	status: 'Status',
};

export function groupKey(host: ModelHost, grp: string): string {
	switch (grp as Grouping) {
		case 'source':
			if (host.kind === 'pass') return 'Passthrough';
			if (host.kind === 'tcp') return 'TCP services';
			if (host.source === 'expect') return 'Declared, not routed';
			return SRC[host.source] ?? host.source;
		case 'domain':
			return baseDomain(host.host);
		case 'prefix':
			return host.host.split('.')[0].split('-')[0];
		case 'status':
			return STW[host.status];
		default:
			return '';
	}
}

/** Sorted hosts split into groups; one unnamed group when `grp` is `none`. */
export function groupHosts(list: ModelHost[], view: Pick<View, 'grp' | 'sort' | 'dir'>): [string, ModelHost[]][] {
	const sorted = sortHosts(list, view.sort, view.dir);
	if (view.grp === 'none') return [['', sorted]];
	const groups = new Map<string, ModelHost[]>();
	for (const host of sorted) {
		const key = groupKey(host, view.grp);
		const members = groups.get(key);
		if (members) members.push(host);
		else groups.set(key, [host]);
	}
	return [...groups.entries()].sort((left, right) =>
		view.grp === 'status' ? SEV[left[1][0].status] - SEV[right[1][0].status] : left[0].localeCompare(right[0]),
	);
}

/** Maps a path inside the container to the host path via the longest matching mount; '' when none. */
export function hostPath(self: ProxySelf | null, path: string): string {
	const mounts = self?.container?.mounts ?? {};
	let best = '';
	for (const inside of Object.keys(mounts)) {
		if ((path === inside || path.startsWith(`${inside}/`)) && inside.length > best.length) best = inside;
	}
	return best ? mounts[best] + path.slice(best.length) : '';
}

/** A request's identity across polls; the API carries no id. */
export function requestId(request: ProxyRequest): string {
	return `${request.timestamp}|${request.method}|${request.hostname}|${request.path}|${request.status}|${request.durationMs}`;
}

/** A failure is status 400 and up, except 499 (the client closed the connection first). */
/** Matches the backend's error count: 400 and up except client-closed 499, plus any aborted request. */
export const isFailure = (request: { status: number; aborted?: boolean }) =>
	(request.status >= 400 && request.status !== 499) || !!request.aborted;

export function statusClass(status: number): string {
	if (status === 499) return 's499';
	if (status >= 500) return 's5';
	if (status >= 400) return 's4';
	if (status >= 300) return 's3';
	return '';
}

export const RANGE_MS: Record<string, number> = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3 };

export type RequestFilters = Pick<View, 'rq' | 'fail' | 'meth' | 'scls' | 'dur' | 'range'>;

export function requestClass(status: number): string {
	return status === 499 ? '499' : `${String(status)[0]}xx`;
}

export function reqFiltered(requests: ProxyRequest[], view: RequestFilters, now: number = Date.now()): ProxyRequest[] {
	const query = view.rq.toLowerCase();
	const methods = splitList(view.meth);
	const classes = splitList(view.scls);
	return requests.filter(
		(request) =>
			(!query || request.hostname.toLowerCase().includes(query) || request.path.toLowerCase().includes(query)) &&
			(!view.fail || isFailure(request)) &&
			(!methods.length || methods.includes(request.method)) &&
			(!classes.length || classes.includes(requestClass(request.status))) &&
			(!view.dur ||
				(view.dur === 'lt100'
					? request.durationMs < 100
					: view.dur === 'lt1s'
						? request.durationMs < 1000
						: request.durationMs >= 1000)) &&
			(!view.range || !RANGE_MS[view.range] || now - request.timestamp <= RANGE_MS[view.range]),
	);
}

export function sortReq(list: ProxyRequest[], sort: string, dir: string): ProxyRequest[] {
	const sign = dir === 'asc' ? 1 : -1;
	const value = (request: ProxyRequest): string | number => {
		switch (sort as RequestColumn) {
			case 'host':
				return request.hostname;
			case 'path':
				return request.path;
			case 'status':
				return request.status;
			case 'ms':
				return request.durationMs;
			case 'method':
				return request.method;
			case 'size':
				return request.bytes ?? 0;
			case 'target':
				return request.target;
			default:
				return request.timestamp;
		}
	};
	return list.slice().sort((left, right) => {
		const leftValue = value(left);
		const rightValue = value(right);
		const order =
			typeof leftValue === 'string' ? leftValue.localeCompare(String(rightValue)) : leftValue - Number(rightValue);
		return order * sign || right.timestamp - left.timestamp;
	});
}
