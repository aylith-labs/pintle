import type { MouseEvent, ReactNode } from 'react';
import { CopyButton } from '../components/ui/CopyButton';
import { KvGrid } from '../components/ui/KvGrid';
import { abs, dur } from '../format';
import { hostPath, modeName, passTarget } from '../model';
import { buildHash, getView, navigate } from '../state';
import type { ProxySelf } from '../types';
import { certNames, TrafficPath } from './system/TrafficPath';
import type { PageProps } from './types';
import './system/system.css';

const code = (text: string) => <code>{text}</code>;
const unknown = <span className="faint">unknown</span>;
/** What a fact reads before `/api/self` has answered once: never a default dressed up as a fact. */
const notKnown = <span className="muted">Not known yet: pintle has not reported it.</span>;

/** pintle's start time, kept across polls and tab switches. Only a new successful read can move it (a
 * failing read re-renders the old one), and only by more than poll and rounding slack: a real restart. */
let knownStart: number | null = null;
let readFor: ProxySelf | null = null;
const START_SLACK_MS = 10_000;
function startOf(self: ProxySelf): number {
	if (self === readFor && knownStart !== null) return knownStart;
	readFor = self;
	const estimate = Date.now() - self.uptimeSec * 1000;
	if (knownStart === null || Math.abs(estimate - knownStart) > START_SLACK_MS) knownStart = estimate;
	return knownStart;
}

/** The command that validates the routes file where pintle reads it. */
function checkCommand(self: ProxySelf, hostFile: string): string {
	if (self.inDocker && !self.staticOnly) {
		const dir = self.container.workingDir;
		return `${dir ? `cd ${dir} && ` : ''}docker compose exec pintle /pintle check --routes-file ${self.routesFile}`;
	}
	return `pintle check --routes-file ${hostFile || self.routesFile}`;
}

/** A same-app link to one host on Routes: a real href for new-tab clicks, client-side on a plain click. */
function HostLink({ host }: { host: string }) {
	const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		navigate('routes', { host });
	};
	return (
		<a className="hostlink mono" href={buildHash('routes', { ...getView(), host })} onClick={onClick}>
			{host}
		</a>
	);
}

function Section({
	title,
	count,
	note,
	span,
	children,
}: {
	title: string;
	count?: number;
	note?: string;
	/** `all`: a full row; `two`: two columns once the grid has three or more. */
	span?: 'all' | 'two';
	children: ReactNode;
}) {
	return (
		<section className={span ? `span-${span}` : undefined}>
			<header>
				<h2>{title}</h2>
				{count !== undefined && <span className="cnt">{count}</span>}
				{note && <span className="note muted">{note}</span>}
			</header>
			<div className="in">{children}</div>
		</section>
	);
}

function Command({ text, label }: { text: string; label: string }) {
	return (
		<div className="cmd">
			<code>{text}</code>
			<CopyButton variant="ghost" text={text} label="Copy" aria-label={label} />
		</div>
	);
}

const state = (ok: boolean, yes: string, no: string) => (
	<span className={`st ${ok ? 'ok' : 'err'}`}>
		<span className={`dot ${ok ? 'ok' : 'err'}`} />
		{ok ? yes : no}
	</span>
);

