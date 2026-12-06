import {
	ArrowClockwise,
	ArrowDown,
	ArrowLeft,
	ArrowSquareOut,
	ArrowsDownUp,
	ArrowUp,
	CaretDoubleDown,
	CaretDoubleUp,
	CaretDown,
	Check,
	Copy,
	Cube,
	DotsSixVertical,
	FunnelSimple,
	type Icon as IconComponent,
	Info,
	ListDashes,
	MagnifyingGlass,
	Monitor,
	Moon,
	Pause,
	Play,
	SlidersHorizontal,
	Sun,
	Warning,
	X,
} from '@phosphor-icons/react';

const GLYPHS = {
	sortUp: ArrowUp,
	sortDown: ArrowDown,
	sortNone: ArrowsDownUp,
	check: Check,
	search: MagnifyingGlass,
	x: X,
	filter: FunnelSimple,
	chev: CaretDown,
	copy: Copy,
	ext: ArrowSquareOut,
	warn: Warning,
	info: Info,
	cols: SlidersHorizontal,
	group: ListDashes,
	pause: Pause,
	play: Play,
	back: ArrowLeft,
	grip: DotsSixVertical,
	collapse: CaretDoubleUp,
	expand: CaretDoubleDown,
	system: Monitor,
	runtime: Cube,
	light: Sun,
	dark: Moon,
	refresh: ArrowClockwise,
} satisfies Record<string, IconComponent>;

export type IconName = keyof typeof GLYPHS | 'logo';

type Props = { name: IconName; size?: number; className?: string };

/** pintle's mark: a span between two pins. */
export function Logo({ size = 20, className }: Omit<Props, 'name'>) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={2}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
		>
			<path d="M4 18c4 0 4-12 8-12s4 12 8 12" />
			<circle cx="4" cy="18" r="2" />
			<circle cx="20" cy="18" r="2" />
		</svg>
	);
}

/** Decorative glyph: always `aria-hidden`; the control around it carries the name. */
export function Icon({ name, size = 16, className }: Props) {
	if (name === 'logo') return <Logo size={size} className={className} />;
	const Glyph = GLYPHS[name];
	return <Glyph size={size} weight="bold" aria-hidden="true" className={className} />;
}
