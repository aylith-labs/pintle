import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fetchRequests, fetchSelf, fetchStats, fetchTopology } from './api';
import { createPollingResource, type PollingState } from './polling';
import type { ProxyRequest, ProxySelf, ProxyStats, ProxyTopology } from './types';

export const TOPOLOGY_MS = 10_000;
export const STATS_MS = 3_000;
export const REQUESTS_MS = 2_000;
export const SELF_MS = 10_000;
/** The request buffer pintle keeps (`maxBufferSize` in internal/stats). */
export const REQUEST_BUFFER = 1000;

export type Polled<T> = PollingState<T> & {
	/** The last read's error, kept through the next read and cleared only by a success. */
	failure: string | null;
	/** When the last successful read landed; null before the first. */
	lastOkAt: number | null;
	/** When the latest read started; null before the first. */
	attemptAt: number | null;
	/** When the next scheduled read starts; null while polling is off. */
	nextAt: number | null;
	retry: () => void;
};

type Timing = { failure: string | null; lastOkAt: number | null; attemptAt: number | null };

/**
 * Polls `fetcher` every `intervalMs` while `enabled`. Turning `enabled` off stops the timer and keeps
 * the data; turning it on reads at once. With no data yet, one read happens even while disabled.
 */
function usePolling<T>(fetcher: (signal: AbortSignal) => Promise<T>, intervalMs: number, enabled = true): Polled<T> {
	const [state, setState] = useState<PollingState<T> & Timing>({
		data: null,
		isLoading: true,
		isRefreshing: false,
		error: null,
		failure: null,
		lastOkAt: null,
		attemptAt: null,
	});
	const fetcherRef = useRef(fetcher);
	fetcherRef.current = fetcher;
	const resourceRef = useRef<ReturnType<typeof createPollingResource<T>> | null>(null);

	useEffect(() => {
		const resource = createPollingResource(
			(signal) => fetcherRef.current(signal),
			(next) =>
				setState((previous) => {
					const busy = next.isLoading || next.isRefreshing;
					const succeeded = !busy && next.error === null && next.data !== null;
					return {
						...next,
						failure: next.error ?? (succeeded ? null : previous.failure),
						attemptAt: busy ? Date.now() : previous.attemptAt,
						lastOkAt: succeeded ? Date.now() : previous.lastOkAt,
					};
				}),
		);
		resourceRef.current = resource;
		return () => {
			resource.dispose();
			if (resourceRef.current === resource) resourceRef.current = null;
		};
	}, []);

	useEffect(() => {
		const resource = resourceRef.current;
		if (!resource) return;
		if (!enabled) {
			if (resource.state.data === null) void resource.poll();
			return;
		}
		void resource.poll();
		const id = setInterval(() => {
			void resource.poll();
		}, intervalMs);
		return () => clearInterval(id);
	}, [enabled, intervalMs]);

	const retry = useCallback(() => {
		void resourceRef.current?.retry();
	}, []);
	const nextAt = enabled && state.attemptAt !== null ? state.attemptAt + intervalMs : null;
	return { ...state, nextAt, retry };
}

export function useTopology() {
	return usePolling<ProxyTopology>(fetchTopology, TOPOLOGY_MS);
}

export function useStats() {
	return usePolling<ProxyStats>(fetchStats, STATS_MS);
}

export function useSelf() {
	return usePolling<ProxySelf>(fetchSelf, SELF_MS);
}

/** The newest `REQUEST_BUFFER` requests. Mount it only on the Requests tab; pass `enabled=false` while paused. */
export function useRequests(enabled: boolean) {
	return usePolling<ProxyRequest[]>((signal) => fetchRequests(REQUEST_BUFFER, signal), REQUESTS_MS, enabled);
}

/** `Date.now()`, re-rendering every `intervalMs`. */
export function useNow(intervalMs = 1000): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), intervalMs);
		return () => clearInterval(id);
	}, [intervalMs]);
	return now;
}

export const NARROW_QUERY = '(max-width: 760px)';

function subscribeMedia(query: string) {
	return (listener: () => void) => {
		if (typeof window === 'undefined' || !window.matchMedia) return () => {};
		const media = window.matchMedia(query);
		media.addEventListener('change', listener);
		return () => media.removeEventListener('change', listener);
	};
}

export function useMediaQuery(query: string): boolean {
	const subscribe = useCallback((listener: () => void) => subscribeMedia(query)(listener), [query]);
	return useSyncExternalStore(
		subscribe,
		() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
		() => false,
	);
}

/** True under 760 px: tabs become a picker, tables show the phone column set, details cover the list. */
export function useNarrow(): boolean {
	return useMediaQuery(NARROW_QUERY);
}

export type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'proxy-theme';
const THEMES: Theme[] = ['system', 'light', 'dark'];

function readTheme(): Theme {
	try {
		const stored = window.localStorage.getItem(THEME_KEY) as Theme | null;
		return stored && THEMES.includes(stored) ? stored : 'system';
	} catch {
		return 'system';
	}
}

/** System / Light / Dark, persisted; sets `.dark` and `color-scheme` on `<html>` and follows the OS on System. */
export function useTheme() {
	const [theme, setTheme] = useState<Theme>(() => (typeof window === 'undefined' ? 'system' : readTheme()));
	const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');

	useEffect(() => {
		const dark = theme === 'dark' || (theme === 'system' && prefersDark);
		const root = document.documentElement;
		root.classList.toggle('dark', dark);
		root.style.colorScheme = dark ? 'dark' : 'light';
		try {
			window.localStorage.setItem(THEME_KEY, theme);
		} catch {
			/* storage unavailable; the theme still applies for this visit */
		}
	}, [theme, prefersDark]);

	const cycleTheme = useCallback(() => {
		setTheme((previous) => THEMES[(THEMES.indexOf(previous) + 1) % THEMES.length]);
	}, []);

	return { theme, setTheme, cycleTheme };
}
