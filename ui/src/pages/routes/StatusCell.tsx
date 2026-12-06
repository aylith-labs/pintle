import { HoverCard, type HoverRow } from '../../components/ui/HoverCard';
import { ago, fmtN, pct } from '../../format';
import { type ModelHost, STC, STW } from '../../model';
import type { RouteStats } from '../../types';
import { statusLede } from './helpers';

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
	if (stats) {
		rows.push(
			[
				'Errors since start',
				`${fmtN(stats.errorCount)} of ${fmtN(stats.totalRequests)}${host.rate === null ? '' : ` (${pct(host.rate)})`}`,
			],
			['Not counted', '499 client-closed'],
			['Last request', ago(stats.lastRequestAt, now)],
		);
	} else if (host.kind === 'tcp') rows.push(['Traffic', 'pintle keeps no per-connection figures for TCP']);
	else if (host.kind === 'pass') rows.push(['Traffic', 'Not seen: the connection goes straight through']);
	else if (!rows.length) rows.push(['Requests since start', 'none']);
	return rows;
}

/** Dot and status word; hovering or focusing it explains the word and the figures behind it. */
export function StatusCell({ host, now }: { host: ModelHost; now: number }) {
	const tone = STC[host.status];
	return (
		<HoverCard title={STW[host.status]} lede={statusLede(host)} rows={statusRows(host, now)} className={`st ${tone}`}>
			<span className={`dot ${tone}`} />
			{STW[host.status]}
		</HoverCard>
	);
}

export function UnroutedStatus({ stats, now }: { stats: RouteStats; now: number }) {
	return (
		<HoverCard
			title="Not routed"
			lede="Requests arrived for a hostname pintle has no route for, and were answered with 404."
			rows={[
				['Since start', `${fmtN(stats.totalRequests)} requests`],
				['Last', ago(stats.lastRequestAt, now)],
				[
					'Which hosts',
					<span key="which">
						Recent ones are in Requests; the counter keeps no names <span className="nb">needs backend</span>
					</span>,
				],
			]}
			className="st err"
		>
			<span className="dot err" />
			Not routed
		</HoverCard>
	);
}
