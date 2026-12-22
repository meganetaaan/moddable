/*
 * SPDX-FileCopyrightText: 2023 Espressif Systems (Shanghai) CO LTD
 * SPDX-License-Identifier: Apache-2.0
 *
 * Diagnostic port of esp_codec_dev 1.5.4, device/es8311/es8311.c:
 * https://github.com/espressif/esp-adf/blob/fcce23e3d5ecf7ba75ce9f4e3761489dc9e0299e/components/esp_codec_dev/device/es8311/es8311.c
 * Fixed configuration: slave, external MCLK=11.2896 MHz (256fs),
 * 44.1 kHz, 16-bit normal I2S, DAC mode, no clock inversion.
 * Caller must keep both amplifier enables LOW throughout configuration and
 * supply running I2S/MCLK clocks. This function never touches either enable.
 * DAC gain remains 0 dB (0xBF), deliberately not UserDemo volume 80 (0xB2).
 */

export function configure(io) {
	const write = (register, value) => io.writeUint8(register, value);
	const update = (register, mask, value) => write(register, (io.readUint8(register) & mask) | value);
	const sequence = values => { for (const [register, value] of values) write(register, value); };
	try {
		// Keep the DAC muted during the diagnostic transition, in addition to external PA gating.
		update(0x31, 0x9F, 0x60);
		// es8311_open: default no_dac_ref=false, pa_pin=NC.
		sequence([[0x44, 0x08], [0x44, 0x08], [0x01, 0x30], [0x02, 0x00],
			[0x03, 0x10], [0x16, 0x24], [0x04, 0x10], [0x05, 0x00],
			[0x0B, 0x00], [0x0C, 0x00], [0x10, 0x1F], [0x11, 0x7F], [0x00, 0x80]]);
		update(0x00, 0xBF, 0);
		write(0x01, 0x3F);
		update(0x06, 0xDF, 0);
		sequence([[0x13, 0x10], [0x1B, 0x0A], [0x1C, 0x6A], [0x44, 0x58]]);
		// es8311_set_fs: bits, normal I2S, then the exact 11.2896 MHz/44.1 kHz coefficients.
		update(0x09, 0xFF, 0x0C); update(0x0A, 0xFF, 0x0C);
		update(0x09, 0xFC, 0); update(0x0A, 0xFC, 0);
		update(0x02, 0x07, 0);
		write(0x05, 0);
		update(0x03, 0x80, 0x10); update(0x04, 0x80, 0x10);
		update(0x07, 0xC0, 0); write(0x08, 0xFF);
		update(0x06, 0xE0, 0x03);
		// es8311_start: the official DAC path also initializes the analog ADC controls.
		sequence([[0x00, 0x80], [0x01, 0x3F]]);
		update(0x09, 0xBF, 0); update(0x0A, 0xBF, 0);
		sequence([[0x17, 0xBF], [0x0E, 0x02], [0x12, 0x00], [0x14, 0x1A]]);
		update(0x14, 0xBF, 0);
		sequence([[0x0D, 0x01], [0x15, 0x40], [0x37, 0x08], [0x45, 0x00]]);
		write(0x32, 0xBF);
		update(0x31, 0x9F, 0);
	}
	catch (error) {
		// A failed bus transaction does not establish the hardware state; never enable PA on failure.
		try { update(0x31, 0x9F, 0x60); } catch {}
		throw error;
	}
}
