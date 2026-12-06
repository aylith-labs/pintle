import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button } from '../components/ui/Button';
import { ColumnsPicker } from '../components/ui/ColumnsPicker';
import { EmptyState } from '../components/ui/EmptyState';
import { FilterPills } from '../components/ui/FilterPills';
import { HoverCard } from '../components/ui/HoverCard';
import { Icon } from '../components/ui/Icon';
import { Splitter } from '../components/ui/Splitter';
import { Tip } from '../components/ui/Tip';
import { clock, fmtN } from '../format';
import { REQUEST_BUFFER, useNarrow, useNow, useRequests } from '../hooks';
import {
	PHONE_COLS,
	REQUEST_DESC_FIRST,
	REQUEST_PRESETS,
	type RequestColumn,
	RQCOLS,
	sortReq,
	splitList,
} from '../model';
import { getView, useToggleIn, useView } from '../state';
import type { ProxyRequest } from '../types';
import {
	assignIds,
	bufferSpanSec,
	clip,
	countBy,
	failureParts,
	failuresTip,
	filterPills,
	filterRequests,
	idleWindows,
	joinWords,
	keptReachMs,
	methodOptions,
	plainFailure,
	spanText,
	statusCounts,
	visibleColumns,
} from './requests/logic';
import { DetailEmpty, RequestDetail } from './requests/RequestDetail';
import { RequestFilters } from './requests/RequestFilters';
import { RequestList, RequestSkeleton } from './requests/RequestList';
import type { PageProps } from './types';
import './requests/requests.css';

