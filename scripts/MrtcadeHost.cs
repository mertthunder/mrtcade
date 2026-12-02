using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("mrtcade")]
[assembly: AssemblyDescription("mrtcade — Hibrit Retro & Tarayıcı Oyun İstasyonu")]
[assembly: AssemblyProduct("mrtcade")]
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyFileVersion("1.3.0.0")]

namespace MrtcadeHost
{
    internal enum BootChoice
    {
        None = 0,
        DesktopApp = 1,
        BrowserHtml = 2
    }

    internal sealed class BootSelectorForm : Form
    {
        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateRoundRectRgn(int x1, int y1, int x2, int y2, int cx, int cy);

        public BootChoice SelectedChoice { get; private set; }

        private int _hoveredIndex = 0; // 0 = DesktopApp, 1 = BrowserHtml, 2 = CloseBtn, -1 = none
        private int _selectedIndex = 0; // 0 or 1 for keyboard navigation
        private readonly Rectangle _cardApp = new Rectangle(28, 86, 404, 78);
        private readonly Rectangle _cardWeb = new Rectangle(28, 176, 404, 78);
        private readonly Rectangle _closeRect = new Rectangle(414, 16, 28, 28);

        public BootSelectorForm()
        {
            SelectedChoice = BootChoice.None;
            Text = "mrtcade";
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(460, 296);
            BackColor = Color.FromArgb(18, 17, 16);
            ForeColor = Color.FromArgb(235, 229, 214);
            DoubleBuffered = true;
            KeyPreview = true;

            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("mrtcade.ico"))
                {
                    if (s != null) Icon = new Icon(s);
                    else Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                }
            }
            catch { }

            Region = Region.FromHrgn(CreateRoundRectRgn(0, 0, Width + 1, Height + 1, 16, 16));
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;

            if (_closeRect.Contains(e.Location))
            {
                SelectedChoice = BootChoice.None;
                Close();
                return;
            }
            if (_cardApp.Contains(e.Location))
            {
                SelectedChoice = BootChoice.DesktopApp;
                Close();
                return;
            }
            if (_cardWeb.Contains(e.Location))
            {
                SelectedChoice = BootChoice.BrowserHtml;
                Close();
                return;
            }

