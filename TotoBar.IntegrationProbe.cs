using System;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// Prova automatica del server di Toto Bar (eseguita dalla GitHub Action su Windows).
internal static class TotoBarIntegrationProbe
{
    private static int failures;

    private static void Check(bool success, string name)
    {
        Console.WriteLine((success ? "PASS " : "FAIL ") + name);
        if (!success) failures++;
    }

    private static int Main()
    {
        try { Run().GetAwaiter().GetResult(); }
        catch (Exception error) { Console.WriteLine("FAIL eccezione: " + error); failures++; }
        Console.WriteLine(failures == 0 ? "Tutte le prove superate" : failures + " prove fallite");
        return failures == 0 ? 0 : 1;
    }

    private static HttpWebResponse Send(string method, string url, string body = null, Action<HttpWebRequest> setup = null)
    {
        var request = (HttpWebRequest)WebRequest.Create(url);
        request.Method = method;
        request.Timeout = 30000;
        if (setup != null) setup(request);
        if (body != null)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(body);
            request.ContentType = "application/json";
            request.ContentLength = bytes.Length;
            using (var s = request.GetRequestStream()) s.Write(bytes, 0, bytes.Length);
        }
        try { return (HttpWebResponse)request.GetResponse(); }
        catch (WebException e) { if (e.Response == null) throw; return (HttpWebResponse)e.Response; }
    }

    private static string Read(HttpWebResponse response)
    {
        using (response) using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8)) return reader.ReadToEnd();
    }

    private static async Task Run()
    {
        string folder = Path.Combine(Path.GetTempPath(), "TotoBar-prova-" + Guid.NewGuid().ToString("N"));
        string data = Path.Combine(folder, "dati");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "index.html"), "pagina-di-prova");
        File.WriteAllText(Path.Combine(folder, "segreto.json"), "{}");
        var type = typeof(AvviaTotoBar);
        type.GetMethod("PrepareData", BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, new object[] { data });
        var serve = type.GetMethod("Serve", BindingFlags.NonPublic | BindingFlags.Static);
        string host = (string)type.GetMethod("LocalAddress", BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null);
        string token = (string)type.GetField("Token", BindingFlags.NonPublic | BindingFlags.Static).GetValue(null);
        Console.WriteLine("Indirizzo scelto: " + host);

        var blocker = new System.Net.Sockets.TcpListener(IPAddress.Any, 18765);
        blocker.Start();
        serve.Invoke(null, new object[] { folder, 18765, CancellationToken.None });
        await Task.Delay(300);
        Check(!(bool)type.GetField("ServerStarted", BindingFlags.NonPublic | BindingFlags.Static).GetValue(null), "porta occupata riconosciuta");
        blocker.Stop();

        serve.Invoke(null, new object[] { folder, 18766, CancellationToken.None });
        await Task.Delay(400);
        string root = "http://127.0.0.1:18766";

        Check(Read(Send("GET", root + "/")) == "pagina-di-prova", "pagina principale");
        Check(Read(Send("GET", "http://" + host + ":18766/")) == "pagina-di-prova", "pagina dall'indirizzo di rete");
        Check(Send("GET", root + "/segreto.json").StatusCode == HttpStatusCode.NotFound, "file non pubblici nascosti");
        Check(Send("GET", root + "/..%2f..%2fWindows%2fwin.ini").StatusCode == HttpStatusCode.NotFound, "percorsi fuori cartella bloccati");

        string session = Read(Send("GET", root + "/api/session"));
        Check(session.Contains("\"admin\":true") && session.Contains(token), "sessione del PC con codice telefono");

        var first = Send("GET", root + "/api/state");
        Check(first.Headers["X-Versione"] == "0" && Read(first) == "null", "stato iniziale vuoto");
        Check(Send("POST", root + "/api/state", "{\"schema\":2}").StatusCode == HttpStatusCode.Forbidden, "salvataggio senza intestazione rifiutato");
        Check(Send("POST", root + "/api/state", "{\"schema\":2}", r => { r.Headers["X-TotoBar"] = "1"; r.Headers["X-Versione-Base"] = "0"; r.Headers["Origin"] = "http://sito-esterno.example"; }).StatusCode == HttpStatusCode.Forbidden, "salvataggio da un altro sito rifiutato");
        var saved = Send("POST", root + "/api/state", "{\"schema\":2,\"participants\":[{\"id\":7,\"name\":\"Prova\"}]}", r => { r.Headers["X-TotoBar"] = "1"; r.Headers["X-Versione-Base"] = "0"; });
        Check(saved.StatusCode == HttpStatusCode.OK && saved.Headers["X-Versione"] == "1", "salvataggio con versione");
        saved.Close();
        var conflict = Send("POST", root + "/api/state", "{\"schema\":2}", r => { r.Headers["X-TotoBar"] = "1"; r.Headers["X-Versione-Base"] = "0"; });
        Check(conflict.StatusCode == HttpStatusCode.Conflict, "salvataggio con versione vecchia rifiutato (nessuna sovrascrittura)");
        conflict.Close();
        Check(Read(Send("GET", root + "/api/state")).Contains("Prova"), "stato riletto dopo il salvataggio");
        Check(File.Exists(Path.Combine(data, "stato.json")) && Directory.GetFiles(Path.Combine(data, "backup")).Length > 0, "file dati e copia di sicurezza creati");

        Check(Send("GET", root + "/api/sport?league=../x&dates=20261220").StatusCode == HttpStatusCode.BadRequest, "campionato non valido rifiutato");
        Check(Send("GET", root + "/api/sport?league=uefa.nations&dates=20261220").StatusCode != HttpStatusCode.BadRequest, "campionato di riserva accettato");
        string today = DateTime.Today.ToString("yyyyMMdd");
        var sport = Send("GET", root + "/api/sport?league=ita.1&dates=" + today + "&fresh=1");
        var sportStatus = sport.StatusCode;
        string sportBody = Read(sport);
        Check(sportStatus == HttpStatusCode.OK && sportBody.Contains("\"events\""), "partite reali scaricate da ESPN (" + sportBody.Length + " byte)");
        Check(File.Exists(Path.Combine(data, "cache", "ita.1_" + today + ".json")), "partite salvate per l'uso senza Internet");

        using (var phone = new ClientWebSocket())
        using (var pc = new ClientWebSocket())
        {
            phone.Options.SetRequestHeader("Origin", "http://" + host + ":18766");
            await phone.ConnectAsync(new Uri("ws://" + host + ":18766/sync?t=" + Uri.EscapeDataString(token)), CancellationToken.None);
            await pc.ConnectAsync(new Uri("ws://127.0.0.1:18766/sync"), CancellationToken.None);
            var big = new StringBuilder("{\"type\":\"ticket-proposal\",\"photo\":\"");
            big.Append('A', 200000).Append("\"}");
            byte[] proposal = Encoding.UTF8.GetBytes(big.ToString());
            await phone.SendAsync(new ArraySegment<byte>(proposal), WebSocketMessageType.Text, true, CancellationToken.None);
            string received = await Receive(pc);
            Check(received == big.ToString(), "proposta con foto dal telefono al PC (" + proposal.Length + " byte)");
            byte[] confirmation = Encoding.UTF8.GetBytes("{\"type\":\"ticket-confirmed\",\"id\":7}");
            await pc.SendAsync(new ArraySegment<byte>(confirmation), WebSocketMessageType.Text, true, CancellationToken.None);
            Check(await Receive(phone) == "{\"type\":\"ticket-confirmed\",\"id\":7}", "conferma dal PC al telefono");
            var change = Send("POST", root + "/api/state", "{\"schema\":2}", r => { r.Headers["X-TotoBar"] = "1"; r.Headers["X-Versione-Base"] = "1"; });
            change.Close();
            Check((await Receive(phone)).Contains("state-changed"), "avviso di dati aggiornati");
        }
        using (var stranger = new ClientWebSocket())
        {
            bool refused = false;
            stranger.Options.SetRequestHeader("Origin", "http://sito-esterno.example");
            try { await stranger.ConnectAsync(new Uri("ws://127.0.0.1:18766/sync"), CancellationToken.None); } catch { refused = true; }
            Check(refused, "collegamento da un altro sito rifiutato");
        }
        try { Directory.Delete(folder, true); } catch { }
    }

    private static async Task<string> Receive(ClientWebSocket socket)
    {
        var buffer = new byte[65536];
        var all = new MemoryStream();
        var cts = new CancellationTokenSource(10000);
        WebSocketReceiveResult result;
        do
        {
            result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), cts.Token);
            all.Write(buffer, 0, result.Count);
        } while (!result.EndOfMessage);
        return Encoding.UTF8.GetString(all.ToArray());
    }
}
