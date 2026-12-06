import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import type { ColumnDef } from '../../model';
import { Button } from './Button';
import { ButtonGroup } from './ButtonGroup';
import { announce } from './floating';
import { Icon } from './Icon';
import { Popover } from './Popover';

type Props = {
	columns: Record<string, ColumnDef>;
	/** Comma-joined visible column keys in display order; the locked column first. */
	value: string;
	onChange: (value: string) => void;
	/** Preset name → comma-joined keys. */
	presets: Record<string, string>;
	/** A column the current grouping already shows: marked as such in the list. */
	groupedColumn?: string;
	/** Under 760 px: says the table shows a fixed phone set. */
	narrow?: boolean;
	/** How many columns the phone set shows, and the sentence saying which. */
	narrowShown?: number;
	narrowNote?: string;
};

/** The Columns button (`Columns 5/9`) and its live-apply popover: presets, checkboxes, drag or Alt+↑/↓ reorder. */
export function ColumnsPicker({
	columns,
	value,
	onChange,
	presets,
	groupedColumn,
	narrow,
	narrowShown = 3,
	narrowNote = 'At this width the list shows Host, Status and one figure; widen the window to choose.',
}: Props) {
	const visible = value.split(',').filter((key) => key in columns);
	const total = Object.keys(columns).length;
	// Count what the table shows: a grouped column is in the group heading; a phone shows a fixed set.
	const shown = narrow ? narrowShown : visible.filter((key) => key !== groupedColumn).length;
	const presetValue = Object.values(presets).find((preset) => preset === value) ?? '';
	return (
		<Popover
			label="Columns"
			trigger={(props) => (
				<Button icon="cols" {...props} aria-label={`Columns, ${shown} of ${total} shown`}>
					<span className="lbl lbl-mid">Columns</span> <span className="num muted cols-n">{`${shown}/${total}`}</span>
				</Button>
			)}
		>
			<h4>Preset</h4>
			<ButtonGroup
				label="Column preset"
				className="seg-fill"
				options={Object.entries(presets).map(([name, keys]) => ({ value: keys, label: name }))}
				value={presetValue}
				onChange={onChange}
			/>
			<h4>Columns</h4>
			{narrow && <p className="why why-flush">{narrowNote}</p>}
			<fieldset className="collist-set" disabled={narrow}>
				<ColumnList columns={columns} visible={visible} onChange={onChange} groupedColumn={groupedColumn} />
			</fieldset>
		</Popover>
	);
}

type ListProps = {
	columns: Record<string, ColumnDef>;
	visible: string[];
	onChange: (value: string) => void;
	groupedColumn?: string;
};

