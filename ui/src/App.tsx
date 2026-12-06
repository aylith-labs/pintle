import { useEffect, useMemo } from 'react';
import { Button, IconButton } from './components/ui/Button';
import { Callout } from './components/ui/Callout';
import { Chip } from './components/ui/Chip';
import { CopyButton } from './components/ui/CopyButton';
import { HoverCard } from './components/ui/HoverCard';
import { Icon, Logo } from './components/ui/Icon';
import { KvGrid } from './components/ui/KvGrid';
import { Skeleton } from './components/ui/Skeleton';
import { abs, ago, clock, dur } from './format';
import {
	type Polled,
	REQUESTS_MS,
	STATS_MS,
	TOPOLOGY_MS,
	useNow,
	useSelf,
	useStats,
	useTheme,
	useTopology,
} from './hooks';
import { model as buildModel, type Model, modeName } from './model';
import { GuidePage } from './pages/GuidePage';
import { RequestsPage } from './pages/RequestsPage';
import { RoutesPage } from './pages/RoutesPage';
import { SystemPage } from './pages/SystemPage';
import { cleanView } from './sanitize';
import { buildHash, getView, setView, TABS, type Tab, useTab, useView } from './state';
import type { ProxySelf, ProxyStats, ProxyTopology } from './types';

/** What the unreachable screen needs from earlier visits, kept in this browser. */
type Remembered = { lastOkAt?: number; restartCommand?: string; containerName?: string; dashboardHost?: string };
const REMEMBER_KEY = 'pintle:last-known';

function readRemembered(): Remembered {
	try {
		const parsed: unknown = JSON.parse(window.localStorage.getItem(REMEMBER_KEY) ?? 'null');
		return parsed && typeof parsed === 'object' ? (parsed as Remembered) : {};
	} catch {
		return {};
	}
}

function remember(patch: Remembered) {
	try {
		window.localStorage.setItem(REMEMBER_KEY, JSON.stringify({ ...readRemembered(), ...patch }));
	} catch {
		/* storage unavailable: the unreachable screen falls back to "not recorded" */
	}
}

const THEME_NAMES = { system: 'System', light: 'Light', dark: 'Dark' };

type Feed = { name: string; noun: string; path: string; read: Polled<unknown> };

export function App() {
	const topology = useTopology();
	const stats = useStats();
	const self = useSelf();
	const { theme, cycleTheme } = useTheme();
	const [tab, go] = useTab();
	const [view] = useView();
	useEffect(() => {
		const patch = cleanView(view);
		if (Object.keys(patch).length) setView(patch);
	}, [view]);

	const model = useMemo(
		() => (topology.data ? buildModel(topology.data, stats.data, self.data) : null),
		[topology.data, stats.data, self.data],
	);

	useEffect(() => {
		if (topology.lastOkAt) remember({ lastOkAt: topology.lastOkAt });
	}, [topology.lastOkAt]);
	useEffect(() => {
		if (self.data)
			remember({
				restartCommand: self.data.restartCommand,
				containerName: self.data.container?.containerName,
				dashboardHost: self.data.dashboardHost,
			});
	}, [self.data]);

	const down = !topology.data && topology.failure !== null;
	const feeds: Feed[] = [
		{ name: 'Routes', noun: 'routes', path: '/api/topology', read: topology },
		{ name: 'Figures', noun: 'figures', path: '/api/stats', read: stats },
		{ name: 'Runtime facts', noun: 'runtime facts', path: '/api/self', read: self },
	];
	const stale = feeds.filter((feed) => feed.read.failure && feed.read.data !== null);

	return (
		<div className="pt">
			<header className="pt-top">
				<div className="pt-brand">
					<Logo />
					<span>pintle</span>
				</div>
				<div className="pt-tabs" role="tablist" aria-label="Pages">
					{TABS.map(([id, label], at) => (
						// A real link, so Ctrl/middle-click opens the tab in a new browser tab; a plain click stays in place.
						<a
							key={id}
							href={buildHash(id, getView())}
							role="tab"
							className="pt-tab"
							aria-selected={id === tab}
							tabIndex={id === tab ? 0 : -1}
							onClick={(event) => {
								if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
								event.preventDefault();
								go(id);
							}}
							onKeyDown={(event) => {
								const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
								const index =
									event.key === 'Home'
										? 0
										: event.key === 'End'
											? TABS.length - 1
											: step
												? (at + step + TABS.length) % TABS.length
												: -1;
								if (index < 0) return;
								event.preventDefault();
								const next = TABS[index][0];
								go(next);
								const links = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role=tab]');
								links?.[index]?.focus();
							}}
						>
							{label}
							{id === 'routes' && model && <span className="cnt">{model.hosts.length}</span>}
						</a>
					))}
				</div>
				<label className="pt-tabpick">
					<span className="sr">Page</span>
					<select value={tab} onChange={(event) => go(event.target.value as Tab)}>
						{TABS.map(([id, label]) => (
							<option key={id} value={id}>
								{label}
							</option>
						))}
					</select>
				</label>
				<div className="pt-status">
					{down && (
						<Chip tone="err" icon="warn">
							<b>Not reachable</b>
						</Chip>
					)}
					{model && topology.data && (
						<StatusChips
							topology={topology.data}
							self={self}
							stats={stats}
							model={model}
							onSystem={() => go('system')}
							onProblems={() => go('routes', { prob: 1 })}
							problemsListed={tab === 'routes' && !!getView().prob}
							requestsPaused={tab === 'requests' && !getView().live}
						/>
					)}
					<IconButton
						icon={theme}
						label={`Theme: ${THEME_NAMES[theme]}`}
						tip={`Theme: ${THEME_NAMES[theme]} (click to cycle)`}
						onClick={cycleTheme}
					/>
				</div>
			</header>
			{stale.length > 0 && <StaleBanner feeds={stale} />}
			<main className="pt-body">
				{tab === 'guide' ? (
					<GuidePage self={self.data} topology={topology.data} />
				) : down ? (
					<Unreachable topology={topology} self={self.data} onGuide={() => go('guide')} />
				) : !topology.data || !model ? (
					<ShellSkeleton />
				) : (
					<TabBody tab={tab} topology={topology.data} stats={stats.data} self={self.data} model={model} />
				)}
			</main>
		</div>
	);
}

