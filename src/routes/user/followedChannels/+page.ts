import { followedChannels, listing, whenLoggedIn } from "../../../lib/content/data";

export const load = async () => ({ list: await whenLoggedIn((userId) => listing(followedChannels(userId))) });
