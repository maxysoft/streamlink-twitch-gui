import { listing, memberIds, teamMembers } from "../../../../lib/content/data";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
	const { team } = await parent();
	return { list: team ? await listing(teamMembers(memberIds(team))) : null };
};
