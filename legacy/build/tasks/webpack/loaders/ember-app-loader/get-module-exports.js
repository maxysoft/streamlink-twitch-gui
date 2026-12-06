module.exports = function getModuleExportsFactory( loaderContext ) {
	return path => new Promise( ( resolve, reject ) => {
		loaderContext.loadModule( path, ( error, source, sourceMap, { dependencies } = {} ) => {
			if ( error || !dependencies ) {
				return reject( error );
			}

			// does the module have a default export?
			const exports = dependencies.find( d => d.type === "harmony export expression" )
				// just resolve with the default export name
				? [ "default" ]
				// get the list of all export names instead
				: dependencies
					.filter( d =>
						   d.type === "harmony export specifier"
						|| d.type === "harmony export imported specifier"
					)
					.map( dependency => dependency.name );

			resolve( exports );
		});
	});
};
