<script lang="ts">
	import { onMount } from "svelte";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import {
		getCliArgs,
		onCliArgs,
		onMenuAction,
		onTrayAction,
		setGuiIntegration,
		setTrayItems,
		showWindow,
		type Integration,
	} from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const win = getCurrentWindow();
	const log = new Log();
	let integration = $state<Integration>("both");
	let closeToTray = $state(false);
	let minimizeToTray = $state(false);
	let paused = $state(false);

	const apply = () =>
		log.run(`set_gui_integration(${integration}, ${closeToTray}, ${minimizeToTray})`, () =>
			setGuiIntegration(integration, closeToTray, minimizeToTray),
		);

	const items = () =>
		log.run("set_tray_items", () => setTrayItems([{ id: "pause", label: "Pause notifications", checked: paused }]));

	const hide = () =>
		log.run("hide for 3 s, show_window", async () => {
			await win.hide();
			await new Promise((resolve) => setTimeout(resolve, 3000));
			await showWindow();
		});

	onMount(() => {
		const listeners = [
			log.run("listen cli:args", () => onCliArgs((cli) => log.add(`cli:args ${JSON.stringify(cli)}`))),
			log.run("listen tray:action", () =>
				onTrayAction((action) => {
					log.add(`tray:action ${JSON.stringify(action)}`);
					if (action.id === "pause") paused = !!action.checked;
				}),
			),
			log.run("listen menu:action", () => onMenuAction((action) => log.add(`menu:action ${action.id}`))),
		];
		log.run("get_cli_args", getCliArgs).then((r) => {
			if (r) log.add(`cli ${JSON.stringify(r.value)}`);
			if (!r?.value.tray) log.run("show_window", showWindow);
		});
		return () => listeners.forEach((listener) => listener.then((r) => r?.value()));
	});
</script>

<Section title="2. Window and tray" {log}>
	<label>
		integration
		<select bind:value={integration} onchange={apply}>
			<option value="both">both</option>
			<option value="taskbar">taskbar</option>
			<option value="tray">tray</option>
		</select>
	</label>
	<label>
		<input type="checkbox" bind:checked={closeToTray} onchange={apply} />
		close to tray
	</label>
	<label>
		<input type="checkbox" bind:checked={minimizeToTray} onchange={apply} />
		minimize to tray
	</label>
	<button onclick={items}>set tray items</button>
	<button onclick={hide}>hide for 3 s</button>
</Section>
