# Separate finding: pins/audioout stereo Tone buffer bounds

Observed by source inspection during the StopWatch Sound comparison. Not patched as part of that comparison. The comparison uses an uncompressed stereo WAV resource instead.

In `modules/pins/i2s/audioout.c`:

- `kDecompressBufferSize` is `129 * 2` (258 bytes).
- Tone generation in `streamDecompressNext` writes at most 128 int16 values (256 bytes) and sets `element->sampleCount = 128`.
- The stereo mixer interprets that count as frames, calculating `use * bytesPerFrame` (128 * 4 = 512 bytes), or iterates `use * numChannels` int16 values for volume scaling.

This reads beyond the generated data and beyond the allocated 258-byte buffer. Existing `generate-tone.js` tests use mono and do not cover this case. Tone is a square wave, not a sine wave; it is also unsuitable for a waveform-matched comparison to sine PCM.

## Minimal reproduction for a host sanitizer/test build

```javascript
import { Mixer } from "pins/audioout";
const mixer = new Mixer({streams: 1, sampleRate: 44100, numChannels: 2, bitsPerSample: 16});
mixer.enqueue(0, Mixer.Tone, 441, 128, 1000);
const pcm = new Int16Array(mixer.mix(128));
// Under AddressSanitizer, inspect for a heap-buffer-overread.
// Both channels should contain the same 128-frame square wave.
```

This reproducer has not been run under a sanitizer. The source-level bounds discrepancy is confirmed; no claim of an observed hardware crash is made. A future fix should size generated buffers by channel count and generate interleaved L/R values, covering Tone and Silence and respecting other shared decoder-buffer uses.
