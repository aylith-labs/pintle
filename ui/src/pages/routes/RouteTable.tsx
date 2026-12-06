import {
	type FocusEvent,
	Fragment,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Chip } from '../../components/ui/Chip';
import { getLayer, placeAndFollow } from '../../components/ui/floating';
import { Icon } from '../../components/ui/Icon';
import { SortHeader } from '../../components/ui/SortHeader';
import { Tip } from '../../components/ui/Tip';
import { abs, ago, fmtN, pct } from '../../format';
import { type ModelHost, RCOLS, type RouteColumn, STC, srcLabel } from '../../model';
import type { RouteStats } from '../../types';
import { readableMs } from './helpers';
import { PathsButton } from './PathsButton';
import { StatusCell, UnroutedStatus } from './StatusCell';

const dash = <span className="faint">—</span>;

type Props = {
	groups: [string, ModelHost[]][];
	columns: RouteColumn[];
	narrow: boolean;
	sort: string;
	dir: string;
	collapsed: ReadonlySet<string>;
	selected: string;
	unrouted?: RouteStats;
	now: number;
	onSort: (column: RouteColumn) => void;
	onToggleGroup: (group: string) => void;
	onSelect: (host: string) => void;
};

/**
 * Sticky-header table of hosts, grouped. The rows are ONE Tab stop (roving): the last focused row, else
 * the selected one, else the first; Up/Down/Home/End move between rows, Enter/Space select.
 */
export function RouteTable(props: Props) {
	const { groups, columns, narrow, sort, dir, collapsed, selected, unrouted, now, onSort, onToggleGroup, onSelect } =
		props;
	const span = columns.length + 1;
	const tableRef = useRef<HTMLTableElement>(null);
	const [focused, setFocused] = useState('');
	const [focusTip, setFocusTip] = useState<{ anchor: HTMLElement; text: string } | null>(null);
	useFitColumns(tableRef);

	const keys = [
		...(unrouted ? ['(unrouted)'] : []),
		...groups.flatMap(([name, hosts]) => (collapsed.has(name) ? [] : hosts.map((host) => host.key))),
	];
	// Derived at render, so a filter, a collapse or a poll can never leave the table without a Tab stop.
	const tabStop = keys.includes(focused) ? focused : keys.includes(selected) ? selected : (keys[0] ?? '');

	const onRowFocus = (rowKey: string, event: FocusEvent<HTMLTableRowElement>) => {
		setFocused(rowKey);
		const row = event.currentTarget;
		if (event.target !== row || !row.matches(':focus-visible')) return;
		// Keyboard focus on a row shows what its cut cells hide, as hovering each one would.
		const cut = [...row.querySelectorAll<HTMLElement>('.trunc')].filter((el) => el.scrollWidth > el.clientWidth + 1);
		if (cut.length) setFocusTip({ anchor: cut[0], text: cut.map((el) => el.textContent ?? '').join('  ·  ') });
	};
	const onRowBlur = () => setFocusTip(null);

	const row = (rowKey: string, cells: ReactNode) => (
		<Row
			key={rowKey}
			rowKey={rowKey}
			selected={selected === rowKey}
			tabbable={tabStop === rowKey}
			onSelect={() => onSelect(rowKey)}
			onFocus={(event) => onRowFocus(rowKey, event)}
			onBlur={onRowBlur}
			cells={cells}
		/>
	);
	return (
		<>
			<table ref={tableRef} className="pt-t pt-t-fixed" aria-label="Hosts">
				<colgroup>
					{columns.map((column) => (
						<col key={column} className={`c-${column}`} />
					))}
					<col className="c-spacer" />
				</colgroup>
				<thead>
					<tr>
						{columns.map((column) => (
							<SortHeader
								key={column}
								label={narrow && RCOLS[column].short ? RCOLS[column].short : RCOLS[column].label}
								active={sort === column}
								dir={dir}
								right={RCOLS[column].right}
								onSort={() => onSort(column)}
							/>
						))}
						{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a header cell is not focusable; this one only absorbs slack width */}
						<th className="spacer" aria-hidden="true" />
					</tr>
				</thead>
				<tbody>
					{unrouted &&
						row(
							'(unrouted)',
							columns.map((column) => <UnroutedCell key={column} column={column} stats={unrouted} now={now} />),
						)}
					{groups.map(([name, hosts]) => {
						const open = !collapsed.has(name);
						const failing = hosts.filter((host) => STC[host.status] === 'err').length;
						const errors = hosts.filter((host) => STC[host.status] === 'warn').length;
						return (
							<Fragment key={name}>
								{name !== '' && (
									<tr className="grp">
										<td colSpan={span}>
											<button type="button" aria-expanded={open} onClick={() => onToggleGroup(name)}>
												<Icon name="chev" size={14} className="chev" />
												<span>{name}</span>
												<span className="cnt">{hosts.length}</span>
												{failing > 0 && (
													<Chip tone="err" style={{ height: 20 }}>
														{failing} failing
													</Chip>
												)}
												{errors > 0 && (
													<Chip tone="warn" style={{ height: 20 }}>
														{errors} with errors
													</Chip>
												)}
											</button>
										</td>
									</tr>
								)}
								{open &&
									hosts.map((host) =>
										row(
											host.key,
											columns.map((column) => (
												<HostCell key={column} column={column} host={host} now={now} tabbable={tabStop === host.key} />
											)),
										),
									)}
							</Fragment>
						);
					})}
				</tbody>
			</table>
			{focusTip && <FocusTip anchor={focusTip.anchor} text={focusTip.text} />}
		</>
	);
}

