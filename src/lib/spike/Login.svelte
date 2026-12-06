<script lang="ts">
	import { onMount } from "svelte";
	import { openUrl } from "@tauri-apps/plugin-opener";
	import {
		CLIENT_ID,
		cancelLogin,
		mask,
		onLoginRedirect,
		startLogin,
		tokenKeyringDelete,
		tokenKeyringGet,
		tokenKeyringSet,
		type LoginRedirect,
	} from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const REDIRECT_URI = "http://localhost:65432/redirect";
	const SCOPES = [
		"user:manage:blocked_users",
		"user:read:blocked_users",
		"user:read:follows",
		"user:read:subscriptions",
		"chat:edit",
		"chat:read",
		"whispers:edit",
		"whispers:read",
	];

	const log = new Log();
	let expected = $state("");
	let token = $state("");

	const login = async () => {
		expected = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
		const url =
			`https://id.twitch.tv/oauth2/authorize?response_type=token&client_id=${CLIENT_ID}` +
			`&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=${encodeURIComponent(SCOPES.join(" "))}` +
			`&force_verify=true&state=${expected}`;
		if (!(await log.run("start_login", () => startLogin(expected)))) return void (expected = "");
		if (!(await log.run("openUrl", () => openUrl(url)))) await cancel();
	};

	const cancel = () => {
		expected = "";
		return log.run("cancel_login", cancelLogin);
	};

	const onRedirect = async ({ url }: LoginRedirect) => {
		if (url === null) {
			expected = "";
			return log.add("login timed out");
		}
		let u: URL;
		try {
			u = new URL(url);
		} catch {
			log.add("rejected: invalid redirect URL");
			return void (await cancel());
		}
		const params = new URLSearchParams(u.search);
		for (const [k, v] of new URLSearchParams(u.hash.slice(1))) params.set(k, v);
		const received = params.get("access_token");
		const state = params.get("state");
		log.add(`redirect: ${u.origin}${u.pathname}, keys: ${[...params.keys()].join(" ")}`);
		const ok = !!expected && state === expected;
		expected = "";
		await log.run("cancel_login", cancelLogin);
		if (!ok) return log.add(`rejected: state mismatch (got ${state})`);
		if (!received) return log.add(`rejected: no access_token, error: ${params.get("error_description") ?? params.get("error")}`);
		log.add(`token: ${mask(received)}`);
		const r = await log.run("oauth2/validate", async () => {
			const res = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: `OAuth ${received}` } });
			return { status: res.status, body: await res.json() };
		});
		if (!r) return;
		const { status, body } = r.value;
		log.add(`HTTP ${status} login=${body.login} user_id=${body.user_id} expires_in=${body.expires_in}`);
		log.add(`scopes: ${body.scopes?.join(" ") ?? body.message}`);
		if (status === 200) token = received;
	};

	const keyringGet = async () => {
		const r = await log.run("token_keyring_get", tokenKeyringGet);
		if (r) log.add(r.value === null ? "keyring: no token" : `keyring: ${mask(r.value)}`);
	};

	onMount(() => {
		const listener = log.run("listen login:redirect", () => onLoginRedirect(onRedirect));
		return () => {
			listener.then((r) => r?.value());
			if (expected) cancelLogin().catch(() => {});
		};
	});
</script>

<Section title="4. Login (implicit grant, port 65432)" {log}>
	<button onclick={login} disabled={!!expected}>login</button>
	<button onclick={cancel}>cancel</button>
	<button onclick={() => log.run("token_keyring_set", () => tokenKeyringSet(token))} disabled={!token}>keyring set</button>
	<button onclick={keyringGet}>keyring get</button>
	<button onclick={() => log.run("token_keyring_delete", tokenKeyringDelete)}>keyring delete</button>
</Section>
