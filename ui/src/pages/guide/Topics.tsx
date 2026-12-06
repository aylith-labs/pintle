import { Fragment, type ReactNode, useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { ButtonGroup } from '../../components/ui/ButtonGroup';
import { Icon } from '../../components/ui/Icon';
import { endpoints } from '../../data/endpoints';
import { glossary } from '../../data/glossary';
import { useMediaQuery } from '../../hooks';
import { hostPath, modeName } from '../../model';
import { navigate, setView, useView } from '../../state';
import type { GuidePageProps } from '../types';
import { CodeBox } from './CodeBox';
import { Term } from './Term';

export const TOPICS = [
	['add', 'Add a route'],
	['pools', 'Replica pools and probes'],
	['tcp', 'Databases over TLS'],
	['pass', 'Passthrough and SNI'],
	['flow', 'How traffic flows'],
	['api', 'API endpoints'],
	['terms', 'Glossary'],
] as const;
export type TopicId = (typeof TOPICS)[number][0];
export const isTopic = (value: string): value is TopicId => TOPICS.some(([id]) => id === value);

const FORMATS = [
	{ value: 'pintle', label: 'pintle labels' },
	{ value: 'traefik', label: 'Traefik labels' },
	{ value: 'caddy', label: 'Caddy labels' },
	{ value: 'yaml', label: 'routes.yaml' },
];
/** The same choices in a phone-width control: the full labels do not fit beside each other there. */
const FORMATS_SHORT = [
	{ value: 'pintle', label: 'pintle' },
	{ value: 'traefik', label: 'Traefik' },
	{ value: 'caddy', label: 'Caddy' },
	{ value: 'yaml', label: 'YAML' },
];
const SHORT_FORMATS_QUERY = '(max-width: 480px)';

const code = (text: string) => <code>{text}</code>;
/** Plain text with `backticked` spans set as code. */
const withCode = (text: string) =>
	text.split(/(`[^`]+`)/).map((part, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string, in order
		<Fragment key={index}>{part.startsWith('`') && part.endsWith('`') ? code(part.slice(1, -1)) : part}</Fragment>
	));

type Facts = { domain: string; dashboardHost: string; dialects: string[]; routesPath: string; mode: string | null };

function factsOf({ self, topology }: GuidePageProps): Facts {
	const domain = self?.baseDomain || 'lvh.me';
	return {
		domain,
		dashboardHost: self?.dashboardHost || `pintle.${domain}`,
		dialects: self?.labelDialects?.length ? self.labelDialects : ['pintle', 'traefik', 'caddy'],
		routesPath: self?.routesFileHost || hostPath(self, self?.routesFile ?? '') || self?.routesFile || 'routes.yaml',
		mode: self || topology ? modeName(self, topology) : null,
	};
}

function AddRoute({ facts }: { facts: Facts }) {
	const [view] = useView();
	const short = useMediaQuery(SHORT_FORMATS_QUERY);
	const { domain } = facts;
	const samples: Record<string, string> = {
		pintle: `labels:\n  - pintle.host=app.${domain}\n  - pintle.port=5173        # optional: first EXPOSE port\n  - pintle.path=/api        # optional: path prefix\n  - pintle.strip=true       # optional: drop the prefix`,
		traefik: `labels:\n  - traefik.enable=true\n  - traefik.http.routers.app.rule=Host(\`app.${domain}\`) && PathPrefix(\`/api\`)\n  - traefik.http.services.app.loadbalancer.server.port=5173\n  - traefik.http.routers.app.middlewares=app-strip\n  - traefik.http.middlewares.app-strip.stripprefix.prefixes=/api`,
		caddy: `labels:\n  - caddy=app.${domain}\n  - caddy.reverse_proxy={{upstreams 5173}}\n  - caddy.handle_path=/api/*    # path prefix + strip`,
		yaml: `# ${facts.routesPath}\nroutes:\n  - host: app.${domain}\n    target: 5173            # port alone: localhost or host.docker.internal\n  - host: app.${domain}\n    path: /api\n    strip: true\n    target: http://api:8080`,
	};
	return (
		<>
			<h2>Add a route</h2>
			<p className="lede">
				Put labels on the container, or a line in routes.yaml. pintle picks it up without a restart.
			</p>
			<ButtonGroup
				label="Format"
				options={short ? FORMATS_SHORT : FORMATS}
				value={view.fmt in samples ? view.fmt : 'pintle'}
				onChange={(fmt) => setView({ fmt })}
			/>
			<div className="gap-top">
				<CodeBox text={samples[view.fmt] ?? samples.pintle} />
			</div>
			<h3>Which one wins</h3>
			<p>
				A container with several formats is registered once, by the first of{' '}
				{facts.dialects.map((dialect, index) => (
					<span key={dialect}>
						{index > 0 && ', '}
						{code(dialect)}
					</span>
				))}
				. <Term name="Traefik" /> rules also accept {code('HostRegexp(…)')}, and the{' '}
				{code('traefik.http.services.<name>.loadbalancer.server.scheme=h2c')} label (<Term name="h2c" />) serves{' '}
				<Term name="gRPC" />.
			</p>
			<h3>Share one host by path</h3>
			<p>
				Give the API container the same host plus {code('path')} and {code('strip')}, so {code('/api/users')} reaches it
				as {code('/users')}. Use this only when the page and its API must share an origin to avoid <Term name="CORS" />
				{'; a separate host is simpler.'}
			</p>
		</>
	);
}

