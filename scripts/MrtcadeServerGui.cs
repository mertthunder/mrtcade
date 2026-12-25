using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("mrtcade Self-Host Server GUI")]
[assembly: AssemblyDescription("Standalone mrtcade P2P Signaling Relay, Remote Play Broker & Custom Library Server")]
[assembly: AssemblyVersion("3.4.0.0")]
[assembly: AssemblyFileVersion("3.4.0.0")]

namespace MrtcadeServerGui
{
    public class BrandingConfig
    {
        public string name = "My mrtcade Server";
        public string accent = "#ff6a2b";
    }

    public class CollectionConfig
    {
        public string key = "main";
        public string name = "Main Library";
        public string visibility = "public";
        public string accent = "#ff6a2b";
    }

    public class GameEntry
    {
        public string id = "";
        public string title = "Untitled";
        public string consoleType = "nes";
        public string libraryKey = "main";
        public string storedFile = "";
        public string externalUrl = "";
        public string coverUrl = "";
        public long size = 0;
        public long createdAt = 0;
    }

    public class ConsoleDnsPreset
    {
        public string id = "";
        public string consoleType = "ps2";
        public string name = "";
        public string primaryDns = "";
        public string secondaryDns = "";
        public string notes = "";
        public bool enabled = true;
    }

    public class ServerConfig
    {
        public int port = 8787;
        public string adminToken = "";
        public BrandingConfig branding = new BrandingConfig();
        public List<CollectionConfig> collections = new List<CollectionConfig>();
        public List<GameEntry> games = new List<GameEntry>();
        public List<string> friends = new List<string>();
        public List<ConsoleDnsPreset> networkPresets = new List<ConsoleDnsPreset>();
    }

    public class WsPeer
    {
        public string id = Guid.NewGuid().ToString("N").Substring(0, 12);
        public TcpClient client;
        public NetworkStream stream;
        public readonly object writeLock = new object();
        public bool closed = false;
        public string roomCode = null;
        public string role = null;
        public string deviceId = null;
        public string deviceName = null;
        public string devicePlatform = null;
        public string userId = null;
    }

    public class NetRoom
    {
        public string code;
        public string romName = "Game";
        public string consoleType = "nes";
        public string hostName = "Host";
        public bool isPublic = true;
        public string offerSdp = "";
        public WsPeer host;
        public WsPeer guest;
        public readonly List<WsPeer> spectators = new List<WsPeer>();
        public long createdAt;
    }

    public class PairCodeEntry
    {
        public string code;
        public string hostDeviceId;
        public string hostName;
        public long expiresAt;
    }

    public class CoreServer
    {
        public readonly string DataDir;
        public readonly string FilesDir;
        public readonly string ConfigFile;
        public ServerConfig Config;
        private readonly object stateLock = new object();
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();
        private TcpListener listener;
        private Thread acceptThread;
        private volatile bool running = false;

        private readonly Dictionary<string, WsPeer> peers = new Dictionary<string, WsPeer>();
        private readonly Dictionary<string, NetRoom> rooms = new Dictionary<string, NetRoom>();
        private readonly Dictionary<string, WsPeer> rpDevices = new Dictionary<string, WsPeer>();
        private readonly Dictionary<string, PairCodeEntry> rpPairs = new Dictionary<string, PairCodeEntry>();

        public Action<string> OnLog;
        public Action OnStatsChanged;
        public bool IsRunning { get { return running; } }

        public CoreServer()
        {
            json.MaxJsonLength = 32 * 1024 * 1024;
            DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "mrtcade-server");
            FilesDir = Path.Combine(DataDir, "files");
            ConfigFile = Path.Combine(DataDir, "config.json");
            Directory.CreateDirectory(FilesDir);
            LoadConfig();
        }

        private static long NowMs()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        private static string RandomToken(int len)
        {
            const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
            byte[] buf = new byte[len];
            using (var rng = new RNGCryptoServiceProvider()) rng.GetBytes(buf);
            char[] outChars = new char[len];
            for (int i = 0; i < len; i++) outChars[i] = chars[buf[i] % chars.Length];
            return new string(outChars);
        }

        private static string RandomRoomCode(int len)
        {
            const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
            byte[] buf = new byte[len];
            using (var rng = new RNGCryptoServiceProvider()) rng.GetBytes(buf);
            char[] outChars = new char[len];
            for (int i = 0; i < len; i++) outChars[i] = chars[buf[i] % chars.Length];
            return new string(outChars);
        }

        public void LoadConfig()
        {
            lock (stateLock)
            {
                ServerConfig loaded = null;
                try
                {
                    if (File.Exists(ConfigFile))
                    {
                        loaded = json.Deserialize<ServerConfig>(File.ReadAllText(ConfigFile, Encoding.UTF8));
                    }
                }
                catch { }
                Config = loaded ?? new ServerConfig();
                if (Config.port < 1024 || Config.port > 65535) Config.port = 8787;
                if (string.IsNullOrEmpty(Config.adminToken)) Config.adminToken = RandomToken(16);
                if (Config.branding == null) Config.branding = new BrandingConfig();
                if (Config.collections == null) Config.collections = new List<CollectionConfig>();
                if (Config.collections.Count == 0)
                {
                    Config.collections.Add(new CollectionConfig { key = "main", name = "Main Library", visibility = "public", accent = Config.branding.accent });
                }
                if (Config.games == null) Config.games = new List<GameEntry>();
                if (Config.friends == null) Config.friends = new List<string>();
                if (Config.networkPresets == null) Config.networkPresets = new List<ConsoleDnsPreset>();
                if (Config.networkPresets.Count == 0)
                {
                    Config.networkPresets.Add(new ConsoleDnsPreset { id = "ps2-openspy", consoleType = "ps2", name = "PS2 OpenSpy", primaryDns = "45.7.228.197", secondaryDns = "0.0.0.0", notes = "Community PS2 online revival", enabled = true });
                    Config.networkPresets.Add(new ConsoleDnsPreset { id = "ps2-psrewired", consoleType = "ps2", name = "PS2 PSRewired", primaryDns = "67.222.156.250", secondaryDns = "0.0.0.0", notes = "SOCOM / Outbreak / Twisted Metal", enabled = true });
                    Config.networkPresets.Add(new ConsoleDnsPreset { id = "xbox-insignia", consoleType = "xbox", name = "Xbox Insignia Live", primaryDns = "46.101.64.175", secondaryDns = "1.1.1.1", notes = "Original Xbox Live replacement", enabled = true });
                }
                SaveConfigLocked();
            }
        }