function ColumnList({ columns, visible, onChange, groupedColumn }: ListProps) {
	const order = [...visible, ...Object.keys(columns).filter((key) => !visible.includes(key))];
	const checked = new Set(visible);
	const rowRefs = useRef(new Map<string, HTMLDivElement>());
	const focusKey = useRef<string | null>(null);
	const [drag, setDrag] = useState<{ key: string; over: string | null; below: boolean } | null>(null);
	const [grabbed, setGrabbed] = useState<{ key: string; original: string } | null>(null);

	useEffect(() => {
		if (!focusKey.current) return;
		rowRefs.current.get(focusKey.current)?.querySelector<HTMLButtonElement>('.grip')?.focus();
		focusKey.current = null;
	});

	const commit = (nextOrder: string[], nextChecked: Set<string>) => {
		onChange(nextOrder.filter((key) => nextChecked.has(key)).join(','));
	};
	const minIndex = order.findIndex((key) => !columns[key].lock);
	const move = (key: string, to: number) => {
		const from = order.indexOf(key);
		const target = Math.max(minIndex, Math.min(order.length - 1, to));
		if (from === target) return;
		const next = order.filter((item) => item !== key);
		next.splice(target, 0, key);
		focusKey.current = key;
		commit(next, checked);
		announce(`${columns[key].label} moved to position ${target + 1} of ${order.length}`);
	};

	const onGripKey = (event: KeyboardEvent<HTMLButtonElement>, key: string) => {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (step && (event.altKey || grabbed?.key === key)) {
			event.preventDefault();
			move(key, order.indexOf(key) + step);
			return;
		}
		if (event.key === ' ' || event.key === 'Enter') {
			event.preventDefault();
			if (grabbed?.key === key) {
				setGrabbed(null);
				announce(`${columns[key].label} dropped at position ${order.indexOf(key) + 1}`);
			} else {
				setGrabbed({ key, original: visible.join(',') });
				announce(`${columns[key].label} grabbed. Arrow keys move it; Space drops; Escape cancels.`);
			}
			return;
		}
		if (event.key === 'Escape' && grabbed?.key === key) {
			event.preventDefault();
			event.stopPropagation();
			onChange(grabbed.original);
			focusKey.current = key;
			setGrabbed(null);
			announce('Move cancelled');
		}
	};

	const rowAt = (clientY: number) => {
		for (const [key, row] of rowRefs.current) {
			const box = row.getBoundingClientRect();
			if (clientY >= box.top && clientY < box.bottom) return { key, below: clientY > box.top + box.height / 2 };
		}
		return null;
	};
	const onGripDown = (event: PointerEvent<HTMLButtonElement>, key: string) => {
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		setDrag({ key, over: null, below: false });
	};
	const onGripMove = (event: PointerEvent<HTMLButtonElement>) => {
		if (!drag) return;
		const hit = rowAt(event.clientY);
		const valid = hit && hit.key !== drag.key && !columns[hit.key].lock;
		setDrag({ key: drag.key, over: valid ? hit.key : null, below: valid ? hit.below : false });
	};
	const onGripUp = () => {
		if (!drag) return;
		setDrag(null);
		if (!drag.over) return;
		const rest = order.filter((item) => item !== drag.key);
		const at = rest.indexOf(drag.over) + (drag.below ? 1 : 0);
		const next = [...rest];
		next.splice(Math.max(minIndex, at), 0, drag.key);
		commit(next, checked);
		announce(`${columns[drag.key].label} moved to position ${next.indexOf(drag.key) + 1} of ${next.length}`);
	};

	return (
		<div className="collist">
			{order.map((key) => {
				const def = columns[key];
				const rowClass = [
					'colrow',
					drag?.key === key || grabbed?.key === key ? 'dragging' : '',
					drag?.over === key ? (drag.below ? 'drop-below' : 'drop-above') : '',
				]
					.filter(Boolean)
					.join(' ');
				return (
					<div
						key={key}
						className={rowClass}
						ref={(node) => {
							if (node) rowRefs.current.set(key, node);
							else rowRefs.current.delete(key);
						}}
					>
						<button
							type="button"
							className="grip"
							aria-label={`Reorder ${def.label}`}
							aria-pressed={grabbed?.key === key}
							data-escape-local={grabbed?.key === key || undefined}
							disabled={def.lock}
							onKeyDown={(event) => onGripKey(event, key)}
							onPointerDown={(event) => onGripDown(event, key)}
							onPointerMove={onGripMove}
							onPointerUp={onGripUp}
							onPointerCancel={() => setDrag(null)}
						>
							<Icon name="grip" size={14} />
						</button>
						<label className="opt" aria-disabled={def.lock || undefined}>
							<input
								type="checkbox"
								checked={checked.has(key)}
								disabled={def.lock}
								onChange={() => {
									const next = new Set(checked);
									if (next.has(key)) next.delete(key);
									else next.add(key);
									commit(order, next);
								}}
							/>{' '}
							{def.label}
							{def.lock && <span className="faint"> (always shown)</span>}
							{groupedColumn === key && <span className="faint"> (the group heading shows it)</span>}
						</label>
					</div>
				);
			})}
		</div>
	);
}
