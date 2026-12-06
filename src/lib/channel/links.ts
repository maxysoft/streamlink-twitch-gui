import { isAllowedUrl } from "../links";
import { isChannelId } from "../settings/channel";

export type Piece = { text: string; url?: string; channel?: string };

const CANDIDATE = /^(https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{2,5})?(?:[/?#]\S*)?$/i;
const CHANNEL = /^(?:https?:\/\/)?(?:(?:www|secure|go)\.)?twitch\.tv\/(\w+)(?:\/profile)?\/?(?:[?#]|$)/i;
const RESERVED = [
	"directory",
	"login",
	"signup",
	"logout",
	"settings",
	"videos",
	"turbo",
	"store",
	"jobs",
	"drops",
	"search",
	"subscriptions",
	"wallet",
	"inventory",
	"downloads",
	"prime",
	"p",
	"friends",
	"following",
	"payments",
	"bits",
	"activate",
	"redeem",
	"popout",
	"embed",
	"moderator",
	"broadcast",
	"team",
	"u",
	"user",
	"legal",
	"privacy",
	"partner",
	"creatorcamp",
];
const TOKEN = /^([("'<[]*)(.*?)([)"'>\].,;:!?]*)$/s;

function toLink(core: string): Piece | null {
	const candidate = core.match(CANDIDATE);
	if (!candidate) return null;
	const text = core.replace(/^https:\/\//i, "");
	const login = core.match(CHANNEL)?.[1];
	// The channel route reads an all-digit name as a user id: such a login must never become an in-app link.
	if (login && isChannelId(login)) return { text, url: `https://www.twitch.tv/${login}` };
	if (login && !RESERVED.includes(login.toLowerCase())) return { text, channel: login };
	const url = candidate[1] ? core : `https://${core}`;
	return isAllowedUrl(url) ? { text, url } : null;
}

/** Twitch channel links become in-app links, links on the allowlist external ones; every other link stays plain text. */
export function splitLinks(text: string): Piece[] {
	const pieces: Piece[] = [];
	const plain = (value: string) => {
		const last = pieces.at(-1);
		if (last && !last.url && !last.channel) last.text += value;
		else if (value) pieces.push({ text: value });
	};
	for (const token of text.split(/(\s+)/)) {
		const [, lead = "", core = "", trail = ""] = token.match(TOKEN) ?? [];
		const link = core ? toLink(core) : null;
		if (!link) {
			plain(token);
			continue;
		}
		plain(lead);
		pieces.push(link);
		plain(trail);
	}
	return pieces;
}
