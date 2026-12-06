import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { Tip } from './Tip';

type Variant = 'default' | 'ghost' | 'primary';

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
	variant?: Variant;
	/** Leading glyph. */
	icon?: IconName;
	iconSize?: number;
	/** Toggle state: shown by background, never by font weight. Sets `aria-pressed`. */
	pressed?: boolean;
	type?: 'button' | 'submit';
	ref?: Ref<HTMLButtonElement>;
	children?: ReactNode;
};

const variantClass: Record<Variant, string> = { default: 'btn', ghost: 'btn btn-ghost', primary: 'btn btn-primary' };

/** The one control height (`--h`) for every button. */
export function Button({
	variant = 'default',
	icon,
	iconSize = 14,
	pressed,
	type = 'button',
	className,
	children,
	...rest
}: ButtonProps) {
	return (
		<button
			type={type}
			className={`${variantClass[variant]}${className ? ` ${className}` : ''}`}
			aria-pressed={pressed}
			{...rest}
		>
			{icon && <Icon name={icon} size={iconSize} />}
			{children}
		</button>
	);
}

type IconButtonProps = Omit<ButtonProps, 'children' | 'icon' | 'aria-label'> & {
	icon: IconName;
	/** Required: the accessible name, also shown as the tooltip. */
	label: string;
	/** Tooltip text when it should say more than the label; '' for none. */
	tip?: string;
};

/** A square icon-only button at the control height, ghost by default, named by `label`. */
export function IconButton({
	icon,
	label,
	tip,
	variant = 'ghost',
	iconSize = 16,
	className,
	...rest
}: IconButtonProps) {
	return (
		<Tip text={tip ?? label}>
			<Button
				variant={variant}
				icon={icon}
				iconSize={iconSize}
				aria-label={label}
				className={`ibtn${className ? ` ${className}` : ''}`}
				{...rest}
			/>
		</Tip>
	);
}
