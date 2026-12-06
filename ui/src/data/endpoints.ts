export type HttpMethod = 'GET' | 'OPTIONS';

export type EndpointParam = {
	name: string;
	type: string;
	required: boolean;
	description: string;
	default?: string;
};

export type Endpoint = {
	method: HttpMethod;
	path: string;
	description: string;
	responseType: string;
	params?: EndpointParam[];
};

export const endpoints: Endpoint[] = [
	{
		method: 'GET',
		path: '/api/topology',
		description:
			'The full proxy topology: SNI router, HTTPS server, HTTP redirect, Traefik status, every active route, Docker containers, static routes, TCP routes and the readiness-probe snapshot.',
		responseType: 'ProxyTopology',
	},
	{
		method: 'GET',
		path: '/api/stats',
		description:
			'Runtime statistics: uptime, total request count, per-host figures (requests, errors, average duration) and per-edge figures.',
		responseType: 'ProxyStats',
	},
	{
		method: 'GET',
		path: '/api/requests',
		description: 'Recent proxied requests, each with its time, method, host, path, target, status and duration.',
		responseType: 'ProxyRequest[]',
		params: [
			{
				name: 'limit',
				type: 'number',
				required: false,
				description: 'Maximum number of requests to return',
				default: '50',
			},
		],
	},
	{
		method: 'GET',
		path: '/api/self',
		description:
			'What pintle is: version, uptime, how it runs (Docker, host-native or static-only), its container and mounts, the routes file and certificate paths (inside and on the host), base domain, label formats, the restart command, and every `expect:` host with whether it is routed.',
		responseType: 'ProxySelf',
	},
	{
		method: 'GET',
		path: '/api/backend-health',
		description:
			'The readiness-probe snapshot: route updates since start, whether the prober is running, and per replica its pool, path, target origin, state (unknown, ready, down) and the age of its last check.',
		responseType: 'BackendHealthSnapshot',
	},
	{
		method: 'GET',
		path: '/api/health',
		description: '`{"status": "ok"}` while pintle is running.',
		responseType: '{ status: "ok" }',
	},
	{
		method: 'OPTIONS',
		path: '/api/*',
		description: 'The CORS preflight answer: any origin, methods GET and OPTIONS, header content-type.',
		responseType: '204 No Content',
	},
];
