/*
 * Copyright (c) 2026  Moddable Tech, Inc.
 *
 *   This file is part of the Moddable SDK Runtime.
 *
 *   The Moddable SDK Runtime is free software: you can redistribute it and/or modify
 *   it under the terms of the GNU Lesser General Public License as published by
 *   the Free Software Foundation, either version 3 of the License, or
 *   (at your option) any later version.
 *
 *   The Moddable SDK Runtime is distributed in the hope that it will be useful,
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *   GNU Lesser General Public License for more details.
 *
 *   You should have received a copy of the GNU Lesser General Public License
 *   along with the Moddable SDK Runtime.  If not, see <http://www.gnu.org/licenses/>.
 *
 */


export default class M5PM1 {
	#io;
	constructor(options) {
		this.#io = new options.io({hz: 100_000, address: 0x6E, ...options});
		try {
			this.#io.writeUint8(0x09, 0);
			this.#io.writeUint8(0x0A, 0);
			this.#io.writeUint8(0x06, this.#io.readUint8(0x06) | 0x17);
		}
		catch (e) { this.close(); throw e; }
	}
	close() { this.#io?.close(); this.#io = undefined; }
}
