import Poco from "commodetto/Poco";
import Timer from "timer";
import AudioOutput from "embedded:io/audio/out";
const render = new Poco(screen);
render.begin(); render.fillRectangle(render.makeColor(20,60,100),0,0,466,466); render.fillRectangle(render.makeColor(220,120,20),150,150,166,166); render.end();
const amplifier = new device.io.Digital({pin:14,mode:device.io.Digital.Output,initialValue:0});
let busy = false;
function tone() {
 if (busy) return;
 busy = true;
 trace("PROBE 44100 stereo begin\n");
 ioExpander.write(3,1); Timer.delay(10);
 const io = new device.io.SMBus({...device.i2c.default,address:0x18,hz:100000});
 for (const [reg,value] of [[0,0x80],[1,0xB5],[2,0x18],[9,0x0C],[10,0x0C],[13,1],[18,0],[19,0x10],[50,0xBF],[55,8]]) io.writeUint8(reg,value);
 trace(`CODEC ${[0,1,2,9,10,13,14,18,19,49,50,55,253,254].map(r=>`${r.toString(16)}:${io.readUint8(r).toString(16)}`).join(" ")}\n`);
 let phase=0, writes=0, bytes=0, maxGap=0, maxFill=0, previous=0;
 const wave = new Int16Array(200);
 for (let n=0;n<100;n++) wave[n*2]=wave[n*2+1]=Math.sin(n*2*Math.PI/100)*32767;
 const output = new AudioOutput({sampleRate:44100,channels:2,bitsPerSample:16,onWritable(size) {
  const began=Date.now(); if(previous)maxGap=Math.max(maxGap,began-previous);previous=began;
  const samples = new Int16Array(size>>1);
  for(let n=0;n<samples.length;) {const offset=phase%wave.length, count=Math.min(samples.length-n,wave.length-offset);samples.set(wave.subarray(offset,offset+count),n);n+=count;phase+=count;}
  maxFill=Math.max(maxFill,Date.now()-began);
  this.write(samples.buffer); writes++;bytes+=size;
 }});
 output.volume = 0.25;
 output.start(); ioExpander.write(10,1); amplifier.write(1);
 trace(`AMP level=${ioExpander.read(10)} rail=${ioExpander.read(3)}\n`);
 Timer.set(()=>trace(`AMP delayed=${ioExpander.read(10)}\n`),100);
 Timer.set(()=>{amplifier.write(0);ioExpander.write(10,0);output.stop();output.close();io.writeUint8(18,2);io.close();busy=false;trace(`PROBE done writes=${writes} bytes=${bytes} maxGapMs=${maxGap} maxFillMs=${maxFill}\n`);},3000);
}
const button = new device.peripheral.button.A({onPush(){if(this.pressed)tone();}});
Timer.repeat(()=>trace("PROBE alive\n"),5000);
trace("Speaker probe ready: A starts 3-second 44100 stereo tone.\n");
