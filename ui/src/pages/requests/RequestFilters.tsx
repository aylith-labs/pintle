import { Button } from '../../components/ui/Button';
import { ButtonGroup } from '../../components/ui/ButtonGroup';
import { Popover } from '../../components/ui/Popover';
import { fmtN } from '../../format';
import { splitList } from '../../model';
import type { View } from '../../state';
import { CLASS_LABEL, CLASSES, DURATION_OPTIONS, joinWords, RANGE_OPTIONS, RARE_CLASSES, spanText } from './logic';

type Props = {
	view: Pick<View, 'meth' | 'scls' | 'dur' | 'range'>;
	/** Methods to offer. */
	methods: string[];
	methodCounts: Record<string, number>;
	classCounts: Record<string, number>;
	active: number;
	/** Seconds from the oldest kept request to now (the moment the list is frozen at). */
	reach: number;
	/** "Received in the last" windows that reach past the oldest kept request, so would change nothing. */
	idle: string[];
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
	reach,
	idle,
	onToggle,
	onSet,
	onClear,
}: Props) {
	const chosenMethods = splitList(view.meth);
	const chosenClasses = splitList(view.scls);
	const classes = CLASSES.filter(
		(cls) => !RARE_CLASSES.includes(cls) || (classCounts[cls] ?? 0) > 0 || chosenClasses.includes(cls),
	);
	// A window reaching past the oldest kept request shows all of them: it is disabled, and the note says why.
	const rangeOptions = RANGE_OPTIONS.map((option) => ({ ...option, disabled: idle.includes(option.value) }));
	const idleLabels = RANGE_OPTIONS.filter((option) => idle.includes(option.value)).map((option) => option.label);
	// An option whose count is 0 can only empty the list: it stays in place, disabled, unless it is already chosen.
	const off = (count: number | undefined, chosen: boolean) => !count && !chosen;
	return (
		<Popover
			label="Request filters"
			className="rq-pop"
			trigger={(props) => (
				<Button
					icon="filter"
					data-pop="rfilters"
					{...props}
					aria-label={active > 0 ? `Filters, ${active} active` : 'Filters'}
				>
					<span className="lbl">Filters</span>
					{active > 0 && <span className="cnt">{active}</span>}
				</Button>
			)}
		>
			<h4>Method</h4>
			{methods.map((method) => {
				const chosen = chosenMethods.includes(method);
				const disabled = off(methodCounts[method], chosen);
				return (
					<label className={`opt${disabled ? ' rq-off' : ''}`} key={method}>
						<input type="checkbox" checked={chosen} disabled={disabled} onChange={() => onToggle('meth', method)} />{' '}
						{method}
						<span className="cnt">{fmtN(methodCounts[method] ?? 0)}</span>
					</label>
				);
			})}
			<h4>Status</h4>
			{classes.map((cls) => {
				const chosen = chosenClasses.includes(cls);
				const disabled = off(classCounts[cls], chosen);
				return (
					<label className={`opt${disabled ? ' rq-off' : ''}`} key={cls}>
						<input type="checkbox" checked={chosen} disabled={disabled} onChange={() => onToggle('scls', cls)} />{' '}
						{CLASS_LABEL[cls] ?? cls}
						<span className="cnt">{fmtN(classCounts[cls] ?? 0)}</span>
					</label>
				);
			})}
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
				options={rangeOptions}
				value={view.range}
				onChange={(range) => onSet({ range })}
			/>
			{idleLabels.length > 0 && (
				<p className="why rq-why">
					The kept requests go back {spanText(Math.round(reach))}:{' '}
					{idleLabels.length === RANGE_OPTIONS.length - 1
						? 'every window here would show all of them, so they are off.'
						: `a window of ${joinWords(idleLabels, 'or')} would show all of them, so ${idleLabels.length === 1 ? 'it is' : 'those are'} off.`}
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
