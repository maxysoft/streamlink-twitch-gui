import { expect, it } from "vitest";
import { effectiveTheme } from "./theme";

it("picks a known override, then the setting, and follows the system for an unknown setting", () => {
	expect(effectiveTheme(null, "dark", false)).toBe("dark");
	expect(effectiveTheme("light", "dark", true)).toBe("light");
	expect(effectiveTheme(null, "system", true)).toBe("dark");
	expect(effectiveTheme(null, "system", false)).toBe("light");
	expect(effectiveTheme("bogus", "dark", false)).toBe("dark");
	expect(effectiveTheme("bogus", "system", true)).toBe("dark");
	expect(effectiveTheme(null, "bogus", true)).toBe("dark");
});
