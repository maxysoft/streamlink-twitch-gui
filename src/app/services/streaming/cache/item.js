import { watch } from "fs";


export default class CacheItem {
	constructor( data ) {
		this.data = data;
	}

	watch( listener ) {
		this.unwatch();
		try {
			this.watcher = watch( this.data, listener );
			this.watcher.on( "error", listener );
			return true;
		} catch ( e ) {
			return false;
		}
	}

	unwatch() {
		if ( this.watcher ) {
			this.watcher.close();
			this.watcher = null;
		}
	}

	toValue() {
		return this.data;
	}
}
