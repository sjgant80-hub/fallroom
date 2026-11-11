# Fallroom

**Live:** https://sjgant80-hub.github.io/fallroom/

A serverless, end-to-end encrypted peer-to-peer war-room for a private build cell. No server, no accounts, no telemetry, no build step — one HTML file that runs entirely in your browser.

## The sovereign way it connects

Two jobs, kept separate:

1. **Signaling** — you hand-carry one blob (invite → reply) to each other over a channel you already trust (Signal, in person). No signaling server exists.
2. **Connectivity** — a **STUN** server is asked once for your public address, which drops into that blob so a peer on another network can reach you **directly, peer-to-peer**. STUN never relays a message; it's a one-shot address lookup and then it's out of the loop. No TURN relay, no backend, no overlay.

> The blob carries your **public IP** — send it over Signal, not a public chat. It does **not** carry your room key or any message (those come from the shared passphrase and never leave your device), so whoever carries the blob still can't read the room.

## What protects a message

- **Ed25519** identity, generated in-memory, never leaves the device (ECDSA P-256 fallback).
- **PBKDF2 → AES-256-GCM** room key derived from a shared passphrase; a 3-word fingerprint lets you confirm out loud that you all derived the same key.
- **Signed + sealed** envelopes — every message is signed, and a small **WebAssembly proof-of-work seal** binds it to the room as an anti-spam toll.
- **DTLS-SRTP** transport underneath (WebRTC's own encryption).
- **Ephemeral** — nothing is stored; **Panic wipe** zeroizes keys and reloads.

## The fourth pillar — behavioral entropy

Identity, authorization and audit all still pass the moment a key is stolen. Fallroom adds a fourth check: **"are you behaving like yourself?"** It measures each person's keystroke-timing and message-cadence entropy, builds their baseline online (no training), and **flags** a message whose rhythm diverges from theirs — even when the Ed25519 signature, room key and proof-of-work seal are all valid. It also catches a scripted bot (too-regular timing) and a pasted/replayed message. It flags to the humans; it never blocks a cryptographically valid message.

This implements **Behavioral Entropy Signatures** from *"GEP-Based Security: Behavioral Entropy Signatures for Cybersecurity and DevOps"* — **Gary W. Floyd, Lumiea Systems Research Division · ThunderStruck Service LLC**. Fallroom measures only the behavioural domain a browser can see (keystroke + cadence), not the network or authorization domains in the paper; the signature is bound into each message's own signature so no relay can forge it.

Open the page and hit **Run self-test** to watch the whole signature + BES path verify itself in front of you.

## What is tested, and how

- **The kernel.** Fallroom's own checks (the room's three words, the proof-of-work seed, the exact text each signature
  covers, and the behavioural check) are the KERNEL block of `index.html`. `node build.mjs` copies it byte for byte into
  `kernel.mjs`; CI fails if they differ, so the page runs the tested code.
- **Tests and the mutation gate.** `kernel.test.mjs` pins every rule at its edge. witness v0.6 changed the kernel
  24 times, one operator at a time, and the tests caught all 24: `receipts/witness.json` (kernel SHA-256
  `7a1cc57f725be89f…`). Every exported function is fuzzed and never throws.
- **The cost case** (`roomcase.mjs`) has its own tests and gate, from sourced figures only: the UK median wage (ONS) and
  a team-chat seat price read from the vendor's UK pricing page (`data/seat.json`, with the date it was read).
- **No network call.** The explainer's figures are embedded in the page at build time, so the privacy tripwire stays at 0.

## Limits, plainly

- The room is only as private as its passphrase: everyone you connect receives the encrypted messages, even with the
  wrong passphrase, and can try guesses offline (each guess costs 310,000 rounds of PBKDF2). Use four or more random words.
- Links are made by hand, one invite and one reply each; messages are passed along the links, so a chain reaches
  everyone. A dropped connection does not reconnect by itself.
- A signature proves which tab sent a message, not who is at the keyboard.
- The behavioural summary is measured by the sender's own browser: it catches a stolen key used on this page as it is,
  not someone who also changes the page to send a fake summary. Messages under 8 keystrokes are not scored, and each
  person's first 4 scored messages build their baseline, whoever types them.
- Live only, a handful of people, nothing kept (no history, search or files). No independent security audit has been done.

## Use it

Save `index.html`, open it (works off disk in Chrome/Edge, or from this link). Everyone: same **room name + passphrase** → *Derive room key* → confirm the three gold words match → trade the connect-blob over Signal → linked. It relays, so a chain of connections still delivers to everyone.

Part of the **FallForge** estate — p2p relay after `meshos`, signing after `sovereign-demo`, the proof-of-work toll after `the-toll`. Built on Konomi by Thomas Frumkin.

<sub>This is a private tool; it ships `noindex` and asks not to be crawled.</sub>
