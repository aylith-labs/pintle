import { useEffect, useRef, useState } from 'react';
import { Button, type ButtonProps } from './Button';

type Props = Omit<ButtonProps, 'onClick' | 'children' | 'icon'> & {
	/** The text put on the clipboard. */
	text: string;
	/** Resting label, e.g. `Copy`, `Copy curl check`. */
	label?: string;
};

export const COPIED_MS = 1200;

/** Copies `text`; says "Copied" for 1.2 s in the same box, so its width never changes. */
export function CopyButton({ text, label = 'Copy', ...rest }: Props) {
	const [copied, setCopied] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return;
		}
		setCopied(true);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setCopied(false), COPIED_MS);
	};
	return (
		<Button icon={copied ? 'check' : 'copy'} onClick={copy} {...rest}>
			<span className="swap">
				<span aria-hidden={copied} className={copied ? 'off' : undefined}>
					{label}
				</span>
				<span aria-hidden={!copied} className={copied ? undefined : 'off'}>
					Copied
				</span>
			</span>
			<span className="sr" aria-live="polite">
				{copied ? 'Copied' : ''}
			</span>
		</Button>
	);
}
