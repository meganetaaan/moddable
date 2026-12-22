#!/usr/bin/env python3
"""Restricted COM18 RTC debugger. No connection unless --connect is supplied.

Wire sources (same SDK checkout):
 tools/serial2xsbug/serial2xsbug.c: fxSetTime, fxReadNetworkBuffer
 tools/serial2xsbug/serial2xsbug_win.c: fxOpenNetwork machine->tag
 tools/xsbug-log/xsbug-machine.js: doCommand, doEval, compileExpression
Time sync and debugger step/go/eval only. Optional --reset is an explicit
RTS/DTR hardware reset; no flash, erase or installation commands exist.
"""
import argparse
import json
from pathlib import Path
import re
import struct
import subprocess
import sys
import threading
import time
import xml.etree.ElementTree as ET

SDK = "/home/sskw/m5stopwatch-moddable"
TAG = re.compile(rb"<\?xs([.#-])([0-9A-Fa-f]{8})\?>\r\n")


def time_packet(machine, seconds):
    # UTC timezone and DST zero: RTC and the confirmation hook both use UTC.
    return (f"\r\n<?xs#{machine:08X}?>".encode()
            + struct.pack(">HBBBIII", 15, 9, 0, 0, seconds, 0, 0))


def xml_packet(machine, command):
    return f"\r\n<?xs.{machine:08X}?>\r\n<{command}/>\r\n".encode()


def compile_confirmation(timestamp, arm=False):
    method = "syncAndArm" if arm else "confirmHostTime"
    expression = f"globalThis.rtcTest.{method}({timestamp})"
    # Use official compiler, not a homemade bytecode encoder. A unique temporary
    # directory prevents interference with another debugger's expression file.
    code = f"""import pathlib, subprocess, tempfile
with tempfile.TemporaryDirectory(prefix='rtc-eval-') as d:
 p=pathlib.Path(d)/'expr.js'
 p.write_text({expression!r})
 subprocess.run([{SDK + '/build/bin/lin/release/xsc'!r},str(p),'-p','-d','-eval','-e','-o',d,'-r','expr'],check=True,stdout=subprocess.DEVNULL)
 print('XSB:'+ (pathlib.Path(d)/'expr.xsb').read_bytes().hex().upper())
"""
    result = subprocess.run(["wsl", "python3", "-"], input=code, text=True,
                            capture_output=True, timeout=5, check=True)
    match = re.search(r"^XSB:([0-9A-F]+)$", result.stdout, re.M)
    if not match:
        raise RuntimeError("Compiler did not return XSB bytecode")
    return match[1]


