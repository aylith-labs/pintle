import { type RefObject, useMemo } from 'react';
import { Button } from '../../components/ui/Button';
import { CollapseAllButton } from '../../components/ui/CollapseAllButton';
import { ColumnsPicker } from '../../components/ui/ColumnsPicker';
import { FilterPills } from '../../components/ui/FilterPills';
import { Icon } from '../../components/ui/Icon';
import { Popover } from '../../components/ui/Popover';
import { Tip } from '../../components/ui/Tip';
import {
	filtered,
	GROUPINGS,
	type Grouping,
	type Model,
	RCOLS,
	ROUTE_PRESETS,
	STC,
	sourceFacet,
	splitList,
} from '../../model';
import { useToggleIn, type View, type ViewPatch } from '../../state';
import { FILTER_LABELS, type FilterField, filterPills, unknownRowMatches } from './helpers';

type Props = {
	model: Model;
	view: View;
	setView: (patch: ViewPatch) => void;
	/** Hosts the search and filters leave in the list. */
	shown: number;
	/** The unknown-hosts row is listed: it counts toward Problems but is not a host. */
	unknownShown: boolean;
	/** pintle has answered requests for unknown hosts, so the list can carry that row. */
	unknownPresent: boolean;
	narrow: boolean;
	anyOpen: boolean;
	/** Group headings in the list now; none (ungrouped, or nothing matches) hides Collapse all. */
	groupCount: number;
	onToggleAll: () => void;
	searchRef: RefObject<HTMLInputElement | null>;
};

const SOURCE_KEYS = ['docker', 'traefik', 'caddy', 'static', 'passthrough', 'expect'];
const KIND_KEYS = ['http', 'tcp', 'pass'];
const STATUS_KEYS = ['err', 'warn', 'ok', 'idle'];
/** A faint aside after an option's label; the pill carries the label alone. */
const HINTS: Record<string, string> = { expect: '(expect: in routes.yaml)', idle: '(no requests since start)' };
const NO_FILTERS: ViewPatch = { src: '', kind: '', stf: '' };

