using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Toto Bar")]
[assembly: AssemblyDescription("Gestione schedine e classifica del bar in rete locale")]
[assembly: AssemblyCompany("Toto Bar")]
[assembly: AssemblyProduct("Toto Bar")]
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyFileVersion("1.3.0.0")]

internal static class AvviaTotoBar
{
    internal const int DefaultPort = 8765;
    private const int MaxStateBytes = 4 * 1024 * 1024;
    private const int MaxFrameBytes = 1024 * 1024;

    private static readonly List<Peer> Peers = new List<Peer>();
    private static readonly object PeerLock = new object();
    private static readonly object StateLock = new object();
    private static readonly object CacheLock = new object();
    private static readonly CancellationTokenSource Stop = new CancellationTokenSource();
    private static readonly ManualResetEventSlim ServerReady = new ManualResetEventSlim(false);
    private static readonly Regex LeaguePattern = new Regex("^[a-z]{3,4}(\\.[a-z0-9_]{1,20}){1,2}$", RegexOptions.Compiled);
    private static readonly Regex DatesPattern = new Regex("^[0-9]{8}$", RegexOptions.Compiled);
    private static volatile bool ServerStarted;

    internal static string AppFolder;
    internal static string DataFolder;
    internal static string Token;
    internal static int Port = DefaultPort;

