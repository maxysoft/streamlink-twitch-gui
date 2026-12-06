import { expect, it } from "vitest";
import { effectiveTheme } from "./theme";

it("picks the override, then the setting, and follows the system for anything unknown", () => {
	expect(effectiveTheme(null, "dark", false)).toBe("dark");
	expect(effectiveTheme("light", "dark", true)).toBe("light");
	expect(effectiveTheme(null, "system", true)).toBe("dark");
	expect(effectiveTheme(null, "system", false)).toBe("light");
	expect(effectiveTheme("bogus", "dark", false)).toBe("light");
	expect(effectiveTheme(null, "bogus", true)).toBe("dark");
});
