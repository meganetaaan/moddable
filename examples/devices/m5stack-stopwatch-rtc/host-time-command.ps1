# Generate an xsbug-log eval command only. This script does not open a COM port.
$utc = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
Write-Output "eval globalThis.rtcTest.confirmHostTime($utc)"
