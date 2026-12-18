using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Security.Cryptography;

[assembly: AssemblyTitle("Toto Bar")]
[assembly: AssemblyDescription("Avvia la schermata locale di Toto Bar")]
[assembly: AssemblyCompany("Toto Bar")]
[assembly: AssemblyProduct("Toto Bar")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class AvviaTotoBar
{
    private const string UpdateBase = "https://raw.githubusercontent.com/motthz/TOTOcalcio/main/";
    private static readonly List<WebSocket> Peers = new List<WebSocket>();
    private static readonly object PeerLock = new object();
    private static readonly CancellationTokenSource Stop = new CancellationTokenSource();

    [STAThread]
    private static void Main()
    {
        string folder = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        UpdatePages(folder);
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
        Process.Start(new ProcessStartInfo
        {
            FileName = "http://127.0.0.1:" + port + "/index.html",
            UseShellExecute = true
        });
        MessageBox.Show(
            "Toto Bar Ã¨ pronto. Il QR apre la pagina sul telefono collegato alla stessa rete Wi-Fi.\n\nIndirizzo locale: http://" + host + ":" + port + "/\n\nLascia questa finestra aperta mentre usi lâ€™acquisizione.",
            "Toto Bar Â· connessione locale",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    // Keep the installed HTML pages in sync with the public repository. If the
    // network is unavailable, the last local copy continues to work.
    private static void UpdatePages(string folder)
    {
        try
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; // TLS 1.2
            using (var client = new WebClient())
            {
                client.Headers[HttpRequestHeader.UserAgent] = "TotoBar-Updater";
                foreach (string name in new[] { "index.html", "partecipanti.html" })
                {
                    byte[] remote = client.DownloadData(UpdateBase + name);
                    string destination = Path.Combine(folder, name);
                    if (File.Exists(destination) && SameBytes(File.ReadAllBytes(destination), remote)) continue;
                    string temporary = destination + ".update";
                    File.WriteAllBytes(temporary, remote);
                    if (File.Exists(destination)) File.Delete(destination);
                    File.Move(temporary, destination);
                }
            }
        }
        catch { /* Offline use remains available with the last downloaded pages. */ }
    }

    private static bool SameBytes(byte[] left, byte[] right)
    {
        if (left.Length != right.Length) return false;
        using (var sha = SHA256.Create())
            return Convert.ToBase64String(sha.ComputeHash(left)) == Convert.ToBase64String(sha.ComputeHash(right));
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
        var listener = new HttpListener();
        listener.Prefixes.Add("http://+:" + port + "/");
        try { listener.Start(); } catch { return; }
        while (!token.IsCancellationRequested)
        {
            HttpListenerContext context;
            try { context = await listener.GetContextAsync(); } catch { break; }
            if (context.Request.IsWebSocketRequest && context.Request.Url.AbsolutePath == "/sync")
            {
                Task ignoredSocket = HandleSocket(context, token);
            }
            else
            {
                Task ignoredFile = ServeFile(context, folder);
            }
        }
        listener.Close();
    }

    private static async Task ServeFile(HttpListenerContext context, string folder)
    {
        string path = context.Request.Url.AbsolutePath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        if (String.IsNullOrEmpty(path)) path = "index.html";
        string root = Path.GetFullPath(folder) + Path.DirectorySeparatorChar;
        string file = Path.GetFullPath(Path.Combine(folder, path));
        if (!file.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !File.Exists(file))
        { context.Response.StatusCode = 404; context.Response.Close(); return; }
        byte[] bytes = File.ReadAllBytes(file);
        context.Response.ContentType = file.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ? "text/html; charset=utf-8" : file.EndsWith(".js", StringComparison.OrdinalIgnoreCase) ? "application/javascript" : file.EndsWith(".css", StringComparison.OrdinalIgnoreCase) ? "text/css" : "application/octet-stream";
        context.Response.ContentLength64 = bytes.Length;
        await context.Response.OutputStream.WriteAsync(bytes, 0, bytes.Length);
        context.Response.Close();
    }

    private static async Task HandleSocket(HttpListenerContext context, CancellationToken token)
    {
        WebSocket socket;
        try { socket = (await context.AcceptWebSocketAsync(null)).WebSocket; } catch { return; }
        lock (PeerLock) Peers.Add(socket);
        var buffer = new byte[16384];
        try
        {
            while (socket.State == WebSocketState.Open && !token.IsCancellationRequested)
            {
                var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), token);
                if (result.MessageType == WebSocketMessageType.Close) break;
                if (result.MessageType != WebSocketMessageType.Text) continue;
                var payload = new byte[result.Count]; Array.Copy(buffer, payload, result.Count);
                var peers = new List<WebSocket>(); lock (PeerLock) peers.AddRange(Peers);
                foreach (var peer in peers)
                    if (peer != socket && peer.State == WebSocketState.Open)
                        try { await peer.SendAsync(new ArraySegment<byte>(payload), WebSocketMessageType.Text, true, token); } catch { }
            }
        }
        catch { }
        finally { lock (PeerLock) Peers.Remove(socket); try { socket.Dispose(); } catch { } }
    }
}

