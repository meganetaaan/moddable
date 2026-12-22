# StopWatch Button B / Piu startup diagnosis

## Observation

Parent observed the Piu Sound volume comparison print `A ready`, then fail to return from `new device.peripheral.button.B()`. No caught JS error or reset was observed in that attempt. Previous Poco sample with both buttons worked. This is not yet a diagnosed GPIO conflict.

## Source audit

- Provider B uses the same ECMA-419 Button wrapper as A, GPIO1, Input, activeLow. A uses GPIO2.
- Display uses GPIO39–46 and touch interrupt is GPIO13. No renderer reservation of GPIO1 was found.
- Digital's pin reservation conflict throws `in use`; ordinary allocation failure throws `no memory`. Neither normally silently waits.
- Native constructor configures GPIO then inserts its record into the shared interrupt list and registers/enables the GPIO ISR. SDK registration and shared-list insertion use critical sections. Instrument those stages if raw interrupt construction also stalls.
- Piu `setup/piu.js` reads `mc/config.touchCount`, not the Application constructor's `touchCount`. The old sample's Application `touchCount: 0` therefore did not disable creation of the touch driver/IRQ13. This creates a meaningful baseline difference, but is not proof of the cause.

## Separate diagnostic

`examples/devices/m5stack-stopwatch-button-probe` never starts audio. Its manifest defaults to Button B before Application and sets `config.touchCount: 0` explicitly.

Compile-time manifest config choices:

- `buttonProbeMode`: `button` (provider B), `poll` (raw GPIO1 with no interrupt, 50ms polling), or `interrupt` (raw GPIO1 rising/falling callback).
- `buttonProbeBeforePiu`: true or false.
- `touchCount`: baseline 0; test 1 only as a controlled follow-up.

Change one factor at a time. The before-Piu condition means before Application construction; Piu setup still creates the Screen before main. Keep that limitation when interpreting results. Start with poll, then interrupt, then Button; compare before/after Application with touch disabled before reintroducing touch.

Prepared only. No hardware execution or deployment by this worker. Do not infer a fix from source inspection alone.
