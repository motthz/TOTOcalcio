using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class TotoBarBrowserSimulation
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private sealed class Browser : IDisposable
    {
        private readonly ClientWebSocket socket = new ClientWebSocket();
        private int id;
        public async Task Connect(string endpoint) { await socket.ConnectAsync(new Uri(endpoint), CancellationToken.None); }
        public async Task<string> Eval(string expression)
        {
            int command = Interlocked.Increment(ref id);
            string json = Json.Serialize(new { id = command, method = "Runtime.evaluate", @params = new { expression = expression, awaitPromise = true, returnByValue = true } });
            byte[] data = Encoding.UTF8.GetBytes(json);
            await socket.SendAsync(new ArraySegment<byte>(data), WebSocketMessageType.Text, true, CancellationToken.None);
            var buffer = new byte[65536];
            while (true)
            {
                var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                string text = Encoding.UTF8.GetString(buffer, 0, result.Count);
                var obj = (Dictionary<string, object>)Json.DeserializeObject(text);
                if (!obj.ContainsKey("id") || Convert.ToInt32(obj["id"]) != command) continue;
                var response = (Dictionary<string, object>)obj["result"];
                var remote = (Dictionary<string, object>)response["result"];
                if (remote.ContainsKey("exceptionDetails")) throw new Exception(Json.Serialize(remote["exceptionDetails"]));
                if (!remote.ContainsKey("value")) return null;
                return Convert.ToString(remote["value"]);
            }
        }
        public void Dispose() { socket.Dispose(); }
    }

    private static async Task<Dictionary<string, object>> NewPage(HttpClient http, string debugPort, string url)
    {
        var response = await http.PutAsync("http://127.0.0.1:" + debugPort + "/json/new?" + Uri.EscapeDataString(url), new StringContent(""));
        return (Dictionary<string, object>)Json.DeserializeObject(await response.Content.ReadAsStringAsync());
    }
    private static void Check(bool success, string name, string detail = null)
    {
        if (!success) throw new Exception("FAIL " + name + (detail == null ? "" : ": " + detail));
        Console.WriteLine("PASS " + name + (detail == null ? "" : ": " + detail));
    }

    private static async Task Run()
    {
        using (var http = new HttpClient())
        {
            string host = null;
            foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
                if (adapter.OperationalStatus == OperationalStatus.Up && (adapter.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 || adapter.NetworkInterfaceType == NetworkInterfaceType.Ethernet))
                    foreach (var address in adapter.GetIPProperties().UnicastAddresses)
                        if (address.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(address.Address)) { host = address.Address.ToString(); break; }
            if (host == null) throw new Exception("No active LAN IPv4 address found");
            string url = "http://" + host + ":8765/partecipanti.html";
            var pcPage = await NewPage(http, "19331", url);
            var phonePage = await NewPage(http, "19332", url + "?acquisisci=1&relay=sim123");
            using (var pc = new Browser())
            using (var phone = new Browser())
            {
                await pc.Connect(Convert.ToString(pcPage["webSocketDebuggerUrl"]));
                await pc.Eval("new Promise(r=>setTimeout(r,900))");
                Check(await pc.Eval("document.querySelector('#peopleList')!==null") == "True", "PC page loaded");
                string phoneRelay = await pc.Eval("document.querySelector('#showQr').click();activeRelay");
                Check(await pc.Eval("!!document.querySelector('#qrCode svg path')") == "True", "PC generated local QR SVG");
                phonePage = await NewPage(http, "19332", url + "?acquisisci=1&relay=" + Uri.EscapeDataString(phoneRelay));
                await phone.Connect(Convert.ToString(phonePage["webSocketDebuggerUrl"]));
                await phone.Eval("new Promise(r=>setTimeout(r,900))");
                Check(await phone.Eval("document.querySelector('#ticketFile')!==null" ) == "True", "phone capture page loaded");
                Check(await phone.Eval("relay") == phoneRelay, "phone connected with QR relay token");
                string before = await pc.Eval("JSON.stringify(people[0].currentPicks)");
                string ticket = "{id:1,picks:['1','X','2','1','X','2','1','X','2','1','X','2','1','X'],bonus:4,score:[2,1]}";
                string ocrReview = await phone.Eval("window.Tesseract={recognize:async()=>({data:{text:'N. 001'}})};recognizeTicket(new Blob(['simulazione']),1).then(()=>JSON.stringify({number:document.querySelector('#reviewPerson')?.value,picks:[...document.querySelectorAll('[data-review-pick]')].map(e=>e.value),bonus:document.querySelector('#reviewBonus')?.value}))");
                Check(ocrReview.Contains("\"number\":\"1\"") && ocrReview.Contains("\"bonus\":\"-1\"") && ocrReview.Contains("\"picks\":[\"\",\"\""), "OCR result opens review and leaves uncertain marks blank", ocrReview);
                await phone.Eval("scanCandidate=" + ticket + ";showReview();" +
                    "document.querySelector('#reviewPerson').value='1';" +
                    "document.querySelectorAll('[data-review-pick]').forEach((e,i)=>{e.value=scanCandidate.picks[i];e.dispatchEvent(new Event('change',{bubbles:true}))});" +
                    "document.querySelector('#reviewBonus').value='4';document.querySelector('#reviewHome').value='2';document.querySelector('#reviewAway').value='1';" +
                    "document.querySelectorAll('#reviewBonus,#reviewHome,#reviewAway').forEach(e=>e.dispatchEvent(new Event('change',{bubbles:true})));" +
                    "JSON.stringify({button:document.querySelector('#confirmTicket')?.disabled,person:document.querySelector('#reviewPerson')?.value,bonus:document.querySelector('#reviewBonus')?.value,picks:[...document.querySelectorAll('[data-review-pick]')].map(e=>e.value)})");
                await phone.Eval("document.querySelector('#confirmTicket').click();'sent'");
                await pc.Eval("new Promise(r=>setTimeout(r,700))");
                Console.WriteLine("PHONE REVIEW " + await phone.Eval("JSON.stringify({status:document.querySelector('#scanStatus')?.textContent,disabled:document.querySelector('#confirmTicket')?.disabled,relay:relay,bonus:document.querySelector('#reviewBonus')?.value,score:[document.querySelector('#reviewHome')?.value,document.querySelector('#reviewAway')?.value],picks:[...document.querySelectorAll('[data-review-pick]')].map(e=>e.value)})"));
                Check(await pc.Eval("!!document.querySelector('.qr-dialog [data-accept]')") == "True", "proposal reached PC review");
                string shownBonus = await pc.Eval("document.querySelector('.qr-dialog [data-bonus]').textContent");
                Check(shownBonus.Contains("Bonus partita 5") && shownBonus.Contains("2:1"), "PC proposal shows bonus match and exact score", shownBonus);
                Check(await pc.Eval("JSON.stringify(people[0].currentPicks)") == before, "proposal did not update ticket before approval");
                await pc.Eval("document.querySelector('.qr-dialog [data-accept]').click()");
                string review = await pc.Eval("JSON.stringify({id:document.querySelector('#reviewPerson').value,bonus:document.querySelector('#reviewBonus').value,home:document.querySelector('#reviewHome').value,away:document.querySelector('#reviewAway').value,picks:[...document.querySelectorAll('[data-review-pick]')].map(e=>e.value)})");
                Check(review.Contains("\"bonus\":\"4\"") && review.Contains("\"home\":\"2\"") && review.Contains("\"away\":\"1\"") && review.Contains("\"picks\":[\"1\",\"X\",\"2\""), "PC review prefilled with all 14 outcomes and exact bonus", review);
                Check(await pc.Eval("document.querySelector('#confirmTicket').disabled") == "False", "PC confirmation enabled after valid complete review");
                await pc.Eval("document.querySelector('#confirmTicket').click();'confirmed'");
                Console.WriteLine("PC SAVE " + await pc.Eval("JSON.stringify({picks:people[0].currentPicks,bonus:people[0].currentBonus,score:people[0].currentBonusScore,local:localStorage.getItem('totobar-ticket-edits-v1')?.slice(0,100)})"));
                await phone.Eval("new Promise(r=>setTimeout(r,700))");
                Console.WriteLine("API STATUS " + await pc.Eval("fetch('/api/tickets').then(r=>r.status.toString())"));
                string persisted = await http.GetStringAsync("http://127.0.0.1:8765/api/tickets");
                Check(persisted.Contains("\"currentBonus\":4") && persisted.Contains("\"currentBonusScore\":[2,1]"), "server persisted confirmed bonus match and score", persisted);
                Check(await phone.Eval("people[0].currentBonus===4&&people[0].currentBonusScore[0]===2&&people[0].currentBonusScore[1]===1") == "True", "phone received confirmed ticket");
                Check(await phone.Eval("JSON.stringify(people[0].currentPicks)===JSON.stringify(" + ticket + ".picks)") == "True", "phone received all 14 confirmed outcomes");
                await pc.Eval("location.reload();'reload'");
                await phone.Eval("location.reload();'reload'");
                await pc.Eval("new Promise(r=>setTimeout(r,900))");
                await phone.Eval("new Promise(r=>setTimeout(r,900))");
                string pcRestored = await pc.Eval("JSON.stringify({name:people[0].name,bonus:people[0].currentBonus,score:people[0].currentBonusScore,picks:people[0].currentPicks})");
                Check(pcRestored.Contains("\"bonus\":4") && pcRestored.Contains("\"score\":[2,1]") && pcRestored.Contains("\"picks\":[\"1\",\"X\",\"2\""), "PC restored ticket from server after reload", pcRestored);
                Check(await phone.Eval("people[0].currentBonus===4&&people[0].currentBonusScore[0]===2&&people[0].currentBonusScore[1]===1") == "True", "phone restored ticket from server after reload");
                Check(await phone.Eval("JSON.stringify(people[0].currentPicks)===JSON.stringify(" + ticket + ".picks)") == "True", "phone restored all 14 outcomes after reload");
                string[] samples = { "campione-ordinato-n007.png", "campione-inclinato-n012.png", "campione-bassa-luce-n003.png" };
                string[] expectedIds = { "7", "12", "3" };
                for (int i = 0; i < samples.Length; i++)
                {
                    await phone.Eval("openCapture(1)");
                    string photoOcr = await phone.Eval("fetch('/test-campioni/" + samples[i] + "').then(r=>r.blob()).then(b=>recognizeTicket(b,1)).then(()=>JSON.stringify({status:document.querySelector('#scanStatus')?.textContent,id:scanCandidate?.id,person:document.querySelector('#reviewPerson')?.value,picks:[...document.querySelectorAll('[data-review-pick]')].map(e=>e.value)}))");
                    Check(photoOcr.Contains("\"id\":" + expectedIds[i]) && photoOcr.Contains("\"person\":\"" + expectedIds[i] + "\"") && photoOcr.Contains("\"picks\":[\"\",\"\""), "Tesseract read and mapped printed number " + expectedIds[i], photoOcr);
                    if (Int32.Parse(expectedIds[i]) > 8) Console.WriteLine("PASS unlisted participant " + expectedIds[i] + " created as a named placeholder for barista review");
                }
                string secondRelay = await pc.Eval("showQr();activeRelay");
                await phone.Eval("location.href=" + Json.Serialize(url + "?acquisisci=1&relay=" + secondRelay));
                await phone.Eval("new Promise(r=>setTimeout(r,900))");
                string unknownTicket = "{id:12,picks:['2','1','X','2','1','X','2','1','X','2','1','X','2','1'],bonus:3,score:[1,0]}";
                await phone.Eval("scanCandidate=" + unknownTicket + ";showReview();document.querySelector('#reviewName').value='Ada Verdi';" +
                    "document.querySelectorAll('[data-review-pick]').forEach((e,i)=>{e.value=scanCandidate.picks[i];e.dispatchEvent(new Event('change',{bubbles:true}))});" +
                    "document.querySelector('#reviewBonus').value='3';document.querySelector('#reviewHome').value='1';document.querySelector('#reviewAway').value='0';" +
                    "document.querySelectorAll('#reviewBonus,#reviewHome,#reviewAway').forEach(e=>e.dispatchEvent(new Event('change',{bubbles:true})));document.querySelector('#confirmTicket').click()");
                await pc.Eval("new Promise(r=>setTimeout(r,400))");
                Check(await pc.Eval("!!document.querySelector('.qr-dialog [data-accept]')") == "True", "unlisted participant proposal reached PC");
                await pc.Eval("document.querySelector('.qr-dialog [data-accept]').click()");
                Check(await pc.Eval("document.querySelector('#reviewPerson').value==='12'&&document.querySelector('#reviewName').value==='Partecipante 012'") == "True", "PC creates unlisted participant placeholder for review");
                await pc.Eval("document.querySelector('#reviewName').value='Ada Verdi';document.querySelector('#confirmTicket').click()");
                await phone.Eval("new Promise(r=>setTimeout(r,500))");
                string unknownSaved = await http.GetStringAsync("http://127.0.0.1:8765/api/tickets");
                Check(unknownSaved.Contains("\"12\":{\"name\":\"Ada Verdi\"") && unknownSaved.Contains("\"currentBonus\":3") && unknownSaved.Contains("\"currentBonusScore\":[1,0]"), "unknown participant and exact bonus saved", unknownSaved.Substring(Math.Max(0, unknownSaved.IndexOf("\"12\"")), Math.Min(220, unknownSaved.Length - Math.Max(0, unknownSaved.IndexOf("\"12\"")))));
                await pc.Eval("location.reload();'reload'");
                await phone.Eval("location.reload();'reload'");
                await pc.Eval("new Promise(r=>setTimeout(r,900))");
                await phone.Eval("new Promise(r=>setTimeout(r,900))");
                Check(await pc.Eval("people.some(p=>p.id===12&&p.name==='Ada Verdi'&&p.currentBonus===3)") == "True", "PC restored unlisted participant after reload");
                Check(await phone.Eval("people.some(p=>p.id===12&&p.name==='Ada Verdi'&&p.currentBonus===3)") == "True", "phone restored unlisted participant after reload");
            }
        }
    }
    private static void Main() { Run().GetAwaiter().GetResult(); }
}
