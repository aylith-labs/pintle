import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { model } from '../src/model';
import { GuidePage } from '../src/pages/GuidePage';
import { TOPICS, TopicBody } from '../src/pages/guide/Topics';
import { SystemPage } from '../src/pages/SystemPage';
import { setView } from '../src/state';
import type { ProxyTopology } from '../src/types';

const topology: ProxyTopology = {
	mode: 'host-native',
	sniRouter: null,
	httpsServer: { port: 9443 },
	httpRedirect: { port: 9080, redirectPort: 80 },
	traefik: { ip: null, port: 443, domains: null },
	routes: null,
	containers: null,
	staticRoutes: null,
	tcpRoutes: null,
};

test('every guide topic renders with no data, on the default domain', () => {
	for (const [id] of TOPICS) {
		const html = renderToStaticMarkup(createElement(TopicBody, { topic: id, props: { self: null, topology: null } }));
		expect(html.length).toBeGreaterThan(50);
		if (id === 'add') expect(html).toContain('app.lvh.me');
	}
});

test('the guide shows the topic named in the view and falls back to the first for an unknown one', () => {
	setView({ topic: 'api' });
	expect(renderToStaticMarkup(createElement(GuidePage, { self: null, topology: null }))).toContain(
		'API endpoints</h2>',
	);
	setView({ topic: 'nonsense' });
	expect(renderToStaticMarkup(createElement(GuidePage, { self: null, topology: null }))).toContain('Add a route</h2>');
});

test('the system page renders without runtime facts, with the SNI router off and no TCP routes', () => {
	const html = renderToStaticMarkup(
		createElement(SystemPage, { topology, stats: null, self: null, model: model(topology, null, null) }),
	);
	expect(html).toContain('Traffic path');
	expect(html).toContain('off: no passthrough');
	expect(html).toContain('No passthrough domains');
});
