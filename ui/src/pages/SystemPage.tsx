import { type ReactNode, useMemo } from 'react';
import { Button } from '../components/ui/Button';
import { CopyButton } from '../components/ui/CopyButton';
import { KvGrid } from '../components/ui/KvGrid';
import { abs, dur } from '../format';
import { hostPath, modeName, passTarget } from '../model';
import { navigate } from '../state';
import { TrafficPath } from './system/TrafficPath';
import type { PageProps } from './types';
import './system/system.css';

const code = (text: string) => <code>{text}</code>;
const unknown = <span className="faint">unknown</span>;
const notReported = (
	<>
		<span className="faint">not reported</span> <span className="nb">needs backend</span>
	</>
);

function Section({
	title,
	count,
	note,
	wide,
	children,
}: {
	title: string;
	count?: number;
	note?: string;
	wide?: boolean;
	children: ReactNode;
}) {
	return (
		<section className={wide ? 'wide' : undefined}>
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
	const startedAt = useMemo(() => Date.now() - (self?.uptimeSec ?? 0) * 1000, [self]);
	const routesHost = self?.routesFileHost || hostPath(self, self?.routesFile ?? '');
	const certsHost = self?.certsDirHost || hostPath(self, self?.certsDir ?? '');
	const expected = self?.expected ?? [];
	const staticRoutes = (topology.routes ?? []).filter((route) => route.source === 'static').length;
	const health = topology.backendHealth;
	const passthrough = topology.traefik.domains ?? [];
	const mode = modeName(self, topology);
	const certList = self?.certDomains?.length ? (
		<span>
			{self.certDomains.map((domain) => (
				<span key={domain}>{code(`*.${domain}`)} </span>
			))}
		</span>
	) : (
		<span className="faint">none loaded</span>
	);
	const checkPath = routesHost || self?.routesFile || 'routes.yaml';

	return (
		<div className="sys">
			<Section title="Runtime">
				{self ? (
					<KvGrid
						rows={[
							[
								'Mode',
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
								'Process check',
								<span key="pid" className="muted">
									A {code('pgrep pintle')} hit on the host is this container (compose sets {code('pid: host')}), not a
									host-native run.
								</span>,
							],
						]}
					/>
				) : (
					<KvGrid
						rows={[
							['Mode', <b key="mode">{mode}</b>],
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

			<Section title="Traffic path" note="ports as running now">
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
				<KvGrid
					rows={[
						[self?.inDocker ? 'In the container' : 'Path', code(self?.routesFile ?? 'routes.yaml')],
						!!self?.inDocker && ['On this machine', routesHost ? code(routesHost) : unknown],
						[
							'Defines',
							`${staticRoutes} HTTP ${staticRoutes === 1 ? 'route' : 'routes'}, ${expected.length} expected ${expected.length === 1 ? 'host' : 'hosts'}`,
						],
						['Last reload', notReported],
						['Rejected reloads', notReported],
					]}
				/>
				<div className="cmd-after">
					<Command text={`pintle check ${checkPath}`} label="Copy pintle check command" />
				</div>
			</Section>

			<Section title="Expected hosts" count={expected.length}>
				{expected.length ? (
					<table className="mini">
						<thead>
							<tr>
								<th>Host</th>
								<th>Routed</th>
								<th>Why it must be up</th>
							</tr>
						</thead>
						<tbody>
							{expected.map((entry) => (
								<tr key={entry.host}>
									<td className="wrap">
										<Button variant="ghost" onClick={() => navigate('routes', { host: entry.host })}>
											{entry.host}
										</Button>
									</td>
									<td>{state(entry.routed, 'Yes', 'No')}</td>
									<td className="wrap">
										{entry.why}
										{entry.project && (
											<>
												<br />
												<span className="faint mono">{entry.project}</span>
											</>
										)}
									</td>
								</tr>
							))}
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
							<>
								{code(certsHost || self?.certsDir || '—')}
								{certsHost && self?.certsDir && <span className="faint"> ({code(self.certsDir)} inside)</span>}
							</>,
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
							['Config generation', health.generation, 'num'],
						]}
					/>
				) : (
					<p className="muted">pintle has not reported its readiness probes yet.</p>
				)}
			</Section>

			<Section title="Restart and diagnose" wide>
				<Command text={self?.restartCommand ?? 'docker compose up -d --build'} label="Copy restart command" />
				<Command text="pintle doctor" label="Copy pintle doctor" />
				<p className="muted note">pintle doctor reports the same facts as this page, and works when pintle is down.</p>
			</Section>
		</div>
	);
}
