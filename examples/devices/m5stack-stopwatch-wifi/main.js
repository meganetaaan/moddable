import WiFi from "embedded:network/interface/wifi";
import Timer from "timer";
import Poco from "commodetto/Poco";
import Net from "net";
import {Request} from "http";
import SecureSocket from "securesocket";
import Time from "time";

const render = new Poco(screen);
function color(r,g,b) { render.begin(); render.fillRectangle(render.makeColor(r,g,b),0,0,render.width,render.height); render.end(); }
function report(s) { trace("WIFI TEST: " + s + "\n"); }
let active, timer, connected = false;
const aps = [];
const wifi = new WiFi({onChanged(property) {
  if (property !== "connection") return;
  report("connection=" + this.connection);
  if (this.connection < 500 || connected) return;
  connected = true;
  Timer.clear(timer);
  report("DHCP address=" + !!this.address);
  color(0,80,0);
  Net.resolve("example.com", (host,address) => {
    report("DNS=" + !!address);
    if (address) request(false);
  });
}});
function request(tls) {
  let status;
  active = new Request({host:"example.com",path:"/",port:tls?443:80,...(tls?{Socket:SecureSocket}:{}),response:String});
  timer = Timer.set(() => { active?.close(); active=undefined; report((tls?"HTTPS":"HTTP")+" timeout"); color(100,20,0); },20000);
  active.callback = function(message,value) {
    if (message === Request.status) status=value;
    if (message === Request.responseComplete) {
      Timer.clear(timer); active=undefined;
      report((tls?"HTTPS":"HTTP")+" status="+status+" bytes="+value.length);
      if (!tls) request(true); else color(0,100,100);
    } else if (message < 0) {
      Timer.clear(timer); active=undefined;
      report((tls?"HTTPS":"HTTP")+" failed="+message); color(100,20,0);
    }
  };
}
globalThis.wifiTest = Object.freeze({connect(SSID,password) {
  if (connected) throw new Error("already tested");
  const matches=aps.filter(ap=>ap.SSID === SSID);
  report("target scan matches="+matches.length+" channels="+matches.map(ap=>ap.channel).join(","));
  if (!matches.length) { report("target not visible on 2.4 GHz; no connection attempted"); return; }
  report("connecting; credentials are not logged");
  wifi.connect({SSID,password,secure:true});
  timer=Timer.set(()=>{wifi.disconnect(); report("connection timeout");},30000);
}});
const rtc=new device.rtc.io({...device.rtc,clock:{...device.rtc.clock,io:device.io.SMBus}});
const now=rtc.time; rtc.close();
if (now !== undefined) {Time.set(now/1000);report("RTC clock available for TLS validation");}
color(0,30,70);
let count=0, best=-127;
wifi.scan({onFound(ap) {aps.push(ap); count++; best=Math.max(best,ap.RSSI);},onComplete() {
 report("scan complete count="+count+" bestRSSI="+best+"; names redacted");
 color(0,60,0);
 report("ready for wifiTest.connect; no credentials stored or automatic connection");
}});

Timer.repeat(() => {}, 1000);
