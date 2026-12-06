<script lang="ts">
	import { onMount } from "svelte";
	import { onAction, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();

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
</script>

<Section title="3. Notification click" {log}>
	<button onclick={request}>request permission</button>
	<button onclick={send}>send notification</button>
</Section>
