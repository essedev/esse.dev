---
slug: "darwin-chess"
title: "darwin-chess"
excerpt: "Un agente LLM da pochi centesimi scrive un motore di scacchi in Rust partendo da un progetto vuoto e lo fa evolvere da solo: una modifica resta solo se batte la versione precedente in partite vere."
why: "L'agente controlla tutto il motore e non ha nessun accesso all'ambiente che lo verifica: non può vederlo né toccarlo. Anche il controllo delle mosse legali usa posizioni casuali, perché i conteggi di quelle standard sono noti e si potrebbero scrivere a mano."
now: "In pausa dal 17 dicembre, dopo 42 generazioni: con il calcolo che ho in casa il motore non migliora più, e il suo ultimo campione continua a giocare su Lichess."
---

Volevo vedere fin dove arriva un agente economico lasciato da solo, a patto che non possa barare sulla misura. Gli scacchi sono l'ambiente ideale: il verdetto è una partita, costa poco e nessuno lo può discutere. Così ho dato a Claude Haiku un progetto Rust vuoto e una regola sola: una modifica sopravvive se batte la versione precedente.

## Come funziona

- Il motore è dell'agente: lo scrive, lo cambia e propone le modifiche. Ogni proposta accettata è una generazione, e ogni generazione è un commit.
- L'ambiente di verifica sta fuori dalla sua portata. Una proposta deve compilare, generare le mosse giuste su posizioni casuali, reggere qualche partita di prova e poi vincere un match contro il campione in carica, chiuso da un test statistico e non a occhio. Ogni motore gioca nel suo container, senza rete.
- Ogni nuovo campione affronta Stockfish a forza limitata su una scala di livelli. Ne esce un Elo con il suo margine di errore.
- Ogni sessione parte da un contesto nuovo: quello che l'agente sa sta nella storia del codice, nel registro degli esperimenti e nei suoi appunti. Ogni tanto rilegge tutto e riscrive la propria strategia.
- Su Lichess un bot gioca con il campione in carica, quando Lichess glielo lascia fare. Lì non si giudica niente: le sconfitte tornano all'agente come lezioni, analizzate da Stockfish.

## Com'è andata

In 22 giorni, dal 25 novembre al 17 dicembre, l'agente ha portato il motore da un progetto vuoto alla generazione 42. Tutta la storia resta su [darwin.esse.dev](https://darwin.esse.dev), con le partite, il ragionamento dell'agente e la spesa.

- L'Elo contro Stockfish a forza limitata è salito da circa 1.100, alla prima generazione misurata, a 2.756 ± 53. Su Lichess, contro altri bot, l'ultimo campione gioca intorno ai 2.200: le due scale non si confrontano, perché Stockfish a forza limitata sbaglia apposta.
- L'arbitro ha giudicato 93 modifiche e ne ha promosse 43. Molte altre sessioni si sono chiuse senza consegnare niente: dal 3 dicembre l'agente lavora su più giorni, su un banco che resta da una sessione all'altra.
- Le 500 sessioni sono costate 5,47 $ in tutto, circa un centesimo l'una. A fare la coda era la CPU che gioca le partite, non il modello.
- Nei primi giorni l'agente ha applicato le tecniche dei manuali più o meno nell'ordine in cui le conosce: in una notte sette generazioni, da 1.488 a 2.112 Elo. Prima, per quattro generazioni, aveva solo ritoccato la valutazione: doveva rileggere la propria storia ogni dieci tentativi e non l'aveva mai fatto, per un bug mio.
- I passi più grandi della seconda metà sono venuti da una valutazione che l'agente ha addestrato invece di scriverla: una piccola rete sopra la sua valutazione scritta a mano (+63 Elo), poi la stessa rete su etichette prese da una ricerca più profonda (+82). Era il piano fin dall'inizio: la conoscenza scacchistica doveva arrivare da una rete addestrata sulle partite del motore, non dalla memoria del modello.

Un limite va detto: buona parte della salita è l'agente che applica tecniche note sotto una verifica che non può piegare, non una scoperta.

## Perché è in pausa

Dopo il 13 dicembre nessuna modifica ha più battuto il campione. Le idee rimaste valevano da 2 a 5 punti, e con le partite che il server gioca in un giorno l'arbitro distingue con sicurezza solo guadagni da 10 in su. L'agente ci era arrivato da solo: nei suoi appunti aveva scritto che il collo di bottiglia era la misura. Per andare avanti servirebbe molto più calcolo, e non volevo dargliene di più: il 17 dicembre l'ho messo in pausa. Il suo ultimo motore, gen-42, continua a giocare su Lichess, e ogni partita ha ancora la sua analisi e il suo commento.

È il modo in cui lavoro con gli agenti tutti i giorni, portato all'estremo: li lascio andare veloci e metto la verifica dove non possono piegarla. Qui la verifica è una partita. Nel lavoro vero sono test, controlli e misure, e vanno costruiti prima: è [misurare invece di fidarsi](/it/metodo/misurare).

Gira su un MacBook Air M4 senza ventola, in casa. Il codice è open source con licenza MIT.
