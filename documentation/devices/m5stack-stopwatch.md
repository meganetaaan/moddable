# M5Stack StopWatch
Copyright 2026 Moddable Tech, Inc.<BR>
Revised: November 14, 2026

Target: `esp32/m5stack_stopwatch`. ESP32-S3R8, 16 MB flash, 8 MB octal PSRAM.

## Build

```sh
mcconfig -m -p esp32/m5stack_stopwatch -t build examples/devices/m5stack-stopwatch/manifest.json
```

The target supplies the existing CO5300 QSPI display driver (466 x 466, RGB565BE), BMI270 driver, and new M5PM1, M5IOE1, CST820 and RX8130 drivers using ECMA-419 I2C/SMBus. CST9217-equipped hardware is detected automatically. CST820 coordinates are doubled to screen coordinates.

`device.peripheral.button.A` and `.B` use the native active-low buttons. `device.sensor.Touch` provides touch samples; `device.sensor.IMU` provides accelerometer/gyroscope samples. `device.rtc` describes the RX8130 clock; its time is UTC milliseconds and is undefined when its oscillator-valid flag is clear. No default wall-clock date is invented. RTC alarms are explicitly unsupported in this initial implementation.

`device.peripheral.Vibration` has `write(0|1)` and `close()`. M5IOE1 pin numbers are 1-based (1..14), not MCU GPIO numbers. Board startup disables motor PWM and amplifier output before enabling their outputs.

## Audio

Use `device.audio.Input` and `device.audio.Output`, which follow the ECMA-419 audio IO class interface and sequence the ES8311 codec and amplifier. Direct `embedded:io/audio/in` and `/out` imports bypass this board-specific sequencing. Input and output are exclusive; full duplex is not supported by this initial provider. Use 16-bit mono, 16 kHz (the target defaults). The codec derives its clock from I2S BCLK. The input initialization includes the official post-clock ADC arming delay; a successful I2C write alone is not evidence of captured sound.

## Flash safety

The generic target partition table is for a fresh installation and differs from the factory M5StopWatch OTA layout. Do not blindly deploy the generated partition table over a factory device. Back up every overwritten erase-sector range first. The bring-up test used only the application at the factory active OTA0 offset 0x20000, preserving the factory bootloader, partition table, OTA metadata, NVS and storage. This offset is not guaranteed on other devices; read their table and OTA metadata first.

To enter download mode, hold the power button until the green LED flashes, then release.

## References

- [M5Stack StopWatch documentation](https://docs.m5stack.com/en/core/StopWatch)
- [M5GFX board definition and power sequencing](https://github.com/m5stack/M5GFX/tree/master/src/board_detect/m5)
- [M5Unified codec/board implementation](https://github.com/m5stack/M5Unified/blob/master/src/M5Unified.inl)
- [M5IOE1](https://github.com/m5stack/M5IOE1)
- [M5PM1](https://github.com/m5stack/M5PM1)

This is a bring-up target, not a claim of full factory firmware feature parity. Wi-Fi/BLE, low-power wake, RTC alarms, physical button/touch accuracy and audible speaker quality require separate acceptance tests.

## Bring-up verification (2026-11-14)

Built with ESP-IDF 6.1 and booted on a physical StopWatch through COM18, retaining the factory ESP-IDF 5.5.4 bootloader. Serial output reported a 466 x 466 display, touch initialization, a BMI270 acceleration of approximately 9.63 m/s2 on Z, 79 microphone buffers with nonzero PCM, and one speaker buffer submission. The device remained alive for the 30-second observation period without a reset. RTC time was undefined (clock not valid), not a fabricated timestamp. These are driver/IO observations, not visual or acoustic quality measurements. Physical touch/button interactions and audible playback still require human checks.

Register-level PM1/IOE1, CST820 and RX8130 mock tests, plus provider and ES8311 lifecycle tests, pass. They do not replace hardware acceptance testing. A backup of all overwritten application sectors was taken; a full 16 MB factory backup was not completed.
