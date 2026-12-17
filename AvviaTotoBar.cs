using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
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
    private static readonly List<WebSocket> Peers = new List<WebSocket>();
    private static readonly object PeerLock = new object();
    private static readonly CancellationTokenSource Stop = new CancellationTokenSource();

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
        Process.Start(new ProcessStartInfo
        {
            FileName = "http://127.0.0.1:" + port + "/index.html",
            UseShellExecute = true
        });
        MessageBox.Show(
            "Toto Bar è pronto. Il QR apre la pagina sul telefono collegato alla stessa rete Wi-Fi.\n\nIndirizzo locale: http://" + host + ":" + port + "/\n\nLascia questa finestra aperta mentre usi l’acquisizione.",
            "Toto Bar · connessione locale",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    private static string LocalAddress()
    {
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
                _ = HandleSocket(context, token);
            else
                _ = ServeFile(context, folder);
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
        context.Response.ContentType = file.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ? "text/html; charset=utf-8" : "application/octet-stream";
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