function Pools({ facts }: { facts: Facts }) {
	return (
		<>
			<h2>Replica pools and probes</h2>
			<p className="lede">
				Several targets on one route share its traffic in turn. A probe takes a failing replica out until it answers
				again.
			</p>
			<CodeBox
				text={`routes:\n  - host: api.${facts.domain}\n    targets: [7101, 7102, 7103]   # 1 to 32\n    health:\n      path: /healthz\n      interval_seconds: 10        # 5 to 300\n      timeout_seconds: 2          # 1 to 10, at most the interval`}
			/>
			<p className="gap-top">
				Probes are read-only GETs. The Routes page shows each replica's last probe; System shows whether the prober
				runs.
			</p>
		</>
	);
}

function Tcp({ facts }: { facts: Facts }) {
	const { domain } = facts;
	return (
		<>
			<h2>Databases over TLS</h2>
			<p className="lede">
				pintle terminates <Term name="TLS" /> for Postgres, Redis and MySQL, reads the host from <Term name="SNI" />,
				and pipes plain <Term name="TCP" /> to the container.
			</p>
			<CodeBox
				text={`tcp:\n  - host: db.${domain}\n    target: 5432   # upstream port\n    listen: 5432   # port pintle listens on`}
			/>
			<p className="gap-top">
				Labels work too: {code(`traefik.tcp.routers.db.rule=HostSNI(\`db.${domain}\`)`)} with entrypoint{' '}
				{code('postgres')} (5432), {code('redis')} (6379) or {code('mysql')} (3306), plus{' '}
				{code('traefik.tcp.services.db.loadbalancer.server.port')}. Connect with{' '}
				{code(`psql "host=db.${domain} sslmode=require"`)}.
			</p>
		</>
	);
}

function Passthrough({ props }: { props: GuidePageProps }) {
	const none = !(props.topology?.traefik.domains ?? []).length;
	return (
		<>
			<h2>Passthrough and SNI</h2>
			<p className="lede">
				For a domain pintle should not own, the <Term name="SNI" /> router uses{' '}
				<Term name="passthrough">passthrough</Term>: it forwards the encrypted connection untouched, so another proxy
				keeps its own certificates on the same port 443.
			</p>
			<CodeBox text={'passthrough:\n  - domain: example.test\n    target: traefik        # or host:port'} />
			<p className="gap-top">
				With no passthrough domains the router is off and the HTTPS server binds the public port itself.{' '}
				{props.topology && none && <b>That is the case on this machine now.</b>}
			</p>
		</>
	);
}

function Flow({ facts }: { facts: Facts }) {
	return (
		<>
			<h2>How traffic flows</h2>
			<p className="lede">
				{facts.mode && (
					<>
						pintle runs <b>{facts.mode === 'Docker' ? 'in Docker' : facts.mode.toLowerCase()}</b> on this machine.{' '}
					</>
				)}
				System draws the path with the ports in use now.
			</p>
			<Button icon="system" onClick={() => navigate('system')}>
				Open the traffic path
			</Button>
			<h3>Docker</h3>
			<p>
				Docker maps 443 and 80 onto pintle's ports inside the container. On <Term name="WSL" />, Windows may also need{' '}
				{code('netsh interface portproxy')} to reach the WSL address.
			</p>
			<h3>Host-native</h3>
			<p>
				{code('scripts/start.sh')} adds <Term name="iptables" /> (Linux) or <Term name="pfctl" /> (macOS) rules that
				redirect 443 and 80; {code('scripts/stop.sh')} removes them.
			</p>
			<h3>Static-only</h3>
			<p>
				pintle binds both ports on one loopback address and reads routes.yaml alone: no Docker discovery, TCP listeners
				or SNI router. Meant for the Windows binary beside loopback-only upstreams.
			</p>
			<h3>Certificates</h3>
			<p>
				<Term name="mkcert" /> issues a locally trusted wildcard for {code(`*.${facts.domain}`)}. {code('lvh.me')}{' '}
				resolves every subdomain to 127.0.0.1 through public <Term name="DNS" />, so no hosts-file edits are needed.
			</p>
		</>
	);
}

