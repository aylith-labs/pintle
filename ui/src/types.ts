export type RouteSource = 'docker' | 'static' | 'traefik' | 'caddy';

export type ProxyRoute = {
	hostname: string;
	path: string;
	target: string;
	stripPath: boolean;
	source: RouteSource;
	containerName?: string;
};

export type TcpRoute = {
	hostname: string;
	listenPort: number;
	target: string;
	source: RouteSource;
	containerName?: string;
};

export type ProxyContainer = {
	name: string;
	hostname: string;
	target: string;
	source: 'docker';
};

export type ProxyStaticRoute = {
	hostname: string;
	target: string;
	source: 'static';
};

export type RuntimeMode = 'docker' | 'host-native';

export type BackendProbe = {
	hostname: string;
	pool: string;
	path: string;
	targetOrigin: string;
	state: 'unknown' | 'ready' | 'down';
	lastCheckAgeMs: number | null;
	ageCapped: boolean;
};

export type BackendHealthSnapshot = {
	generation: number;
	running: boolean;
	receivedAtMs?: number;
	backends: BackendProbe[] | null;
};

/** `GET /api/topology`. Go nil slices arrive as `null`. */
export type ProxyTopology = {
	backendHealth?: BackendHealthSnapshot;
	mode: RuntimeMode;
	sniRouter: { port: number; listenPort: number } | null;
	httpsServer: { port: number };
	httpRedirect: { port: number; redirectPort: number };
	traefik: {
		ip: string | null;
		port: number;
		domains: string[] | null;
		/** Where each passthrough domain goes: "traefik" (discovered) or host:port. Older builds omit it. */
		targets?: Record<string, string>;
	};
	routes: ProxyRoute[] | null;
	containers: ProxyContainer[] | null;
	staticRoutes: ProxyStaticRoute[] | null;
	tcpRoutes: TcpRoute[] | null;
};

export type RouteStats = {
	totalRequests: number;
	errorCount: number;
	avgDurationMs: number;
	lastRequestAt: number;
};

export type ProxyStats = {
	/** Seconds since the stats collector started. */
	uptime: number;
	totalRequests: number;
	hostStats: Record<string, RouteStats> | null;
	edgeStats: Record<string, RouteStats> | null;
};

export type ProxyRequest = {
	timestamp: number;
	method: string;
	hostname: string;
	path: string;
	target: string;
	status: number;
	durationMs: number;
	bytes?: number;
	aborted?: boolean;
};

export type ExpectedHost = {
	host: string;
	why?: string;
	project?: string;
	routed: boolean;
};

/** `GET /api/self`. Fields marked optional are `omitempty` on the Go side. */
export type ProxySelf = {
	version: string;
	uptimeSec: number;
	inDocker: boolean;
	container: {
		containerName?: string;
		composeProject?: string;
		workingDir?: string;
		/** Path inside the container → its source on the host. */
		mounts?: Record<string, string>;
	};
	pidHostNote?: string;
	staticOnly: boolean;
	loopbackAddress?: string;
	routesFile: string;
	routesFileHost?: string;
	certsDir: string;
	certsDirHost?: string;
	certDomains: string[] | null;
	baseDomain: string;
	dashboardHost: string;
	dockerNetwork: string;
	labelPrefix: string;
	labelDialects: string[] | null;
	restartCommand: string;
	expected: ExpectedHost[] | null;
};
