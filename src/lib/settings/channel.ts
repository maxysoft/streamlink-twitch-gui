import type { ChannelSettings } from "./schema";

export type ChannelValues = { [K in keyof ChannelSettings]: NonNullable<ChannelSettings[K]> };
type ChannelName = { login: string; display_name: string };

const EMPTY: ChannelSettings = {
	streaming_quality: null,
	streaming_low_latency: null,
	streams_chat_open: null,
	notification_enabled: null,
};

export const isChannelId = (id: string): boolean => /^\d{1,20}$/.test(id);

/** The custom value of each attribute, or the global one where the channel has none. */
export function resolveChannel(channel: Partial<ChannelSettings> | undefined, globals: ChannelValues): ChannelValues {
	const custom = Object.entries(channel ?? {}).filter(([key, value]) => Object.hasOwn(EMPTY, key) && value != null);
	return { ...globals, ...Object.fromEntries(custom) };
}

/** A null value removes the override; a channel without overrides is removed from the map. */
export function setChannelValue<K extends keyof ChannelSettings>(
	channels: Record<string, ChannelSettings>,
	id: string,
	key: K,
	value: ChannelSettings[K],
): void {
	if (!isChannelId(id)) return;
	const channel = { ...EMPTY, ...(Object.hasOwn(channels, id) ? channels[id] : {}), [key]: value };
	if (Object.values(channel).every((v) => v === null)) delete channels[id];
	else channels[id] = channel;
}

export function filterChannels(ids: readonly string[], names: Record<string, ChannelName>, filter: string): string[] {
	const query = filter.trim().toLowerCase();
	if (!/^\w+$/.test(query)) return [...ids];
	return ids.filter((id) => {
		const name = Object.hasOwn(names, id) ? names[id] : undefined;
		return [id, name?.login, name?.display_name].some((text) => text?.toLowerCase().includes(query));
	});
}
