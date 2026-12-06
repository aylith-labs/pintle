import { Button } from '../../components/ui/Button';
import { ButtonGroup } from '../../components/ui/ButtonGroup';
import { Popover } from '../../components/ui/Popover';
import { fmtN } from '../../format';
import { splitList } from '../../model';
import type { View } from '../../state';
import { CLASS_LABEL, CLASSES, DURATION_OPTIONS, RANGE_OPTIONS } from './logic';

type Props = {
	view: Pick<View, 'meth' | 'scls' | 'dur' | 'range'>;
	/** Methods to offer. */
	methods: string[];
	methodCounts: Record<string, number>;
	classCounts: Record<string, number>;
	active: number;
	onToggle: (key: 'meth' | 'scls', value: string) => void;
	onSet: (patch: Partial<Pick<View, 'dur' | 'range'>>) => void;
	onClear: () => void;
};

/** The Filters button and its live-apply popover: method, status class, duration, time. */
export function RequestFilters({ view, methods, methodCounts, classCounts, active, onToggle, onSet, onClear }: Props) {
	const chosenMethods = splitList(view.meth);
	const chosenClasses = splitList(view.scls);
	return (
		<Popover
			label="Request filters"
			trigger={(props) => (
				<Button icon="filter" data-pop="rfilters" {...props}>
					<span className="lbl">Filters</span>
					{active > 0 && <span className="cnt">{active}</span>}
				</Button>
			)}
		>
			<h4>Method</h4>
			{methods.map((method) => (
				<label className="opt" key={method}>
					<input type="checkbox" checked={chosenMethods.includes(method)} onChange={() => onToggle('meth', method)} />{' '}
					{method}
					<span className="cnt">{fmtN(methodCounts[method] ?? 0)}</span>
				</label>
			))}
			<h4>Status</h4>
			{CLASSES.map((cls) => (
				<label className="opt" key={cls}>
					<input type="checkbox" checked={chosenClasses.includes(cls)} onChange={() => onToggle('scls', cls)} />{' '}
					{CLASS_LABEL[cls] ?? cls}
					<span className="cnt">{fmtN(classCounts[cls] ?? 0)}</span>
				</label>
			))}
			<h4>Duration</h4>
			<ButtonGroup label="Duration" options={DURATION_OPTIONS} value={view.dur} onChange={(dur) => onSet({ dur })} />
			<h4>Time</h4>
			<ButtonGroup
				label="Time range"
				options={RANGE_OPTIONS}
				value={view.range}
				onChange={(range) => onSet({ range })}
			/>
			<div className="foot">
				<Button variant="ghost" onClick={onClear} disabled={active === 0}>
					Clear filters
				</Button>
			</div>
		</Popover>
	);
}
