import { Fragment, type ReactNode } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { CopyButton } from '../../components/ui/CopyButton';
import { Icon } from '../../components/ui/Icon';
import { KvGrid, type KvRow } from '../../components/ui/KvGrid';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tip } from '../../components/ui/Tip';
import { abs, ago, fmtN, pct } from '../../format';
import { useRequests } from '../../hooks';
import { hostPath, type ModelHost, STC, srcLabel, statusClass } from '../../model';
import { navigate } from '../../state';
import type { ProxySelf, RouteStats } from '../../types';
import { checkCommand, isPool, readableMs } from './helpers';
import { StatusCell, UnroutedStatus } from './StatusCell';

const LATEST = 8;

/** Phones get a Back arrow (the pane covers the list); wider screens a close button. Escape closes it too. */
function Heading({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
	return (
		<div className="dt-title">
			<IconButton className="back" icon="back" label="Back to hosts" onClick={onBack} />
			<h2 tabIndex={-1}>{title}</h2>
			{children}
			<IconButton className="close" icon="x" label="Close details" tip="Close details (Esc)" onClick={onBack} />
		</div>
	);
}

type Props = { host: ModelHost; self: ProxySelf | null; now: number; onBack: () => void };

export function HostDetail({ host, self, now, onBack }: Props) {
	const stats = host.stats;
	const downProbes = host.probes.filter((probe) => probe.state === 'down').length;
	return (
		<>
			<div className="dt-head">
				<Heading title={host.host} onBack={onBack} />
				<div className="dt-sub">
					<StatusCell host={host} now={now} />
					{stats && <span className="muted">Last request {ago(stats.lastRequestAt, now)}</span>}
				</div>
				<div className="dt-acts">
					{host.kind === 'http' && host.paths.length > 0 && (
						<a className="btn" href={`https://${host.host}/`} target="_blank" rel="noopener noreferrer">
							<Icon name="ext" size={14} />
							Open site
						</a>
					)}
					<CopyButton
						text={checkCommand(host)}
						label={host.kind === 'tcp' ? 'Copy TLS test command' : 'Copy test command'}
					/>
					{host.kind === 'http' && (
						<Button onClick={() => navigate('requests', { rq: host.host })}>Show its requests</Button>
					)}
				</div>
			</div>
			{(host.status === 'degraded' || host.status === 'down') && (
				<div className="dt-sec">
					<Callout tone={STC[host.status] === 'err' ? 'err' : 'warn'}>
						<p>
							<b>
								{downProbes} of {host.probes.length} {downProbes === 1 ? 'replicas fails its' : 'replicas fail their'}{' '}
								readiness probe.
							</b>
						</p>
						<p>
							pintle stops sending traffic to a replica whose probe fails and resumes when it passes. Errors since start
							include requests sent before the probe noticed.
						</p>
					</Callout>
				</div>
			)}
			{host.status === 'notrouted' && host.expected && (
				<div className="dt-sec">
					<Callout tone="err">
						<p>
							<b>Declared in routes.yaml but nothing routes it.</b>
						</p>
						{host.expected.why && <p>{host.expected.why}</p>}
						{host.expected.project && (
							<p className="muted">
								Project: <code>{host.expected.project}</code>
							</p>
						)}
					</Callout>
				</div>
			)}
			<div className="dt-sec">
				<h3>Route</h3>
				<KvGrid rows={routeRows(host, self)} />
			</div>
			{host.paths.length > 0 && host.kind !== 'pass' && <PathsSection host={host} />}
			{host.kind === 'http' && host.paths.length > 0 && <LatestRequests host={host.host} now={now} />}
		</>
	);
}

function routeRows(host: ModelHost, self: ProxySelf | null): KvRow[] {
	const stats = host.stats;
	// The path on this machine when pintle knows it; inside a container, say so rather than pass it off as a host path.
	const onHost = self?.routesFileHost || hostPath(self, self?.routesFile ?? '');
	const routesFile = onHost || self?.routesFile;
	const inContainer = !onHost && !!self?.inDocker;
	const rows: KvRow[] = [
		[
			'Defined by',
			<>
				{srcLabel(host)}
				{host.containers.length > 0 && (
					<>
						{' '}
						on <code>{host.containers.join(', ')}</code>
					</>
				)}
				{host.sources.includes('static') && routesFile && (
					<>
						{' '}
						in <code>{breakable(routesFile)}</code>
						{inContainer && <span className="faint"> inside the container</span>}
					</>
				)}
			</>,
		],
	];
	if (stats) {
		rows.push(
			['Requests', `${fmtN(stats.totalRequests)} since start`, 'num'],
			[
				'Errors',
				<>
					{fmtN(stats.errorCount)}
					{host.rate !== null && ` (${pct(host.rate)})`}{' '}
					<span className="faint">not counting 499, closed by the client</span>
				</>,
				'num',
			],
			[
				'Avg response',
				<>
					{readableMs(stats.avgDurationMs)} since start
					{stats.avgDurationMs > 10_000 && (
						<>
							<br />
							<span className="faint">Long-lived connections (WebSocket, streaming) raise it</span>
						</>
					)}
				</>,
				'num',
			],
		);
	} else if (host.kind === 'tcp') {
		rows.push(['Listens on', `:${host.listenPort}`, 'num']);
	} else if (host.kind === 'pass') {
		rows.push(['Traffic', 'Passes through untouched; pintle sees no requests']);
	} else rows.push(['Requests', 'None since start']);
	if (host.expected)
		rows.push([
			'Declared',
			<>
				<code>expect:</code> {host.expected.why ?? 'listed with no reason'}
			</>,
		]);
	return rows;
}

/** A path or URL with break chances after each slash and before a port, so a narrow pane never splits "/api". */
function breakable(text: string): ReactNode {
	const parts = text.split(/(?<=[^/]\/|\/\/)(?!\/)|(?=:\d+)/);
	let offset = 0;
	return parts.map((part) => {
		const at = offset;
		offset += part.length;
		return (
			<Fragment key={at}>
				{at > 0 && <wbr />}
				{part}
			</Fragment>
		);
	});
}

function PathsSection({ host }: { host: ModelHost }) {
	const pool = isPool(host.paths);
	const probed = host.probes.map((probe) => probe.lastCheckAgeMs).filter((age): age is number => age !== null);
	const capped = host.probes.some((probe) => probe.ageCapped);
	const withProbes = host.probes.length > 0;
	return (
		<div className="dt-sec">
			<h3>
				{pool ? 'Replicas' : 'Paths'} <span className="cnt">{host.paths.length}</span>
				{probed.length > 0 && (
					<span className="faint note">
						probed {capped ? 'over ' : ''}
						{Math.round(Math.max(...probed) / 1000)}s ago
					</span>
				)}
			</h3>
			<table className="mini rt-paths">
				<thead>
					<tr>
						<th>Path</th>
						<th>Target</th>
						<th className="r">Requests</th>
						<th className="r">Errors</th>
						{withProbes && <th>Probe</th>}
					</tr>
				</thead>
				<tbody>
					{host.paths.map((path, index) => {
						const probe = host.probes.find((candidate) => path.target.startsWith(candidate.targetOrigin));
						const tone = probe?.state === 'down' ? 'err' : probe?.state === 'ready' ? 'ok' : 'idle';
						const word = probe?.state === 'down' ? 'Down' : probe?.state === 'ready' ? 'Ready' : 'Not yet probed';
						return (
							// biome-ignore lint/suspicious/noArrayIndexKey: several routes may share a path and a target
							<tr key={index}>
								<td className="wrap path">
									<code>{breakable(path.path)}</code>
									{path.strip && <span className="faint"> strip</span>}
								</td>
								<td className="wrap path">
									<code>{breakable(pool && withProbes ? path.target.replace(/^https?:\/\//, '') : path.target)}</code>
									{path.container && (
										<>
											<br />
											<span className="faint mono">{path.container}</span>
										</>
									)}
								</td>
								<td className="r">{path.stats ? fmtN(path.stats.totalRequests) : '—'}</td>
								<td className="r">{path.stats ? fmtN(path.stats.errorCount) : '—'}</td>
								{withProbes && (
									<td>
										{probe ? (
											<span className={`st ${tone}`}>
												<span className={`dot ${tone}`} />
												{word}
											</span>
										) : (
											'—'
										)}
									</td>
								)}
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

function LatestRequests({ host, now }: { host: string; now: number }) {
	const read = useRequests(true);
	const all = read.data;
	const recent = (all ?? [])
		.filter((request) => request.hostname === host)
		.sort((left, right) => right.timestamp - left.timestamp)
		.slice(0, LATEST);
	return (
		<div className="dt-sec">
			<h3>
				Latest requests{' '}
				{all ? recent.length > 0 && <span className="cnt">{recent.length}</span> : <span className="cnt">…</span>}
			</h3>
			{!all ? (
				read.failure ? (
					<p className="muted none">Could not read the request list: {read.failure}</p>
				) : (
					<Skeleton height="4.5em" />
				)
			) : recent.length ? (
				<table className="mini">
					<thead>
						<tr>
							<th>When</th>
							<th>Path</th>
							<th className="r">Status</th>
							<th className="r">Time (ms)</th>
						</tr>
					</thead>
					<tbody>
						{recent.map((request) => (
							<tr
								key={`${request.timestamp}|${request.method}|${request.path}|${request.status}|${request.durationMs}`}
							>
								<td className="when">
									<Tip text={abs(request.timestamp)}>
										<span>{ago(request.timestamp, now)}</span>
									</Tip>
								</td>
								<td className="wrap path">
									<code>{breakable(request.path)}</code>
								</td>
								<td className={`r ${statusClass(request.status)}`}>{request.status}</td>
								<td className="r">{fmtN(Math.round(request.durationMs))}</td>
							</tr>
						))}
					</tbody>
				</table>
			) : (
				<p className="muted none">
					None among the last {fmtN(all.length)} requests pintle kept. Its totals above cover the whole run.
				</p>
			)}
		</div>
	);
}

export function UnroutedDetail({ stats, now, onBack }: { stats: RouteStats; now: number; onBack: () => void }) {
	return (
		<>
			<div className="dt-head">
				<Heading title="Requests for unknown hosts" onBack={onBack} />
				<div className="dt-sub">
					<UnroutedStatus stats={stats} now={now} />
				</div>
			</div>
			<div className="dt-sec">
				<KvGrid
					rows={[
						['Since start', `${fmtN(stats.totalRequests)} requests`, 'num'],
						[
							'Last one',
							<>
								{ago(stats.lastRequestAt, now)} <span className="faint">{abs(stats.lastRequestAt)}</span>
							</>,
						],
						['Answered', '404 from pintle; no upstream was tried'],
						['Which hostnames', 'Recent ones show in Requests as 404s with no target; this counter keeps no names'],
					]}
				/>
			</div>
			<div className="dt-sec">
				<h3>Usual causes</h3>
				<Callout>
					<ul className="causes">
						<li>A container stopped, so its labels left with it.</li>
						<li>A typo in the hostname, or a host declared on another machine.</li>
						<li>A browser tab still polling a host that was renamed.</li>
					</ul>
				</Callout>
			</div>
			<div className="dt-sec">
				<Button
					onClick={() =>
						navigate('requests', {
							rq: '',
							scls: '4xx',
							meth: '',
							dur: '',
							range: '',
							fail: 0,
							req: '',
							rsort: 'when',
							rdir: 'desc',
						})
					}
				>
					Show 4xx requests, newest first
				</Button>
			</div>
		</>
	);
}
