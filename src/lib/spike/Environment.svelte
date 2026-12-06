<script lang="ts">
	import { CLIENT_ID } from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();
	const keyboard = (navigator as { keyboard?: { getLayoutMap?: unknown } }).keyboard;

	const probe = async (label: string, url: string, headers: Record<string, string>) => {
		const r = await log.run(label, async () => {
			const res = await fetch(url, { headers });
			return { status: res.status, body: await res.text() };
		});
		if (r) log.add(`${label}: HTTP ${r.value.status} (${r.value.status === 401 ? "CORS ok" : "expected 401"}) ${r.value.body.slice(0, 200)}`);
	};

	const probeAll = async () => {
		await probe("helix/streams", "https://api.twitch.tv/helix/streams?first=1", { "Client-ID": CLIENT_ID });
		await probe("oauth2/validate", "https://id.twitch.tv/oauth2/validate", { Authorization: "OAuth fake-token" });
	};
</script>

<Section title="7. Environment and CORS" {log}>
	<dl>
		<dt>userAgent</dt>
		<dd>{navigator.userAgent}</dd>
		<dt>origin</dt>
		<dd>{location.origin}</dd>
		<dt>navigator.keyboard.getLayoutMap</dt>
		<dd>{typeof keyboard?.getLayoutMap === "function" ? "exists" : "missing"}</dd>
	</dl>
	<button onclick={probeAll}>CORS probe</button>
</Section>

<style>
	dl {
		margin: 0;
		width: 100%;
		font-size: 12px;
	}
	dt {
		font-weight: 600;
	}
	dd {
		margin: 0 0 4px;
		word-break: break-all;
	}
</style>
