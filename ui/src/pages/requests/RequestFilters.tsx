import { Button } from '../../components/ui/Button';
import { ButtonGroup } from '../../components/ui/ButtonGroup';
import { Popover } from '../../components/ui/Popover';
import { fmtN } from '../../format';
import { splitList } from '../../model';
import type { View } from '../../state';
import {
	CLASS_LABEL,
	CLASSES,
	DURATION_OPTIONS,
	joinWords,
	RANGE_OPTIONS,
	RANGE_SEC,
	RARE_CLASSES,
	spanText,
} from './logic';

type Props = {
	view: Pick<View, 'meth' | 'scls' | 'dur' | 'range'>;
	/** Methods to offer. */
	methods: string[];
	methodCounts: Record<string, number>;
	classCounts: Record<string, number>;
	active: number;
	/** Seconds of traffic the kept requests cover; 0 when there are too few to say. */
	span: number;
	onToggle: (key: 'meth' | 'scls', value: string) => void;
	onSet: (patch: Partial<Pick<View, 'dur' | 'range'>>) => void;
	onClear: () => void;
};

/** The Filters button and its live-apply popover: method, status class, duration, time. */
export function RequestFilters({
	view,
	methods,
	methodCounts,
	classCounts,
	active,
	span,
	onToggle,
	onSet,
	onClear,
}: Props) {
	const chosenMethods = splitList(view.meth);
	const chosenClasses = splitList(view.scls);
	const classes = CLASSES.filter(
		(cls) => !RARE_CLASSES.includes(cls) || (classCounts[cls] ?? 0) > 0 || chosenClasses.includes(cls),
	);
	// A window longer than the kept traffic shows every kept request: say so rather than offer a no-op.
	const longer = span > 0 ? RANGE_OPTIONS.filter((o) => o.value && RANGE_SEC[o.value] > span).map((o) => o.label) : [];
	return (
		<Popover
			label="Request filters"
			className="rq-pop"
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
			{classes.map((cls) => (
				<label className="opt" key={cls}>
					<input type="checkbox" checked={chosenClasses.includes(cls)} onChange={() => onToggle('scls', cls)} />{' '}
					{CLASS_LABEL[cls] ?? cls}
					<span className="cnt">{fmtN(classCounts[cls] ?? 0)}</span>
				</label>
			))}
			<h4>Duration</h4>
			<ButtonGroup
				label="Duration"
				className="rq-seg"
				options={DURATION_OPTIONS}
				value={view.dur}
				onChange={(dur) => onSet({ dur })}
			/>
			<h4>Received in the last</h4>
			<ButtonGroup
				label="Received in the last"
				className="rq-seg"
				options={RANGE_OPTIONS}
				value={view.range}
				onChange={(range) => onSet({ range })}
			/>
			{longer.length > 0 && (
				<p className="why rq-why">
					The kept requests cover {spanText(span)}, so{' '}
					{longer.length === RANGE_OPTIONS.length - 1 ? 'every window here' : `a window of ${joinWords(longer, 'or')}`}{' '}
					shows all of them.
				</p>
			)}
			<div className="foot">
				<Button variant="ghost" onClick={onClear} disabled={active === 0}>
					Clear filters
				</Button>
			</div>
		</Popover>
	);
}
