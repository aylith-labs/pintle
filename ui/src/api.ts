import type { ProxyRequest, ProxySelf, ProxyStats, ProxyTopology } from './types';

/** A read with no answer in this long fails, so a hung pintle reads as an error rather than a spinner. */
export const REQUEST_TIMEOUT_MS = 5_000;

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
	const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
	let res: Response;
	try {
		res = await fetch(path, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
	} catch (error) {
		if (timeout.aborted) throw new Error(`No response after ${REQUEST_TIMEOUT_MS / 1000} s`);
		throw error;
	}
	if (!res.ok) throw new Error(`Proxy API request failed (${res.status})`);
	return res.json() as Promise<T>;
}

export async function fetchTopology(signal?: AbortSignal): Promise<ProxyTopology> {
	const data = await getJson<ProxyTopology>('/api/topology', signal);
	if (data.backendHealth) data.backendHealth.receivedAtMs = Date.now();
	return data;
}

export function fetchStats(signal?: AbortSignal): Promise<ProxyStats> {
	return getJson('/api/stats', signal);
}

export function fetchRequests(limit = 50, signal?: AbortSignal): Promise<ProxyRequest[]> {
	return getJson(`/api/requests?limit=${limit}`, signal);
}

export function fetchSelf(signal?: AbortSignal): Promise<ProxySelf> {
	return getJson('/api/self', signal);
}
