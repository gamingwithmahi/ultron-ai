# ULTRON OS & Device Control Foundation

This milestone introduces a policy and audit boundary, not unrestricted operating-system access.

## Current behavior
- Capability catalogue covers host telemetry, app launch, volume/brightness, file operations, shell/process operations, GUI interaction, camera/microphone/location, remote devices, actuators, and power controls.
- Every request is policy-evaluated and remains a proposal; no shell, process, GUI, sensor, network, or hardware adapter is connected by this server.
- Unknown actions are denied. File deletion, shell execution, process termination, GUI interaction, power-off, remote control, and actuators require review.
- Money transfer and real-money trading remain hard blocked.
- Emergency Stop suspends all device-control proposals except read-only telemetry.
- Request targets and scalar arguments are bounded and sanitized. Arbitrary command strings are never accepted or executed.
- Authenticated, CSRF-protected state changes are recorded in the existing audit trail.

## Platform boundary
The hosted Render service cannot directly inspect or control the operator's Android phone or Windows PC. A separately installed local companion agent is required for device telemetry, sensors, OS settings, GUI automation, USB/Bluetooth/MQTT and actuators. Such an agent must use explicit pairing, least-privilege permissions, visible sensor indicators, signed requests, replay protection, and a hardware-level fail-safe. Web browsers and hosted servers cannot bypass Android/Windows permission prompts.

## Not enabled
No actual shell execution, app launch, process kill, file mutation/deletion, camera/microphone/GPS capture, remote device control, smart-home action, actuator movement, power-off, money transfer, or real trading is enabled. Approval records do not unlock execution.
