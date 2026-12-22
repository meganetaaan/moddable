import {} from "piu/MC";
import config from "mc/config";
import Timer from "timer";

trace(`BUTTON PROBE entered mode=${config.buttonProbeMode} beforePiu=${config.buttonProbeBeforePiu} touchCount=${config.touchCount}\n`);
let app, probe, poll;
function makeApplication() {
    trace("BUTTON PROBE application constructing\n");
    app = new Application(null, {skin: new Skin({fill: "#143C64"}), displayListLength: 512});
    trace("BUTTON PROBE application ready\n");
}
function makeButton() {
    trace("BUTTON PROBE GPIO1 constructing\n");
    if (config.buttonProbeMode === "button") {
        probe = new device.peripheral.button.B({onPush() {trace(`BUTTON PROBE B=${this.pressed}\n`);}});
    } else {
        const options = {pin: 1, mode: device.io.Digital.Input, activeLow: true};
        if (config.buttonProbeMode === "interrupt") {
            options.edge = device.io.Digital.Rising | device.io.Digital.Falling;
            options.onReadable = function() {trace(`BUTTON PROBE edge=${this.read()}\n`);};
        } else if (config.buttonProbeMode !== "poll") throw new Error("unknown buttonProbeMode");
        probe = new device.io.Digital(options);
        if (config.buttonProbeMode === "poll") {
            let previous;
            poll = Timer.repeat(() => {const value=probe.read(); if(value!==previous) {previous=value; trace(`BUTTON PROBE poll=${value}\n`);}}, 50);
        }
    }
    trace("BUTTON PROBE GPIO1 ready\n");
}
try {
    if (config.buttonProbeBeforePiu) {makeButton(); makeApplication();}
    else {makeApplication(); makeButton();}
    trace("BUTTON PROBE ready\n");
} catch (error) {trace(`BUTTON PROBE error: ${error}\n`);}
export default app;
