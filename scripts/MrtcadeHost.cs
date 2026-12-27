using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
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
using Microsoft.Win32.SafeHandles;

[assembly: AssemblyTitle("mrtcade")]
[assembly: AssemblyDescription("mrtcade — Hibrit Retro & Tarayıcı Oyun İstasyonu")]
[assembly: AssemblyProduct("mrtcade")]
[assembly: AssemblyVersion("3.1.0.0")]
[assembly: AssemblyFileVersion("3.1.0.0")]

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

            _appProc = LaunchDesktopAppWindow();
            if (_appProc == null)
            {
                OpenLocalhostInBrowser();
            }

            // Initialize Discord Rich Presence in background (never blocks startup)
            Thread rpcThread = new Thread(() =>
            {
                DiscordSetPresence("Browsing Library", "mrtcade Desktop", 0);
            });
            rpcThread.IsBackground = true;
            rpcThread.Start();

            DateTime bootTime = DateTime.UtcNow;
            while (_running)
            {
                Thread.Sleep(400);

                if (_closeRequested && (DateTime.UtcNow - _closeRequestTime).TotalSeconds >= 3.5)
                {
                    break;
                }

                if (!_inSystemTray &&
                    (DateTime.UtcNow - bootTime).TotalSeconds > 15 &&
                    (DateTime.UtcNow - _lastActivity).TotalSeconds > 45)
                {
                    break;
                }
            }

            try { listener.Stop(); } catch { }
            DiscordDisconnect();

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

                bool startFull = ShouldStartBigPictureFullscreen();
                string url = "http://127.0.0.1:" + _port + (startFull ? "/?mode=exe&autobp=1" : "/?mode=exe");
                string sizeFlag = startFull ? "--start-fullscreen" : "--window-size=1380,860";
                string args = string.Format(
                    "--app=\"{0}\" {2} --user-data-dir=\"{1}\" --no-first-run --no-default-browser-check --disable-features=Translate",
                    url,
                    profileDir,
                    sizeFlag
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

        private static string GetHighScoresPath()
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "mrtcade"
            );
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "highscores.json");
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
                        else if (path == "/api/highscores")
                        {
                            _closeRequested = false;
                            string hsPath = GetHighScoresPath();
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
                                File.WriteAllText(hsPath, new string(chars, 0, read), Encoding.UTF8);
                                WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"saved\":true}"));
                            }
                            else
                            {
                                byte[] data = File.Exists(hsPath) ? File.ReadAllBytes(hsPath) : Encoding.UTF8.GetBytes("{}");
                                WriteResponse(stream, "200 OK", "application/json", data);
                            }
                        }
                        else if (path == "/api/system-battery")
                        {
                            _closeRequested = false;
                            WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(BuildSystemBatteryJson()));
                        }
                        else if (path == "/api/native-gamepads")
                        {
                            _closeRequested = false;
                            WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(BuildNativeGamepadsJson()));
                        }
                        else if (path == "/api/window-fullscreen")
                        {
                            _closeRequested = false;
                            bool wantFull = query.IndexOf("enabled=1", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                            query.IndexOf("enabled=true", StringComparison.OrdinalIgnoreCase) >= 0;
                            bool toggled = SetAppWindowFullscreen(wantFull);
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes(toggled ? "{\"ok\":true}" : "{\"ok\":false}"));
                        }
                        else if (path == "/api/window/minimize")
                        {
                            _closeRequested = false;
                            try { MinimizeToSystemTray(); } catch { }
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true,\"tray\":true}"));
                        }
                        else if (path == "/api/window/close")
                        {
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                            System.Threading.ThreadPool.QueueUserWorkItem(delegate
                            {
                                try { System.Threading.Thread.Sleep(60); } catch { }
                                QuitAppCompletely();
                            });
                        }
                        else if (path == "/api/media-cache")
                        {
                            _closeRequested = false;
                            string mcPath = GetMediaCachePath();
                            if (method == "POST" && contentLength > 0 && contentLength <= 2097152)
                            {
                                char[] chars = new char[contentLength];
                                int read = 0;
                                while (read < contentLength)
                                {
                                    int n = reader.Read(chars, read, contentLength - read);
                                    if (n <= 0) break;
                                    read += n;
                                }
                                File.WriteAllText(mcPath, new string(chars, 0, read), Encoding.UTF8);
                                WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"saved\":true}"));
                            }
                            else
                            {
                                byte[] data = File.Exists(mcPath) ? File.ReadAllBytes(mcPath) : Encoding.UTF8.GetBytes("{}");
                                WriteResponse(stream, "200 OK", "application/json; charset=utf-8", data);
                            }
                        }
                        else if (path == "/api/discord-rpc")
                        {
                            _closeRequested = false;
                            string bodyText = "";
                            if (method == "POST" && contentLength > 0 && contentLength <= 16384)
                            {
                                char[] chars = new char[contentLength];
                                int read = 0;
                                while (read < contentLength)
                                {
                                    int n = reader.Read(chars, read, contentLength - read);
                                    if (n <= 0) break;
                                    read += n;
                                }
                                bodyText = new string(chars, 0, read);
                            }
                            string det = ExtractJsonStringField(bodyText, "details");
                            string st = ExtractJsonStringField(bodyText, "state");
                            long startEp = 0;
                            Match mEp = Regex.Match(bodyText ?? "", "\"startEpoch\"\\s*:\\s*(\\d+)");
                            if (mEp.Success) long.TryParse(mEp.Groups[1].Value, out startEp);
                            ThreadPool.QueueUserWorkItem(_ => DiscordSetPresence(det, st, startEp));
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                        }
                        else if (path == "/api/remote-frame")
                        {
                            _closeRequested = false;
                            int fw = 1280, fh = 720, fq = 76;
                            Match mw = Regex.Match(query ?? "", "(?:^|&)w=(\\d+)");
                            Match mh = Regex.Match(query ?? "", "(?:^|&)h=(\\d+)");
                            Match mq = Regex.Match(query ?? "", "(?:^|&)q=(\\d+)");
                            if (mw.Success) int.TryParse(mw.Groups[1].Value, out fw);
                            if (mh.Success) int.TryParse(mh.Groups[1].Value, out fh);
                            if (mq.Success) int.TryParse(mq.Groups[1].Value, out fq);
                            try
                            {
                                EnsureBgCaptureRunning(fw, fh, fq);
                                byte[] jpg = _latestFrameJpeg;
                                if (jpg == null || jpg.Length == 0) jpg = CaptureDesktopJpeg(fw, fh, fq);
                                WriteResponse(stream, "200 OK", "image/jpeg", jpg);
                            }
                            catch
                            {
                                WriteResponse(stream, "500 Internal Server Error", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false}"));
                            }
                        }
                        else if (path == "/api/remote-audio")
                        {
                            _closeRequested = false;
                            try
                            {
                                byte[] pkt = DrainWasapiAudioPacket();
                                WriteResponse(stream, "200 OK", "application/octet-stream", pkt);
                            }
                            catch
                            {
                                WriteResponse(stream, "200 OK", "application/octet-stream", new byte[8]);
                            }
                        }
                        else if (path.StartsWith("/api/pc-cores/"))
                        {
                            _closeRequested = false;
                            HandlePcCoresApi(stream, path, method, reader, contentLength);
                        }
                        else if (path.StartsWith("/api/vlan/"))
                        {
                            _closeRequested = false;
                            HandleVlanApi(stream, path, method, reader, contentLength);
                        }
                        else if (path == "/api/oauth/gdrive/callback")
                        {
                            _closeRequested = false;
                            string qStr = !string.IsNullOrEmpty(query) && query.StartsWith("?") ? query.Substring(1) : (query ?? "");
                            string code = "";
                            string[] pairs = qStr.Split('&');
                            for (int pi = 0; pi < pairs.Length; pi++)
                            {
                                if (pairs[pi].StartsWith("code=")) code = Uri.UnescapeDataString(pairs[pi].Substring(5));
                            }
                            _gdriveOAuthCode = code;
                            string okHtml = "<html><body style='background:#121110;color:#efe9dc;font-family:sans-serif;padding:40px;text-align:center'><h2>Google Drive connected to mrtcade</h2><p>You can close this tab and return to mrtcade.</p></body></html>";
                            WriteResponse(stream, "200 OK", "text/html; charset=utf-8", Encoding.UTF8.GetBytes(okHtml));
                        }
                        else if (path == "/api/oauth/gdrive/wait")
                        {
                            _closeRequested = false;
                            int waited = 0;
                            while (string.IsNullOrEmpty(_gdriveOAuthCode) && waited < 120000)
                            {
                                Thread.Sleep(250);
                                waited += 250;
                            }
                            string c = _gdriveOAuthCode;
                            _gdriveOAuthCode = "";
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":" + (!string.IsNullOrEmpty(c) ? "true" : "false") + ",\"code\":\"" + JsonEsc(c) + "\"}"));
                        }
                        else if (path == "/api/remote-pad-status")
                        {
                            _closeRequested = false;
                            bool inst = !string.IsNullOrEmpty(FindVigemBusDevicePath());
                            bool plugged = _vigemHandle != IntPtr.Zero && _vigemSerial != 0;
                            string json = "{\"vigemInstalled\":" + (inst ? "true" : "false") + ",\"plugged\":" + (plugged ? "true" : "false") + "}";
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes(json));
                        }
                        else if (path == "/api/remote-input")
                        {
                            _closeRequested = false;
                            string bodyText = "";
                            if (method == "POST" && contentLength > 0 && contentLength <= 16384)
                            {
                                char[] chars = new char[contentLength];
                                int read = 0;
                                while (read < contentLength)
                                {
                                    int n = reader.Read(chars, read, contentLength - read);
                                    if (n <= 0) break;
                                    read += n;
                                }
                                bodyText = new string(chars, 0, read);
                            }
                            HandleRemoteInput(bodyText);
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                        }
                        else if (path.StartsWith("/api/station/", StringComparison.OrdinalIgnoreCase))
                        {
                            _closeRequested = false;
                            string bodyText = "";
                            if (method == "POST" && contentLength > 0 && contentLength <= 4194304)
                            {
                                char[] chars = new char[contentLength];
                                int read = 0;
                                while (read < contentLength)
                                {
                                    int n = reader.Read(chars, read, contentLength - read);
                                    if (n <= 0) break;
                                    read += n;
                                }
                                bodyText = new string(chars, 0, read);
                            }
                            HandleStationApi(stream, method, path, query, bodyText);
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

        [StructLayout(LayoutKind.Sequential)]
        private struct WinRect
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WinPoint
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MonitorInfo
        {
            public int cbSize;
            public WinRect rcMonitor;
            public WinRect rcWork;
            public uint dwFlags;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out WinRect lpRect);

        [DllImport("user32.dll")]
        private static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        private static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr hWnd, out WinRect lpRect);

        [DllImport("user32.dll")]
        private static extern bool ClientToScreen(IntPtr hWnd, ref WinPoint lpPoint);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

        [DllImport("user32.dll")]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MonitorInfo lpmi);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        private static extern uint MapVirtualKey(uint uCode, uint uMapType);

        [DllImport("user32.dll")]
        private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

        [DllImport("user32.dll")]
        private static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);

        [DllImport("user32.dll")]
        private static extern bool SetCursorPos(int X, int Y);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll")]
        private static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll")]
        private static extern int GetDeviceCaps(IntPtr hdc, int nIndex);

        [DllImport("gdi32.dll")]
        private static extern int SetStretchBltMode(IntPtr hdc, int iStretchMode);

        [DllImport("gdi32.dll")]
        private static extern bool StretchBlt(
            IntPtr hdcDest, int nXOriginDest, int nYOriginDest, int nWidthDest, int nHeightDest,
            IntPtr hdcSrc, int nXOriginSrc, int nYOriginSrc, int nWidthSrc, int nHeightSrc, uint dwRop);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, WinInput[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct WinInput
        {
            public uint type;
            public WinInputUnion u;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct WinInputUnion
        {
            [FieldOffset(0)] public WinMouseInput mi;
            [FieldOffset(0)] public WinKeybdInput ki;
            [FieldOffset(0)] public WinHardwareInput hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WinMouseInput
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WinKeybdInput
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WinHardwareInput
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        private static bool IsExtendedVk(int vk)
        {
            return vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 ||
                   vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
                   vk == 0x2D || vk == 0x2E || vk == 0xA3 || vk == 0xA5 ||
                   vk == 0x5B || vk == 0x5C;
        }

        private static void SendHardwareKey(int vk, bool down)
        {
            ushort scan = (ushort)MapVirtualKey((uint)vk, 0);
            uint flags = 0x0008u; // KEYEVENTF_SCANCODE (required by DirectInput / RawInput / RDR2 / Steam games!)
            if (IsExtendedVk(vk)) flags |= 0x0001u; // KEYEVENTF_EXTENDEDKEY
            if (!down) flags |= 0x0002u; // KEYEVENTF_KEYUP
            WinInput[] inp = new WinInput[1];
            inp[0].type = 1u; // INPUT_KEYBOARD
            inp[0].u.ki.wVk = (ushort)vk;
            inp[0].u.ki.wScan = scan;
            inp[0].u.ki.dwFlags = flags;
            inp[0].u.ki.time = 0;
            inp[0].u.ki.dwExtraInfo = UIntPtr.Zero;
            SendInput(1u, inp, Marshal.SizeOf(typeof(WinInput)));
        }

        private static void SendHardwareMouse(uint flags, int dx, int dy, uint data)
        {
            WinInput[] inp = new WinInput[1];
            inp[0].type = 0u; // INPUT_MOUSE
            inp[0].u.mi.dx = dx;
            inp[0].u.mi.dy = dy;
            inp[0].u.mi.mouseData = data;
            inp[0].u.mi.dwFlags = flags;
            inp[0].u.mi.time = 0;
            inp[0].u.mi.dwExtraInfo = UIntPtr.Zero;
            SendInput(1u, inp, Marshal.SizeOf(typeof(WinInput)));
        }

        private static ImageCodecInfo _jpegCodec = null;
        private static readonly object _capLock = new object();
        private static Bitmap _capReuseBmp = null;
        private static int _capReuseW = 0;
        private static int _capReuseH = 0;
        private static MemoryStream _capReuseMs = new MemoryStream(131072);
        private static byte[] _latestFrameJpeg = null;
        private static long _lastFrameReqTicks = 0;
        private static int _bgCapW = 1280;
        private static int _bgCapH = 720;
        private static int _bgCapQ = 76;
        private static int _bgCapRunning = 0;

        // ---- Unattended WASAPI Loopback PC System Audio Capture ----
        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class MMDeviceEnumeratorCom { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator
        {
            int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
            int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice
        {
            int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioClient
        {
            int Initialize(int shareMode, int streamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr audioSessionGuid);
            int GetBufferSize(out uint pNumBufferFrames);
            int GetStreamLatency(out long phnsLatency);
            int GetCurrentPadding(out uint pNumPaddingFrames);
            int IsFormatSupported(int shareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
            int GetMixFormat(out IntPtr ppDeviceFormat);
            int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
            int Start();
            int Stop();
            int Reset();
            int SetEventHandle(IntPtr eventHandle);
            int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
        }

        [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioCaptureClient
        {
            int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
            int ReleaseBuffer(uint numFramesRead);
            int GetNextPacketSize(out uint pNumFramesInNextPacket);
        }

        private static readonly object _audioLock = new object();
        private static MemoryStream _audioRing = new MemoryStream(262144);
        private static int _audioSampleRate = 48000;
        private static long _lastAudioReqTicks = 0;
        private static int _audioLoopRunning = 0;

        private static void EnsureWasapiLoopbackRunning()
        {
            Interlocked.Exchange(ref _lastAudioReqTicks, DateTime.UtcNow.Ticks);
            if (Interlocked.CompareExchange(ref _audioLoopRunning, 1, 0) != 0) return;
            Thread t = new Thread(() =>
            {
                try
                {
                    IMMDeviceEnumerator enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
                    IMMDevice device;
                    if (enumerator.GetDefaultAudioEndpoint(0, 0, out device) != 0 || device == null) return;
                    Guid iidAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
                    object objClient;
                    if (device.Activate(ref iidAudioClient, 23, IntPtr.Zero, out objClient) != 0 || objClient == null) return;
                    IAudioClient client = (IAudioClient)objClient;
                    IntPtr fmtPtr;
                    if (client.GetMixFormat(out fmtPtr) != 0 || fmtPtr == IntPtr.Zero) return;
                    try
                    {
                        ushort wTag = (ushort)Marshal.ReadInt16(fmtPtr, 0);
                        ushort nCh = (ushort)Marshal.ReadInt16(fmtPtr, 2);
                        int sr = Marshal.ReadInt32(fmtPtr, 4);
                        ushort bps = (ushort)Marshal.ReadInt16(fmtPtr, 14);
                        bool isFloat = (wTag == 3) || (wTag == 0xFFFE && Marshal.ReadInt32(fmtPtr, 24) == 3);
                        if (sr < 8000 || sr > 192000) sr = 48000;
                        if (nCh < 1) nCh = 2;
                        _audioSampleRate = sr;

                        // AUDCLNT_SHAREMODE_SHARED = 0, AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000
                        if (client.Initialize(0, 0x00020000, 1000000, 0, fmtPtr, IntPtr.Zero) != 0) return;
                        Guid iidCap = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
                        object objCap;
                        if (client.GetService(ref iidCap, out objCap) != 0 || objCap == null) return;
                        IAudioCaptureClient cap = (IAudioCaptureClient)objCap;
                        if (client.Start() != 0) return;

                        byte[] rawBuf = new byte[65536];
                        byte[] pcmOut = new byte[65536];
                        try
                        {
                            while (DateTime.UtcNow.Ticks - Interlocked.Read(ref _lastAudioReqTicks) < 40000000L) // 4s idle timeout
                            {
                                uint pktFrames = 0;
                                cap.GetNextPacketSize(out pktFrames);
                                if (pktFrames == 0)
                                {
                                    Thread.Sleep(8);
                                    continue;
                                }
                                while (pktFrames > 0)
                                {
                                    IntPtr dataPtr;
                                    uint frames;
                                    uint flags;
                                    ulong devPos, qpcPos;
                                    if (cap.GetBuffer(out dataPtr, out frames, out flags, out devPos, out qpcPos) != 0) break;
                                    try
                                    {
                                        int bytesPerSample = Math.Max(1, bps / 8);
                                        int srcBytes = (int)(frames * nCh * bytesPerSample);
                                        int outBytes = (int)(frames * 4); // stereo Int16
                                        if (outBytes > pcmOut.Length) pcmOut = new byte[outBytes];
                                        if ((flags & 2u) != 0 || dataPtr == IntPtr.Zero)
                                        {
                                            Array.Clear(pcmOut, 0, outBytes);
                                        }
                                        else
                                        {
                                            if (srcBytes > rawBuf.Length) rawBuf = new byte[srcBytes];
                                            Marshal.Copy(dataPtr, rawBuf, 0, srcBytes);
                                            int stride = nCh * bytesPerSample;
                                            for (int f = 0; f < (int)frames; f++)
                                            {
                                                int off = f * stride;
                                                short sl = 0, srS = 0;
                                                if (isFloat && bytesPerSample == 4)
                                                {
                                                    float fl = BitConverter.ToSingle(rawBuf, off);
                                                    float fr = nCh >= 2 ? BitConverter.ToSingle(rawBuf, off + 4) : fl;
                                                    if (fl > 1f) fl = 1f; else if (fl < -1f) fl = -1f;
                                                    if (fr > 1f) fr = 1f; else if (fr < -1f) fr = -1f;
                                                    sl = (short)(fl * 32767f);
                                                    srS = (short)(fr * 32767f);
                                                }
                                                else if (bytesPerSample == 2)
                                                {
                                                    sl = BitConverter.ToInt16(rawBuf, off);
                                                    srS = nCh >= 2 ? BitConverter.ToInt16(rawBuf, off + 2) : sl;
                                                }
                                                int o = f * 4;
                                                pcmOut[o] = (byte)(sl & 0xFF);
                                                pcmOut[o + 1] = (byte)((sl >> 8) & 0xFF);
                                                pcmOut[o + 2] = (byte)(srS & 0xFF);
                                                pcmOut[o + 3] = (byte)((srS >> 8) & 0xFF);
                                            }
                                        }
                                        lock (_audioLock)
                                        {
                                            if (_audioRing.Length > 192000) _audioRing.SetLength(0); // cap latency < 1s
                                            _audioRing.Write(pcmOut, 0, outBytes);
                                        }
                                    }
                                    finally
                                    {
                                        cap.ReleaseBuffer(frames);
                                    }
                                    cap.GetNextPacketSize(out pktFrames);
                                }
                            }
                        }
                        finally
                        {
                            try { client.Stop(); } catch { }
                        }
                    }
                    finally
                    {
                        Marshal.FreeCoTaskMem(fmtPtr);
                    }
                }
                catch { }
                finally
                {
                    Interlocked.Exchange(ref _audioLoopRunning, 0);
                }
            });
            t.IsBackground = true;
            t.SetApartmentState(ApartmentState.MTA);
            t.Start();
        }

        private static byte[] DrainWasapiAudioPacket()
        {
            EnsureWasapiLoopbackRunning();
            lock (_audioLock)
            {
                int pcmLen = (int)_audioRing.Length;
                byte[] outBuf = new byte[8 + pcmLen];
                byte[] srB = BitConverter.GetBytes(_audioSampleRate);
                byte[] chB = BitConverter.GetBytes(2);
                Buffer.BlockCopy(srB, 0, outBuf, 0, 4);
                Buffer.BlockCopy(chB, 0, outBuf, 4, 4);
                if (pcmLen > 0)
                {
                    Buffer.BlockCopy(_audioRing.GetBuffer(), 0, outBuf, 8, pcmLen);
                    _audioRing.SetLength(0);
                    _audioRing.Position = 0;
                }
                return outBuf;
            }
        }

        private static void EnsureBgCaptureRunning(int w, int h, int q)
        {
            _bgCapW = w;
            _bgCapH = h;
            _bgCapQ = q;
            Interlocked.Exchange(ref _lastFrameReqTicks, DateTime.UtcNow.Ticks);
            if (Interlocked.CompareExchange(ref _bgCapRunning, 1, 0) != 0) return;
            Thread t = new Thread(() =>
            {
                try
                {
                    while (DateTime.UtcNow.Ticks - Interlocked.Read(ref _lastFrameReqTicks) < 35000000L) // 3.5s idle timeout
                    {
                        long t0 = Stopwatch.GetTimestamp();
                        try
                        {
                            byte[] jpg = CaptureDesktopJpeg(_bgCapW, _bgCapH, _bgCapQ);
                            if (jpg != null && jpg.Length > 0)
                            {
                                _latestFrameJpeg = jpg;
                            }
                        }
                        catch { }
                        double ms = (Stopwatch.GetTimestamp() - t0) * 1000.0 / Stopwatch.Frequency;
                        int sleep = (int)Math.Max(1, 15.0 - ms);
                        Thread.Sleep(sleep);
                    }
                }
                finally
                {
                    Interlocked.Exchange(ref _bgCapRunning, 0);
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private static void GetPhysicalScreenSize(out int w, out int h)
        {
            w = 0;
            h = 0;
            IntPtr hdc = IntPtr.Zero;
            try
            {
                hdc = GetDC(IntPtr.Zero);
                if (hdc != IntPtr.Zero)
                {
                    w = GetDeviceCaps(hdc, 118); // DESKTOPHORZRES
                    h = GetDeviceCaps(hdc, 117); // DESKTOPVERTRES
                }
            }
            catch { }
            finally
            {
                if (hdc != IntPtr.Zero) ReleaseDC(IntPtr.Zero, hdc);
            }
            if (w <= 0) w = GetSystemMetrics(0);
            if (h <= 0) h = GetSystemMetrics(1);
            if (w <= 0) w = 1280;
            if (h <= 0) h = 720;
        }

        private static ImageCodecInfo GetJpegCodec()
        {
            if (_jpegCodec != null) return _jpegCodec;
            ImageCodecInfo[] codecs = ImageCodecInfo.GetImageEncoders();
            foreach (ImageCodecInfo c in codecs)
            {
                if (c.MimeType == "image/jpeg")
                {
                    _jpegCodec = c;
                    return c;
                }
            }
            return null;
        }

        private static byte[] CaptureDesktopJpeg(int tw, int th, int quality)
        {
            if (tw < 320) tw = 320; else if (tw > 1920) tw = 1920;
            if (th < 180) th = 180; else if (th > 1080) th = 1080;
            if (quality < 40) quality = 40; else if (quality > 92) quality = 92;

            lock (_capLock)
            {
                int sw, sh;
                GetPhysicalScreenSize(out sw, out sh);
                if (_capReuseBmp == null || _capReuseW != tw || _capReuseH != th)
                {
                    if (_capReuseBmp != null) { try { _capReuseBmp.Dispose(); } catch { } }
                    _capReuseBmp = new Bitmap(tw, th, PixelFormat.Format24bppRgb);
                    _capReuseW = tw;
                    _capReuseH = th;
                }
                IntPtr screenDc = GetDC(IntPtr.Zero);
                if (screenDc != IntPtr.Zero)
                {
                    try
                    {
                        using (Graphics g = Graphics.FromImage(_capReuseBmp))
                        {
                            IntPtr destDc = g.GetHdc();
                            try
                            {
                                SetStretchBltMode(destDc, 3); // COLORONCOLOR (fast single-pass GPU/GDI scale)
                                StretchBlt(destDc, 0, 0, tw, th, screenDc, 0, 0, sw, sh, 0x00CC0020u);
                            }
                            finally
                            {
                                g.ReleaseHdc(destDc);
                            }
                        }
                    }
                    finally
                    {
                        ReleaseDC(IntPtr.Zero, screenDc);
                    }
                }
                _capReuseMs.SetLength(0);
                _capReuseMs.Position = 0;
                ImageCodecInfo codec = GetJpegCodec();
                if (codec != null)
                {
                    using (EncoderParameters ep = new EncoderParameters(1))
                    {
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
                        _capReuseBmp.Save(_capReuseMs, codec, ep);
                    }
                }
                else
                {
                    _capReuseBmp.Save(_capReuseMs, ImageFormat.Jpeg);
                }
                return _capReuseMs.ToArray();
            }
        }

        private static void HandleRemoteInput(string bodyText)
        {
            if (string.IsNullOrEmpty(bodyText)) return;
            try
            {
                string kind = ExtractJsonStringField(bodyText, "kind");
                if (kind == "key")
                {
                    Match mVk = Regex.Match(bodyText, "\"vk\"\\s*:\\s*(\\d+)");
                    if (!mVk.Success) return;
                    int vk = 0;
                    if (!int.TryParse(mVk.Groups[1].Value, out vk) || vk <= 0 || vk > 254) return;
                    bool down = Regex.IsMatch(bodyText, "\"down\"\\s*:\\s*true", RegexOptions.IgnoreCase);
                    SendHardwareKey(vk, down);
                }
                else if (kind == "mouse")
                {
                    Match mNx = Regex.Match(bodyText, "\"nx\"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)");
                    Match mNy = Regex.Match(bodyText, "\"ny\"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)");
                    if (mNx.Success && mNy.Success)
                    {
                        double nx = 0, ny = 0;
                        if (double.TryParse(mNx.Groups[1].Value, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out nx) &&
                            double.TryParse(mNy.Groups[1].Value, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out ny))
                        {
                            if (nx < 0) nx = 0; else if (nx > 1) nx = 1;
                            if (ny < 0) ny = 0; else if (ny > 1) ny = 1;
                            int w, h;
                            GetPhysicalScreenSize(out w, out h);
                            if (w > 0 && h > 0) SetCursorPos((int)Math.Round(nx * (w - 1)), (int)Math.Round(ny * (h - 1)));
                        }
                    }
                    string action = ExtractJsonStringField(bodyText, "action");
                    if (action == "delta")
                    {
                        int dx = 0, dy = 0;
                        Match mDx = Regex.Match(bodyText, "\"dx\"\\s*:\\s*(-?\\d+)");
                        Match mDy = Regex.Match(bodyText, "\"dy\"\\s*:\\s*(-?\\d+)");
                        if (mDx.Success) int.TryParse(mDx.Groups[1].Value, out dx);
                        if (mDy.Success) int.TryParse(mDy.Groups[1].Value, out dy);
                        if (dx != 0 || dy != 0) SendHardwareMouse(0x0001u, dx, dy, 0u);
                    }
                    else if (action == "down" || action == "up")
                    {
                        int btn = 0;
                        Match mBtn = Regex.Match(bodyText, "\"btn\"\\s*:\\s*(\\d+)");
                        if (mBtn.Success) int.TryParse(mBtn.Groups[1].Value, out btn);
                        uint flag = 0;
                        if (btn == 2) flag = action == "down" ? 0x0008u : 0x0010u;
                        else if (btn == 1) flag = action == "down" ? 0x0020u : 0x0040u;
                        else flag = action == "down" ? 0x0002u : 0x0004u;
                        SendHardwareMouse(flag, 0, 0, 0u);
                    }
                }
                else if (kind == "pad")
                {
                    int btns = 0, lt = 0, rt = 0, lx = 0, ly = 0, rx = 0, ry = 0;
                    string padType = "xbox";
                    Match mPt = Regex.Match(bodyText, "\"padType\"\\s*:\\s*\"([^\"]+)\"");
                    if (mPt.Success) padType = mPt.Groups[1].Value.ToLowerInvariant();
                    Match mB = Regex.Match(bodyText, "\"buttons\"\\s*:\\s*(\\d+)");
                    Match mLt = Regex.Match(bodyText, "\"lt\"\\s*:\\s*(\\d+)");
                    Match mRt = Regex.Match(bodyText, "\"rt\"\\s*:\\s*(\\d+)");
                    Match mLx = Regex.Match(bodyText, "\"lx\"\\s*:\\s*(-?\\d+)");
                    Match mLy = Regex.Match(bodyText, "\"ly\"\\s*:\\s*(-?\\d+)");
                    Match mRx = Regex.Match(bodyText, "\"rx\"\\s*:\\s*(-?\\d+)");
                    Match mRy = Regex.Match(bodyText, "\"ry\"\\s*:\\s*(-?\\d+)");
                    if (mB.Success) int.TryParse(mB.Groups[1].Value, out btns);
                    if (mLt.Success) int.TryParse(mLt.Groups[1].Value, out lt);
                    if (mRt.Success) int.TryParse(mRt.Groups[1].Value, out rt);
                    if (mLx.Success) int.TryParse(mLx.Groups[1].Value, out lx);
                    if (mLy.Success) int.TryParse(mLy.Groups[1].Value, out ly);
                    if (mRx.Success) int.TryParse(mRx.Groups[1].Value, out rx);
                    if (mRy.Success) int.TryParse(mRy.Groups[1].Value, out ry);
                    if (lt < 0) lt = 0; else if (lt > 255) lt = 255;
                    if (rt < 0) rt = 0; else if (rt > 255) rt = 255;
                    if (lx < -32768) lx = -32768; else if (lx > 32767) lx = 32767;
                    if (ly < -32768) ly = -32768; else if (ly > 32767) ly = 32767;
                    if (rx < -32768) rx = -32768; else if (rx > 32767) rx = 32767;
                    if (ry < -32768) ry = -32768; else if (ry > 32767) ry = 32767;
                    if (padType == "ds4" || padType == "dualsense")
                    {
                        VigemSubmitDs4((ushort)(btns & 0xFFFF), (byte)lt, (byte)rt, (short)lx, (short)ly, (short)rx, (short)ry);
                    }
                    else
                    {
                        VigemSubmitX360((ushort)(btns & 0xFFFF), (byte)lt, (byte)rt, (short)lx, (short)ly, (short)rx, (short)ry);
                    }
                }
                else if (kind == "pad_unplug")
                {
                    VigemUnplugX360();
                }
                else if (kind == "scroll")
                {
                    Match mD = Regex.Match(bodyText, "\"delta\"\\s*:\\s*(-?\\d+)");
                    if (mD.Success)
                    {
                        int delta = 0;
                        if (int.TryParse(mD.Groups[1].Value, out delta))
                        {
                            SendHardwareMouse(0x0800u, 0, 0, (uint)delta);
                        }
                    }
                }
            }
            catch { }
        }

        private static readonly object _winLock = new object();

        private static bool ShouldStartBigPictureFullscreen()
        {
            try
            {
                string prefsPath = GetPrefsPath();
                if (!File.Exists(prefsPath)) return false;
                string txt = File.ReadAllText(prefsPath, Encoding.UTF8);
                return Regex.IsMatch(txt, "\"bpAlwaysStart\"\\s*:\\s*true", RegexOptions.IgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        private static IntPtr FindMrtcadeAppWindow()
        {
            IntPtr chromeMatch = IntPtr.Zero;
            IntPtr fallbackMatch = IntPtr.Zero;
            uint myPid = (uint)Process.GetCurrentProcess().Id;
            try
            {
                EnumWindows((hWnd, lParam) =>
                {
                    if (!IsWindowVisible(hWnd)) return true;
                    uint pid;
                    GetWindowThreadProcessId(hWnd, out pid);
                    if (pid == myPid) return true;
                    StringBuilder sb = new StringBuilder(160);
                    GetWindowText(hWnd, sb, sb.Capacity);
                    string title = sb.ToString();
                    if (title.IndexOf("mrtcade", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        StringBuilder cls = new StringBuilder(64);
                        GetClassName(hWnd, cls, cls.Capacity);
                        if (cls.ToString().StartsWith("Chrome_WidgetWin", StringComparison.OrdinalIgnoreCase))
                        {
                            chromeMatch = hWnd;
                            return false;
                        }
                        if (fallbackMatch == IntPtr.Zero) fallbackMatch = hWnd;
                    }
                    return true;
                }, IntPtr.Zero);
            }
            catch { }
            return chromeMatch != IntPtr.Zero ? chromeMatch : fallbackMatch;
        }

        private static bool IsWindowTrulyFullscreen(IntPtr hwnd)
        {
            try
            {
                WinRect client;
                if (!GetClientRect(hwnd, out client)) return false;
                WinPoint topLeft = new WinPoint { X = 0, Y = 0 };
                ClientToScreen(hwnd, ref topLeft);

                IntPtr hMon = MonitorFromWindow(hwnd, 2); // MONITOR_DEFAULTTONEAREST
                MonitorInfo mi = new MonitorInfo();
                mi.cbSize = Marshal.SizeOf(typeof(MonitorInfo));
                if (!GetMonitorInfo(hMon, ref mi)) return false;

                int monW = mi.rcMonitor.Right - mi.rcMonitor.Left;
                int monH = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                int cliW = client.Right - client.Left;
                int cliH = client.Bottom - client.Top;

                // In genuine Chromium F11 fullscreen, the client area covers the entire monitor
                // including titlebar and taskbar (topLeft == rcMonitor top-left, cliH == monH).
                return cliW >= monW - 4 && cliH >= monH - 4 &&
                       topLeft.X <= mi.rcMonitor.Left + 4 &&
                       topLeft.Y <= mi.rcMonitor.Top + 4;
            }
            catch
            {
                return false;
            }
        }

        private static void FocusWindowReliably(IntPtr hwnd)
        {
            try
            {
                if (IsIconic(hwnd)) ShowWindow(hwnd, 9); // SW_RESTORE
                IntPtr fg = GetForegroundWindow();
                uint tmpPid;
                uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out tmpPid) : 0;
                uint curThread = GetCurrentThreadId();
                uint targetThread = GetWindowThreadProcessId(hwnd, out tmpPid);

                bool attachedFg = fgThread != 0 && fgThread != curThread && AttachThreadInput(curThread, fgThread, true);
                bool attachedTarget = targetThread != 0 && targetThread != curThread && AttachThreadInput(curThread, targetThread, true);
                try
                {
                    BringWindowToTop(hwnd);
                    SetForegroundWindow(hwnd);
                }
                finally
                {
                    if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
                    if (attachedFg) AttachThreadInput(curThread, fgThread, false);
                }
            }
            catch { }
        }

        private static void SendNativeF11()
        {
            const byte VK_F11 = 0x7A;
            const uint KEYEVENTF_KEYUP = 0x0002;
            byte scan = (byte)MapVirtualKey(VK_F11, 0);
            if (scan == 0) scan = 0x57;
            keybd_event(VK_F11, scan, 0, UIntPtr.Zero);
            Thread.Sleep(35);
            keybd_event(VK_F11, scan, KEYEVENTF_KEYUP, UIntPtr.Zero);
        }

        private static bool SetAppWindowFullscreen(bool enable)
        {
            lock (_winLock)
            {
                try
                {
                    IntPtr hwnd = IntPtr.Zero;
                    for (int w = 0; w < 25; w++)
                    {
                        hwnd = FindMrtcadeAppWindow();
                        if (hwnd != IntPtr.Zero) break;
                        Thread.Sleep(60);
                    }
                    if (hwnd == IntPtr.Zero) return false;

                    if (IsWindowTrulyFullscreen(hwnd) == enable)
                    {
                        return true;
                    }

                    for (int attempt = 0; attempt < 2; attempt++)
                    {
                        FocusWindowReliably(hwnd);
                        Thread.Sleep(60);
                        SendNativeF11();

                        for (int p = 0; p < 22; p++)
                        {
                            Thread.Sleep(40);
                            if (IsWindowTrulyFullscreen(hwnd) == enable)
                            {
                                return true;
                            }
                        }
                    }

                    return IsWindowTrulyFullscreen(hwnd) == enable;
                }
                catch
                {
                    return false;
                }
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct XInputBatteryInfo
        {
            public byte BatteryType;
            public byte BatteryLevel;
        }

        [DllImport("xinput1_4.dll", EntryPoint = "XInputGetBatteryInformation")]
        private static extern uint XInputGetBatteryInformation14(uint dwUserIndex, byte devType, out XInputBatteryInfo pBatteryInformation);

        [StructLayout(LayoutKind.Sequential)]
        private struct XInputGamepadNative
        {
            public ushort wButtons;
            public byte bLeftTrigger;
            public byte bRightTrigger;
            public short sThumbLX;
            public short sThumbLY;
            public short sThumbRX;
            public short sThumbRY;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct XInputStateNative
        {
            public uint dwPacketNumber;
            public XInputGamepadNative Gamepad;
        }

        [DllImport("xinput1_4.dll", EntryPoint = "XInputGetState")]
        private static extern uint XInputGetState14(uint dwUserIndex, out XInputStateNative pState);

        [StructLayout(LayoutKind.Sequential)]
        private struct JoyInfoExNative
        {
            public uint dwSize;
            public uint dwFlags;
            public uint dwXpos;
            public uint dwYpos;
            public uint dwZpos;
            public uint dwRpos;
            public uint dwUpos;
            public uint dwVpos;
            public uint dwButtons;
            public uint dwButtonNumber;
            public uint dwPOV;
            public uint dwReserved1;
            public uint dwReserved2;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct JoyCapsWNative
        {
            public ushort wMid;
            public ushort wPid;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szPname;
            public uint wXmin, wXmax, wYmin, wYmax, wZmin, wZmax;
            public uint wNumButtons, wPeriodMin, wPeriodMax;
            public uint wRmin, wRmax, wUmin, wUmax, wVmin, wVmax;
            public uint wCaps, wMaxAxes, wNumAxes, wMaxButtons;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szRegKey;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string szOEMVxD;
        }

        [DllImport("winmm.dll", EntryPoint = "joyGetPosEx")]
        private static extern uint JoyGetPosExNative(uint uJoyID, ref JoyInfoExNative pji);

        [DllImport("winmm.dll", EntryPoint = "joyGetDevCapsW", CharSet = CharSet.Unicode)]
        private static extern uint JoyGetDevCapsWNative(uint uJoyID, out JoyCapsWNative pjc, uint cbjc);

        [StructLayout(LayoutKind.Sequential)]
        private struct SpDeviceInterfaceDataNative
        {
            public uint cbSize;
            public Guid InterfaceClassGuid;
            public uint Flags;
            public IntPtr Reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HidAttributesNative
        {
            public uint Size;
            public ushort VendorID;
            public ushort ProductID;
            public ushort VersionNumber;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HidpCapsNative
        {
            public ushort Usage;
            public ushort UsagePage;
            public ushort InputReportByteLength;
            public ushort OutputReportByteLength;
            public ushort FeatureReportByteLength;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)]
            public ushort[] Reserved;
            public ushort NumberLinkCollectionNodes;
            public ushort NumberInputButtonCaps;
            public ushort NumberInputValueCaps;
            public ushort NumberInputDataIndices;
            public ushort NumberOutputButtonCaps;
            public ushort NumberOutputValueCaps;
            public ushort NumberOutputDataIndices;
            public ushort NumberFeatureButtonCaps;
            public ushort NumberFeatureValueCaps;
            public ushort NumberFeatureDataIndices;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeOverlappedEx
        {
            public IntPtr InternalLow;
            public IntPtr InternalHigh;
            public int OffsetLow;
            public int OffsetHigh;
            public IntPtr EventHandle;
        }

        [DllImport("hid.dll", SetLastError = true)]
        private static extern void HidD_GetHidGuid(out Guid hidGuid);

        [DllImport("hid.dll", SetLastError = true)]
        private static extern bool HidD_GetAttributes(IntPtr hidDeviceObject, ref HidAttributesNative attributes);

        [DllImport("hid.dll", SetLastError = true)]
        private static extern bool HidD_GetPreparsedData(IntPtr hidDeviceObject, out IntPtr preparsedData);

        [DllImport("hid.dll", SetLastError = true)]
        private static extern bool HidD_FreePreparsedData(IntPtr preparsedData);

        [DllImport("hid.dll", SetLastError = true)]
        private static extern int HidP_GetCaps(IntPtr preparsedData, out HidpCapsNative capabilities);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr SetupDiGetClassDevs(ref Guid classGuid, string enumerator, IntPtr hwndParent, uint flags);

        [DllImport("setupapi.dll", SetLastError = true)]
        private static extern bool SetupDiEnumDeviceInterfaces(IntPtr deviceInfoSet, IntPtr deviceInfoData, ref Guid interfaceClassGuid, uint memberIndex, ref SpDeviceInterfaceDataNative deviceInterfaceData);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr deviceInfoSet, ref SpDeviceInterfaceDataNative deviceInterfaceData, IntPtr detailData, uint detailDataSize, out uint requiredSize, IntPtr deviceInfoData);

        [DllImport("setupapi.dll", SetLastError = true)]
        private static extern bool SetupDiDestroyDeviceInfoList(IntPtr deviceInfoSet);

        [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateHidFile(string lpFileName, uint dwDesiredAccess, uint dwShareMode, IntPtr lpSecurityAttributes, uint dwCreationDisposition, uint dwFlagsAndAttributes, IntPtr hTemplateFile);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool ReadFile(IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, ref NativeOverlappedEx lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool DeviceIoControl(
            IntPtr hDevice, uint dwIoControlCode,
            byte[] lpInBuffer, uint nInBufferSize,
            byte[] lpOutBuffer, uint nOutBufferSize,
            out uint lpBytesReturned, IntPtr lpOverlapped);

        // ---- Native ViGEmBus Virtual Controller (Xbox 360 + DualShock 4 / DualSense, Zero External DLLs) ----
        private static readonly object _vigemLock = new object();
        private static IntPtr _vigemHandle = IntPtr.Zero;
        private static uint _vigemSerial = 0;
        private static uint _vigemTargetType = 99; // 0 = Xbox360Wired, 2 = DualShock4Wired

        private static string FindVigemBusDevicePath()
        {
            Guid vigemGuid = new Guid("96E42B22-F5E9-42F8-B043-ED0F932F014F");
            IntPtr devInfo = SetupDiGetClassDevs(ref vigemGuid, null, IntPtr.Zero, 0x12u); // DIGCF_PRESENT | DIGCF_DEVICEINTERFACE
            if (devInfo == IntPtr.Zero || devInfo == new IntPtr(-1)) return "";
            try
            {
                SpDeviceInterfaceDataNative ifData = new SpDeviceInterfaceDataNative();
                ifData.cbSize = (uint)Marshal.SizeOf(typeof(SpDeviceInterfaceDataNative));
                if (!SetupDiEnumDeviceInterfaces(devInfo, IntPtr.Zero, ref vigemGuid, 0u, ref ifData)) return "";
                uint reqSize = 0;
                SetupDiGetDeviceInterfaceDetail(devInfo, ref ifData, IntPtr.Zero, 0u, out reqSize, IntPtr.Zero);
                if (reqSize <= 4 || reqSize > 4096) return "";
                IntPtr buf = Marshal.AllocHGlobal((int)reqSize);
                try
                {
                    Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                    uint dummy;
                    if (!SetupDiGetDeviceInterfaceDetail(devInfo, ref ifData, buf, reqSize, out dummy, IntPtr.Zero)) return "";
                    return Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4)) ?? "";
                }
                finally
                {
                    Marshal.FreeHGlobal(buf);
                }
            }
            catch { return ""; }
            finally
            {
                SetupDiDestroyDeviceInfoList(devInfo);
            }
        }

        private static bool VigemEnsurePlugged(uint targetType)
        {
            lock (_vigemLock)
            {
                if (_vigemHandle != IntPtr.Zero && _vigemSerial != 0)
                {
                    if (_vigemTargetType == targetType) return true;
                    // Switch virtual controller type cleanly (unplug previous target)
                    byte[] unplug = new byte[8];
                    Buffer.BlockCopy(BitConverter.GetBytes(8u), 0, unplug, 0, 4);
                    Buffer.BlockCopy(BitConverter.GetBytes(_vigemSerial), 0, unplug, 4, 4);
                    uint uret;
                    try { DeviceIoControl(_vigemHandle, 0x002AA008u, unplug, 8u, null, 0u, out uret, IntPtr.Zero); } catch { }
                    try { CloseHandle(_vigemHandle); } catch { }
                    _vigemHandle = IntPtr.Zero;
                    _vigemSerial = 0;
                    _vigemTargetType = 99;
                }
                string devPath = FindVigemBusDevicePath();
                if (string.IsNullOrEmpty(devPath)) return false;
                IntPtr h = CreateHidFile(devPath, 0xC0000000u, 3u, IntPtr.Zero, 3u, 0x80u, IntPtr.Zero);
                if (h == IntPtr.Zero || h == new IntPtr(-1)) return false;

                uint ret;
                // IOCTL_VIGEM_CHECK_VERSION = 0x002AA00C ([Size=8, Version=1])
                byte[] ver = new byte[8];
                Buffer.BlockCopy(BitConverter.GetBytes(8u), 0, ver, 0, 4);
                Buffer.BlockCopy(BitConverter.GetBytes(1u), 0, ver, 4, 4);
                if (!DeviceIoControl(h, 0x002AA00Cu, ver, 8u, null, 0u, out ret, IntPtr.Zero))
                {
                    CloseHandle(h);
                    return false;
                }

                ushort vid = targetType == 2u ? (ushort)0x054C : (ushort)0x045E;
                ushort pid = targetType == 2u ? (ushort)0x05C4 : (ushort)0x028E;

                // IOCTL_VIGEM_PLUGIN_TARGET = 0x002AA004 ([Size=16, SerialNo, TargetType, Vid, Pid])
                for (uint serial = 1; serial <= 4; serial++)
                {
                    byte[] plug = new byte[16];
                    Buffer.BlockCopy(BitConverter.GetBytes(16u), 0, plug, 0, 4);
                    Buffer.BlockCopy(BitConverter.GetBytes(serial), 0, plug, 4, 4);
                    Buffer.BlockCopy(BitConverter.GetBytes(targetType), 0, plug, 8, 4);
                    Buffer.BlockCopy(BitConverter.GetBytes(vid), 0, plug, 12, 2);
                    Buffer.BlockCopy(BitConverter.GetBytes(pid), 0, plug, 14, 2);
                    if (DeviceIoControl(h, 0x002AA004u, plug, 16u, null, 0u, out ret, IntPtr.Zero))
                    {
                        byte[] wait = new byte[8];
                        Buffer.BlockCopy(BitConverter.GetBytes(8u), 0, wait, 0, 4);
                        Buffer.BlockCopy(BitConverter.GetBytes(serial), 0, wait, 4, 4);
                        DeviceIoControl(h, 0x002AA010u, wait, 8u, null, 0u, out ret, IntPtr.Zero);
                        _vigemHandle = h;
                        _vigemSerial = serial;
                        _vigemTargetType = targetType;
                        return true;
                    }
                }
                CloseHandle(h);
                return false;
            }
        }

        private static bool VigemSubmitX360(ushort buttons, byte lt, byte rt, short lx, short ly, short rx, short ry)
        {
            if (!VigemEnsurePlugged(0u)) return false;
            lock (_vigemLock)
            {
                if (_vigemHandle == IntPtr.Zero || _vigemSerial == 0) return false;
                // IOCTL_XUSB_SUBMIT_REPORT = 0x002AA808 ([Size=20, SerialNo, wButtons, bLT, bRT, sLX, sLY, sRX, sRY])
                byte[] rep = new byte[20];
                Buffer.BlockCopy(BitConverter.GetBytes(20u), 0, rep, 0, 4);
                Buffer.BlockCopy(BitConverter.GetBytes(_vigemSerial), 0, rep, 4, 4);
                Buffer.BlockCopy(BitConverter.GetBytes(buttons), 0, rep, 8, 2);
                rep[10] = lt;
                rep[11] = rt;
                Buffer.BlockCopy(BitConverter.GetBytes(lx), 0, rep, 12, 2);
                Buffer.BlockCopy(BitConverter.GetBytes(ly), 0, rep, 14, 2);
                Buffer.BlockCopy(BitConverter.GetBytes(rx), 0, rep, 16, 2);
                Buffer.BlockCopy(BitConverter.GetBytes(ry), 0, rep, 18, 2);
                uint ret;
                return DeviceIoControl(_vigemHandle, 0x002AA808u, rep, 20u, null, 0u, out ret, IntPtr.Zero);
            }
        }

        private static bool VigemSubmitDs4(ushort xbtns, byte lt, byte rt, short lx, short ly, short rx, short ry)
        {
            if (!VigemEnsurePlugged(2u)) return false;
            lock (_vigemLock)
            {
                if (_vigemHandle == IntPtr.Zero || _vigemSerial == 0) return false;
                bool up = (xbtns & 0x0001) != 0;
                bool down = (xbtns & 0x0002) != 0;
                bool left = (xbtns & 0x0004) != 0;
                bool right = (xbtns & 0x0008) != 0;
                ushort hat = 8; // Neutral
                if (up && right) hat = 1;
                else if (up && left) hat = 7;
                else if (down && right) hat = 3;
                else if (down && left) hat = 5;
                else if (up) hat = 0;
                else if (right) hat = 2;
                else if (down) hat = 4;
                else if (left) hat = 6;

                ushort dsBtns = hat;
                if ((xbtns & 0x4000) != 0) dsBtns |= 1 << 4; // Square (X)
                if ((xbtns & 0x1000) != 0) dsBtns |= 1 << 5; // Cross (A)
                if ((xbtns & 0x2000) != 0) dsBtns |= 1 << 6; // Circle (B)
                if ((xbtns & 0x8000) != 0) dsBtns |= 1 << 7; // Triangle (Y)
                if ((xbtns & 0x0100) != 0) dsBtns |= 1 << 8; // L1
                if ((xbtns & 0x0200) != 0) dsBtns |= 1 << 9; // R1
                if (lt > 64) dsBtns |= 1 << 10;              // L2 digital
                if (rt > 64) dsBtns |= 1 << 11;              // R2 digital
                if ((xbtns & 0x0020) != 0) dsBtns |= 1 << 12; // Share (Back)
                if ((xbtns & 0x0010) != 0) dsBtns |= 1 << 13; // Options (Start)
                if ((xbtns & 0x0040) != 0) dsBtns |= 1 << 14; // L3
                if ((xbtns & 0x0080) != 0) dsBtns |= 1 << 15; // R3

                byte special = (byte)(((xbtns & 0x0400) != 0) ? 1 : 0); // PS button
                // IOCTL_DS4_SUBMIT_REPORT = 0x002AA80C (28 bytes)
                byte[] rep = new byte[28];
                Buffer.BlockCopy(BitConverter.GetBytes(28u), 0, rep, 0, 4);
                Buffer.BlockCopy(BitConverter.GetBytes(_vigemSerial), 0, rep, 4, 4);
                rep[8] = (byte)((lx + 32768) >> 8);
                rep[9] = (byte)((32767 - ly) >> 8);
                rep[10] = (byte)((rx + 32768) >> 8);
                rep[11] = (byte)((32767 - ry) >> 8);
                Buffer.BlockCopy(BitConverter.GetBytes(dsBtns), 0, rep, 12, 2);
                rep[14] = special;
                rep[15] = lt;
                rep[16] = rt;
                uint ret;
                return DeviceIoControl(_vigemHandle, 0x002AA80Cu, rep, 28u, null, 0u, out ret, IntPtr.Zero);
            }
        }

        private static void VigemUnplugX360()
        {
            lock (_vigemLock)
            {
                if (_vigemHandle != IntPtr.Zero)
                {
                    if (_vigemSerial != 0)
                    {
                        byte[] unplug = new byte[8];
                        Buffer.BlockCopy(BitConverter.GetBytes(8u), 0, unplug, 0, 4);
                        Buffer.BlockCopy(BitConverter.GetBytes(_vigemSerial), 0, unplug, 4, 4);
                        uint ret;
                        try { DeviceIoControl(_vigemHandle, 0x002AA008u, unplug, 8u, null, 0u, out ret, IntPtr.Zero); } catch { }
                    }
                    try { CloseHandle(_vigemHandle); } catch { }
                    _vigemHandle = IntPtr.Zero;
                    _vigemSerial = 0;
                    _vigemTargetType = 99;
                }
            }
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateEvent(IntPtr lpEventAttributes, bool bManualReset, bool bInitialState, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetOverlappedResult(IntPtr hFile, ref NativeOverlappedEx lpOverlapped, out uint lpNumberOfBytesTransferred, bool bWait);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CancelIo(IntPtr hFile);

        private sealed class SonyHidState
        {
            public string Id;
            public double[] Buttons;
            public double[] Axes;
            public double? BatteryLevel;
            public bool Charging;
            public bool Wireless;
        }

        private static readonly object _sonyHidLock = new object();
        private static SonyHidState _sonyHidState = null;
        private static bool _sonyHidThreadStarted = false;

        private static double U8Axis(byte v)
        {
            double f = ((double)v / 127.5) - 1.0;
            if (Math.Abs(f) < 0.04) return 0.0;
            if (f < -1.0) return -1.0;
            if (f > 1.0) return 1.0;
            return f;
        }

        private static SonyHidState DecodeSonyHidReport(ushort pid, int inputLen, byte[] buf, int n)
        {
            if (n < 10) return null;
            bool isDs5 = (pid == 0x0CE6 || pid == 0x0DF2);
            byte rep = buf[0];
            bool isBt = (inputLen >= 78 || rep == 0x31 || rep == 0x11);

            double lx, ly, rx, ry, l2a, r2a;
            byte b0, b1, b2;
            int batByte = -1;

            if (isDs5)
            {
                if (rep == 0x31 && n >= 12)
                {
                    lx = U8Axis(buf[2]); ly = U8Axis(buf[3]); rx = U8Axis(buf[4]); ry = U8Axis(buf[5]);
                    l2a = buf[6] / 255.0; r2a = buf[7] / 255.0;
                    b0 = buf[9]; b1 = buf[10]; b2 = buf[11];
                    if (n >= 55) batByte = buf[54];
                }
                else if (rep == 0x01 && !isBt && n >= 11)
                {
                    lx = U8Axis(buf[1]); ly = U8Axis(buf[2]); rx = U8Axis(buf[3]); ry = U8Axis(buf[4]);
                    l2a = buf[5] / 255.0; r2a = buf[6] / 255.0;
                    b0 = buf[8]; b1 = buf[9]; b2 = buf[10];
                    if (n >= 54) batByte = buf[53];
                }
                else if (rep == 0x01 && n >= 10)
                {
                    lx = U8Axis(buf[1]); ly = U8Axis(buf[2]); rx = U8Axis(buf[3]); ry = U8Axis(buf[4]);
                    b0 = buf[5]; b1 = buf[6]; b2 = buf[7];
                    l2a = buf[8] / 255.0; r2a = buf[9] / 255.0;
                }
                else return null;
            }
            else
            {
                if (rep == 0x11 && n >= 12)
                {
                    lx = U8Axis(buf[3]); ly = U8Axis(buf[4]); rx = U8Axis(buf[5]); ry = U8Axis(buf[6]);
                    b0 = buf[7]; b1 = buf[8]; b2 = buf[9];
                    l2a = buf[10] / 255.0; r2a = buf[11] / 255.0;
                    if (n >= 33) batByte = buf[32];
                }
                else if (rep == 0x01 && n >= 10)
                {
                    lx = U8Axis(buf[1]); ly = U8Axis(buf[2]); rx = U8Axis(buf[3]); ry = U8Axis(buf[4]);
                    b0 = buf[5]; b1 = buf[6]; b2 = buf[7];
                    l2a = buf[8] / 255.0; r2a = buf[9] / 255.0;
                    if (!isBt && n >= 31) batByte = buf[30];
                }
                else return null;
            }

            int hat = b0 & 0x0F;
            double up = (hat == 0 || hat == 1 || hat == 7) ? 1.0 : 0.0;
            double rt = (hat == 1 || hat == 2 || hat == 3) ? 1.0 : 0.0;
            double dn = (hat == 3 || hat == 4 || hat == 5) ? 1.0 : 0.0;
            double lf = (hat == 5 || hat == 6 || hat == 7) ? 1.0 : 0.0;

            double sq = (b0 & 0x10) != 0 ? 1.0 : 0.0;
            double cr = (b0 & 0x20) != 0 ? 1.0 : 0.0;
            double ci = (b0 & 0x40) != 0 ? 1.0 : 0.0;
            double tr = (b0 & 0x80) != 0 ? 1.0 : 0.0;
            double l1 = (b1 & 0x01) != 0 ? 1.0 : 0.0;
            double r1 = (b1 & 0x02) != 0 ? 1.0 : 0.0;
            double l2 = Math.Max(l2a, (b1 & 0x04) != 0 ? 1.0 : 0.0);
            double r2 = Math.Max(r2a, (b1 & 0x08) != 0 ? 1.0 : 0.0);
            double create = (b1 & 0x10) != 0 ? 1.0 : 0.0;
            double options = (b1 & 0x20) != 0 ? 1.0 : 0.0;
            double l3 = (b1 & 0x40) != 0 ? 1.0 : 0.0;
            double r3 = (b1 & 0x80) != 0 ? 1.0 : 0.0;
            double psBtn = ((b2 & 0x01) != 0 || (b2 & 0x02) != 0) ? 1.0 : 0.0;

            double? batLvl = null;
            bool chg = !isBt;
            if (batByte >= 0)
            {
                int rawN = Math.Min(9, batByte & 0x0F);
                batLvl = Math.Max(0.05, Math.Min(1.0, (rawN + 1) / 10.0));
                chg = (batByte & 0x10) != 0;
            }

            SonyHidState st = new SonyHidState();
            st.Id = isDs5
                ? (isBt ? "DualSense Wireless Controller (Bluetooth HID)" : "DualSense Wireless Controller (USB HID)")
                : (isBt ? "DualShock 4 Wireless Controller (Bluetooth HID)" : "DualShock 4 Wireless Controller (USB HID)");
            st.Buttons = new double[] { cr, ci, sq, tr, l1, r1, l2, r2, create, options, l3, r3, up, dn, lf, rt, psBtn };
            st.Axes = new double[] { lx, ly, rx, ry };
            st.BatteryLevel = batLvl;
            st.Charging = chg;
            st.Wireless = isBt;
            return st;
        }

        private static bool OpenFirstSonyHid(out IntPtr handle, out ushort pid, out int inputLen)
        {
            handle = IntPtr.Zero;
            pid = 0;
            inputLen = 78;
            IntPtr invalid = new IntPtr(-1);
            Guid hidGuid;
            HidD_GetHidGuid(out hidGuid);
            IntPtr devInfo = SetupDiGetClassDevs(ref hidGuid, null, IntPtr.Zero, 0x00000012);
            if (devInfo == IntPtr.Zero || devInfo == invalid) return false;
            try
            {
                for (uint idx = 0; idx < 256; idx++)
                {
                    SpDeviceInterfaceDataNative iface = new SpDeviceInterfaceDataNative();
                    iface.cbSize = (uint)Marshal.SizeOf(typeof(SpDeviceInterfaceDataNative));
                    if (!SetupDiEnumDeviceInterfaces(devInfo, IntPtr.Zero, ref hidGuid, idx, ref iface)) break;
                    uint reqSize;
                    SetupDiGetDeviceInterfaceDetail(devInfo, ref iface, IntPtr.Zero, 0, out reqSize, IntPtr.Zero);
                    if (reqSize < 8 || reqSize > 4096) continue;
                    IntPtr detailMem = Marshal.AllocHGlobal((int)reqSize);
                    try
                    {
                        Marshal.WriteInt32(detailMem, IntPtr.Size == 8 ? 8 : 6);
                        uint dummy;
                        if (!SetupDiGetDeviceInterfaceDetail(devInfo, ref iface, detailMem, reqSize, out dummy, IntPtr.Zero)) continue;
                        string devPath = Marshal.PtrToStringUni(new IntPtr(detailMem.ToInt64() + 4));
                        if (string.IsNullOrEmpty(devPath)) continue;
                        IntPtr h = CreateHidFile(devPath, 0x80000000u, 0x00000003u, IntPtr.Zero, 3u, 0x40000000u, IntPtr.Zero);
                        if (h == IntPtr.Zero || h == invalid) continue;
                        HidAttributesNative attrs = new HidAttributesNative();
                        attrs.Size = (uint)Marshal.SizeOf(typeof(HidAttributesNative));
                        bool matched = false;
                        if (HidD_GetAttributes(h, ref attrs) && attrs.VendorID == 0x054C &&
                            (attrs.ProductID == 0x0CE6 || attrs.ProductID == 0x0DF2 || attrs.ProductID == 0x05C4 || attrs.ProductID == 0x09CC))
                        {
                            IntPtr pp;
                            bool isPad = true;
                            int inL = 78;
                            if (HidD_GetPreparsedData(h, out pp) && pp != IntPtr.Zero)
                            {
                                try
                                {
                                    HidpCapsNative caps;
                                    if (HidP_GetCaps(pp, out caps) >= 0)
                                    {
                                        isPad = caps.UsagePage == 0x01 && (caps.Usage == 0x05 || caps.Usage == 0x04);
                                        if (caps.InputReportByteLength >= 10) inL = caps.InputReportByteLength;
                                    }
                                }
                                finally { HidD_FreePreparsedData(pp); }
                            }
                            if (isPad)
                            {
                                handle = h;
                                pid = attrs.ProductID;
                                inputLen = inL;
                                matched = true;
                            }
                        }
                        if (matched) return true;
                        CloseHandle(h);
                    }
                    finally { Marshal.FreeHGlobal(detailMem); }
                }
            }
            finally { SetupDiDestroyDeviceInfoList(devInfo); }
            return false;
        }

        private static void EnsureSonyHidThread()
        {
            lock (_sonyHidLock)
            {
                if (_sonyHidThreadStarted) return;
                _sonyHidThreadStarted = true;
            }
            Thread t = new Thread(delegate()
            {
                while (true)
                {
                    IntPtr h;
                    ushort pid;
                    int inLen;
                    if (!OpenFirstSonyHid(out h, out pid, out inLen))
                    {
                        lock (_sonyHidLock) { _sonyHidState = null; }
                        Thread.Sleep(900);
                        continue;
                    }
                    IntPtr evt = CreateEvent(IntPtr.Zero, true, false, null);
                    byte[] buf = new byte[Math.Max(78, inLen)];
                    int errs = 0;
                    try
                    {
                        while (true)
                        {
                            NativeOverlappedEx ov = new NativeOverlappedEx();
                            ov.EventHandle = evt;
                            uint readBytes = 0;
                            bool ok = ReadFile(h, buf, (uint)buf.Length, out readBytes, ref ov);
                            bool got = ok;
                            if (!ok)
                            {
                                int le = Marshal.GetLastWin32Error();
                                if (le == 997)
                                {
                                    uint wr = WaitForSingleObject(evt, 80);
                                    if (wr == 0) got = GetOverlappedResult(h, ref ov, out readBytes, false);
                                    else { CancelIo(h); continue; }
                                }
                            }
                            if (got && readBytes >= 10)
                            {
                                errs = 0;
                                SonyHidState st = DecodeSonyHidReport(pid, inLen, buf, (int)readBytes);
                                if (st != null) { lock (_sonyHidLock) { _sonyHidState = st; } }
                            }
                            else
                            {
                                errs++;
                                if (errs >= 3) break;
                                Thread.Sleep(20);
                            }
                        }
                    }
                    catch { }
                    finally
                    {
                        if (evt != IntPtr.Zero) CloseHandle(evt);
                        CloseHandle(h);
                        lock (_sonyHidLock) { _sonyHidState = null; }
                    }
                    Thread.Sleep(600);
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private static double NormJoyAxis(uint val, uint min, uint max)
        {
            double span = max > min ? (double)(max - min) : 65535.0;
            double v = (((double)val - (double)min) / span) * 2.0 - 1.0;
            if (v < -1.0) return -1.0;
            if (v > 1.0) return 1.0;
            return v;
        }

        private static string BuildNativeGamepadsJson()
        {
            try { EnsureSonyHidThread(); } catch { }
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"ok\":true,\"pads\":[");
            int padCount = 0;
            int xinputCount = 0;
            bool sonyHidActive = false;
            System.Globalization.CultureInfo inv = System.Globalization.CultureInfo.InvariantCulture;

            try
            {
                SonyHidState sony = null;
                lock (_sonyHidLock) { sony = _sonyHidState; }
                if (sony != null && sony.Buttons != null && sony.Axes != null)
                {
                    sonyHidActive = true;
                    sb.Append("{\"index\":0,\"id\":\"").Append(JsonEsc(sony.Id)).Append("\",\"buttons\":[");
                    for (int b = 0; b < sony.Buttons.Length; b++) { if (b > 0) sb.Append(','); sb.Append(sony.Buttons[b].ToString("0.###", inv)); }
                    sb.Append("],\"axes\":[");
                    for (int a = 0; a < sony.Axes.Length; a++) { if (a > 0) sb.Append(','); sb.Append(sony.Axes[a].ToString("0.###", inv)); }
                    sb.Append("],\"battery\":{\"level\":");
                    sb.Append(sony.BatteryLevel.HasValue ? sony.BatteryLevel.Value.ToString("0.###", inv) : "null");
                    sb.Append(",\"charging\":").Append(sony.Charging ? "true" : "false");
                    sb.Append(",\"wireless\":").Append(sony.Wireless ? "true" : "false").Append("}}");
                    padCount++;
                }
            }
            catch { }

            try
            {
                for (uint i = 0; i < 4; i++)
                {
                    XInputStateNative st;
                    if (XInputGetState14(i, out st) == 0)
                    {
                        xinputCount++;
                        ushort wb = st.Gamepad.wButtons;
                        double lt = st.Gamepad.bLeftTrigger / 255.0;
                        double rt = st.Gamepad.bRightTrigger / 255.0;
                        double[] btns = new double[]
                        {
                            (wb & 0x1000) != 0 ? 1 : 0, (wb & 0x2000) != 0 ? 1 : 0, (wb & 0x4000) != 0 ? 1 : 0, (wb & 0x8000) != 0 ? 1 : 0,
                            (wb & 0x0100) != 0 ? 1 : 0, (wb & 0x0200) != 0 ? 1 : 0, lt, rt,
                            (wb & 0x0020) != 0 ? 1 : 0, (wb & 0x0010) != 0 ? 1 : 0, (wb & 0x0040) != 0 ? 1 : 0, (wb & 0x0080) != 0 ? 1 : 0,
                            (wb & 0x0001) != 0 ? 1 : 0, (wb & 0x0002) != 0 ? 1 : 0, (wb & 0x0004) != 0 ? 1 : 0, (wb & 0x0008) != 0 ? 1 : 0,
                            0
                        };
                        double lx = Math.Max(-1.0, Math.Min(1.0, st.Gamepad.sThumbLX / 32768.0));
                        double ly = Math.Max(-1.0, Math.Min(1.0, -st.Gamepad.sThumbLY / 32768.0));
                        double rx = Math.Max(-1.0, Math.Min(1.0, st.Gamepad.sThumbRX / 32768.0));
                        double ry = Math.Max(-1.0, Math.Min(1.0, -st.Gamepad.sThumbRY / 32768.0));
                        if (padCount > 0) sb.Append(',');
                        sb.Append("{\"index\":").Append(padCount).Append(",\"id\":\"XInput Controller #").Append(i + 1).Append(" (Native Bluetooth/USB)\",\"buttons\":[");
                        for (int b = 0; b < btns.Length; b++) { if (b > 0) sb.Append(','); sb.Append(btns[b].ToString("0.###", inv)); }
                        sb.Append("],\"axes\":[").Append(lx.ToString("0.###", inv)).Append(',').Append(ly.ToString("0.###", inv)).Append(',').Append(rx.ToString("0.###", inv)).Append(',').Append(ry.ToString("0.###", inv)).Append("]}");
                        padCount++;
                    }
                }
            }
            catch { }

            try
            {
                for (uint j = 0; j < 16; j++)
                {
                    JoyInfoExNative info = new JoyInfoExNative();
                    info.dwSize = (uint)Marshal.SizeOf(typeof(JoyInfoExNative));
                    info.dwFlags = 0x000000FF;
                    if (JoyGetPosExNative(j, ref info) != 0) continue;

                    JoyCapsWNative caps;
                    bool capsOk = JoyGetDevCapsWNative(j, out caps, (uint)Marshal.SizeOf(typeof(JoyCapsWNative))) == 0;
                    ushort vid = capsOk ? caps.wMid : (ushort)0;
                    ushort pid = capsOk ? caps.wPid : (ushort)0;
                    if (xinputCount > 0 && vid == 0x045E) continue;

                    string pname = capsOk && !string.IsNullOrEmpty(caps.szPname) ? caps.szPname.Trim() : "";
                    bool isSony = vid == 0x054C || pname.ToLowerInvariant().IndexOf("dualsense") >= 0 || pname.ToLowerInvariant().IndexOf("wireless controller") >= 0;
                    if (sonyHidActive && isSony) continue;
                    string label = (vid == 0x054C && (pid == 0x0CE6 || pid == 0x0DF2))
                        ? "DualSense Wireless Controller (Bluetooth HID)"
                        : (vid == 0x054C && (pid == 0x05C4 || pid == 0x09CC))
                            ? "DualShock 4 Wireless Controller (Bluetooth HID)"
                            : (!string.IsNullOrEmpty(pname) && pname != "Microsoft PC-joystick driver")
                                ? pname + " (Bluetooth/HID)"
                                : isSony ? "PlayStation Wireless Controller (Bluetooth HID)" : "Bluetooth HID Controller #" + (j + 1);

                    bool povValid = info.dwPOV < 65535 && info.dwPOV <= 36000;
                    double up = (povValid && (info.dwPOV <= 4500 || info.dwPOV >= 31500)) ? 1 : 0;
                    double rt = (povValid && info.dwPOV >= 4500 && info.dwPOV <= 13500) ? 1 : 0;
                    double dn = (povValid && info.dwPOV >= 13500 && info.dwPOV <= 22500) ? 1 : 0;
                    double lf = (povValid && info.dwPOV >= 22500 && info.dwPOV <= 31500) ? 1 : 0;

                    double lx = NormJoyAxis(info.dwXpos, capsOk ? caps.wXmin : 0u, capsOk ? caps.wXmax : 65535u);
                    double ly = NormJoyAxis(info.dwYpos, capsOk ? caps.wYmin : 0u, capsOk ? caps.wYmax : 65535u);
                    double rx = NormJoyAxis(info.dwZpos, capsOk ? caps.wZmin : 0u, capsOk ? caps.wZmax : 65535u);
                    double ry = NormJoyAxis(info.dwRpos, capsOk ? caps.wRmin : 0u, capsOk ? caps.wRmax : 65535u);

                    uint rawB = info.dwButtons;
                    double[] btns;
                    if (isSony)
                    {
                        double l2v = Math.Max((rawB & (1u << 6)) != 0 ? 1.0 : 0.0, Math.Max(0.0, Math.Min(1.0, info.dwUpos / 65535.0)));
                        double r2v = Math.Max((rawB & (1u << 7)) != 0 ? 1.0 : 0.0, Math.Max(0.0, Math.Min(1.0, info.dwVpos / 65535.0)));
                        btns = new double[]
                        {
                            (rawB & (1u << 1)) != 0 ? 1 : 0, (rawB & (1u << 2)) != 0 ? 1 : 0, (rawB & (1u << 0)) != 0 ? 1 : 0, (rawB & (1u << 3)) != 0 ? 1 : 0,
                            (rawB & (1u << 4)) != 0 ? 1 : 0, (rawB & (1u << 5)) != 0 ? 1 : 0, l2v, r2v,
                            (rawB & (1u << 8)) != 0 ? 1 : 0, (rawB & (1u << 9)) != 0 ? 1 : 0, (rawB & (1u << 10)) != 0 ? 1 : 0, (rawB & (1u << 11)) != 0 ? 1 : 0,
                            up, dn, lf, rt,
                            ((rawB & (1u << 12)) != 0 || (rawB & (1u << 13)) != 0) ? 1 : 0
                        };
                    }
                    else
                    {
                        btns = new double[]
                        {
                            (rawB & (1u << 0)) != 0 ? 1 : 0, (rawB & (1u << 1)) != 0 ? 1 : 0, (rawB & (1u << 2)) != 0 ? 1 : 0, (rawB & (1u << 3)) != 0 ? 1 : 0,
                            (rawB & (1u << 4)) != 0 ? 1 : 0, (rawB & (1u << 5)) != 0 ? 1 : 0, (rawB & (1u << 6)) != 0 ? 1 : 0, (rawB & (1u << 7)) != 0 ? 1 : 0,
                            (rawB & (1u << 8)) != 0 ? 1 : 0, (rawB & (1u << 9)) != 0 ? 1 : 0, (rawB & (1u << 10)) != 0 ? 1 : 0, (rawB & (1u << 11)) != 0 ? 1 : 0,
                            up, dn, lf, rt,
                            (rawB & (1u << 12)) != 0 ? 1 : 0
                        };
                    }

                    if (padCount > 0) sb.Append(',');
                    sb.Append("{\"index\":").Append(padCount).Append(",\"id\":\"").Append(JsonEsc(label)).Append("\",\"buttons\":[");
                    for (int b = 0; b < btns.Length; b++) { if (b > 0) sb.Append(','); sb.Append(btns[b].ToString("0.###", inv)); }
                    sb.Append("],\"axes\":[").Append(lx.ToString("0.###", inv)).Append(',').Append(ly.ToString("0.###", inv)).Append(',').Append(rx.ToString("0.###", inv)).Append(',').Append(ry.ToString("0.###", inv)).Append("]}");
                    padCount++;
                }
            }
            catch { }

            sb.Append("]}");
            return sb.ToString();
        }

        private static string BuildSystemBatteryJson()
        {
            bool hasLaptopBattery = false;
            int laptopPct = -1;
            bool laptopCharging = false;
            try
            {
                PowerStatus ps = SystemInformation.PowerStatus;
                bool noSysBat = (ps.BatteryChargeStatus & BatteryChargeStatus.NoSystemBattery) != 0;
                if (!noSysBat && ps.BatteryLifePercent >= 0f && ps.BatteryLifePercent <= 1f)
                {
                    hasLaptopBattery = true;
                    laptopPct = (int)Math.Round(ps.BatteryLifePercent * 100.0);
                    laptopCharging = ps.PowerLineStatus == PowerLineStatus.Online ||
                                     (ps.BatteryChargeStatus & BatteryChargeStatus.Charging) != 0;
                }
            }
            catch { }

            bool hasPad = false;
            bool padWired = false;
            int padPct = -1;
            try
            {
                for (uint i = 0; i < 4; i++)
                {
                    XInputBatteryInfo info;
                    uint rc = XInputGetBatteryInformation14(i, 0, out info);
                    if (rc == 0 && info.BatteryType != 0)
                    {
                        hasPad = true;
                        if (info.BatteryType == 1)
                        {
                            padWired = true;
                            padPct = 100;
                        }
                        else
                        {
                            // 0=Empty, 1=Low, 2=Medium, 3=Full
                            padPct = info.BatteryLevel == 0 ? 10 : info.BatteryLevel == 1 ? 25 : info.BatteryLevel == 2 ? 60 : 100;
                        }
                        break;
                    }
                }
            }
            catch { }

            return string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "{{\"laptop\":{{\"present\":{0},\"percent\":{1},\"charging\":{2}}},\"gamepad\":{{\"present\":{3},\"wired\":{4},\"percent\":{5}}}}}",
                hasLaptopBattery ? "true" : "false",
                laptopPct,
                laptopCharging ? "true" : "false",
                hasPad ? "true" : "false",
                padWired ? "true" : "false",
                padPct
            );
        }

        // =========================================================================
        // mrtcade Station — EmulationStation-Style Native Host Engine
        // =========================================================================
        private static readonly object _stationLock = new object();
        private static Process _activeExtProc = null;
        private static Process _activeEmbedProc = null;
        private static IntPtr _embedChildHwnd = IntPtr.Zero;
        private static IntPtr _embedParentHwnd = IntPtr.Zero;
        private static int _embedX = 0, _embedY = 0, _embedW = 0, _embedH = 0;
        private static bool _embedVisible = false;
        private static bool _embedDocked = false;
        private static int _embedSessionId = 0;
        private static Process _appProc = null;
        private static IntPtr _hiddenWindowHwnd = IntPtr.Zero;
        private static volatile bool _inSystemTray = false;
        private static NotifyIcon _trayIcon = null;
        private static Thread _trayThread = null;
        private static readonly object _trayLock = new object();

        private static Icon LoadEmbeddedTrayIcon()
        {
            try
            {
                Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("mrtcade.ico");
                if (s != null) return new Icon(s);
            }
            catch { }
            return SystemIcons.Application;
        }

        private static void MinimizeToSystemTray()
        {
            IntPtr hw = FindMrtcadeHostWindow();
            if (hw == IntPtr.Zero) hw = GetForegroundWindow();
            if (hw != IntPtr.Zero && IsWindow(hw))
            {
                _hiddenWindowHwnd = hw;
                ShowWindow(hw, 0); // SW_HIDE -> completely hidden from taskbar & screen
            }
            _inSystemTray = true;
            _lastActivity = DateTime.UtcNow;
            lock (_trayLock)
            {
                if (_trayThread != null && _trayThread.IsAlive) return;
                _trayThread = new Thread(() =>
                {
                    try
                    {
                        NotifyIcon ni = new NotifyIcon();
                        ni.Icon = LoadEmbeddedTrayIcon();
                        ni.Text = "mrtcade (System Tray)";
                        ContextMenu cm = new ContextMenu();
                        MenuItem openItem = new MenuItem("Open mrtcade");
                        openItem.Click += delegate { RestoreFromSystemTray(); };
                        MenuItem quitItem = new MenuItem("Quit mrtcade");
                        quitItem.Click += delegate { QuitAppCompletely(); };
                        cm.MenuItems.Add(openItem);
                        cm.MenuItems.Add("-");
                        cm.MenuItems.Add(quitItem);
                        ni.ContextMenu = cm;
                        ni.MouseClick += delegate(object sender, MouseEventArgs e)
                        {
                            if (e.Button == MouseButtons.Left) RestoreFromSystemTray();
                        };
                        ni.DoubleClick += delegate { RestoreFromSystemTray(); };
                        ni.Visible = true;
                        lock (_trayLock) { _trayIcon = ni; }
                        Application.Run();
                    }
                    catch { }
                });
                _trayThread.SetApartmentState(ApartmentState.STA);
                _trayThread.IsBackground = true;
                _trayThread.Start();
            }
        }

        private static void HideTrayIconOnly()
        {
            lock (_trayLock)
            {
                if (_trayIcon != null)
                {
                    try { _trayIcon.Visible = false; _trayIcon.Dispose(); } catch { }
                    _trayIcon = null;
                }
            }
            try { Application.ExitThread(); } catch { }
        }

        private static void RestoreFromSystemTray()
        {
            _inSystemTray = false;
            _lastActivity = DateTime.UtcNow;
            IntPtr hw = _hiddenWindowHwnd;
            _hiddenWindowHwnd = IntPtr.Zero;
            if (hw != IntPtr.Zero && IsWindow(hw))
            {
                try
                {
                    ShowWindow(hw, 5); // SW_SHOW
                    ShowWindow(hw, 9); // SW_RESTORE
                    SetForegroundWindow(hw);
                }
                catch { }
            }
            HideTrayIconOnly();
        }

        private static void QuitAppCompletely()
        {
            _inSystemTray = false;
            _running = false;
            HideTrayIconOnly();
            try
            {
                IntPtr hw = (_hiddenWindowHwnd != IntPtr.Zero && IsWindow(_hiddenWindowHwnd))
                    ? _hiddenWindowHwnd
                    : FindMrtcadeHostWindow();
                if (hw != IntPtr.Zero && IsWindow(hw))
                {
                    PostMessage(hw, 0x0010u, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
                }
                Thread.Sleep(140);
                if (_appProc != null && !_appProc.HasExited)
                {
                    try { _appProc.CloseMainWindow(); } catch { }
                    try { if (!_appProc.WaitForExit(400)) _appProc.Kill(); } catch { }
                }
            }
            catch { }
            try { DiscordDisconnect(); } catch { }
            try { Environment.Exit(0); } catch { }
        }

        private static IntPtr FindMrtcadeHostWindow()
        {
            if (_hiddenWindowHwnd != IntPtr.Zero && IsWindow(_hiddenWindowHwnd))
                return _hiddenWindowHwnd;
            IntPtr found = IntPtr.Zero;
            int bestArea = 0;
            uint appPid = 0;
            try { if (_appProc != null && !_appProc.HasExited) appPid = (uint)_appProc.Id; } catch { }
            EnumWindows((h, l) =>
            {
                if (!IsWindowVisible(h)) return true;
                StringBuilder sb = new StringBuilder(256);
                string title = GetWindowText(h, sb, sb.Capacity) > 0 ? sb.ToString() : "";
                uint wpid = 0;
                GetWindowThreadProcessId(h, out wpid);
                bool titleMatch = title.IndexOf("mrtcade", StringComparison.OrdinalIgnoreCase) >= 0;
                bool pidMatch = appPid != 0 && wpid == appPid;
                if (!titleMatch && !pidMatch) return true;
                WinRect r;
                if (!GetClientRect(h, out r)) return true;
                int w = r.Right - r.Left;
                int hh = r.Bottom - r.Top;
                if (w >= 400 && hh >= 250 && (w * hh) > bestArea)
                {
                    bestArea = w * hh;
                    found = h;
                }
                return true;
            }, IntPtr.Zero);
            return found;
        }

        private static IntPtr FindPcCoreGameWindow(uint targetPid)
        {
            IntPtr found = IntPtr.Zero;
            int bestArea = 0;
            EnumWindows((h, l) =>
            {
                if (!IsWindowVisible(h)) return true;
                uint pid = 0;
                GetWindowThreadProcessId(h, out pid);
                bool match = (targetPid != 0 && pid == targetPid);
                if (!match)
                {
                    try
                    {
                        Process p = Process.GetProcessById((int)pid);
                        string pn = (p.ProcessName ?? "").ToLowerInvariant();
                        if (pn == "pcsx2-qt" || pn == "pcsx2" || pn == "xemu") match = true;
                    }
                    catch { }
                }
                if (!match) return true;
                WinRect r;
                if (!GetWindowRect(h, out r)) return true;
                int w = r.Right - r.Left;
                int hh = r.Bottom - r.Top;
                if (w >= 200 && hh >= 150 && (w * hh) > bestArea)
                {
                    bestArea = w * hh;
                    found = h;
                }
                return true;
            }, IntPtr.Zero);
            return found;
        }

        private static void ApplyEmbedWindowPos()
        {
            IntPtr ch = _embedChildHwnd;
            IntPtr par = _embedParentHwnd;
            if (ch == IntPtr.Zero || !_embedDocked) return;
            if (!IsWindow(ch)) return;
            if (par == IntPtr.Zero || !IsWindow(par))
            {
                par = FindMrtcadeHostWindow();
                _embedParentHwnd = par;
            }
            if (par == IntPtr.Zero || !IsWindow(par)) return;
            if (!_embedVisible || _embedW < 32 || _embedH < 32 || IsIconic(par))
            {
                ShowWindow(ch, 0);
                return;
            }
            long style = GetWindowLongPtr(ch, -16).ToInt64();
            if ((style & 0x00CF0000L) != 0 || (style & 0x40000000L) != 0)
            {
                long clean = (style & ~0x00CF0000L & ~0x40000000L) | 0x90000000L;
                SetWindowLongPtr(ch, -16, new IntPtr(clean));
                long ex = GetWindowLongPtr(ch, -20).ToInt64();
                SetWindowLongPtr(ch, -20, new IntPtr(ex & ~0x00000301L));
                SetWindowLongPtr(ch, -8, par);
            }
            WinPoint pt = new WinPoint { X = _embedX, Y = _embedY };
            ClientToScreen(par, ref pt);
            SetWindowPos(ch, IntPtr.Zero, pt.X, pt.Y, _embedW, _embedH, 0x0070);
            ShowWindow(ch, 8);
        }

        private static void StartEmbedDockLoop(uint pid)
        {
            int sid = ++_embedSessionId;
            _embedChildHwnd = IntPtr.Zero;
            _embedDocked = true;
            _embedParentHwnd = FindMrtcadeHostWindow();
            Thread t = new Thread(() =>
            {
                IntPtr docked = IntPtr.Zero;
                for (int i = 0; i < 140; i++)
                {
                    if (_embedSessionId != sid) return;
                    Thread.Sleep(120);
                    docked = FindPcCoreGameWindow(pid);
                    if (docked != IntPtr.Zero)
                    {
                        _embedChildHwnd = docked;
                        if (_embedParentHwnd == IntPtr.Zero || !IsWindow(_embedParentHwnd))
                            _embedParentHwnd = FindMrtcadeHostWindow();
                        ApplyEmbedWindowPos();
                        break;
                    }
                }
                if (docked == IntPtr.Zero) return;
                int ticks = 0;
                while (_embedSessionId == sid)
                {
                    Thread.Sleep(33);
                    ticks++;
                    if (!IsWindow(_embedChildHwnd) || ticks % 10 == 0)
                    {
                        IntPtr next = FindPcCoreGameWindow(pid);
                        if (next != IntPtr.Zero && next != _embedChildHwnd)
                        {
                            _embedChildHwnd = next;
                        }
                        else if (!IsWindow(_embedChildHwnd))
                        {
                            break;
                        }
                    }
                    if (!_embedDocked) continue;
                    ApplyEmbedWindowPos();
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private static byte[] CaptureGameWindowJpeg(int maxW, int quality)
        {
            IntPtr ch = _embedChildHwnd;
            if (ch == IntPtr.Zero || !IsWindow(ch) || !IsWindowVisible(ch))
            {
                uint pid = 0;
                try { if (_activeEmbedProc != null && !_activeEmbedProc.HasExited) pid = (uint)_activeEmbedProc.Id; } catch { }
                ch = FindPcCoreGameWindow(pid);
            }
            if (ch == IntPtr.Zero || !IsWindow(ch) || !IsWindowVisible(ch)) return new byte[0];
            WinRect cr;
            if (!GetClientRect(ch, out cr)) return new byte[0];
            int cw = cr.Right - cr.Left;
            int chh = cr.Bottom - cr.Top;
            if (cw < 64 || chh < 64) return new byte[0];
            WinPoint pt = new WinPoint { X = 0, Y = 0 };
            ClientToScreen(ch, ref pt);
            int tw = Math.Min(cw, Math.Max(320, maxW));
            int th = Math.Max(64, (int)Math.Round((double)chh * tw / cw));
            using (Bitmap raw = new Bitmap(cw, chh, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
            {
                bool ok = false;
                using (Graphics g = Graphics.FromImage(raw))
                {
                    IntPtr hdc = g.GetHdc();
                    try { ok = PrintWindow(ch, hdc, 2); }
                    finally { g.ReleaseHdc(hdc); }
                }
                if (!ok)
                {
                    using (Graphics g = Graphics.FromImage(raw))
                    {
                        g.CopyFromScreen(pt.X, pt.Y, 0, 0, new Size(cw, chh), CopyPixelOperation.SourceCopy);
                        ok = true;
                    }
                }
                using (Bitmap scaled = new Bitmap(tw, th, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
                using (Graphics sg = Graphics.FromImage(scaled))
                using (MemoryStream ms = new MemoryStream())
                {
                    sg.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
                    sg.DrawImage(raw, 0, 0, tw, th);
                    ImageCodecInfo jpgEnc = null;
                    foreach (ImageCodecInfo c in ImageCodecInfo.GetImageEncoders())
                    {
                        if (c.FormatID == ImageFormat.Jpeg.Guid) { jpgEnc = c; break; }
                    }
                    if (jpgEnc != null)
                    {
                        EncoderParameters ep = new EncoderParameters(1);
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)Math.Max(40, Math.Min(92, quality)));
                        scaled.Save(ms, jpgEnc, ep);
                    }
                    else
                    {
                        scaled.Save(ms, ImageFormat.Jpeg);
                    }
                    return ms.ToArray();
                }
            }
        }
        private static string _activeExtGameId = "";
        private static string _activeExtTitle = "";
        private static string _activeExtSystem = "";
        private static string _activeExtExeDir = "";
        private static string _activeExtSteamAppId = "";
        private static DateTime _activeExtStartUtc = DateTime.MinValue;
        private static string _lastFinishedGameId = "";
        private static int _lastFinishedSeconds = 0;
        private static long _lastFinishedAtEpoch = 0;

        private static string GetStationConfigPath()
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "mrtcade"
            );
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "station.json");
        }

        private static string GetMediaCachePath()
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "mrtcade"
            );
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "media-cache.json");
        }

        private static string ExtractJsonStringField(string json, string key)
        {
            if (string.IsNullOrEmpty(json)) return "";
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            if (!m.Success) return "";
            string raw = m.Groups[1].Value;
            return raw.Replace("\\\"", "\"").Replace("\\\\", "\\").Replace("\\n", "\n").Replace("\\r", "").Replace("\\t", "\t");
        }

        private static bool ExtractJsonBoolField(string json, string key, bool fallback)
        {
            if (string.IsNullOrEmpty(json)) return fallback;
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(true|false)", RegexOptions.IgnoreCase);
            if (!m.Success) return fallback;
            return string.Equals(m.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase);
        }

        private static void HandleStationApi(NetworkStream stream, string method, string path, string query, string body)
        {
            try
            {
                if (path == "/api/station/config")
                {
                    string cfgPath = GetStationConfigPath();
                    if (method == "POST" && !string.IsNullOrEmpty(body))
                    {
                        File.WriteAllText(cfgPath, body, Encoding.UTF8);
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"saved\":true}"));
                    }
                    else
                    {
                        byte[] data = File.Exists(cfgPath) ? File.ReadAllBytes(cfgPath) : Encoding.UTF8.GetBytes("{}");
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", data);
                    }
                    return;
                }

                if (path == "/api/station/pick-folder")
                {
                    string picked = ShowStaFolderDialog(GetQueryParam(query, "title"));
                    string resp = string.IsNullOrEmpty(picked)
                        ? "{\"ok\":false,\"cancelled\":true}"
                        : "{\"ok\":true,\"path\":\"" + JsonEsc(picked) + "\"}";
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(resp));
                    return;
                }

                if (path == "/api/station/pick-file")
                {
                    string mode = GetQueryParam(query, "kind");
                    string filter = mode == "img"
                        ? "Images (*.png;*.jpg;*.jpeg;*.webp)|*.png;*.jpg;*.jpeg;*.webp|All Files (*.*)|*.*"
                        : mode == "core"
                            ? "Emulator Cores (*.dll)|*.dll|All Files (*.*)|*.*"
                            : mode == "game"
                                ? "All Games (*.exe;*.lnk;*.bat;*.iso;*.chd;*.cso;*.rvz;*.wbfs;*.gcm;*.nsp;*.xci;*.wua;*.wux;*.xex;*.bin;*.cue;*.pkg;*.nes;*.sfc;*.smc;*.gba;*.md;*.swf)|*.exe;*.lnk;*.bat;*.iso;*.chd;*.cso;*.rvz;*.wbfs;*.gcm;*.nsp;*.xci;*.wua;*.wux;*.xex;*.bin;*.cue;*.pkg;*.nes;*.sfc;*.smc;*.gba;*.md;*.swf|All Files (*.*)|*.*"
                                : "Executables (*.exe;*.bat;*.lnk)|*.exe;*.bat;*.lnk|All Files (*.*)|*.*";
                    string picked = ShowStaFileDialog(GetQueryParam(query, "title"), filter);
                    string resp = string.IsNullOrEmpty(picked)
                        ? "{\"ok\":false,\"cancelled\":true}"
                        : "{\"ok\":true,\"path\":\"" + JsonEsc(picked) + "\"}";
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(resp));
                    return;
                }

                if (path == "/api/station/init-root")
                {
                    string rootPath = ExtractJsonStringField(body, "rootFolder");
                    bool createDirs = ExtractJsonBoolField(body, "createFolders", true);
                    string json = InitStationRootFolderJson(rootPath, createDirs);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/detect-emulators")
                {
                    string rootPath = ExtractJsonStringField(body, "rootFolder");
                    string json = BuildDetectedEmulatorsJson(rootPath);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/steam-playtime")
                {
                    string json = BuildSteamPlaytimeJson();
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/steam-library")
                {
                    string json = BuildSteamOwnedLibraryJson();
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/steam-downloads")
                {
                    string watchParam = GetQueryParam(query, "watch");
                    string json = BuildSteamDownloadsJson(watchParam);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/scan")
                {
                    string json = ScanStationFoldersJson(body);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/launch")
                {
                    string json = LaunchExternalStationGame(body);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/download-rom")
                {
                    string json = StartStationRomDownload(body);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/download-progress")
                {
                    string json = BuildStationRomDownloadProgressJson();
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/window/minimize" && method == "POST")
                {
                    try { MinimizeToSystemTray(); } catch { }
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"tray\":true}"));
                    return;
                }

                if (path == "/api/window/close" && method == "POST")
                {
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                    System.Threading.ThreadPool.QueueUserWorkItem(delegate
                    {
                        try { System.Threading.Thread.Sleep(60); } catch { }
                        QuitAppCompletely();
                    });
                    return;
                }

                if (path == "/api/station/delete-rom-file" && method == "POST")
                {
                    try
                    {
                        string filePath = GetJsonStringField(body, "path");
                        if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath))
                        {
                            WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"deleted\":false}"));
                            return;
                        }
                        string fullTarget = Path.GetFullPath(filePath);
                        string romsRoot = Path.GetFullPath(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "mrtcade", "roms"));
                        string coresRoot = Path.GetFullPath(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "mrtcade", "cores"));
                        bool inRoms = fullTarget.StartsWith(romsRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
                        bool inCores = fullTarget.StartsWith(coresRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
                        if (!inRoms && !inCores)
                        {
                            WriteResponse(stream, "403 Forbidden", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"Refusing to delete file outside mrtcade cache directory.\"}"));
                            return;
                        }
                        File.Delete(fullTarget);
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"deleted\":true}"));
                    }
                    catch (Exception dex)
                    {
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"" + JsonEsc(dex.Message ?? "delete failed") + "\"}"));
                    }
                    return;
                }

                if (path == "/api/station/active")
                {
                    string json = BuildActiveExternalStatusJson();
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/station/kill")
                {
                    bool killed = KillActiveExternalProcess();
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(killed ? "{\"ok\":true}" : "{\"ok\":false}"));
                    return;
                }

                if (path == "/api/station/media")
                {
                    string filePath = GetQueryParam(query, "path");
                    ServeLocalStationMedia(stream, filePath);
                    return;
                }

                WriteResponse(stream, "404 Not Found", "application/json", Encoding.UTF8.GetBytes("{\"error\":\"unknown station endpoint\"}"));
            }
            catch (Exception ex)
            {
                WriteResponse(stream, "500 Internal Server Error", "application/json; charset=utf-8",
                    Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"" + JsonEsc(ex.Message ?? "station error") + "\"}"));
            }
        }

        // ---- PC-Only Managed Cores: PCSX2 (PS2) & Xemu (Xbox) ----
        private static string GetPcCoresRoot()
        {
            string d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "mrtcade", "cores");
            Directory.CreateDirectory(d);
            return d;
        }

        private static string FindFileRecursive(string dir, string[] patterns, int depth)
        {
            if (depth > 3 || string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return "";
            try
            {
                for (int i = 0; i < patterns.Length; i++)
                {
                    string[] files = Directory.GetFiles(dir, patterns[i]);
                    if (files.Length > 0) return files[0];
                }
                string[] subs = Directory.GetDirectories(dir);
                for (int i = 0; i < subs.Length; i++)
                {
                    string hit = FindFileRecursive(subs[i], patterns, depth + 1);
                    if (!string.IsNullOrEmpty(hit)) return hit;
                }
            }
            catch { }
            return "";
        }

        private static string GetJsonStringField(string body, string key)
        {
            Match m = Regex.Match(body ?? "", "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"");
            if (!m.Success) return "";
            return m.Groups[1].Value.Replace("\\\\", "\\").Replace("\\\"", "\"").Replace("\\/", "/");
        }

        private static double GetJsonDoubleField(string body, string key)
        {
            Match m = Regex.Match(body ?? "", "\"" + Regex.Escape(key) + "\"\\s*:\\s*(-?[0-9]+(?:\\.[0-9]+)?)");
            if (!m.Success) return 0;
            double v = 0;
            double.TryParse(m.Groups[1].Value, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out v);
            return v;
        }

        private static string IniSetKey(string content, string section, string key, string value)
        {
            string header = "[" + section + "]";
            List<string> lines = new List<string>(content.Replace("\r\n", "\n").Split('\n'));
            while (lines.Count > 0 && lines[lines.Count - 1].Trim().Length == 0) lines.RemoveAt(lines.Count - 1);
            string newLine = key + " = " + value;
            int s = -1;
            for (int i = 0; i < lines.Count; i++)
            {
                if (string.Equals(lines[i].Trim(), header, StringComparison.OrdinalIgnoreCase)) { s = i; break; }
            }
            if (s >= 0)
            {
                int end = lines.Count;
                for (int j = s + 1; j < lines.Count; j++)
                {
                    if (lines[j].Trim().StartsWith("[")) { end = j; break; }
                }
                for (int j = s + 1; j < end; j++)
                {
                    string t = lines[j].Trim();
                    int eq = t.IndexOf('=');
                    if (eq > 0 && string.Equals(t.Substring(0, eq).Trim(), key, StringComparison.OrdinalIgnoreCase))
                    {
                        lines[j] = newLine;
                        return string.Join("\r\n", lines.ToArray()) + "\r\n";
                    }
                }
                lines.Insert(s + 1, newLine);
            }
            else
            {
                if (lines.Count > 0) lines.Add("");
                lines.Add(header);
                lines.Add(newLine);
            }
            return string.Join("\r\n", lines.ToArray()) + "\r\n";
        }

        private static void PatchPcsx2Ini(string iniPath, string biosDir, bool embedded)
        {
            try
            {
                string cur = File.ReadAllText(iniPath);
                string biosName = "";
                if (Directory.Exists(biosDir))
                {
                    string[] bins = Directory.GetFiles(biosDir, "*.bin");
                    if (bins.Length == 0) bins = Directory.GetFiles(biosDir, "*.rom");
                    if (bins.Length > 0) biosName = Path.GetFileName(bins[0]);
                }
                cur = IniSetKey(cur, "UI", "SettingsVersion", "1");
                cur = IniSetKey(cur, "UI", "SetupWizardIncomplete", "false");
                cur = IniSetKey(cur, "UI", "ConfirmShutdown", "false");
                cur = IniSetKey(cur, "UI", "StartPaused", "false");
                cur = IniSetKey(cur, "UI", "PauseOnFocusLoss", "false");
                cur = IniSetKey(cur, "UI", "StartFullscreen", embedded ? "false" : "true");
                cur = IniSetKey(cur, "UI", "RenderToSeparateWindow", "false");
                cur = IniSetKey(cur, "UI", "HideMainWindowWhenRunning", "false");
                cur = IniSetKey(cur, "AutoUpdater", "CheckAtStartup", "false");
                cur = IniSetKey(cur, "EmuCore", "EnableFastBoot", "true");
                // Crisp 2x Native hardware rendering + automatic deinterlacing (fixes pixelated/combed PS2 video)
                cur = IniSetKey(cur, "EmuCore/GS", "Renderer", "-1");
                cur = IniSetKey(cur, "EmuCore/GS", "upscale_multiplier", "2");
                cur = IniSetKey(cur, "EmuCore/GS", "Filter", "2");
                cur = IniSetKey(cur, "EmuCore/GS", "deinterlace_mode", "7");
                cur = IniSetKey(cur, "EmuCore/GS", "AspectRatio", "Auto 4:3/3:2");
                cur = IniSetKey(cur, "EmuCore/GS", "IntegerScaling", "false");
                cur = IniSetKey(cur, "EmuCore/GS", "OsdShowMessages", "false");
                cur = IniSetKey(cur, "Folders", "Bios", biosDir);
                if (biosName.Length > 0) cur = IniSetKey(cur, "Filenames", "BIOS", biosName);
                cur = IniSetKey(cur, "Pad2", "Type", "DualShock2");
                cur = IniSetKey(cur, "Pad2", "Up", "Keyboard/I");
                cur = IniSetKey(cur, "Pad2", "Down", "Keyboard/K");
                cur = IniSetKey(cur, "Pad2", "Left", "Keyboard/J");
                cur = IniSetKey(cur, "Pad2", "Right", "Keyboard/L");
                cur = IniSetKey(cur, "Pad2", "Cross", "Keyboard/N");
                cur = IniSetKey(cur, "Pad2", "Circle", "Keyboard/M");
                cur = IniSetKey(cur, "Pad2", "Square", "Keyboard/H");
                cur = IniSetKey(cur, "Pad2", "Triangle", "Keyboard/U");
                cur = IniSetKey(cur, "Pad2", "L1", "Keyboard/Y");
                cur = IniSetKey(cur, "Pad2", "R1", "Keyboard/O");
                cur = IniSetKey(cur, "Pad2", "L2", "Keyboard/7");
                cur = IniSetKey(cur, "Pad2", "R2", "Keyboard/8");
                cur = IniSetKey(cur, "Pad2", "Select", "Keyboard/Backspace");
                cur = IniSetKey(cur, "Pad2", "Start", "Keyboard/Space");
                File.WriteAllText(iniPath, cur);
            }
            catch { }
        }

        private static void EnsurePcsx2DeterministicIni(string pcsx2Dir, string biosDir, bool embedded = false)
        {
            try
            {
                string iniDir = Path.Combine(pcsx2Dir, "inis");
                Directory.CreateDirectory(iniDir);
                Directory.CreateDirectory(biosDir);
                Directory.CreateDirectory(Path.Combine(pcsx2Dir, "sstates"));
                string portableFlag = Path.Combine(pcsx2Dir, "portable.txt");
                if (!File.Exists(portableFlag)) File.WriteAllText(portableFlag, "");
                string portableIni = Path.Combine(pcsx2Dir, "portable.ini");
                if (!File.Exists(portableIni)) File.WriteAllText(portableIni, "");
                string iniPath = Path.Combine(iniDir, "PCSX2.ini");
                if (File.Exists(iniPath))
                {
                    PatchPcsx2Ini(iniPath, biosDir, embedded);
                }
                else
                {
                    StringBuilder sb = new StringBuilder();
                    sb.AppendLine("[Folders]");
                    sb.AppendLine("Bios = " + biosDir);
                    sb.AppendLine("Savestates = " + Path.Combine(pcsx2Dir, "sstates"));
                    sb.AppendLine();
                    sb.AppendLine("[EmuCore]");
                    sb.AppendLine("EnableFastBoot = true");
                    sb.AppendLine();
                    sb.AppendLine("[EmuCore/GS]");
                    sb.AppendLine("FrameLimitEnable = true");
                    sb.AppendLine("VsyncEnable = 1");
                    sb.AppendLine();
                    sb.AppendLine("[Pad1]");
                    sb.AppendLine("Type = DualShock2");
                    sb.AppendLine("Up = Keyboard/Up");
                    sb.AppendLine("Down = Keyboard/Down");
                    sb.AppendLine("Left = Keyboard/Left");
                    sb.AppendLine("Right = Keyboard/Right");
                    sb.AppendLine("Cross = Keyboard/Z");
                    sb.AppendLine("Circle = Keyboard/X");
                    sb.AppendLine("Square = Keyboard/A");
                    sb.AppendLine("Triangle = Keyboard/S");
                    sb.AppendLine("L1 = Keyboard/Q");
                    sb.AppendLine("R1 = Keyboard/E");
                    sb.AppendLine("L2 = Keyboard/1");
                    sb.AppendLine("R2 = Keyboard/2");
                    sb.AppendLine("Select = Keyboard/Shift");
                    sb.AppendLine("Start = Keyboard/Return");
                    sb.AppendLine();
                    sb.AppendLine("[Pad2]");
                    sb.AppendLine("Type = DualShock2");
                    sb.AppendLine("Up = Keyboard/I");
                    sb.AppendLine("Down = Keyboard/K");
                    sb.AppendLine("Left = Keyboard/J");
                    sb.AppendLine("Right = Keyboard/L");
                    sb.AppendLine("Cross = Keyboard/N");
                    sb.AppendLine("Circle = Keyboard/M");
                    sb.AppendLine("Square = Keyboard/H");
                    sb.AppendLine("Triangle = Keyboard/U");
                    sb.AppendLine("L1 = Keyboard/Y");
                    sb.AppendLine("R1 = Keyboard/O");
                    sb.AppendLine("L2 = Keyboard/7");
                    sb.AppendLine("R2 = Keyboard/8");
                    sb.AppendLine("Select = Keyboard/Backspace");
                    sb.AppendLine("Start = Keyboard/Space");
                    File.WriteAllText(iniPath, sb.ToString(), Encoding.UTF8);
                    PatchPcsx2Ini(iniPath, biosDir, embedded);
                }
            }
            catch { }
        }

        private static void EnsureXemuConfig(string xemuDir, string biosDir, string mcpxPath, string flashPath)
        {
            try
            {
                Directory.CreateDirectory(xemuDir);
                Directory.CreateDirectory(biosDir);
                string eepromPath = Path.Combine(xemuDir, "eeprom.bin");
                if (!File.Exists(eepromPath)) File.WriteAllBytes(eepromPath, new byte[256]);
                string hddPath = Path.Combine(xemuDir, "xbox_hdd.qcow2");
                string tomlPath = Path.Combine(xemuDir, "xemu.toml");
                StringBuilder sb = new StringBuilder();
                sb.AppendLine("[sys.files]");
                sb.AppendLine("bootrom_path = '" + mcpxPath.Replace("\\", "/") + "'");
                sb.AppendLine("flashrom_path = '" + flashPath.Replace("\\", "/") + "'");
                sb.AppendLine("eeprom_path = '" + eepromPath.Replace("\\", "/") + "'");
                if (File.Exists(hddPath)) sb.AppendLine("hdd_path = '" + hddPath.Replace("\\", "/") + "'");
                sb.AppendLine();
                sb.AppendLine("[display.quality]");
                sb.AppendLine("surface_scale = 1");
                sb.AppendLine();
                sb.AppendLine("[input.bindings]");
                sb.AppendLine("port1 = 'keyboard'");
                File.WriteAllText(tomlPath, sb.ToString(), Encoding.UTF8);
            }
            catch { }
        }

        private static string _gdriveOAuthCode = "";
        private static System.Net.Sockets.UdpClient _vlanUdp = null;
        private static int _vlanSwitchPort = 17490;
        private static int _vlanEmuPort = 17491;
        private static bool _vlanRunning = false;
        private static int _vlanSlot = 0;
        private static readonly object _vlanLock = new object();
        private static readonly Queue<byte[]> _vlanTxQueue = new Queue<byte[]>();

        private static void HandleVlanApi(NetworkStream stream, string path, string method, StreamReader reader, int contentLength)
        {
            try
            {
                if (path == "/api/vlan/stop" && method == "POST")
                {
                    lock (_vlanLock)
                    {
                        _vlanRunning = false;
                        try { if (_vlanUdp != null) _vlanUdp.Close(); } catch { }
                        _vlanUdp = null;
                        _vlanTxQueue.Clear();
                    }
                    WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true,\"running\":false}"));
                    return;
                }
                if (path == "/api/vlan/status")
                {
                    string ip = "10.64.0." + (10 + _vlanSlot);
                    string mac = "00:50:F2:4D:52:" + (16 + _vlanSlot).ToString("X2");
                    string json = "{\"ok\":true,\"running\":" + (_vlanRunning ? "true" : "false") + ",\"switchPort\":" + _vlanSwitchPort + ",\"emuPort\":" + _vlanEmuPort + ",\"assignedIp\":\"" + ip + "\",\"assignedMac\":\"" + mac + "\"}";
                    WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes(json));
                    return;
                }
                if (path == "/api/vlan/poll")
                {
                    using (MemoryStream ms = new MemoryStream())
                    {
                        lock (_vlanLock)
                        {
                            while (_vlanTxQueue.Count > 0)
                            {
                                byte[] f = _vlanTxQueue.Dequeue();
                                if (f.Length > 0 && f.Length <= 65535)
                                {
                                    ms.WriteByte((byte)(f.Length & 0xFF));
                                    ms.WriteByte((byte)((f.Length >> 8) & 0xFF));
                                    ms.Write(f, 0, f.Length);
                                }
                            }
                        }
                        WriteResponse(stream, "200 OK", "application/octet-stream", ms.ToArray());
                    }
                    return;
                }
                if (path == "/api/vlan/inject" && method == "POST")
                {
                    byte[] raw = new byte[Math.Max(0, Math.Min(contentLength, 65536))];
                    int got = 0;
                    while (got < raw.Length)
                    {
                        int n = stream.Read(raw, got, raw.Length - got);
                        if (n <= 0) break;
                        got += n;
                    }
                    int injected = 0;
                    lock (_vlanLock)
                    {
                        if (_vlanRunning && _vlanUdp != null)
                        {
                            int off = 0;
                            while (off + 2 <= got)
                            {
                                int len = raw[off] | (raw[off + 1] << 8);
                                off += 2;
                                if (len <= 0 || off + len > got) break;
                                byte[] pkt = new byte[len];
                                Buffer.BlockCopy(raw, off, pkt, 0, len);
                                try { _vlanUdp.Send(pkt, pkt.Length, "127.0.0.1", _vlanEmuPort); injected++; } catch { }
                                off += len;
                            }
                        }
                    }
                    WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":true,\"injected\":" + injected + "}"));
                    return;
                }
                if (path == "/api/vlan/start" && method == "POST")
                {
                    string body = "";
                    if (contentLength > 0 && contentLength <= 8192)
                    {
                        char[] cb = new char[contentLength];
                        int r = reader.ReadBlock(cb, 0, contentLength);
                        body = new string(cb, 0, r);
                    }
                    int slot = (int)GetJsonDoubleField(body, "peerSlot");
                    if (slot < 0) slot = 0;
                    if (slot > 15) slot = 15;
                    lock (_vlanLock)
                    {
                        _vlanRunning = false;
                        try { if (_vlanUdp != null) _vlanUdp.Close(); } catch { }
                        _vlanSlot = slot;
                        _vlanEmuPort = 17491;
                        _vlanUdp = new System.Net.Sockets.UdpClient(new IPEndPoint(IPAddress.Loopback, 17490));
                        _vlanSwitchPort = ((IPEndPoint)_vlanUdp.Client.LocalEndPoint).Port;
                        _vlanTxQueue.Clear();
                        _vlanRunning = true;
                    }
                    ThreadPool.QueueUserWorkItem(delegate {
                        while (_vlanRunning)
                        {
                            try
                            {
                                IPEndPoint ep = new IPEndPoint(IPAddress.Any, 0);
                                byte[] pkt = _vlanUdp.Receive(ref ep);
                                if (pkt != null && pkt.Length >= 14)
                                {
                                    lock (_vlanLock)
                                    {
                                        if (_vlanTxQueue.Count >= 256) _vlanTxQueue.Dequeue();
                                        _vlanTxQueue.Enqueue(pkt);
                                    }
                                }
                            }
                            catch { if (!_vlanRunning) break; }
                        }
                    });
                    string ip = "10.64.0." + (10 + slot);
                    string mac = "00:50:F2:4D:52:" + (16 + slot).ToString("X2");
                    string json = "{\"ok\":true,\"running\":true,\"peerSlot\":" + slot + ",\"switchPort\":" + _vlanSwitchPort + ",\"emuPort\":" + _vlanEmuPort + ",\"assignedIp\":\"" + ip + "\",\"assignedMac\":\"" + mac + "\"}";
                    WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes(json));
                    return;
                }
                WriteResponse(stream, "404 Not Found", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false}"));
            }
            catch (Exception ex)
            {
                WriteResponse(stream, "500 Internal Server Error", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"" + JsonEsc(ex.Message) + "\"}"));
            }
        }

        private static void HandlePcCoresApi(NetworkStream stream, string path, string method, StreamReader reader, int contentLength)
        {
            try
            {
                string root = GetPcCoresRoot();
                string pcsx2Dir = Path.Combine(root, "pcsx2");
                string pcsx2Bios = Path.Combine(pcsx2Dir, "bios");
                string xemuDir = Path.Combine(root, "xemu");
                string xemuBios = Path.Combine(xemuDir, "bios");
                Directory.CreateDirectory(pcsx2Dir);
                Directory.CreateDirectory(pcsx2Bios);
                Directory.CreateDirectory(xemuDir);
                Directory.CreateDirectory(xemuBios);

                string body = "";
                if (method == "POST" && contentLength > 0 && contentLength <= 64 * 1024 * 1024)
                {
                    char[] buf = new char[contentLength];
                    int got = 0;
                    while (got < contentLength)
                    {
                        int n = reader.Read(buf, got, contentLength - got);
                        if (n <= 0) break;
                        got += n;
                    }
                    body = new string(buf, 0, got);
                }

                string pcsx2Exe = FindFileRecursive(pcsx2Dir, new string[] { "pcsx2-qt.exe", "pcsx2.exe" }, 0);
                string pcsx2BiosFile = FindFileRecursive(pcsx2Bios, new string[] { "scph*.bin", "*.bin", "*.rom" }, 0);
                string xemuExe = FindFileRecursive(xemuDir, new string[] { "xemu.exe" }, 0);
                string xemuMcpx = FindFileRecursive(xemuBios, new string[] { "*mcpx*.bin" }, 0);
                string xemuFlash = FindFileRecursive(xemuBios, new string[] { "*complex*.bin", "*flash*.bin", "*4627*.bin", "*bios*.bin" }, 0);
                string xemuHdd = Path.Combine(xemuDir, "xbox_hdd.qcow2");

                if (path == "/api/pc-cores/status")
                {
                    string json =
                        "{\"ok\":true" +
                        ",\"pcsx2Installed\":" + (!string.IsNullOrEmpty(pcsx2Exe) ? "true" : "false") +
                        ",\"pcsx2Exe\":\"" + JsonEsc(pcsx2Exe) + "\"" +
                        ",\"pcsx2BiosReady\":" + (!string.IsNullOrEmpty(pcsx2BiosFile) ? "true" : "false") +
                        ",\"pcsx2BiosPath\":\"" + JsonEsc(pcsx2BiosFile) + "\"" +
                        ",\"xemuInstalled\":" + (!string.IsNullOrEmpty(xemuExe) ? "true" : "false") +
                        ",\"xemuExe\":\"" + JsonEsc(xemuExe) + "\"" +
                        ",\"xemuBiosReady\":" + (!string.IsNullOrEmpty(xemuMcpx) && !string.IsNullOrEmpty(xemuFlash) ? "true" : "false") +
                        ",\"xemuMcpxPath\":\"" + JsonEsc(xemuMcpx) + "\"" +
                        ",\"xemuFlashPath\":\"" + JsonEsc(xemuFlash) + "\"" +
                        ",\"xemuHddReady\":" + (File.Exists(xemuHdd) ? "true" : "false") + "}";
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/pc-cores/install" && method == "POST")
                {
                    string core = GetJsonStringField(body, "core").ToLowerInvariant();
                    string targetDir = core == "xemu" ? xemuDir : pcsx2Dir;
                    string safeDst = targetDir.Replace("'", "''");
                    string psCmd;
                    if (core == "xemu")
                    {
                        psCmd =
                            "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " +
                            "$dst='" + safeDst + "'; New-Item -ItemType Directory -Force -Path $dst | Out-Null; " +
                            "$rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/xemu-project/xemu/releases/latest' -Headers @{'User-Agent'='mrtcade'}; " +
                            "$a = $rel.assets | Where-Object { $_.name -eq 'xemu-win-x86_64-release.zip' } | Select-Object -First 1; " +
                            "if (-not $a) { $a = $rel.assets | Where-Object { $_.name -like '*windows-x86_64.zip' -and $_.name -notlike '*dbg*' -and $_.name -notlike '*pdb*' } | Select-Object -First 1 }; " +
                            "if (-not $a) { throw 'No Windows x86_64 Xemu archive found in latest release.' }; " +
                            "$arc = Join-Path $env:TEMP 'mrtcade-xemu.zip'; " +
                            "if (Get-Command curl.exe -ErrorAction SilentlyContinue) { & curl.exe -fsSL -L -A 'mrtcade' $a.browser_download_url -o $arc } else { Invoke-WebRequest -Uri $a.browser_download_url -OutFile $arc -UseBasicParsing }; " +
                            "if (-not (Test-Path $arc) -or (Get-Item $arc).Length -lt 100000) { throw 'Xemu download incomplete.' }; " +
                            "try { Expand-Archive -Path $arc -DestinationPath $dst -Force } catch { & tar.exe -xf $arc -C $dst }; " +
                            "Remove-Item $arc -Force -ErrorAction SilentlyContinue";
                    }
                    else
                    {
                        psCmd =
                            "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " +
                            "$dst='" + safeDst + "'; New-Item -ItemType Directory -Force -Path $dst | Out-Null; " +
                            "$rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/PCSX2/pcsx2/releases/latest' -Headers @{'User-Agent'='mrtcade'}; " +
                            "$a = $rel.assets | Where-Object { $_.name -like '*windows-x64-Qt.7z' -and $_.name -notlike '*symbols*' } | Select-Object -First 1; " +
                            "if (-not $a) { $a = $rel.assets | Where-Object { $_.name -like '*windows-x64*.7z' -and $_.name -notlike '*symbols*' } | Select-Object -First 1 }; " +
                            "if (-not $a) { throw 'No Windows x64 PCSX2 archive found in latest release.' }; " +
                            "$arc = Join-Path $env:TEMP 'mrtcade-pcsx2.7z'; " +
                            "if (Get-Command curl.exe -ErrorAction SilentlyContinue) { & curl.exe -fsSL -L -A 'mrtcade' $a.browser_download_url -o $arc } else { Invoke-WebRequest -Uri $a.browser_download_url -OutFile $arc -UseBasicParsing }; " +
                            "if (-not (Test-Path $arc) -or (Get-Item $arc).Length -lt 100000) { throw 'PCSX2 download incomplete.' }; " +
                            "$ok = $false; " +
                            "try { & tar.exe -xf $arc -C $dst; if ($LASTEXITCODE -eq 0) { $ok = $true } } catch { }; " +
                            "if (-not $ok -or -not (Get-ChildItem -Path $dst -Filter 'pcsx2*.exe' -Recurse -ErrorAction SilentlyContinue)) { " +
                            "  $sz = Join-Path $env:TEMP '7zr.exe'; " +
                            "  if (-not (Test-Path $sz)) { Invoke-WebRequest -Uri 'https://www.7-zip.org/a/7zr.exe' -OutFile $sz -UseBasicParsing }; " +
                            "  & $sz x $arc \"-o$dst\" -y | Out-Null " +
                            "}; " +
                            "Remove-Item $arc -Force -ErrorAction SilentlyContinue";
                    }
                    ProcessStartInfo psi = new ProcessStartInfo("powershell.exe", "-NoProfile -ExecutionPolicy Bypass -Command \"" + psCmd.Replace("\"", "\\\"") + "\"")
                    {
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardError = true
                    };
                    Process p = Process.Start(psi);
                    p.WaitForExit(300000);
                    string err = p.StandardError.ReadToEnd();
                    if (core == "xemu") EnsureXemuConfig(xemuDir, xemuBios, xemuMcpx, xemuFlash);
                    else EnsurePcsx2DeterministicIni(pcsx2Dir, pcsx2Bios);
                    string foundExe = FindFileRecursive(targetDir, core == "xemu" ? new string[] { "xemu.exe" } : new string[] { "pcsx2-qt.exe", "pcsx2.exe" }, 0);
                    string json = !string.IsNullOrEmpty(foundExe)
                        ? "{\"ok\":true,\"exe\":\"" + JsonEsc(foundExe) + "\"}"
                        : "{\"ok\":false,\"error\":\"" + JsonEsc(string.IsNullOrEmpty(err) ? "Install failed." : err) + "\"}";
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
                    return;
                }

                if (path == "/api/pc-cores/network" && method == "POST")
                {
                    string core = GetJsonStringField(body, "core").ToLowerInvariant();
                    string preset = GetJsonStringField(body, "dnsPreset").Trim().ToLowerInvariant();
                    string pDns = GetJsonStringField(body, "dnsPrimary").Trim();
                    string sDns = GetJsonStringField(body, "dnsSecondary").Trim();
                    string lanMode = GetJsonStringField(body, "lanMode").Trim().ToLowerInvariant();
                    if (string.IsNullOrEmpty(lanMode)) lanMode = "nat";

                    if (core == "pcsx2")
                    {
                        EnsurePcsx2DeterministicIni(pcsx2Dir, pcsx2Bios, false);
                        string iniPath = Path.Combine(Path.Combine(pcsx2Dir, "inis"), "PCSX2.ini");
                        if (!File.Exists(iniPath))
                        {
                            WriteResponse(stream, "500 Internal Server Error", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"Could not find PCSX2.ini\"}"));
                            return;
                        }
                        string content = File.ReadAllText(iniPath, Encoding.UTF8);
                        if (preset == "off" && string.IsNullOrEmpty(pDns) && lanMode != "udp-vlan")
                        {
                            content = IniSetKey(content, "DEV9/Eth", "EthEnable", "false");
                        }
                        else
                        {
                            content = IniSetKey(content, "DEV9/Eth", "EthEnable", "true");
                            content = IniSetKey(content, "DEV9/Eth", "EthApi", "Sockets");
                            content = IniSetKey(content, "DEV9/Eth", "InterceptDHCP", "true");
                            content = IniSetKey(content, "DEV9/Eth", "AutoDNS1", string.IsNullOrEmpty(pDns) ? "true" : "false");
                            content = IniSetKey(content, "DEV9/Eth", "DNS1", pDns);
                            content = IniSetKey(content, "DEV9/Eth", "AutoDNS2", string.IsNullOrEmpty(sDns) ? "true" : "false");
                            content = IniSetKey(content, "DEV9/Eth", "DNS2", sDns);
                        }
                        File.WriteAllText(iniPath, content, Encoding.UTF8);
                        string detail = (preset == "off" && string.IsNullOrEmpty(pDns))
                            ? "PS2 DEV9 disabled (Local mode)."
                            : "PS2 DEV9 Sockets & DNS saved to PCSX2.ini.";
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"detail\":\"" + JsonEsc(detail) + "\"}"));
                        return;
                    }

                    if (core == "xemu")
                    {
                        Directory.CreateDirectory(xemuDir);
                        string tomlPath = Path.Combine(xemuDir, "xemu.toml");
                        if (!File.Exists(tomlPath)) EnsureXemuConfig(xemuDir, xemuBios, xemuMcpx, xemuFlash);
                        string existing = File.Exists(tomlPath) ? File.ReadAllText(tomlPath, Encoding.UTF8) : "";
                        string backend = lanMode == "udp-vlan" ? "udp" : "user";
                        string[] lines = existing.Split(new string[] { "\r\n", "\n" }, StringSplitOptions.None);
                        List<string> kept = new List<string>();
                        bool inNet = false;
                        for (int i = 0; i < lines.Length; i++)
                        {
                            string t = lines[i].Trim();
                            if (t.StartsWith("[") && t.EndsWith("]"))
                            {
                                inNet = string.Equals(t, "[net]", StringComparison.OrdinalIgnoreCase);
                                if (inNet) continue;
                            }
                            if (!inNet) kept.Add(lines[i]);
                        }
                        while (kept.Count > 0 && string.IsNullOrEmpty(kept[kept.Count - 1].Trim())) kept.RemoveAt(kept.Count - 1);
                        kept.Add("");
                        kept.Add("[net]");
                        kept.Add("enable = true");
                        kept.Add("backend = '" + backend + "'");
                        File.WriteAllText(tomlPath, string.Join("\n", kept.ToArray()) + "\n", Encoding.UTF8);
                        string metaJson = "{\"dnsPreset\":\"" + JsonEsc(preset) + "\",\"dnsPrimary\":\"" + JsonEsc(pDns) + "\",\"dnsSecondary\":\"" + JsonEsc(sDns) + "\",\"lanMode\":\"" + JsonEsc(lanMode) + "\"}";
                        File.WriteAllText(Path.Combine(xemuDir, "xemu-net.json"), metaJson, Encoding.UTF8);
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"detail\":\"Xbox Xemu network saved (backend = " + backend + ").\"}"));
                        return;
                    }

                    WriteResponse(stream, "400 Bad Request", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"Unsupported core.\"}"));
                    return;
                }

                if (path == "/api/pc-cores/import-bios" && method == "POST")
                {
                    string core = GetJsonStringField(body, "core").ToLowerInvariant();
                    string src = GetJsonStringField(body, "path");
                    if (string.IsNullOrEmpty(src) || !File.Exists(src))
                    {
                        WriteResponse(stream, "400 Bad Request", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"BIOS file not found.\"}"));
                        return;
                    }
                    string dstDir = core == "xemu" ? xemuBios : pcsx2Bios;
                    string dst = Path.Combine(dstDir, Path.GetFileName(src));
                    File.Copy(src, dst, true);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"dest\":\"" + JsonEsc(dst) + "\"}"));
                    return;
                }

                if (path == "/api/pc-cores/embed-stop" && method == "POST")
                {
                    _embedSessionId++;
                    _embedChildHwnd = IntPtr.Zero;
                    _embedDocked = false;
                    try
                    {
                        if (_activeEmbedProc != null && !_activeEmbedProc.HasExited) _activeEmbedProc.Kill();
                    }
                    catch { }
                    _activeEmbedProc = null;
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                    return;
                }

                if (path == "/api/pc-cores/embed-bounds" && method == "POST")
                {
                    double bx = GetJsonDoubleField(body, "x");
                    double by = GetJsonDoubleField(body, "y");
                    double bw = GetJsonDoubleField(body, "w");
                    double bh = GetJsonDoubleField(body, "h");
                    _embedX = (int)Math.Round(bx);
                    _embedY = (int)Math.Round(by);
                    _embedW = (int)Math.Round(bw);
                    _embedH = (int)Math.Round(bh);
                    _embedVisible = body.IndexOf("\"visible\":false", StringComparison.OrdinalIgnoreCase) < 0;
                    if (_embedDocked) ApplyEmbedWindowPos();
                    bool isDocked = _embedDocked && _embedChildHwnd != IntPtr.Zero && IsWindow(_embedChildHwnd);
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"docked\":" + (isDocked ? "true" : "false") + "}"));
                    return;
                }

                if (path == "/api/pc-cores/embed-toggle-dock" && method == "POST")
                {
                    if (_embedChildHwnd == IntPtr.Zero || !IsWindow(_embedChildHwnd))
                    {
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":false,\"docked\":false}"));
                        return;
                    }
                    if (_embedDocked)
                    {
                        SetWindowLongPtr(_embedChildHwnd, -8, IntPtr.Zero);
                        SetWindowLongPtr(_embedChildHwnd, -16, new IntPtr(0x10CF0000L));
                        SetWindowPos(_embedChildHwnd, IntPtr.Zero, 120, 80, 1280, 720, 0x0060);
                        ShowWindow(_embedChildHwnd, 5);
                        _embedDocked = false;
                    }
                    else
                    {
                        _embedDocked = true;
                        ApplyEmbedWindowPos();
                    }
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"docked\":" + (_embedDocked ? "true" : "false") + "}"));
                    return;
                }

                if (path == "/api/pc-cores/capture-frame" && method == "GET")
                {
                    try
                    {
                        byte[] jpg = CaptureGameWindowJpeg(960, 72);
                        string b64 = jpg != null && jpg.Length > 0 ? Convert.ToBase64String(jpg) : "";
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":" + (b64.Length > 0 ? "true" : "false") + ",\"jpegBase64\":\"" + b64 + "\"}"));
                    }
                    catch
                    {
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":false,\"jpegBase64\":\"\"}"));
                    }
                    return;
                }

                if (path == "/api/pc-cores/launch" && method == "POST")
                {
                    string core = GetJsonStringField(body, "core").ToLowerInvariant();
                    string romPath = GetJsonStringField(body, "romPath");
                    bool embed = body.IndexOf("\"embed\":false", StringComparison.OrdinalIgnoreCase) < 0;
                    string exe = core == "xemu" ? xemuExe : pcsx2Exe;
                    if (string.IsNullOrEmpty(exe) || !File.Exists(exe))
                    {
                        WriteResponse(stream, "404 Not Found", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"Core not installed yet. Click Install in Settings.\"}"));
                        return;
                    }
                    try { if (_activeEmbedProc != null && !_activeEmbedProc.HasExited) _activeEmbedProc.Kill(); } catch { }
                    if (core != "xemu")
                    {
                        bool killedAny = false;
                        string[] procNames = new string[] { "pcsx2-qt", "pcsx2" };
                        foreach (string pn in procNames)
                        {
                            try
                            {
                                Process[] procs = Process.GetProcessesByName(pn);
                                foreach (Process p in procs)
                                {
                                    try { p.Kill(); killedAny = true; } catch { }
                                }
                            }
                            catch { }
                        }
                        if (killedAny) Thread.Sleep(250);
                    }
                    if (core == "xemu")
                    {
                        EnsureXemuConfig(xemuDir, xemuBios, xemuMcpx, xemuFlash);
                        string args = (embed ? "" : "-full-screen ") + "-config_path \"" + Path.Combine(xemuDir, "xemu.toml") + "\"" + (string.IsNullOrEmpty(romPath) ? "" : " -dvd_path \"" + romPath + "\"");
                        _activeEmbedProc = Process.Start(new ProcessStartInfo(exe, args) { WorkingDirectory = Path.GetDirectoryName(exe), UseShellExecute = false });
                        if (embed && _activeEmbedProc != null) StartEmbedDockLoop((uint)_activeEmbedProc.Id);
                    }
                    else
                    {
                        string exeParent = Path.GetDirectoryName(exe);
                        EnsurePcsx2DeterministicIni(!string.IsNullOrEmpty(exeParent) ? exeParent : pcsx2Dir, pcsx2Bios, embed);
                        romPath = ResolvePs2RomPath(romPath);
                        if (!string.IsNullOrEmpty(romPath) && !File.Exists(romPath))
                        {
                            WriteResponse(stream, "404 Not Found", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"PS2 game file not found on disk: " + JsonEsc(romPath) + "\"}"));
                            return;
                        }
                        string args = (embed ? "-nogui -batch -fastboot" : "-batch -fastboot -fullscreen") + (string.IsNullOrEmpty(romPath) ? "" : " -- \"" + romPath + "\"");
                        _activeEmbedProc = Process.Start(new ProcessStartInfo(exe, args) { WorkingDirectory = !string.IsNullOrEmpty(exeParent) ? exeParent : pcsx2Dir, UseShellExecute = false });
                        if (embed && _activeEmbedProc != null) StartEmbedDockLoop((uint)_activeEmbedProc.Id);
                    }
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"resolvedRom\":\"" + JsonEsc(romPath) + "\"}"));
                    return;
                }

                if (path == "/api/pc-cores/savestate" && method == "POST")
                {
                    string action = GetJsonStringField(body, "action").ToLowerInvariant();
                    string ssDir = Path.Combine(pcsx2Dir, "sstates");
                    Directory.CreateDirectory(ssDir);
                    if (action == "capture")
                    {
                        // Trigger PCSX2 Quick Save (F1)
                        SendHardwareKey(0x70, true); Thread.Sleep(60); SendHardwareKey(0x70, false);
                        Thread.Sleep(650);
                        string[] files = Directory.GetFiles(ssDir, "*.p2s");
                        if (files.Length == 0)
                        {
                            WriteResponse(stream, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"No .p2s savestate found.\"}"));
                            return;
                        }
                        string newest = files[0];
                        DateTime newestDt = File.GetLastWriteTimeUtc(newest);
                        for (int i = 1; i < files.Length; i++)
                        {
                            DateTime dt = File.GetLastWriteTimeUtc(files[i]);
                            if (dt > newestDt) { newest = files[i]; newestDt = dt; }
                        }
                        string b64 = Convert.ToBase64String(File.ReadAllBytes(newest));
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true,\"fileName\":\"" + JsonEsc(Path.GetFileName(newest)) + "\",\"b64\":\"" + b64 + "\"}"));
                        return;
                    }
                    if (action == "apply")
                    {
                        string b64 = GetJsonStringField(body, "b64Data");
                        string fn = GetJsonStringField(body, "fileName");
                        if (string.IsNullOrEmpty(fn)) fn = "netplay_resync.p2s";
                        if (string.IsNullOrEmpty(b64))
                        {
                            WriteResponse(stream, "400 Bad Request", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"Empty savestate.\"}"));
                            return;
                        }
                        File.WriteAllBytes(Path.Combine(ssDir, Path.GetFileName(fn)), Convert.FromBase64String(b64));
                        // Trigger PCSX2 Quick Load (F3)
                        SendHardwareKey(0x72, true); Thread.Sleep(60); SendHardwareKey(0x72, false);
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"ok\":true}"));
                        return;
                    }
                }

                WriteResponse(stream, "404 Not Found", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"unknown pc-cores endpoint\"}"));
            }
            catch (Exception ex)
            {
                WriteResponse(stream, "500 Internal Server Error", "application/json; charset=utf-8",
                    Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"" + JsonEsc(ex.Message ?? "pc-cores error") + "\"}"));
            }
        }

        private static string ShowStaFolderDialog(string title)
        {
            string result = "";
            Exception err = null;
            Thread t = new Thread(() =>
            {
                try
                {
                    using (Form top = new Form { TopMost = true, ShowInTaskbar = false, Width = 1, Height = 1, Opacity = 0, StartPosition = FormStartPosition.CenterScreen })
                    using (FolderBrowserDialog dlg = new FolderBrowserDialog())
                    {
                        top.Show();
                        top.Activate();
                        dlg.Description = string.IsNullOrEmpty(title) ? "Select ROM / Game Folder" : title;
                        dlg.ShowNewFolderButton = false;
                        if (dlg.ShowDialog(top) == DialogResult.OK)
                        {
                            result = dlg.SelectedPath ?? "";
                        }
                    }
                }
                catch (Exception ex) { err = ex; }
            });
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            t.Join(120000);
            if (err != null) return "";
            return result;
        }

        private static string ShowStaFileDialog(string title, string filter)
        {
            string result = "";
            Thread t = new Thread(() =>
            {
                try
                {
                    using (Form top = new Form { TopMost = true, ShowInTaskbar = false, Width = 1, Height = 1, Opacity = 0, StartPosition = FormStartPosition.CenterScreen })
                    using (OpenFileDialog dlg = new OpenFileDialog())
                    {
                        top.Show();
                        top.Activate();
                        dlg.Title = string.IsNullOrEmpty(title) ? "Select Emulator Executable" : title;
                        dlg.Filter = filter;
                        dlg.CheckFileExists = true;
                        if (dlg.ShowDialog(top) == DialogResult.OK)
                        {
                            result = dlg.FileName ?? "";
                        }
                    }
                }
                catch { }
            });
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            t.Join(120000);
            return result;
        }

        private static string FindFirstExistingFile(string[] candidates)
        {
            for (int i = 0; i < candidates.Length; i++)
            {
                try
                {
                    if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i]))
                    {
                        return candidates[i];
                    }
                }
                catch { }
            }
            return "";
        }

        private static string FindSteamInstallPath()
        {
            try
            {
                object v = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null);
                if (v is string && !string.IsNullOrEmpty((string)v))
                {
                    string p = ((string)v).Replace('/', '\\');
                    if (Directory.Exists(p)) return p;
                }
                v = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null);
                if (v is string && Directory.Exists((string)v)) return (string)v;
            }
            catch { }
            string progX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string def = Path.Combine(progX86, "Steam");
            return Directory.Exists(def) ? def : "";
        }

        private static string FindExecutableInTree(string rootDir, string[] exeNames, int depth)
        {
            if (depth > 3 || string.IsNullOrEmpty(rootDir) || !Directory.Exists(rootDir)) return "";
            try
            {
                for (int i = 0; i < exeNames.Length; i++)
                {
                    string direct = Path.Combine(rootDir, exeNames[i]);
                    if (File.Exists(direct)) return direct;
                }
                if (depth < 3)
                {
                    string[] subs = Directory.GetDirectories(rootDir);
                    for (int i = 0; i < subs.Length; i++)
                    {
                        string hit = FindExecutableInTree(subs[i], exeNames, depth + 1);
                        if (!string.IsNullOrEmpty(hit)) return hit;
                    }
                }
            }
            catch { }
            return "";
        }

        private static string InitStationRootFolderJson(string rootPath, bool createDirs)
        {
            if (string.IsNullOrEmpty(rootPath))
            {
                return "{\"ok\":false,\"error\":\"Root folder path is empty.\"}";
            }
            try
            {
                if (createDirs) Directory.CreateDirectory(rootPath);
                if (!Directory.Exists(rootPath))
                {
                    return "{\"ok\":false,\"error\":\"Root folder does not exist.\"}";
                }

                // Support both <root>/roms/<system> (ES-DE standard) and direct <root>/<system>
                string romsBase = Path.Combine(rootPath, "roms");
                bool hasDirectSys = Directory.Exists(Path.Combine(rootPath, "ps2")) ||
                                    Directory.Exists(Path.Combine(rootPath, "psp")) ||
                                    Directory.Exists(Path.Combine(rootPath, "nes")) ||
                                    Directory.Exists(Path.Combine(rootPath, "gba"));
                if (!Directory.Exists(romsBase) && hasDirectSys)
                {
                    romsBase = rootPath;
                }
                else if (createDirs)
                {
                    Directory.CreateDirectory(romsBase);
                }

                string emuDir = Path.Combine(rootPath, "emulators");
                if (createDirs) Directory.CreateDirectory(emuDir);

                string[] sysIds = new string[] { "nes", "snes", "gba", "sega", "ps1", "flash", "ps2", "ps3", "ps1_ext", "psp", "gc", "wii", "wiiu", "switch", "x360", "pc" };
                StringBuilder sb = new StringBuilder();
                sb.Append("{\"ok\":true,\"rootFolder\":\"").Append(JsonEsc(rootPath))
                  .Append("\",\"romsBase\":\"").Append(JsonEsc(romsBase))
                  .Append("\",\"emulatorsDir\":\"").Append(JsonEsc(emuDir))
                  .Append("\",\"folders\":{");
                bool first = true;
                for (int i = 0; i < sysIds.Length; i++)
                {
                    string sys = sysIds[i];
                    string folderName = sys == "ps1_ext" ? "psx" : sys;
                    string target = Path.Combine(romsBase, folderName);
                    if (createDirs) Directory.CreateDirectory(target);
                    if (Directory.Exists(target))
                    {
                        if (!first) sb.Append(",");
                        first = false;
                        sb.Append("\"").Append(JsonEsc(sys)).Append("\":\"").Append(JsonEsc(target)).Append("\"");
                    }
                }
                sb.Append("},\"detected\":");
                sb.Append(BuildDetectedEmulatorsJson(rootPath));
                sb.Append("}");
                return sb.ToString();
            }
            catch (Exception ex)
            {
                return "{\"ok\":false,\"error\":\"" + JsonEsc(ex.Message ?? "root init error") + "\"}";
            }
        }

        private static string BuildDetectedEmulatorsJson(string extraRootDir)
        {
            string prog = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string progX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            string rootEmuDir = string.IsNullOrEmpty(extraRootDir) ? "" : Path.Combine(extraRootDir, "emulators");

            string[][] specs = new string[][]
            {
                new string[] { "ps2", "PCSX2", "-fullscreen -batch -- \"{rom}\"", "pcsx2-qt.exe|pcsx2.exe",
                    Path.Combine(prog, @"PCSX2\pcsx2-qt.exe"),
                    Path.Combine(local, @"PCSX2\pcsx2-qt.exe"),
                    Path.Combine(profile, @"Downloads\PCSX2\pcsx2-qt.exe"),
                    @"C:\Emulators\PCSX2\pcsx2-qt.exe",
                    @"D:\Emulators\PCSX2\pcsx2-qt.exe",
                    Path.Combine(progX86, @"PCSX2\pcsx2.exe")
                },
                new string[] { "ps3", "RPCS3", "--no-gui \"{rom}\"", "rpcs3.exe",
                    Path.Combine(prog, @"RPCS3\rpcs3.exe"),
                    Path.Combine(local, @"RPCS3\rpcs3.exe"),
                    @"C:\Emulators\RPCS3\rpcs3.exe",
                    @"D:\Emulators\RPCS3\rpcs3.exe",
                    Path.Combine(profile, @"Downloads\rpcs3\rpcs3.exe")
                },
                new string[] { "ps1_ext", "DuckStation", "-fullscreen -batch -- \"{rom}\"", "duckstation-qt-x64-ReleaseLTCG.exe|duckstation.exe",
                    Path.Combine(prog, @"DuckStation\duckstation-qt-x64-ReleaseLTCG.exe"),
                    Path.Combine(local, @"DuckStation\duckstation-qt-x64-ReleaseLTCG.exe"),
                    @"C:\Emulators\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe",
                    @"D:\Emulators\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe",
                    Path.Combine(prog, @"DuckStation\duckstation.exe")
                },
                new string[] { "gc", "Dolphin", "-b -e \"{rom}\"", "Dolphin.exe",
                    Path.Combine(prog, @"Dolphin-x64\Dolphin.exe"),
                    Path.Combine(prog, @"Dolphin\Dolphin.exe"),
                    Path.Combine(local, @"Dolphin\Dolphin.exe"),
                    @"C:\Emulators\Dolphin\Dolphin.exe",
                    @"D:\Emulators\Dolphin\Dolphin.exe"
                },
                new string[] { "wii", "Dolphin", "-b -e \"{rom}\"", "Dolphin.exe",
                    Path.Combine(prog, @"Dolphin-x64\Dolphin.exe"),
                    Path.Combine(prog, @"Dolphin\Dolphin.exe"),
                    Path.Combine(local, @"Dolphin\Dolphin.exe"),
                    @"C:\Emulators\Dolphin\Dolphin.exe",
                    @"D:\Emulators\Dolphin\Dolphin.exe"
                },
                new string[] { "psp", "PPSSPP", "--fullscreen \"{rom}\"", "PPSSPPWindows64.exe|PPSSPPWindows.exe",
                    Path.Combine(prog, @"PPSSPP\PPSSPPWindows64.exe"),
                    Path.Combine(local, @"PPSSPP\PPSSPPWindows64.exe"),
                    @"C:\Emulators\PPSSPP\PPSSPPWindows64.exe",
                    @"D:\Emulators\PPSSPP\PPSSPPWindows64.exe",
                    Path.Combine(docs, @"PPSSPP\PPSSPPWindows64.exe")
                },
                new string[] { "wiiu", "Cemu", "-f -g \"{rom}\"", "Cemu.exe",
                    Path.Combine(prog, @"Cemu\Cemu.exe"),
                    @"C:\Emulators\Cemu\Cemu.exe",
                    @"D:\Emulators\Cemu\Cemu.exe"
                },
                new string[] { "switch", "Ryujinx", "--fullscreen \"{rom}\"", "Ryujinx.exe|yuzu.exe|suyu.exe",
                    Path.Combine(prog, @"Ryujinx\Ryujinx.exe"),
                    Path.Combine(local, @"Ryujinx\Ryujinx.exe"),
                    @"C:\Emulators\Ryujinx\Ryujinx.exe",
                    @"D:\Emulators\Ryujinx\Ryujinx.exe"
                },
                new string[] { "x360", "Xenia", "--fullscreen \"{rom}\"", "xenia_canary.exe|xenia.exe",
                    @"C:\Emulators\Xenia\xenia_canary.exe",
                    @"D:\Emulators\Xenia\xenia_canary.exe",
                    @"C:\Emulators\Xenia\xenia.exe"
                },
                new string[] { "retroarch", "RetroArch", "-f -L \"{core}\" \"{rom}\"", "retroarch.exe",
                    @"C:\RetroArch-Win64\retroarch.exe",
                    Path.Combine(roaming, @"RetroArch\retroarch.exe"),
                    Path.Combine(prog, @"RetroArch\retroarch.exe"),
                    @"D:\RetroArch-Win64\retroarch.exe"
                }
            };

            StringBuilder sb = new StringBuilder();
            sb.Append("{\"emulators\":[");
            bool first = true;
            for (int i = 0; i < specs.Length; i++)
            {
                string[] row = specs[i];
                string[] exeNames = row[3].Split('|');
                string found = "";
                if (!string.IsNullOrEmpty(rootEmuDir) && Directory.Exists(rootEmuDir))
                {
                    found = FindExecutableInTree(rootEmuDir, exeNames, 0);
                }
                if (string.IsNullOrEmpty(found) && !string.IsNullOrEmpty(extraRootDir) && Directory.Exists(extraRootDir))
                {
                    found = FindExecutableInTree(extraRootDir, exeNames, 0);
                }
                if (string.IsNullOrEmpty(found))
                {
                    string[] cands = new string[row.Length - 4];
                    Array.Copy(row, 4, cands, 0, cands.Length);
                    found = FindFirstExistingFile(cands);
                }
                if (!string.IsNullOrEmpty(found))
                {
                    if (!first) sb.Append(",");
                    first = false;
                    sb.Append("{\"system\":\"").Append(JsonEsc(row[0]))
                      .Append("\",\"name\":\"").Append(JsonEsc(row[1]))
                      .Append("\",\"args\":\"").Append(JsonEsc(row[2]))
                      .Append("\",\"exe\":\"").Append(JsonEsc(found)).Append("\"}");
                }
            }
            string steamPath = FindSteamInstallPath();
            sb.Append("],\"steamPath\":\"").Append(JsonEsc(steamPath)).Append("\"}");
            return sb.ToString();
        }

        private static string FindLocalCoverForRom(string romFilePath)
        {
            try
            {
                string dir = Path.GetDirectoryName(romFilePath);
                string baseName = Path.GetFileNameWithoutExtension(romFilePath);
                if (string.IsNullOrEmpty(dir) || string.IsNullOrEmpty(baseName)) return "";
                string[] exts = new string[] { ".png", ".jpg", ".jpeg", ".webp" };
                string[] subDirs = new string[] { "", "images", "covers", "boxart", "media" };
                for (int d = 0; d < subDirs.Length; d++)
                {
                    string checkDir = string.IsNullOrEmpty(subDirs[d]) ? dir : Path.Combine(dir, subDirs[d]);
                    if (!Directory.Exists(checkDir)) continue;
                    for (int e = 0; e < exts.Length; e++)
                    {
                        string p1 = Path.Combine(checkDir, baseName + exts[e]);
                        if (File.Exists(p1)) return p1;
                        string p2 = Path.Combine(checkDir, baseName + "-image" + exts[e]);
                        if (File.Exists(p2)) return p2;
                        string p3 = Path.Combine(checkDir, baseName + "-thumb" + exts[e]);
                        if (File.Exists(p3)) return p3;
                    }
                }
            }
            catch { }
            return "";
        }

        private static readonly HashSet<string> BlacklistedFolders = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "_commonredist", "commonredist", "redist", "redistributables", "directx", "dxredist",
            "vcredist", "dotnet", "physx", "openal", "drivers", "driver", "support", "installers",
            "installer", "setup", "prerequisites", "prereq", "extras", "bonus", "soundtrack", "ost",
            "artbook", "manuals", "modtools", "sdk", "tools", "crashreport", "crashhandler",
            "easyanticheat", "battleye", "anticheat", "socialclub", "social club",
            "rockstar games launcher", "windows", "programdata", "$recycle.bin",
            "system volume information", "node_modules", ".git", "emulators", "pcsx2", "rpcs3",
            "xenia", "dolphin", "retroarch", "cemu", "ppsspp", "duckstation", "yuzu", "ryujinx",
            "citra", "images", "covers", "media", "videos", "boxart", "marquees"
        };

        private static readonly string[] BlacklistedExeTokens = new string[]
        {
            "unins", "uninstall", "setup", "install", "redist", "vcredist", "vc_redist", "dxsetup",
            "dxweb", "dotnet", "ndp", "driver", "physx", "openal", "oalinst", "crash", "bugreport",
            "report", "message", "helper", "handler", "subprocess", "cefprocess", "webhelper",
            "updater", "update", "patch", "config", "settings", "language", "lang", "benchmark",
            "editor", "modmanager", "dedicated", "anticheat", "eac_", "beservice", "beclient",
            "socialclub", "prereq", "quicksfv", "sfv", "md5", "checksum", "verify", "regedit",
            "7z", "winrar", "ffmpeg", "adb", "node", "python", "java"
        };

        private static bool IsBlacklistedExe(string stemLow)
        {
            if (stemLow == "server" || stemLow == "rar") return true;
            for (int i = 0; i < BlacklistedExeTokens.Length; i++)
            {
                if (stemLow.Contains(BlacklistedExeTokens[i])) return true;
            }
            return false;
        }

        private static string CleanPcGameTitle(string folderName, string exeStem)
        {
            string s = (folderName ?? "").Trim();
            s = System.Text.RegularExpressions.Regex.Replace(s, @"\s*[\[\(][^\]\)]*(fitgirl|dodi|portable|repack|build|x64|pc-?rip)[^\]\)]*[\]\)]", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase).Trim();
            s = s.Replace("_x64", "").Replace("PC-Rip", "").Trim();
            string low = s.ToLowerInvariant();
            string stemLow = (exeStem ?? "").ToLowerInvariant();
            if (low == "rdr" || low == "rdr1" || (string.IsNullOrEmpty(low) && stemLow == "rdr")) return "Red Dead Redemption";
            if (low == "rdr2" || (string.IsNullOrEmpty(low) && stemLow == "rdr2")) return "Red Dead Redemption 2";
            if (low == "gtav" || low == "gta5" || low == "gta 5") return "Grand Theft Auto V";
            if (low == "gtaiv" || low == "gta4" || low == "gta 4") return "Grand Theft Auto IV";
            return string.IsNullOrEmpty(s) ? exeStem : s;
        }

        private static void GatherExeCandidates(string dir, int depth, List<Tuple<string, long, int>> outList)
        {
            if (depth > 4 || !Directory.Exists(dir)) return;
            try
            {
                foreach (string f in Directory.GetFiles(dir, "*.exe"))
                {
                    string stemLow = Path.GetFileNameWithoutExtension(f).ToLowerInvariant();
                    if (IsBlacklistedExe(stemLow)) continue;
                    outList.Add(Tuple.Create(f, new FileInfo(f).Length, depth));
                }
                foreach (string sd in Directory.GetDirectories(dir))
                {
                    if (BlacklistedFolders.Contains(Path.GetFileName(sd))) continue;
                    GatherExeCandidates(sd, depth + 1, outList);
                }
            }
            catch { }
        }

        private static void CollectPcGamesStrict(string rootDir, List<string> outJsonItems)
        {
            if (string.IsNullOrEmpty(rootDir) || !Directory.Exists(rootDir)) return;
            try
            {
                foreach (string f in Directory.GetFiles(rootDir))
                {
                    if (outJsonItems.Count >= 1200) return;
                    string ext = Path.GetExtension(f).ToLowerInvariant();
                    if (ext != ".lnk" && ext != ".url") continue;
                    string stem = Path.GetFileNameWithoutExtension(f);
                    if (IsBlacklistedExe(stem.ToLowerInvariant())) continue;
                    string gid = "st_" + ComputeBytesSha256(Encoding.UTF8.GetBytes("pc|" + f.ToLowerInvariant())).Substring(0, 14);
                    outJsonItems.Add(BuildStationGameJson(gid, CleanPcGameTitle(stem, stem), "pc", f, new FileInfo(f).Length, FindLocalCoverForRom(f), ""));
                }
                foreach (string sd in Directory.GetDirectories(rootDir))
                {
                    if (outJsonItems.Count >= 1200) return;
                    string folderName = Path.GetFileName(sd);
                    if (BlacklistedFolders.Contains(folderName)) continue;
                    var cands = new List<Tuple<string, long, int>>();
                    GatherExeCandidates(sd, 0, cands);
                    if (cands.Count == 0) continue;
                    bool hasLarge = false;
                    foreach (var c in cands) if (c.Item2 >= 1500000) { hasLarge = true; break; }
                    string fAlnum = System.Text.RegularExpressions.Regex.Replace(folderName.ToLowerInvariant(), @"[^a-z0-9]", "");
                    long bestScore = long.MinValue;
                    Tuple<string, long, int> best = null;
                    foreach (var c in cands)
                    {
                        string sl = Path.GetFileNameWithoutExtension(c.Item1).ToLowerInvariant();
                        bool isStub = sl.StartsWith("play") || sl.Contains("launcher") || c.Item2 < 1500000;
                        if (hasLarge && isStub) continue;
                        string sAlnum = System.Text.RegularExpressions.Regex.Replace(sl, @"[^a-z0-9]", "");
                        long score = Math.Min(c.Item2, 80000000L) / 100000L - (c.Item3 * 30L) + (isStub ? 0 : 200);
                        if (sl.Contains("win64-shipping") || sl.Contains("shipping")) score += 180;
                        if (fAlnum.Length > 0 && sAlnum.Length > 0 && (fAlnum.Contains(sAlnum) || sAlnum.Contains(fAlnum))) score += 120;
                        if (score > bestScore) { bestScore = score; best = c; }
                    }
                    if (best == null || best.Item2 < 500000) continue;
                    string title = CleanPcGameTitle(folderName, Path.GetFileNameWithoutExtension(best.Item1));
                    string gid = "st_" + ComputeBytesSha256(Encoding.UTF8.GetBytes("pc|" + best.Item1.ToLowerInvariant())).Substring(0, 14);
                    outJsonItems.Add(BuildStationGameJson(gid, title, "pc", best.Item1, best.Item2, FindLocalCoverForRom(best.Item1), ""));
                }
            }
            catch { }
        }

        private static void CollectFolderGames(string system, string rootDir, HashSet<string> exts, int depth, List<string> outJsonItems)
        {
            if (system == "pc" && depth == 0)
            {
                CollectPcGamesStrict(rootDir, outJsonItems);
                return;
            }
            if (depth > 3 || string.IsNullOrEmpty(rootDir) || !Directory.Exists(rootDir)) return;
            try
            {
                string[] files = Directory.GetFiles(rootDir);
                HashSet<string> cueOrM3uBases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                for (int i = 0; i < files.Length; i++)
                {
                    string e = Path.GetExtension(files[i]).ToLowerInvariant();
                    if (e == ".cue" || e == ".m3u" || e == ".chd")
                    {
                        cueOrM3uBases.Add(Path.GetFileNameWithoutExtension(files[i]));
                    }
                }

                for (int i = 0; i < files.Length; i++)
                {
                    if (outJsonItems.Count >= 1200) return;
                    string f = files[i];
                    string name = Path.GetFileName(f);
                    string ext = Path.GetExtension(f).ToLowerInvariant();

                    // RPCS3 PS3_GAME/USRDIR/EBOOT.BIN support
                    if (system == "ps3" && string.Equals(name, "EBOOT.BIN", StringComparison.OrdinalIgnoreCase))
                    {
                        string title = "PS3 Game";
                        try
                        {
                            DirectoryInfo cur = new DirectoryInfo(Path.GetDirectoryName(f));
                            if (cur.Parent != null && cur.Parent.Parent != null) title = cur.Parent.Parent.Name;
                            else if (cur.Parent != null) title = cur.Parent.Name;
                        }
                        catch { }
                        FileInfo fi = new FileInfo(f);
                        string id = "st_" + ComputeBytesSha256(Encoding.UTF8.GetBytes(system + "|" + f.ToLowerInvariant())).Substring(0, 14);
                        outJsonItems.Add(BuildStationGameJson(id, title, system, f, fi.Length, FindLocalCoverForRom(f), ""));
                        continue;
                    }

                    // Xenia extracted Xbox 360 default.xex support (use parent game folder name)
                    if (system == "x360" && string.Equals(name, "default.xex", StringComparison.OrdinalIgnoreCase))
                    {
                        string title = "Xbox 360 Game";
                        try
                        {
                            DirectoryInfo cur = new DirectoryInfo(Path.GetDirectoryName(f));
                            while (cur != null)
                            {
                                string dn = cur.Name.ToLowerInvariant();
                                if (dn != "game" && dn != "content" && dn != "disc1" && dn != "disc 1" && dn != "dvd1" && dn != "xbox360" && dn != "x360")
                                {
                                    title = cur.Name;
                                    break;
                                }
                                cur = cur.Parent;
                            }
                        }
                        catch { }
                        FileInfo fi = new FileInfo(f);
                        string id = "st_" + ComputeBytesSha256(Encoding.UTF8.GetBytes(system + "|" + f.ToLowerInvariant())).Substring(0, 14);
                        outJsonItems.Add(BuildStationGameJson(id, title, system, f, fi.Length, FindLocalCoverForRom(f), ""));
                        continue;
                    }

                    if (!exts.Contains(ext)) continue;
                    // Skip raw .bin track files when sibling .cue/.m3u exists
                    if (ext == ".bin" && cueOrM3uBases.Count > 0) continue;

                    FileInfo info = new FileInfo(f);
                    string gameTitle = Path.GetFileNameWithoutExtension(f);
                    string gid = "st_" + ComputeBytesSha256(Encoding.UTF8.GetBytes(system + "|" + f.ToLowerInvariant())).Substring(0, 14);
                    string cover = FindLocalCoverForRom(f);
                    outJsonItems.Add(BuildStationGameJson(gid, gameTitle, system, f, info.Length, cover, ""));
                }

                if (depth < 3)
                {
                    string[] subDirs = Directory.GetDirectories(rootDir);
                    for (int i = 0; i < subDirs.Length; i++)
                    {
                        string dn = Path.GetFileName(subDirs[i]).ToLowerInvariant();
                        if (BlacklistedFolders.Contains(dn)) continue;
                        CollectFolderGames(system, subDirs[i], exts, depth + 1, outJsonItems);
                    }
                }
            }
            catch { }
        }

        private static string FindActiveSteamLocalConfig(string steamRoot)
        {
            if (string.IsNullOrEmpty(steamRoot)) return "";
            string userdata = Path.Combine(steamRoot, "userdata");
            if (!Directory.Exists(userdata)) return "";
            try
            {
                string loginVdf = Path.Combine(steamRoot, @"config\loginusers.vdf");
                if (File.Exists(loginVdf))
                {
                    string[] lines = File.ReadAllLines(loginVdf, Encoding.UTF8);
                    ulong bestId = 0;
                    int bestRec = -1;
                    ulong bestTs = 0;
                    ulong curId = 0;
                    int curRec = 0;
                    ulong curTs = 0;
                    int depth = 0;
                    for (int i = 0; i < lines.Length; i++)
                    {
                        string ln = lines[i].Trim();
                        if (ln == "{") { depth++; continue; }
                        if (ln == "}")
                        {
                            if (depth == 2 && curId > 0)
                            {
                                if (curRec > bestRec || (curRec == bestRec && curTs > bestTs))
                                {
                                    bestRec = curRec;
                                    bestTs = curTs;
                                    bestId = curId;
                                }
                                curId = 0; curRec = 0; curTs = 0;
                            }
                            if (depth > 0) depth--;
                            continue;
                        }
                        string[] parts = ln.Split('"');
                        if (depth == 1 && parts.Length >= 2 && parts[1].Length >= 15)
                        {
                            ulong sid;
                            if (ulong.TryParse(parts[1], out sid)) { curId = sid; curRec = 0; curTs = 0; }
                        }
                        else if (depth == 2 && parts.Length >= 4)
                        {
                            string k = parts[1].ToLowerInvariant();
                            string v = parts[3];
                            if ((k == "mostrecent" || k == "autologin") && v == "1") curRec = 1;
                            else if (k == "timestamp") ulong.TryParse(v, out curTs);
                        }
                    }
                    if (bestId > 76561197960265728UL)
                    {
                        ulong acc32 = bestId - 76561197960265728UL;
                        string cand = Path.Combine(userdata, acc32.ToString() + @"\config\localconfig.vdf");
                        if (File.Exists(cand)) return cand;
                    }
                }
            }
            catch { }
            try
            {
                string bestPath = "";
                DateTime bestTime = DateTime.MinValue;
                string[] dirs = Directory.GetDirectories(userdata);
                for (int i = 0; i < dirs.Length; i++)
                {
                    string cand = Path.Combine(dirs[i], @"config\localconfig.vdf");
                    if (File.Exists(cand))
                    {
                        DateTime wt = File.GetLastWriteTimeUtc(cand);
                        if (wt >= bestTime) { bestTime = wt; bestPath = cand; }
                    }
                }
                return bestPath;
            }
            catch { return ""; }
        }

        private static Dictionary<string, long[]> ReadSteamPlaytimeMap(string steamRoot)
        {
            Dictionary<string, long[]> map = new Dictionary<string, long[]>(StringComparer.Ordinal);
            string lc = FindActiveSteamLocalConfig(steamRoot);
            if (string.IsNullOrEmpty(lc)) return map;
            try
            {
                string[] lines = File.ReadAllLines(lc, Encoding.UTF8);
                List<string> stack = new List<string>();
                string pendingKey = null;
                for (int i = 0; i < lines.Length; i++)
                {
                    string ln = lines[i].Trim();
                    if (ln == "{") { stack.Add(pendingKey ?? ""); pendingKey = null; continue; }
                    if (ln == "}") { if (stack.Count > 0) stack.RemoveAt(stack.Count - 1); pendingKey = null; continue; }
                    string[] parts = ln.Split('"');
                    if (parts.Length == 3)
                    {
                        pendingKey = parts[1];
                    }
                    else if (parts.Length >= 4)
                    {
                        pendingKey = null;
                        if (stack.Count >= 2 && string.Equals(stack[stack.Count - 2], "apps", StringComparison.OrdinalIgnoreCase))
                        {
                            string appId = stack[stack.Count - 1];
                            long numId;
                            if (!string.IsNullOrEmpty(appId) && long.TryParse(appId, out numId))
                            {
                                string k = parts[1];
                                if (string.Equals(k, "Playtime", StringComparison.OrdinalIgnoreCase))
                                {
                                    long mins;
                                    if (long.TryParse(parts[3], out mins) && mins > 0)
                                    {
                                        long[] pair;
                                        if (!map.TryGetValue(appId, out pair)) { pair = new long[2]; map[appId] = pair; }
                                        pair[0] = mins * 60L;
                                    }
                                }
                                else if (string.Equals(k, "LastPlayed", StringComparison.OrdinalIgnoreCase))
                                {
                                    long ts;
                                    if (long.TryParse(parts[3], out ts) && ts > 0)
                                    {
                                        long[] pair;
                                        if (!map.TryGetValue(appId, out pair)) { pair = new long[2]; map[appId] = pair; }
                                        pair[1] = ts * 1000L;
                                    }
                                }
                            }
                        }
                    }
                }
            }
            catch { }
            return map;
        }

        private static int WalkV42VdfCommon(byte[] buf, int pos, int end, int depth, bool inCommon, List<string> strings, ref string outName, ref string outType)
        {
            while (pos < end)
            {
                byte typ = buf[pos++];
                if (typ == 0x08) return pos;
                if (pos + 4 > end) return end;
                int kIdx = (int)BitConverter.ToUInt32(buf, pos);
                pos += 4;
                string key = (kIdx >= 0 && kIdx < strings.Count) ? strings[kIdx] : "";
                if (typ == 0x00)
                {
                    bool nextCommon = inCommon || (depth == 1 && string.Equals(key, "common", StringComparison.OrdinalIgnoreCase));
                    pos = WalkV42VdfCommon(buf, pos, end, depth + 1, nextCommon, strings, ref outName, ref outType);
                }
                else if (typ == 0x01)
                {
                    int z = Array.IndexOf<byte>(buf, 0, pos, end - pos);
                    if (z < 0) return end;
                    if (inCommon && depth == 2)
                    {
                        string val = Encoding.UTF8.GetString(buf, pos, z - pos).Trim();
                        if (outName.Length == 0 && string.Equals(key, "name", StringComparison.OrdinalIgnoreCase)) outName = val;
                        else if (outType.Length == 0 && string.Equals(key, "type", StringComparison.OrdinalIgnoreCase)) outType = val;
                    }
                    pos = z + 1;
                }
                else if (typ == 0x02 || typ == 0x03 || typ == 0x04 || typ == 0x05) pos = Math.Min(end, pos + 4);
                else if (typ == 0x06 || typ == 0x07 || typ == 0x0a) pos = Math.Min(end, pos + 8);
                else return end;
            }
            return pos;
        }

        private static void ScanAppInfoBytesForGames(byte[] buf, Dictionary<uint, string> games)
        {
            if (buf == null || buf.Length < 44) return;
            uint magic = BitConverter.ToUInt32(buf, 0);
            if (magic == 0x0756442aU)
            {
                int appCount = (int)BitConverter.ToUInt32(buf, 16);
                int dirSize = (int)BitConverter.ToUInt32(buf, 20);
                int strCount = (int)BitConverter.ToUInt32(buf, 24);
                int strSize = (int)BitConverter.ToUInt32(buf, 28);
                int strStart = 44 + dirSize;
                int dataStart = strStart + strSize;
                if (appCount <= 0 || dataStart > buf.Length || dirSize < appCount * 12) return;
                int stride = dirSize / appCount;

                List<string> strings = new List<string>(Math.Min(strCount, 65536));
                int sp = strStart;
                int strEnd = strStart + strSize;
                for (int i = 0; i < strCount && sp < strEnd; i++)
                {
                    int z = Array.IndexOf<byte>(buf, 0, sp, strEnd - sp);
                    if (z < 0) break;
                    strings.Add(Encoding.UTF8.GetString(buf, sp, z - sp));
                    sp = z + 1;
                }

                for (int i = 0; i < appCount; i++)
                {
                    int eo = 44 + i * stride;
                    if (eo + 12 > strStart) break;
                    uint appId = BitConverter.ToUInt32(buf, eo);
                    int vdfOff = (int)BitConverter.ToUInt32(buf, eo + 4);
                    int vdfLen = (int)BitConverter.ToUInt32(buf, eo + 8);
                    if (appId == 0 || vdfLen <= 20) continue;
                    int start = dataStart + vdfOff + 20;
                    int end = Math.Min(buf.Length, dataStart + vdfOff + vdfLen);
                    if (start >= end) continue;
                    string name = "";
                    string appType = "";
                    WalkV42VdfCommon(buf, start, end, 0, false, strings, ref name, ref appType);
                    if (name.Length > 0 && string.Equals(appType, "game", StringComparison.OrdinalIgnoreCase) && !games.ContainsKey(appId))
                    {
                        games[appId] = name;
                    }
                }
                return;
            }
            if (magic == 0x07564429U && buf.Length >= 16)
            {
                long stOffL = BitConverter.ToInt64(buf, 8);
                if (stOffL > 16 && stOffL + 4 < buf.Length)
                {
                    int stOff = (int)stOffL;
                    int strCount = (int)BitConverter.ToUInt32(buf, stOff);
                    List<string> strings = new List<string>(Math.Min(strCount, 65536));
                    int sp = stOff + 4;
                    for (int i = 0; i < strCount && sp < buf.Length; i++)
                    {
                        int z = Array.IndexOf<byte>(buf, 0, sp, buf.Length - sp);
                        if (z < 0) break;
                        strings.Add(Encoding.UTF8.GetString(buf, sp, z - sp));
                        sp = z + 1;
                    }
                    int off = 16;
                    while (off + 68 < stOff)
                    {
                        uint appId = BitConverter.ToUInt32(buf, off);
                        if (appId == 0) break;
                        int size = (int)BitConverter.ToUInt32(buf, off + 4);
                        int recEnd = Math.Min(stOff, off + 8 + size);
                        if (off + 68 < recEnd)
                        {
                            string name = "";
                            string appType = "";
                            WalkV42VdfCommon(buf, off + 68, recEnd, 0, false, strings, ref name, ref appType);
                            if (name.Length > 0 && string.Equals(appType, "game", StringComparison.OrdinalIgnoreCase) && !games.ContainsKey(appId))
                            {
                                games[appId] = name;
                            }
                        }
                        off = recEnd;
                    }
                }
            }
        }

        private static string DescribeSteamStateFlags(int flags)
        {
            if (flags == 4) return "installed";
            if ((flags & 512) != 0) return "paused";
            if ((flags & 1024) != 0) return "downloading";
            if ((flags & 2048) != 0) return "staging";
            if ((flags & 65536) != 0) return "preallocating";
            if ((flags & 131072) != 0) return "validating";
            if ((flags & 256) != 0) return "committing";
            if ((flags & 2) != 0) return "queued";
            return "updating";
        }

        private static string BuildSteamDownloadsJson(string watchCsv)
        {
            string steamRoot = FindSteamInstallPath();
            if (string.IsNullOrEmpty(steamRoot)) return "{\"ok\":true,\"items\":[]}";
            HashSet<string> watchSet = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(watchCsv))
            {
                string[] parts = watchCsv.Split(',');
                for (int i = 0; i < parts.Length; i++)
                {
                    string w = parts[i].Trim();
                    if (w.Length > 0) watchSet.Add(w);
                }
            }
            List<string> libs = new List<string>();
            libs.Add(steamRoot);
            try
            {
                string vdf = Path.Combine(steamRoot, @"steamapps\libraryfolders.vdf");
                if (File.Exists(vdf))
                {
                    MatchCollection mc = Regex.Matches(File.ReadAllText(vdf, Encoding.UTF8), "\"path\"\\s+\"([^\"]+)\"");
                    foreach (Match m in mc)
                    {
                        string lp = m.Groups[1].Value.Replace("\\\\", "\\");
                        if (Directory.Exists(lp) && !libs.Contains(lp)) libs.Add(lp);
                    }
                }
            }
            catch { }

            StringBuilder sb = new StringBuilder();
            sb.Append("{\"ok\":true,\"items\":[");
            bool first = true;
            for (int i = 0; i < libs.Count; i++)
            {
                string appsDir = Path.Combine(libs[i], "steamapps");
                if (!Directory.Exists(appsDir)) continue;
                try
                {
                    string[] acfs = Directory.GetFiles(appsDir, "appmanifest_*.acf");
                    for (int j = 0; j < acfs.Length; j++)
                    {
                        string txt = File.ReadAllText(acfs[j], Encoding.UTF8);
                        Match mId = Regex.Match(txt, "\"appid\"\\s+\"(\\d+)\"");
                        Match mName = Regex.Match(txt, "\"name\"\\s+\"([^\"]+)\"");
                        if (!mId.Success || !mName.Success) continue;
                        string aid = mId.Groups[1].Value;
                        string name = mName.Groups[1].Value;
                        int stateFlags = 4;
                        Match mSf = Regex.Match(txt, "\"StateFlags\"\\s+\"(\\d+)\"");
                        if (mSf.Success) int.TryParse(mSf.Groups[1].Value, out stateFlags);
                        bool isActive = (stateFlags != 4);
                        if (!isActive && !watchSet.Contains(aid)) continue;
                        long bToDl = 0, bDl = 0, bToSt = 0, bSt = 0, sz = 0;
                        Match m1 = Regex.Match(txt, "\"BytesToDownload\"\\s+\"(\\d+)\""); if (m1.Success) long.TryParse(m1.Groups[1].Value, out bToDl);
                        Match m2 = Regex.Match(txt, "\"BytesDownloaded\"\\s+\"(\\d+)\""); if (m2.Success) long.TryParse(m2.Groups[1].Value, out bDl);
                        Match m3 = Regex.Match(txt, "\"BytesToStage\"\\s+\"(\\d+)\""); if (m3.Success) long.TryParse(m3.Groups[1].Value, out bToSt);
                        Match m4 = Regex.Match(txt, "\"BytesStaged\"\\s+\"(\\d+)\""); if (m4.Success) long.TryParse(m4.Groups[1].Value, out bSt);
                        Match m5 = Regex.Match(txt, "\"SizeOnDisk\"\\s+\"(\\d+)\""); if (m5.Success) long.TryParse(m5.Groups[1].Value, out sz);
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append("{\"appId\":\"").Append(JsonEsc(aid))
                          .Append("\",\"title\":\"").Append(JsonEsc(name))
                          .Append("\",\"stateFlags\":").Append(stateFlags)
                          .Append(",\"state\":\"").Append(DescribeSteamStateFlags(stateFlags))
                          .Append("\",\"installed\":").Append(stateFlags == 4 ? "true" : "false")
                          .Append(",\"bytesDownloaded\":").Append(bDl)
                          .Append(",\"bytesToDownload\":").Append(bToDl)
                          .Append(",\"bytesStaged\":").Append(bSt)
                          .Append(",\"bytesToStage\":").Append(bToSt)
                          .Append(",\"sizeOnDisk\":").Append(sz).Append('}');
                    }
                }
                catch { }
            }
            sb.Append("]}");
            return sb.ToString();
        }

        private static string BuildSteamOwnedLibraryJson()
        {
            string steamRoot = FindSteamInstallPath();
            if (string.IsNullOrEmpty(steamRoot)) return "{\"ok\":true,\"games\":[]}";
            Dictionary<string, long[]> playtimeMap = ReadSteamPlaytimeMap(steamRoot);
            Dictionary<uint, string> installedTitle = new Dictionary<uint, string>();
            Dictionary<uint, long> installedSize = new Dictionary<uint, long>();

            List<string> libs = new List<string>();
            libs.Add(steamRoot);
            try
            {
                string vdf = Path.Combine(steamRoot, @"steamapps\libraryfolders.vdf");
                if (File.Exists(vdf))
                {
                    MatchCollection mc = Regex.Matches(File.ReadAllText(vdf, Encoding.UTF8), "\"path\"\\s+\"([^\"]+)\"");
                    foreach (Match m in mc)
                    {
                        string lp = m.Groups[1].Value.Replace("\\\\", "\\");
                        if (Directory.Exists(lp) && !libs.Contains(lp)) libs.Add(lp);
                    }
                }
            }
            catch { }

            for (int i = 0; i < libs.Count; i++)
            {
                string appsDir = Path.Combine(libs[i], "steamapps");
                if (!Directory.Exists(appsDir)) continue;
                try
                {
                    string[] acfs = Directory.GetFiles(appsDir, "appmanifest_*.acf");
                    for (int j = 0; j < acfs.Length; j++)
                    {
                        string acfTxt = File.ReadAllText(acfs[j], Encoding.UTF8);
                        Match mId = Regex.Match(acfTxt, "\"appid\"\\s+\"(\\d+)\"");
                        Match mName = Regex.Match(acfTxt, "\"name\"\\s+\"([^\"]+)\"");
                        Match mSize = Regex.Match(acfTxt, "\"SizeOnDisk\"\\s+\"(\\d+)\"");
                        if (!mId.Success || !mName.Success) continue;
                        uint aid;
                        if (!uint.TryParse(mId.Groups[1].Value, out aid)) continue;
                        long sz = 0;
                        if (mSize.Success) long.TryParse(mSize.Groups[1].Value, out sz);
                        installedTitle[aid] = mName.Groups[1].Value;
                        installedSize[aid] = sz;
                    }
                }
                catch { }
            }

            Dictionary<uint, string> games = new Dictionary<uint, string>();
            try
            {
                string shardsDir = Path.Combine(steamRoot, @"appcache\appinfo");
                if (Directory.Exists(shardsDir))
                {
                    string[] files = Directory.GetFiles(shardsDir, "*.vdf");
                    for (int i = 0; i < files.Length; i++)
                    {
                        try { ScanAppInfoBytesForGames(File.ReadAllBytes(files[i]), games); } catch { }
                    }
                }
                else
                {
                    string single = Path.Combine(steamRoot, @"appcache\appinfo.vdf");
                    if (File.Exists(single)) ScanAppInfoBytesForGames(File.ReadAllBytes(single), games);
                }
            }
            catch { }

            foreach (KeyValuePair<uint, string> kv in installedTitle)
            {
                if (!games.ContainsKey(kv.Key)) games[kv.Key] = kv.Value;
            }

            List<KeyValuePair<uint, string>> sorted = new List<KeyValuePair<uint, string>>();
            foreach (KeyValuePair<uint, string> kv in games)
            {
                string t = kv.Value ?? "";
                if (kv.Key == 228980U || t.IndexOf("Proton ", StringComparison.OrdinalIgnoreCase) >= 0 || t.IndexOf("Steam Linux Runtime", StringComparison.OrdinalIgnoreCase) >= 0 || t.IndexOf("Steamworks Common", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                sorted.Add(kv);
            }
            sorted.Sort((a, b) => string.Compare(a.Value, b.Value, StringComparison.OrdinalIgnoreCase));

            StringBuilder sb = new StringBuilder();
            sb.Append("{\"ok\":true,\"games\":[");
            for (int i = 0; i < sorted.Count; i++)
            {
                if (i > 0) sb.Append(',');
                uint aid = sorted[i].Key;
                string aidStr = aid.ToString();
                long[] pt;
                long ptSec = 0, lastMs = 0;
                if (playtimeMap.TryGetValue(aidStr, out pt)) { ptSec = pt[0]; lastMs = pt[1]; }
                bool inst = installedTitle.ContainsKey(aid);
                long sz = inst && installedSize.ContainsKey(aid) ? installedSize[aid] : 0;
                sb.Append("{\"appId\":\"").Append(aidStr)
                  .Append("\",\"title\":\"").Append(JsonEsc(sorted[i].Value))
                  .Append("\",\"installed\":").Append(inst ? "true" : "false")
                  .Append(",\"playtimeSec\":").Append(ptSec)
                  .Append(",\"lastPlayedAt\":").Append(lastMs)
                  .Append(",\"size\":").Append(sz).Append('}');
            }
            sb.Append("]}");
            return sb.ToString();
        }

        private static string BuildSteamPlaytimeJson()
        {
            string steamRoot = FindSteamInstallPath();
            Dictionary<string, long[]> map = ReadSteamPlaytimeMap(steamRoot);
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"ok\":true,\"playtime\":{");
            bool first = true;
            foreach (KeyValuePair<string, long[]> kv in map)
            {
                if (kv.Value[0] <= 0 && kv.Value[1] <= 0) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append('"').Append(JsonEsc(kv.Key)).Append("\":{\"sec\":")
                  .Append(kv.Value[0]).Append(",\"lastPlayedMs\":").Append(kv.Value[1]).Append('}');
            }
            sb.Append("}}");
            return sb.ToString();
        }

        private static void CollectSteamGames(List<string> outJsonItems)
        {
            string steamRoot = FindSteamInstallPath();
            if (string.IsNullOrEmpty(steamRoot)) return;
            Dictionary<string, long[]> playtimeMap = ReadSteamPlaytimeMap(steamRoot);
            List<string> libs = new List<string>();
            libs.Add(steamRoot);
            try
            {
                string vdf = Path.Combine(steamRoot, @"steamapps\libraryfolders.vdf");
                if (File.Exists(vdf))
                {
                    string txt = File.ReadAllText(vdf, Encoding.UTF8);
                    MatchCollection mc = Regex.Matches(txt, "\"path\"\\s+\"([^\"]+)\"");
                    foreach (Match m in mc)
                    {
                        string lp = m.Groups[1].Value.Replace("\\\\", "\\");
                        if (Directory.Exists(lp) && !libs.Contains(lp)) libs.Add(lp);
                    }
                }
            }
            catch { }

            HashSet<string> seenAppIds = new HashSet<string>();
            for (int i = 0; i < libs.Count; i++)
            {
                string appsDir = Path.Combine(libs[i], "steamapps");
                if (!Directory.Exists(appsDir)) continue;
                try
                {
                    string[] acfs = Directory.GetFiles(appsDir, "appmanifest_*.acf");
                    for (int j = 0; j < acfs.Length; j++)
                    {
                        if (outJsonItems.Count >= 1200) return;
                        string acfTxt = File.ReadAllText(acfs[j], Encoding.UTF8);
                        Match mId = Regex.Match(acfTxt, "\"appid\"\\s+\"(\\d+)\"");
                        Match mName = Regex.Match(acfTxt, "\"name\"\\s+\"([^\"]+)\"");
                        Match mSize = Regex.Match(acfTxt, "\"SizeOnDisk\"\\s+\"(\\d+)\"");
                        if (!mId.Success || !mName.Success) continue;
                        string appId = mId.Groups[1].Value;
                        string gName = mName.Groups[1].Value;
                        // Skip Steamworks Common Redistributables / Proton tools
                        if (appId == "228980" || gName.IndexOf("Proton ", StringComparison.OrdinalIgnoreCase) >= 0 || gName.IndexOf("Steam Linux Runtime", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                        if (!seenAppIds.Add(appId)) continue;
                        long sz = 0;
                        if (mSize.Success) long.TryParse(mSize.Groups[1].Value, out sz);
                        string cover = Path.Combine(steamRoot, @"appcache\librarycache\" + appId + "_library_600x900.jpg");
                        if (!File.Exists(cover))
                        {
                            string alt = Path.Combine(steamRoot, @"appcache\librarycache\" + appId + @"\library_600x900.jpg");
                            cover = File.Exists(alt) ? alt : "";
                        }
                        long[] ptPair;
                        long stPtSec = 0, stLastMs = 0;
                        if (playtimeMap.TryGetValue(appId, out ptPair)) { stPtSec = ptPair[0]; stLastMs = ptPair[1]; }
                        outJsonItems.Add(BuildStationGameJson("steam_" + appId, gName, "pc", "steam://rungameid/" + appId, sz, cover, appId, stPtSec, stLastMs));
                    }
                }
                catch { }
            }
        }

        private static string BuildStationGameJson(string id, string title, string system, string filePath, long size, string coverPath, string steamAppId, long steamPlaytimeSec = 0, long steamLastPlayedAt = 0)
        {
            return string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "{{\"id\":\"{0}\",\"title\":\"{1}\",\"system\":\"{2}\",\"path\":\"{3}\",\"size\":{4},\"coverPath\":\"{5}\",\"steamAppId\":\"{6}\",\"steamPlaytimeSec\":{7},\"steamLastPlayedAt\":{8}}}",
                JsonEsc(id),
                JsonEsc(title),
                JsonEsc(system),
                JsonEsc(filePath),
                size,
                JsonEsc(coverPath),
                JsonEsc(steamAppId),
                steamPlaytimeSec,
                steamLastPlayedAt
            );
        }

        private static string ScanStationFoldersJson(string body)
        {
            List<string> items = new List<string>();
            bool includeSteam = ExtractJsonBoolField(body, "includeSteam", false);

            // Parse array entries like {"system":"ps2","folder":"D:\\ROMs\\ps2","exts":".iso,.chd"}
            MatchCollection entries = Regex.Matches(body ?? "", "\\{[^{}]*\"system\"\\s*:\\s*\"([^\"]+)\"[^{}]*\"folder\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"[^{}]*\"exts\"\\s*:\\s*\"([^\"]*)\"[^{}]*\\}");
            foreach (Match m in entries)
            {
                string sys = m.Groups[1].Value.Trim().ToLowerInvariant();
                string folder = m.Groups[2].Value.Replace("\\\\", "\\").Replace("\\\"", "\"").Trim();
                string extStr = m.Groups[3].Value.Trim();
                if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) continue;
                HashSet<string> exts = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                string[] parts = extStr.Split(',');
                for (int i = 0; i < parts.Length; i++)
                {
                    string e = parts[i].Trim().ToLowerInvariant();
                    if (!string.IsNullOrEmpty(e)) exts.Add(e.StartsWith(".") ? e : "." + e);
                }
                CollectFolderGames(sys, folder, exts, 0, items);
            }

            if (includeSteam)
            {
                CollectSteamGames(items);
            }

            StringBuilder sb = new StringBuilder();
            sb.Append("{\"ok\":true,\"games\":[");
            for (int i = 0; i < items.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append(items[i]);
            }
            sb.Append("]}");
            return sb.ToString();
        }

        private static readonly object _romDlLock = new object();
        private static bool _romDlActive = false;
        private static bool _romDlDone = false;
        private static int _romDlPct = 0;
        private static long _romDlBytes = 0;
        private static long _romDlTotal = 0;
        private static string _romDlPath = "";
        private static string _romDlError = "";

        private static string SanitizeRomFileNameCs(string raw, string fallbackExt)
        {
            string s = (raw ?? "").Trim();
            char[] invalid = Path.GetInvalidFileNameChars();
            for (int i = 0; i < invalid.Length; i++) s = s.Replace(invalid[i], '_');
            s = s.Trim('.');
            if (string.IsNullOrEmpty(s)) s = "game" + fallbackExt;
            if (s.IndexOf('.') < 0) s += fallbackExt;
            return s;
        }

        private static string BuildStationRomDownloadProgressJson()
        {
            lock (_romDlLock)
            {
                return "{\"ok\":true"
                    + ",\"active\":" + (_romDlActive ? "true" : "false")
                    + ",\"done\":" + (_romDlDone ? "true" : "false")
                    + ",\"pct\":" + _romDlPct
                    + ",\"bytesDownloaded\":" + _romDlBytes
                    + ",\"totalBytes\":" + _romDlTotal
                    + ",\"filePath\":\"" + JsonEsc(_romDlPath) + "\""
                    + ",\"error\":\"" + JsonEsc(_romDlError) + "\"}";
            }
        }

        private static void DownloadStreamToPartCs(string dlUrl, string partPath)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(dlUrl);
            req.Method = "GET";
            req.AllowAutoRedirect = true;
            req.MaximumAutomaticRedirections = 12;
            req.Timeout = 300000;
            req.ReadWriteTimeout = 300000;
            req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            {
                long total = resp.ContentLength > 0 ? resp.ContentLength : 0;
                lock (_romDlLock) { _romDlTotal = total; }
                using (Stream rs = resp.GetResponseStream())
                using (FileStream fs = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.Read))
                {
                    byte[] buf = new byte[65536];
                    long acc = 0;
                    int n;
                    while ((n = rs.Read(buf, 0, buf.Length)) > 0)
                    {
                        fs.Write(buf, 0, n);
                        acc += n;
                        lock (_romDlLock)
                        {
                            _romDlBytes = acc;
                            if (total > 0) _romDlPct = (int)Math.Min(99, (acc * 100L) / total);
                            else _romDlPct = 15;
                        }
                    }
                }
            }
        }

        private static string StartStationRomDownload(string body)
        {
            string url = ExtractJsonStringField(body, "url");
            string gdriveId = ExtractJsonStringField(body, "gdriveFileId");
            string system = (ExtractJsonStringField(body, "system") ?? "ps2").Trim().ToLowerInvariant();
            string destFolder = ExtractJsonStringField(body, "destFolder");
            string fallbackExt = system == "xbox" ? ".xiso" : ".iso";
            string fileName = SanitizeRomFileNameCs(ExtractJsonStringField(body, "fileName"), fallbackExt);
            string dlUrl = !string.IsNullOrEmpty(gdriveId)
                ? "https://drive.usercontent.google.com/download?id=" + Uri.EscapeDataString(gdriveId) + "&export=download&confirm=t"
                : url;

            if (string.IsNullOrEmpty(dlUrl)) return "{\"ok\":false,\"error\":\"Missing download URL.\"}";

            string targetDir = !string.IsNullOrEmpty(destFolder)
                ? destFolder
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "mrtcade", "roms", system);
            Directory.CreateDirectory(targetDir);
            string destPath = Path.Combine(targetDir, fileName);

            if (File.Exists(destPath) && new FileInfo(destPath).Length > 65536)
            {
                long len = new FileInfo(destPath).Length;
                lock (_romDlLock)
                {
                    _romDlActive = false; _romDlDone = true; _romDlPct = 100;
                    _romDlBytes = len; _romDlTotal = len; _romDlPath = destPath; _romDlError = "";
                }
                return "{\"ok\":true,\"alreadyExists\":true,\"filePath\":\"" + JsonEsc(destPath) + "\"}";
            }

            lock (_romDlLock)
            {
                _romDlActive = true; _romDlDone = false; _romDlPct = 1;
                _romDlBytes = 0; _romDlTotal = 0; _romDlPath = destPath; _romDlError = "";
            }

            Thread t = new Thread(() =>
            {
                string partPath = destPath + ".mrtpart";
                try
                {
                    try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls; } catch { }
                    DownloadStreamToPartCs(dlUrl, partPath);

                    if (!string.IsNullOrEmpty(gdriveId) && File.Exists(partPath) && new FileInfo(partPath).Length < 262144)
                    {
                        string html = File.ReadAllText(partPath, Encoding.UTF8);
                        string low = html.ToLowerInvariant();
                        if (low.Contains("<html") || low.Contains("<!doctype html"))
                        {
                            Match mc = Regex.Match(html, "name=\"confirm\"\\s+value=\"([^\"]+)\"", RegexOptions.IgnoreCase);
                            Match mu = Regex.Match(html, "name=\"uuid\"\\s+value=\"([^\"]+)\"", RegexOptions.IgnoreCase);
                            if (mu.Success)
                            {
                                string cVal = mc.Success ? mc.Groups[1].Value : "t";
                                string retryUrl = "https://drive.usercontent.google.com/download?id=" + Uri.EscapeDataString(gdriveId)
                                    + "&export=download&confirm=" + Uri.EscapeDataString(cVal)
                                    + "&uuid=" + Uri.EscapeDataString(mu.Groups[1].Value);
                                DownloadStreamToPartCs(retryUrl, partPath);
                            }
                            else
                            {
                                throw new Exception("Google Drive file is private or quota exceeded. Make sure sharing is 'Anyone with the link'.");
                            }
                        }
                    }

                    string finalDest = destPath;
                    byte[] head = new byte[256];
                    int readN = 0;
                    using (FileStream chk = File.OpenRead(partPath)) { readN = chk.Read(head, 0, head.Length); }
                    if (readN >= 8 && Encoding.ASCII.GetString(head, 0, 8) == "MComprHD")
                    {
                        finalDest = Path.ChangeExtension(destPath, ".chd");
                    }
                    else
                    {
                        string probe = Encoding.ASCII.GetString(head, 0, readN).TrimStart().ToLowerInvariant();
                        if (probe.StartsWith("<!doctype html") || probe.StartsWith("<html"))
                        {
                            throw new Exception("Google Drive returned an HTML page instead of the ISO. Check sharing permissions or quota.");
                        }
                    }

                    if (File.Exists(finalDest)) File.Delete(finalDest);
                    File.Move(partPath, finalDest);
                    long finalLen = new FileInfo(finalDest).Length;
                    lock (_romDlLock)
                    {
                        _romDlActive = false; _romDlDone = true; _romDlPct = 100;
                        _romDlBytes = finalLen; _romDlTotal = finalLen; _romDlPath = finalDest; _romDlError = "";
                    }
                }
                catch (Exception ex)
                {
                    try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                    lock (_romDlLock)
                    {
                        _romDlActive = false; _romDlDone = false; _romDlError = ex.Message ?? "Download failed.";
                    }
                }
            });
            t.IsBackground = true;
            t.Start();

            return "{\"ok\":true,\"started\":true,\"filePath\":\"" + JsonEsc(destPath) + "\"}";
        }

        private static string ResolvePs2RomPath(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string cur = raw;
            if (!File.Exists(cur))
            {
                string[] exts = new string[] { ".chd", ".iso", ".cso", ".bin", ".gz" };
                for (int i = 0; i < exts.Length; i++)
                {
                    try
                    {
                        string cand = Path.ChangeExtension(cur, exts[i]);
                        if (File.Exists(cand)) { cur = cand; break; }
                    }
                    catch { }
                }
            }
            if (File.Exists(cur))
            {
                try
                {
                    byte[] magic = new byte[8];
                    bool isChdMagic = false;
                    using (FileStream fs = File.OpenRead(cur))
                    {
                        isChdMagic = (fs.Read(magic, 0, 8) == 8 && Encoding.ASCII.GetString(magic) == "MComprHD");
                    }
                    if (isChdMagic && !cur.EndsWith(".chd", StringComparison.OrdinalIgnoreCase))
                    {
                        string fixedPath = Path.ChangeExtension(cur, ".chd");
                        if (File.Exists(fixedPath)) cur = fixedPath;
                        else { File.Move(cur, fixedPath); cur = fixedPath; }
                    }
                }
                catch { }
            }
            return cur;
        }

        private static string LaunchExternalStationGame(string body)
        {
            string gameId = ExtractJsonStringField(body, "gameId");
            string title = ExtractJsonStringField(body, "title");
            string system = ExtractJsonStringField(body, "system");
            string exe = ExtractJsonStringField(body, "exe");
            string core = ExtractJsonStringField(body, "core");
            string argsTpl = ExtractJsonStringField(body, "args");
            string rom = ExtractJsonStringField(body, "rom");
            string steamAppId = ExtractJsonStringField(body, "steamAppId");

            // Resolve stale .iso -> .chd sibling paths & fix misnamed PS2 CHD files (PCSX2 drops to BIOS browser!)
            if (string.Equals(system, "ps2", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(rom))
            {
                rom = ResolvePs2RomPath(rom);
                if (!File.Exists(rom))
                {
                    return "{\"ok\":false,\"error\":\"PS2 game file not found on disk: " + JsonEsc(rom) + "\"}";
                }
            }

            // Auto-resolve managed PC-only cores (PCSX2 / Xemu) if exe is empty
            if (string.IsNullOrEmpty(exe) && string.Equals(system, "ps2", StringComparison.OrdinalIgnoreCase))
            {
                string pcsx2Dir = Path.Combine(GetPcCoresRoot(), "pcsx2");
                string found = FindFileRecursive(pcsx2Dir, new string[] { "pcsx2-qt.exe", "pcsx2.exe" }, 0);
                if (!string.IsNullOrEmpty(found) && File.Exists(found))
                {
                    string exeParent = Path.GetDirectoryName(found);
                    EnsurePcsx2DeterministicIni(!string.IsNullOrEmpty(exeParent) ? exeParent : pcsx2Dir, Path.Combine(pcsx2Dir, "bios"));
                    exe = found;
                    if (string.IsNullOrEmpty(argsTpl) || argsTpl.IndexOf("-bigpicture", StringComparison.OrdinalIgnoreCase) >= 0 || argsTpl.IndexOf("-fastboot", StringComparison.OrdinalIgnoreCase) < 0)
                        argsTpl = "-batch -fastboot -fullscreen -- \"{rom}\"";
                }
            }
            else if (string.Equals(system, "ps2", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(exe))
            {
                if (string.IsNullOrEmpty(argsTpl) || argsTpl.IndexOf("-bigpicture", StringComparison.OrdinalIgnoreCase) >= 0 || argsTpl.IndexOf("-fastboot", StringComparison.OrdinalIgnoreCase) < 0)
                    argsTpl = "-batch -fastboot -fullscreen -- \"{rom}\"";
            }
            else if (string.IsNullOrEmpty(exe) && string.Equals(system, "xbox", StringComparison.OrdinalIgnoreCase))
            {
                string xemuDir = Path.Combine(GetPcCoresRoot(), "xemu");
                string found = FindFileRecursive(xemuDir, new string[] { "xemu.exe" }, 0);
                if (!string.IsNullOrEmpty(found) && File.Exists(found))
                {
                    string biosDir = Path.Combine(xemuDir, "bios");
                    string mcpx = FindFileRecursive(biosDir, new string[] { "*mcpx*.bin", "*bootrom*.bin" }, 0);
                    string flash = FindFileRecursive(biosDir, new string[] { "*complex*.bin", "*flash*.bin", "*4627*.bin", "*bios*.bin" }, 0);
                    EnsureXemuConfig(xemuDir, biosDir, mcpx, flash);
                    string toml = Path.Combine(xemuDir, "xemu.toml");
                    exe = found;
                    if (string.IsNullOrEmpty(argsTpl)) argsTpl = "-config_path \"" + toml + "\" -full-screen -dvd_path \"{rom}\"";
                }
            }

            try
            {
                Process proc = null;
                bool romIsExec = string.Equals(system, "pc", StringComparison.OrdinalIgnoreCase)
                    || rom.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                    || rom.EndsWith(".bat", StringComparison.OrdinalIgnoreCase)
                    || rom.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase)
                    || rom.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase);
                if (!string.IsNullOrEmpty(steamAppId) || rom.StartsWith("steam://", StringComparison.OrdinalIgnoreCase))
                {
                    string uri = rom.StartsWith("steam://", StringComparison.OrdinalIgnoreCase) ? rom : "steam://rungameid/" + steamAppId;
                    string resolvedAppId = steamAppId;
                    if (string.IsNullOrEmpty(resolvedAppId))
                    {
                        Match mApp = Regex.Match(uri, @"steam://(?:install|rungameid|run)/(\d+)", RegexOptions.IgnoreCase);
                        if (mApp.Success) resolvedAppId = mApp.Groups[1].Value;
                    }
                    string steamRoot = FindSteamInstallPath();
                    bool isInstall = uri.StartsWith("steam://install/", StringComparison.OrdinalIgnoreCase);
                    bool alreadyQueued = false;
                    bool needsConfirm = isInstall;
                    if (isInstall && !string.IsNullOrEmpty(resolvedAppId) && !string.IsNullOrEmpty(steamRoot))
                    {
                        try
                        {
                            List<string> libs = new List<string>();
                            libs.Add(steamRoot);
                            string vdfPath = Path.Combine(steamRoot, "steamapps", "libraryfolders.vdf");
                            if (File.Exists(vdfPath))
                            {
                                string vdf = File.ReadAllText(vdfPath);
                                MatchCollection pm = Regex.Matches(vdf, "\"path\"\\s+\"([^\"]+)\"");
                                for (int pi = 0; pi < pm.Count; pi++)
                                {
                                    string lp = pm[pi].Groups[1].Value.Replace("\\\\", "\\");
                                    if (Directory.Exists(lp) && !libs.Contains(lp)) libs.Add(lp);
                                }
                            }
                            for (int li = 0; li < libs.Count; li++)
                            {
                                string acf = Path.Combine(libs[li], "steamapps", "appmanifest_" + resolvedAppId + ".acf");
                                if (!File.Exists(acf)) continue;
                                string rawAcf = File.ReadAllText(acf);
                                if (rawAcf.IndexOf("\"StateFlags\"\t\t\"4\"", StringComparison.Ordinal) >= 0 ||
                                    rawAcf.IndexOf("\"StateFlags\" \"4\"", StringComparison.Ordinal) >= 0)
                                {
                                    uri = "steam://rungameid/" + resolvedAppId;
                                    needsConfirm = false;
                                    break;
                                }
                                else
                                {
                                    alreadyQueued = true;
                                    needsConfirm = false;
                                    break;
                                }
                            }
                        }
                        catch { }
                    }
                    lock (_stationLock)
                    {
                        _activeExtGameId = gameId;
                        _activeExtTitle = title;
                        _activeExtSystem = system;
                        _activeExtExeDir = "";
                        _activeExtSteamAppId = resolvedAppId;
                        _activeExtStartUtc = DateTime.UtcNow;
                    }
                    if (!alreadyQueued)
                    {
                        string steamExe = string.IsNullOrEmpty(steamRoot) ? "" : Path.Combine(steamRoot, "steam.exe");
                        if (!string.IsNullOrEmpty(steamExe) && File.Exists(steamExe))
                        {
                            string sArgs = uri.StartsWith("steam://install/", StringComparison.OrdinalIgnoreCase)
                                ? ("-silent " + uri)
                                : uri;
                            Process.Start(new ProcessStartInfo(steamExe, sArgs) { UseShellExecute = false, CreateNoWindow = true });
                        }
                        else
                        {
                            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                        }
                    }
                    return "{\"ok\":true,\"detached\":true,\"alreadyQueued\":" + (alreadyQueued ? "true" : "false")
                        + ",\"needsSteamConfirm\":" + (needsConfirm ? "true" : "false")
                        + ",\"steamAppId\":\"" + JsonEsc(resolvedAppId) + "\"}";
                }
                else if (string.IsNullOrEmpty(exe) && romIsExec && !string.IsNullOrEmpty(rom) && File.Exists(rom))
                {
                    ProcessStartInfo psi = new ProcessStartInfo(rom)
                    {
                        UseShellExecute = true,
                        WorkingDirectory = Path.GetDirectoryName(rom) ?? ""
                    };
                    proc = Process.Start(psi);
                }
                else
                {
                    if (string.IsNullOrEmpty(exe) || !File.Exists(exe))
                    {
                        return "{\"ok\":false,\"error\":\"Emulator executable not found. Install PCSX2/Xemu in Settings -> Station -> PC-Only Netplay Cores or configure its path.\"}";
                    }
                    string romDir = !string.IsNullOrEmpty(rom) ? (Path.GetDirectoryName(rom) ?? "") : "";
                    string finalArgs = string.IsNullOrEmpty(argsTpl)
                        ? "\"" + rom + "\""
                        : argsTpl.Replace("{rom}", rom).Replace("{romDir}", romDir).Replace("{core}", core);
                    ProcessStartInfo psi = new ProcessStartInfo
                    {
                        FileName = exe,
                        Arguments = finalArgs,
                        WorkingDirectory = Path.GetDirectoryName(exe) ?? "",
                        UseShellExecute = false
                    };
                    proc = Process.Start(psi);
                }

                if (proc != null)
                {
                    lock (_stationLock)
                    {
                        _activeExtProc = proc;
                        _activeExtGameId = gameId;
                        _activeExtTitle = title;
                        _activeExtSystem = system;
                        _activeExtExeDir = !string.IsNullOrEmpty(rom) && File.Exists(rom) ? (Path.GetDirectoryName(rom) ?? "") : (!string.IsNullOrEmpty(exe) ? (Path.GetDirectoryName(exe) ?? "") : "");
                        _activeExtSteamAppId = steamAppId;
                        _activeExtStartUtc = DateTime.UtcNow;
                    }
                    if (!string.IsNullOrEmpty(title))
                    {
                        string sysTag = string.IsNullOrEmpty(system) ? "Station" : system.ToUpperInvariant();
                        ThreadPool.QueueUserWorkItem(_ => DiscordSetPresence("Playing " + title, sysTag + " · mrtcade Station", 0));
                    }
                    Thread watcher = new Thread(() =>
                    {
                        try
                        {
                            proc.WaitForExit();
                        }
                        catch { }
                        int elapsed = 0;
                        lock (_stationLock)
                        {
                            elapsed = (int)Math.Max(0, (DateTime.UtcNow - _activeExtStartUtc).TotalSeconds);
                            _lastFinishedGameId = _activeExtGameId;
                            _lastFinishedSeconds = elapsed;
                            _lastFinishedAtEpoch = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
                            if (_activeExtProc == proc) _activeExtProc = null;
                        }
                        DiscordSetPresence("Browsing Library", "mrtcade Station", 0);
                        // Automatically bring mrtcade back to foreground when the external emulator closes!
                        try
                        {
                            Thread.Sleep(200);
                            IntPtr hwnd = FindMrtcadeAppWindow();
                            if (hwnd != IntPtr.Zero) FocusWindowReliably(hwnd);
                        }
                        catch { }
                    });
                    watcher.IsBackground = true;
                    watcher.Start();
                }

                return "{\"ok\":true,\"detached\":false}";
            }
            catch (Exception ex)
            {
                return "{\"ok\":false,\"error\":\"" + JsonEsc(ex.Message ?? "Launch failed") + "\"}";
            }
        }

        private static string BuildActiveExternalStatusJson()
        {
            lock (_stationLock)
            {
                bool running = false;
                try { running = _activeExtProc != null && !_activeExtProc.HasExited; } catch { running = false; }
                int elapsed = running ? (int)Math.Max(0, (DateTime.UtcNow - _activeExtStartUtc).TotalSeconds) : 0;
                return string.Format(
                    System.Globalization.CultureInfo.InvariantCulture,
                    "{{\"running\":{0},\"gameId\":\"{1}\",\"title\":\"{2}\",\"system\":\"{3}\",\"elapsedSec\":{4},\"lastFinished\":{{\"gameId\":\"{5}\",\"seconds\":{6},\"finishedAt\":{7}}}}}",
                    running ? "true" : "false",
                    JsonEsc(_activeExtGameId),
                    JsonEsc(_activeExtTitle),
                    JsonEsc(_activeExtSystem),
                    elapsed,
                    JsonEsc(_lastFinishedGameId),
                    _lastFinishedSeconds,
                    _lastFinishedAtEpoch
                );
            }
        }

        private static bool KillProcessesInDirectory(string dirPath)
        {
            if (string.IsNullOrEmpty(dirPath) || dirPath.Length < 4) return false;
            string norm = dirPath.TrimEnd('\\', '/') + "\\";
            bool killedAny = false;
            try
            {
                Process[] all = Process.GetProcesses();
                for (int i = 0; i < all.Length; i++)
                {
                    try
                    {
                        Process p = all[i];
                        if (p.Id == Process.GetCurrentProcess().Id) continue;
                        string pPath = p.MainModule != null ? p.MainModule.FileName : "";
                        if (!string.IsNullOrEmpty(pPath) && pPath.StartsWith(norm, StringComparison.OrdinalIgnoreCase))
                        {
                            try { Process.Start(new ProcessStartInfo("taskkill", "/T /F /PID " + p.Id) { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                            try { p.Kill(); } catch { }
                            killedAny = true;
                        }
                    }
                    catch { }
                }
            }
            catch { }
            return killedAny;
        }

        private static string FindSteamGameInstallDir(string appId)
        {
            if (string.IsNullOrEmpty(appId)) return "";
            try
            {
                string steamRoot = FindSteamInstallPath();
                if (string.IsNullOrEmpty(steamRoot)) return "";
                List<string> libs = new List<string>();
                libs.Add(steamRoot);
                string vdf = Path.Combine(steamRoot, "steamapps", "libraryfolders.vdf");
                if (File.Exists(vdf))
                {
                    string txt = File.ReadAllText(vdf, Encoding.UTF8);
                    MatchCollection ms = Regex.Matches(txt, "\"path\"\\s+\"([^\"]+)\"");
                    foreach (Match m in ms)
                    {
                        string lp = m.Groups[1].Value.Replace("\\\\", "\\").Trim();
                        if (!string.IsNullOrEmpty(lp) && Directory.Exists(lp)) libs.Add(lp);
                    }
                }
                for (int i = 0; i < libs.Count; i++)
                {
                    string acf = Path.Combine(libs[i], "steamapps", "appmanifest_" + appId + ".acf");
                    if (!File.Exists(acf)) continue;
                    string t = File.ReadAllText(acf, Encoding.UTF8);
                    Match md = Regex.Match(t, "\"installdir\"\\s+\"([^\"]+)\"");
                    if (md.Success)
                    {
                        string full = Path.Combine(libs[i], "steamapps", "common", md.Groups[1].Value.Trim());
                        if (Directory.Exists(full)) return full;
                    }
                }
            }
            catch { }
            return "";
        }

        private static bool KillActiveExternalProcess()
        {
            Process proc = null;
            string exeDir = "";
            string steamId = "";
            lock (_stationLock)
            {
                proc = _activeExtProc;
                exeDir = _activeExtExeDir;
                steamId = _activeExtSteamAppId;
                _activeExtProc = null;
            }
            bool killed = false;
            try
            {
                if (proc != null && !proc.HasExited)
                {
                    try { Process.Start(new ProcessStartInfo("taskkill", "/T /F /PID " + proc.Id) { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                    try { proc.Kill(); } catch { }
                    killed = true;
                }
            }
            catch { }
            if (!string.IsNullOrEmpty(steamId))
            {
                string sDir = FindSteamGameInstallDir(steamId);
                if (KillProcessesInDirectory(sDir)) killed = true;
            }
            if (!string.IsNullOrEmpty(exeDir))
            {
                if (KillProcessesInDirectory(exeDir)) killed = true;
            }
            // Safe fallback: close active non-system foreground window (e.g., manually opened game)
            if (!killed)
            {
                try
                {
                    IntPtr fg = GetForegroundWindow();
                    if (fg != IntPtr.Zero)
                    {
                        uint pid = 0;
                        GetWindowThreadProcessId(fg, out pid);
                        if (pid != 0 && pid != (uint)Process.GetCurrentProcess().Id)
                        {
                            Process fp = Process.GetProcessById((int)pid);
                            string pname = (fp.ProcessName ?? "").ToLowerInvariant();
                            if (pname != "explorer" && pname != "msedge" && pname != "chrome" && pname != "firefox" &&
                                pname != "svchost" && pname != "dwm" && pname != "searchhost" && !pname.StartsWith("mrtcade"))
                            {
                                PostMessage(fg, 0x0010u, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
                                Thread.Sleep(250);
                                if (!fp.HasExited)
                                {
                                    try { Process.Start(new ProcessStartInfo("taskkill", "/T /F /PID " + fp.Id) { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                                }
                                killed = true;
                            }
                        }
                    }
                }
                catch { }
            }
            try
            {
                IntPtr hwnd = FindMrtcadeAppWindow();
                if (hwnd != IntPtr.Zero) FocusWindowReliably(hwnd);
            }
            catch { }
            return killed;
        }

        private static void ServeLocalStationMedia(NetworkStream stream, string filePath)
        {
            try
            {
                if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath))
                {
                    WriteResponse(stream, "404 Not Found", "text/plain", Encoding.UTF8.GetBytes("not found"));
                    return;
                }
                string ext = Path.GetExtension(filePath).ToLowerInvariant();
                string ct = null;
                if (ext == ".png") ct = "image/png";
                else if (ext == ".jpg" || ext == ".jpeg") ct = "image/jpeg";
                else if (ext == ".webp") ct = "image/webp";
                else if (ext == ".gif") ct = "image/gif";
                else if (ext == ".mp4") ct = "video/mp4";
                else if (ext == ".webm") ct = "video/webm";
                if (ct == null)
                {
                    WriteResponse(stream, "403 Forbidden", "text/plain", Encoding.UTF8.GetBytes("unsupported media type"));
                    return;
                }
                byte[] bytes = File.ReadAllBytes(filePath);
                WriteResponse(stream, "200 OK", ct, bytes);
            }
            catch
            {
                WriteResponse(stream, "500 Internal Server Error", "text/plain", Encoding.UTF8.GetBytes("media read error"));
            }
        }

        // =========================================================================
        // Discord Rich Presence (Native Local IPC Named Pipe — Zero External DLLs)
        // =========================================================================
        private const string DISCORD_APP_ID = "1581706896971145269";
        private static readonly object _rpcLock = new object();
        private static FileStream _rpcPipe = null;
        private static long _rpcSessionStart = 0;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern SafeFileHandle CreateFile(
            string lpFileName,
            uint dwDesiredAccess,
            uint dwShareMode,
            IntPtr lpSecurityAttributes,
            uint dwCreationDisposition,
            uint dwFlagsAndAttributes,
            IntPtr hTemplateFile
        );

        private static bool DiscordEnsureConnected()
        {
            if (_rpcPipe != null) return true;
            const uint GENERIC_READ = 0x80000000;
            const uint GENERIC_WRITE = 0x40000000;
            const uint OPEN_EXISTING = 3;

            for (int i = 0; i < 10; i++)
            {
                try
                {
                    string pipeName = @"\\.\pipe\discord-ipc-" + i;
                    SafeFileHandle handle = CreateFile(pipeName, GENERIC_READ | GENERIC_WRITE, 0, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
                    if (handle == null || handle.IsInvalid) continue;

                    FileStream fs = new FileStream(handle, FileAccess.ReadWrite, 4096, false);
                    string handshake = "{\"v\":1,\"client_id\":\"" + DISCORD_APP_ID + "\"}";
                    DiscordWriteFrame(fs, 0, handshake);
                    // Read handshake READY response
                    DiscordReadFrame(fs);
                    _rpcPipe = fs;
                    return true;
                }
                catch { }
            }
            return false;
        }

        private static void DiscordWriteFrame(Stream s, int opcode, string json)
        {
            byte[] payload = Encoding.UTF8.GetBytes(json);
            byte[] header = new byte[8];
            Buffer.BlockCopy(BitConverter.GetBytes(opcode), 0, header, 0, 4);
            Buffer.BlockCopy(BitConverter.GetBytes(payload.Length), 0, header, 4, 4);
            s.Write(header, 0, 8);
            s.Write(payload, 0, payload.Length);
            s.Flush();
        }

        private static void DiscordReadFrame(Stream s)
        {
            byte[] header = new byte[8];
            int got = 0;
            while (got < 8)
            {
                int n = s.Read(header, got, 8 - got);
                if (n <= 0) return;
                got += n;
            }
            int len = BitConverter.ToInt32(header, 4);
            if (len <= 0 || len > 131072) return;
            byte[] buf = new byte[len];
            int r = 0;
            while (r < len)
            {
                int n = s.Read(buf, r, len - r);
                if (n <= 0) break;
                r += n;
            }
        }

        private static void DiscordSetPresence(string details, string state, long startEpoch)
        {
            lock (_rpcLock)
            {
                try
                {
                    if (!DiscordEnsureConnected()) return;
                    long nowSec = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
                    if (_rpcSessionStart == 0) _rpcSessionStart = nowSec;
                    long ts = startEpoch > 0 ? startEpoch : _rpcSessionStart;

                    string safeDetails = string.IsNullOrEmpty(details) || details.Length < 2 ? "Browsing Library" : details;
                    string safeState = string.IsNullOrEmpty(state) || state.Length < 2 ? "mrtcade · Retro & Flash Netplay" : state;
                    if (safeDetails.Length > 120) safeDetails = safeDetails.Substring(0, 120);
                    if (safeState.Length > 120) safeState = safeState.Substring(0, 120);

                    int pid = Process.GetCurrentProcess().Id;
                    string nonce = DateTime.UtcNow.Ticks.ToString();
                    string payload = string.Format(
                        System.Globalization.CultureInfo.InvariantCulture,
                        "{{\"cmd\":\"SET_ACTIVITY\",\"args\":{{\"pid\":{0},\"activity\":{{\"details\":\"{1}\",\"state\":\"{2}\",\"timestamps\":{{\"start\":{3}}},\"buttons\":[{{\"label\":\"Download mrtcade\",\"url\":\"https://mrtcade.online\"}}]}}}},\"nonce\":\"{4}\"}}",
                        pid,
                        JsonEsc(safeDetails),
                        JsonEsc(safeState),
                        ts,
                        nonce
                    );
                    DiscordWriteFrame(_rpcPipe, 1, payload);
                    DiscordReadFrame(_rpcPipe);
                }
                catch
                {
                    DiscordDisconnectInternal();
                }
            }
        }

        private static void DiscordDisconnectInternal()
        {
            try
            {
                if (_rpcPipe != null)
                {
                    try { DiscordWriteFrame(_rpcPipe, 2, "{}"); } catch { }
                    try { _rpcPipe.Dispose(); } catch { }
                    _rpcPipe = null;
                }
            }
            catch { _rpcPipe = null; }
        }

        private static void DiscordDisconnect()
        {
            lock (_rpcLock)
            {
                DiscordDisconnectInternal();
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
