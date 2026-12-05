import { manifest } from "nwjs/App";
import { default as nwWindow, setMaximized } from "nwjs/Window";
import nwScreen from "nwjs/Screen";


const { round } = Math;
const {
	window: {
		width: defaultWindowWidth,
		height: defaultWindowHeight
	}
} = manifest;


export default async function( unmaximize ) {
	const screen = nwScreen.screens[ 0 ];
	if ( !screen ) { return; }
	const { x, y, width, height } = screen.bounds;

	// unmaximize before resetting the window size and position
	if ( unmaximize ) {
		setMaximized( false );
	}

	await new Promise( resolve => process.nextTick( resolve ) );

	// reset window: use the default window size and move it to the main screen's center
	nwWindow.resizeTo(
		defaultWindowWidth,
		defaultWindowHeight
	);
	nwWindow.moveTo(
		round( x + ( width - defaultWindowWidth ) / 2 ),
		round( y + ( height - defaultWindowHeight ) / 2 )
	);
}