    private sealed class Peer
    {
        public TcpClient Client;
        public NetworkStream Stream;
        public readonly SemaphoreSlim SendLock = new SemaphoreSlim(1, 1);
    }

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool firstInstance;
        using (var mutex = new Mutex(true, "Local\\TotoBar.Istanza", out firstInstance))
        {
            AppFolder = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            if (!firstInstance)
            {
                // Toto Bar e' gia' acceso: apro solo la pagina.
                OpenPage("index.html");
                return;
            }
            if (!File.Exists(Path.Combine(AppFolder, "index.html")))
            {
                MessageBox.Show("Non trovo index.html. Tieni tutti i file di Toto Bar nella stessa cartella di TotoBar.exe.", "Toto Bar", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            try { PrepareData(DefaultDataFolder()); }
            catch (Exception error)
            {
                MessageBox.Show("Non riesco a creare la cartella dei dati.\n\n" + error.Message, "Toto Bar", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            Task.Run(() => Serve(AppFolder, Port, Stop.Token));
            if (!ServerReady.Wait(4000) || !ServerStarted)
            {
                MessageBox.Show("Toto Bar non riesce ad avviarsi: la porta " + Port + " e' gia' usata da un altro programma.\n\nChiudi l'altro programma oppure riavvia il PC e riprova.", "Toto Bar", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            using (var tray = BuildTray())
            {
                OpenPage("index.html");
                tray.ShowBalloonTip(10000, "Toto Bar e' acceso", "Lascia Toto Bar acceso mentre usi il telefono. Lo trovi tra le icone vicino all'orologio: tasto destro per aprirlo o chiuderlo.", ToolTipIcon.Info);
                Application.Run();
                tray.Visible = false;
            }
            Stop.Cancel();
        }
    }

    private static NotifyIcon BuildTray()
    {
        Icon icon = SystemIcons.Application;
        try { string path = Path.Combine(AppFolder, "TotoBar.ico"); if (File.Exists(path)) icon = new Icon(path); } catch { }
        var menu = new ContextMenu(new[]
        {
            new MenuItem("Apri la schedina", (s, e) => OpenPage("index.html")),
            new MenuItem("Apri la classifica", (s, e) => OpenPage("partecipanti.html")),
            new MenuItem("-"),
            new MenuItem("Indirizzo per il telefono", (s, e) => MessageBox.Show("Indirizzo di Toto Bar sulla rete Wi-Fi:\n\nhttp://" + LocalAddress() + ":" + Port + "/\n\nPer collegare il telefono usa il pulsante \"QR per il telefono\" nella classifica.", "Toto Bar", MessageBoxButtons.OK, MessageBoxIcon.Information)),
            new MenuItem("Apri la cartella dei dati", (s, e) => { try { Process.Start("explorer.exe", "\"" + DataFolder + "\""); } catch { } }),
            new MenuItem("-"),
            new MenuItem("Esci da Toto Bar", (s, e) =>
            {
                if (MessageBox.Show("Se chiudi Toto Bar il telefono non potra' piu' inviare schedine e le pagine non salveranno.\n\nVuoi chiuderlo?", "Toto Bar", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                    Application.Exit();
            })
        });
        var tray = new NotifyIcon { Icon = icon, Text = "Toto Bar - acceso", ContextMenu = menu, Visible = true };
        tray.DoubleClick += (s, e) => OpenPage("index.html");
        return tray;
    }

    private static void OpenPage(string page)
    {
        try { Process.Start(new ProcessStartInfo { FileName = "http://" + LocalAddress() + ":" + Port + "/" + page, UseShellExecute = true }); } catch { }
    }

    internal static string DefaultDataFolder()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TotoBar", "dati");
    }

    internal static void PrepareData(string folder)
    {
        DataFolder = folder;
        Directory.CreateDirectory(DataFolder);
        Directory.CreateDirectory(Path.Combine(DataFolder, "backup"));
        Directory.CreateDirectory(Path.Combine(DataFolder, "cache"));
        string tokenFile = Path.Combine(DataFolder, "codice-telefono.txt");
        if (File.Exists(tokenFile)) Token = File.ReadAllText(tokenFile).Trim();
        if (String.IsNullOrEmpty(Token) || Token.Length < 16)
        {
            byte[] random = new byte[18];
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(random);
            Token = Convert.ToBase64String(random).Replace('+', '-').Replace('/', '_').TrimEnd('=');
            File.WriteAllText(tokenFile, Token);
        }
    }

    // Sceglie l'indirizzo della scheda di rete reale (con gateway), ignorando VPN e schede virtuali.
    internal static string LocalAddress()
    {
        string best = null; int bestScore = -1;
        try
        {
            foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (adapter.OperationalStatus != OperationalStatus.Up) continue;
                if (adapter.NetworkInterfaceType == NetworkInterfaceType.Loopback || adapter.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                string label = (adapter.Name + " " + adapter.Description).ToLowerInvariant();
                bool virtualAdapter = new[] { "virtual", "hyper-v", "vmware", "virtualbox", "vpn", "tap-", "wintun", "wireguard", "zerotier", "tailscale", "hamachi", "loopback", "bluetooth", "vethernet", "docker", "wsl" }.Any(label.Contains);
                var props = adapter.GetIPProperties();
                bool gateway = props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
                foreach (var unicast in props.UnicastAddresses)
                {
                    var address = unicast.Address;
                    if (address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(address)) continue;
                    byte[] b = address.GetAddressBytes();
                    if (b[0] == 169 && b[1] == 254) continue;
                    bool privateRange = b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] <= 31) || (b[0] == 192 && b[1] == 168);
                    int score = (gateway ? 8 : 0) + (virtualAdapter ? 0 : 4) + (privateRange ? 2 : 0) + (adapter.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 || adapter.NetworkInterfaceType == NetworkInterfaceType.Ethernet ? 1 : 0);
                    if (score > bestScore) { bestScore = score; best = address.ToString(); }
                }
            }
        }
        catch { }
        return best ?? "127.0.0.1";
    }

    private static HashSet<string> LocalAddresses()
    {
        var set = new HashSet<string> { "127.0.0.1", "::1" };
        try
        {
            foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
                foreach (var unicast in adapter.GetIPProperties().UnicastAddresses)
                {
                    var a = unicast.Address;
                    if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
                    set.Add(a.ToString());
                }
        }
        catch { }
        return set;
    }

    private static bool IsLocalClient(TcpClient client)
    {
        try
        {
            var address = ((IPEndPoint)client.Client.RemoteEndPoint).Address;
            if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
            return IPAddress.IsLoopback(address) || LocalAddresses().Contains(address.ToString());
        }
        catch { return false; }
    }

    internal static async Task Serve(string folder, int port, CancellationToken token)
    {
        AppFolder = folder;
        Port = port;
        if (DataFolder == null) PrepareData(DefaultDataFolder());
        var listener = new TcpListener(IPAddress.Any, port);
        try { listener.Start(64); ServerStarted = true; }
        catch { ServerStarted = false; ServerReady.Set(); return; }
        ServerReady.Set();
        using (token.Register(() => { try { listener.Stop(); } catch { } }))
        {
            while (!token.IsCancellationRequested)
            {
                TcpClient client;
                try { client = await listener.AcceptTcpClientAsync(); } catch { break; }
                Task ignored = HandleConnection(client, folder, token);
            }
        }
    }

    private static string Query(string target, string name)
    {
        int q = target.IndexOf('?');
        if (q < 0) return null;
        foreach (string part in target.Substring(q + 1).Split('&'))
        {
            int eq = part.IndexOf('=');
            string key = eq < 0 ? part : part.Substring(0, eq);
            if (Uri.UnescapeDataString(key) == name) return eq < 0 ? "" : Uri.UnescapeDataString(part.Substring(eq + 1).Replace('+', ' '));
        }
        return null;
    }

    private static bool SameOrigin(Dictionary<string, string> headers)
    {
        string origin;
        if (!headers.TryGetValue("Origin", out origin) || String.IsNullOrEmpty(origin) || origin == "null") return !headers.ContainsKey("Origin");
        string host;
        if (!headers.TryGetValue("Host", out host)) return false;
        return String.Equals(origin, "http://" + host, StringComparison.OrdinalIgnoreCase);
    }

    private static async Task HandleConnection(TcpClient client, string folder, CancellationToken token)
    {
        bool upgraded = false;
        var stream = client.GetStream();
        try
        {
            var headerTask = ReadHeader(stream);
            if (await Task.WhenAny(headerTask, Task.Delay(15000)) != headerTask) return;
            string header = headerTask.Result;
            if (String.IsNullOrEmpty(header)) return;
            string[] lines = header.Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] request = lines[0].Split(' ');
            if (request.Length < 2) { await WriteText(stream, 400, "Bad Request", ""); return; }
            string method = request[0].ToUpperInvariant();
            string target = request[1];
            string path = Uri.UnescapeDataString(target.Split('?')[0]);
            var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon > 0) headers[lines[i].Substring(0, colon).Trim()] = lines[i].Substring(colon + 1).Trim();
            }
            bool admin = IsLocalClient(client);
            string presented = Query(target, "t");
            string headerToken;
            if (headers.TryGetValue("X-TotoBar-Codice", out headerToken)) presented = headerToken;
            bool phone = !String.IsNullOrEmpty(presented) && Token != null && FixedEquals(presented, Token);
            bool trusted = admin || phone;

            if (method == "GET" && path == "/sync" && headers.ContainsKey("Sec-WebSocket-Key"))
            {
                if (!trusted || !SameOrigin(headers)) { await WriteText(stream, 403, "Forbidden", "Accesso non autorizzato"); return; }
                string accept;
                using (var sha = SHA1.Create())
                    accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(headers["Sec-WebSocket-Key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
                await stream.WriteAsync(response, 0, response.Length);
                var peer = new Peer { Client = client, Stream = stream };
                lock (PeerLock) Peers.Add(peer);
                upgraded = true;
                await HandleSocket(peer, token);
                return;
            }

            if (path.StartsWith("/api/", StringComparison.Ordinal))
            {
                if (method == "OPTIONS") { await WriteText(stream, 405, "Method Not Allowed", ""); return; }
                if (!trusted) { await WriteText(stream, 403, "Forbidden", "Accesso non autorizzato"); return; }
                if (path == "/api/session" && method == "GET")
                {
                    string host = LocalAddress();
                    string json = "{\"admin\":" + (admin ? "true" : "false") + ",\"host\":\"" + host + "\",\"port\":" + Port + (admin ? ",\"token\":\"" + Token + "\"" : "") + ",\"version\":" + CurrentVersion() + "}";
                    await WriteHttp(stream, 200, "OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json), null);
                    return;
                }
                if (path == "/api/state" && method == "GET")
                {
                    byte[] body; long version;
                    lock (StateLock)
                    {
                        string file = Path.Combine(DataFolder, "stato.json");
                        body = File.Exists(file) ? File.ReadAllBytes(file) : Encoding.UTF8.GetBytes("null");
                        version = CurrentVersion();
                    }
                    await WriteHttp(stream, 200, "OK", "application/json; charset=utf-8", body, "X-Versione: " + version + "\r\n");
                    return;
                }
                if (path == "/api/state" && method == "POST")
                {
                    // Solo il PC del bar salva. Il telefono invia proposte che la barista conferma.
                    string marker;
                    if (!admin || !headers.TryGetValue("X-TotoBar", out marker) || marker != "1" || !SameOrigin(headers)) { await WriteText(stream, 403, "Forbidden", "Solo il PC del bar puo' salvare"); return; }
                    int contentLength = 0;
                    if (headers.ContainsKey("Content-Length")) Int32.TryParse(headers["Content-Length"], out contentLength);
                    if (contentLength < 2 || contentLength > MaxStateBytes) { await WriteText(stream, 413, "Payload Too Large", ""); return; }
                    long baseVersion = -1;
                    string baseHeader;
                    if (headers.TryGetValue("X-Versione-Base", out baseHeader)) Int64.TryParse(baseHeader, out baseVersion);
                    byte[] body = await ReadExact(stream, contentLength);
                    string text = Encoding.UTF8.GetString(body).TrimStart();
                    if (!text.StartsWith("{")) { await WriteText(stream, 400, "Bad Request", "Dati non validi"); return; }
                    long newVersion; bool conflict = false;
                    lock (StateLock)
                    {
                        long current = CurrentVersion();
                        if (baseVersion != current) { conflict = true; newVersion = current; }
                        else
                        {
                            newVersion = current + 1;
                            string file = Path.Combine(DataFolder, "stato.json");
                            WriteAtomic(file, body);
                            WriteAtomic(Path.Combine(DataFolder, "stato.versione"), Encoding.ASCII.GetBytes(newVersion.ToString()));
                            Backup(file);
                        }
                    }
                    if (conflict) { await WriteHttp(stream, 409, "Conflict", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"version\":" + newVersion + "}"), "X-Versione: " + newVersion + "\r\n"); return; }
                    await WriteHttp(stream, 200, "OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"version\":" + newVersion + "}"), "X-Versione: " + newVersion + "\r\n");
                    Broadcast(null, Encoding.UTF8.GetBytes("{\"type\":\"state-changed\",\"version\":" + newVersion + "}"));
                    return;
                }
                if (path == "/api/sport" && method == "GET")
                {
                    string league = Query(target, "league") ?? "", dates = Query(target, "dates") ?? "";
                    if (!LeaguePattern.IsMatch(league) || !DatesPattern.IsMatch(dates)) { await WriteText(stream, 400, "Bad Request", "Campionato o data non validi"); return; }
                    bool force = Query(target, "fresh") == "1";
                    var result = await Task.Run(() => FetchScoreboard(league, dates, force));
                    if (result.Item1 == null) { await WriteText(stream, 502, "Bad Gateway", "Dati partite non raggiungibili: controlla la connessione a Internet del PC"); return; }
                    await WriteHttp(stream, 200, "OK", "application/json; charset=utf-8", result.Item1, "X-Dati: " + result.Item2 + "\r\n");
                    return;
                }
                await WriteText(stream, 404, "Not Found", "");
                return;
            }

            if (method != "GET" && method != "HEAD") { await WriteText(stream, 405, "Method Not Allowed", ""); return; }
            if (path == "/") path = "/index.html";
            string root = Path.GetFullPath(folder).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string fileName = Path.GetFullPath(Path.Combine(folder, path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar)));
            string type = ContentType(fileName);
            if (type == null || !fileName.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !File.Exists(fileName)) { await WriteText(stream, 404, "Not Found", "Pagina non trovata"); return; }
            byte[] content = File.ReadAllBytes(fileName);
            await WriteHttp(stream, 200, "OK", type, method == "HEAD" ? new byte[0] : content, null, method == "HEAD" ? content.Length : -1);
        }
        catch { }
        finally { if (!upgraded) { try { client.Close(); } catch { } } }
    }

    private static string ContentType(string file)
    {
        string ext = Path.GetExtension(file).ToLowerInvariant();
        switch (ext)
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "application/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".ico": return "image/x-icon";
            case ".png": return "image/png";
            case ".svg": return "image/svg+xml";
            default: return null;
        }
    }

