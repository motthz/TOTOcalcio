using System;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

internal static class TotoBarIntegrationProbe
{
    private static void Check(bool success, string name)
    {
        if (!success) throw new Exception("FAIL " + name);
        Console.WriteLine("PASS " + name);
    }

    private static void Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--serve")
        {
            var serve = typeof(AvviaTotoBar).GetMethod("Serve", BindingFlags.NonPublic | BindingFlags.Static);
            serve.Invoke(null, new object[] { Environment.CurrentDirectory, 8765, CancellationToken.None });
            Thread.Sleep(Timeout.Infinite);
            return;
        }
        Run().GetAwaiter().GetResult();
    }

    private static async Task Run()
    {
        string folder = Path.Combine(Path.GetTempPath(), "TotoBar-probe-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "index.html"), "test-page");
        var assembly = Assembly.GetExecutingAssembly();
        var type = assembly.GetType("AvviaTotoBar", true);
        var serve = type.GetMethod("Serve", BindingFlags.NonPublic | BindingFlags.Static);
        string host = (string)type.GetMethod("LocalAddress", BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null);
        serve.Invoke(null, new object[] { folder, 18766, CancellationToken.None });
        await Task.Delay(350);
        var blocker = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Any, 18765);
        blocker.Start();
        type.GetField("ServerStarted", BindingFlags.NonPublic | BindingFlags.Static).SetValue(null, false);
        serve.Invoke(null, new object[] { folder, 18765, CancellationToken.None });
        await Task.Delay(250);
        bool started = (bool)type.GetField("ServerStarted", BindingFlags.NonPublic | BindingFlags.Static).GetValue(null);
        Check(!started, "port conflict detected instead of false server-ready signal");
        blocker.Stop();

        using (var client = new WebClient())
        {
            Check(client.DownloadString("http://127.0.0.1:18766/") == "test-page", "HTTP static page");
            Check(client.DownloadString("http://" + host + ":18766/") == "test-page", "LAN-address page");
            Check(client.DownloadString("http://" + host + ":18766/lan-config.js").Contains(host), "LAN configuration endpoint");
            var json = new StringBuilder("{\"fixtureIds\":[");
            for (int i = 0; i < 14; i++) { if (i > 0) json.Append(','); json.Append(i); }
            json.Append("],\"fixtures\":[");
            for (int i = 0; i < 14; i++) { if (i > 0) json.Append(','); json.Append("{\"home\":\"Home").Append(i).Append("\",\"away\":\"Away").Append(i).Append("\",\"league\":\"Test\",\"time\":\"12:00\"}"); }
            json.Append("]}");
            string payload = json.ToString();
            client.Headers[HttpRequestHeader.ContentType] = "application/json";
            client.UploadString("http://127.0.0.1:18766/api/fixtures", "POST", payload);
            Check(client.DownloadString("http://127.0.0.1:18766/api/fixtures") == payload, "fixture API persistence");
            string tickets = "{\"1\":{\"name\":\"Test\",\"currentPicks\":[\"1\"],\"currentBonus\":4,\"currentBonusScore\":[2,1]}}";
            client.UploadString("http://127.0.0.1:18766/api/tickets", "POST", tickets);
            Check(client.DownloadString("http://127.0.0.1:18766/api/tickets") == tickets, "ticket API persistence");
            tickets = "{\"1\":{\"name\":\"Test aggiornato\",\"currentPicks\":[\"X\"],\"currentBonus\":2,\"currentBonusScore\":[0,0]}}";
            client.UploadString("http://127.0.0.1:18766/api/tickets", "POST", tickets);
            Check(client.DownloadString("http://127.0.0.1:18766/api/tickets") == tickets, "atomic ticket update replaces prior state");
        }

        using (var phone = new ClientWebSocket())
        using (var pc = new ClientWebSocket())
        {
            var endpoint = new Uri("ws://" + host + ":18766/sync");
            await phone.ConnectAsync(endpoint, CancellationToken.None);
            await pc.ConnectAsync(endpoint, CancellationToken.None);
            byte[] proposal = Encoding.UTF8.GetBytes("{\"type\":\"ticket-proposal\",\"id\":7}");
            await phone.SendAsync(new ArraySegment<byte>(proposal), WebSocketMessageType.Text, true, CancellationToken.None);
            var buffer = new byte[2048];
            var result = await pc.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
            Check(Encoding.UTF8.GetString(buffer, 0, result.Count) == Encoding.UTF8.GetString(proposal), "phone to PC proposal relay");
            byte[] confirmation = Encoding.UTF8.GetBytes("{\"type\":\"ticket-confirmed\",\"id\":7}");
            await pc.SendAsync(new ArraySegment<byte>(confirmation), WebSocketMessageType.Text, true, CancellationToken.None);
            result = await phone.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
            Check(Encoding.UTF8.GetString(buffer, 0, result.Count) == Encoding.UTF8.GetString(confirmation), "PC to phone confirmation relay");
        }

        string state = Path.Combine(folder, "schedina-state.json");
        if (File.Exists(state)) File.Delete(state);
        string ticketsState = Path.Combine(folder, "tickets-state.json");
        if (File.Exists(ticketsState)) File.Delete(ticketsState);
        string page = Path.Combine(folder, "index.html");
        if (File.Exists(page)) File.Delete(page);
        Directory.Delete(folder);
    }
}