function TabBody({
	tab,
	...props
}: {
	tab: Exclude<Tab, 'guide'>;
	topology: ProxyTopology;
	stats: ProxyStats | null;
	self: ProxySelf | null;
	model: Model;
}) {
	if (tab === 'requests') return <RequestsPage {...props} />;
	if (tab === 'system') return <SystemPage {...props} />;
	return <RoutesPage {...props} />;
}

type ChipsProps = {
	topology: ProxyTopology;
	self: Polled<ProxySelf>;
	stats: Polled<ProxyStats>;
	model: Model;
	onSystem: () => void;
	onProblems: () => void;
	/** Routes is open with Problems only on: the chip says so instead of offering it. */
	problemsListed: boolean;
	/** Requests is open and paused: the refresh chip says so rather than "Live". */
	requestsPaused: boolean;
};

function StatusChips({
	topology,
	self,
	stats,
	model,
	onSystem,
	onProblems,
	problemsListed,
	requestsPaused,
}: ChipsProps) {
	const now = useNow(1000);
	const mode = modeName(self.data, topology);
	// Uptime counts on from the last read only while reads succeed; unreachable, it stays as last known.
	const selfStale = self.failure !== null;
	const sinceRead = self.data && self.lastOkAt && !selfStale ? Math.max(0, (now - self.lastOkAt) / 1000) : 0;
	const uptime = model.uptime + sinceRead;
	const statsStale = stats.failure !== null;
	const problems = model.problems;
	return (
		<>
			<HoverCard
				title="Runtime"
				rows={[
					['Mode', mode],
					['Container', self.data?.container?.containerName || '—'],
					['Version', self.data?.version ?? 'not reported yet'],
				]}
				extra={<div className="tipnote">Click for the System tab.</div>}
				trigger={
					<Chip className="wide-only mid-hide" icon="runtime" onClick={onSystem}>
						<b>{mode}</b>
					</Chip>
				}
			/>
			<HoverCard
				title="Running since"
				rows={[
					// From the last read, not from now, so the start time holds still between reads.
					['Started', abs((self.lastOkAt ?? now) - model.uptime * 1000)],
					['Uptime', dur(uptime)],
					selfStale && ['As of', self.lastOkAt ? abs(self.lastOkAt) : 'never read'],
				]}
				trigger={
					<button type="button" className="chip wide-only mid-hide">
						Up <b className="num">{dur(uptime)}</b>
					</button>
				}
			/>
			<HoverCard
				title={statsStale ? 'Figures are not refreshing' : 'Refresh'}
				rows={[
					['Routes', `every ${TOPOLOGY_MS / 1000} s`],
					['Figures', `every ${STATS_MS / 1000} s`],
					['Requests', `every ${REQUESTS_MS / 1000} s, only while Requests is open`],
					['Cost', 'local GET requests to pintle itself; nothing leaves the machine'],
					statsStale && ['Last error', stats.failure],
					statsStale && ['Last figures', stats.lastOkAt ? abs(stats.lastOkAt) : 'none yet'],
				]}
				trigger={
					<button type="button" className="chip wide-only">
						<span className={`dot ${statsStale ? 'warn' : requestsPaused ? 'idle' : 'ok'}`} />
						{!statsStale ? (
							requestsPaused ? (
								'Requests paused'
							) : (
								'Live'
							)
						) : stats.lastOkAt ? (
							<>
								Figures from <b>{ago(stats.lastOkAt, now)}</b>
							</>
						) : (
							'No figures'
						)}
					</button>
				}
			/>
			{problems ? (
				<HoverCard
					title={`${problems} ${problems === 1 ? 'problem' : 'problems'}`}
					lede="Hosts that are not routed, failing, missing a replica or answering with errors, counted from since-start figures."
					rows={[
						['Hosts', String(model.hosts.filter((host) => host.problem).length)],
						!!model.unrouted?.totalRequests && ['Unknown hosts', 'requests arrived for hostnames with no route'],
					]}
					extra={<div className="tipnote">{problemsListed ? 'Listed below.' : 'Click to list them on Routes.'}</div>}
					trigger={
						<Chip tone="err" icon="warn" onClick={onProblems}>
							<b className="num">{problems}</b>
							<span className="w"> {problems === 1 ? 'problem' : 'problems'}</span>
						</Chip>
					}
				/>
			) : (
				<HoverCard
					title="No problems"
					lede="Every host is routed and answering, and no request arrived for an unknown host."
					trigger={
						<button type="button" className="chip">
							<span className="dot ok" />
							No problems
						</button>
					}
				/>
			)}
		</>
	);
}

