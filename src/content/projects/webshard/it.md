---
slug: "webshard"
title: "webshard"
excerpt: "Artifact self-hosted per qualunque HTML: pubblico una pagina dal terminale, chi ha il link la commenta sul punto esatto, e un agente legge i commenti e pubblica la versione dopo."
now: "Da dicembre ci sono le proposte, le board e un server MCP: Claude ci lavora anche da claude.ai, senza terminale."
---

Con i coding agent un mock, un prototipo o un documento è sempre più spesso un file HTML. Farlo vedere a qualcuno però voleva dire un deploy per ogni mock, un progetto di hosting per ogni cliente o un account per chi lo apre. webshard è un Worker Cloudflare con una piccola CLI: `shard push pagina.html` carica la pagina e copia il link, e lo stesso comando sullo stesso file aggiorna quel link mentre gli altri lo stanno guardando.

## Come funziona

- Ogni pagina vive a `/<id>/`, con un id casuale di 128 bit: il link è l'unico segreto. Non c'è un indice, i motori di ricerca restano fuori, e un id sbagliato, una pagina rimossa o una scaduta rispondono tutti con lo stesso 404.
- Un file HTML si porta dietro quello che usa (immagini, CSS, font) dal suo repo, così i link relativi funzionano senza toccarli. Ogni push è una versione nuova, e le precedenti restano raggiungibili.
- I commenti si lasciano sul punto della pagina, come su Figma, senza account: chi apre il link scrive un nome, e un link personale rende quel nome verificato. Ogni thread ha le sue risposte, si risolve e si riapre, e tiene la sua storia.
- Ogni pagina gira in un iframe su un host suo, così il suo JavaScript non arriva alle chiavi dei commenti né alle altre pagine.
- Il giro lo può fare un agente: `shard comments` dà i thread aperti in Markdown, l'agente li applica, risponde a quelli che lascia fuori e pubblica la versione nuova chiudendo i thread che ha risolto. È scritto come skill, la leggono Claude Code, Codex e gli altri agent.
- Chi è nel team può proporre una versione invece di pubblicarla: la proposta sta sullo stesso link ma la vede solo il team, si confronta con quella attuale e, quando qualcuno la accetta, diventa la versione nuova e chiude i commenti a cui rispondeva. Se intanto è uscita un'altra versione, il server unisce le due modifiche da solo e chiede una mano solo quando toccano le stesse righe.
- Una board mette più pagine una accanto all'altra su un piano che si sposta e si ingrandisce: le schermate di un flusso, le varianti di una proposta, la stessa pagina su telefono e su desktop. La compone un agente con un comando, e ogni riquadro resta commentabile come la pagina da sola.
- Un server MCP dà a Claude gli stessi strumenti della CLI, anche da claude.ai senza terminale: legge i commenti, propone, compone board. Si collega con il mio browser, senza un login in più.

È nato a inizio novembre come mockbox, un posto dove mettere i miei mock dietro un link; il giro di review con colleghi e clienti è arrivato dopo, e con lui il nome. Esistono progetti simili: questo tiene per sé un nome verificato senza account, una versione che dice quali commenti risolve e una dimensione che si legge in un'ora.

Sta tutto in un account Cloudflare: il Worker, R2 per i file, D1 per i commenti, un Durable Object per pagina, che avvisa chi la sta guardando quando arriva una versione nuova, e KV per i collegamenti di Claude. È open source con licenza MIT.
