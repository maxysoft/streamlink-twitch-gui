const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

async function call(base, method, path, body, timeout = 30_000) {
	const response = await fetch(base + path, {
		method,
		headers: { "Content-Type": "application/json" },
		body: body && JSON.stringify(body),
		signal: AbortSignal.timeout(timeout),
	});
	const { value } = await response.json();
	if (!response.ok) throw new Error(`WebDriver ${method} ${path}: ${value?.error}: ${value?.message}`);
	return value;
}

export const driverReady = (base) =>
	call(base, "GET", "/status").then(
		() => true,
		() => false,
	);

export async function newSession(base, capabilities) {
	const { sessionId } = await call(base, "POST", "/session", { capabilities: { alwaysMatch: capabilities } }, 120_000);
	const session = `/session/${sessionId}`;
	return {
		execute: (script, ...args) => call(base, "POST", `${session}/execute/sync`, { script, args }),
		async click(selector) {
			const element = await call(base, "POST", `${session}/element`, { using: "css selector", value: selector });
			await call(base, "POST", `${session}/element/${element[ELEMENT]}/click`, {});
		},
		close: () => call(base, "DELETE", session),
	};
}

export async function waitFor(what, check, timeout = 30_000) {
	const end = Date.now() + timeout;
	let last;
	for (;;) {
		try {
			const value = await check();
			if (value) return value;
			last = undefined;
		} catch (e) {
			last = e;
		}
		if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`, { cause: last });
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
}
