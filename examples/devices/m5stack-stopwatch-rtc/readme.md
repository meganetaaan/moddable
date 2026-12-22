# StopWatch RTC wake test

**Not built or flashed yet.** Host mocks do not establish physical wake reliability.

No automatic sleep occurs at boot, after an alarm, or after restart.

- Boot logs RTC UTC milliseconds, PM1 wake-source flags and the existing alarm flag before acknowledging/disabling the old alarm.
- Blue: idle. If RTC is invalid, A refuses to set an alarm. This sample never sets the calendar from a build timestamp.
- A: schedule an alarm two minutes from valid RTC time, rounded up to a minute. Green means register readback passed.
- Leave awake to observe the alarm: polling records AF and whether shared PM1 GPIO0 is low, acknowledges it, and displays purple.
- B: require battery-only power, at least 30 seconds remaining, verified RTC alarm bytes, verified PM1 GPIO0 falling-edge wake, and an inactive shared line. Orange precedes one shutdown request.
- USB/external power, active shared IRQ, invalid clock or stale alarm blocks B. A physical B press is required again after a rejected request.
- After committing, the test never retries the shutdown command and closes its handles. It retains the hardware alarm even if the command result is uncertain. Reset manually for another test.

The sample creates no audio, IMU or touch objects. It closes its button handles, poll timer, Poco renderer and RTC. It uses the target's existing global PM1 object to avoid duplicate I2C ownership, closes it after the final transaction, and leaves the global expander/screen owned by platform setup alone.

Observe the actual power transition and restart externally; a returned I2C command is not success evidence. Serial trace is unavailable when the USB cable is disconnected, so record wake-source/RTC state after reconnection. On the first awake-only test, USB may remain attached and B will intentionally refuse power-off.

Host-only check: `node examples/devices/m5stack-stopwatch-rtc/test.mjs`.

## Explicit host-time confirmation

Use a debug build and serial2xsbug. Its initial command 9 copies the host UTC clock
at whole-second resolution into the ESP system clock, not the external RX8130.
After the sample has initialized, break in an available timer/button callback with
xsbug-log. Generate a fresh command with `host-time-command.ps1` and execute its
`eval` line within five seconds. Resume and press A within 60 seconds. The hook
compares that fresh host timestamp with `Date.now()`; A sets and reads back only an
invalid RTC before arming. An already valid RTC is never overwritten. USB/DC input
(power source 0) is required for both confirmation and setting. Missing, stale,
out-of-range or mismatching evidence is rejected, without setting the RTC.

The host script prints a command only and never opens a port. Debugger evaluation
requires a paused frame. This workflow has host mocks but has not been exercised
on COM18. Timing precision is the debugger's sub-second truncation plus transport
delay, not an NTP accuracy claim. Record the confirmation delta and RTC readback.

## Restricted Windows debugger harness

`rtc-debug.py` replaces only the time/debug commands needed by this sample. It does not install, erase, flash, or change preferences. Reset is only available through the explicit `--reset` flag. Running it without `--connect` does not open any port. Connection is fixed to COM18 and requires explicit hardware release. Without `--reset`, DTR/RTS are requested inactive before open, but USB serial drivers may still cause a reset; do not use a resulting boot as wake evidence.

After debug firmware is manually flashed at the verified board-specific address, run `python rtc-debug.py --connect` on Windows with pyserial and WSL available. Wait for the machine tag. If startup is paused, `go` lets initialization finish. Then `step`, wait for a reported frame, `sync`, and require the application's host-confirmed trace (a sent request is not success). `go` resumes the app; press A within 60 seconds to initialize an invalid RTC and arm the alarm. A valid RTC is never overwritten. `status` shows the current tag/frame. `quit` only closes the port, so resume with `go` first if needed. No automatic shutdown or button emulation is included.

The harness uses official `xsc` in the same WSL SDK to compile the fixed confirmation expression using `-p -d -eval -e`; raw JS is not a supported eval wire payload. Compilation older than 3 seconds is rejected before sending. UTC host seconds are sent by command 9 and the independently captured host milliseconds are used by the app's ±5 second confirmation guard. The offline packet test checks the documented byte sequence and fragmented frame parsing; this does not verify physical transport or debugger operation on hardware.

For startup that requires the monitor's reset sequence, the operator can explicitly run `python rtc-debug.py --connect --reset --auto-start`. `--reset` opens with DTR/RTS asserted, deasserts DTR, holds RTS asserted for 100 ms, then deasserts RTS. It happens only on the first connection. `--auto-start` responds to each complete login with current host time and `go`, matching the time-before-debugger-start order in serial2xsbug and xsbug. This only sets the system clock; it neither confirms freshness nor writes the RTC. The usual `step`/`sync`/`go` and physical A sequence remains necessary. USB disconnect triggers at most three COM18-only reopen attempts, one second apart, without repeating reset. Login handling precedes trace printing and consumes tags in wire order so a following disconnect cannot suppress the login response. Offline tests verify login-before-close ordering, not USB behavior.

### PM1 power-source bitmap correction

`powerSource` is a bitmap: VIN=1, VINOUT=2, VBAT node=4. Multiple rails can be present, so USB plus VBAT is 5. Host-time confirmation requires VIN bit 0; battery-only shutdown requires exactly 4, rejecting every external-rail combination. VBAT node validity alone does not prove physical battery presence. The earlier standalone M5PM1 enum incorrectly treated bit indices as exclusive values; do not use its 0/1/2 enum interpretation. The corrected upstream definition is [M5Unified M5PM1_Class.hpp](https://github.com/m5stack/M5Unified/blob/96576a14247ddc935149145aa6b51943464120f1/src/utility/power/M5PM1_Class.hpp#L65-L105).

### USB-only awake alarm without a physical A press

The diagnostic `rtcTest.syncAndArm(hostUTC)` first performs the same fresh-host and VIN checks, initializes only an invalid RTC, then uses the same alarm setup/readback path as A. It returns the configured deadline or throws on failure. It never requests shutdown, changes PM1 wake configuration, or emulates B. An already armed test rejects a second request.

In the harness, `step` followed by `arm` compiles this fixed hook with the current host timestamp. Require `HOST UTC confirmed` and `ARMED` in the trace, then `go` to resume awake polling. The alarm observation must report `AWAKE ALARM flag=1 PM1_GPIO0_LOW=true`; merely sending the command is not success.

The harness writes all received serial bytes to a new timestamped file beside the Windows script (or a new path supplied with `--log`). Existing log files are never overwritten. `--quiet-samples` suppresses lines containing instrumentation samples on the console only; the raw log retains them. No serial port or log is opened without `--connect`.

### Battery wake acceptance with release firmware

A release build needs no debugger to run. With a previously verified valid RTC, press A while USB is attached, confirm green, unplug USB, then press B. The app rechecks VBAT-only power, inactive IRQ and the armed alarm before requesting power-off once. Observe whether the device actually powers off and independently returns within the rounded 2–3 minute alarm interval. On boot, purple means the RTC alarm flag was present before the app acknowledged it; ordinary boots remain blue. Boot logs preserve the original PM1 wake bitmap and RTC alarm status. Purple alone is not proof of the wake cause: combine it with the observed power transition, elapsed time and recorded wake status. Check the display before reconnecting USB, since reconnection or opening serial may reset the board. No automatic rearming or sleep loop occurs.
