import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({ fallback: "index.html" }),
		}),
	],
	clearScreen: false,
	test: {
		include: ["src/**/*.test.ts"],
	},
	build: {
		assetsInlineLimit: 0,
	},
	server: {
		port: 1420,
		strictPort: true,
		watch: {
			ignored: ["**/src-tauri/**"],
		},
	},
});
