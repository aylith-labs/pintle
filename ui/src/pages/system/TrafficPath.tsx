import { Fragment, type ReactNode } from 'react';
import { HoverCard, type HoverRow } from '../../components/ui/HoverCard';
import { type Model, modeName, passTarget, SRC } from '../../model';
import type { ProxySelf, ProxyTopology } from '../../types';
import './system.css';

type Card = { title: string; lede?: ReactNode; rows?: HoverRow[]; extra?: ReactNode };

type NodeSpec = { kind: 'node'; x: number; y: number; w: number; title: string; sub: string; off: boolean; card: Card };
type EdgeSpec = {
	kind: 'edge';
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	label: string;
	off: boolean;
	card?: Card;
};
type Lane = { name: string; items: (NodeSpec | EdgeSpec)[] };

const VW = 766;
const VH = 214;
const OX = -2;
const OY = -4;
const NODE_H = 44;
/** Docker host ports published for the TCP listeners (docker-compose.yaml maps 1xxxx to the container port). */
const TCP_PUBLISHED: Record<number, number> = { 5432: 15432, 6379: 16379, 3306: 13306 };

const code = (text: string) => <code>{text}</code>;
const faint = (text: string) => <span className="faint">{text}</span>;
const list = (nodes: ReactNode[], separator: ReactNode = ', ') =>
	nodes.map((node, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: a static, ordered list built in one render
		<Fragment key={index}>
			{index > 0 && separator}
			{node}
		</Fragment>
	));

type Props = { self: ProxySelf | null; topology: ProxyTopology; model: Model };

