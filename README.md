# Toto Bar

Applicazione Windows locale per generare e stampare schedine e gestire la pagina partecipanti.

> **Preview:** questa versione non è pronta per la gestione operativa del bar. Da una foto viene letto solo il numero della schedina; i 14 esiti e il risultato esatto del bonus devono essere inseriti o verificati manualmente. Il flusso è stato simulato su PC, ma non è stato provato con la fotocamera di un telefono reale né con schedine reali. Usare solo con dati di prova finché queste verifiche non saranno completate.

## Installazione su Windows

1. Scarica `TotoBar-Setup-1.0.0-preview.1.zip` dalla sezione Releases ed estrai tutti i file in una cartella.
2. Fai doppio clic su `Installa-TotoBar.bat` e conferma l'eventuale avviso di Windows. Non serve avviare come amministratore.
3. Avvia `Toto Bar` dal menu Start. Al primo avvio, consenti l'accesso alla rete privata se Windows Firewall lo chiede.
4. Tieni aperta la finestra dell'applicazione. PC e telefono devono essere collegati alla stessa rete Wi-Fi.

L'installazione copia l'app in `%LOCALAPPDATA%\Programs\TotoBar` e crea un collegamento nel menu Start. Non installa componenti di sistema. Per rimuoverla, elimina la cartella dell'app e il collegamento dal menu Start; prima salva eventuali file `schedina-state.json` e `tickets-state.json` presenti nella cartella.

## Avvio manuale

Tieni nella stessa cartella `TotoBar.exe`, `index.html`, `partecipanti.html` e `qrcodegen.js`, poi avvia `TotoBar.exe`. Il programma avvia un piccolo server sulla porta TCP 8765 e apre la pagina all'indirizzo LAN del PC. Lascia aperta la finestra del programma durante l'uso. Telefono e PC devono essere sulla stessa rete Wi-Fi. Se Windows chiede di consentire l'app sulla rete privata, autorizzala.

Il server non richiede una prenotazione URL o privilegi amministrativi. Se la porta 8765 è già occupata, l'app mostra un errore invece di aprire una pagina non funzionante.

## Stato delle schedine

La selezione delle 14 partite viene salvata in `schedina-state.json` nella cartella dell'app e riutilizzata dalla pagina partecipanti. Il QR viene generato localmente con `qrcodegen.js`. Le schedine confermate, compresi i 14 esiti e la partita bonus con il risultato esatto, vengono salvate in `tickets-state.json` dal server locale e ricaricate su PC e telefono. Un numero non presente nella lista viene creato come partecipante provvisorio: la barista può assegnargli un nome nella revisione.

L'app contiene ancora partecipanti e punteggi dimostrativi. Prima dell'uso operativo bisogna sostituirli con i dati reali del bar e stabilire come archiviare le giornate.

## Riconoscimento da foto

Nel browser, Tesseract ha letto correttamente i numeri 007, 012 e 003 su tre immagini sintetiche. Tesseract.js viene caricato da jsDelivr, quindi serve Internet per la lettura del numero. Non interpreta i segni a penna: i 14 esiti, la partita bonus e il punteggio preciso vanno controllati e inseriti nella revisione. Il pulsante di invio/conferma resta disabilitato finché i dati obbligatori sono incompleti. Il PC mostra la schedina ricevuta e aggiorna i dati solo dopo l'ok della barista.

Le immagini campione e il rapporto sono in `test-campioni/`. Il passaggio QR, browser PC, browser telefono, revisione, conferma e ricaricamento è stato simulato con due profili Chrome sulla stessa rete locale. La fotocamera del telefono e foto reali non sono ancora state provate.

## Prove ripetibili

Il test server prova HTTP, salvataggio/lettura delle 14 partite e passaggio WebSocket nei due sensi:

```powershell
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:exe /main:TotoBarIntegrationProbe /out:TotoBar.IntegrationProbe.exe /reference:System.dll /reference:System.Core.dll /reference:System.Windows.Forms.dll AvviaTotoBar.cs TotoBar.IntegrationProbe.cs
.\TotoBar.IntegrationProbe.exe
```

Il generatore dei campioni richiede `System.Drawing` di .NET Framework:

```powershell
& $csc /nologo /target:exe /out:TotoBar.GenerateSamples.exe /reference:System.dll /reference:System.Drawing.dll TotoBar.GenerateSamples.cs
.\TotoBar.GenerateSamples.exe
```
