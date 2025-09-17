// Sample Mixer Web Audio API
const samples = {
	low: 'assets/mixer/kick.mp3',
	mid: 'assets/mixer/Claps.mp3',
	high: 'assets/mixer/HH.mp3'
};

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const masterGain = audioCtx.createGain();
masterGain.gain.value = 1;
masterGain.connect(audioCtx.destination);

let buffers = {};
let sources = {};
let gains = {};
let startTime = 0;
let pauseTime = 0;
let isPlaying = false;

// --- Knob Logic ---
class Knob {
	constructor(canvas, initial = 100, onChange) {
		this.canvas = canvas;
		this.ctx = canvas.getContext('2d');
		this.value = initial; // 0-100
		this.onChange = onChange;
		this.isDragging = false;
		this.draw();
		this.attachEvents();
	}
	draw() {
		const ctx = this.ctx;
		const w = this.canvas.width;
		const h = this.canvas.height;
		ctx.clearRect(0, 0, w, h);
		// Draw base
		ctx.save();
		ctx.translate(w/2, h/2);
		ctx.beginPath();
		ctx.arc(0, 0, 28, 0, 2*Math.PI);
		ctx.fillStyle = '#292929';
		ctx.shadowColor = '#000';
		ctx.shadowBlur = 4;
		ctx.fill();
		ctx.shadowBlur = 0;
		// Draw arc
		const start = 0.75 * Math.PI;
		const end = 2.25 * Math.PI;
		ctx.beginPath();
		ctx.arc(0, 0, 24, start, end);
		ctx.strokeStyle = '#444';
		ctx.lineWidth = 6;
		ctx.stroke();
		// Draw value arc
		const angle = start + (end-start) * (this.value/100);
		ctx.beginPath();
		ctx.arc(0, 0, 24, start, angle);
		ctx.strokeStyle = '#1e90ff';
		ctx.lineWidth = 6;
		ctx.stroke();
	// Draw knob pointer
	ctx.rotate(angle - start + 0.75 * Math.PI + (2/3) * Math.PI + 0.0667 * Math.PI - (1/3) * Math.PI + (1/6) * Math.PI - (2/30) * Math.PI); // nog 1min terug naar links
	ctx.beginPath();
	ctx.moveTo(0,0);
	ctx.lineTo(0,-18);
	ctx.strokeStyle = '#fff';
	ctx.lineWidth = 3;
	ctx.stroke();
	ctx.restore();
		// Draw value text
		ctx.save();
		ctx.translate(w/2, h/2);
		ctx.font = 'bold 15px Arial';
		ctx.fillStyle = '#fff';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(Math.round(this.value), 0, 20);
		ctx.restore();
	}
	setValue(val) {
		this.value = Math.max(0, Math.min(100, val));
		this.draw();
		if (this.onChange) this.onChange(this.value);
	}
	attachEvents() {
		let lastY = 0;
		this.canvas.addEventListener('mousedown', e => {
			this.isDragging = true;
			lastY = e.clientY;
			this.canvas.setPointerCapture(e.pointerId || 1);
		});
		window.addEventListener('mousemove', e => {
			if (this.isDragging) {
				const dy = lastY - e.clientY;
				lastY = e.clientY;
				this.setValue(this.value + dy);
			}
		});
		window.addEventListener('mouseup', e => {
			this.isDragging = false;
		});
		// Keyboard
		this.canvas.addEventListener('keydown', e => {
			if (e.key === 'ArrowUp') this.setValue(this.value + 1);
			if (e.key === 'ArrowDown') this.setValue(this.value - 1);
		});
		// Mouse wheel
		this.canvas.addEventListener('wheel', e => {
			e.preventDefault();
			this.setValue(this.value - e.deltaY/10);
		});
	}
	getValue() { return this.value; }
	setFromExternal(val) { this.value = val; this.draw(); }
}

// --- Mixer Logic ---
// Load all samples
async function loadSample(name, url) {
	const response = await fetch(url);
	const arrayBuffer = await response.arrayBuffer();
	const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
	buffers[name] = audioBuffer;
}

async function loadAllSamples() {
	await Promise.all(Object.entries(samples).map(([name, url]) => loadSample(name, url)));
}

