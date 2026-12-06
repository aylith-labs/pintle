import { type CSSProperties, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { Splitter } from '../components/ui/Splitter';
import { useNarrow, useNow } from '../hooks';
import {
	filtered,
	groupHosts,
	groupKey,
	type ModelHost,
	PHONE_COLS,
	RCOLS,
	ROUTE_DESC_FIRST,
	type RouteColumn,
	splitList,
	UNROUTED,
} from '../model';
import { getView, useView } from '../state';
import { HostDetail, UnroutedDetail } from './routes/HostDetail';
import { RouteTable } from './routes/RouteTable';
import { Toolbar } from './routes/Toolbar';
import type { PageProps } from './types';
import './routes/routes.css';

const NO_FILTERS = { q: '', prob: 0, src: '', kind: '', stf: '' };
const UNROUTED_WORDS = ['unrouted', 'requests for unknown hosts'];

export function RoutesPage({ model, self }: PageProps) {
	const [view, setView] = useView();
	const narrow = useNarrow();
	const now = useNow(5000);
	const searchRef = useRef<HTMLInputElement>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const detailRef = useRef<HTMLElement>(null);

	const { q, prob, src, kind, stf } = view;
	const matches = useMemo(
		() => filtered(model.hosts, { q, prob, src, kind, stf }),
		[model.hosts, q, prob, src, kind, stf],
	);
	const activeFilters = splitList(view.src).length + splitList(view.kind).length + splitList(view.stf).length;

	const unrouted = model.unrouted?.totalRequests ? model.unrouted : undefined;
	const query = view.q.toLowerCase();
	const unroutedMatches =
		!!unrouted && !activeFilters && (!query || UNROUTED_WORDS.some((word) => word.includes(query)));
	const selectedUnrouted = view.host === UNROUTED;
	const selectedHost: ModelHost | undefined = selectedUnrouted
		? undefined
		: // Rows are keyed per route (a TCP port can share an HTTP hostname); a link may still carry a bare hostname.
			(model.hosts.find((host) => host.key === view.host) ?? model.hosts.find((host) => host.host === view.host));
	const selKey = selectedUnrouted ? UNROUTED : (selectedHost?.key ?? view.host);
	const selGroup = selectedHost ? groupKey(selectedHost, view.grp) : '';
	const known = selectedUnrouted ? !!unrouted : !!selectedHost;
	const hidden = known && (selectedUnrouted ? !unroutedMatches : !matches.some((host) => host === selectedHost));

	// A selected host the search or filters hide stays listed, with a notice saying so.
	const list = useMemo(() => {
		if (!view.host || selectedUnrouted) return matches;
		return selectedHost && !matches.includes(selectedHost) ? matches.concat(selectedHost) : matches;
	}, [matches, view.host, selectedUnrouted, selectedHost]);

	const groups = useMemo(() => groupHosts(list, view), [list, view]);
	const collapsed = useMemo(() => new Set(view.coll ? view.coll.split('|') : []), [view.coll]);
	const anyOpen = groups.some(([name]) => !collapsed.has(name));
	const groupCount = groups.filter(([name]) => name !== '').length;

	const columns = useMemo(() => {
		const wanted = splitList(narrow ? PHONE_COLS.routes : view.cols).filter((key): key is RouteColumn => key in RCOLS);
		const rest = wanted.filter((key) => key !== 'host');
		const shown = rest.filter(
			(key) => !(view.grp === 'source' && key === 'source') && !(view.grp === 'status' && key === 'status'),
		);
		return ['host' as RouteColumn, ...shown];
	}, [narrow, view.cols, view.grp]);

	const onSort = useCallback(
		(column: RouteColumn) =>
			setView((current) =>
				current.sort === column
					? { dir: current.dir === 'asc' ? 'desc' : 'asc' }
					: { sort: column, dir: ROUTE_DESC_FIRST.includes(column) ? 'desc' : 'asc' },
			),
		[setView],
	);
	const onToggleGroup = useCallback(
		(name: string) =>
			setView((current) => {
				const set = new Set(current.coll ? current.coll.split('|') : []);
				if (!set.delete(name)) set.add(name);
				return { coll: [...set].join('|') };
			}),
		[setView],
	);
	const onToggleAll = useCallback(
		() => setView({ coll: anyOpen ? groups.map(([name]) => name).join('|') : '' }),
		[setView, anyOpen, groups],
	);
	const onSelect = useCallback(
		(host: string) => setView((current) => ({ host: current.host === host ? '' : host })),
		[setView],
	);
	const unselect = useCallback(() => setView({ host: '' }), [setView]);

	// `/` focuses the search unless typing somewhere already.
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
			)
				return;
			event.preventDefault();
			searchRef.current?.focus();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, []);

	// Escape closes the details pane, unless something nearer owns it: a field being typed in, an open popover or card.
	const hasSelection = !!view.host;
	useEffect(() => {
		if (!hasSelection) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || event.defaultPrevented) return;
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
			)
				return;
			if (document.querySelector('#pt-layer .pop')) return;
			event.preventDefault();
			unselect();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [hasSelection, unselect]);

	// Landing on a selection (a link, a click, Back): reveal its row, focus the detail heading; on deselect, return to the row.
	const previous = useRef('');
	useEffect(() => {
		const rowOf = (host: string) =>
			scrollRef.current?.querySelector<HTMLElement>(`tr.row[data-host="${CSS.escape(host)}"]`) ?? null;
		const reveal = (row: HTMLElement) => {
			const scroller = scrollRef.current;
			if (!scroller) return;
			const rowBox = row.getBoundingClientRect();
			const box = scroller.getBoundingClientRect();
			if (rowBox.top < box.top + 72 || rowBox.bottom > box.bottom)
				scroller.scrollTop += rowBox.top - box.top - box.height / 3;
		};
		const before = previous.current;
		// Polls rebuild the host objects; only a change of selection lands, so typing and scrolling are left alone.
		if (before === selKey) return;
		previous.current = selKey;
		if (!selKey) {
			if (before) rowOf(before)?.focus({ preventScroll: true });
			return;
		}
		const land = () => {
			const row = rowOf(selKey);
			if (row) reveal(row);
			detailRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
			return !!row;
		};
		if (land()) return;
		// The row is in a collapsed group: open it, then land once it exists.
		const key = selGroup;
		if (key && getView().coll.split('|').includes(key)) {
			setView((current) => ({
				coll: current.coll
					.split('|')
					.filter((name) => name !== key)
					.join('|'),
			}));
			requestAnimationFrame(land);
		}
	}, [selKey, selGroup, setView]);

	const empty = !list.length && !unroutedMatches;
	const detail = selectedUnrouted ? (
		unrouted && <UnroutedDetail stats={unrouted} now={now} onBack={unselect} />
	) : selectedHost ? (
		<HostDetail host={selectedHost} self={self} now={now} onBack={unselect} />
	) : null;

	return (
		<>
			<Toolbar
				model={model}
				view={view}
				setView={setView}
				shown={matches.length}
				unknownShown={unroutedMatches}
				narrow={narrow}
				anyOpen={anyOpen}
				groupCount={groupCount}
				onToggleAll={onToggleAll}
				searchRef={searchRef}
			/>
			{view.host && hidden && (
				<div className="pt-notice" role="status">
					<Icon name="info" size={14} />
					<span>
						Showing <b>{selectedUnrouted ? 'Requests for unknown hosts' : (selectedHost?.host ?? view.host)}</b>: your
						search or filters hide it.
					</span>
					<Button variant="ghost" style={{ height: 26 }} onClick={() => setView(NO_FILTERS)}>
						Show it
					</Button>
				</div>
			)}
			{view.host && !known && (
				<div className="pt-notice" role="status">
					<Icon name="info" size={14} />
					<span>
						No route for <b>{view.host.replace(/^(http|tcp|pass|expect):/, '').replace(/:\d+$/, '')}</b> right now.
					</span>
					<Button variant="ghost" style={{ height: 26 }} onClick={unselect}>
						Clear selection
					</Button>
				</div>
			)}
			<div className={`pt-split${known ? ' has-sel' : ''}`}>
				<div className="pt-list">
					<div className="pt-scroll" ref={scrollRef}>
						{empty ? (
							<NoHosts total={model.hosts.length} view={view} activeFilters={activeFilters} setView={setView} />
						) : (
							<RouteTable
								groups={groups}
								columns={columns}
								narrow={narrow}
								sort={view.sort}
								dir={view.dir}
								collapsed={collapsed}
								selected={selKey}
								unrouted={unroutedMatches || selectedUnrouted ? unrouted : undefined}
								now={now}
								onSort={onSort}
								onToggleGroup={onToggleGroup}
								onSelect={onSelect}
							/>
						)}
					</div>
				</div>
				<Splitter value={view.dw} onChange={(dw) => setView({ dw })} />
				<aside
					ref={detailRef}
					className={`pt-detail${detail ? '' : ' is-empty'}`}
					style={view.dw ? ({ '--pt-dw': `${view.dw}px` } as CSSProperties) : undefined}
					aria-label="Host details"
				>
					{detail || (
						<div className="pt-detail-empty">
							<Icon name="info" size={20} />
							<p>Select a host to see its paths, where it came from and its latest requests.</p>
						</div>
					)}
				</aside>
			</div>
		</>
	);
}

