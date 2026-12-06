import type { Model } from '../model';
import type { ProxySelf, ProxyStats, ProxyTopology } from '../types';

/** What the shell hands every data page. View state (filters, selection) comes from `useView()`. */
export type PageProps = {
	topology: ProxyTopology;
	stats: ProxyStats | null;
	self: ProxySelf | null;
	model: Model;
};

/** The Guide renders even when pintle is unreachable, so everything it gets may be missing. */
export type GuidePageProps = {
	self: ProxySelf | null;
	topology: ProxyTopology | null;
};
