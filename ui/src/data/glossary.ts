export type GlossaryEntry = {
	term: string;
	description: string;
};

export const glossary: Record<string, GlossaryEntry> = {
	CORS: {
		term: 'Cross-Origin Resource Sharing',
		description:
			'A browser security mechanism that restricts web pages from making requests to a different origin (domain, port, or protocol) than the one that served the page.',
	},
	DNS: {
		term: 'Domain Name System',
		description:
			'Translates human-readable domain names (like lvh.me) into IP addresses that computers use to connect.',
	},
	gRPC: {
		term: 'gRPC',
		description:
			'A remote-call protocol that runs over HTTP/2. pintle proxies it when the route speaks h2c to the backend.',
	},
	h2c: {
		term: 'HTTP/2 cleartext',
		description:
			'HTTP/2 without TLS, used between pintle and a backend (for example a gRPC server). The browser side stays HTTPS.',
	},
	passthrough: {
		term: 'passthrough',
		description:
			'Handing a connection to another proxy still encrypted, chosen by its SNI name, so that proxy answers with its own certificate.',
	},
	pfctl: {
		term: 'pfctl',
		description:
			"The macOS firewall's control tool. Host-native pintle uses it to send ports 443 and 80 to its own ports.",
	},
	Traefik: {
		term: 'Traefik',
		description:
			'Another reverse proxy. pintle reads its container labels, and can pass a domain to a running Traefik untouched.',
	},
	HMR: {
		term: 'Hot Module Replacement',
		description:
			'A development feature that updates code in the browser without a full page reload, preserving application state.',
	},
	HTTPS: {
		term: 'HTTP Secure',
		description:
			'The web protocol (HTTP) encrypted with TLS, so nothing between the browser and the server can read the traffic.',
	},
	iptables: {
		term: 'iptables',
		description:
			'The Linux firewall. Host-native pintle uses it to send ports 443 and 80 to its own unprivileged ports.',
	},
	mkcert: {
		term: 'mkcert',
		description:
			'A tool that creates locally-trusted TLS certificates for development. No configuration needed — certificates are automatically trusted by the system.',
	},
	SNI: {
		term: 'Server Name Indication',
		description:
			'A TLS extension that sends the target hostname in plaintext during the handshake, allowing a single server to route traffic to different backends based on the requested domain.',
	},
	TCP: {
		term: 'Transmission Control Protocol',
		description:
			'The transport under the web and most databases: a connection that delivers bytes in order and without errors. HTTP and TLS run on top of it.',
	},
	TLS: {
		term: 'Transport Layer Security',
		description:
			'The cryptographic protocol that encrypts a connection; HTTPS is HTTP over TLS. It replaced the older SSL.',
	},
	WSL: {
		term: 'Windows Subsystem for Linux',
		description:
			'Runs a Linux distribution inside Windows. pintle can run there, in Docker or host-native, while the browser runs on the Windows side.',
	},
};