function NoHosts({
	total,
	view,
	activeFilters,
	setView,
}: {
	total: number;
	view: ReturnType<typeof useView>[0];
	activeFilters: number;
	setView: ReturnType<typeof useView>[1];
}) {
	if (!total)
		return (
			<EmptyState title="No routes yet">
				Add <code>pintle.host</code> labels to a container, or list a host in routes.yaml. This page fills in on its
				own.
			</EmptyState>
		);
	const causes = [
		view.q && `your search “${view.q}”`,
		view.prob ? 'the Problems only switch' : '',
		activeFilters && `${activeFilters} filter${activeFilters > 1 ? 's' : ''}`,
	].filter((cause): cause is string => !!cause);
	const subject = causes.length > 1 ? `${causes.slice(0, -1).join(', ')} and ${causes.at(-1)}` : (causes[0] ?? '');
	const plural = causes.length > 1 || activeFilters > 1;
	const sentence = `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${plural ? 'hide' : 'hides'} all ${total} ${total === 1 ? 'host' : 'hosts'}.`;
	return (
		<EmptyState
			title="No hosts match"
			actions={
				<>
					{view.q && <Button onClick={() => setView({ q: '' })}>Clear search</Button>}
					{view.prob ? <Button onClick={() => setView({ prob: 0 })}>Show all hosts</Button> : null}
					{activeFilters > 0 && <Button onClick={() => setView({ src: '', kind: '', stf: '' })}>Clear filters</Button>}
				</>
			}
		>
			{sentence}
		</EmptyState>
	);
}
