// not a real task, just a config that gets referenced in other tasks
// see the dist and shell task configs
module.exports = {
	linux64: {
		image: "ghcr.io/streamlink/appimage-buildenv-x86_64",
		digest: "sha256:82c8b454424664ecc2f9c958e788ebe87a83cfc4e884c943f8948c2d6ef5097b",
		input: "<%= dir.releases %>/<%= package.name %>/linux64",
		output: "<%= dir.dist %>/<%= package.name %>-<%= version %>-x86_64.AppImage",
		dependencies: [
			"libatomic-8.5.0-29.el8_10.alma.1.x86_64=/usr/lib64/libatomic.so.1"
		]
	}
};
