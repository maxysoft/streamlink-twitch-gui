module.exports = {
	options: {
		win32: {
			before: [
				"clean:release_win32"
			],
			after: [
				"clean:trim_win32"
			]
		},
		win64: {
			before: [
				"clean:release_win64"
			],
			after: [
				"clean:trim_win64"
			]
		},

		osx64: {
			before: [
				"clean:release_osx64"
			],
			after: [
				"shell:packagejson_osx64",
				"shell:permissions_osx64"
			]
		},

		linux64: {
			before: [
				"clean:release_linux64"
			],
			after: [
				"clean:trim_linux64",
				"copy:scripts_linux64",
				"copy:icons_linux64",
				"copy:assets_linux64",
				"shell:permissions_linux64"
			]
		}
	}
};
