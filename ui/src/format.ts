const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (value: number) => String(value).padStart(2, '0');

/** Local wall-clock stamp led by the weekday: `Sun YYYY-MM-DD HH:MM:SS`. */
export function abs(ts: number): string {
	const date = new Date(ts);
	return `${DAYS[date.getDay()]} ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** The time-of-day part of `abs()`: `HH:MM:SS`. */
export function clock(ts: number): string {
	return abs(ts).slice(-8);
}

/** Relative past time: `just now`, `42s ago`, `3m ago`, `2h 5m ago`, `1d 4h ago`. */
export function ago(ts: number, now: number = Date.now()): string {
	const seconds = Math.max(0, Math.floor((now - ts) / 1000));
	if (seconds < 5) return 'just now';
	if (seconds < 60) return `${seconds}s ago`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ${minutes % 60}m ago`;
	return `${Math.floor(hours / 24)}d ${hours % 24}h ago`;
}

/** A duration in seconds as `40h 39m` or `12m`. */
export function dur(sec: number): string {
	const hours = Math.floor(sec / 3600);
	const minutes = Math.floor((sec % 3600) / 60);
	return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Grouped number: `8,412`. */
export function fmtN(value: number): string {
	return Number(value).toLocaleString('en-US');
}

/** A 0..1 ratio as a percentage with one decimal: `26.3%`. */
export function pct(ratio: number): string {
	return `${(ratio * 100).toFixed(1)}%`;
}
