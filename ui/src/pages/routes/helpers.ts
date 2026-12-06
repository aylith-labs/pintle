import { ago, fmtN } from '../../format';
import { type HostPath, type HostStatus, type ModelHost, type RouteFilters, SRC, splitList } from '../../model';
import type { View } from '../../state';

/** Single-quotes a value for a POSIX shell, so a hostname from a label can never end the argument. */
export const shellQuote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** The command the "Copy test command" button puts on the clipboard. */
export function checkCommand(host: Pick<ModelHost, 'host' | 'kind' | 'listenPort'>): string {
	if (host.kind === 'tcp')
		return `openssl s_client -connect ${shellQuote(`${host.host}:${host.listenPort}`)} -servername ${shellQuote(host.host)}`;
	return `curl -sk -o /dev/null -w '%{http_code}\\n' ${shellQuote(`https://${host.host}/`)}`;
}

/** Several routes on one path are replicas of one service; on different paths they are separate paths. */
export const isPool = (paths: HostPath[]) => paths.length > 1 && paths.every((path) => path.path === paths[0].path);

export const nounFor = (paths: HostPath[]) => (isPool(paths) ? 'replicas' : 'paths');

/** The rule behind each status word, for the status hover card. */
export const STATUS_RULES: Partial<Record<HostStatus, string>> = {
	failing: 'Failing when more than half of the requests since start failed',
	errors: 'Some errors when more than 1 in 10 requests since start failed',
	ok: 'Answering while at most 1 in 10 requests since start failed',
};

/**
 * One plain sentence under the status word in its hover card. With figures, it states them and when the
 * last request came, since a status judged on figures since start can describe an hour-old burst.
 */
export function statusLede(
	host: Pick<ModelHost, 'status' | 'kind'> & Partial<Pick<ModelHost, 'stats'>>,
	now?: number,
): string {
	if (host.status === 'idle' && host.kind === 'tcp')
		return 'pintle relays TCP connections and keeps no figures for them, so there is nothing to judge.';
	if (host.status === 'idle' && host.kind === 'pass')
		return 'Traffic passes through to the other proxy untouched, so pintle keeps no figures for it.';
	const stats = host.stats;
	if (stats && now !== undefined && STATUS_RULES[host.status]) {
		const total = stats.totalRequests;
		return `${fmtN(stats.errorCount)} of ${fmtN(total)} ${total === 1 ? 'request' : 'requests'} since start failed. The last request came ${ago(stats.lastRequestAt, now)}.`;
	}
	const ledes: Record<HostStatus, string> = {
		notrouted: 'Declared under expect: in routes.yaml, but no container or file route answers for it.',
		down: 'Every replica fails its readiness probe, so pintle has nowhere to send requests.',
		degraded: 'A replica fails its readiness probe; pintle sends traffic only to the others.',
		failing: 'More than half of the requests since start failed.',
		errors: 'More than 1 in 10 requests since start failed.',
		ok: 'At most 1 in 10 requests since start failed.',
		idle: 'No requests since start, so there is nothing to judge yet.',
	};
	return ledes[host.status];
}

/** A duration for people: `740 ms`, `19.7 s`, `17 min`, `2 h 5 min`. */
export function readableMs(ms: number): string {
	if (ms < 1000) return `${Math.round(ms)} ms`;
	const seconds = ms / 1000;
	if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(2) : seconds.toFixed(1)} s`;
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min`;
	return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/** Filter option labels; a filter's pill says exactly what its option says. */
export const FILTER_LABELS: Record<'src' | 'kind' | 'stf', Record<string, string>> = {
	src: {
		docker: SRC.docker,
		traefik: SRC.traefik,
		caddy: SRC.caddy,
		static: SRC.static,
		passthrough: 'Passthrough',
		expect: 'Declared only',
	},
	kind: { http: 'HTTP', tcp: 'TCP', pass: 'Passthrough' },
	stf: {
		err: 'Failing, down or not routed',
		warn: 'Some errors or a replica down',
		ok: 'Answering',
		idle: 'Idle',
	},
};

export type FilterField = 'src' | 'kind' | 'stf';

/** One pill per active filter value; `key` is `field:value`. */
export function filterPills(view: Pick<View, FilterField>): { key: string; label: string }[] {
	const pills: { key: string; label: string }[] = [];
	for (const field of ['src', 'kind', 'stf'] as const) {
		for (const value of view[field] ? view[field].split(',') : []) {
			pills.push({ key: `${field}:${value}`, label: FILTER_LABELS[field][value] ?? SRC[value] ?? value });
		}
	}
	return pills;
}

const UNKNOWN_WORDS = ['unrouted', 'not routed', 'requests for unknown hosts'];

/**
 * Whether the "Requests for unknown hosts" row passes the search and filters. Its status is "Not routed",
 * so it files under the Status option "Failing, down or not routed" and counts toward Problems; it has
 * no source or kind, so any Source or Kind filter hides it.
 */
export function unknownRowMatches(present: boolean, view: RouteFilters): boolean {
	if (!present || view.src || view.kind) return false;
	const tones = splitList(view.stf);
	if (tones.length && !tones.includes('err')) return false;
	const query = view.q.toLowerCase();
	return !query || UNKNOWN_WORDS.some((word) => word.includes(query));
}

/** A search echoed back in a sentence: long enough to recognise, never long enough to break the layout. */
export const echo = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