    private static bool FixedEquals(string a, string b)
    {
        if (a.Length != b.Length) return false;
        int diff = 0;
        for (int i = 0; i < a.Length; i++) diff |= a[i] ^ b[i];
        return diff == 0;
    }

    private static long CurrentVersion()
    {
        string file = Path.Combine(DataFolder, "stato.versione");
        long version = 0;
        try { if (File.Exists(file)) Int64.TryParse(File.ReadAllText(file).Trim(), out version); } catch { }
        return version;
    }

    private static void WriteAtomic(string file, byte[] body)
    {
        string temporary = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        File.WriteAllBytes(temporary, body);
        if (File.Exists(file)) File.Replace(temporary, file, null); else File.Move(temporary, file);
    }

    private static void Backup(string file)
    {
        try
        {
            string folder = Path.Combine(DataFolder, "backup");
            File.Copy(file, Path.Combine(folder, "stato-" + DateTime.Now.ToString("yyyy-MM-dd") + ".json"), true);
            var old = new DirectoryInfo(folder).GetFiles("stato-*.json").OrderByDescending(f => f.Name).Skip(60);
            foreach (var f in old) f.Delete();
        }
        catch { }
    }

    // Partite e risultati da ESPN (gratuito, senza chiave). Copia in cache per lavorare anche senza Internet.
    private static Tuple<byte[], string> FetchScoreboard(string league, string dates, bool force)
    {
        string cacheFile = Path.Combine(DataFolder, "cache", league + "_" + dates + ".json");
        lock (CacheLock)
        {
            if (!force && File.Exists(cacheFile) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(cacheFile)).TotalSeconds < 90)
                return Tuple.Create(File.ReadAllBytes(cacheFile), "cache");
        }
        try
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768;
            var request = (HttpWebRequest)WebRequest.Create("https://site.api.espn.com/apis/site/v2/sports/soccer/" + league + "/scoreboard?dates=" + dates + "&limit=200");
            request.Timeout = 15000;
            request.ReadWriteTimeout = 15000;
            request.UserAgent = "TotoBar/1.0";
            request.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var body = response.GetResponseStream())
            using (var memory = new MemoryStream())
            {
                body.CopyTo(memory);
                byte[] data = memory.ToArray();
                if (data.Length < 2 || data[0] != (byte)'{') throw new IOException("Risposta non valida");
                lock (CacheLock) WriteAtomic(cacheFile, data);
                return Tuple.Create(data, "online");
            }
        }
        catch
        {
            lock (CacheLock)
            {
                if (File.Exists(cacheFile)) return Tuple.Create(File.ReadAllBytes(cacheFile), "offline");
            }
            return Tuple.Create<byte[], string>(null, "errore");
        }
    }

    private static async Task<string> ReadHeader(NetworkStream stream)
    {
        var bytes = new List<byte>(512);
        byte[] one = new byte[1];
        while (bytes.Count < 16384)
        {
            int read = await stream.ReadAsync(one, 0, 1);
            if (read <= 0) return null;
            bytes.Add(one[0]);
            int n = bytes.Count;
            if (n >= 4 && bytes[n - 4] == 13 && bytes[n - 3] == 10 && bytes[n - 2] == 13 && bytes[n - 1] == 10)
                return Encoding.ASCII.GetString(bytes.ToArray());
        }
        return null;
    }

    private static async Task<byte[]> ReadExact(NetworkStream stream, int count)
    {
        byte[] data = new byte[count]; int offset = 0;
        while (offset < count)
        {
            int read = await stream.ReadAsync(data, offset, count - offset);
            if (read <= 0) throw new IOException("Connessione chiusa");
            offset += read;
        }
        return data;
    }

    private static Task WriteText(NetworkStream stream, int status, string reason, string text)
    {
        return WriteHttp(stream, status, reason, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(text), null);
    }

    private static async Task WriteHttp(NetworkStream stream, int status, string reason, string contentType, byte[] body, string extraHeaders, int declaredLength = -1)
    {
        string header = "HTTP/1.1 " + status + " " + reason + "\r\nContent-Type: " + contentType + "\r\nContent-Length: " + (declaredLength >= 0 ? declaredLength : body.Length) + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n" + (extraHeaders ?? "") + "\r\n";
        byte[] head = Encoding.ASCII.GetBytes(header);
        await stream.WriteAsync(head, 0, head.Length);
        if (body.Length > 0) await stream.WriteAsync(body, 0, body.Length);
    }

    private static async Task HandleSocket(Peer peer, CancellationToken token)
    {
        try
        {
            var stream = peer.Stream;
            var message = new MemoryStream();
            int messageOpcode = 0;
            while (peer.Client.Connected && !token.IsCancellationRequested)
            {
                byte[] first = await ReadExact(stream, 2);
                bool fin = (first[0] & 128) != 0;
                int opcode = first[0] & 15;
                bool masked = (first[1] & 128) != 0;
                long size = first[1] & 127;
                if (size == 126) { byte[] ext = await ReadExact(stream, 2); size = ext[0] << 8 | ext[1]; }
                else if (size == 127) { byte[] ext = await ReadExact(stream, 8); size = 0; for (int i = 0; i < 8; i++) size = (size << 8) | ext[i]; }
                if (size < 0 || size > MaxFrameBytes || message.Length + size > MaxFrameBytes) throw new IOException("Messaggio troppo grande");
                byte[] mask = masked ? await ReadExact(stream, 4) : new byte[4];
                byte[] payload = await ReadExact(stream, (int)size);
                if (masked) for (int i = 0; i < payload.Length; i++) payload[i] ^= mask[i % 4];
                if (opcode == 8) break;
                if (opcode == 9) { await SendFrame(peer, payload, 10); continue; }
                if (opcode == 10) continue;
                if (opcode == 1 || opcode == 2) { message.SetLength(0); messageOpcode = opcode; }
                else if (opcode != 0) continue;
                message.Write(payload, 0, payload.Length);
                if (!fin) continue;
                if (messageOpcode == 1) Broadcast(peer, message.ToArray());
                message.SetLength(0);
            }
        }
        catch { }
        finally
        {
            lock (PeerLock) Peers.Remove(peer);
            try { peer.Client.Close(); } catch { }
        }
    }

    private static void Broadcast(Peer from, byte[] payload)
    {
        List<Peer> targets;
        lock (PeerLock) targets = new List<Peer>(Peers);
        foreach (var target in targets)
            if (target != from)
            {
                var t = target;
                Task.Run(async () => { try { await SendFrame(t, payload, 1); } catch { } });
            }
    }

    private static async Task SendFrame(Peer peer, byte[] payload, int opcode)
    {
        await peer.SendLock.WaitAsync();
        try
        {
            byte[] header;
            if (payload.Length < 126) header = new byte[] { (byte)(128 | opcode), (byte)payload.Length };
            else if (payload.Length <= 65535) header = new byte[] { (byte)(128 | opcode), 126, (byte)(payload.Length >> 8), (byte)payload.Length };
            else
            {
                header = new byte[10]; header[0] = (byte)(128 | opcode); header[1] = 127;
                long len = payload.Length;
                for (int i = 9; i >= 2; i--) { header[i] = (byte)(len & 255); len >>= 8; }
            }
            await peer.Stream.WriteAsync(header, 0, header.Length);
            if (payload.Length > 0) await peer.Stream.WriteAsync(payload, 0, payload.Length);
        }
        finally { peer.SendLock.Release(); }
    }
}