/** What the drawing says, computed once from live data; the SVG and the phone list both render it. */
function buildLanes({ self, topology: t, model }: Props): { lanes: Lane[]; mode: string } {
	const sni = t.sniRouter;
	const staticOnly = !!self?.staticOnly;
	const docker = self ? self.inDocker && !staticOnly : t.mode === 'docker';
	const domain = self?.baseDomain ?? 'lvh.me';
	const routesFile = self?.routesFile ?? 'routes.yaml';
	const loopback = self?.loopbackAddress ?? '127.0.0.1';
	const mode = modeName(self, t);
	const mapNote = staticOnly ? `bound on ${loopback}` : docker ? 'Docker port map' : 'iptables redirect';
	const ext443 = staticOnly ? t.httpsServer.port : 443;
	const ext80 = t.httpRedirect.redirectPort;
	// Compose publishes only these TCP ports; any other listener is unreachable from the host in Docker mode.
	const published = (port: number) => (docker ? (TCP_PUBLISHED[port]?.toString() ?? 'not published') : String(port));

	const httpHosts = model.hosts.filter((host) => host.kind === 'http' && host.source !== 'expect');
	const tcp = model.hosts.filter((host) => host.kind === 'tcp');
	const http = httpHosts.length;
	const bySource: Record<string, number> = {};
	for (const host of httpHosts) for (const source of host.sources) bySource[source] = (bySource[source] ?? 0) + 1;
	const attention = httpHosts.filter((host) => host.problem);
	const certDomains = self?.certDomains ?? [];
	const certs = certDomains.length
		? list(certDomains.map((entry) => code(entry.includes('.') && entry === domain ? `*.${entry}` : entry)))
		: faint('none loaded');
	const passthrough = t.traefik.domains ?? [];
	// Port 443 lands on the SNI router when it runs, otherwise on the HTTPS server.
	const entryPort = sni ? sni.port : t.httpsServer.port;
	// The router is decided at startup; a passthrough list edited since then waits for a restart.
	const restartPending = !staticOnly && !!sni !== passthrough.length > 0;
	const how443: ReactNode = staticOnly ? (
		<>pintle binds {code(`${loopback}:${t.httpsServer.port}`)} itself; nothing is redirected</>
	) : docker ? (
		<>
			Docker publishes host port {code('443')} to the container's {code(`:${entryPort}`)} ({code('docker-compose.yaml')}{' '}
			{code('ports')})
		</>
	) : (
		<>
			an iptables / pfctl rule redirects {code('443')} to {code(`:${entryPort}`)} ({code('scripts/start.sh')})
		</>
	);
	const passYaml = <pre className="tipcode">{'passthrough:\n  - domain: example.test\n    target: traefik'}</pre>;
	const short = (host: string) => host.split('.')[0];
	const tcpRows: HoverRow[] = tcp.map((host) => [
		`${short(host.host)}:${host.listenPort}`,
		<>
			host port {code(published(host.listenPort ?? 0))} → {code(host.paths[0]?.target ?? '')}
			{host.paths[0]?.container && (
				<>
					{' '}
					{faint('in')} {code(host.paths[0].container)}
				</>
			)}
		</>,
	]);

	const httpsLane: Lane = {
		name: 'HTTPS',
		items: [
			{
				kind: 'node',
				x: 0,
				y: 10,
				w: 130,
				title: 'Browser HTTPS',
				sub: `:${ext443}`,
				off: false,
				card: {
					title: 'Browser HTTPS',
					lede: (
						<>
							Your browser opening {code(`https://<name>.${domain}`)}. The name resolves to this machine, so the request
							lands on port {code(String(ext443))}.
						</>
					),
					rows: [
						['Port', code(String(ext443))],
						['Reaches pintle', how443],
						['Certificate', <>mkcert, trusted by this machine's browsers: {certs}</>],
						['Serves', `${http} HTTP ${http === 1 ? 'host' : 'hosts'}`],
					],
				},
			},
			{ kind: 'edge', x1: 130, y1: 32, x2: 190, y2: 32, label: '', off: false },
			sni
				? {
						kind: 'node',
						x: 190,
						y: 10,
						w: 160,
						title: 'SNI router',
						sub: `:${sni.port}`,
						off: false,
						card: {
							title: 'SNI router: on',
							lede: (
								<>
									Reads the hostname a client puts in the first, unencrypted TLS message (the <b>SNI</b>, Server Name
									Indication) and picks who handles the connection <b>without decrypting it</b>.
								</>
							),
							rows: [
								['Listens', code(`:${sni.port}`)],
								[
									'Passthrough',
									passthrough.length ? (
										<>
											{list(
												passthrough.map((entry) => (
													<span key={entry}>
														{code(entry)} → {passTarget(t, entry)}
													</span>
												)),
											)}
											, still encrypted. A name with its own route here is served by pintle.
										</>
									) : (
										faint('none: the list is now empty, so the router stops after a restart')
									),
								],
								['Everything else', <>the HTTPS server on {code(`127.0.0.1:${t.httpsServer.port}`)}</>],
								[
									'Turned on by',
									<>
										the {code('passthrough:')} list in {code(routesFile)}
									</>,
								],
							],
						},
					}
				: {
						kind: 'node',
						x: 190,
						y: 10,
						w: 160,
						title: 'SNI router',
						sub: 'off: no passthrough',
						off: true,
						card: {
							title: 'SNI router: off',
							lede: (
								<>
									<b>SNI</b> (Server Name Indication) is the hostname a client sends in the first, unencrypted TLS
									message. The SNI router reads it to hand a connection to <b>another proxy</b>, still encrypted, before
									pintle's own TLS ever sees it.
								</>
							),
							rows: [
								[
									'Why it is off',
									<>
										{restartPending ? (
											<>
												{code('passthrough:')} was empty when pintle started; the entries added since wait for a restart
											</>
										) : (
											<>
												{code('passthrough:')} in {code(routesFile)} is empty
											</>
										)}
										{staticOnly ? ', and static-only mode never starts it' : ''}
									</>,
								],
								[
									'What that means',
									<>
										Nothing sits in front of the HTTPS server: port {code(String(ext443))} goes straight to it, and
										pintle answers every name with its own certificate
									</>,
								],
								[
									'When you need it',
									<>
										a domain whose TLS another proxy must answer itself (for example Traefik with its own certificates)
										while pintle keeps {code(`*.${domain}`)}
									</>,
								],
								[
									'Turned on',
									<>
										it takes over {code(`:${t.httpsServer.port}`)} and moves the HTTPS server to{' '}
										{code('127.0.0.1:9444')}; pintle restarts to apply it
									</>,
								],
							],
							extra: staticOnly ? undefined : (
								<>
									<div className="tipnote">Add to {code('routes.yaml')}:</div>
									{passYaml}
								</>
							),
						},
					},
			{ kind: 'edge', x1: 350, y1: 32, x2: 400, y2: 32, label: '', off: false },
			{
				kind: 'node',
				x: 400,
				y: 10,
				w: 150,
				title: 'HTTPS server',
				sub: `:${t.httpsServer.port}`,
				off: false,
				card: {
					title: 'HTTPS server',
					lede: (
						<>
							Decrypts the request with the matching certificate, then picks a route by <b>Host</b> and the longest
							matching <b>path</b>.
						</>
					),
					rows: [
						[
							'Listens',
							code(
								sni ? `127.0.0.1:${t.httpsServer.port}` : `${staticOnly ? loopback : '0.0.0.0'}:${t.httpsServer.port}`,
							),
						],
						['Certificates', certs],
						['Host header', 'passed through unchanged, so a backend sees the name the browser used'],
						['WebSockets', 'proxied (Vite HMR works)'],
						['No route', <>{code('404')}; counted under “Requests for unknown hosts” on Routes</>],
					],
				},
			},
			{ kind: 'edge', x1: 550, y1: 32, x2: 610, y2: 32, label: '', off: false },
			{
				kind: 'node',
				x: 610,
				y: 10,
				w: 150,
				title: `${http} HTTP ${http === 1 ? 'host' : 'hosts'}`,
				sub: 'reverse proxy',
				off: false,
				card: {
					title: `${http} HTTP ${http === 1 ? 'host' : 'hosts'}`,
					lede: 'Where the HTTPS server sends requests: one backend per host and path, or a pool of replicas.',
					rows: [
						...Object.entries(bySource).map(
							([source, count]): HoverRow => [SRC[source] ?? source, `${count} ${count === 1 ? 'host' : 'hosts'}`],
						),
						['Need attention', attention.length ? list(attention.map((host) => code(host.host))) : 'none'],
					],
					extra: <div className="tipnote">Every host, its target and status: the Routes tab.</div>,
				},
			},
		],
	};

	const mapCard: Card = {
		title: mapNote[0].toUpperCase() + mapNote.slice(1),
		lede: staticOnly ? (
			'pintle listens on the loopback address itself.'
		) : docker ? (
			<>Docker publishes host ports to the pintle container, from {code('docker-compose.yaml')}.</>
		) : (
			"Firewall rules send the standard ports to pintle's unprivileged ones, so it runs without root."
		),
		rows: [
			['80', <>→ {code(`:${t.httpRedirect.port}`)}</>],
			['443', <>→ {code(`:${entryPort}`)}</>],
			...(docker
				? tcp.map(
						(host): HoverRow => [
							`${published(host.listenPort ?? 0)}`,
							<>
								→ {code(`:${host.listenPort}`)} ({short(host.host)})
							</>,
						],
					)
				: []),
		],
	};
	const httpLane: Lane = {
		name: 'Plain HTTP',
		items: [
			{
				kind: 'node',
				x: 0,
				y: 84,
				w: 130,
				title: 'Browser HTTP',
				sub: `:${ext80}`,
				off: false,
				card: {
					title: 'Browser HTTP',
					lede: <>A plain {code('http://')} address, typed or from an old link.</>,
					rows: [
						['Port', code(String(ext80))],
						['What happens', 'redirected to the same address on https'],
					],
				},
			},
			{ kind: 'edge', x1: 130, y1: 106, x2: 400, y2: 106, label: mapNote, off: false, card: mapCard },
			{
				kind: 'node',
				x: 400,
				y: 84,
				w: 150,
				title: 'HTTP redirect',
				sub: `:${t.httpRedirect.port}`,
				off: false,
				card: {
					title: 'HTTP redirect',
					lede: 'Answers every plain-HTTP request with a redirect; it proxies nothing itself.',
					rows: [
						['Listens', code(`:${t.httpRedirect.port}`)],
						[
							'Answers',
							<>
								{code('301 Moved Permanently')} to {code('https://')} + the same host and path
							</>,
						],
					],
				},
			},
			{
				kind: 'node',
				x: 610,
				y: 84,
				w: 150,
				title: '301 to HTTPS',
				sub: 'same host',
				off: false,
				card: {
					title: '301 to HTTPS',
					lede: 'The browser follows the redirect and starts again on the HTTPS row above.',
					rows: [['Caveat', 'browsers cache a 301: a host you later serve on plain HTTP needs the cache cleared']],
				},
			},
		],
	};

	const noTcp = tcp.length === 0;
	const dbNames = tcp.map((host) => short(host.host)).join(', ');
	const tcpPorts = [...new Set(tcp.map((host) => host.listenPort ?? 0))];
	const tcpLane: Lane = {
		name: 'Databases (TCP)',
		items: [
			{
				kind: 'node',
				x: 0,
				y: 158,
				w: 130,
				title: 'Clients (TLS)',
				sub: noTcp
					? 'none'
					: tcp
							.map((host) => published(host.listenPort ?? 0))
							.map((port) => (/^\d/.test(port) ? `:${port}` : port))
							.join(' '),
				off: noTcp,
				card: {
					title: 'Database clients',
					lede: noTcp ? (
						'No TCP routes: nothing defines a database port.'
					) : (
						<>
							A database client (psql, redis-cli, a GUI) connecting <b>with TLS on</b> and the service's hostname as the
							server name. A client that connects without TLS, or sends no hostname, is disconnected.
						</>
					),
					rows: tcpRows,
				},
			},
			{
				kind: 'edge',
				x1: 130,
				y1: 180,
				x2: 400,
				y2: 180,
				label: 'SNI + TLS',
				off: noTcp,
				card: {
					title: 'SNI + TLS',
					lede: (
						<>
							The TCP listeners route by <b>SNI</b> too: the hostname a client sends in the first, unencrypted TLS
							message. Unlike the SNI router they <b>do</b> decrypt, with pintle's certificate, so the database itself
							never handles TLS.
						</>
					),
					rows: [['Needs', 'TLS on in the client, and the hostname (not an IP) as the address']],
				},
			},
			{
				kind: 'node',
				x: 400,
				y: 158,
				w: 150,
				title: 'TCP listeners',
				sub: noTcp ? 'off' : `${tcp.length} ${tcp.length === 1 ? 'service' : 'services'}`,
				off: noTcp,
				card: {
					title: 'TCP listeners',
					lede: staticOnly ? (
						'Off: static-only mode serves HTTP routes only.'
					) : (
						<>
							One listener per port. It reads the hostname from the TLS hello, finds the route for that name on that
							port, decrypts with pintle's certificate, and passes the bytes on unencrypted.
						</>
					),
					rows: noTcp
						? []
						: [
								...tcpPorts.map(
									(port): HoverRow => [
										`:${port}`,
										list(tcp.filter((host) => host.listenPort === port).map((host) => code(host.host))),
									],
								),
								['Defined by', [...new Set(tcp.map((host) => SRC[host.source] ?? host.source))].join(', ')],
								[
									'Traffic',
									<>
										no per-connection figures <span className="nb">needs backend</span>
									</>,
								],
							],
				},
			},
			{ kind: 'edge', x1: 550, y1: 180, x2: 610, y2: 180, label: '', off: noTcp },
			{
				kind: 'node',
				x: 610,
				y: 158,
				w: 150,
				title: 'Databases',
				sub: noTcp
					? '—'
					: dbNames.length > 16
						? `${tcp.length} ${tcp.length === 1 ? 'database' : 'databases'}`
						: dbNames,
				off: noTcp,
				card: {
					title: 'Databases',
					lede: noTcp
						? undefined
						: 'The containers behind each TCP route. They see a plain connection from pintle, so they need no TLS of their own.',
					rows: tcpRows,
				},
			},
		],
	};
	return { lanes: [httpsLane, httpLane, tcpLane], mode };
}

