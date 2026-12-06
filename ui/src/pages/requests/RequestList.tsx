// biome-ignore-all lint/a11y/useSemanticElements: a windowed list positions its rows absolutely, which a <table> cannot; ARIA grid roles carry the semantics instead
// biome-ignore-all lint/a11y/useFocusableInteractive: the rows are the focusable parts; the grid and its row group are not
import { useVirtualizer } from '@tanstack/react-virtual';
import {
	type CSSProperties,
	type KeyboardEvent,
	type MouseEvent,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import { Icon } from '../../components/ui/Icon';
import { Skeleton } from '../../components/ui/Skeleton';
import { ago } from '../../format';
import { type RequestColumn, RQCOLS } from '../../model';
import type { ProxyRequest } from '../../types';
import { useAbsTip } from './AbsTip';
import { anchoredScroll, gridMaxWidth, gridMinWidth, gridTemplate, ROW_H, STACK_ROW_H } from './logic';
import { RequestRow } from './RequestRow';

const OVERSCAN = 12;
/** Rows enter and leave the DOM in blocks of this many, so most scroll frames change nothing in it. */
const CHUNK = 8;

type Props = {
	list: ProxyRequest[];
	listIds: string[];
	cols: RequestColumn[];
	/** Changes when the search, a filter or the sort changes: the list then starts at the top. */
	listKey: string;
	sort: string;
	dir: string;
	onSort: (key: RequestColumn) => void;
	selectedId: string;
	onSelect: (id: string) => void;
	now: number;
	/** Phone width: host over path in one cell, taller rows. */
	stacked: boolean;
};

/** The sticky header's height: rows scroll under it, so every scroll-to-row keeps clear of it. */
const HEAD_H = ROW_H;

/**
 * The windowed list. It owns the virtualizer, so a scroll re-renders this component alone, never the
 * toolbar or the detail pane; rows are memoised and only the ones entering the window mount.
 */
export function RequestList({
	list,
	listIds,
	cols,
	listKey,
	sort,
	dir,
	onSort,
	selectedId,
	onSelect,
	now,
	stacked,
}: Props) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);
	const { onPointerOver, onPointerOut, onFocus, onBlur, tip } = useAbsTip();
	const rowH = stacked ? STACK_ROW_H : ROW_H;
	// The row with keyboard focus stays mounted when it leaves the window (new requests landing above
	// push it down before the scroll anchor catches up), so focus is never dropped to the page.
	const focusedId = useRef('');
	const focusedAt = useRef(0);
	const virtualizer = useVirtualizer({
		count: list.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => rowH,
		overscan: OVERSCAN,
		scrollMargin: HEAD_H,
		// A row scrolled into view lands below the sticky header, never under it.
		scrollPaddingStart: HEAD_H,
		useFlushSync: false,
		rangeExtractor: (range) => {
			const first = Math.max(0, Math.floor((range.startIndex - OVERSCAN) / CHUNK) * CHUNK);
			const last = Math.min(range.count - 1, Math.ceil((range.endIndex + OVERSCAN) / CHUNK) * CHUNK);
			const indexes: number[] = [];
			for (let at = first; at <= last; at++) indexes.push(at);
			const focused = focusedId.current ? listIds.indexOf(focusedId.current) : -1;
			if (focused >= 0 && (focused < first || focused > last)) {
				indexes.push(focused);
				indexes.sort((a, b) => a - b);
			}
			return indexes;
		},
	});
	const items = virtualizer.getVirtualItems();

	// New requests land above the rows being read: hold the reader's place. A changed sort or filter starts at the top.
	const previous = useRef<{ key: string; ids: string[] }>({ key: listKey, ids: listIds });
	useLayoutEffect(() => {
		const before = previous.current;
		previous.current = { key: listKey, ids: listIds };
		const scroller = scrollRef.current;
		if (!scroller || before.ids === listIds) return;
		if (before.key !== listKey) {
			scroller.scrollTop = 0;
			return;
		}
		const next = anchoredScroll(before.ids, listIds, scroller.scrollTop, rowH);
		if (next !== null) scroller.scrollTop = next;
	}, [listIds, listKey, rowH]);

	// A link that carries a request lands on its row.
	const arrived = useRef('');
	useEffect(() => {
		if (!selectedId || arrived.current === selectedId) return;
		const at = listIds.indexOf(selectedId);
		if (at < 0) return;
		arrived.current = selectedId;
		// After the frame: a virtualizer that (re)attaches to its scroller in the same commit resets it to the top.
		let done = false;
		const frame = requestAnimationFrame(() => {
			done = true;
			virtualizer.scrollToIndex(at, { align: 'auto' });
		});
		return () => {
			if (done) return;
			cancelAnimationFrame(frame);
			arrived.current = '';
		};
	}, [selectedId, listIds, virtualizer]);

	// Keyboard focus follows a move to a row that may not be mounted yet.
	const pendingFocus = useRef<number | null>(null);
	useLayoutEffect(() => {
		if (pendingFocus.current === null) return;
		const row = bodyRef.current?.querySelector<HTMLElement>(`[data-index="${pendingFocus.current}"]`);
		if (!row) return;
		pendingFocus.current = null;
		row.focus({ preventScroll: true });
	});
	const focusIndex = (index: number) => {
		pendingFocus.current = index;
		virtualizer.scrollToIndex(index, { align: 'auto' });
		const row = bodyRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
		if (row) {
			pendingFocus.current = null;
			row.focus({ preventScroll: true });
		}
	};

	// The focused request left the kept list (the oldest go first): focus moves to the row now in its place.
	useLayoutEffect(() => {
		const id = focusedId.current;
		if (!id || listIds.includes(id) || document.activeElement !== document.body || !listIds.length) return;
		focusIndex(Math.min(focusedAt.current, listIds.length - 1));
	});

	const onBodyClick = (event: MouseEvent<HTMLElement>) => {
		const row = (event.target as Element).closest<HTMLElement>('[data-req]');
		if (row?.dataset.req) onSelect(row.dataset.req);
	};
	const onBodyKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		const row = (event.target as Element).closest<HTMLElement>('[data-req]');
		if (!row) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			if (row.dataset.req) onSelect(row.dataset.req);
			return;
		}
		const at = Number(row.dataset.index);
		const page = Math.max(1, Math.floor(((scrollRef.current?.clientHeight ?? 340) - HEAD_H) / rowH) - 1);
		const target =
			event.key === 'ArrowDown'
				? at + 1
				: event.key === 'ArrowUp'
					? at - 1
					: event.key === 'PageDown'
						? at + page
						: event.key === 'PageUp'
							? at - page
							: event.key === 'Home'
								? 0
								: event.key === 'End'
									? list.length - 1
									: null;
		if (target === null) return;
		event.preventDefault();
		focusIndex(Math.max(0, Math.min(list.length - 1, target)));
	};

	const gridStyle = useMemo(
		() =>
			({
				'--rq-cols': gridTemplate(cols),
				'--rq-min': `${gridMinWidth(cols)}px`,
				'--rq-max': `${gridMaxWidth(cols)}px`,
			}) as CSSProperties,
		[cols],
	);
	const tabId = items.some((item) => listIds[item.index] === selectedId) ? selectedId : listIds[items[0]?.index ?? 0];

	return (
		<div className="pt-scroll" ref={scrollRef}>
			<div
				className="rq-grid"
				role="grid"
				aria-label="Requests"
				aria-rowcount={list.length + 1}
				aria-colcount={cols.length}
				style={gridStyle}
			>
				<div className="rq-head" role="row" aria-rowindex={1}>
					{cols.map((key) => {
						const active = sort === key;
						return (
							<div
								key={key}
								role="columnheader"
								className={RQCOLS[key].right ? 'r' : undefined}
								aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
							>
								<button type="button" className="th" onClick={() => onSort(key)}>
									{stacked && key === 'host' ? 'Host and path' : RQCOLS[key].label}
									<span className="si">
										<Icon name={active ? (dir === 'asc' ? 'sortUp' : 'sortDown') : 'sortNone'} size={12} />
									</span>
								</button>
							</div>
						);
					})}
				</div>
				<div
					className="rq-body"
					role="rowgroup"
					ref={bodyRef}
					style={{ height: virtualizer.getTotalSize() }}
					onClick={onBodyClick}
					onKeyDown={onBodyKeyDown}
					onPointerOver={onPointerOver}
					onPointerOut={onPointerOut}
					onFocus={(event) => {
						const row = event.target as HTMLElement;
						focusedId.current = row.dataset.req ?? '';
						focusedAt.current = Number(row.dataset.index ?? 0);
						onFocus(event);
					}}
					onBlur={(event) => {
						const row = event.target as HTMLElement;
						const next = event.relatedTarget as HTMLElement | null;
						// A row removed by a refresh blurs while still attached: check once the commit is done.
						if (!next?.closest('.rq-body'))
							queueMicrotask(() => {
								if (row.isConnected && focusedId.current === row.dataset.req) focusedId.current = '';
							});
						onBlur();
					}}
				>
					{items.map((item) => {
						const request = list[item.index];
						const id = listIds[item.index];
						return (
							<RequestRow
								key={id}
								request={request}
								id={id}
								index={item.index}
								y={item.start - HEAD_H}
								cols={cols}
								selected={id === selectedId}
								tabStop={id === tabId}
								when={ago(request.timestamp, now)}
								stacked={stacked}
							/>
						);
					})}
				</div>
			</div>
			{tip}
		</div>
	);
}

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];
const SKELETON_WIDTH: Record<RequestColumn, string[]> = {
	host: ['70%', '55%', '80%', '62%'],
	path: ['45%', '68%', '38%', '58%'],
	status: ['28px'],
	ms: ['36px', '28px', '44px'],
	when: ['52px', '60px'],
	method: ['34px'],
	size: ['44px', '36px'],
	target: ['60%', '48%'],
};

