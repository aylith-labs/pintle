import { useCallback, useSyncExternalStore } from 'react';

export type Tab = 'routes' | 'requests' | 'system' | 'guide';
export const TABS: [Tab, string][] = [
	['routes', 'Routes'],
	['requests', 'Requests'],
	['system', 'System'],
	['guide', 'Guide'],
];

/** Every persisted view setting with its default. Lists are comma-joined; `coll` is `|`-joined. */
export const DEF = {
	q: '',
	prob: 0,
	src: '',
	kind: '',
	stf: '',
	grp: 'source',
	sort: 'status',
	dir: 'asc',
	cols: 'host,status,source,target,rate',
	coll: '',
	host: '',
	rq: '',
	fail: 0,
	meth: '',
	scls: '',
	dur: '',
	range: '',
	rsort: 'when',
	rdir: 'desc',
	rcols: 'host,path,status,ms,when',
	req: '',
	live: 1,
	topic: 'add',
	fmt: 'pintle',
	dw: 440,
};

export type View = { [Key in keyof typeof DEF]: (typeof DEF)[Key] extends number ? number : string };
export type ViewPatch = Partial<View>;
type Snapshot = { tab: Tab; view: View };

const STORAGE_KEY = 'pintle:view';
/** Selection keys: a link carrying one lands on it, whatever storage says. */
const URL_WINS: (keyof View)[] = ['host', 'req', 'topic'];
const KEYS = Object.keys(DEF) as (keyof View)[];
const TAB_IDS = TABS.map(([id]) => id);
const LEGACY: Record<string, Tab> = {
	'': 'routes',
	dashboard: 'routes',
	activity: 'requests',
	architecture: 'system',
	glossary: 'guide',
	endpoints: 'guide',
};

function coerce<Key extends keyof View>(key: Key, raw: unknown): View[Key] | undefined {
	if (raw === null || raw === undefined) return undefined;
	if (typeof DEF[key] === 'number') {
		const value = Number(raw);
		return (Number.isFinite(value) ? value : undefined) as View[Key] | undefined;
	}
	return String(raw) as View[Key];
}

function assign(target: View, source: (key: keyof View) => unknown, keys: (keyof View)[] = KEYS) {
	const writable = target as Record<keyof View, string | number>;
	for (const key of keys) {
		const value = coerce(key, source(key));
		if (value !== undefined) writable[key] = value;
	}
}

type ParsedHash = { tab: Tab; canonical: boolean; params: URLSearchParams };

export function parseHash(hash: string): ParsedHash {
	const body = hash.replace(/^#\/?/, '');
	const queryAt = body.indexOf('?');
	const path = (queryAt < 0 ? body : body.slice(0, queryAt)).replace(/\/$/, '');
	const params = new URLSearchParams(queryAt < 0 ? '' : body.slice(queryAt + 1));
	if ((TAB_IDS as string[]).includes(path)) return { tab: path as Tab, canonical: true, params };
	return { tab: LEGACY[path] ?? 'routes', canonical: false, params };
}

export function buildHash(tab: Tab, view: View): string {
	const params = new URLSearchParams();
	for (const key of KEYS) {
		const value = view[key];
		if (value !== DEF[key] && value !== '') params.set(key, String(value));
	}
	const query = params.toString();
	return `#/${tab}${query ? `?${query}` : ''}`;
}

/** The view a hash describes on its own: absent keys are defaults. */
export function viewFromHash(params: URLSearchParams): View {
	const view = { ...DEF } as View;
	assign(view, (key) => params.get(key));
	return view;
}

function readStorage(): Record<string, unknown> | null {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : null;
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

function writeStorage(view: View) {
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(view));
	} catch {
		/* storage unavailable (sandboxed frame); the hash still carries the state */
	}
}

function writeHistory(hash: string, push: boolean) {
	try {
		if (window.location.hash === hash) return;
		if (push) window.history.pushState(null, '', hash);
		else window.history.replaceState(null, '', hash);
	} catch {
		/* no history API (server render, tests) */
	}
}

const hasWindow = () => typeof window !== 'undefined' && !!window.location;

function initial(): Snapshot {
	const view = { ...DEF } as View;
	if (!hasWindow()) return { tab: 'routes', view };
	const parsed = parseHash(window.location.hash ?? '');
	const saved = readStorage();
	assign(view, (key) => (saved && key in saved ? saved[key] : parsed.params.get(key)));
	assign(view, (key) => parsed.params.get(key), URL_WINS);
	if (view.dw < 320) view.dw = DEF.dw;
	return { tab: parsed.tab, view };
}

let snapshot: Snapshot = initial();
let started = false;
const listeners = new Set<() => void>();

function publish(next: Snapshot) {
	snapshot = next;
	for (const listener of listeners) listener();
}

function onLocation() {
	const parsed = parseHash(window.location.hash ?? '');
	const view = viewFromHash(parsed.params);
	const next = { tab: parsed.tab, view };
	if (!parsed.canonical) writeHistory(buildHash(next.tab, view), false);
	if (buildHash(snapshot.tab, snapshot.view) === buildHash(next.tab, view)) return;
	writeStorage(view);
	publish(next);
}

function start() {
	if (started || !hasWindow() || typeof window.addEventListener !== 'function') return;
	started = true;
	writeHistory(buildHash(snapshot.tab, snapshot.view), false);
	window.addEventListener('popstate', onLocation);
	window.addEventListener('hashchange', onLocation);
}

function subscribe(listener: () => void) {
	start();
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

const getSnapshot = () => snapshot;

/** Merges a patch into the view; replaces the current history entry. */
export function setView(patch: ViewPatch | ((view: View) => ViewPatch)) {
	const resolved = typeof patch === 'function' ? patch(snapshot.view) : patch;
	const view = { ...snapshot.view, ...resolved };
	writeStorage(view);
	writeHistory(buildHash(snapshot.tab, view), false);
	publish({ tab: snapshot.tab, view });
}

/** Switches tab (a new history entry, so Back returns), optionally patching the view in the same step. */
export function navigate(tab: Tab, patch: ViewPatch = {}) {
	const view = { ...snapshot.view, ...patch };
	writeStorage(view);
	writeHistory(buildHash(tab, view), tab !== snapshot.tab);
	publish({ tab, view });
}

export function getView(): View {
	return snapshot.view;
}

export function useView(): [View, typeof setView] {
	const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
	return [current.view, setView];
}

export function useTab(): [Tab, typeof navigate] {
	const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
	return [current.tab, navigate];
}

/** Toggles one value in a comma-joined list key (`src`, `kind`, `stf`, `meth`, `scls`). */
export function useToggleIn() {
	return useCallback((key: 'src' | 'kind' | 'stf' | 'meth' | 'scls', value: string) => {
		setView((view) => {
			const list = view[key] ? view[key].split(',') : [];
			const next = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
			return { [key]: next.join(',') };
		});
	}, []);
}
