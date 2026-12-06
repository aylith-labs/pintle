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
import { ago } from '../../format';
import { type RequestColumn, RQCOLS } from '../../model';
import type { ProxyRequest } from '../../types';
import { useAbsTip } from './AbsTip';
import { anchoredScroll, gridMinWidth, gridTemplate, ROW_H } from './logic';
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
};

/**
 * The windowed list. It owns the virtualizer, so a scroll re-renders this component alone, never the
 * toolbar or the detail pane; rows are memoised and only the ones entering the window mount.
 */
export function RequestList({ list, listIds, cols, listKey, sort, dir, onSort, selectedId, onSelect, now }: Props) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);
	const { onPointerOver, onPointerOut, tip } = useAbsTip();
	const virtualizer = useVirtualizer({
		count: list.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => ROW_H,
		overscan: OVERSCAN,
		scrollMargin: ROW_H,
		useFlushSync: false,
		rangeExtractor: (range) => {
			const first = Math.max(0, Math.floor((range.startIndex - OVERSCAN) / CHUNK) * CHUNK);
			const last = Math.min(range.count - 1, Math.ceil((range.endIndex + OVERSCAN) / CHUNK) * CHUNK);
			const indexes: number[] = [];
			for (let at = first; at <= last; at++) indexes.push(at);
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
		const next = anchoredScroll(before.ids, listIds, scroller.scrollTop);
		if (next !== null) scroller.scrollTop = next;
	}, [listIds, listKey]);

	// A link that carries a request lands on its row.
	const arrived = useRef('');
	useEffect(() => {
		if (!selectedId || arrived.current === selectedId) return;
		const at = listIds.indexOf(selectedId);
		if (at < 0) return;
		arrived.current = selectedId;
		virtualizer.scrollToIndex(at, { align: 'auto' });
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
		const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 340) / ROW_H) - 2);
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
		() => ({ '--rq-cols': gridTemplate(cols), '--rq-min': `${gridMinWidth(cols)}px` }) as CSSProperties,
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
									{RQCOLS[key].label}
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
								y={item.start - ROW_H}
								cols={cols}
								selected={id === selectedId}
								tabStop={id === tabId}
								when={ago(request.timestamp, now)}
							/>
						);
					})}
				</div>
			</div>
			{tip}
		</div>
	);
}
