const githubApi = require( "../github-api" );
const PATH = require( "path" );
const FS = require( "fs" );


module.exports = async function( grunt, files, options, dryRun ) {
	const { apikey, repo, tag_name } = options;

	if ( !apikey && !dryRun ) {
		throw new Error( "Missing api_key" );
	} else if ( !repo ) {
		throw new Error( "Missing repo name" );
	} else if ( !tag_name ) {
		throw new Error( "Missing tag name" );
	} else if ( !files.some( file => file.endsWith( "-checksums.txt" ) ) ) {
		throw new Error( "Missing release checksums file, the packaging did not finish" );
	}

	const release = `Github release ${repo}#${tag_name}`;
	const githubApiCall = githubApi( repo, apikey );

	// /releases/tags/{tag} does not return drafts
	async function getRelease() {
		const releases = await githubApiCall( `/repos/${repo}/releases?per_page=100` );
		return releases.find( r => r.tag_name === tag_name );
	}

	async function getBody() {
		const content = ( await FS.promises.readFile( options.body ) ).toString();
		const data = Object.assign( {}, options.template );
		for ( const [ key, value ] of Object.entries( data ) ) {
			data[ key ] = grunt.config.process( value );
		}

		return grunt.template.process( content, { data } );
	}

	async function getDistFileStreams() {
		const streams = new Map();
		for ( const file of files.sort() ) {
			const basename = PATH.basename( file );
			const stats = await FS.promises.stat( file );
			if ( !stats.isFile() ) {
				throw new Error( `Not a regular file: ${file}` );
			}
			await FS.promises.access( file, FS.constants.R_OK );
			streams.set( basename, {
				file,
				size: stats.size,
				stream: FS.createReadStream( file )
			});
		}

		return streams;
	}

	const data = {
		name: tag_name,
		tag_name,
		body: await getBody()
	};
	grunt.log.debug( JSON.stringify( data ) );

	const streams = await getDistFileStreams();
	const existing = await getRelease();
	let id = existing?.id;
	if ( !id ) {
		if ( dryRun ) {
			grunt.log.ok( `Would have created draft ${release}` );
		} else {
			const resp = await githubApiCall( `/repos/${repo}/releases`, {
				method: "POST",
				body: JSON.stringify({ ...data, draft: true })
			});
			id = resp.id;
			grunt.log.ok( `Created draft ${release} with ID ${id}` );
		}
	} else {
		if ( dryRun ) {
			grunt.log.ok( `Would have updated ${release}` );
		} else {
			await githubApiCall( `/repos/${repo}/releases/${id}`, {
				method: "PATCH",
				body: JSON.stringify( data )
			});
			grunt.log.ok( `Updated ${release} with ID ${id}` );
		}
	}

	for ( const { id: assetId, name } of existing?.assets || [] ) {
		if ( !streams.has( name ) ) { continue; }
		if ( dryRun ) {
			grunt.log.ok( `Would have deleted '${name}' from ${release}` );
		} else {
			await githubApiCall( `/repos/${repo}/releases/assets/${assetId}`, {
				method: "DELETE"
			});
			grunt.log.ok( `Deleted '${name}' from ${release}` );
		}
	}

	for ( const [ file, { file: fullpath, size, stream } ] of streams ) {
		grunt.log.debug( JSON.stringify({ file: fullpath, size }) );
		if ( dryRun ) {
			grunt.log.ok( `Would have uploaded '${file}' to ${release}` );
		} else {
			const name = encodeURIComponent( file );
			grunt.log.ok( `Uploading '${file}' to ${release}...` );
			await githubApiCall( `/repos/${repo}/releases/${id}/assets?name=${name}`, {
				method: "POST",
				duplex: "half",
				headers: {
					"Content-Length": size,
					"Content-Type": "application/octet-stream"
				},
				body: stream
			}, "uploads" );
			grunt.log.ok( `Uploaded '${file}' to ${release}` );
		}
	}

	if ( !existing || existing.draft ) {
		if ( dryRun ) {
			grunt.log.ok( `Would have published ${release}` );
		} else {
			await githubApiCall( `/repos/${repo}/releases/${id}`, {
				method: "PATCH",
				body: JSON.stringify({ draft: false })
			});
			grunt.log.ok( `Published ${release}` );
		}
	}
};