function StaleBanner({ feeds }: { feeds: Feed[] }) {
	const first = feeds[0];
	const since = first.read.lastOkAt;
	const names = feeds.map((feed) => feed.noun).join(' and ');
	return (
		<div className="pt-banner" role="alert">
			<Icon name="warn" />
			<span className="grow">
				<b>
					{names[0].toUpperCase() + names.slice(1)} stopped refreshing{since ? ` at ${clock(since)}` : ''}.
				</b>{' '}
				<span className="muted">
					{[...new Set(feeds.map((feed) => feed.read.failure))].join('; ')}. Retrying on its own.
				</span>
			</span>
			<Button
				icon="refresh"
				onClick={() => {
					for (const feed of feeds) feed.read.retry();
				}}
			>
				Retry now
			</Button>
		</div>
	);
}

type UnreachableProps = {
	topology: Polled<ProxyTopology>;
	self: ProxySelf | null;
	onGuide: () => void;
};

function Unreachable({ topology, self, onGuide }: UnreachableProps) {
	const now = useNow(1000);
	const known = useMemo(readRemembered, []);
	const host = self?.dashboardHost ?? known.dashboardHost ?? window.location.host;
	const restart = self?.restartCommand ?? known.restartCommand;
	const container = self?.container?.containerName ?? known.containerName;
	const nextIn = topology.nextAt ? Math.max(0, Math.ceil((topology.nextAt - now) / 1000)) : null;
	return (
		<div className="down">
			<section className="card" aria-labelledby="down-title">
				<header>
					<Icon name="warn" size={20} />
					<h2 id="down-title">Can't reach pintle</h2>
				</header>
				<div className="in">
					<KvGrid
						rows={[
							['Tried', <code key="tried">{`GET https://${host}/api/topology`}</code>],
							['Answer', topology.failure ?? 'No answer yet'],
							[
								'Last success',
								known.lastOkAt
									? `${abs(known.lastOkAt)} (${ago(known.lastOkAt, now)})`
									: 'None recorded in this browser',
							],
							[
								'Next try',
								topology.isLoading || topology.isRefreshing
									? 'trying now'
									: nextIn !== null
										? `in ${nextIn} s, automatically`
										: 'when you retry',
							],
						]}
					/>
					<h3>Likely causes</h3>
					<ul>
						<li>The pintle container stopped or is restarting.</li>
						<li>Another proxy took port 443 (a Traefik or Caddy container).</li>
						<li>
							The routes file was rejected at start-up, so pintle exited.{' '}
							<code>{container ? `docker logs ${container}` : 'docker compose logs pintle'}</code> shows why.
						</li>
					</ul>
					<div className="dt-acts">
						<Button variant="primary" icon="refresh" onClick={topology.retry}>
							Retry now
						</Button>
						<CopyButton text="pintle doctor" label="Copy pintle doctor" />
						{restart ? (
							<CopyButton text={restart} label="Copy restart command" />
						) : (
							<Button icon="copy" disabled>
								Copy restart command
							</Button>
						)}
						<Button onClick={onGuide}>Open the Guide</Button>
					</div>
					{restart ? (
						<p className="muted note">
							The restart command is the last one pintle reported. This page came from pintle too, so reloading it fails
							until pintle is back; the Guide still works.
						</p>
					) : (
						<Callout className="note">
							<p>
								No restart command is recorded in this browser yet: pintle reports it once it answers. From the pintle
								checkout, <code>docker compose up -d --build</code> starts the container.
							</p>
						</Callout>
					)}
				</div>
			</section>
		</div>
	);
}

/** The Routes layout at its final size: toolbar, header and rows. Bars appear after ~200 ms. */
function ShellSkeleton() {
	const widths = ['34%', '22%', '41%', '28%', '37%', '19%', '31%', '25%'];
	return (
		<div className="pt-split" aria-busy="true">
			<span className="sr" role="status">
				Loading routes
			</span>
			<div className="pt-list">
				<div className="pt-tool">
					<Skeleton width="300px" height="var(--h)" />
					<Skeleton width="110px" height="var(--h)" />
					<Skeleton width="106px" height="var(--h)" />
				</div>
				<div className="pt-skel-rows">
					{widths.map((width) => (
						<div key={width}>
							<Skeleton width={width} height="14px" />
							<Skeleton width="80px" height="14px" />
							<Skeleton width="120px" height="14px" />
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
