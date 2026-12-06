export const errorText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

export class Log {
	lines = $state<string[]>([]);

	add = (msg: string) => {
		this.lines.push(`${new Date().toISOString().slice(11, 23)}  ${msg}`);
		if (this.lines.length > 500) this.lines.shift();
	};

	run = async <T>(label: string, fn: () => Promise<T>): Promise<{ value: T } | null> => {
		try {
			const value = await fn();
			this.add(`${label}: ok`);
			return { value };
		} catch (e) {
			this.add(`${label} failed: ${errorText(e)}`);
			return null;
		}
	};
}