export function RequestsPage({ model }: PageProps) {
	const [view, setView] = useView();
	const toggleIn = useToggleIn();
	const narrow = useNarrow();
	const live = view.live === 1;
	const read = useRequests(live);
	const now = useNow(1000);
	const data = read.data;
	const all = useMemo(() => data ?? [], [data]);
	const frozenAt = read.lastOkAt ?? now;

	const searchRef = useRef<HTMLInputElement>(null);
	useEffect(() => {
		const onKey = (event: globalThis.KeyboardEvent) => {
			if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest('input,textarea,select,[contenteditable="true"]')) return;
			event.preventDefault();
			searchRef.current?.focus();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, []);

	const ids = useMemo(() => assignIds(all), [all]);
	const failures = useMemo(() => failureParts(all), [all]);
	const failN = failures.total;
	const list = useMemo(
		() =>
			sortReq(
				filterRequests(
					all,
					{ rq: view.rq, fail: view.fail, meth: view.meth, scls: view.scls, dur: view.dur, range: view.range },
					frozenAt,
				),
				view.rsort,
				view.rdir,
			),
		[all, view.rq, view.fail, view.meth, view.scls, view.dur, view.range, view.rsort, view.rdir, frozenAt],
	);
	const listIds = useMemo(() => list.map((request) => ids.get(request) ?? ''), [list, ids]);
	const cols = useMemo<RequestColumn[]>(
		() => visibleColumns(narrow ? PHONE_COLS.requests : view.rcols, RQCOLS),
		[narrow, view.rcols],
	);
	const routed = useMemo(() => new Set(model.hosts.map((host) => host.host)), [model.hosts]);
	// "None were kept when you paused" is true only of a pause made here, not one a link carried in.
	const pausedHere = useRef(false);

	const pills = filterPills(view);
	const nFilters = pills.length;
	const methods = useMemo(() => methodOptions(all, splitList(view.meth)), [all, view.meth]);
	const methodCounts = useMemo(() => countBy(all, (request) => request.method), [all]);
	const classCounts = useMemo(() => statusCounts(all), [all]);
	const span = useMemo(() => bufferSpanSec(all), [all]);
	const idle = useMemo(() => idleWindows(all, frozenAt), [all, frozenAt]);

	const clearFilters = () => setView({ meth: '', scls: '', dur: '', range: '' });
	const removePill = (key: string) => {
		const at = key.indexOf(':');
		const kind = key.slice(0, at);
		const value = key.slice(at + 1);
		if (kind === 'meth' || kind === 'scls') toggleIn(kind, value);
		else if (kind === 'dur') setView({ dur: '' });
		else if (kind === 'range') setView({ range: '' });
	};

	// Selection: the URL holds the id; a request that left the buffer keeps its last-seen details.
	const selectedId = view.req;
	const lastSeen = useRef<{ id: string; request: ProxyRequest } | null>(null);
	let selected: ProxyRequest | null = null;
	if (selectedId && data) {
		for (const request of all) {
			if (ids.get(request) === selectedId) {
				selected = request;
				break;
			}
		}
		if (selected) lastSeen.current = { id: selectedId, request: selected };
	}
	const dropped = !selected && !!selectedId && lastSeen.current?.id === selectedId;
	const shown = selected ?? (dropped ? (lastSeen.current?.request ?? null) : null);
	const select = useCallback((id: string) => setView({ req: id }), [setView]);
	// Closing the details hands focus back to the row that opened them (or the list's first row).
	const closeDetails = useCallback(() => {
		const id = getView().req;
		setView({ req: '' });
		requestAnimationFrame(() => {
			const body = document.querySelector<HTMLElement>('.rq-body');
			const row =
				[...(body?.querySelectorAll<HTMLElement>('[data-req]') ?? [])].find((node) => node.dataset.req === id) ??
				body?.querySelector<HTMLElement>('[data-req][tabindex="0"]');
			row?.focus({ preventScroll: true });
		});
	}, [setView]);
	// Escape closes the details from anywhere on the page except a field or an open popover (each handles its own).
	useEffect(() => {
		const onKey = (event: globalThis.KeyboardEvent) => {
			if (event.key !== 'Escape' || event.defaultPrevented || !getView().req) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest('input,textarea,select,[contenteditable="true"],.pt-layer,[role="dialog"]')) return;
			event.preventDefault();
			closeDetails();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [closeDetails]);

	const sortBy = (key: RequestColumn) =>
		setView((current) => ({
			rsort: key,
			rdir:
				current.rsort === key
					? current.rdir === 'asc'
						? 'desc'
						: 'asc'
					: REQUEST_DESC_FIRST.includes(key)
						? 'desc'
						: 'asc',
		}));

	const listKey = [view.rq, view.fail, view.meth, view.scls, view.dur, view.range, view.rsort, view.rdir].join('|');

	const filtered = list.length !== all.length;
	const noun = all.length === 1 ? 'request' : 'requests';
	const countText = !data ? '\u00a0' : `${filtered ? `${fmtN(list.length)} of ` : ''}${fmtN(all.length)} ${noun}`;
	const pausedAt = data && !live ? `, paused at ${clock(frozenAt)}` : '';

	// Names what emptied the list: "The search “x”, Failures only and the filters GET and 5xx hide all 1,000 kept requests."
	const hid = [
		view.rq && `the search \u201c${clip(view.rq)}\u201d`,
		view.fail ? 'Failures only' : '',
		nFilters ? `the ${nFilters === 1 ? 'filter' : 'filters'} ${joinWords(pills.map((pill) => pill.label))}` : '',
	].filter(Boolean);
	const hidText = joinWords(hid);

	let body: ReactNode = null;
	if (!data && read.failure) {
		body = (
			<EmptyState
				title="Can't read the requests"
				actions={
					<Button icon="refresh" onClick={read.retry}>
						Retry now
					</Button>
				}
			>
				{`${plainFailure(read.failure)}. pintle may be restarting; the list tries again every few seconds.`}
			</EmptyState>
		);
	} else if (!data) {
		body = null;
	} else if (all.length === 0) {
		body = (
			<EmptyState title="No requests yet">
				{live
					? 'Requests show up here as soon as something is opened through pintle. It keeps the newest 1,000.'
					: pausedHere.current
						? 'None were kept when you paused. Resume to see new ones.'
						: 'The list is paused. Resume to see new requests.'}
			</EmptyState>
		);
	} else if (list.length === 0) {
		body = (
			<EmptyState
				title="No requests match"
				actions={
					<>
						{view.rq && <Button onClick={() => setView({ rq: '' })}>Clear search</Button>}
						{view.fail ? <Button onClick={() => setView({ fail: 0 })}>Turn off Failures only</Button> : null}
						{nFilters > 0 && <Button onClick={clearFilters}>Clear filters</Button>}
					</>
				}
			>
				{`${hidText.charAt(0).toUpperCase()}${hidText.slice(1)} ${hid.length > 1 || (!view.rq && !view.fail && nFilters > 1) ? 'hide' : 'hides'} all ${fmtN(all.length)} kept ${noun}.`}
			</EmptyState>
		);
	}

	return (
		<>
			<div className="pt-tool rq-tool">
				<label className={`input search${view.rq ? ' has-q' : ''}`}>
					<span className="faint">
						<Icon name="search" />
					</span>
					<input
						ref={searchRef}
						value={view.rq}
						placeholder="Find a host or path"
						aria-label="Find a host or path"
						onChange={(event) => setView({ rq: event.target.value })}
						onKeyDown={(event) => {
							if (event.key !== 'Escape') return;
							if (view.rq) setView({ rq: '' });
							else event.currentTarget.blur();
						}}
					/>
					<span className="kbd" aria-hidden="true">
						/
					</span>
					<button
						type="button"
						className="clear"
						aria-label="Clear search"
						onClick={() => {
							setView({ rq: '' });
							searchRef.current?.focus();
						}}
					>
						<Icon name="x" size={14} />
					</button>
				</label>
				<Tip text={data ? failuresTip(failures, fmtN) : 'Status 400 and up (not 499), or ended early'}>
					<Button
						icon="warn"
						className="rq-fail"
						pressed={!!view.fail}
						aria-label={
							data ? `Failures only, ${fmtN(failN)} ${failN === 1 ? 'failure' : 'failures'}` : 'Failures only'
						}
						onClick={() => setView({ fail: view.fail ? 0 : 1 })}
					>
						<span className="lbl">Failures</span>{' '}
						{/* No count before the first read: a 0 would claim there are none. The box stays, so nothing moves. */}
						<span className={`cnt${failN ? ' cnt-err' : ''}${data ? '' : ' rq-pending'}`}>
							{data ? fmtN(failN) : ''}
						</span>
					</Button>
				</Tip>
				<RequestFilters
					view={view}
					methods={methods}
					methodCounts={methodCounts}
					classCounts={classCounts}
					active={nFilters}
					reach={keptReachMs(all, frozenAt) / 1000}
					idle={idle}
					onToggle={toggleIn}
					onSet={setView}
					onClear={clearFilters}
				/>
				{pills.length > 0 && (
					<div className="pt-pill-row">
						<FilterPills pills={pills} onRemove={removePill} onClearAll={clearFilters} />
					</div>
				)}
				<span className="sp" />
				<HoverCard
					className={`count${filtered ? ' is-narrowed' : ''}`}
					title="Kept requests"
					rows={[
						['Buffer', `the newest ${fmtN(REQUEST_BUFFER)} requests`],
						['Kept now', data ? fmtN(all.length) : '—'],
						['Now covers', data ? (all.length > 1 ? `${spanText(span)} of traffic` : 'too few to say') : '—'],
						filtered && ['Shown', `${fmtN(list.length)}, after your search and filters`],
						['Older ones', 'dropped; totals live on Routes'],
						!live && ['Paused at', `${clock(frozenAt)}; new requests wait until you resume`],
					]}
				>
					<span aria-live="polite">
						{countText}
						{pausedAt && <span className="lbl-mid">{pausedAt}</span>}
					</span>
				</HoverCard>
				<Button
					icon={live ? 'pause' : 'play'}
					className="rq-pause"
					data-paused={!live}
					onClick={() => {
						pausedHere.current = live;
						setView({ live: live ? 0 : 1 });
					}}
				>
					<span className="swap">
						<span aria-hidden={!live} className={live ? undefined : 'off'}>
							Pause
						</span>
						<span aria-hidden={live} className={live ? 'off' : undefined}>
							Resume
						</span>
					</span>
				</Button>
				<ColumnsPicker
					columns={RQCOLS}
					value={view.rcols}
					onChange={(rcols) => setView({ rcols })}
					presets={REQUEST_PRESETS}
					narrow={narrow}
					narrowShown={4}
					narrowNote="At this width the list shows the host and path, Status and When; widen the window to choose."
				/>
			</div>
			{live && read.failure && data && (
				<div className="pt-notice warn" role="alert">
					<Icon name="warn" size={14} />
					<span className="grow">
						<b>Requests stopped refreshing.</b>{' '}
						<span className="muted">
							{plainFailure(read.failure)}.{read.lastOkAt ? ` Showing requests from ${clock(read.lastOkAt)}.` : ''}
						</span>
					</span>
					<Button icon="refresh" onClick={read.retry}>
						Retry now
					</Button>
				</div>
			)}
			<div className={`pt-split${shown || selectedId ? ' has-sel' : ''}`}>
				<div className="pt-list">
					{body ? (
						<div className="pt-scroll rq-msg">{body}</div>
					) : !data ? (
						<RequestSkeleton cols={cols} stacked={narrow} />
					) : (
						<RequestList
							key={narrow ? 'stacked' : 'wide'}
							stacked={narrow}
							list={list}
							listIds={listIds}
							cols={cols}
							listKey={listKey}
							sort={view.rsort}
							dir={view.rdir}
							onSort={sortBy}
							selectedId={selectedId}
							onSelect={select}
							now={now}
						/>
					)}
				</div>
				<Splitter value={view.dw} onChange={(dw) => setView({ dw })} />
				<aside
					className={`pt-detail${!shown && !selectedId ? ' is-empty' : ''}`}
					style={view.dw ? ({ '--pt-dw': `${view.dw}px` } as CSSProperties) : undefined}
					aria-label="Request details"
				>
					{shown ? (
						<RequestDetail
							request={shown}
							now={now}
							dropped={dropped}
							routed={routed.has(shown.hostname)}
							onClose={closeDetails}
						/>
					) : (
						<DetailEmpty hasSelection={!!selectedId && !!data} onClear={closeDetails} />
					)}
				</aside>
			</div>
		</>
	);
}
