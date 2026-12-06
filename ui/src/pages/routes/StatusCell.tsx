import { HoverCard, type HoverRow } from '../../components/ui/HoverCard';
import { ago, fmtN, pct } from '../../format';
import { type ModelHost, STC, STW } from '../../model';
import type { RouteStats } from '../../types';
import { STATUS_RULES, statusLede } from './helpers';

export function statusRows(host: ModelHost, now: number): HoverRow[] {
	const stats = host.stats;
	const rows: HoverRow[] = [];
	if (host.expected && !host.expected.routed) {
		rows.push([
			'Declared in',
			<span key="in">
				routes.yaml <code>expect:</code>
			</span>,
		]);
		if (host.expected.why) rows.push(['Why', host.expected.why]);
		if (host.expected.project) rows.push(['Project', <code key="project">{host.expected.project}</code>]);
	}
	if (host.probes.length) {
		const ready = host.probes.filter((probe) => probe.state === 'ready').length;
		rows.push(['Readiness probes', `${ready} of ${host.probes.length} ready`]);
	}
	const rule = STATUS_RULES[host.status];
	if (stats && rule) {
		// The lede already states the counts and the last request; the grid adds the rule and its exception.
		rows.push(['Rule', rule], ['Not counted', '499, closed by the client']);
	} else if (stats) {
		rows.push(
			[
				'Errors since start',
				`${fmtN(stats.errorCount)} of ${fmtN(stats.totalRequests)}${host.rate === null ? '' : ` (${pct(host.rate)})`}`,
			],
			['Not counted', '499, closed by the client'],
			['Last request', ago(stats.lastRequestAt, now)],
		);
	} else if (host.kind === 'tcp') rows.push(['Traffic', 'pintle keeps no per-connection figures for TCP']);
	else if (host.kind === 'pass') rows.push(['Traffic', 'Not seen: the connection goes straight through']);
	else if (!rows.length) rows.push(['Requests since start', 'none']);
	return rows;
}

/**
 * A row's status trigger: hover opens its card, but it is no Tab stop (`inRow`), so a host costs one
 * Tab; the details pane carries the same facts and its copy stays focusable.
 */
function rowTrigger(tone: string, word: string) {
	return (
		<button type="button" tabIndex={-1} className={`hc-trigger st ${tone}`}>
			<span className={`dot ${tone}`} />
			{word}
		</button>
	);
}

/** Dot and status word; hovering or focusing it explains the word and the figures behind it. */
export function StatusCell({ host, now, inRow = false }: { host: ModelHost; now: number; inRow?: boolean }) {
	const tone = STC[host.status];
	return (
		<HoverCard
			title={STW[host.status]}
			lede={statusLede(host, now)}
			rows={statusRows(host, now)}
			className={`st ${tone}`}
			trigger={inRow ? rowTrigger(tone, STW[host.status]) : undefined}
		>
			<span className={`dot ${tone}`} />
			{STW[host.status]}
		</HoverCard>
	);
}

export function UnroutedStatus({ stats, now, inRow = false }: { stats: RouteStats; now: number; inRow?: boolean }) {
	return (
		<HoverCard
			title="Not routed"
			lede="Requests arrived for a hostname pintle has no route for, and were answered with 404."
			rows={[
				['Since start', `${fmtN(stats.totalRequests)} requests`],
				['Last', ago(stats.lastRequestAt, now)],
				['Which hosts', 'Recent ones show in Requests as 404s; this counter keeps no names'],
			]}
			className="st err"
			trigger={inRow ? rowTrigger('err', 'Not routed') : undefined}
		>
			<span className="dot err" />
			Not routed
		</HoverCard>
	);
}
