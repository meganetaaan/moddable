# M5Stack StopWatch
Copyright 2026 Moddable Tech, Inc.<BR>
Revised: November 14, 2026

Target: `esp32/m5stack_stopwatch`. ESP32-S3R8, 16 MB flash, 8 MB octal PSRAM.

## Build

```sh
mcconfig -m -p esp32/m5stack_stopwatch -t build examples/devices/m5stack-stopwatch/manifest.json
```

The target supplies the existing CO5300 QSPI display driver (466 x 466, RGB565BE), BMI270 driver, and new M5PM1, M5IOE1, CST820 and RX8130 drivers using ECMA-419 I2C/SMBus. CST9217-equipped hardware is detected automatically. Touch coordinates use the full 466-pixel range observed on the test device. For older CST820 firmware reporting 0..233, pass `coordinateScale: 2` to `device.sensor.Touch`; the default is 1.

`device.peripheral.button.A` and `.B` use the native active-low buttons. `device.sensor.Touch` provides touch samples; `device.sensor.IMU` provides accelerometer/gyroscope samples. `device.rtc` describes the RX8130 clock; its time is UTC milliseconds and is undefined when its oscillator-valid flag is clear. No default wall-clock date is invented. RX8130 alarm scheduling is available with minute resolution and a future horizon shorter than 28 days. Its register/safety tests pass; the external RTC-to-PM1 wake path still requires hardware acceptance.

`device.peripheral.Vibration` has `write(0|1)` and `close()`. M5IOE1 pin numbers are 1-based (1..14), not MCU GPIO numbers. Board startup disables motor PWM and amplifier output before enabling their outputs.

## Audio

Use `device.audio.Input` and `device.audio.Output`, which follow the ECMA-419 audio IO class interface and sequence the ES8311 codec and amplifier. Direct `embedded:io/audio/in` and `/out` imports bypass this board-specific sequencing. Input and output share the target-scoped native I2S duplex provider. They can run concurrently, and either direction can stop or close without stopping the other. Use 16-bit mono, 16 kHz (the target defaults). The codec derives its clock from I2S BCLK. The input initialization includes the official post-clock ADC arming delay; a successful I2C write alone is not evidence of captured sound.

## Flash safety

The generic target partition table is for a fresh installation and differs from the factory M5StopWatch OTA layout. Do not blindly deploy the generated partition table over a factory device. Back up every overwritten erase-sector range first. The bring-up test used only the application at the factory active OTA0 offset 0x20000, preserving the factory bootloader, partition table, OTA metadata, NVS and storage. This offset is not guaranteed on other devices; read their table and OTA metadata first.

To enter download mode, hold the power button until the green LED flashes, then release.

## References