        public void SaveConfig()
        {
            lock (stateLock) SaveConfigLocked();
        }

        private void SaveConfigLocked()
        {
            try
            {
                string tmp = ConfigFile + ".tmp";
                File.WriteAllText(tmp, json.Serialize(Config), Encoding.UTF8);
                if (File.Exists(ConfigFile)) File.Delete(ConfigFile);
                File.Move(tmp, ConfigFile);
            }
            catch { }
        }

        public string RegenerateToken()
        {
            lock (stateLock)
            {
                Config.adminToken = RandomToken(16);
                SaveConfigLocked();
                return Config.adminToken;
            }
        }

        public void GetStats(out int onlineCount, out int roomCount, out int gameCount, out int colCount, out int dnsCount)
        {
            lock (stateLock)
            {
                onlineCount = peers.Count;
                roomCount = rooms.Count;
                gameCount = Config.games.Count;
                colCount = Config.collections.Count;
                dnsCount = Config.networkPresets.Count;
            }
        }

        private void Log(string msg)
        {
            if (OnLog != null) OnLog("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg);
        }

        private void NotifyStats()
        {
            if (OnStatsChanged != null) OnStatsChanged();
        }

        public void Start(int port)
        {
            if (running) return;
            lock (stateLock)
            {
                Config.port = port;
                SaveConfigLocked();
            }
            listener = new TcpListener(IPAddress.Any, port);
            listener.Start();
            running = true;
            acceptThread = new Thread(AcceptLoop) { IsBackground = true };
            acceptThread.Start();
            Log("Server started on http://0.0.0.0:" + port + " (WS: /ws)");
            NotifyStats();
        }

        public void Stop()
        {
            if (!running) return;
            running = false;
            try { if (listener != null) listener.Stop(); } catch { }
            lock (stateLock)
            {
                foreach (var kv in peers)
                {
                    try { kv.Value.closed = true; kv.Value.client.Close(); } catch { }
                }
                peers.Clear();
                rooms.Clear();
                rpDevices.Clear();
            }
            Log("Server stopped.");
            NotifyStats();
        }

        private void AcceptLoop()
        {
            while (running)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    client.NoDelay = true;
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (!running) break;
                }
            }
        }

        private static string ReadEmbeddedHtml()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using (var s = asm.GetManifestResourceStream("MrtcadeServerGui.index.html"))
                {
                    if (s != null)
                    {
                        using (var sr = new StreamReader(s, Encoding.UTF8)) return sr.ReadToEnd();
                    }
                }
            }
            catch { }
            return "<!doctype html><html><body style='background:#111;color:#eee;font-family:sans-serif;padding:30px'><h1>mrtcade Server GUI</h1><p>Admin dashboard resource missing.</p></body></html>";
        }

        private static bool ReadHttpHeaders(NetworkStream ns, out string method, out string rawPath, out Dictionary<string, string> headers, out byte[] leftover)
        {
            method = "";
            rawPath = "/";
            headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            leftover = new byte[0];
            using (var ms = new MemoryStream())
            {
                byte[] buf = new byte[4096];
                int headerEnd = -1;
                while (ms.Length < 65536)
                {
                    int n = ns.Read(buf, 0, buf.Length);
                    if (n <= 0) return false;
                    ms.Write(buf, 0, n);
                    byte[] arr = ms.ToArray();
                    for (int i = 0; i <= arr.Length - 4; i++)
                    {
                        if (arr[i] == 13 && arr[i + 1] == 10 && arr[i + 2] == 13 && arr[i + 3] == 10)
                        {
                            headerEnd = i;
                            break;
                        }
                    }
                    if (headerEnd >= 0)
                    {
                        string hdrText = Encoding.UTF8.GetString(arr, 0, headerEnd);
                        int bodyStart = headerEnd + 4;
                        leftover = new byte[arr.Length - bodyStart];
                        if (leftover.Length > 0) Buffer.BlockCopy(arr, bodyStart, leftover, 0, leftover.Length);
                        string[] lines = hdrText.Split(new[] { "\r\n" }, StringSplitOptions.None);
                        if (lines.Length == 0) return false;
                        string[] reqLine = lines[0].Split(' ');
                        if (reqLine.Length < 2) return false;
                        method = reqLine[0].Trim().ToUpperInvariant();
                        rawPath = reqLine[1].Trim();
                        for (int k = 1; k < lines.Length; k++)
                        {
                            int idx = lines[k].IndexOf(':');
                            if (idx > 0)
                            {
                                headers[lines[k].Substring(0, idx).Trim()] = lines[k].Substring(idx + 1).Trim();
                            }
                        }
                        return true;
                    }
                }
            }
            return false;
        }

        private static byte[] ReadExactBody(NetworkStream ns, byte[] leftover, long contentLength, long maxBytes)
        {
            if (contentLength <= 0) return new byte[0];
            if (contentLength > maxBytes) throw new InvalidOperationException("Payload too large");
            byte[] data = new byte[contentLength];
            int have = Math.Min(leftover.Length, (int)contentLength);
            if (have > 0) Buffer.BlockCopy(leftover, 0, data, 0, have);
            while (have < contentLength)
            {
                int n = ns.Read(data, have, (int)contentLength - have);
                if (n <= 0) break;
                have += n;
            }
            return data;
        }

        private static void WriteHttpResponse(NetworkStream ns, int status, string reason, string contentType, byte[] body)
        {
            string hdr =
                "HTTP/1.1 " + status + " " + reason + "\r\n" +
                "Content-Type: " + contentType + "\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Headers: Content-Type, Authorization, x-file-name\r\n" +
                "Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\n" +
                "Connection: close\r\n\r\n";
            byte[] hBytes = Encoding.ASCII.GetBytes(hdr);
            ns.Write(hBytes, 0, hBytes.Length);
            if (body.Length > 0) ns.Write(body, 0, body.Length);
            ns.Flush();
        }

        private void WriteJson(NetworkStream ns, int status, object obj)
        {
            string s = json.Serialize(obj);
            WriteHttpResponse(ns, status, status == 200 ? "OK" : status == 204 ? "No Content" : "Error", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(s));
        }

        private bool IsAdmin(Dictionary<string, string> headers)
        {
            string auth;
            if (!headers.TryGetValue("Authorization", out auth)) return false;
            if (!auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return false;
            string tok = auth.Substring(7).Trim();
            lock (stateLock) return !string.IsNullOrEmpty(tok) && tok == Config.adminToken;
        }

        private static string DictStr(Dictionary<string, object> d, string key, string defVal)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null) return Convert.ToString(v);
            return defVal;
        }

        private static long DictLong(Dictionary<string, object> d, string key, long defVal)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                long res;
                if (long.TryParse(Convert.ToString(v), out res)) return res;
            }
            return defVal;
        }

        private static bool DictBool(Dictionary<string, object> d, string key, bool defVal)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                bool b;
                if (bool.TryParse(Convert.ToString(v), out b)) return b;
            }
            return defVal;
        }

        private void HandleClient(object state)
        {
            TcpClient client = (TcpClient)state;
            try
            {
                client.ReceiveTimeout = 30000;
                NetworkStream ns = client.GetStream();
                string method, rawPath;
                Dictionary<string, string> headers;
                byte[] leftover;
                if (!ReadHttpHeaders(ns, out method, out rawPath, out headers, out leftover))
                {
                    client.Close();
                    return;
                }

                string upgrade;
                if (headers.TryGetValue("Upgrade", out upgrade) && upgrade.Equals("websocket", StringComparison.OrdinalIgnoreCase))
                {
                    client.ReceiveTimeout = 0;
                    HandleWebSocket(client, ns, headers);
                    return;
                }

                string pathname = rawPath;
                int qIdx = pathname.IndexOf('?');
                if (qIdx >= 0) pathname = pathname.Substring(0, qIdx);

                if (method == "OPTIONS")
                {
                    WriteHttpResponse(ns, 204, "No Content", "text/plain", new byte[0]);
                    client.Close();
                    return;
                }

                long contentLength = 0;
                string clStr;
                if (headers.TryGetValue("Content-Length", out clStr)) long.TryParse(clStr, out contentLength);

                if (pathname == "/api/health" || pathname == "/api/online")
                {
                    int o, r, g, c, d;
                    GetStats(out o, out r, out g, out c, out d);
                    lock (stateLock)
                    {
                        WriteJson(ns, 200, new Dictionary<string, object>
                        {
                            { "ok", true },
                            { "name", Config.branding.name },
                            { "accent", Config.branding.accent },
                            { "online", o },
                            { "onlineCount", o },
                            { "rooms", r },
                            { "games", g },
                            { "collections", c },
                            { "networkPresets", d }
                        });
                    }
                    client.Close();
                    return;
                }

                if (pathname == "/api/site-info")
                {
                    int o, r, g, c, d;
                    GetStats(out o, out r, out g, out c, out d);
                    lock (stateLock)
                    {
                        WriteJson(ns, 200, new Dictionary<string, object>
                        {
                            { "ok", true },
                            { "name", Config.branding.name },
                            { "accent", Config.branding.accent },
                            { "version", "3.4.0" },
                            { "onlineCount", o },
                            { "activeRooms", r },
                            { "networkPresets", d }
                        });
                    }
                    client.Close();
                    return;
                }

                if (pathname == "/api/lobby")
                {
                    WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "rooms", BuildRoomList() } });
                    client.Close();
                    return;
                }

                if (pathname == "/api/network-presets" && method == "GET")
                {
                    var enabledList = new List<ConsoleDnsPreset>();
                    lock (stateLock)
                    {
                        for (int i = 0; i < Config.networkPresets.Count; i++)
                        {
                            if (Config.networkPresets[i].enabled) enabledList.Add(Config.networkPresets[i]);
                        }
                        WriteJson(ns, 200, new Dictionary<string, object>
                        {
                            { "ok", true },
                            { "serverName", Config.branding.name },
                            { "presets", enabledList }
                        });
                    }
                    client.Close();
                    return;
                }

                if (pathname.StartsWith("/api/library/") && method == "GET")
                {
                    string key = Uri.UnescapeDataString(pathname.Substring("/api/library/".Length)).Trim();
                    lock (stateLock)
                    {
                        CollectionConfig col = null;
                        for (int i = 0; i < Config.collections.Count; i++)
                        {
                            if (string.Equals(Config.collections[i].key, key, StringComparison.OrdinalIgnoreCase))
                            {
                                col = Config.collections[i];
                                break;
                            }
                        }
                        if (col == null)
                        {
                            WriteJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "Library key not found." } });
                            client.Close();
                            return;
                        }
                        var gamesOut = new List<Dictionary<string, object>>();
                        for (int i = 0; i < Config.games.Count; i++)
                        {
                            GameEntry ge = Config.games[i];
                            if (!string.Equals(ge.libraryKey, col.key, StringComparison.OrdinalIgnoreCase)) continue;
                            gamesOut.Add(new Dictionary<string, object>
                            {
                                { "id", ge.id },
                                { "title", ge.title },
                                { "consoleType", ge.consoleType },
                                { "libraryKey", ge.libraryKey },
                                { "coverUrl", ge.coverUrl },
                                { "size", ge.size },
                                { "downloadUrl", !string.IsNullOrEmpty(ge.storedFile) ? "/api/files/" + Uri.EscapeDataString(ge.storedFile) : ge.externalUrl }
                            });
                        }
                        WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "collection", col }, { "games", gamesOut } });
                    }
                    client.Close();
                    return;
                }

                if (pathname.StartsWith("/api/files/") && method == "GET")
                {
                    string safe = Path.GetFileName(Uri.UnescapeDataString(pathname.Substring("/api/files/".Length)));
                    string full = Path.Combine(FilesDir, safe);
                    if (!File.Exists(full))
                    {
                        WriteHttpResponse(ns, 404, "Not Found", "text/plain", Encoding.UTF8.GetBytes("Not found"));
                        client.Close();
                        return;
                    }
                    byte[] fbytes = File.ReadAllBytes(full);
                    WriteHttpResponse(ns, 200, "OK", "application/octet-stream", fbytes);
                    client.Close();
                    return;
                }

                if (pathname.StartsWith("/api/admin/"))
                {
                    if (!IsAdmin(headers))
                    {
                        WriteJson(ns, 401, new Dictionary<string, object> { { "ok", false }, { "error", "Invalid admin token." } });
                        client.Close();
                        return;
                    }

                    if (pathname == "/api/admin/state" && method == "GET")
                    {
                        lock (stateLock)
                        {
                            WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "config", Config }, { "rooms", BuildRoomList() } });
                        }
                        client.Close();
                        return;
                    }

                    if (pathname == "/api/admin/games/upload" && method == "POST")
                    {
                        string rawName;
                        if (!headers.TryGetValue("x-file-name", out rawName) || string.IsNullOrEmpty(rawName)) rawName = "game.rom";
                        rawName = Uri.UnescapeDataString(rawName);
                        string ext = Path.GetExtension(rawName);
                        if (string.IsNullOrEmpty(ext)) ext = ".rom";
                        string stored = NowMs() + "-" + RandomToken(6) + ext.ToLowerInvariant();
                        byte[] fileData = ReadExactBody(ns, leftover, contentLength, 256L * 1024L * 1024L);
                        File.WriteAllBytes(Path.Combine(FilesDir, stored), fileData);
                        Log("Uploaded ROM file: " + rawName + " (" + fileData.Length + " bytes)");
                        WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "storedFile", stored }, { "fileName", rawName }, { "size", fileData.Length } });
                        client.Close();
                        return;
                    }

                    byte[] bodyBytes = ReadExactBody(ns, leftover, contentLength, 4 * 1024 * 1024);
                    Dictionary<string, object> bodyObj = null;
                    if (bodyBytes.Length > 0)
                    {
                        try { bodyObj = json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(bodyBytes)); } catch { }
                    }

                    if (pathname == "/api/admin/branding" && method == "POST")
                    {
                        lock (stateLock)
                        {
                            string nm = DictStr(bodyObj, "name", Config.branding.name).Trim();
                            if (nm.Length > 0) Config.branding.name = nm.Length > 60 ? nm.Substring(0, 60) : nm;
                            string ac = DictStr(bodyObj, "accent", Config.branding.accent).Trim();
                            if (ac.StartsWith("#") && ac.Length == 7) Config.branding.accent = ac;
                            SaveConfigLocked();
                            WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "branding", Config.branding } });
                        }
                        NotifyStats();
                        client.Close();
                        return;
                    }

                    if (pathname == "/api/admin/collections" && method == "POST")
                    {
                        string key = DictStr(bodyObj, "key", "").Trim();
                        StringBuilder clean = new StringBuilder();
                        for (int i = 0; i < key.Length && clean.Length < 32; i++)
                        {
                            char ch = key[i];
                            if (char.IsLetterOrDigit(ch) || ch == '-' || ch == '_') clean.Append(ch);
                        }
                        key = clean.ToString();
                        if (key.Length == 0)
                        {
                            WriteJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Key required." } });
                            client.Close();
                            return;
                        }
                        lock (stateLock)
                        {
                            var col = new CollectionConfig
                            {
                                key = key,
                                name = DictStr(bodyObj, "name", key),
                                visibility = DictStr(bodyObj, "visibility", "public") == "public" ? "public" : "key-only",
                                accent = DictStr(bodyObj, "accent", Config.branding.accent)
                            };
                            int idx = -1;
                            for (int i = 0; i < Config.collections.Count; i++) if (Config.collections[i].key == key) { idx = i; break; }
                            if (idx >= 0) Config.collections[idx] = col; else Config.collections.Add(col);
                            SaveConfigLocked();
                            WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "collection", col } });
                        }
                        NotifyStats();
                        client.Close();
                        return;
                    }

                    if (pathname.StartsWith("/api/admin/collections/") && method == "DELETE")
                    {
                        string key = Uri.UnescapeDataString(pathname.Substring("/api/admin/collections/".Length));
                        lock (stateLock)
                        {
                            if (key != "main")
                            {
                                for (int i = Config.collections.Count - 1; i >= 0; i--)
                                    if (Config.collections[i].key == key) Config.collections.RemoveAt(i);
                                SaveConfigLocked();
                            }
                        }
                        NotifyStats();
                        WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                        client.Close();
                        return;
                    }

                    if (pathname == "/api/admin/games" && method == "POST")
                    {
                        lock (stateLock)
                        {
                            var ge = new GameEntry
                            {
                                id = "g-" + RandomToken(8),
                                title = DictStr(bodyObj, "title", "Untitled"),
                                consoleType = DictStr(bodyObj, "consoleType", "nes").ToLowerInvariant(),
                                libraryKey = DictStr(bodyObj, "libraryKey", "main"),
                                storedFile = DictStr(bodyObj, "storedFile", ""),
                                externalUrl = DictStr(bodyObj, "externalUrl", ""),
                                coverUrl = DictStr(bodyObj, "coverUrl", ""),
                                size = DictLong(bodyObj, "size", 0),
                                createdAt = NowMs()
                            };
                            Config.games.Insert(0, ge);
                            SaveConfigLocked();
                            Log("Added game: " + ge.title + " (" + ge.consoleType + ")");
                            WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "game", ge } });
                        }
                        NotifyStats();
                        client.Close();
                        return;
                    }

                    if (pathname.StartsWith("/api/admin/games/") && method == "DELETE")
                    {
                        string id = Uri.UnescapeDataString(pathname.Substring("/api/admin/games/".Length));
                        lock (stateLock)
                        {
                            for (int i = Config.games.Count - 1; i >= 0; i--)
                            {
                                if (Config.games[i].id == id)
                                {
                                    Config.games.RemoveAt(i);
                                    break;
                                }
                            }
                            SaveConfigLocked();
                        }
                        NotifyStats();
                        WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                        client.Close();
                        return;
                    }

                    if (pathname == "/api/admin/friends" && method == "POST")
                    {
                        string nm = DictStr(bodyObj, "name", "").Trim();
                        lock (stateLock)
                        {
                            if (nm.Length > 0 && !Config.friends.Contains(nm))
                            {
                                Config.friends.Add(nm);
                                SaveConfigLocked();
                            }
                            WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "friends", Config.friends } });
                        }
                        client.Close();
                        return;
                    }

                    if (pathname.StartsWith("/api/admin/friends/") && method == "DELETE")
                    {
                        string nm = Uri.UnescapeDataString(pathname.Substring("/api/admin/friends/".Length));
                        lock (stateLock)
                        {
                            Config.friends.Remove(nm);
                            SaveConfigLocked();
                        }
                        WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                        client.Close();
                        return;
                    }

                    if (pathname == "/api/admin/network-presets" && method == "POST")
                    {
                        string pid = DictStr(bodyObj, "id", "").Trim();
                        if (string.IsNullOrEmpty(pid)) pid = "dns-" + RandomToken(6);
                        string conType = DictStr(bodyObj, "consoleType", "ps2").Trim().ToLowerInvariant();
                        string pName = DictStr(bodyObj, "name", "").Trim();
                        string pri = DictStr(bodyObj, "primaryDns", "").Trim();
                        string sec = DictStr(bodyObj, "secondaryDns", "0.0.0.0").Trim();
                        string notes = DictStr(bodyObj, "notes", "").Trim();
                        bool en = DictBool(bodyObj, "enabled", true);
                        if (string.IsNullOrEmpty(pName) || string.IsNullOrEmpty(pri))
                        {
                            WriteJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Name and Primary DNS required." } });
                            client.Close();
                            return;
                        }
                        var entry = new ConsoleDnsPreset
                        {
                            id = pid,
                            consoleType = conType,
                            name = pName,
                            primaryDns = pri,
                            secondaryDns = sec,
                            notes = notes,
                            enabled = en
                        };
                        lock (stateLock)
                        {
                            int idx = -1;
                            for (int i = 0; i < Config.networkPresets.Count; i++)
                            {
                                if (Config.networkPresets[i].id == pid) { idx = i; break; }
                            }
                            if (idx >= 0) Config.networkPresets[idx] = entry;
                            else Config.networkPresets.Add(entry);
                            SaveConfigLocked();
                            Log("Saved DNS preset: " + entry.name + " (" + entry.consoleType + " -> " + entry.primaryDns + ")");
                            WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "preset", entry } });
                        }
                        NotifyStats();
                        client.Close();
                        return;
                    }

                    if (pathname.StartsWith("/api/admin/network-presets/") && method == "DELETE")
                    {
                        string pid = Uri.UnescapeDataString(pathname.Substring("/api/admin/network-presets/".Length));
                        lock (stateLock)
                        {
                            for (int i = Config.networkPresets.Count - 1; i >= 0; i--)
                            {
                                if (Config.networkPresets[i].id == pid) Config.networkPresets.RemoveAt(i);
                            }
                            SaveConfigLocked();
                        }
                        NotifyStats();
                        WriteJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                        client.Close();
                        return;
                    }
                }

                string html = ReadEmbeddedHtml();
                WriteHttpResponse(ns, 200, "OK", "text/html; charset=utf-8", Encoding.UTF8.GetBytes(html));
                client.Close();
            }
            catch
            {
                try { client.Close(); } catch { }
            }
        }

        private List<Dictionary<string, object>> BuildRoomList()
        {
            var list = new List<Dictionary<string, object>>();
            lock (stateLock)
            {
                foreach (var kv in rooms)
                {
                    NetRoom r = kv.Value;
                    if (!r.isPublic) continue;
                    list.Add(new Dictionary<string, object>
                    {
                        { "code", r.code },
                        { "romName", r.romName },
                        { "consoleType", r.consoleType },
                        { "hostName", r.hostName },
                        { "players", r.guest != null ? 2 : 1 },
                        { "spectators", r.spectators.Count },
                        { "createdAt", r.createdAt }
                    });
                }
            }
            return list;
        }

        // ---- RFC 6455 WebSocket Signaling Relay ----
        private void HandleWebSocket(TcpClient client, NetworkStream ns, Dictionary<string, string> headers)
        {
            string wsKey;
            if (!headers.TryGetValue("Sec-WebSocket-Key", out wsKey)) { client.Close(); return; }
            string accept;
            using (var sha = SHA1.Create())
            {
                byte[] hash = sha.ComputeHash(Encoding.ASCII.GetBytes(wsKey.Trim() + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"));
                accept = Convert.ToBase64String(hash);
            }
            string resp =
                "HTTP/1.1 101 Switching Protocols\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
            byte[] rBytes = Encoding.ASCII.GetBytes(resp);
            ns.Write(rBytes, 0, rBytes.Length);
            ns.Flush();

            var peer = new WsPeer { client = client, stream = ns };
            lock (stateLock) peers[peer.id] = peer;
            NotifyStats();

            try
            {
                while (running && !peer.closed)
                {
                    string text = ReadWsTextFrame(ns);
                    if (text == null) break;
                    if (text.Length > 0) HandleWsMessage(peer, text);
                }
            }
            catch { }
            finally
            {
                CleanupPeer(peer);
                try { client.Close(); } catch { }
            }
        }

        private static int ReadExact(NetworkStream ns, byte[] buf, int offset, int count)
        {
            int got = 0;
            while (got < count)
            {
                int n = ns.Read(buf, offset + got, count - got);
                if (n <= 0) return -1;
                got += n;
            }
            return got;
        }

        private static string ReadWsTextFrame(NetworkStream ns)
        {
            byte[] hdr = new byte[2];
            if (ReadExact(ns, hdr, 0, 2) < 0) return null;
            int opcode = hdr[0] & 0x0F;
            bool masked = (hdr[1] & 0x80) != 0;
            long len = hdr[1] & 0x7F;
            if (len == 126)
            {
                byte[] ext = new byte[2];
                if (ReadExact(ns, ext, 0, 2) < 0) return null;
                len = (ext[0] << 8) | ext[1];
            }
            else if (len == 127)
            {
                byte[] ext = new byte[8];
                if (ReadExact(ns, ext, 0, 8) < 0) return null;
                len = 0;
                for (int i = 0; i < 8; i++) len = (len << 8) | ext[i];
            }
            if (len > 4 * 1024 * 1024) return null;
            byte[] mask = new byte[4];
            if (masked && ReadExact(ns, mask, 0, 4) < 0) return null;
            byte[] payload = new byte[len];
            if (len > 0 && ReadExact(ns, payload, 0, (int)len) < 0) return null;
            if (masked) for (int i = 0; i < payload.Length; i++) payload[i] ^= mask[i & 3];
            if (opcode == 8) return null; // close
            if (opcode == 9) return ""; // ping
            if (opcode == 10) return ""; // pong
            return Encoding.UTF8.GetString(payload);
        }

        private void SendWs(WsPeer peer, object obj)
        {
            if (peer == null || peer.closed) return;
            try
            {
                byte[] payload = Encoding.UTF8.GetBytes(json.Serialize(obj));
                using (var ms = new MemoryStream())
                {
                    ms.WriteByte(0x81);
                    if (payload.Length < 126)
                    {
                        ms.WriteByte((byte)payload.Length);
                    }
                    else if (payload.Length <= 65535)
                    {
                        ms.WriteByte(126);
                        ms.WriteByte((byte)((payload.Length >> 8) & 0xFF));
                        ms.WriteByte((byte)(payload.Length & 0xFF));
                    }
                    else
                    {
                        ms.WriteByte(127);
                        long l = payload.Length;
                        for (int i = 7; i >= 0; i--) ms.WriteByte((byte)((l >> (i * 8)) & 0xFF));
                    }
                    ms.Write(payload, 0, payload.Length);
                    byte[] frame = ms.ToArray();
                    lock (peer.writeLock)
                    {
                        peer.stream.Write(frame, 0, frame.Length);
                        peer.stream.Flush();
                    }
                }
            }
            catch
            {
                peer.closed = true;
            }
        }

        private void HandleWsMessage(WsPeer peer, string raw)
        {
            Dictionary<string, object> msg;
            try { msg = json.Deserialize<Dictionary<string, object>>(raw); } catch { return; }
            if (msg == null) return;
            string type = DictStr(msg, "type", "");

            if (type == "PING")
            {
                SendWs(peer, new Dictionary<string, object> { { "type", "PONG" } });
                return;
            }

            if (type == "HOST_ROOM")
            {
                string code = RandomRoomCode(6);
                var room = new NetRoom
                {
                    code = code,
                    romName = DictStr(msg, "romName", "Game"),
                    consoleType = DictStr(msg, "consoleType", "nes"),
                    hostName = DictStr(msg, "hostName", "Host"),
                    isPublic = DictBool(msg, "isPublic", true),
                    offerSdp = DictStr(msg, "offer", ""),
                    host = peer,
                    createdAt = NowMs()
                };
                lock (stateLock)
                {
                    rooms[code] = room;
                    peer.roomCode = code;
                    peer.role = "host";
                }
                Log("Room hosted: " + code + " (" + room.romName + ")");
                SendWs(peer, new Dictionary<string, object> { { "type", "ROOM_HOSTED" }, { "roomCode", code }, { "code", code } });
                NotifyStats();
                return;
            }

            if (type == "JOIN_ROOM")
            {
                string code = DictStr(msg, "roomCode", DictStr(msg, "code", "")).Trim().ToUpperInvariant();
                NetRoom room;
                lock (stateLock)
                {
                    if (!rooms.TryGetValue(code, out room) || room.guest != null)
                    {
                        SendWs(peer, new Dictionary<string, object> { { "type", "ERROR" }, { "message", "Room not found or full." } });
                        return;
                    }
                    room.guest = peer;
                    peer.roomCode = code;
                    peer.role = "guest";
                }
                SendWs(peer, new Dictionary<string, object>
                {
                    { "type", "ROOM_JOINED" },
                    { "roomCode", code },
                    { "offer", room.offerSdp },
                    { "romName", room.romName },
                    { "consoleType", room.consoleType },
                    { "hostName", room.hostName }
                });
                SendWs(room.host, new Dictionary<string, object> { { "type", "GUEST_JOINED" }, { "roomCode", code }, { "guestName", DictStr(msg, "guestName", "Guest") } });
                NotifyStats();
                return;
            }

            if (type == "GUEST_ANSWER")
            {
                string code = peer.roomCode ?? DictStr(msg, "roomCode", "");
                NetRoom room;
                lock (stateLock) rooms.TryGetValue(code, out room);
                if (room != null && room.host != null)
                {
                    SendWs(room.host, new Dictionary<string, object> { { "type", "GUEST_ANSWER" }, { "answer", DictStr(msg, "answer", "") } });
                }
                return;
            }

            if (type == "ICE_CANDIDATE")
            {
                NetRoom room = null;
                lock (stateLock) if (peer.roomCode != null) rooms.TryGetValue(peer.roomCode, out room);
                if (room != null)
                {
                    WsPeer target = peer == room.host ? room.guest : room.host;
                    if (target != null) SendWs(target, msg);
                }
                return;
            }

            if (type == "SPECTATE_JOIN")
            {
                string code = DictStr(msg, "roomCode", DictStr(msg, "code", "")).Trim().ToUpperInvariant();
                NetRoom room;
                lock (stateLock)
                {
                    if (!rooms.TryGetValue(code, out room))
                    {
                        SendWs(peer, new Dictionary<string, object> { { "type", "ERROR" }, { "message", "Room not found." } });
                        return;
                    }
                    room.spectators.Add(peer);
                    peer.roomCode = code;
                    peer.role = "spectator";
                }
                SendWs(room.host, new Dictionary<string, object> { { "type", "SPECTATOR_JOINED" }, { "spectatorId", peer.id }, { "roomCode", code } });
                return;
            }

            if (type == "SPECTATE_OFFER" || type == "SPECTATE_ANSWER" || type == "SPECTATE_ICE")
            {
                string targetId = DictStr(msg, "spectatorId", "");
                NetRoom room = null;
                WsPeer target = null;
                lock (stateLock)
                {
                    if (peer.roomCode != null) rooms.TryGetValue(peer.roomCode, out room);
                    if (room != null)
                    {
                        if (peer == room.host) peers.TryGetValue(targetId, out target);
                        else target = room.host;
                    }
                }
                if (target != null)
                {
                    msg["spectatorId"] = peer.role == "spectator" ? peer.id : targetId;
                    SendWs(target, msg);
                }
                return;
            }

            if (type == "RP_DEVICE_ONLINE")
            {
                string devId = DictStr(msg, "deviceId", peer.id);
                lock (stateLock)
                {
                    peer.deviceId = devId;
                    peer.deviceName = DictStr(msg, "deviceName", "PC");
                    peer.devicePlatform = DictStr(msg, "platform", "windows");
                    peer.userId = DictStr(msg, "userId", "");
                    rpDevices[devId] = peer;
                }
                SendWs(peer, new Dictionary<string, object> { { "type", "RP_DEVICE_ACK" }, { "deviceId", devId } });
                return;
            }

            if (type == "RP_PAIR_CREATE")
            {
                string code = RandomRoomCode(6);
                string devId = peer.deviceId ?? DictStr(msg, "deviceId", peer.id);
                lock (stateLock)
                {
                    rpPairs[code] = new PairCodeEntry { code = code, hostDeviceId = devId, hostName = peer.deviceName ?? "Host PC", expiresAt = NowMs() + 600000 };
                }
                SendWs(peer, new Dictionary<string, object> { { "type", "RP_PAIR_CODE" }, { "code", code } });
                return;
            }

            if (type == "RP_PAIR_CLAIM")
            {
                string code = DictStr(msg, "code", "").Trim().ToUpperInvariant();
                PairCodeEntry entry;
                WsPeer hostPeer = null;
                lock (stateLock)
                {
                    if (rpPairs.TryGetValue(code, out entry))
                    {
                        rpPairs.Remove(code);
                        rpDevices.TryGetValue(entry.hostDeviceId, out hostPeer);
                    }
                }
                if (entry == null || hostPeer == null)
                {
                    SendWs(peer, new Dictionary<string, object> { { "type", "RP_ERROR" }, { "error", "Invalid or expired pairing code." } });
                    return;
                }
                string clientDevId = peer.deviceId ?? DictStr(msg, "deviceId", peer.id);
                SendWs(peer, new Dictionary<string, object> { { "type", "RP_PAIRED" }, { "peerDeviceId", hostPeer.deviceId }, { "peerName", hostPeer.deviceName ?? "Host PC" }, { "peerPlatform", hostPeer.devicePlatform ?? "windows" } });
                SendWs(hostPeer, new Dictionary<string, object> { { "type", "RP_PAIRED" }, { "peerDeviceId", clientDevId }, { "peerName", peer.deviceName ?? "Device" }, { "peerPlatform", peer.devicePlatform ?? "android" } });
                return;
            }

            if (type == "RP_SIGNAL")
            {
                string targetDev = DictStr(msg, "targetDeviceId", "");
                WsPeer target = null;
                lock (stateLock) rpDevices.TryGetValue(targetDev, out target);
                if (target != null)
                {
                    msg["fromDeviceId"] = peer.deviceId ?? peer.id;
                    SendWs(target, msg);
                }
                return;
            }

            if (type == "LEAVE_ROOM")
            {
                RemovePeerFromRoom(peer);
            }
        }

        private void RemovePeerFromRoom(WsPeer peer)
        {
            NetRoom room = null;
            bool wasHost = false;
            WsPeer notifyTarget = null;
            lock (stateLock)
            {
                if (peer.roomCode != null && rooms.TryGetValue(peer.roomCode, out room))
                {
                    if (room.host == peer)
                    {
                        wasHost = true;
                        notifyTarget = room.guest;
                        rooms.Remove(room.code);
                    }
                    else if (room.guest == peer)
                    {
                        room.guest = null;
                        notifyTarget = room.host;
                    }
                    else
                    {
                        room.spectators.Remove(peer);
                    }
                }
                peer.roomCode = null;
                peer.role = null;
            }
            if (notifyTarget != null)
            {
                SendWs(notifyTarget, new Dictionary<string, object> { { "type", "PEER_LEFT" }, { "wasHost", wasHost } });
            }
            NotifyStats();
        }

        private void CleanupPeer(WsPeer peer)
        {
            RemovePeerFromRoom(peer);
            lock (stateLock)
            {
                peers.Remove(peer.id);
                if (peer.deviceId != null)
                {
                    WsPeer cur;
                    if (rpDevices.TryGetValue(peer.deviceId, out cur) && cur == peer) rpDevices.Remove(peer.deviceId);
                }
            }
            NotifyStats();
        }
    }

    public class MainForm : Form
    {
        private readonly CoreServer server = new CoreServer();
        private TextBox txtPort, txtName, txtToken, txtLog;
        private Label lblStatus, lblUrls, lblStats;
        private Button btnToggle, btnOpenWeb, btnOpenDns, btnCopyToken, btnRegenToken, btnOpenData;

        public MainForm()
        {
            Text = "mrtcade Self-Host Server GUI · v3.4.0";
            Size = new Size(760, 580);
            MinimumSize = new Size(680, 520);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(16, 15, 14);
            ForeColor = Color.FromArgb(238, 232, 220);
            Font = new Font("Segoe UI", 9.5f);

            var top = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = Color.FromArgb(24, 22, 20), Padding = new Padding(16, 12, 16, 10) };
            var lblTitle = new Label { Text = "mrtcade Self-Host Server", Font = new Font("Segoe UI", 14f, FontStyle.Bold), ForeColor = Color.FromArgb(255, 106, 43), AutoSize = true, Location = new Point(16, 10) };
            lblStatus = new Label { Text = "● Stopped", Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), ForeColor = Color.FromArgb(170, 160, 148), AutoSize = true, Location = new Point(18, 38) };
            btnToggle = MakeBtn("Start Server", Color.FromArgb(255, 106, 43), Color.FromArgb(24, 11, 4), new Point(595, 16), 130);
            btnToggle.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnToggle.Click += (s, e) => ToggleServer();
            top.Controls.AddRange(new Control[] { lblTitle, lblStatus, btnToggle });

            var cfg = new Panel { Dock = DockStyle.Top, Height = 190, Padding = new Padding(16, 12, 16, 8) };
            cfg.Controls.Add(MakeLbl("Server Name", 16, 12));
            txtName = MakeInput(server.Config.branding.name, 16, 32, 290);
            cfg.Controls.Add(MakeLbl("Port", 322, 12));
            txtPort = MakeInput(server.Config.port.ToString(), 322, 32, 90);

            cfg.Controls.Add(MakeLbl("Admin Token (for Web Admin Dashboard)", 16, 68));
            txtToken = MakeInput(server.Config.adminToken, 16, 88, 396);
            txtToken.ReadOnly = true;

            btnCopyToken = MakeBtn("Copy Token", Color.FromArgb(38, 35, 31), ForeColor, new Point(424, 86), 110);
            btnCopyToken.Click += (s, e) => { Clipboard.SetText(txtToken.Text); AppendLog("Admin token copied to clipboard."); };
            btnRegenToken = MakeBtn("Regenerate", Color.FromArgb(38, 35, 31), ForeColor, new Point(542, 86), 110);
            btnRegenToken.Click += (s, e) => { txtToken.Text = server.RegenerateToken(); AppendLog("Generated new Admin Token."); };

            lblUrls = new Label { Location = new Point(16, 126), Size = new Size(700, 22), ForeColor = Color.FromArgb(156, 148, 135), Font = new Font("Consolas", 9.2f) };
            btnOpenWeb = MakeBtn("Open Web Admin", Color.FromArgb(38, 35, 31), ForeColor, new Point(16, 152), 130);
            btnOpenWeb.Click += (s, e) => { try { Process.Start("http://localhost:" + server.Config.port); } catch { } };
            btnOpenDns = MakeBtn("Console DNS", Color.FromArgb(38, 35, 31), Color.FromArgb(255, 166, 98), new Point(154, 152), 112);
            btnOpenDns.Click += (s, e) => { try { Process.Start("http://localhost:" + server.Config.port + "#dns-card"); } catch { } };
            btnOpenData = MakeBtn("Open Data Folder", Color.FromArgb(38, 35, 31), ForeColor, new Point(274, 152), 132);
            btnOpenData.Click += (s, e) => { try { Process.Start("explorer.exe", server.DataDir); } catch { } };
            lblStats = new Label { Location = new Point(414, 158), Size = new Size(306, 22), ForeColor = Color.FromArgb(52, 211, 153), Font = new Font("Consolas", 9.0f, FontStyle.Bold), TextAlign = ContentAlignment.MiddleRight };

            cfg.Controls.AddRange(new Control[] { txtName, txtPort, txtToken, btnCopyToken, btnRegenToken, lblUrls, btnOpenWeb, btnOpenDns, btnOpenData, lblStats });

            txtLog = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.FromArgb(11, 10, 9),
                ForeColor = Color.FromArgb(215, 208, 195),
                Font = new Font("Consolas", 9.2f),
                BorderStyle = BorderStyle.FixedSingle
            };
            var logWrap = new Panel { Dock = DockStyle.Fill, Padding = new Padding(16, 4, 16, 16) };
            logWrap.Controls.Add(txtLog);

            Controls.Add(logWrap);
            Controls.Add(cfg);
            Controls.Add(top);

            server.OnLog = AppendLog;
            server.OnStatsChanged = UpdateStats;
            FormClosing += (s, e) => server.Stop();

            UpdateUrls(server.Config.port);
            UpdateStats();
            ToggleServer();
        }

        private Label MakeLbl(string text, int x, int y)
        {
            return new Label { Text = text, Location = new Point(x, y), AutoSize = true, ForeColor = Color.FromArgb(156, 148, 135), Font = new Font("Segoe UI", 8.5f, FontStyle.Bold) };
        }

        private TextBox MakeInput(string text, int x, int y, int w)
        {
            return new TextBox { Text = text, Location = new Point(x, y), Width = w, BackColor = Color.FromArgb(24, 22, 20), ForeColor = ForeColor, BorderStyle = BorderStyle.FixedSingle };
        }

        private Button MakeBtn(string text, Color bg, Color fg, Point loc, int w)
        {
            var b = new Button { Text = text, BackColor = bg, ForeColor = fg, Location = loc, Size = new Size(w, 30), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9f, FontStyle.Bold) };
            b.FlatAppearance.BorderColor = Color.FromArgb(55, 50, 44);
            return b;
        }

        private static string GetLanIp()
        {
            try
            {
                var host = Dns.GetHostEntry(Dns.GetHostName());
                for (int i = 0; i < host.AddressList.Length; i++)
                {
                    if (host.AddressList[i].AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(host.AddressList[i]))
                        return host.AddressList[i].ToString();
                }
            }
            catch { }
            return "127.0.0.1";
        }

        private void UpdateUrls(int port)
        {
            lblUrls.Text = "Local: http://localhost:" + port + "   |   LAN: http://" + GetLanIp() + ":" + port + "   |   Library Key: main@" + GetLanIp() + ":" + port;
        }

        private void UpdateStats()
        {
            if (InvokeRequired) { try { BeginInvoke((Action)UpdateStats); } catch { } return; }
            int o, r, g, c, d;
            server.GetStats(out o, out r, out g, out c, out d);
            lblStats.Text = "Online: " + o + "  Rooms: " + r + "  Games: " + g + "  Keys: " + c + "  DNS: " + d;
        }

        private void AppendLog(string line)
        {
            if (InvokeRequired) { try { BeginInvoke((Action<string>)AppendLog, line); } catch { } return; }
            txtLog.AppendText(line + Environment.NewLine);
        }

        private void ToggleServer()
        {
            if (server.IsRunning)
            {
                server.Stop();
                lblStatus.Text = "● Stopped";
                lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                btnToggle.Text = "Start Server";
                txtPort.Enabled = true;
                txtName.Enabled = true;
            }
            else
            {
                int port;
                if (!int.TryParse(txtPort.Text.Trim(), out port) || port < 1024 || port > 65535)
                {
                    MessageBox.Show("Enter a valid port between 1024 and 65535.", "Invalid Port", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                server.Config.branding.name = string.IsNullOrEmpty(txtName.Text.Trim()) ? "My mrtcade Server" : txtName.Text.Trim();
                server.SaveConfig();
                try
                {
                    server.Start(port);
                    UpdateUrls(port);
                    lblStatus.Text = "● Running on Port " + port;
                    lblStatus.ForeColor = Color.FromArgb(52, 211, 153);
                    btnToggle.Text = "Stop Server";
                    txtPort.Enabled = false;
                    txtName.Enabled = false;
                }
                catch (Exception ex)
                {
                    MessageBox.Show("Could not bind port " + port + ": " + ex.Message, "Start Failed", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            }
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