/** The full text of a focused row's cut cells, styled as the hover tip. */
function FocusTip({ anchor, text }: { anchor: HTMLElement; text: string }) {
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (ref.current && anchor.isConnected) return placeAndFollow(ref.current, anchor);
	}, [anchor]);
	return createPortal(
		<div ref={ref} className="tip" role="tooltip">
			{text}
		</div>,
		getLayer(),
	);
}

/** Least Host and Target widths from 1800 px up; they grow to fit the longest name while the list has room. */
const WIDE_HOST = 300;
const WIDE_TARGET = 240;

/**
 * On wide screens, sizes Host and Target to their longest text (as far as the list's spare width allows),
 * so nothing is cut while space is free and Errors stays right after its data. Below 1800 px the CSS
 * ignores the variables.
 */
function useFitColumns(tableRef: { current: HTMLTableElement | null }) {
	useLayoutEffect(() => {
		const table = tableRef.current;
		const scroller = table?.parentElement;
		if (!table || !scroller) return;
		const textWidth = (el: Element) => {
			const range = document.createRange();
			range.selectNodeContents(el);
			return range.getBoundingClientRect().width;
		};
		const fit = () => {
			const pad = (cell: Element | null) => {
				if (!cell) return 0;
				const style = getComputedStyle(cell);
				return Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
			};
			let host = 0;
			for (const cell of table.querySelectorAll('td.host .cell')) {
				let width = 0;
				for (const child of cell.children) width += textWidth(child) + 2;
				host = Math.max(host, width);
			}
			let target = 0;
			for (const el of table.querySelectorAll('td .tgt, td .paths')) target = Math.max(target, textWidth(el));
			host = Math.ceil(host + pad(table.querySelector('td.host')) + 2);
			target = Math.ceil(target + pad(table.querySelector('td .tgt, td .paths')?.closest('td') ?? null) + 2);
			// Everything but Host, Target and the spacer keeps its CSS width; those two share what is left.
			let fixed = 0;
			for (const col of table.querySelectorAll('col')) {
				if (/c-(host|target|spacer)/.test(col.className)) continue;
				fixed += Number.parseFloat(getComputedStyle(col).width) || 0;
			}
			const room = scroller.clientWidth - fixed;
			const wantHost = Math.max(WIDE_HOST, host);
			const wantTarget = table.querySelector('col.c-target') ? Math.max(WIDE_TARGET, target) : 0;
			let hostWidth = wantHost;
			let targetWidth = wantTarget;
			if (wantHost + wantTarget > room) {
				// Not enough for both: neither drops below its default, the rest goes by need.
				const spare = Math.max(0, room - WIDE_HOST - (wantTarget ? WIDE_TARGET : 0));
				const extra = wantHost - WIDE_HOST + (wantTarget ? wantTarget - WIDE_TARGET : 0) || 1;
				hostWidth = WIDE_HOST + Math.floor((spare * (wantHost - WIDE_HOST)) / extra);
				targetWidth = wantTarget ? WIDE_TARGET + Math.floor((spare * (wantTarget - WIDE_TARGET)) / extra) : 0;
			}
			const set = (name: string, value: number) => {
				const next = `${value}px`;
				if (table.style.getPropertyValue(name) !== next) table.style.setProperty(name, next);
			};
			set('--rt-host-w', hostWidth);
			if (targetWidth) set('--rt-target-w', targetWidth);
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(scroller);
		return () => observer.disconnect();
	});
}

function Row({
	rowKey,
	selected,
	tabbable,
	onSelect,
	onFocus,
	onBlur,
	cells,
}: {
	rowKey: string;
	selected: boolean;
	tabbable: boolean;
	onSelect: () => void;
	onFocus: (event: FocusEvent<HTMLTableRowElement>) => void;
	onBlur: () => void;
	cells: ReactNode;
}) {
	// A portalled popover opened from a cell bubbles its events through React to the row; only the row's own DOM counts.
	const own = (event: MouseEvent | KeyboardEvent) => event.currentTarget.contains(event.target as Node);
	const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
		if (!own(event)) return;
		const self = event.target === event.currentTarget;
		if ((event.key === 'Enter' || event.key === ' ') && self) {
			event.preventDefault();
			onSelect();
		} else if ((event.key === 'Home' || event.key === 'End') && self) {
			const rows = event.currentTarget.closest('tbody')?.querySelectorAll<HTMLElement>('tr.row');
			const target = rows?.[event.key === 'Home' ? 0 : rows.length - 1];
			if (target) {
				event.preventDefault();
				target.focus();
			}
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const down = event.key === 'ArrowDown';
			let next = down ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
			while (next && !next.classList.contains('row'))
				next = down ? next.nextElementSibling : next.previousElementSibling;
			if (next instanceof HTMLElement) {
				event.preventDefault();
				next.focus();
			}
		}
	};
	return (
		<tr
			className="row"
			data-host={rowKey}
			aria-selected={selected}
			tabIndex={tabbable ? 0 : -1}
			onClick={(event) => {
				if (own(event)) onSelect();
			}}
			onKeyDown={onKeyDown}
			onFocus={onFocus}
			onBlur={onBlur}
		>
			{cells}
			<td className="spacer" />
		</tr>
	);
}

