import { type HostPath, type HostStatus, type ModelHost, SRC } from '../../model';
import type { View } from '../../state';

/** Single-quotes a value for a POSIX shell, so a hostname from a label can never end the argument. */
export const shellQuote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** The command the "Copy curl check" / "Copy TLS check" button puts on the clipboard. */
export function checkCommand(host: Pick<ModelHost, 'host' | 'kind' | 'listenPort'>): string {
	if (host.kind === 'tcp')
		return `openssl s_client -connect ${shellQuote(`${host.host}:${host.listenPort}`)} -servername ${shellQuote(host.host)}`;
	return `curl -sk -o /dev/null -w '%{http_code}\\n' ${shellQuote(`https://${host.host}/`)}`;
}

/** Several routes on one path are replicas of one service; on different paths they are separate paths. */
export const isPool = (paths: HostPath[]) => paths.length > 1 && paths.every((path) => path.path === paths[0].path);

export const nounFor = (paths: HostPath[]) => (isPool(paths) ? 'replicas' : 'paths');

/** One plain sentence under the status word in its hover card: the rule that produced it. */
export function statusLede(host: Pick<ModelHost, 'status' | 'kind'>): string {
	if (host.status === 'idle' && host.kind === 'tcp')
		return 'pintle relays TCP connections and keeps no figures for them, so there is nothing to judge.';
	if (host.status === 'idle' && host.kind === 'pass')
		return 'Traffic passes through to the other proxy untouched, so pintle keeps no figures for it.';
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

const FILTER_LABELS: Record<string, string> = {
	passthrough: 'Passthrough',
	expect: 'Declared only',
	http: 'HTTP',
	tcp: 'TCP',
	pass: 'Passthrough',
	err: 'Failing',
	warn: 'Degraded',
	ok: 'Answering',
	idle: 'Idle',
};

export type FilterField = 'src' | 'kind' | 'stf';

/** One pill per active filter value; `key` is `field:value`. */
export function filterPills(view: Pick<View, FilterField>): { key: string; label: string }[] {
	const pills: { key: string; label: string }[] = [];
	for (const field of ['src', 'kind', 'stf'] as const) {
		for (const value of view[field] ? view[field].split(',') : []) {
			const label = field === 'src' ? (SRC[value] ?? FILTER_LABELS[value]) : FILTER_LABELS[value];
			pills.push({ key: `${field}:${value}`, label: label ?? value });
		}
	}
	return pills;
}
