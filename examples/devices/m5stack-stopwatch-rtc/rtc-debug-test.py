import importlib.util
import pathlib
import struct
spec = importlib.util.spec_from_file_location('rtc_debug', pathlib.Path(__file__).with_name('rtc-debug.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
packet = m.time_packet(0x1234ABCD, 0x12345678)
assert packet == b'\r\n<?xs#1234ABCD?>' + bytes.fromhex('000F090000123456780000000000000000')
assert m.xml_packet(0x1234ABCD, 'go') == b'\r\n<?xs.1234ABCD?>\r\n<go/>\r\n'
s=m.State()
s.feed(b'<?xs.1234')
assert s.machine is None
s.feed(b'ABCD?>\r\n<xsbug><frames><frame value="@1234"/></frames><break/></xsbug>\r\n')
assert s.machine == 0x1234ABCD and s.frame == '@1234'
s.feed(b'<?xs-1234ABCD?>\r\n')
assert s.machine is None and s.frame is None
print('Protocol packet and incremental frame tests passed; no serial access.')

events=[]
s=m.State()
s.feed(b'<?xs.3FCEDA4C?>\r\n<xsbug><login flags="e"/></xsbug>\r\n<?xs-3FCEDA4C?>\r\n', events.append)
assert events == [0x3FCEDA4C] and s.machine is None
print('Login callback precedes close tag: passed.')