function Api({ facts }: { facts: Facts }) {
	return (
		<>
			<h2>API endpoints</h2>
			<p className="lede">Served at {code(`https://${facts.dashboardHost}`)}. Read-only; CORS allows any origin.</p>
			<table className="mini">
				<thead>
					<tr>
						<th>Endpoint</th>
						<th>Returns</th>
					</tr>
				</thead>
				<tbody>
					{endpoints.map((endpoint) => (
						<tr key={`${endpoint.method} ${endpoint.path}`}>
							<td className="nowrap">{code(`${endpoint.method} ${endpoint.path}`)}</td>
							<td className="wrap">
								{withCode(endpoint.description)}
								{endpoint.params?.map((param) => (
									<div key={param.name} className="faint">
										{code(param.name)} ({param.type}
										{param.required ? ', required' : `, optional${param.default ? `, default ${param.default}` : ''}`}):{' '}
										{param.description}
									</div>
								))}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</>
	);
}

function Glossary() {
	const [view, setView] = useView();
	const searchRef = useRef<HTMLInputElement>(null);
	const query = view.gq;
	const needle = query.trim().toLowerCase();
	useEffect(() => {
		const onKey = (event: globalThis.KeyboardEvent) => {
			if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest('input,textarea,select,[contenteditable="true"]')) return;
			event.preventDefault();
			searchRef.current?.focus();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, []);
	const entries = Object.entries(glossary)
		.filter(([key, entry]) => !needle || `${key} ${entry.term} ${entry.description}`.toLowerCase().includes(needle))
		.sort(([left], [right]) => left.localeCompare(right, 'en', { sensitivity: 'base' }));
	const clear = () => {
		setView({ gq: '' });
		searchRef.current?.focus();
	};
	return (
		<>
			<h2>Glossary</h2>
			<p className="lede">Hover or tap a dotted term anywhere in the Guide for its meaning.</p>
			<label className={`input search gloss-q${query ? ' has-q' : ''}`}>
				<span className="faint">
					<Icon name="search" />
				</span>
				<input
					ref={searchRef}
					value={query}
					onChange={(event) => setView({ gq: event.target.value })}
					onKeyDown={(event) => {
						if (event.key !== 'Escape') return;
						if (query) setView({ gq: '' });
						else event.currentTarget.blur();
					}}
					placeholder="Find a term"
					aria-label="Find a term"
				/>
				<span className="kbd" aria-hidden="true">
					/
				</span>
				<button type="button" className="clear" aria-label="Clear search" onClick={clear}>
					<Icon name="x" size={14} />
				</button>
			</label>
			{entries.length ? (
				<dl className="kv gloss">
					{entries.map(([key, entry]) => (
						<GlossaryRow key={key} name={key} term={entry.term} description={entry.description} />
					))}
				</dl>
			) : (
				<div className="gloss-empty">
					<p className="muted">No term matches “{query.trim()}”.</p>
					<Button onClick={clear}>Clear search</Button>
				</div>
			)}
		</>
	);
}

function GlossaryRow({ name, term, description }: { name: string; term: string; description: string }): ReactNode {
	return (
		<>
			<dt>
				<b>{name}</b>
			</dt>
			<dd>
				{term.toLowerCase() !== name.toLowerCase() && <span className="muted">{term}. </span>}
				{description}
			</dd>
		</>
	);
}

export function TopicBody({ topic, props }: { topic: TopicId; props: GuidePageProps }) {
	const facts = factsOf(props);
	switch (topic) {
		case 'pools':
			return <Pools facts={facts} />;
		case 'tcp':
			return <Tcp facts={facts} />;
		case 'pass':
			return <Passthrough props={props} />;
		case 'flow':
			return <Flow facts={facts} />;
		case 'api':
			return <Api facts={facts} />;
		case 'terms':
			return <Glossary />;
		default:
			return <AddRoute facts={facts} />;
	}
}
