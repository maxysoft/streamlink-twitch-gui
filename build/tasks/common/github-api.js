const defaultRepo = process.env[ "GITHUB_REPOSITORY" ] || require( "../../../package.json" ).name;


/**
 * @param {string?} repo
 * @param {string?} apikey
 * @return {function(string, RequestInit=, string=): *}
 */
function githubApi( repo = defaultRepo, apikey = "" ) {
	const headers = {
		"Accept": "application/vnd.github.v3+json",
		"User-Agent": repo
	};
	if ( apikey ) {
		headers[ "Authorization" ] = `token ${apikey}`;
	}

	/**
	 * @param {string} path
	 * @param {RequestInit?} req
	 * @param {string="api"} host
	 * @returns {Promise<Object>}
	 */
	async function githubApiCall( path, req = {}, host = "api" ) {
		const url = `https://${host}.github.com${path}`;
		req.headers = Object.assign( req.headers || {}, headers );

		const resp = await fetch( url, req );
		if ( !resp.ok ) {
			throw new Error( `${req.method || "GET"} ${url}: ${resp.status} ${resp.statusText}` );
		}

		return resp.status === 204 ? null : await resp.json();
	}

	return githubApiCall;
}


module.exports = githubApi;
