# StopWatch BLE smartphone client

No dependencies, external assets, analytics, persistence or automatic permission prompts. The user presses 接続する to select **StopWatch Demo**. Color writes are exactly three RGB bytes; state reads/notifications require version 1 and seven bytes. Button counts and sequence wrap at 255. The displayed counts are device counters, not a guaranteed delivery count.

## Existing implementation inspected

`C:\Users\sskw\src\github.com\stack-chan\stack-chan\web\src\services\preferences\ble-preference-client.ts` uses a device chooser, GATT discovery, notifications and explicit listener cleanup. This client retains that lifecycle pattern but uses the assigned StopWatch service, exact name filter plus optional service permission, session-scoped listeners, rejection of concurrent GATT operations and cancellation checks after each await. No Stack-chan UART preference protocol is used.

## Local delivery

Use modern Android Chrome in a secure context (HTTPS or localhost). A plain `http://PC-LAN-IP:8080` page is not sufficient. iOS browsers are not the intended test platform.

Preferred non-public option: serve this directory bound to the PC loopback interface, then use an **already authorized** Android USB-debugging connection and Chrome DevTools USB port forwarding to expose it as `http://localhost:8080` on the phone. For example, an operator can run `python -m http.server 8080 --bind 127.0.0.1 --directory <this-directory>`, then configure port 8080 → localhost:8080 in `chrome://inspect/#devices`. This requires the phone user's debugging consent if not already granted; no USB debugging, firewall settings or certificates have been changed here.

Alternative: an existing private HTTPS host whose certificate the phone already trusts, with access restricted appropriately. Do not deploy publicly or install a new CA merely to test this page. There is no service worker; close the page and stop the local server afterward.

Sources: [Chrome Web Bluetooth requirements](https://developer.chrome.com/docs/capabilities/bluetooth), [Chrome USB port forwarding](https://developer.chrome.com/docs/devtools/remote-debugging/local-server).

## Verification

Run `node test.mjs`. Mocks cover exact payload parsing, color write, stale notifications after disconnect, disconnect during discovery, duplicate operations, failed notification setup and listener cleanup. They do not establish physical Bluetooth interoperability.

Manual acceptance:
1. Page load must not open a permission chooser. Unsupported/insecure context disables connect.
2. Tap connect, choose StopWatch Demo. Initial RGB and A/B counts appear.
3. Tap each preset; watch hardware color and returned RGB agree.
4. Press physical A and B; notification counts change without pressing 状態を読む.
5. Read state and compare. Check wrap semantics if exercised.
6. Cancel chooser, disconnect during connection, power off device, reconnect, and rapidly tap actions. No stale state update or duplicated notification handlers should occur.
7. Disconnect/leave page and confirm controls disable; last state remains explicitly labeled as historical.

Only this web directory was changed. No server started, publishing performed, phone permission requested or device accessed.
