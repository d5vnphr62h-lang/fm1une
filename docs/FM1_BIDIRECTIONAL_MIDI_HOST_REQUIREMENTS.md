# FM1UNE host requirement — bidirectional MIDI setup

Date: 2026-12-20

Owner testing with the physical FM-1 on stock V16, iPhone MIDI Connect, and the webplayer confirmed bidirectional MIDI/audio triggering after MIDI OUT was enabled and routed to the FM-1. With MIDI OUT disabled, the setup appeared one-way. The physical FM-1 keys then triggered both FM-1 and webplayer audio; webplayer on-screen keys also triggered both sound engines. Their audio paths and master controls remain independent.

Requirements:
- Model MIDI IN and MIDI OUT as independent states and endpoints.
- Warn clearly when input is connected but output is disabled; call this receive-only, not fully connected.
- Display and verify the selected physical FM-1 output endpoint.
- Revalidate IN and OUT separately after reconnect/port changes.
- Add bidirectional diagnostic coverage without undocumented SysEx or firmware commands.
- Do not infer stock V16 encoder/button/preset transmission from successful note exchange. Capture raw messages before defining mappings.
- Keep M55-specific panel and StateSync assignments out of FM1UNE unless independently audited and profile-gated.

Acceptance: test inbound and outbound note traffic independently; verify no feedback echo; verify reconnect and transport loss behavior; keep the 27 piano keys as musical input. The iPhone result applies to MIDI Connect's embedded host/browser, not ordinary iOS Safari/Chrome Web MIDI.