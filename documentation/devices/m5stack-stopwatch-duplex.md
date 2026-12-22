# StopWatch full-duplex bring-up

The StopWatch target now enables full-duplex audio by default through `device.audio.Input` and `device.audio.Output` (including `Output.Async`). The public format remains 16 kHz, mono, 16-bit. Other boards do not enable `MODDEF_AUDIO_DUPLEX` and retain their existing native paths.

The target manifest compiles `modules/io/common/audioDuplex.c` and loads the shared codec/amplifier provider. The separate example `examples/devices/m5stack-stopwatch-duplex` exercises the same public `device.audio` API; it no longer supplies a parallel provider. Build using `mcconfig -m -p esp32/m5stack_stopwatch -t build`. Follow the main StopWatch document's actual device partition/backup instructions before any flash; the retained factory image's OTA address may differ from generated flash arguments.

## Ownership

RX is the fixed I2S master. TX is a slave on the same port. The native manager holds RX while either direction needs clocks, even if no public Input remains. There is no recording task or user callback when Input is closed. RX DMA overflow drops old queue entries rather than stopping clocks (ESP-IDF 6.1 `i2s_common.c`, RX DMA callback).

RX uses stereo DMA because the existing AudioIn reader extracts the low 16 bits of each frame to return mono PCM. TX uses mono left-slot output. Both share 16 kHz / 32-bit frame timing. Reopening Output creates a fresh TX channel, so a new object cannot inherit an old object's audio buffers. Last-owner close deletes both channels. Existing non-opt-in targets keep their previous code paths.

The board wrapper holds one ES8311 instance for both directions. Only the transition from no active directions to an active direction arms the codec. Starting the peer does not reset or re-arm a running codec. Stopping output disables the amplifier; stopping input stops delivery. Only last-owner close powers down the shared codec. Full duplex is not AEC; speaker echo can enter the microphone.

## Validation

- `python3 modules/io/common/audioDuplex.test.py`: compiles the actual manager against an I2S fake, exercising partial initialization failures, duplicate allocation, both construction orders, stop/close/reopen of either peer, and final disposal.
- `node build/devices/esp32/targets/m5stack_stopwatch/host/audio-provider.test.mjs`: codec ownership, arm-once behavior, reopen, explicit close and Symbol.dispose.
- Hardware example logs input samples and callback counts every two seconds. Reads must freeze after Input.stop/close while writes advance, then resume after reopening. Writes must freeze after Output.stop/close while reads advance. It finishes with eight callback-internal Input.close/reopen cycles.

Mocks and this short hardware run do not prove task/ISR race freedom or PCM quality. Long-run heap stability, first-buffer quality after restart, and exact clock accuracy remain to be measured. ES8311 BCLK multiplication and its supply-voltage requirements still require board-level validation.

## Hardware evidence (2026-11-14)

The parent operator ran the independent shared-provider build on COM18 and captured `duplex-passed.log`. This test is the evidence for integrating that same provider into the target; the integrated target itself still needs its subsequent hardware run.

- The 16-second lifecycle sequence completed. Input stop/close froze samples at 33,280 while output callbacks advanced 16 → 32 → 48. Input reopen resumed capture.
- Output stop/close froze writes at 63 while samples advanced 65,024 → 96,768 → 129,024. Output reopen resumed writes to 79.
- Steady two-second capture windows measured 15,840–16,128 samples/second. The initial window measured 16,640 because capture starts before the report clock; this is not an exact clock-rate measurement.
- Both-direction close froze both counts. All eight callback-internal close/reopen cycles completed. Parent reported no reset in the approximately 30-second observation.

This is short lifecycle and data-flow evidence, not a long-duration heap/race stress test, audio fidelity assessment, or AEC implementation. No claim of echo cancellation is made.
