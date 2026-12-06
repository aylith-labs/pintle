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
	/** Glossary search. */
	gq: '',
	/** Details pane width in px; 0 = sized to the window (the stylesheet's default). */
	dw: 0,
};

export type View = { [Key in keyof typeof DEF]: (typeof DEF)[Key] extends number ? number : string };
export type ViewPatch = Partial<View>;
type Snapshot = { tab: Tab; view: View };

const STORAGE_KEY = 'pintle:view';
const KEYS = Object.keys(DEF) as (keyof View)[];
/** The keys each tab's URL carries: a shared link holds only its own tab's state. */
export const TAB_KEYS: Record<Tab, (keyof View)[]> = {
	routes: ['q', 'prob', 'src', 'kind', 'stf', 'grp', 'sort', 'dir', 'cols', 'coll', 'host', 'dw'],
	requests: ['rq', 'fail', 'meth', 'scls', 'dur', 'range', 'rsort', 'rdir', 'rcols', 'req', 'live', 'dw'],
	system: [],
	guide: ['topic', 'fmt', 'gq'],
};
/** A selection and a pause live in the URL only: a fresh visit opens live, with no details pane. */
const NOT_STORED: (keyof View)[] = ['host', 'req', 'live'];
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
	for (const key of TAB_KEYS[tab]) {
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
		const stored: Partial<View> = { ...view };
		for (const key of NOT_STORED) delete stored[key];
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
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
	// A key the link carries wins, so a shared URL opens as sent; storage fills the keys it omits.
	assign(view, (key) => (parsed.params.has(key) ? parsed.params.get(key) : saved?.[key]));
	if (view.dw !== 0 && view.dw < 320) view.dw = DEF.dw;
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
	// The hash describes its own tab's keys only; the other tabs keep what they had.
	const view = { ...snapshot.view };
	assign(view, (key) => (parsed.params.has(key) ? parsed.params.get(key) : DEF[key]), TAB_KEYS[parsed.tab]);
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

/** Merges a patch into the view; replaces the current history entry, or adds one with `push` (a topic change Back should undo). */
export function setView(patch: ViewPatch | ((view: View) => ViewPatch), options: { push?: boolean } = {}) {
	const resolved = typeof patch === 'function' ? patch(snapshot.view) : patch;
	const view = { ...snapshot.view, ...resolved };
	// Opening details is a page of its own: Back closes them rather than leaving the app.
	const opens = (!snapshot.view.host && !!view.host) || (!snapshot.view.req && !!view.req);
	writeStorage(view);
	writeHistory(buildHash(snapshot.tab, view), !!options.push || opens);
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
