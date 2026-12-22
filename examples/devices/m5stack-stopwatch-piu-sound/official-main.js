import {} from "piu/MC";
import Sound from "piu/Sound";
import Timer from "timer";
import {configure} from "official-codec";

trace("VOLUME TEST module begin\n");
const idleSkin = new Skin({fill: "#143C64"});
const playingSkin = new Skin({fill: "#14643C"});
const markerSkin = new Skin({fill: "#DC7814"});
const app = new Application(null, {
    skin: idleSkin, displayListLength: 512, touchCount: 0,
    contents: [new Content(null, {width: 166, height: 166, skin: markerSkin})],
});
trace("VOLUME TEST application ready\n");
const tone = new Sound({path: "tone.wav"});
const volumes = [0.25, 0.5, 0.75];
let volumeIndex = 0, buttonArmed = true;
Sound.volume = volumes[volumeIndex];
const amplifier = new device.io.Digital({pin: 14, mode: device.io.Digital.Output});
amplifier.write(0);
let busy = false, io, deadline, finishTimer;
function cleanup() {
    if (deadline) { Timer.clear(deadline); deadline = undefined; }
    if (finishTimer) { Timer.clear(finishTimer); finishTimer = undefined; }
    try { amplifier.write(0); ioExpander.write(10, 0); }
    finally {
        try { Sound.close(); }
        finally {
            try { io?.writeUint8(18, 2); }
            finally { io?.close(); io = undefined; busy = false; app.skin = idleSkin; }
        }
    }
}
function play() {
    if (busy) return;
    busy = true;
    Sound.volume = volumes[volumeIndex];
    volumeIndex = (volumeIndex + 1) % volumes.length;
    const began = Date.now();
    try {
        ioExpander.write(3, 1);
        Timer.delay(10);
        io = new device.io.SMBus({...device.i2c.default, address: 0x18, hz: 100000});
        Sound.open();
        configure(io);
        trace(`OFFICIAL CODEC ${[0,1,2,3,4,5,6,7,8,9,14,18,49,50].map(r=>`${r.toString(16)}:${io.readUint8(r).toString(16)}`).join(" ")}\n`);
        trace(`OFFICIAL PIU SOUND format=${Sound.sampleRate}/${Sound.bitsPerSample}/${Sound.numChannels} volume=${Sound.volume}\n`);
        ioExpander.write(10, 1);
        amplifier.write(1);
        Timer.delay(10);
        app.skin = playingSkin;
        trace(`OFFICIAL PIU SOUND begin amp=${ioExpander.read(10)} rail=${ioExpander.read(3)}\n`);
        tone.play(0, 1, () => {
            trace(`OFFICIAL PIU SOUND completed elapsedMs=${Date.now() - began}\n`);
            finishTimer = Timer.set(cleanup, 100);
        });
        deadline = Timer.set(() => {trace("OFFICIAL PIU SOUND safety timeout\n"); cleanup();}, 4500);
    }
    catch (error) {
        trace(`OFFICIAL PIU SOUND error ${error}\n`);
        cleanup();
    }
}
const button = new device.peripheral.button.A({onPush() {
    if (!this.pressed) { buttonArmed = true; return; }
    if (!buttonArmed) return;
    buttonArmed = false;
    if (busy) { cleanup(); volumeIndex = 0; trace("VOLUME TEST cancelled; next A=0.25\n"); return; }
    play();
}});
trace("OFFICIAL PIU SOUND ready: A cycles 0.25, 0.50, 0.75, each 3 seconds; A during playback stops/resets. Keep away from ears. No startup playback.\n");
export default app;