            if (e.Y < 64)
            {
                ReleaseCapture();
                SendMessage(Handle, 0xA1, 0x2, 0);
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            int nextHover = -1;
            if (_cardApp.Contains(e.Location))
            {
                nextHover = 0;
                _selectedIndex = 0;
            }
            else if (_cardWeb.Contains(e.Location))
            {
                nextHover = 1;
                _selectedIndex = 1;
            }
            else if (_closeRect.Contains(e.Location))
            {
                nextHover = 2;
            }

            Cursor = nextHover >= 0 ? Cursors.Hand : Cursors.Default;
            if (nextHover != _hoveredIndex)
            {
                _hoveredIndex = nextHover;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (_hoveredIndex != -1)
            {
                _hoveredIndex = -1;
                Invalidate();
            }
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Escape)
            {
                SelectedChoice = BootChoice.None;
                Close();
            }
            else if (e.KeyCode == Keys.Up || e.KeyCode == Keys.Down || e.KeyCode == Keys.Tab)
            {
                _selectedIndex = _selectedIndex == 0 ? 1 : 0;
                Invalidate();
            }
            else if (e.KeyCode == Keys.D1 || e.KeyCode == Keys.NumPad1)
            {
                SelectedChoice = BootChoice.DesktopApp;
                Close();
            }
            else if (e.KeyCode == Keys.D2 || e.KeyCode == Keys.NumPad2)
            {
                SelectedChoice = BootChoice.BrowserHtml;
                Close();
            }
            else if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space)
            {
                SelectedChoice = _selectedIndex == 0 ? BootChoice.DesktopApp : BootChoice.BrowserHtml;
                Close();
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Color bg = Color.FromArgb(18, 17, 16);
            Color cardBg = Color.FromArgb(26, 24, 22);
            Color cardActiveBg = Color.FromArgb(35, 32, 28);
            Color borderCol = Color.FromArgb(52, 48, 43);
            Color signal = Color.FromArgb(255, 106, 43);
            Color paper = Color.FromArgb(235, 229, 214);
            Color mute = Color.FromArgb(154, 147, 133);
            Color dim = Color.FromArgb(98, 93, 84);

            g.Clear(bg);

            // Outer subtle border
            using (Pen outerPen = new Pen(borderCol, 1.5f))
            {
                g.DrawRectangle(outerPen, 1, 1, Width - 3, Height - 3);
            }

            // Exact in-app mrtcade logo-mark vector at (28, 18), scaled 1.15x from 24x24 viewBox
            using (Pen logoPen = new Pen(paper, 2.0f))
            using (SolidBrush orangeBrush = new SolidBrush(signal))
            {
                logoPen.StartCap = LineCap.Round;
                logoPen.EndCap = LineCap.Round;
                g.DrawRectangle(logoPen, 28f, 18f, 18.4f, 21.8f);
                g.FillRectangle(orangeBrush, 32f, 22f, 10.4f, 6.9f);
                g.DrawLine(logoPen, 32.5f, 35.2f, 34.3f, 35.2f);
                g.DrawLine(logoPen, 36.3f, 35.2f, 38.1f, 35.2f);
                g.DrawLine(logoPen, 40.0f, 35.2f, 41.8f, 35.2f);
            }

            using (Font brandFont = new Font("Segoe UI", 15f, FontStyle.Bold))
            using (Font subHeadFont = new Font("Consolas", 9f, FontStyle.Regular))
            using (SolidBrush paperBrush = new SolidBrush(paper))
            using (SolidBrush signalBrush = new SolidBrush(signal))
            using (SolidBrush muteBrush = new SolidBrush(mute))
            {
                g.DrawString("mrt", brandFont, paperBrush, 52, 16);
                g.DrawString("cade", brandFont, signalBrush, 89, 16);
                g.DrawString("BAŞLATMA MODUNU SEÇ", subHeadFont, muteBrush, 28, 56);
            }

            // Close button '×'
            using (Font closeFont = new Font("Segoe UI", 13f, FontStyle.Regular))
            using (SolidBrush closeBrush = new SolidBrush(_hoveredIndex == 2 ? signal : mute))
            {
                g.DrawString("✕", closeFont, closeBrush, _closeRect.X + 4, _closeRect.Y + 2);
            }

            // Draw Option Card 1: Desktop App
            DrawOptionCard(
                g,
                _cardApp,
                active: _selectedIndex == 0 || _hoveredIndex == 0,
                badge: "01 · EXE",
                title: "Uygulama Olarak Başlat",
                subtitle: "Sekmesiz, bağımsız masaüstü uygulama penceresinde aç",
                cardBg: cardBg,
                cardActiveBg: cardActiveBg,
                borderCol: borderCol,
                signal: signal,
                paper: paper,
                mute: mute
            );

            // Draw Option Card 2: Browser HTML
            DrawOptionCard(
                g,
                _cardWeb,
                active: _selectedIndex == 1 || _hoveredIndex == 1,
                badge: "02 · HTML",
                title: "Tarayıcıda Başlat (mrtcade.html)",
                subtitle: "Varsayılan web tarayıcında doğrudan HTML olarak aç",
                cardBg: cardBg,
                cardActiveBg: cardActiveBg,
                borderCol: borderCol,
                signal: signal,
                paper: paper,
                mute: mute
            );

            // Footer hint
            using (Font footFont = new Font("Consolas", 8.5f, FontStyle.Regular))
            using (SolidBrush dimBrush = new SolidBrush(dim))
            {
                g.DrawString("1 / 2 veya Ok Tuşları + Enter  ·  Esc: Çıkış", footFont, dimBrush, 28, 266);
            }
        }

