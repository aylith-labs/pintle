import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Chip } from '../../components/ui/Chip';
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

/** Sticky-header table of hosts, grouped; every row is a selectable, focusable `tr.row`. */
export function RouteTable(props: Props) {
	const { groups, columns, narrow, sort, dir, collapsed, selected, unrouted, now, onSort, onToggleGroup, onSelect } =
		props;
	const span = columns.length + 1;
	return (
		<table className="pt-t pt-t-fixed" aria-label="Hosts">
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
				{unrouted && (
					<Row
						rowKey="(unrouted)"
						selected={selected === '(unrouted)'}
						onSelect={() => onSelect('(unrouted)')}
						cells={columns.map((column) => <UnroutedCell key={column} column={column} stats={unrouted} now={now} />)}
					/>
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
								hosts.map((host) => (
									<Row
										key={host.key}
										rowKey={host.key}
										selected={selected === host.key}
										onSelect={() => onSelect(host.key)}
										cells={columns.map((column) => <HostCell key={column} column={column} host={host} now={now} />)}
									/>
								))}
						</Fragment>
					);
				})}
			</tbody>
		</table>
	);
}

function Row({
	rowKey,
	selected,
	onSelect,
	cells,
}: {
	rowKey: string;
	selected: boolean;
	onSelect: () => void;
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
			tabIndex={0}
			onClick={(event) => {
				if (own(event)) onSelect();
			}}
			onKeyDown={onKeyDown}
		>
			{cells}
			<td className="spacer" />
		</tr>
	);
}

function HostCell({ column, host, now }: { column: RouteColumn; host: ModelHost; now: number }) {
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
							<PathsButton host={host} />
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
						<span className="trunc hostname">Requests for unknown hosts</span>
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
					<span className="trunc">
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
