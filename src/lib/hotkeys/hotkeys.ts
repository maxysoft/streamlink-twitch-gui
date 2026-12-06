export type Hotkey = {
	disabled: boolean;
	code: string | null;
	altKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	force: boolean;
};
export type HotkeyLike = Partial<Hotkey>;
export type HotkeysConfig = Record<string, { actions: Record<string, HotkeyLike[] | string> }>;
export type HotkeysUserData = Record<string, Record<string, { primary?: HotkeyLike; secondary?: HotkeyLike }>>;
export type HotkeyEvent = Pick<
	KeyboardEvent,
	"code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "target" | "preventDefault" | "stopImmediatePropagation"
>;
export type HotkeyCallback = (event: HotkeyEvent) => boolean | void;
export type HotkeysMap = Map<string, { hotkeys: [Hotkey, Hotkey]; alias?: string }>;

const IGNORED_TAGS = ["INPUT", "SELECT", "TEXTAREA"];

function setKeys(target: Hotkey, source: HotkeyLike): void {
	target.code = source.code || null;
	target.altKey = !!source.altKey;
	target.ctrlKey = !!source.ctrlKey;
	target.metaKey = !!source.metaKey;
	target.shiftKey = !!source.shiftKey;
}

function create(source: HotkeyLike = {}): Hotkey {
	const hotkey = { disabled: false, force: !!source.force } as Hotkey;
	setKeys(hotkey, source);
	return hotkey;
}

function merge(target: Hotkey, source: HotkeyLike | undefined): void {
	target.disabled = !!source?.disabled;
	if (source?.code) setKeys(target, source);
}

function resolveAlias(config: HotkeysConfig, hotkeys: HotkeyLike[] | string): [HotkeyLike[], string | undefined] | undefined {
	const aliases: string[] = [];
	while (typeof hotkeys === "string") {
		if (aliases.includes(hotkeys)) return undefined;
		aliases.push(hotkeys);
		const sep = hotkeys.indexOf(".");
		const namespace = hotkeys.substring(0, sep);
		const action = hotkeys.slice(sep + 1);
		if (!Object.hasOwn(config, namespace) || !Object.hasOwn(config[namespace].actions, action)) return undefined;
		hotkeys = config[namespace].actions[action];
	}
	return [hotkeys, aliases.pop()];
}

export function buildHotkeysMap(config: HotkeysConfig, userData?: HotkeysUserData): HotkeysMap {
	const map: HotkeysMap = new Map();
	// Iterates the config, never the user data: unknown namespaces or actions in a settings file are ignored.
	for (const [namespace, { actions }] of Object.entries(config)) {
		for (const [action, hotkeys] of Object.entries(actions)) {
			const resolved = resolveAlias(config, hotkeys);
			if (!resolved) continue;
			const [defaults, alias] = resolved;
			const item = { hotkeys: [create(defaults[0]), create(defaults[1])] as [Hotkey, Hotkey], alias };
			map.set(`${namespace}.${action}`, item);
			if (userData && Object.hasOwn(userData, namespace) && Object.hasOwn(userData[namespace] ?? {}, action)) {
				const user = userData[namespace][action];
				merge(item.hotkeys[0], user?.primary);
				merge(item.hotkeys[1], user?.secondary);
			}
		}
	}
	if (userData) {
		for (const item of map.values()) {
			const target = item.alias === undefined ? undefined : map.get(item.alias);
			target?.hotkeys.forEach((hotkey, i) => merge(item.hotkeys[i], hotkey));
		}
	}
	return map;
}

export function matchHotkey(event: HotkeyEvent, hotkey: Hotkey): boolean {
	return (
		hotkey.code === event.code &&
		hotkey.altKey === event.altKey &&
		hotkey.ctrlKey === event.ctrlKey &&
		hotkey.metaKey === event.metaKey &&
		hotkey.shiftKey === event.shiftKey
	);
}

function isTextInput(target: unknown): boolean {
	const element = target as { tagName?: unknown; isContentEditable?: unknown } | null;
	return (typeof element?.tagName === "string" && IGNORED_TAGS.includes(element.tagName.toUpperCase())) || element?.isContentEditable === true;
}

export function createHotkeys(config: HotkeysConfig) {
	let map = buildHotkeysMap(config);
	let registries: { id: string; owner: object; callback: HotkeyCallback }[] = [];

	return {
		update(userData: HotkeysUserData | undefined): void {
			map = buildHotkeysMap(config, userData);
		},

		/** Namespaces from least to most specific; an action binds to the most specific namespace that defines it. */
		register(namespaces: readonly string[], actions: Record<string, HotkeyCallback>): () => void {
			const owner = {};
			const added = [];
			for (const [action, callback] of Object.entries(actions)) {
				const namespace = namespaces.findLast((ns) => Object.hasOwn(config, ns) && Object.hasOwn(config[ns].actions, action));
				if (namespace !== undefined) added.push({ id: `${namespace}.${action}`, owner, callback });
			}
			registries.unshift(...added);
			return () => {
				registries = registries.filter((registry) => registry.owner !== owner);
			};
		},

		/** Runs the newest matching registration; a callback returning true lets older registrations and the browser handle the key too. */
		trigger(event: HotkeyEvent): void {
			for (const { id, callback } of [...registries]) {
				const hotkey = map.get(id)?.hotkeys.find((h) => !h.disabled && h.code && matchHotkey(event, h));
				if (!hotkey) continue;
				if (!hotkey.force && isTextInput(event.target)) return;
				if (callback(event) !== true) {
					event.preventDefault();
					event.stopImmediatePropagation();
					return;
				}
			}
		},

		get(namespace: string, action: string): Hotkey | undefined {
			return map.get(`${namespace}.${action}`)?.hotkeys.find((hotkey) => !hotkey.disabled && hotkey.code !== null);
		},
	};
}

export function formatHotkey(
	hotkey: HotkeyLike,
	translate: (key: string) => string,
	layoutMap?: { get(code: string): string | undefined } | null,
): string {
	const parts = (["ctrlKey", "shiftKey", "metaKey", "altKey"] as const)
		.filter((modifier) => hotkey[modifier])
		.map((modifier) => translate(`hotkeys.modifiers.${modifier}`));
	const code = hotkey.code ?? "";
	const key = `hotkeys.codes.${code}`;
	const translated = translate(key);
	parts.push(translated !== key ? translated : (layoutMap?.get(code)?.toUpperCase() ?? code.replace(/^(Key|Digit)(?=.$)/, "")));
	return parts.join("+");
}