class State:
    def __init__(self):
        self.machine = None
        self.frame = None
        self.buffer = b""
        self.lock = threading.RLock()

    def feed(self, data, on_login=None):
        self.buffer += data
        # Consume tags and documents in wire order. A later close tag must not
        # invalidate the machine before its preceding login is handled.
        while self.buffer:
            tag = TAG.search(self.buffer)
            start = self.buffer.find(b"<xsbug>")
            if tag and (start < 0 or tag.start() < start):
                machine = int(tag[2], 16)
                if tag[1] == b"-":
                    self.machine = self.frame = None
                elif tag[1] == b".":
                    if self.machine != machine:
                        self.frame = None
                    self.machine = machine
                self.buffer = self.buffer[tag.end():]
                continue
            if start < 0:
                break
            end = self.buffer.find(b"</xsbug>", start)
            if end < 0:
                break
            end += len(b"</xsbug>")
            document, self.buffer = self.buffer[start:end], self.buffer[end:]
            try:
                root = ET.fromstring(document)
            except ET.ParseError:
                continue
            if root.find("login") is not None and self.machine is not None and on_login:
                on_login(self.machine)
            frames = root.find("frames")
            if frames is not None:
                first = frames.find("frame")
                self.frame = first.get("value") if first is not None else None
                if self.frame and not re.fullmatch(r"@[0-9a-fA-F]+", self.frame):
                    self.frame = None
            if root.find("break") is not None:
                print("\nDebugger stopped; frame:", self.frame, flush=True)
        self.buffer = self.buffer[-262144:]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--connect", action="store_true")
    parser.add_argument("--baud", type=int, default=115200)
    parser.add_argument("--reset", action="store_true", help="Explicit initial monitor-style RTS/DTR reset; never repeated on reconnect")
    parser.add_argument("--auto-start", action="store_true", help="Send host time and go immediately on each login")
    parser.add_argument("--log", default=None, help="Raw received serial bytes; default timestamped file beside this script")
    parser.add_argument("--quiet-samples", action="store_true", help="Hide sample-only lines on console; retain all bytes in log")
    args = parser.parse_args()
    if not args.connect:
        print("Offline only. No serial port opened. Use --connect only after hardware release.")
        return
    import serial
    state = State()
    stopped = threading.Event()
    log_path = Path(args.log) if args.log else Path(__file__).with_name(time.strftime("rtc-serial-%Y%m%d-%H%M%S.log", time.gmtime()))
    raw_log = log_path.open("xb")
    print("Raw serial log:", log_path, flush=True)

    def open_port(reset=False):
        candidate = serial.Serial(port=None, baudrate=args.baud, timeout=0.1, write_timeout=2)
        candidate.dtr = bool(reset)
        candidate.rts = bool(reset)
        candidate.port = "COM18"
        try:
            candidate.open()
            if reset:
                candidate.dtr = False
                candidate.rts = True
                time.sleep(0.1)
                candidate.rts = False
            return candidate
        except Exception:
            candidate.close()
            raise

    try:
        port = open_port(args.reset)
    except Exception:
        raw_log.close()
        raise

    def login(machine):
        if args.auto_start:
            # fxInitializeTarget sends time; xsbug onTitleChanged sends go.
            port.write(time_packet(machine, int(time.time())))
            port.write(xml_packet(machine, "go"))
            port.flush()
            print(f"\nInitial time/go sent to {machine:08X}; RTC remains unchanged.", flush=True)

    def receive():
        nonlocal port
        reconnects = 0
        console_buffer = ""
        while not stopped.is_set():
            try:
                data = port.read(max(1, min(port.in_waiting, 4096)))
                if data:
                    raw_log.write(data)
                    raw_log.flush()
                    with state.lock:
                        state.feed(data, login)
                    text = data.decode('utf-8', errors='replace')
                    if args.quiet_samples:
                        console_buffer += text
                        while "\n" in console_buffer:
                            line, console_buffer = console_buffer.split("\n", 1)
                            if "<samples>" not in line:
                                print(line, flush=True)
                    else:
                        sys.stdout.write(text)
                        sys.stdout.flush()
            except Exception as error:
                print("Serial disconnected:", error, flush=True)
                with state.lock:
                    port.close()
                    state.machine = state.frame = None
                    state.buffer = b""
                # Bounded COM18-only retries. Never repeat the requested reset.
                while not stopped.is_set() and reconnects < 3:
                    reconnects += 1
                    if stopped.wait(1):
                        return
                    try:
                        with state.lock:
                            port = open_port(False)
                        print("Reconnected COM18 without requested reset", flush=True)
                        break
                    except Exception as retry_error:
                        print(f"Reconnect {reconnects}/3 failed: {retry_error}", flush=True)
                else:
                    stopped.set()
                    return

    worker = threading.Thread(target=receive, daemon=True)
    worker.start()
    print(f"COM18 open: explicit reset={args.reset}, automatic login time/go={args.auto_start}. Commands: go, step, sync, arm, status, quit.")
    print("Opening USB serial can still reset some devices. Reconnect is limited to three attempts, without reset.")
    try:
        while not stopped.is_set():
            command = input("rtc> ").strip()
            if command == "quit":
                break
            try:
                with state.lock:
                    if command == "status":
                        print(json.dumps({'machine': state.machine, 'frame': state.frame}))
                        continue
                    if state.machine is None:
                        raise RuntimeError("No machine tag observed; wait for debug firmware output")
                    if command in ("go", "step"):
                        port.write(xml_packet(state.machine, command))
                        state.frame = None
                    elif command in ("sync", "arm"):
                        if state.frame is None:
                            raise RuntimeError("Use step and wait for a reported frame first")
                        host_ms = time.time_ns() // 1000000
                        bytecode = compile_confirmation(host_ms, arm=(command == "arm"))
                        if abs(time.time_ns() // 1000000 - host_ms) > 3000:
                            raise RuntimeError("Compilation took too long; no command sent. Retry sync")
                        port.write(time_packet(state.machine, int(time.time())))
                        port.write(xml_packet(state.machine,
                            f'eval id="{state.frame}" path="{bytecode}" line="0"'))
                        port.flush()
                        print("Request sent, NOT verified. Require HOST UTC confirmed and " + ("ARMED trace; go to resume awake alarm polling. No shutdown requested." if command == "arm" else "go and physical A within 60 seconds."))
                    else:
                        print("Allowed commands: go, step, sync, arm, status, quit")
            except Exception as error:
                print("Command refused/failed:", error)
    finally:
        stopped.set()
        worker.join(timeout=1)
        port.close()
        raw_log.close()
        print("Closed. No automatic resume/reset; if debugger was stopped it remains stopped.")


if __name__ == '__main__':
    main()
