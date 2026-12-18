# Toto Bar

Applicazione locale per preparare le schedine e gestire partecipanti e classifica.

## Avvio

Tieni `TotoBar.exe`, `index.html` e `partecipanti.html` nella stessa cartella e avvia l'eseguibile. All'avvio il programma cerca online le ultime versioni delle due pagine da questo repository e le aggiorna nella cartella dell'app. Se non c'è connessione, usa i file già presenti.

Per pubblicare un aggiornamento dell'app, modifica i file `index.html` e/o `partecipanti.html` e invia un commit sul branch `main`. Le installazioni che usano il launcher con aggiornamento integrato scaricheranno le nuove pagine al successivo avvio.

### Prima installazione esistente

Le copie del launcher distribuite prima dell'introduzione dell'aggiornamento automatico non contengono il codice che controlla GitHub. Per attivarlo una volta, sostituisci il vecchio `TotoBar.exe` con quello di questa repository. Dopo questo passaggio, le pagine si aggiornano a ogni avvio.

## Sviluppo

`AvviaTotoBar.cs` è il sorgente del launcher Windows. L'eseguibile incluso è compilato per .NET Framework e le pagine sono HTML autonomo.
