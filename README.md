# Toto Bar

Programma per Windows che gestisce il totocalcio del bar: sceglie le 14 partite reali della settimana, stampa una schedina per ogni giocatore, registra le schedine fotografandole con il telefono e calcola la classifica con i risultati reali.

## Installazione

1. Scarica lo ZIP dell'ultima versione dalla sezione **Releases** di GitHub ed estrai **tutti** i file in una cartella.
2. Fai doppio clic su `Installa-TotoBar.bat`. Non servono permessi da amministratore.
3. Avvia **Toto Bar** dall'icona sul Desktop o dal menu Start. Al primo avvio, se Windows lo chiede, consenti l'accesso alla **rete privata**.

Toto Bar resta acceso con un'icona vicino all'orologio di Windows: doppio clic per aprire la schedina, tasto destro per la classifica, l'indirizzo per il telefono, la cartella dei dati o per uscire. Chiudere la finestra del browser non spegne Toto Bar.

Per aggiornare basta rifare l'installazione con il nuovo ZIP: i dati non vengono toccati.

## Uso della settimana

1. **Giocatori**: inserisci i giocatori con il loro numero (unico) e gli eventuali punti già fatti.
2. **Schedina**: Toto Bar scarica le partite reali della domenica e propone le 14 partite (prima Serie A e Serie B, poi le squadre più note e due partite estere di nicchia; se non bastano, completa con i campionati di riserva). Puoi togliere, aggiungere o inserire a mano una partita. Per le partite inserite a mano puoi indicare facoltativamente il paese di ciascuna squadra: lasciandolo vuoto la partita viene comunque aggiunta, senza bandiera. Per le partite ESPN il paese viene dedotto dal campionato, con eccezioni note per i club gallesi e andorrani. Puoi scegliere se stampare il foglio A4 in verticale o in orizzontale e quante schedine mettere su ogni foglio; le schedine si ridimensionano mantenendo le proporzioni per sfruttare al meglio lo spazio. Ogni schedina riporta numero, nomi e bandiere delle squadre e codice QR.
3. **Classifica**: premi “Collega il telefono” e inquadra il QR con il telefono (stessa rete Wi-Fi). Dal telefono fotografa la schedina, o il foglio intero: ogni schedina nella foto viene trovata dai segni neri agli angoli, il numero si legge dal codice QR e i segni 1, X, 2 e la partita bonus vengono letti dalla penna. Con più schedine nella stessa foto si passano una dopo l'altra e si confermano senza aspettare. Anche il risultato del bonus scritto a mano viene letto (con una piccola rete per le cifre che gira sul telefono, senza internet) e viene sempre compilato: se una cifra è incerta, il telefono mette il risultato più probabile. Le partite e le cifre non sicure restano evidenziate da controllare. Controlla i segni sul telefono e premi “Conferma e salva”: la schedina viene salvata subito sul PC, senza altre conferme (la pagina Classifica deve restare aperta). Se il giocatore ha già una schedina diversa, il telefono chiede se sostituirla. Le schedine si possono anche inserire a mano dal PC.
4. I **risultati** arrivano da soli ogni 3 minuti mentre la classifica è aperta. “Risultati a mano” serve per correggerli o per le partite inserite a mano.
5. Quando tutto è finito, **Chiudi giornata**: i pronostici diventano definitivi e si può preparare la schedina della settimana dopo.

## Punteggi

- 1 punto per ogni segno indovinato: 1, X e 2 valgono uguale.
- Bonus: se il risultato esatto della partita scelta è giusto, 1 punto per ogni gol segnato (lo 0-0 esatto vale 0).
- Le partite rinviate non danno punti a nessuno.
- Totale = punti iniziali del giocatore + punti di tutte le giornate.

## Da dove arrivano partite e risultati

Dal servizio pubblico e gratuito di ESPN (nessun abbonamento né chiave). Campionati: Serie A, Serie B, Premier League, Championship, La Liga, Segunda División, Bundesliga, 2. Bundesliga, Ligue 1, Primeira Liga, Eredivisie e Süper Lig. Se in una domenica questi non bastano per 14 partite, Toto Bar scarica anche i campionati di riserva, in ordine di priorità: prima nazionali (Nations League, qualificazioni, Europei e Mondiali), Coppa Italia, Belgio, Scozia, Grecia, Austria, Danimarca, Ligue 2, Eerste Divisie, League One e League Two; poi Svezia, Norvegia, amichevoli delle nazionali, Brasile, Argentina, MLS e Messico; infine Serie B brasiliana, Uruguay, Cile, Colombia, Ecuador, Perù, Australia, Giappone e Cina. Se nemmeno così si arriva a 14 (può succedere in piena estate), un avviso dice quante partite mancano e si aggiungono a mano. Ogni dato scaricato viene salvato sul PC: se Internet manca, Toto Bar usa l'ultima copia. Il servizio non è ufficiale: se un giorno smettesse di rispondere, partite e risultati si possono sempre inserire a mano.

## Dati e sicurezza

- Tutti i dati sono in `%LOCALAPPDATA%\TotoBar\dati\stato.json`, con una copia di sicurezza al giorno nella cartella `backup` (ultimi 60 giorni).
- Solo il PC del bar può modificare i dati. Il telefono può solo inviare schedine per la giornata aperta: si confermano sul telefono e il PC le salva.
- Il telefono si collega con un codice segreto contenuto nel QR: gli altri dispositivi della rete Wi-Fi (per esempio i clienti) non possono leggere né modificare nulla. Per cambiare il codice, chiudi Toto Bar ed elimina `codice-telefono.txt` dalla cartella dei dati.
- Toto Bar usa la porta TCP 8765.

## Per chi sviluppa

La GitHub Action `Compila e prova Toto Bar` compila `TotoBar.exe` con il compilatore di .NET Framework presente in Windows, esegue le prove del server (`TotoBar.IntegrationProbe.cs`) e prepara lo ZIP. Avviandola a mano con “Pubblica” crea una release stabile con lo ZIP per i clienti.

Compilazione a mano su Windows:

```powershell
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /target:winexe /win32icon:TotoBar.ico /out:TotoBar.exe /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll AvviaTotoBar.cs
```

`dev/server-prova.js` è una copia del server in Node.js, utile per provare le pagine senza Windows (usa i campioni di dati in `dev/campioni-espn`). `dev/prova-lettura.html` legge una foto scelta e mostra cosa ha letto; le foto in `dev/foto-prova` con i segni veri vengono controllate da sole (servono foto della schedina attuale). La rete delle cifre (`cifre-rete.js`) si rigenera con `dev/cifre/allena.py` (serve PyTorch).

Librerie incluse: `qrcodegen.js` (MIT, Project Nayuki) e `jsQR.js` (Apache 2.0).