function HostCell({
	column,
	host,
	now,
	tabbable,
}: {
	column: RouteColumn;
	host: ModelHost;
	now: number;
	/** The row holds the table's Tab stop: its paths button is the next stop. */
	tabbable: boolean;
}) {
	const stats = host.stats;
	switch (column) {
		case 'host':
			return (
				<td className="host">
					<div className="cell">
						<Tip text={host.host} whenCut>
							<span className="trunc hostname">{host.host}</span>
						</Tip>
						{host.kind === 'tcp' && <span className="faint mono port">:{host.listenPort}</span>}
					</div>
				</td>
			);
		case 'status':
			return (
				<td>
					<StatusCell host={host} now={now} inRow />
				</td>
			);
		case 'source':
			return (
				<td>
					<Tip text={srcLabel(host)} whenCut>
						<span className="trunc">{srcLabel(host)}</span>
					</Tip>
				</td>
			);
		case 'target':
			return (
				<td>
					<div className="cell">
						{host.paths.length > 1 ? (
							<PathsButton host={host} tabbable={tabbable} />
						) : host.paths.length ? (
							<Tip text={host.paths[0].target} whenCut>
								<span className="trunc mono tgt">{host.paths[0].target}</span>
							</Tip>
						) : (
							dash
						)}
					</div>
				</td>
			);
		case 'rate':
			return <td className="r">{host.rate === null ? dash : pct(host.rate)}</td>;
		case 'reqs':
			return <td className="r">{stats ? fmtN(stats.totalRequests) : dash}</td>;
		case 'avg':
			return <td className="r">{stats ? readableMs(stats.avgDurationMs) : dash}</td>;
		case 'last':
			return (
				<td>
					{stats ? (
						<Tip text={abs(stats.lastRequestAt)}>
							<span>{ago(stats.lastRequestAt, now)}</span>
						</Tip>
					) : (
						dash
					)}
				</td>
			);
		case 'cont':
			return (
				<td>
					<Tip text={host.containers.join(', ')} whenCut>
						<span className="trunc mono muted">{host.containers.join(', ') || '—'}</span>
					</Tip>
				</td>
			);
	}
}

/** The `(unrouted)` counter as a row; columns it has no figure for show a dash. */
function UnroutedCell({ column, stats, now }: { column: RouteColumn; stats: RouteStats; now: number }) {
	switch (column) {
		case 'host':
			return (
				<td className="host">
					<div className="cell">
						<Tip text="Requests for unknown hosts" whenCut>
							<span className="trunc hostname">Requests for unknown hosts</span>
						</Tip>
					</div>
				</td>
			);
		case 'status':
			return (
				<td>
					<UnroutedStatus stats={stats} now={now} inRow />
				</td>
			);
		case 'rate':
			// Every one was a 404, so a rate says nothing; the count does.
			return (
				<td className="r">
					<span className="trunc muted">
						{fmtN(stats.totalRequests)} {stats.totalRequests === 1 ? 'request' : 'requests'}
					</span>
				</td>
			);
		case 'reqs':
			return <td className="r">{fmtN(stats.totalRequests)}</td>;
		case 'last':
			return <td>{ago(stats.lastRequestAt, now)}</td>;
		default:
			return <td>{dash}</td>;
	}
}
