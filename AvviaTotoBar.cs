using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;

[assembly: AssemblyTitle("Toto Bar")]
[assembly: AssemblyDescription("Avvia la schermata locale di Toto Bar")]
[assembly: AssemblyCompany("Toto Bar")]
[assembly: AssemblyProduct("Toto Bar")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class AvviaTotoBar
{
    private static readonly List<Peer> Peers = new List<Peer>();
    private static readonly object PeerLock = new object();
    private static readonly object StateLock = new object();
    private static readonly CancellationTokenSource Stop = new CancellationTokenSource();
    private static readonly ManualResetEventSlim ServerReady = new ManualResetEventSlim(false);
    private static volatile bool ServerStarted;
    private sealed class Peer
    {
        public TcpClient Client;
        public NetworkStream Stream;
        public readonly SemaphoreSlim SendLock = new SemaphoreSlim(1, 1);
    }

    [STAThread]
    private static void Main()
    {
        string folder = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        string page = Path.Combine(folder, "index.html");

        if (!File.Exists(page))
        {
            MessageBox.Show(
                "Non trovo index.html. Tieni il file nella stessa cartella di TotoBar.exe.",
                "Toto Bar",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            return;
        }

        int port = 8765;
        string host = LocalAddress();
        Task.Run(() => Serve(folder, port, Stop.Token));
        if (!ServerReady.Wait(4000) || !ServerStarted)
        {
            MessageBox.Show("The local server could not start on port " + port + ". Close any other Toto Bar instance and try again.", "Toto Bar", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        Process.Start(new ProcessStartInfo
        {
            FileName = "http://" + host + ":" + port + "/index.html",
            UseShellExecute = true
        });
        MessageBox.Show(
            "Toto Bar is ready. Scan the QR code with a phone on the same Wi-Fi network.\n\nLocal address: http://" + host + ":" + port + "/\n\nLeave this window open while you use the phone.",
            "Toto Bar - local connection",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    private static string LocalAddress()
    {
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
            if (adapter.OperationalStatus == OperationalStatus.Up && (adapter.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 || adapter.NetworkInterfaceType == NetworkInterfaceType.Ethernet))
                foreach (var unicast in adapter.GetIPProperties().UnicastAddresses)
                    if (unicast.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(unicast.Address)) return unicast.Address.ToString();
        foreach (var address in Dns.GetHostEntry(Dns.GetHostName()).AddressList)
            if (address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(address)) return address.ToString();
        return "127.0.0.1";
    }

    private static async Task Serve(string folder, int port, CancellationToken token)
    {
        var listener = new TcpListener(IPAddress.Any, port);
        try { listener.Start(32); ServerStarted = true; } catch { ServerReady.Set(); return; }
        ServerReady.Set();
        while (!token.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await listener.AcceptTcpClientAsync(); } catch { break; }
            Task ignored = HandleConnection(client, folder, token);
        }
        listener.Stop();
    }

    private static async Task HandleConnection(TcpClient client, string folder, CancellationToken token)
    {
        var stream = client.GetStream();
        try
        {
            string header = await ReadHeader(stream);
            if (String.IsNullOrEmpty(header)) return;
            string[] lines = header.Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] request = lines[0].Split(' ');
            if (request.Length < 2) { await WriteHttp(stream, 400, "Bad Request", "text/plain", new byte[0]); return; }
            string method = request[0].ToUpperInvariant();
            string path = Uri.UnescapeDataString(request[1].Split('?')[0]);
            var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon > 0) headers[lines[i].Substring(0, colon).Trim()] = lines[i].Substring(colon + 1).Trim();
            }
            if (method == "GET" && path == "/sync" && headers.ContainsKey("Sec-WebSocket-Key"))
            {
                string accept;
                using (var sha = System.Security.Cryptography.SHA1.Create())
                    accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(headers["Sec-WebSocket-Key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
                await stream.WriteAsync(response, 0, response.Length);
                var peer = new Peer { Client = client, Stream = stream };
                lock (PeerLock) Peers.Add(peer);
                await HandleSocket(peer, token);
                return;
            }
            int contentLength = 0;
            if (headers.ContainsKey("Content-Length")) Int32.TryParse(headers["Content-Length"], out contentLength);
            if (method == "POST" && path == "/api/fixtures")
            {
                if (contentLength < 2 || contentLength > 65536) { await WriteHttp(stream, 413, "Payload Too Large", "text/plain", new byte[0]); return; }
                byte[] body = await ReadExact(stream, contentLength);
                string stateFile = Path.Combine(folder, "schedina-state.json");
                string temporary = stateFile + "." + Guid.NewGuid().ToString("N") + ".tmp";
                File.WriteAllBytes(temporary, body);
                lock (StateLock) { if (File.Exists(stateFile)) File.Replace(temporary, stateFile, null); else File.Move(temporary, stateFile); }
                await WriteHttp(stream, 204, "No Content", "application/json", new byte[0]);
                return;
            }
            if (method == "POST" && path == "/api/tickets")
            {
                if (contentLength < 2 || contentLength > 262144) { await WriteHttp(stream, 413, "Payload Too Large", "text/plain", new byte[0]); return; }
                byte[] body = await ReadExact(stream, contentLength);
                string stateFile = Path.Combine(folder, "tickets-state.json");
                string temporary = stateFile + "." + Guid.NewGuid().ToString("N") + ".tmp";
                File.WriteAllBytes(temporary, body);
                lock (StateLock) { if (File.Exists(stateFile)) File.Replace(temporary, stateFile, null); else File.Move(temporary, stateFile); }
                await WriteHttp(stream, 204, "No Content", "application/json", new byte[0]);
                return;
            }
            if (method == "GET" && path == "/api/tickets")
            {
                string stateFile = Path.Combine(folder, "tickets-state.json");
                if (!File.Exists(stateFile)) { await WriteHttp(stream, 404, "Not Found", "application/json", new byte[0]); return; }
                await WriteHttp(stream, 200, "OK", "application/json; charset=utf-8", File.ReadAllBytes(stateFile));
                return;
            }
            if (method == "GET" && path == "/api/fixtures")
            {
                string stateFile = Path.Combine(folder, "schedina-state.json");
                if (!File.Exists(stateFile)) { await WriteHttp(stream, 404, "Not Found", "application/json", new byte[0]); return; }
                await WriteHttp(stream, 200, "OK", "application/json; charset=utf-8", File.ReadAllBytes(stateFile));
                return;
            }
            if (method != "GET" && method != "HEAD") { await WriteHttp(stream, 405, "Method Not Allowed", "text/plain", new byte[0]); return; }
            if (path == "/") path = "/index.html";
            if (path == "/lan-config.js")
            {
                byte[] config = Encoding.UTF8.GetBytes("window.TOTO_LAN_HOST='" + LocalAddress() + "';");
                await WriteHttp(stream, 200, "OK", "application/javascript; charset=utf-8", config);
                return;
            }
            string root = Path.GetFullPath(folder) + Path.DirectorySeparatorChar;
            string file = Path.GetFullPath(Path.Combine(folder, path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar)));
            if (!file.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !File.Exists(file)) { await WriteHttp(stream, 404, "Not Found", "text/plain", new byte[0]); return; }
            string type = file.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ? "text/html; charset=utf-8" : file.EndsWith(".js", StringComparison.OrdinalIgnoreCase) ? "application/javascript" : file.EndsWith(".css", StringComparison.OrdinalIgnoreCase) ? "text/css" : "application/octet-stream";
            await WriteHttp(stream, 200, "OK", type, method == "HEAD" ? new byte[0] : File.ReadAllBytes(file));
        }
        catch { }
        finally { if (client.Connected && !Peers.Exists(p => p.Client == client)) client.Close(); }
    }

    private static Task<string> ReadHeader(NetworkStream stream)
    {
        var bytes = new List<byte>();
        while (bytes.Count < 16384)
        {
            int value = stream.ReadByte();
            if (value < 0) return Task.FromResult<string>(null);
            bytes.Add((byte)value);
            int n = bytes.Count;
            if (n >= 4 && bytes[n - 4] == 13 && bytes[n - 3] == 10 && bytes[n - 2] == 13 && bytes[n - 1] == 10)
                return Task.FromResult(Encoding.ASCII.GetString(bytes.ToArray()));
        }
        return Task.FromResult<string>(null);
    }

    private static async Task<byte[]> ReadExact(NetworkStream stream, int count)
    {
        byte[] data = new byte[count]; int offset = 0;
        while (offset < count)
        {
            int read = await stream.ReadAsync(data, offset, count - offset);
            if (read <= 0) throw new IOException("Connection closed during request body");
            offset += read;
        }
        return data;
    }

    private static async Task WriteHttp(NetworkStream stream, int status, string reason, string contentType, byte[] body)
    {
        string header = "HTTP/1.1 " + status + " " + reason + "\r\nContent-Type: " + contentType + "\r\nContent-Length: " + body.Length + "\r\nCache-Control: no-store\r\nConnection: close\r\nAccess-Control-Allow-Origin: *\r\n\r\n";
        byte[] head = Encoding.ASCII.GetBytes(header);
        await stream.WriteAsync(head, 0, head.Length);
        if (body.Length > 0) await stream.WriteAsync(body, 0, body.Length);
    }

    private static async Task HandleSocket(Peer peer, CancellationToken token)
    {
        try
        {
            var stream = peer.Stream;
            while (peer.Client.Connected && !token.IsCancellationRequested)
            {
                byte[] first = await ReadExact(stream, 2);
                int opcode = first[0] & 15;
                bool masked = (first[1] & 128) != 0;
                ulong size = (uint)(first[1] & 127);
                if (size == 126) { byte[] ext = await ReadExact(stream, 2); size = (uint)(ext[0] << 8 | ext[1]); }
                else if (size == 127) throw new IOException("Oversized WebSocket frame");
                if (size > 65536) throw new IOException("Oversized WebSocket frame");
                byte[] mask = masked ? await ReadExact(stream, 4) : new byte[4];
                byte[] payload = await ReadExact(stream, (int)size);
                if (masked) for (int i = 0; i < payload.Length; i++) payload[i] ^= mask[i % 4];
                if (opcode == 8) break;
                if (opcode == 9) { await SendFrame(peer, payload, 10); continue; }
                if (opcode != 1) continue;
                List<Peer> targets; lock (PeerLock) targets = new List<Peer>(Peers);
                foreach (var target in targets) if (target != peer) try { await SendFrame(target, payload, 1); } catch { }
            }
        }
        catch { }
        finally { lock (PeerLock) Peers.Remove(peer); try { peer.Client.Close(); } catch { } }
    }

    private static async Task SendFrame(Peer peer, byte[] payload, int opcode)
    {
        await peer.SendLock.WaitAsync();
        try
        {
            byte[] header = payload.Length < 126 ? new byte[] { (byte)(128 | opcode), (byte)payload.Length } : new byte[] { (byte)(128 | opcode), 126, (byte)(payload.Length >> 8), (byte)payload.Length };
            await peer.Stream.WriteAsync(header, 0, header.Length);
            if (payload.Length > 0) await peer.Stream.WriteAsync(payload, 0, payload.Length);
        }
        finally { peer.SendLock.Release(); }
    }
}
