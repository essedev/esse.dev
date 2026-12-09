---
slug: "pendant"
title: "pendant"
excerpt: "An iOS app for the Omi pendant that sends what it hears to my own server, Nexus, instead of the Omi cloud."
previously:
  - name: "pendant DIY"
    year: 2026
    note: "An Omi clone on ESP32-S3 designed from scratch, recording to a microSD card without a phone and offloading over Wi-Fi at home. It stayed on paper, with a parts list and wiring: I archived it when I saw that the Omi could send its audio to a server of mine."
now: "It is on my phone and the audio reaches Nexus; the full test on the pendant is still missing."
---

I wanted the day's conversations to end up in [Nexus](/en/projects/nexus), transcribed and linked to everything else. The Omi pendant is a good microphone to wear, but its app sends everything to Omi's cloud. pendant replaces it: it talks to the pendant over Bluetooth, decodes the audio on the phone and sends it over a WebSocket to a server I choose, which keeps it and transcribes it. I need the Omi app only to update the firmware.

It comes after [Watch OS](/en/projects/watch-os): instead of a watch you hold down to speak, a microphone that listens to the day when I ask it to.

## How it works

- It records only on request: every connection starts paused, a double tap on the pendant opens and closes a conversation, a single tap marks a moment.
- Pause, resume and bookmarks also from the Action button, Control Center, the lock screen and a Live Activity in the Dynamic Island.
- Each copy of the audio is deleted only once the next one holds it: the pendant's memory once the bytes are on the phone, the phone's once the server has them. Without a network the audio waits in a queue.
- What the pendant records away from the phone is downloaded when it comes back and sent to the server; what it recorded while paused is deleted.
- Transcripts come back from the server and are read on the phone, with the speakers, the bookmarks in place and a search.

The protocol with the server is documented on its own, so a server other than Nexus can speak it too. To try the app without wearing anything there is a simulated pendant, with fake scenarios, audio and radio bytes, that runs the whole path up to the server.

It is written in Swift 6 and SwiftUI, on iOS 26, with the logic in a separate package covered by tests. The interface is in English and Italian. It is open source under the MIT license.

## Where it stands

Since November 27 it has been on my phone and the audio reaches Nexus. The full test on the pendant is still missing, and how long it holds up in the background for hours is still to be measured. After two weeks of use I choose whether to keep the Omi or move to another microphone, rewriting only the connection.
