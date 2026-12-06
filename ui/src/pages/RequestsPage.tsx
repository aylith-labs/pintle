import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button } from '../components/ui/Button';
import { ColumnsPicker } from '../components/ui/ColumnsPicker';
import { EmptyState } from '../components/ui/EmptyState';
import { FilterPills } from '../components/ui/FilterPills';
import { HoverCard } from '../components/ui/HoverCard';
import { Icon } from '../components/ui/Icon';
import { Skeleton } from '../components/ui/Skeleton';
import { Splitter } from '../components/ui/Splitter';
import { Tip } from '../components/ui/Tip';
import { clock, fmtN } from '../format';
import { REQUEST_BUFFER, useNarrow, useNow, useRequests } from '../hooks';
import {
	isFailure,
	PHONE_COLS,
	REQUEST_DESC_FIRST,
	REQUEST_PRESETS,
	type RequestColumn,
	RQCOLS,
	reqFiltered,
	sortReq,
	splitList,
} from '../model';
import { useToggleIn, useView } from '../state';
import type { ProxyRequest } from '../types';
import {
	assignIds,
	bufferSpanSec,
	classOf,
	countBy,
	filterPills,
	methodOptions,
	spanText,
	visibleColumns,
} from './requests/logic';
import { DetailEmpty, RequestDetail } from './requests/RequestDetail';
import { RequestFilters } from './requests/RequestFilters';
import { RequestList } from './requests/RequestList';
import type { PageProps } from './types';
import './requests/requests.css';

const _OVERSCAN = 10;

export function RequestsPage(_props: PageProps) {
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
	const failN = useMemo(() => all.filter((request) => isFailure(request.status)).length, [all]);
	const list = useMemo(
		() =>
			sortReq(
				reqFiltered(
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

	const pills = filterPills(view);
	const nFilters = pills.length;
	const methods = useMemo(() => methodOptions(all, splitList(view.meth)), [all, view.meth]);
	const methodCounts = useMemo(() => countBy(all, (request) => request.method), [all]);
	const classCounts = useMemo(() => countBy(all, classOf), [all]);
	const span = useMemo(() => bufferSpanSec(all), [all]);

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
	const clearSelection = useCallback(() => setView({ req: '' }), [setView]);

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
	const countText = !data
		? '\u00a0'
		: filtered
			? `${fmtN(list.length)} of ${fmtN(all.length)}`
			: `${fmtN(all.length)} ${all.length === 1 ? 'request' : 'requests'}`;

	const hid = [
		view.rq && `search \u201c${view.rq}\u201d`,
		view.fail ? 'Failures only' : '',
		nFilters ? `${nFilters} ${nFilters === 1 ? 'filter' : 'filters'}` : '',
	].filter(Boolean);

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
				{`GET /api/requests: ${read.failure}.`}
			</EmptyState>
		);
	} else if (!data) {
		body = (
			<div className="rq-skel" aria-busy="true">
				<span className="sr" role="status">
					Loading requests
				</span>
				{SKELETON_WIDTHS.map((width) => (
					<div key={width}>
						<Skeleton width={width} height="14px" />
						<Skeleton width="160px" height="14px" />
						<Skeleton width="40px" height="14px" />
					</div>
				))}
			</div>
		);
	} else if (all.length === 0) {
		body = (
			<EmptyState title="No requests yet">
				{live
					? 'Requests show up here as soon as something is opened through pintle. It keeps the newest 1,000.'
					: 'None were kept when you paused. Resume to see new ones.'}
			</EmptyState>
		);
	} else if (list.length === 0) {
		body = (
			<EmptyState
				title="No requests match"
				actions={
					<>
						{view.rq && <Button onClick={() => setView({ rq: '' })}>Clear search</Button>}
						{view.fail ? <Button onClick={() => setView({ fail: 0 })}>Show all requests</Button> : null}
						{nFilters > 0 && <Button onClick={clearFilters}>Clear filters</Button>}
					</>
				}
			>
				{`${hid.join(', ')} hid all ${fmtN(all.length)} kept requests.`}
			</EmptyState>
		);
	}

	return (
		<>
			<div className="pt-tool">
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
					<span className="kbd">/</span>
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
				<Tip text="Status 400 and up; 499 (client closed) is not a failure">
					<Button
						icon="warn"
						className="rq-fail"
						pressed={!!view.fail}
						aria-label="Failures only"
						onClick={() => setView({ fail: view.fail ? 0 : 1 })}
					>
						<span className="lbl">Failures</span> <span className={`cnt${failN ? ' cnt-err' : ''}`}>{failN}</span>
					</Button>
				</Tip>
				<RequestFilters
					view={view}
					methods={methods}
					methodCounts={methodCounts}
					classCounts={classCounts}
					active={nFilters}
					onToggle={toggleIn}
					onSet={setView}
					onClear={clearFilters}
				/>
				<FilterPills pills={pills} onRemove={removePill} onClearAll={clearFilters} />
				<span className="sp" />
				<HoverCard
					className="count"
					title="Kept requests"
					rows={[
						['Buffer', `the newest ${fmtN(REQUEST_BUFFER)} requests`],
						['Kept now', data ? fmtN(all.length) : '—'],
						['Now covers', data ? (all.length > 1 ? `${spanText(span)} of traffic` : 'too few to say') : '—'],
						filtered && ['Shown', `${fmtN(list.length)}, after your search and filters`],
						['Older ones', 'dropped; totals live on Routes'],
					]}
				>
					<span aria-live="polite">{countText}</span>
				</HoverCard>
				<Button
					icon={live ? 'pause' : 'play'}
					className="rq-pause"
					data-paused={!live}
					onClick={() => setView({ live: live ? 0 : 1 })}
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
				/>
			</div>
			{!live && (
				<div className="pt-notice" role="status">
					<Icon name="pause" size={14} />
					<span>Paused at {clock(frozenAt)}. New requests wait until you resume.</span>
				</div>
			)}
			{live && read.failure && data && (
				<div className="pt-notice warn" role="alert">
					<Icon name="warn" size={14} />
					<span className="grow">
						<b>Requests stopped refreshing.</b>{' '}
						<span className="muted">
							GET /api/requests: {read.failure}.{read.lastOkAt ? ` Showing requests from ${clock(read.lastOkAt)}.` : ''}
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
						<div className="pt-scroll">{body}</div>
					) : (
						<RequestList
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
					className="pt-detail"
					style={{ '--pt-dw': `${view.dw}px` } as CSSProperties}
					aria-label="Request details"
				>
					{shown ? (
						<RequestDetail request={shown} now={now} dropped={dropped} onBack={clearSelection} />
					) : (
						<DetailEmpty hasSelection={!!selectedId && !!data} onClear={clearSelection} />
					)}
				</aside>
			</div>
		</>
	);
}

const SKELETON_WIDTHS = ['150px', '190px', '130px', '170px', '150px', '200px', '140px', '180px'];