- [M5Stack StopWatch documentation](https://docs.m5stack.com/en/core/StopWatch)
- [Factory demo speaker gates, fixed revision](https://github.com/m5stack/M5StopWatch-UserDemo/blob/81099c784991dc77f522de1a5bf62ec5de9ae0b5/main/hal/hal_ioe.cpp#L108-L121)
- [Official Main VA schematic](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1242/C152-SCH_Stopwatch_PRJ_Main_VA_20251201_2026_04_24_17_46_22.pdf)
- [M5GFX board definition and power sequencing](https://github.com/m5stack/M5GFX/tree/master/src/board_detect/m5)
- [M5Unified codec/board implementation](https://github.com/m5stack/M5Unified/blob/master/src/M5Unified.inl)
- [M5IOE1](https://github.com/m5stack/M5IOE1)
- [M5PM1](https://github.com/m5stack/M5PM1)

This is a bring-up target, not a claim of full factory firmware feature parity. Wi-Fi/BLE, measured standby current and final audio quality still require separate acceptance tests. The follow-up results below supersede the initial bring-up limitations.

## Bring-up verification (2026-11-14)

Built with ESP-IDF 6.1 and booted on a physical StopWatch through COM18, retaining the factory ESP-IDF 5.5.4 bootloader. Serial output reported a 466 x 466 display, touch initialization, a BMI270 acceleration of approximately 9.63 m/s2 on Z, 79 microphone buffers with nonzero PCM, and one speaker buffer submission. The device remained alive for the 30-second observation period without a reset. RTC time was undefined (clock not valid), not a fabricated timestamp. These are driver/IO observations, not visual or acoustic quality measurements. At that initial checkpoint, physical interactions and audible playback had not yet been checked; the subsequent owner checks are recorded below.

Register-level PM1/IOE1, CST820 and RX8130 mock tests, plus provider and ES8311 lifecycle tests, pass. They do not replace hardware acceptance testing. A backup of all overwritten application sectors was taken; a full 16 MB factory backup was not completed.


## Follow-up bring-up findings

- Touch drawing uses partial updates. Starting a full-screen Poco frame without redrawing the background can erase it. The sample uses the full-range touch coordinates measured on this device, not an unconditional 2x scale.
- The OLED power rail is cycled during setup so a software reset after flashing can reinitialize the panel without a manual power cycle. The owner confirmed this behavior.
- M5IOE1 PWM channels map to IO9, IO8, IO11 and IO10, not four consecutive pins. GPIO configuration disables the correct PWM channel while preserving duty/polarity bits.
- The factory StopWatch demo enables two speaker gates: IOE1 IO10 and ESP32 GPIO14. The board audio provider must control both. A high value written to the expander can take time to appear in its input-state register; an immediate low readback alone is not evidence of a failed write.
- Generating every audio sample with JavaScript Math.sin in onWritable caused audible gaps. A precomputed continuous PCM table removed the gaps; the measured 44.1 kHz stereo probe supplied 548,328 bytes over three seconds, with maximum callback gap 24 ms and fill time 7 ms. Supply timing and perceived loudness are separate tests.
- RTC/PM1 safety examples and the target-scoped native duplex path have their own documentation and host tests. Duplex is integrated into device.audio; shutdown remains an explicit operation in the separate RTC example.


### Audio loudness investigation

The owner confirmed that precomputed PCM removed the obvious gaps but the sound remained quiet. Raising source amplitude from about 4,000 to about 8,191 after software volume did not produce a clear perceived change. Enabling both documented speaker gates did not resolve the quietness either. Do not infer acoustic success from buffer counts or amplifier register state.

The diagnostic embedded AudioOutput uses volume 0.25 (its default is 1.0). Piu Sound uses volume 0.25 too: it queues the integer volume 64, and the single-stream native mixer multiplies each signed sample by 64 then shifts right eight bits. There is no additional volume-divider override. The source WAV is 44.1 kHz, signed 16-bit stereo, identical channels, peak 32,767 and three seconds long. Expected output peak is +8,191/-8,192, not full scale.

The factory UserDemo uses esp_codec_dev 1.5.4, not M5Unified Speaker. Its default volume 80 maps to DAC register 0xB2 (about -6.5 dB), whereas the diagnostic uses 0xBF (0 dB). These codec settings are separate from PCM amplitude. No increase above 0 dB was used to conceal an unexplained path issue.

An initial Piu comparison was not wire-format equivalent: pins/audioout ignored the target's MCLK and Philips-I2S settings. The native driver now honors those optional settings while preserving unused MCLK/MSB timing when unspecified. The first Piu listening result cannot by itself exclude an embedded-AudioOutput issue. Both the corrected comparison and official codec clock/startup sequence were subsequently evaluated as described below.


The owner subsequently reported unchanged loudness with the corrected Philips-I2S Piu build and with the official ES8311 clock/start sequence. This does not establish a hardware loudness limit: the test tone differs from factory sound effects. A manual 0.25/0.50/0.75 PCM-volume comparison was prepared without changing codec gain. A starts the next three-second tone; A during playback cancels and resets the next level to 0.25. There is no startup playback or hold-to-repeat increase. Keep the device away from ears during this diagnostic. Physical output levels are not calibrated sound-pressure measurements.

Adding a second button to the Piu diagnostic stopped startup inside ButtonB construction (before the final ready trace, with no observed software reset). Removing that optional button restored startup. This remains a separate investigation; the earlier Poco interaction sample's button-B behavior was confirmed by the owner.


### Volume control

Use the inherited ECMA-419 `output.volume` property in the range 0 to 1. The basic sample now starts at 0.5; this is a sample choice, not a change to the IO API's default of 1. PCM should retain its intended signed 16-bit range. Do not apply a hidden second 25% multiplier or increase samples beyond the signed range. Piu Sound's corresponding setting is `Sound.volume`.

The owner reported increased loudness in the 0.25/0.5/0.75 test. Serial logs confirm that each level completed a three-second playback. The larger levels are therefore effective software gain changes; 1.0 was not acoustically evaluated in that comparison.

### RTC hardware result

On November 14, the debugger synchronized the device from the host's actual UTC. The host/device confirmation delta was -204 ms, and the RTC whole-second readback matched. The requested 07:31:00 UTC alarm asserted its flag at RTC time 1794641460000 and pulled PM1 GPIO0 low. The awake test then acknowledged the alarm without requesting shutdown. This verifies the RTC alarm and its PM1 interrupt path, not battery power-off/wake or measured standby current.


### Battery RTC wake acceptance

The serial log recorded alarm arming at 07:34:34 UTC for 07:37:00 UTC, followed by USB disconnection. The owner performed the battery-only B shutdown test and confirmed that the display went off, then returned purple without further operation. Together with the earlier alarm/PM1 interrupt verification, this passes the physical battery shutdown-and-RTC-wake acceptance test. Battery-phase serial boot logs were unavailable with USB disconnected. This result does not measure standby current, certify repeated-cycle reliability, or imply ESP32 deep-sleep support; this example requests PM1-managed power-off with RTC retained.

### Integrated duplex acceptance

The standard device.audio provider was tested at 16 kHz mono with simultaneous input and output. Input continued when output stopped/closed, output continued when input stopped/closed, both directions reopened, and callback-triggered close completed eight times. The run captured 160,768 input samples and 79 output writes, with no reset during the 30-second observation. This verifies the exercised ownership/lifecycle paths, not AEC, long-duration stability, acoustic quality or latency bounds.


### Wi-Fi diagnostics

The ECMA-419 Wi-Fi scan ran on COM18 and found 11 nearby access points (strongest RSSI -57 dBm); network names were not logged. The scan alone does not establish association, DHCP or Internet/TLS connectivity. The 16 KiB factory NVS region was byte-identical before and after this scan.

The target now fails closed on NVS initialization errors instead of invoking the generic fallback erase. PHY calibration storage is disabled in its sdkconfig; the Wi-Fi implementation itself uses RAM storage with NVS disabled. These precautions preserve saved settings during acceptance tests. Credentials are supplied only to the test runtime, not embedded in the sample or firmware.


The subsequent connection test reused only the Windows computer's currently connected network credentials, obtained through the read-only WLAN API. Credentials were substituted into fixed-length compiled placeholders in host memory and sent to device RAM; neither source nor firmware contained the credential values. The current Windows network was on 5 GHz, and an exact SSID comparison against the StopWatch 2.4 GHz scan returned zero matches. Connection attempts timed out without association. DHCP, DNS, HTTP and HTTPS therefore remain unverified, not failed protocol implementations. A reachable 2.4 GHz network configuration is required to continue.


On the subsequent owner-provided 2.4 GHz test network, the device found one matching AP on channel 5, associated, acquired its DHCP address, resolved example.com, and received HTTP 200 and HTTPS 200 responses (577 bytes each). The TLS client used its default certificate verification with the RTC-backed system clock; verification was not disabled. Credentials were supplied through non-echoing host input and memory-only debugger injection, then cleared by resetting the device and restoring the credential-free scan firmware. This passes one end-to-end network acceptance run, not reconnection endurance or throughput testing.


### BLE demo checkpoint

The sample in examples/devices/m5stack-stopwatch-ble uses the ECMA-419 GATT peripheral with a single central, a three-byte RGB write/read characteristic, and seven-byte versioned state notifications for color and A/B counters. No bond persistence or Wi-Fi credentials are configured. The matching static Web Bluetooth client is under its web directory; no analytics or external assets are used.

The ESP-IDF 6.1 build and COM18 application-only flash succeeded, and the device logged advertising readiness. State/lifecycle and web-client mock tests passed. The Windows central test stopped before scanning because the Bluetooth radio was powered off; no OS setting was changed. Therefore advertising reception, GATT exchange and phone-button notifications are not yet hardware-verified. The web UI rendered at localhost:8768 in Chrome. Smartphone use still needs a supported browser and an authorized HTTPS origin, or already-authorized USB localhost forwarding. No Site was created or modified, and no public deployment was performed.


The separate owner-private HTTPS BLE demo Site was subsequently deployed successfully and its page was checked in Chrome. No existing Site or access policy was modified. Phone GATT acceptance remains pending; the local PC radio remained off. The temporary localhost server was stopped after hosted delivery.
