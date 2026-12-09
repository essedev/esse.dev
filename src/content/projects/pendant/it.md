---
slug: "pendant"
title: "pendant"
excerpt: "Un'app iOS per il ciondolo Omi che manda quello che sente al mio server, Nexus, invece che al cloud di Omi."
previously:
  - name: "pendant DIY"
    year: 2026
    note: "Un clone di Omi su ESP32-S3 progettato da zero, con registrazione su microSD senza telefono e scarico via Wi-Fi a casa. È rimasto sulla carta, con distinta dei pezzi e cablaggio: l'ho archiviato quando ho visto che l'Omi poteva mandare l'audio a un server mio."
now: "È sul mio telefono e l'audio arriva su Nexus; manca la prova completa sul ciondolo."
---

Volevo che le conversazioni della giornata finissero in [Nexus](/it/progetti/nexus), trascritte e collegate al resto. Il ciondolo Omi è un buon microfono da indossare, ma la sua app manda tutto nel cloud di Omi. pendant la sostituisce: parla col ciondolo in Bluetooth, decodifica l'audio sul telefono e lo manda in WebSocket a un server scelto da me, che lo conserva e lo trascrive. L'app di Omi mi serve solo per aggiornare il firmware.

Viene dopo [Watch OS](/it/progetti/watch-os): invece di un orologio da tenere premuto per parlare, un microfono che ascolta la giornata quando glielo chiedo.

## Come funziona

- Registra solo su richiesta: ogni connessione parte in pausa, un doppio tocco sul ciondolo apre e chiude una conversazione, un tocco singolo segna un momento.
- Pausa, ripresa e segnalibri anche dal tasto Azione, dal Centro di Controllo, dalla schermata di blocco e da una Live Activity nella Dynamic Island.
- Ogni copia dell'audio si cancella solo quando la successiva l'ha presa: la memoria del ciondolo quando i byte sono sul telefono, il telefono quando li ha il server. Senza rete l'audio aspetta in coda.
- Quello che il ciondolo registra lontano dal telefono viene scaricato al ritorno e mandato al server; quello registrato in pausa viene cancellato.
- Le trascrizioni tornano dal server e si leggono sul telefono, con chi parla, i segnalibri al loro posto e una ricerca.

Il protocollo col server è documentato a parte, così anche un server diverso da Nexus può parlarlo. Per provare l'app senza indossare niente c'è un ciondolo simulato, con scenari, audio e byte radio finti, che fa girare tutto il percorso fino al server.

È in Swift 6 e SwiftUI, su iOS 26, con la logica in un package a parte coperto dai test. L'interfaccia è in inglese e in italiano. È open source con licenza MIT.

## A che punto è

Dal 27 novembre è sul mio telefono e l'audio arriva su Nexus. Manca la prova completa sul ciondolo, e c'è da misurare quanto regge in background per ore. Dopo due settimane d'uso scelgo se tenere l'Omi o passare a un altro microfono, riscrivendo solo la connessione.