function createSource(name, offset = 0) {
	const source = audioCtx.createBufferSource();
	source.buffer = buffers[name];
	source.loop = true;
	const gainNode = audioCtx.createGain();
	gainNode.gain.value = knobValues[name] / 100;
	source.connect(gainNode).connect(masterGain);
	sources[name] = source;
	gains[name] = gainNode;
	return { source, gainNode };
}

function playAll(offset = 0) {
	Object.keys(samples).forEach(name => {
		const { source } = createSource(name, offset);
		source.start(0, offset);
	});
	isPlaying = true;
	startTime = audioCtx.currentTime - offset;
}

function stopAll() {
	Object.values(sources).forEach(source => {
		try { source.stop(); } catch {}
	});
	sources = {};
	isPlaying = false;
}

function getCurrentOffset() {
	if (!isPlaying) return pauseTime;
	return (audioCtx.currentTime - startTime) % buffers.low.duration;
}

function pauseAll() {
	pauseTime = getCurrentOffset();
	stopAll();
}

function resumeAll() {
	playAll(pauseTime);
}

function playChannel(name) {
	// Altijd opnieuw starten op de juiste offset, zodat alles in sync blijft
	if (sources[name]) {
		try { sources[name].stop(); } catch {}
		delete sources[name];
	}
	// Alleen starten als de master loopt
	if (isPlaying) {
		const offset = getCurrentOffset();
		const { source } = createSource(name, offset);
		source.start(0, offset);
	}
}

function pauseChannel(name) {
	if (!sources[name]) return;
	try { sources[name].stop(); } catch {}
	delete sources[name];
}

function updateVolume(name, value) {
	knobValues[name] = value;
	if (gains[name]) {
		gains[name].gain.value = value / 100;
	}
}

function updateMasterVolume(value) {
	knobValues.master = value;
	masterGain.gain.value = value / 100;
}

// --- Knob Instances ---
const knobValues = { low: 100, mid: 100, high: 100, master: 100 };
const knobInstances = {};

// UI Event Listeners
window.addEventListener('DOMContentLoaded', async () => {
	// Knobs
	['low', 'mid', 'high'].forEach(name => {
		const canvas = document.getElementById(name + '-volume');
		knobInstances[name] = new Knob(canvas, 100, v => updateVolume(name, v));
	});
	const masterCanvas = document.getElementById('master-volume');
	knobInstances.master = new Knob(masterCanvas, 100, v => updateMasterVolume(v));

	await loadAllSamples();


	// Play/Pause toggle per kanaal
	function setToggleState(name) {
		const btn = document.getElementById(name+'-toggle');
		if (sources[name]) {
			btn.textContent = '⏸️';
		} else {
			btn.textContent = '▶️';
		}
	}
	['low','mid','high'].forEach(name => {
		const btn = document.getElementById(name+'-toggle');
		btn.onclick = () => {
			if (sources[name]) {
				pauseChannel(name);
			} else {
				playChannel(name);
			}
			setToggleState(name);
		};
		setToggleState(name);
	});

	// Update knopstatus als alles gepauzeerd of gestart wordt
	function updateAllToggleStates() {
		['low','mid','high'].forEach(setToggleState);
		setMasterToggleState();
	}

	// Master play/pause knop
	function setMasterToggleState() {
		const btn = document.getElementById('master-toggle');
		if (isPlaying) {
			btn.textContent = '⏸️';
		} else {
			btn.textContent = '▶️';
		}
	}
	document.getElementById('master-toggle').onclick = () => {
		if (!isPlaying) {
			resumeAll();
		} else {
			pauseAll();
		}
		updateAllToggleStates();
	};
	setMasterToggleState();

	// Master stop knop
	document.getElementById('master-stop').onclick = () => {
		stopAll();
		pauseTime = 0;
		updateAllToggleStates();
	};

	// Play/Pause all
	document.getElementById('all-play').onclick = () => {
		if (!isPlaying) {
			resumeAll();
		} else {
			// Start missing channels
			['low', 'mid', 'high'].forEach(name => {
				if (!sources[name]) playChannel(name);
			});
		}
		updateAllToggleStates();
	};
	document.getElementById('all-pause').onclick = () => {
		pauseAll();
		updateAllToggleStates();
	};
});
