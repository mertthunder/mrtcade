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
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("mrtcade")]
[assembly: AssemblyDescription("mrtcade — Hibrit Retro & Tarayıcı Oyun İstasyonu")]
[assembly: AssemblyProduct("mrtcade")]
[assembly: AssemblyVersion("2.4.1.0")]
[assembly: AssemblyFileVersion("2.4.1.0")]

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

        // Auto-updater state (SHA-256 verified)
        private static readonly object _updateLock = new object();
        private static string _localSha256 = "";
        private static string _updateState = "idle"; // idle | checking | downloading | ready | up-to-date | error
        private static string _remoteSha256 = "";
        private static string _remoteVersion = "";
        private static long _remoteSize = 0;
        private static long _remoteEpoch = 0;
        private static string _updateError = "";
        private static string _stagedUpdatePath = "";
        private static volatile bool _applyOnExit = false;
        private static volatile bool _relaunchOnApply = false;
        private static volatile bool _noAutoUpdate = false;

        [STAThread]
        private static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            try { SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            // Stage 2: Running from staged mrtcade.update.exe to atomically replace target EXE
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], "--apply-update", StringComparison.OrdinalIgnoreCase) && i + 2 < args.Length)
                {
                    int oldPid = 0;
                    int.TryParse(args[i + 1], out oldPid);
                    string targetPath = args[i + 2];
                    bool relaunch = true;
                    for (int j = 0; j < args.Length; j++)
                    {
                        if (string.Equals(args[j], "--silent-exit", StringComparison.OrdinalIgnoreCase))
                        {
                            relaunch = false;
                        }
                    }
                    ExecuteStagedUpdateSwap(oldPid, targetPath, relaunch);
                    return;
                }
                if (string.Equals(args[i], "--cleanup-update", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    string staleTemp = args[i + 1];
                    Thread cleanThread = new Thread(() => CleanupStaleUpdaterFile(staleTemp));
                    cleanThread.IsBackground = true;
                    cleanThread.Start();
                }
                if (string.Equals(args[i], "--no-auto-update", StringComparison.OrdinalIgnoreCase))
                {
                    _noAutoUpdate = true;
                }
            }

            BootChoice choice = BootChoice.DesktopApp;
            for (int i = 0; i < args.Length; i++)
            {
                string a = (args[i] ?? "").ToLowerInvariant();
                if (a == "--app" || a == "-a") choice = BootChoice.DesktopApp;
                else if (a == "--browser" || a == "-b" || a == "--html") choice = BootChoice.BrowserHtml;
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

            // Compute our own SHA-256 once so updater can detect any newer release accurately
            _localSha256 = ComputeFileSha256(Application.ExecutablePath);
            _stagedUpdatePath = Path.Combine(
                Path.GetDirectoryName(GetPrefsPath()),
                "mrtcade.update.exe"
            );

            // Option 1: Boot as Desktop Application Window (fixed preferred port so localStorage & IndexedDB persist!)
            TcpListener listener = BindPreferredLoopbackListener();
            _port = ((IPEndPoint)listener.LocalEndpoint).Port;

            Thread serverThread = new Thread(() => AcceptLoop(listener));
            serverThread.IsBackground = true;
            serverThread.Start();

            if (!_noAutoUpdate && ReadPrefsAutoUpdateEnabled())
            {
                Thread updThread = new Thread(() =>
                {
                    Thread.Sleep(400);
                    if (_running) RunUpdateCheckAndStage();
                });
                updThread.IsBackground = true;
                updThread.Start();
            }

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

            // Apply staged update either immediately (with relaunch) or silently on normal app exit
            bool shouldSwap = false;
            bool relaunchAfter = false;
            lock (_updateLock)
            {
                if (_updateState == "ready" && File.Exists(_stagedUpdatePath) && !string.IsNullOrEmpty(_remoteSha256))
                {
                    if (_applyOnExit)
                    {
                        shouldSwap = true;
                        relaunchAfter = _relaunchOnApply;
                    }
                    else if (!_noAutoUpdate && ReadPrefsAutoUpdateEnabled())
                    {
                        shouldSwap = true;
                        relaunchAfter = false;
                    }
                }
            }

            if (shouldSwap)
            {
                SpawnStagedUpdater(relaunchAfter);
            }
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
            // Always prefer the embedded mrtcade.html resource inside mrtcade.exe so a stale
            // external mrtcade.html sitting in the same folder never overrides a newer build!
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
                        else if (path == "/api/update/status")
                        {
                            _closeRequested = false;
                            WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(BuildUpdateStatusJson()));
                        }
                        else if (path == "/api/update/check" && method == "POST")
                        {
                            _closeRequested = false;
                            Thread t = new Thread(() => RunUpdateCheckAndStage());
                            t.IsBackground = true;
                            t.Start();
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"started\":true}"));
                        }
                        else if (path == "/api/update/apply" && method == "POST")
                        {
                            _closeRequested = false;
                            bool ok = false;
                            lock (_updateLock)
                            {
                                if (_updateState == "ready" && File.Exists(_stagedUpdatePath) && !string.IsNullOrEmpty(_remoteSha256))
                                {
                                    _applyOnExit = true;
                                    _relaunchOnApply = true;
                                    ok = true;
                                }
                            }
                            if (ok)
                            {
                                WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"applying\":true}"));
                                _running = false;
                            }
                            else
                            {
                                WriteResponse(stream, "409 Conflict", "application/json", Encoding.UTF8.GetBytes("{\"applying\":false}"));
                            }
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
                    wc.Headers.Add("User-Agent", "mrtcade/2.4");
                    byte[] data = wc.DownloadData(targetUrl);
                    string ct = file.EndsWith(".swf", StringComparison.OrdinalIgnoreCase)
                        ? "application/x-shockwave-flash"
                        : "application/octet-stream";
                    WriteResponse(stream, "200 OK", ct, data);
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
                string platform = GetQueryParam(query, "platform").Trim().ToUpperInvariant();
                if (platform != "GBA" && platform != "GB" && platform != "GBC") platform = "NES";
                string page = GetQueryParam(query, "page").Trim();
                string results = GetQueryParam(query, "results").Trim();
                string q = GetQueryParam(query, "q").Trim();
                string tags = GetQueryParam(query, "tags").Trim();
                if (string.IsNullOrEmpty(page)) page = "1";
                if (string.IsNullOrEmpty(results)) results = "24";

                var sb = new StringBuilder("https://hh3.gbdev.io/api/search?platform=");
                sb.Append(Uri.EscapeDataString(platform));
                sb.Append("&page=").Append(Uri.EscapeDataString(page));
                sb.Append("&results=").Append(Uri.EscapeDataString(results));
                if (!string.IsNullOrEmpty(q)) sb.Append("&q=").Append(Uri.EscapeDataString(q));
                if (!string.IsNullOrEmpty(tags)) sb.Append("&tags=").Append(Uri.EscapeDataString(tags));

                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
                using (WebClient wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "mrtcade/2.4");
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

        private sealed class TimeoutWebClient : WebClient
        {
            private readonly int _timeoutMs;
            public TimeoutWebClient(int timeoutMs) { _timeoutMs = timeoutMs; }
            protected override WebRequest GetWebRequest(Uri address)
            {
                WebRequest req = base.GetWebRequest(address);
                if (req != null) req.Timeout = _timeoutMs;
                return req;
            }
        }

        private static string ComputeFileSha256(string path)
        {
            try
            {
                if (!File.Exists(path)) return "";
                using (FileStream fs = File.OpenRead(path))
                using (SHA256 sha = SHA256.Create())
                {
                    byte[] hash = sha.ComputeHash(fs);
                    return BitConverter.ToString(hash).Replace("-", "").ToUpperInvariant();
                }
            }
            catch { return ""; }
        }

        private static string ComputeBytesSha256(byte[] data)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(data);
                return BitConverter.ToString(hash).Replace("-", "").ToUpperInvariant();
            }
        }

        private static string ReadPrefsRaw()
        {
            try
            {
                string p = GetPrefsPath();
                return File.Exists(p) ? File.ReadAllText(p, Encoding.UTF8) : "";
            }
            catch { return ""; }
        }

        private static bool ReadPrefsAutoUpdateEnabled()
        {
            string raw = ReadPrefsRaw();
            if (string.IsNullOrEmpty(raw)) return true;
            return !Regex.IsMatch(raw, "\"autoUpdate\"\\s*:\\s*false", RegexOptions.IgnoreCase);
        }

        private static string ResolveUpdateServerBaseUrl()
        {
            string raw = ReadPrefsRaw();
            if (!string.IsNullOrEmpty(raw))
            {
                Match m = Regex.Match(raw, "\"serverUrl\"\\s*:\\s*\"([^\"]+)\"");
                if (m.Success)
                {
                    string u = m.Groups[1].Value.Trim().TrimEnd('/');
                    if (u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
                    {
                        return u;
                    }
                }
            }
            return "https://mrtcade.online";
        }

        private static string JsonEsc(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
        }

        private static string BuildUpdateStatusJson()
        {
            lock (_updateLock)
            {
                bool autoUpd = ReadPrefsAutoUpdateEnabled();
                bool canApply = _updateState == "ready" && File.Exists(_stagedUpdatePath);
                return string.Format(
                    "{{\"state\":\"{0}\",\"localSha\":\"{1}\",\"localEpoch\":{2},\"remoteSha\":\"{3}\",\"remoteVersion\":\"{4}\",\"remoteSize\":{5},\"remoteEpoch\":{6},\"error\":\"{7}\",\"autoUpdate\":{8},\"canApply\":{9}}}",
                    JsonEsc(_updateState),
                    JsonEsc(_localSha256),
                    BuildInfo.BuildEpoch,
                    JsonEsc(_remoteSha256),
                    JsonEsc(_remoteVersion),
                    _remoteSize,
                    _remoteEpoch,
                    JsonEsc(_updateError),
                    autoUpd ? "true" : "false",
                    canApply ? "true" : "false"
                );
            }
        }

        private static void RunUpdateCheckAndStage()
        {
            lock (_updateLock)
            {
                if (_updateState == "checking" || _updateState == "downloading") return;
                _updateState = "checking";
                _updateError = "";
            }

            try
            {
                try { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)12288; }
                catch { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12; }
                string baseUrl = ResolveUpdateServerBaseUrl();
                string json;
                using (TimeoutWebClient wc = new TimeoutWebClient(10000))
                {
                    wc.Headers.Add("User-Agent", "mrtcade-updater/2.2");
                    wc.Headers.Add("Cache-Control", "no-cache");
                    json = wc.DownloadString(baseUrl + "/api/version");
                }

                Match mVer = Regex.Match(json, "\"version\"\\s*:\\s*\"([^\"]+)\"");
                Match mUrl = Regex.Match(json, "\"url\"\\s*:\\s*\"([^\"]+mrtcade\\.exe[^\"]*)\"");
                Match mSha = Regex.Match(json, "\"sha256\"\\s*:\\s*\"([A-Fa-f0-9]{64})\"");
                Match mSize = Regex.Match(json, "\"size\"\\s*:\\s*(\\d+)");
                Match mEpoch = Regex.Match(json, "\"buildEpoch\"\\s*:\\s*(\\d+)");

                if (!mUrl.Success || !mSha.Success)
                {
                    lock (_updateLock) { _updateState = "up-to-date"; }
                    return;
                }

                string remoteVer = mVer.Success ? mVer.Groups[1].Value : "";
                string remoteUrl = mUrl.Groups[1].Value;
                string remoteSha = mSha.Groups[1].Value.ToUpperInvariant();
                long remoteSize = 0;
                long remoteEpoch = 0;
                if (mSize.Success) long.TryParse(mSize.Groups[1].Value, out remoteSize);
                if (mEpoch.Success) long.TryParse(mEpoch.Groups[1].Value, out remoteEpoch);

                // Never downgrade a newer local build, and never loop if SHA already matches
                bool isNewer = !string.Equals(remoteSha, _localSha256, StringComparison.OrdinalIgnoreCase)
                    && (remoteEpoch == 0 || remoteEpoch > BuildInfo.BuildEpoch);

                lock (_updateLock)
                {
                    _remoteVersion = remoteVer;
                    _remoteSha256 = remoteSha;
                    _remoteSize = remoteSize;
                    _remoteEpoch = remoteEpoch;
                    if (!isNewer)
                    {
                        _updateState = "up-to-date";
                        return;
                    }
                    // Already downloaded & verified on disk?
                    if (File.Exists(_stagedUpdatePath) && string.Equals(ComputeFileSha256(_stagedUpdatePath), remoteSha, StringComparison.OrdinalIgnoreCase))
                    {
                        _updateState = "ready";
                        return;
                    }
                    _updateState = "downloading";
                }

                string fullDlUrl = remoteUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase)
                    ? remoteUrl
                    : baseUrl + (remoteUrl.StartsWith("/") ? remoteUrl : "/" + remoteUrl);

                byte[] exeBytes;
                using (TimeoutWebClient wc = new TimeoutWebClient(30000))
                {
                    wc.Headers.Add("User-Agent", "mrtcade-updater/2.2");
                    wc.Headers.Add("Cache-Control", "no-cache");
                    exeBytes = wc.DownloadData(fullDlUrl);
                }

                if (exeBytes == null || exeBytes.Length < 65536 || exeBytes[0] != 0x4D || exeBytes[1] != 0x5A)
                {
                    throw new Exception("Geçersiz güncelleme dosyası (PE başlığı doğrulanamadı).");
                }

                string actualSha = ComputeBytesSha256(exeBytes);
                if (!string.Equals(actualSha, remoteSha, StringComparison.OrdinalIgnoreCase))
                {
                    throw new Exception("SHA-256 doğrulaması eşleşmedi.");
                }

                string tmpPart = _stagedUpdatePath + ".part";
                File.WriteAllBytes(tmpPart, exeBytes);
                if (File.Exists(_stagedUpdatePath)) File.Delete(_stagedUpdatePath);
                File.Move(tmpPart, _stagedUpdatePath);

                lock (_updateLock)
                {
                    _updateState = "ready";
                    _updateError = "";
                }
            }
            catch (Exception ex)
            {
                lock (_updateLock)
                {
                    _updateState = "error";
                    _updateError = ex.Message ?? "Update check failed";
                }
            }
        }

        private static void SpawnStagedUpdater(bool relaunch)
        {
            try
            {
                if (!File.Exists(_stagedUpdatePath)) return;
                if (!string.Equals(ComputeFileSha256(_stagedUpdatePath), _remoteSha256, StringComparison.OrdinalIgnoreCase)) return;

                string selfPath = Application.ExecutablePath;
                int pid = Process.GetCurrentProcess().Id;
                string modeFlag = relaunch ? "--relaunch" : "--silent-exit";
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = _stagedUpdatePath,
                    Arguments = string.Format("--apply-update {0} \"{1}\" {2}", pid, selfPath, modeFlag),
                    UseShellExecute = false
                };
                Process.Start(psi);
            }
            catch { }
        }

        private static void ExecuteStagedUpdateSwap(int oldPid, string targetPath, bool relaunch)
        {
            try
            {
                if (oldPid > 0)
                {
                    try
                    {
                        Process oldProc = Process.GetProcessById(oldPid);
                        if (!oldProc.HasExited) oldProc.WaitForExit(8000);
                    }
                    catch { }
                }

                string selfPath = Application.ExecutablePath;
                bool copied = false;
                for (int attempt = 0; attempt < 25; attempt++)
                {
                    try
                    {
                        File.Copy(selfPath, targetPath, true);
                        copied = true;
                        break;
                    }
                    catch
                    {
                        Thread.Sleep(250);
                    }
                }

                if (copied && relaunch && File.Exists(targetPath))
                {
                    ProcessStartInfo psi = new ProcessStartInfo
                    {
                        FileName = targetPath,
                        Arguments = string.Format("--cleanup-update \"{0}\"", selfPath),
                        UseShellExecute = false
                    };
                    Process.Start(psi);
                }
            }
            catch { }
        }

        private static void CleanupStaleUpdaterFile(string staleTemp)
        {
            try
            {
                if (string.IsNullOrEmpty(staleTemp)) return;
                for (int i = 0; i < 12; i++)
                {
                    Thread.Sleep(500);
                    try
                    {
                        if (File.Exists(staleTemp)) File.Delete(staleTemp);
                        if (!File.Exists(staleTemp)) break;
                    }
                    catch { }
                }
            }
            catch { }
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
