<script lang="ts">
	import { onMount } from "svelte";
	import { onAction, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
	import { clearIcons, downloadIcon } from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();
	const ICON = "https://static-cdn.jtvnw.net/jtv_user_pictures/xarth/404_user_70x70.png";

	onMount(() => {
		const listener = log.run("onAction register", () =>
			onAction((event) => log.add(`action: ${JSON.stringify(event)}`)),
		);
		return () => listener.then((r) => r?.value.unregister());
	});

	const request = async () => {
		const r = await log.run("requestPermission", () => requestPermission());
		if (r) log.add(`permission: ${r.value}`);
	};

	const send = () =>
		log.run("sendNotification", async () =>
			sendNotification({ title: "Streamlink Twitch GUI", body: "Click this notification: the click should appear in the log." }),
		);

	const sendWithIcon = async () => {
		const r = await log.run("download_icon", () => downloadIcon(ICON));
		if (!r) return;
		log.add(`icon: ${r.value}`);
		await log.run("sendNotification with icon", async () =>
			sendNotification({ title: "Streamlink Twitch GUI", body: "Notification with a downloaded icon.", icon: r.value }),
		);
	};
</script>

<Section title="3. Notification click" {log}>
	<button onclick={request}>request permission</button>
	<button onclick={send}>send notification</button>
	<button onclick={sendWithIcon}>send with icon</button>
	<button onclick={() => log.run("clear_icons", clearIcons)}>clear icons</button>
</Section>
