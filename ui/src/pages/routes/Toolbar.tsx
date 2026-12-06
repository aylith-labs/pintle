import { type RefObject, useMemo } from 'react';
import { Button } from '../../components/ui/Button';
import { CollapseAllButton } from '../../components/ui/CollapseAllButton';
import { ColumnsPicker } from '../../components/ui/ColumnsPicker';
import { FilterPills } from '../../components/ui/FilterPills';
import { Icon } from '../../components/ui/Icon';
import { Popover } from '../../components/ui/Popover';
import {
	GROUPINGS,
	type Grouping,
	type Model,
	RCOLS,
	ROUTE_PRESETS,
	SRC,
	STC,
	sourceFacet,
	splitList,
} from '../../model';
import { useToggleIn, type View, type ViewPatch } from '../../state';
import { type FilterField, filterPills } from './helpers';

type Props = {
	model: Model;
	view: View;
	setView: (patch: ViewPatch) => void;
	/** Hosts the search and filters leave in the list. */
	shown: number;
	/** The unknown-hosts row is listed: it counts toward Problems but is not a host. */
	unknownShown: boolean;
	narrow: boolean;
	anyOpen: boolean;
	onToggleAll: () => void;
	searchRef: RefObject<HTMLInputElement | null>;
};

const SOURCE_OPTIONS: [string, string][] = [
	['docker', SRC.docker],
	['traefik', SRC.traefik],
	['caddy', SRC.caddy],
	['static', SRC.static],
	['passthrough', 'Passthrough'],
	['expect', 'Declared only (expect:)'],
];
const KIND_OPTIONS: [string, string][] = [
	['http', 'HTTP'],
	['tcp', 'TCP'],
	['pass', 'Passthrough'],
];
const STATUS_OPTIONS: [string, string][] = [
	['err', 'Failing or not routed'],
	['warn', 'Some errors or a replica down'],
	['ok', 'Answering'],
	['idle', 'Idle (no requests since start)'],
];
const NO_FILTERS: ViewPatch = { src: '', kind: '', stf: '' };

export function Toolbar({ model, view, setView, shown, unknownShown, narrow, anyOpen, onToggleAll, searchRef }: Props) {
	const pills = filterPills(view);
	const total = model.hosts.length;
	const grouping = GROUPINGS[view.grp as Grouping] ?? GROUPINGS.none;
	return (
		<div className="pt-tool">
			<label className={`input search${view.q ? ' has-q' : ''}`}>
				<span className="faint">
					<Icon name="search" />
				</span>
				<input
					ref={searchRef}
					value={view.q}
					onChange={(event) => setView({ q: event.target.value })}
					onKeyDown={(event) => {
						if (event.key === 'Escape' && view.q) {
							event.preventDefault();
							setView({ q: '' });
						}
					}}
					placeholder="Find a host, target or container"
					aria-label="Find a host, target or container"
				/>
				<span className="kbd" aria-hidden="true">
					/
				</span>
				<button
					type="button"
					className="clear"
					aria-label="Clear search"
					onClick={() => {
						setView({ q: '' });
						searchRef.current?.focus();
					}}
				>
					<Icon name="x" size={14} />
				</button>
			</label>
			<Button
				icon="warn"
				iconSize={14}
				pressed={!!view.prob}
				aria-label={`Problems only, ${model.problems}`}
				onClick={() => setView({ prob: view.prob ? 0 : 1 })}
			>
				<span className="lbl">Problems</span>
				<span className={`cnt${model.problems ? ' cnt-err' : ''}`}>{model.problems}</span>
			</Button>
			<FiltersPopover model={model} view={view} setView={setView} activeCount={pills.length} />
			<FilterPills
				pills={pills}
				onRemove={(key) => {
					const [field, value] = key.split(':') as [FilterField, string];
					setView({
						[field]: splitList(view[field])
							.filter((item) => item !== value)
							.join(','),
					});
				}}
				onClearAll={() => setView(NO_FILTERS)}
			/>
			<span className="sp" />
			<span className="count" aria-live="polite">
				{shown === total
					? `${total} ${total === 1 ? 'host' : 'hosts'}`
					: `${shown} of ${total} ${total === 1 ? 'host' : 'hosts'}`}
				{unknownShown && ' + unknown'}
			</span>
			<Popover
				label="Group hosts by"
				trigger={(props) => (
					<Button icon="group" iconSize={14} data-pop="group" {...props}>
						<span className="lbl">Group:</span> {grouping}
					</Button>
				)}
			>
				{(close) => (
					<div role="menu">
						{(Object.entries(GROUPINGS) as [Grouping, string][]).map(([value, label]) => (
							<button
								key={value}
								type="button"
								className="opt"
								role="menuitemradio"
								aria-checked={view.grp === value}
								onClick={() => {
									setView({ grp: value, coll: '' });
									close();
								}}
							>
								{view.grp === value ? (
									<Icon name="check" size={14} />
								) : (
									<span style={{ width: 14, display: 'inline-block' }} />
								)}{' '}
								{value === 'none' ? 'No grouping' : label}
							</button>
						))}
						<button
							type="button"
							className="opt"
							role="menuitemradio"
							aria-checked={false}
							aria-disabled="true"
							tabIndex={-1}
						>
							<span style={{ width: 14, display: 'inline-block' }} /> Compose project
						</button>
						<div className="why">
							Each route would need its compose project. <span className="nb">needs backend</span>
						</div>
					</div>
				)}
			</Popover>
			<CollapseAllButton anyOpen={anyOpen} onToggle={onToggleAll} hidden={view.grp === 'none'} />
			<ColumnsPicker
				columns={RCOLS}
				value={view.cols}
				onChange={(cols) => setView({ cols })}
				presets={ROUTE_PRESETS}
				groupedColumn={view.grp === 'source' ? 'source' : view.grp === 'status' ? 'status' : undefined}
				narrow={narrow}
			/>
		</div>
	);
}