/** The first load: the same header and row grid the list will have, with bars where the text goes. */
export function RequestSkeleton({ cols, stacked }: { cols: RequestColumn[]; stacked: boolean }) {
	const gridStyle = {
		'--rq-cols': gridTemplate(cols),
		'--rq-min': `${gridMinWidth(cols)}px`,
		'--rq-max': `${gridMaxWidth(cols)}px`,
	} as CSSProperties;
	return (
		<div className="pt-scroll">
			<div className="rq-grid rq-skel" aria-busy="true" style={gridStyle}>
				<span className="sr" role="status">
					Loading requests
				</span>
				<div className="rq-head" aria-hidden="true">
					{cols.map((key) => (
						<div key={key} className={RQCOLS[key].right ? 'r' : undefined}>
							<span className="th">{stacked && key === 'host' ? 'Host and path' : RQCOLS[key].label}</span>
						</div>
					))}
				</div>
				{SKELETON_ROWS.map((row) => (
					<div key={row} className={`rq-row${stacked ? ' rq-stack' : ''}`} aria-hidden="true">
						{cols.map((key) => {
							const widths = SKELETON_WIDTH[key];
							return (
								<div key={key} className={RQCOLS[key].right ? 'r' : undefined}>
									<Skeleton width={widths[row % widths.length]} height="14px" />
									{stacked && key === 'host' && <Skeleton width="40%" height="12px" />}
								</div>
							);
						})}
					</div>
				))}
			</div>
		</div>
	);
}
