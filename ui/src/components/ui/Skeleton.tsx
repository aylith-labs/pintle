import type { CSSProperties } from 'react';

type Props = {
	/** CSS width, e.g. `120px`, `60%`. */
	width?: string;
	/** CSS height of the line box it stands in for. */
	height?: string;
	className?: string;
	style?: CSSProperties;
};

/** A placeholder at its final size. The box is laid out at once; it only becomes visible after ~200 ms. */
export function Skeleton({ width = '100%', height = '1.45em', className, style }: Props) {
	return (
		<span
			className={`skel${className ? ` ${className}` : ''}`}
			style={{ width, height, ...style }}
			aria-hidden="true"
		/>
	);
}