        private static void DrawOptionCard(
            Graphics g,
            Rectangle rect,
            bool active,
            string badge,
            string title,
            string subtitle,
            Color cardBg,
            Color cardActiveBg,
            Color borderCol,
            Color signal,
            Color paper,
            Color mute)
        {
            using (SolidBrush fill = new SolidBrush(active ? cardActiveBg : cardBg))
            using (Pen border = new Pen(active ? signal : borderCol, active ? 1.8f : 1f))
            {
                g.FillRectangle(fill, rect);
                g.DrawRectangle(border, rect);
            }

            // Left accent bar when active
            if (active)
            {
                using (SolidBrush barBrush = new SolidBrush(signal))
                {
                    g.FillRectangle(barBrush, rect.X, rect.Y, 4, rect.Height);
                }
            }

            using (Font badgeFont = new Font("Consolas", 8.5f, FontStyle.Bold))
            using (Font titleFont = new Font("Segoe UI", 11.5f, FontStyle.Bold))
            using (Font subFont = new Font("Segoe UI", 9f, FontStyle.Regular))
            using (SolidBrush signalBrush = new SolidBrush(signal))
            using (SolidBrush paperBrush = new SolidBrush(paper))
            using (SolidBrush muteBrush = new SolidBrush(mute))
            {
                g.DrawString(badge, badgeFont, signalBrush, rect.X + 16, rect.Y + 11);
                g.DrawString(title, titleFont, paperBrush, rect.X + 16, rect.Y + 27);
                g.DrawString(subtitle, subFont, muteBrush, rect.X + 16, rect.Y + 51);
                g.DrawString("→", titleFont, active ? signalBrush : muteBrush, rect.Right - 30, rect.Y + 28);
            }
        }
    }

    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);

        private static int _port;
        private static DateTime _lastActivity = DateTime.UtcNow;
        private static volatile bool _closeRequested = false;
        private static DateTime _closeRequestTime = DateTime.MinValue;
        private static volatile bool _running = true;

        [STAThread]
        private static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            try { SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            BootChoice choice = BootChoice.None;
            for (int i = 0; i < args.Length; i++)
            {
                string a = (args[i] ?? "").ToLowerInvariant();
                if (a == "--app" || a == "-a") choice = BootChoice.DesktopApp;
                else if (a == "--browser" || a == "-b" || a == "--html") choice = BootChoice.BrowserHtml;
            }

            // Show native Boot Selector dialog if no CLI flag was passed
            if (choice == BootChoice.None)
            {
                using (BootSelectorForm form = new BootSelectorForm())
                {
                    Application.Run(form);
                    choice = form.SelectedChoice;
                }
            }

            if (choice == BootChoice.None)
            {
                return;
            }

            // Option 2: Boot mrtcade.html directly in the user's browser and exit
            if (choice == BootChoice.BrowserHtml)
            {
                BootStandaloneHtmlInBrowser();
                return;
            }

            // Option 1: Boot as Desktop Application Window (fixed preferred port so localStorage & IndexedDB persist!)
            TcpListener listener = BindPreferredLoopbackListener();
            _port = ((IPEndPoint)listener.LocalEndpoint).Port;

            Thread serverThread = new Thread(() => AcceptLoop(listener));
            serverThread.IsBackground = true;
            serverThread.Start();

            Process appProc = LaunchDesktopAppWindow();
            if (appProc == null)
            {
                OpenLocalhostInBrowser();
            }

            DateTime bootTime = DateTime.UtcNow;
            while (_running)
            {
                Thread.Sleep(400);

                if (_closeRequested && (DateTime.UtcNow - _closeRequestTime).TotalSeconds >= 3.5)
                {
                    break;
                }

                if ((DateTime.UtcNow - bootTime).TotalSeconds > 15 &&
                    (DateTime.UtcNow - _lastActivity).TotalSeconds > 45)
                {
                    break;
                }
            }

            try { listener.Stop(); } catch { }
        }

        private static void BootStandaloneHtmlInBrowser()
        {
            try
            {
                string exeDir = AppDomain.CurrentDomain.BaseDirectory;
                string htmlPath = Path.Combine(exeDir, "mrtcade.html");

                // If mrtcade.html isn't next to mrtcade.exe, extract the embedded copy
                if (!File.Exists(htmlPath))
                {
                    byte[] payload = LoadHtmlPayload();
                    File.WriteAllBytes(htmlPath, payload);
                }

                Process.Start(new ProcessStartInfo(htmlPath) { UseShellExecute = true });
            }
            catch
            {
                // Fallback if writing to exeDir is restricted
                try
                {
                    string tempHtml = Path.Combine(Path.GetTempPath(), "mrtcade.html");
                    File.WriteAllBytes(tempHtml, LoadHtmlPayload());
                    Process.Start(new ProcessStartInfo(tempHtml) { UseShellExecute = true });
                }
                catch { }
            }
        }

        private static byte[] LoadHtmlPayload()
        {
            try
            {
                string exeDir = AppDomain.CurrentDomain.BaseDirectory;
                string externalHtml = Path.Combine(exeDir, "mrtcade.html");
                if (File.Exists(externalHtml))
                {
                    return File.ReadAllBytes(externalHtml);
                }
            }
            catch { }

            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("mrtcade.html"))
                {
                    if (s != null)
                    {
                        using (MemoryStream ms = new MemoryStream())
                        {
                            s.CopyTo(ms);
                            return ms.ToArray();
                        }
                    }
                }
            }
            catch { }

            return Encoding.UTF8.GetBytes("<!DOCTYPE html><html><body style='background:#121110;color:#ebe5d6'>mrtcade.html bulunamadı.</body></html>");
        }

        private static string FindChromiumBinary()
        {
            string progX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string prog = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new string[]
            {
                Path.Combine(progX86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(prog, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(local, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(prog, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(progX86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(prog, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(local, @"BraveSoftware\Brave-Browser\Application\brave.exe")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i]))
                {
                    return candidates[i];
                }
            }

            string[] regNames = new string[] { "msedge.exe", "chrome.exe", "brave.exe" };
            for (int i = 0; i < regNames.Length; i++)
            {
                try
                {
                    object val = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + regNames[i], "", null);
                    string path = val as string;
                    if (!string.IsNullOrEmpty(path) && File.Exists(path))
                    {
                        return path;
                    }
                }
                catch { }
            }

            return null;
        }

        private static Process LaunchDesktopAppWindow()
        {
            string bin = FindChromiumBinary();
            if (string.IsNullOrEmpty(bin)) return null;

            try
            {
                string profileDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "mrtcade",
                    "desktop_window"
                );
                Directory.CreateDirectory(profileDir);

                string url = "http://127.0.0.1:" + _port + "/?mode=exe";
                string args = string.Format(
                    "--app=\"{0}\" --window-size=1380,860 --user-data-dir=\"{1}\" --no-first-run --no-default-browser-check --disable-features=Translate",
                    url,
                    profileDir
                );

                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = bin,
                    Arguments = args,
                    UseShellExecute = false
                };
                return Process.Start(psi);
            }
            catch
            {
                return null;
            }
        }

        private static void OpenLocalhostInBrowser()
        {
            try
            {
                string url = "http://127.0.0.1:" + _port + "/?mode=web";
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch { }
        }

        private static TcpListener BindPreferredLoopbackListener()
        {
            int[] preferredPorts = new int[] { 47831, 47832, 47833, 47834, 47835, 0 };
            for (int i = 0; i < preferredPorts.Length; i++)
            {
                try
                {
                    TcpListener l = new TcpListener(IPAddress.Loopback, preferredPorts[i]);
                    l.Start();
                    return l;
                }
                catch { }
            }
            TcpListener fallback = new TcpListener(IPAddress.Loopback, 0);
            fallback.Start();
            return fallback;
        }

        private static string GetPrefsPath()
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "mrtcade"
            );
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "prefs.json");
        }

        private static void AcceptLoop(TcpListener listener)
        {
            while (_running)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (!_running) break;
                }
            }
        }

        private static void HandleClient(object state)
        {
            using (TcpClient client = (TcpClient)state)
            {
                try
                {
                    client.ReceiveTimeout = 3000;
                    client.SendTimeout = 3000;
                    using (NetworkStream stream = client.GetStream())
                    using (StreamReader reader = new StreamReader(stream, Encoding.UTF8, false, 4096, true))
                    {
                        string requestLine = reader.ReadLine();
                        if (string.IsNullOrEmpty(requestLine)) return;

                        string[] parts = requestLine.Split(' ');
                        string method = parts.Length > 0 ? parts[0].ToUpperInvariant() : "GET";
                        string rawPath = parts.Length > 1 ? parts[1] : "/";
                        string path = rawPath;
                        string query = "";
                        int qIdx = rawPath.IndexOf('?');
                        if (qIdx >= 0)
                        {
                            path = rawPath.Substring(0, qIdx);
                            query = rawPath.Substring(qIdx + 1);
                        }

                        int contentLength = 0;
                        string line;
                        while (!string.IsNullOrEmpty(line = reader.ReadLine()))
                        {
                            if (line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                            {
                                int.TryParse(line.Substring(15).Trim(), out contentLength);
                            }
                        }

                        _lastActivity = DateTime.UtcNow;

                        if (path == "/api/prefs")
                        {
                            _closeRequested = false;
                            string prefsPath = GetPrefsPath();
                            if (method == "POST" && contentLength > 0 && contentLength <= 262144)
                            {
                                char[] chars = new char[contentLength];
                                int read = 0;
                                while (read < contentLength)
                                {
                                    int n = reader.Read(chars, read, contentLength - read);
                                    if (n <= 0) break;
                                    read += n;
                                }
                                File.WriteAllText(prefsPath, new string(chars, 0, read), Encoding.UTF8);
                                WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"saved\":true}"));
                            }
                            else
                            {
                                byte[] data = File.Exists(prefsPath) ? File.ReadAllBytes(prefsPath) : Encoding.UTF8.GetBytes("{}");
                                WriteResponse(stream, "200 OK", "application/json", data);
                            }
                        }
                        else if (path == "/api/ia-fetch")
                        {
                            _closeRequested = false;
                            HandleArchiveSwfProxy(stream, query);
                        }
                        else if (path == "/api/hh-search")
                        {
                            _closeRequested = false;
                            HandleHomebrewHubSearchProxy(stream, query);
                        }
                        else if (path == "/api/hh-fetch")
                        {
                            _closeRequested = false;
                            HandleHomebrewHubFileProxy(stream, query);
                        }
                        else if (path == "/api/ping")
                        {
                            _closeRequested = false;
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                        }
                        else if (path == "/api/open-browser")
                        {
                            _closeRequested = false;
                            BootStandaloneHtmlInBrowser();
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                        }
                        else if (path == "/api/open-app-window")
                        {
                            _closeRequested = false;
                            LaunchDesktopAppWindow();
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                        }
                        else if (path == "/api/close")
                        {
                            _closeRequested = true;
                            _closeRequestTime = DateTime.UtcNow;
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"closing\":true}"));
                        }
                        else
                        {
                            _closeRequested = false;
                            byte[] html = LoadHtmlPayload();
                            WriteResponse(stream, "200 OK", "text/html; charset=utf-8", html);
                        }
                    }
                }
                catch { }
            }
        }

        private static string GetQueryParam(string query, string key)
        {
            if (string.IsNullOrEmpty(query)) return "";
            string[] pairs = query.Split('&');
            for (int i = 0; i < pairs.Length; i++)
            {
                int eq = pairs[i].IndexOf('=');
                if (eq <= 0) continue;
                string k = Uri.UnescapeDataString(pairs[i].Substring(0, eq));
                if (string.Equals(k, key, StringComparison.OrdinalIgnoreCase))
                {
                    return Uri.UnescapeDataString(pairs[i].Substring(eq + 1).Replace('+', ' '));
                }
            }
            return "";
        }

        private static void HandleArchiveSwfProxy(NetworkStream stream, string query)
        {
            try
            {
                string id = GetQueryParam(query, "id").Trim();
                string file = GetQueryParam(query, "file").Trim();
                if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(file) || id.Contains("..") || file.Contains("..") || id.Contains("/") || id.Contains("\\"))
                {
                    WriteResponse(stream, "400 Bad Request", "text/plain", Encoding.UTF8.GetBytes("invalid params"));
                    return;
                }

                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
                string[] segs = file.Split('/');
                for (int i = 0; i < segs.Length; i++) segs[i] = Uri.EscapeDataString(segs[i]);
                string targetUrl = "https://archive.org/download/" + Uri.EscapeDataString(id) + "/" + string.Join("/", segs);

                using (WebClient wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "mrtcade/2.1");
                    byte[] data = wc.DownloadData(targetUrl);
                    WriteResponse(stream, "200 OK", "application/x-shockwave-flash", data);
                }
            }
            catch (Exception ex)
            {
                WriteResponse(stream, "502 Bad Gateway", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(ex.Message));
            }
        }

        private static void HandleHomebrewHubSearchProxy(NetworkStream stream, string query)
        {
            try
            {
                string page = GetQueryParam(query, "page").Trim();
                string results = GetQueryParam(query, "results").Trim();
                string q = GetQueryParam(query, "q").Trim();
                string tags = GetQueryParam(query, "tags").Trim();
                if (string.IsNullOrEmpty(page)) page = "1";
                if (string.IsNullOrEmpty(results)) results = "24";

                var sb = new StringBuilder("https://hh3.gbdev.io/api/search?platform=NES");
                sb.Append("&page=").Append(Uri.EscapeDataString(page));
                sb.Append("&results=").Append(Uri.EscapeDataString(results));
                if (!string.IsNullOrEmpty(q)) sb.Append("&q=").Append(Uri.EscapeDataString(q));
                if (!string.IsNullOrEmpty(tags)) sb.Append("&tags=").Append(Uri.EscapeDataString(tags));

                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
                using (WebClient wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "mrtcade/2.2");
                    byte[] data = wc.DownloadData(sb.ToString());
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", data);
                }
            }
            catch (Exception ex)
            {
                WriteResponse(stream, "502 Bad Gateway", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(ex.Message));
            }
        }

        private static void HandleHomebrewHubFileProxy(NetworkStream stream, string query)
        {
            try
            {
                string target = GetQueryParam(query, "url").Trim();
                if (!target.StartsWith("https://hh3.gbdev.io/static/", StringComparison.OrdinalIgnoreCase) || target.Contains(".."))
                {
                    WriteResponse(stream, "400 Bad Request", "text/plain", Encoding.UTF8.GetBytes("invalid url"));
                    return;
                }

                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
                using (WebClient wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "mrtcade/2.2");
                    byte[] data = wc.DownloadData(target);
                    WriteResponse(stream, "200 OK", "application/octet-stream", data);
                }
            }
            catch (Exception ex)
            {
                WriteResponse(stream, "502 Bad Gateway", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(ex.Message));
            }
        }

        private static void WriteResponse(NetworkStream stream, string status, string contentType, byte[] body)
        {
            string headers = string.Format(
                "HTTP/1.1 {0}\r\nContent-Type: {1}\r\nContent-Length: {2}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
                status,
                contentType,
                body.Length
            );
            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            stream.Write(body, 0, body.Length);
            stream.Flush();
        }
    }
}
