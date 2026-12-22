import {} from "piu/MC";
import Sound from "piu/Sound";
import Timer from "timer";

const idleSkin = new Skin({fill: "#143C64"});
const playingSkin = new Skin({fill: "#14643C"});
const markerSkin = new Skin({fill: "#DC7814"});
const app = new Application(null, {
    skin: idleSkin, displayListLength: 512, touchCount: 0,
    contents: [new Content(null, {width: 166, height: 166, skin: markerSkin})],
});
const tone = new Sound({path: "tone.wav"});
Sound.volume = 0.25;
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
    const began = Date.now();
    try {
        ioExpander.write(3, 1);
        Timer.delay(10);
        io = new device.io.SMBus({...device.i2c.default, address: 0x18, hz: 100000});
        for (const [reg, value] of [[0,0x80],[1,0xB5],[2,0x18],[9,0x0C],[10,0x0C],[13,1],[18,0],[19,0x10],[50,0xBF],[55,8]])
            io.writeUint8(reg, value);
        trace(`PIU SOUND format=${Sound.sampleRate}/${Sound.bitsPerSample}/${Sound.numChannels} volume=${Sound.volume}\n`);
        ioExpander.write(10, 1);
        amplifier.write(1);
        Timer.delay(10);
        app.skin = playingSkin;
        trace(`PIU SOUND begin amp=${ioExpander.read(10)} rail=${ioExpander.read(3)}\n`);
        tone.play(0, 1, () => {
            trace(`PIU SOUND completed elapsedMs=${Date.now() - began}\n`);
            finishTimer = Timer.set(cleanup, 100);
        });
        deadline = Timer.set(() => {trace("PIU SOUND safety timeout\n"); cleanup();}, 4500);
    }
    catch (error) {
        trace(`PIU SOUND error ${error}\n`);
        cleanup();
    }
}
const button = new device.peripheral.button.A({onPush() { if (this.pressed) play(); }});
trace("PIU SOUND ready: press A for one 3-second 441 Hz sine WAV; no startup playback.\n");
export default app;
