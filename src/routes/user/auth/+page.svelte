<script lang="ts">
	import { auth, cancelLogin, login, logout, setTokenStorage, tokenStorage } from "../../../lib/auth/index.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { confirmModal } from "../../../lib/modal/index.svelte";

	let busy = $state(false);
	let failure = $state("");

	async function run(action: () => Promise<void>) {
		busy = true;
		failure = "";
		try {
			await action();
		} catch (error) {
			failure = error instanceof Error ? error.message : String(error);
		} finally {
			busy = false;
		}
	}

	async function signOut() {
		if (await confirmModal({ text: t("tauri.auth.sign-out-confirm"), confirmLabel: t("routes.user.index.sign-out") })) {
			await run(logout);
		}
	}
</script>

<h1>{t("tauri.auth.header")}</h1>

<div class="card">
	{#if auth.status === "loggedIn" && auth.user}
		<p>{t("routes.user.index.logged-in", { name: auth.user.displayName })}</p>
		<div class="actions">
			<button type="button" disabled={busy} onclick={signOut}>{t("routes.user.index.sign-out")}</button>
		</div>
	{:else if auth.status === "pending"}
		<p role="status">{t("tauri.auth.pending")}</p>
		<div class="actions">
			<button type="button" onclick={() => run(cancelLogin)}>{t("routes.user.auth.abort")}</button>
		</div>
	{:else}
		<p>{t("components.title-bar.loggedout")}</p>
		<div class="actions">
			<button type="button" class="primary" disabled={busy} onclick={() => run(login)}>{t("routes.user.auth.sign-in")}</button>
		</div>
	{/if}

	{#if auth.error || failure}
		<p class="error" role="alert">{t("routes.user.auth.fail")} {auth.error ?? failure}</p>
	{/if}

	<label class="field storage">
		{t("tauri.auth.storage.title")}
		<select
			value={tokenStorage()}
			disabled={busy || auth.status === "pending"}
			onchange={(event) => {
				const select = event.currentTarget;
				const { value } = select;
				if (value !== "file" && value !== "keyring") return;
				void run(() => setTokenStorage(value)).finally(() => (select.value = tokenStorage()));
			}}
		>
			<option value="file">{t("tauri.auth.storage.file")}</option>
			<option value="keyring">{t("tauri.auth.storage.keyring")}</option>
		</select>
	</label>
</div>

<style>
	p {
		margin: 0;
	}
	.error {
		margin-top: 16px;
	}
	.storage {
		margin: 24px 0 0;
		padding-top: 20px;
		border-top: 1px solid var(--border);
	}
</style>
