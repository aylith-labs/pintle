type Option<Value extends string> = { value: Value; label: string; disabled?: boolean };

type Props<Value extends string> = {
	/** Accessible name of the group. */
	label: string;
	options: Option<Value>[];
	value: Value;
	onChange: (value: Value) => void;
	className?: string;
};

/** A single choice among a few options; the chosen one is `aria-pressed` and shown by background. */
export function ButtonGroup<Value extends string>({ label, options, value, onChange, className }: Props<Value>) {
	return (
		<fieldset className={`seg${className ? ` ${className}` : ''}`} aria-label={label}>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={option.value === value}
					disabled={option.disabled && option.value !== value}
					onClick={() => onChange(option.value)}
				>
					{option.label}
				</button>
			))}
		</fieldset>
	);
}