const pct = (value: number, total: number) => `${((value / total) * 100).toFixed(3)}%`;

function Hit({ spec, label, box }: { spec: Card; label: string; box: [number, number, number, number] }) {
	const [x, y, w, h] = box;
	return (
		<HoverCard
			{...spec}
			trigger={
				<button
					type="button"
					className="pn-hit"
					aria-label={`${label}: details`}
					style={{ left: pct(x - OX, VW), top: pct(y - OY, VH), width: pct(w, VW), height: pct(h, VH) }}
				/>
			}
		/>
	);
}

/** The traffic drawing: an SVG with a focusable button over every block and labelled edge, and a stacked list for phones. */
export function TrafficPath(props: Props) {
	const { lanes, mode } = buildLanes(props);
	const drawn = lanes.flatMap((lane) => lane.items);
	return (
		<>
			<div className="pn-wrap">
				<svg viewBox={`${OX} ${OY} ${VW} ${VH}`} role="img" aria-label={`How traffic reaches pintle in ${mode} mode`}>
					<defs>
						<marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
							<path d="M0 0L8 4L0 8z" fill="currentColor" style={{ color: 'var(--faint)' }} />
						</marker>
					</defs>
					{drawn.map((item) =>
						item.kind === 'node' ? (
							<g key={`n${item.x},${item.y}`} className={`n${item.off ? ' off' : ''}`}>
								<rect x={item.x} y={item.y} width={item.w} height={NODE_H} rx={6} />
								<text x={item.x + 10} y={item.y + 19}>
									{item.title}
								</text>
								<text className="s" x={item.x + 10} y={item.y + 35}>
									{item.sub}
								</text>
							</g>
						) : (
							<g key={`e${item.x1},${item.y1}`}>
								<path
									className={`e${item.off ? ' off' : ''}`}
									d={`M${item.x1} ${item.y1} C${(item.x1 + item.x2) / 2} ${item.y1} ${(item.x1 + item.x2) / 2} ${item.y2} ${item.x2} ${item.y2}`}
									markerEnd="url(#ah)"
								/>
								{item.label && (
									<text
										className={`el${item.card ? ' has' : ''}`}
										x={(item.x1 + item.x2) / 2}
										y={Math.min(item.y1, item.y2) - 6}
										textAnchor="middle"
									>
										{item.label}
									</text>
								)}
							</g>
						),
					)}
				</svg>
				{drawn.map((item) =>
					item.kind === 'node' ? (
						<Hit
							key={`h${item.x},${item.y}`}
							spec={item.card}
							label={item.title}
							box={[item.x, item.y, item.w, NODE_H]}
						/>
					) : item.label && item.card ? (
						<Hit
							key={`h${item.x1},${item.y1}`}
							spec={item.card}
							label={item.label}
							box={[(item.x1 + item.x2) / 2 - 70, Math.min(item.y1, item.y2) - 22, 140, 20]}
						/>
					) : null,
				)}
			</div>
			<div className="pn-list">
				{lanes.map((lane) => {
					const steps: ReactNode[] = [];
					for (const item of lane.items) {
						if (item.kind === 'node') {
							steps.push(
								<li key={`s${item.x},${item.y}`}>
									<HoverCard
										{...item.card}
										trigger={
											<button
												type="button"
												className={`pn-step${item.off ? ' off' : ''}`}
												aria-label={`${item.title}: details`}
											>
												<span className="t">{item.title}</span>
												<span className="s">{item.sub}</span>
											</button>
										}
									/>
								</li>,
							);
						} else if (item.label && item.card) {
							const via = (
								<li key={`v${item.x1},${item.y1}`} className="pn-via">
									<HoverCard
										{...item.card}
										trigger={
											<button type="button" className="pn-edge" aria-label={`${item.label}: details`}>
												via {item.label}
											</button>
										}
									/>
								</li>
							);
							// The labelled edge sits between the lane's first and second block.
							steps.splice(Math.min(1, steps.length), 0, via);
						}
					}
					return (
						<div className="pn-lane" key={lane.name}>
							<h3>{lane.name}</h3>
							<ol>{steps}</ol>
						</div>
					);
				})}
			</div>
		</>
	);
}