function FiltersPopover({
	model,
	view,
	setView,
	activeCount,
}: {
	model: Model;
	view: View;
	setView: (patch: ViewPatch) => void;
	activeCount: number;
}) {
	const toggle = useToggleIn();
	const counts = useMemo(() => {
		const src: Record<string, number> = {};
		const kind: Record<string, number> = {};
		const stf: Record<string, number> = {};
		for (const host of model.hosts) {
			const facet = sourceFacet(host);
			src[facet] = (src[facet] ?? 0) + 1;
			kind[host.kind] = (kind[host.kind] ?? 0) + 1;
			stf[STC[host.status]] = (stf[STC[host.status]] ?? 0) + 1;
		}
		return { src, kind, stf };
	}, [model.hosts]);
	const group = (field: FilterField, options: [string, string][], keep: (value: string) => boolean) => {
		const active = splitList(view[field]);
		return options
			.filter(([value]) => keep(value) || active.includes(value))
			.map(([value, label]) => (
				<label className="opt" key={value}>
					<input type="checkbox" checked={active.includes(value)} onChange={() => toggle(field, value)} /> {label}
					<span className="cnt">{counts[field][value] ?? 0}</span>
				</label>
			));
	};
	return (
		<Popover
			label="Filters"
			trigger={(props) => (
				<Button icon="filter" iconSize={14} data-pop="filters" {...props}>
					<span className="lbl">Filters</span>
					{activeCount > 0 && <span className="cnt">{activeCount}</span>}
				</Button>
			)}
		>
			<h4>Source</h4>
			{group('src', SOURCE_OPTIONS, (value) => !!counts.src[value] || value === 'caddy')}
			<h4>Kind</h4>
			{group('kind', KIND_OPTIONS, (value) => !!counts.kind[value])}
			<h4>Status</h4>
			{group('stf', STATUS_OPTIONS, () => true)}
			<div className="foot">
				<Button variant="ghost" onClick={() => setView(NO_FILTERS)}>
					Clear filters
				</Button>
			</div>
		</Popover>
	);
}
