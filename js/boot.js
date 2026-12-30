/* Runs before first paint: turns on motion styles (or ?capture mode for design tools). */
document.documentElement.classList.add(/[?&]capture/.test(location.search) ? 'capture' : 'js');