export function Toolbar({
	model,
	view,
	setView,
	shown,
	unknownShown,
	unknownPresent,
	narrow,
	anyOpen,
	groupCount,
	onToggleAll,
	searchRef,
}: Props) {
	const pills = filterPills(view);
	const total = model.hosts.length;
	const grouping = GROUPINGS[view.grp as Grouping] ?? GROUPINGS.none;
	// Phones hide the result count until a search or filter makes it news.
	const narrowed = !!view.q || !!view.prob || pills.length > 0;
	return (
		<div className="pt-tool rt-tool">
			<label className={`input search${view.q ? ' has-q' : ''}`}>
				<span className="faint">
					<Icon name="search" />
				</span>
				<input
					ref={searchRef}
					value={view.q}
					onChange={(event) => setView({ q: event.target.value })}
					onKeyDown={(event) => {
						if (event.key !== 'Escape') return;
						// The first Escape clears the search, the next one leaves the box.
						event.preventDefault();
						if (view.q) setView({ q: '' });
						else event.currentTarget.blur();
					}}
					placeholder="Find a host or target"
					aria-label="Find a host or target"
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
			<Tip text={problemsTip(model, unknownPresent)}>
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
			</Tip>
			<FiltersPopover
				model={model}
				view={view}
				setView={setView}
				activeCount={pills.length}
				unknownPresent={unknownPresent}
			/>
			{pills.length > 0 && (
				<div className="pt-pill-row">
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
				</div>
			)}
			<span className="sp" />
			<span className={`count${narrowed ? ' is-narrowed' : ''}`} aria-live="polite">
				{shown === total
					? `${total} ${total === 1 ? 'host' : 'hosts'}`
					: `${shown} of ${total} ${total === 1 ? 'host' : 'hosts'}`}
				{unknownShown && ' + unknown'}
			</span>
			<Popover
				label="Group hosts by"
				trigger={(props) => (
					<Button icon="group" iconSize={14} data-pop="group" aria-label={`Group by: ${grouping}`} {...props}>
						<span>
							<span className="lbl lbl-mid">Group: </span>
							{grouping}
						</span>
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
					</div>
				)}
			</Popover>
			<CollapseAllButton anyOpen={anyOpen} onToggle={onToggleAll} hidden={view.grp === 'none' || groupCount === 0} />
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

/** Says what the Problems count adds up, so it reconciles with the Status filter's counts. */
function problemsTip(model: Model, unknownPresent: boolean): string {
	const err = model.hosts.filter((host) => STC[host.status] === 'err').length;
	const warn = model.hosts.filter((host) => STC[host.status] === 'warn').length;
	const parts = [
		err && `${err} failing, down or not routed`,
		warn && `${warn} with errors or a replica down`,
		unknownPresent && 'requests for unknown hosts',
	].filter((part): part is string => !!part);
	if (!parts.length) return 'Show only hosts with problems. None right now.';
	const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
	return `Show only problems: ${list}.`;
}

type Counts = Record<FilterField, Record<string, number>>;

function FiltersPopover({
	model,
	view,
	setView,
	activeCount,
	unknownPresent,
}: {
	model: Model;
	view: View;
	setView: (patch: ViewPatch) => void;
	activeCount: number;
	unknownPresent: boolean;
}) {
	const toggle = useToggleIn();
	const { q, prob, src, kind, stf } = view;
	// Which options exist comes from every host, so ticking Problems never makes an option vanish.
	const totals = useMemo(() => facetCounts(model.hosts), [model.hosts]);
	// Each field is counted under the search, Problems and the OTHER fields' filters: a count is what ticking it shows.
	const counts = useMemo<Counts>(() => {
		const base = { q, prob, src, kind, stf };
		const counted = {
			src: facetCounts(filtered(model.hosts, { ...base, src: '' })).src,
			kind: facetCounts(filtered(model.hosts, { ...base, kind: '' })).kind,
			stf: facetCounts(filtered(model.hosts, { ...base, stf: '' })).stf,
		};
		// The unknown-hosts row is "Not routed": it files under the first Status option.
		if (unknownRowMatches(unknownPresent, { ...base, stf: '' })) counted.stf.err = (counted.stf.err ?? 0) + 1;
		return counted;
	}, [model.hosts, q, prob, src, kind, stf, unknownPresent]);
	const group = (field: FilterField, keys: string[], keep: (value: string) => boolean) => {
		const active = splitList(view[field]);
		return keys
			.filter((value) => keep(value) || active.includes(value))
			.map((value) => {
				const count = counts[field][value] ?? 0;
				const checked = active.includes(value);
				// An option that would empty the list is shown but not offered; a ticked one stays clearable.
				const off = !count && !checked;
				return (
					<label className="opt" key={value} aria-disabled={off || undefined}>
						<input type="checkbox" checked={checked} disabled={off} onChange={() => toggle(field, value)} />{' '}
						<span>
							{FILTER_LABELS[field][value]}
							{HINTS[value] && <span className="faint"> {HINTS[value]}</span>}
						</span>
						<span className="cnt">{count}</span>
					</label>
				);
			});
	};
	return (
		<Popover
			label="Filters"
			trigger={(props) => (
				<Button
					icon="filter"
					iconSize={14}
					data-pop="filters"
					aria-label={activeCount ? `Filters, ${activeCount} active` : 'Filters'}
					{...props}
				>
					<span className="lbl">Filters</span>
					{activeCount > 0 && <span className="cnt">{activeCount}</span>}
				</Button>
			)}
		>
			<h4>Source</h4>
			{group('src', SOURCE_KEYS, (value) => !!totals.src[value] || value === 'caddy')}
			<h4>Kind</h4>
			{group('kind', KIND_KEYS, (value) => !!totals.kind[value])}
			<h4>Status</h4>
			{group('stf', STATUS_KEYS, () => true)}
			{unknownPresent && (
				<p className="why why-flush">“Failing, down or not routed” includes requests for unknown hosts.</p>
			)}
			<div className="foot">
				<Button variant="ghost" disabled={!activeCount} onClick={() => setView(NO_FILTERS)}>
					Clear filters
				</Button>
			</div>
		</Popover>
	);
}

function facetCounts(hosts: Model['hosts']): Counts {
	const counts: Counts = { src: {}, kind: {}, stf: {} };
	for (const host of hosts) {
		const facet = sourceFacet(host);
		counts.src[facet] = (counts.src[facet] ?? 0) + 1;
		counts.kind[host.kind] = (counts.kind[host.kind] ?? 0) + 1;
		counts.stf[STC[host.status]] = (counts.stf[STC[host.status]] ?? 0) + 1;
	}
	return counts;
}
