<script lang="ts">
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import { setCloseToTray } from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const win = getCurrentWindow();
	const log = new Log();

	const hide = () =>
		log.run("hide for 3 s, show, focus", async () => {
			await win.hide();
			await new Promise((resolve) => setTimeout(resolve, 3000));
			await win.show();
			await win.setFocus();
		});
</script>

<Section title="2. Window and tray" {log}>
	<label>
		<input type="checkbox" onchange={(e) => log.run(`setSkipTaskbar(${e.currentTarget.checked})`, () => win.setSkipTaskbar(e.currentTarget.checked))} />
		skip taskbar
	</label>
	<label>
		<input type="checkbox" onchange={(e) => log.run(`set_close_to_tray(${e.currentTarget.checked})`, () => setCloseToTray(e.currentTarget.checked))} />
		close to tray
	</label>
	<button onclick={hide}>hide for 3 s</button>
</Section>
