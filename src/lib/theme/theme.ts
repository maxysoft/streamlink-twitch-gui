import config from "../../config/themes.json";

export const themes: readonly string[] = config.themes;

export function effectiveTheme(override: string | null, setting: string, prefersDark: boolean): string {
	const choice = override ?? setting;
	return themes.includes(choice) ? choice : config.system[prefersDark ? "dark" : "light"];
}
