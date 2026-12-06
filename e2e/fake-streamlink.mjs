// The first line must not be a shebang: the launcher would run that interpreter instead of the configured Node.
const args = process.argv.slice(2);
if (args.includes("--version")) {
	console.log("streamlink 8.0.0");
} else {
	console.log(`[cli][info] fake-streamlink output for ${args[args.indexOf("--") + 1]}`);
	setTimeout(() => {}, 60_000);
}