export function SystemPage({ topology, self, model }: PageProps) {
	const startedAt = self ? startOf(self) : 0;
	const routesHost = self?.routesFileHost || hostPath(self, self?.routesFile ?? '');
	const certsHost = self?.certsDirHost || hostPath(self, self?.certsDir ?? '');
	const expected = self ? (self.expected ?? []) : null;
	const staticRoutes = (topology.routes ?? []).filter((route) => route.source === 'static').length;
	const health = topology.backendHealth;
	const passthrough = topology.traefik.domains ?? [];
	const mode = modeName(self, topology);
	const certList = !self ? (
		notKnown
	) : self.certDomains?.length ? (
		certNames(self)
	) : (
		<span className="faint">none loaded</span>
	);

	return (
		<div className="sys">
			<Section title="Runtime">
				{self ? (
					<KvGrid
						rows={[
							[
								'How it runs',
								<>
									<b>{mode}</b>
									{self.staticOnly ? (
										<>
											{' on '}
											{code(self.loopbackAddress ?? '')} — routes.yaml only: no Docker discovery, TCP or SNI router
										</>
									) : self.inDocker ? null : (
										' (port redirect via iptables or pfctl)'
									)}
								</>,
							],
							self.inDocker && [
								'Container',
								<>
									{code(self.container.containerName ?? '—')} in compose project{' '}
									{code(self.container.composeProject ?? '—')}
								</>,
							],
							self.inDocker && ['Compose directory', code(self.container.workingDir || '—')],
							self.inDocker && ['Docker network', code(self.dockerNetwork)],
							['Version', code(self.version)],
							[
								'Running since',
								<>
									{abs(startedAt)} <span className="muted">({dur(self.uptimeSec)})</span>
								</>,
							],
							[
								'Base domain',
								<>
									{code(`*.${self.baseDomain}`)}, dashboard at {code(self.dashboardHost)}
								</>,
							],
							[
								'Labels read',
								<>
									{(self.labelDialects ?? []).map((dialect, index) => (
										<span key={dialect}>
											{index > 0 && ' then '}
											{code(dialect)}
										</span>
									))}{' '}
									<span className="faint">(first match wins)</span>
								</>,
							],
							!!self.pidHostNote && [
								'Seen from the host',
								<span key="pid" className="muted">
									This container shows up in the host's process list as {code('pintle')}; it is not a second copy
									running.
								</span>,
							],
						]}
					/>
				) : (
					<KvGrid
						rows={[
							['How it runs', <b key="mode">{mode}</b>],
							[
								'Other facts',
								<span key="facts" className="muted">
									pintle has not reported its runtime facts yet.
								</span>,
							],
						]}
					/>
				)}
			</Section>

			<Section title="Traffic path" note="ports as running now" span="two">
				<div className="path">
					<TrafficPath self={self} topology={topology} model={model} />
				</div>
				{passthrough.length ? (
					<p className="muted">
						Passthrough:{' '}
						{passthrough.map((domain) => (
							<span key={domain}>
								{code(domain)} → {passTarget(topology, domain)}{' '}
							</span>
						))}
						{!topology.sniRouter && '(waits for a restart)'}
					</p>
				) : (
					<p className="muted">No passthrough domains: the HTTPS server owns port 443 directly.</p>
				)}
			</Section>

			<Section title="Routes file">
				{self ? (
					<>
						<KvGrid
							rows={[
								[self.inDocker ? 'In the container' : 'Path', code(self.routesFile)],
								self.inDocker && ['On this machine', routesHost ? code(routesHost) : unknown],
								[
									'Defines',
									`${staticRoutes} HTTP ${staticRoutes === 1 ? 'route' : 'routes'}, ${expected?.length ?? 0} expected ${expected?.length === 1 ? 'host' : 'hosts'}`,
								],
							]}
						/>
						<div className="cmd-after">
							<Command text={checkCommand(self, routesHost)} label="Copy the routes file check command" />
						</div>
					</>
				) : (
					<KvGrid
						rows={[
							['File', notKnown],
							['Defines', `${staticRoutes} HTTP ${staticRoutes === 1 ? 'route' : 'routes'}`],
						]}
					/>
				)}
			</Section>

			<Section title="Expected hosts" count={expected?.length}>
				{!expected ? (
					<p className="muted">Not known yet: pintle has not reported it.</p>
				) : expected.length ? (
					<table className="mini exp">
						<thead>
							<tr>
								<th>Host</th>
								<th>Routed</th>
								<th className="why">Why it must be up</th>
							</tr>
						</thead>
						<tbody>
							{expected.map((entry) => {
								const why = (
									<>
										{entry.why}
										{entry.project && <span className="faint mono proj">{entry.project}</span>}
									</>
								);
								return (
									<tr key={entry.host}>
										<td className="wrap">
											<HostLink host={entry.host} />
											<div className="why-in">{why}</div>
										</td>
										<td>{state(entry.routed, 'Yes', 'No')}</td>
										<td className="wrap why">{why}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				) : (
					<p className="muted">
						None declared. Add an {code('expect:')} entry to routes.yaml for a host that must always be up.
					</p>
				)}
			</Section>

			<Section title="Certificates">
				<KvGrid
					rows={[
						['Loaded for', certList],
						[
							'Directory',
							self ? (
								<>
									{code(certsHost || self.certsDir || '—')}
									{certsHost && self.certsDir && (
										<span className="faint"> ({code(self.certsDir)} inside the container)</span>
									)}
								</>
							) : (
								notKnown
							),
						],
					]}
				/>
			</Section>

			<Section title="Readiness probes">
				{health ? (
					<KvGrid
						rows={[
							['Prober', state(health.running, 'Running', 'Stopped: backends count as unavailable')],
							[
								'Checks configured',
								health.backends?.length ? (
									`${health.backends.length} ${health.backends.length === 1 ? 'backend' : 'backends'}, ${health.backends.filter((probe) => probe.state === 'down').length} down`
								) : (
									<>
										None. Add {code('health:')} to a route with several {code('targets')}.
									</>
								),
							],
							['Times the routes changed since start', health.generation, 'num'],
						]}
					/>
				) : (
					<p className="muted">pintle has not reported its readiness probes yet.</p>
				)}
			</Section>

			<Section title="Restart and diagnose" span="all">
				{self ? (
					<Command text={self.restartCommand} label="Copy restart command" />
				) : (
					<p className="muted cmd-unknown">Restart command not known yet: pintle has not reported it.</p>
				)}
				<Command text="pintle doctor" label="Copy pintle doctor" />
				<p className="muted note">pintle doctor reports the same facts as this page, and works when pintle is down.</p>
			</Section>
		</div>
	);
}
