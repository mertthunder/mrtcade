using System;
using System.Collections.Generic;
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
using Microsoft.Win32.SafeHandles;

[assembly: AssemblyTitle("mrtcade")]
[assembly: AssemblyDescription("mrtcade — Hibrit Retro & Tarayıcı Oyun İstasyonu")]
[assembly: AssemblyProduct("mrtcade")]
[assembly: AssemblyVersion("3.0.0.0")]
[assembly: AssemblyFileVersion("3.0.0.0")]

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

                if ((DateTime.UtcNow - bootTime).TotalSeconds > 15 &&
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
                string sizeFlag = startFull ? "--start-maximized" : "--window-size=1380,860";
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
        private static string _activeExtGameId = "";
        private static string _activeExtTitle = "";
        private static string _activeExtSystem = "";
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

        private static string ShowStaFolderDialog(string title)
        {
            string result = "";
            Exception err = null;
            Thread t = new Thread(() =>
            {
                try
                {
                    using (Form top = new Form { TopMost = true, ShowInTaskbar = false, Width = 1, Height = 1, StartPosition = FormStartPosition.CenterScreen })
                    using (FolderBrowserDialog dlg = new FolderBrowserDialog())
                    {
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
                    using (Form top = new Form { TopMost = true, ShowInTaskbar = false, Width = 1, Height = 1, StartPosition = FormStartPosition.CenterScreen })
                    using (OpenFileDialog dlg = new OpenFileDialog())
                    {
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

        private static void CollectFolderGames(string system, string rootDir, HashSet<string> exts, int depth, List<string> outJsonItems)
        {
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
                        if (dn == "images" || dn == "covers" || dn == "media" || dn == "videos" || dn == "boxart" || dn == "marquees") continue;
                        CollectFolderGames(system, subDirs[i], exts, depth + 1, outJsonItems);
                    }
                }
            }
            catch { }
        }

        private static void CollectSteamGames(List<string> outJsonItems)
        {
            string steamRoot = FindSteamInstallPath();
            if (string.IsNullOrEmpty(steamRoot)) return;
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
                        outJsonItems.Add(BuildStationGameJson("steam_" + appId, gName, "pc", "steam://rungameid/" + appId, sz, cover, appId));
                    }
                }
                catch { }
            }
        }

        private static string BuildStationGameJson(string id, string title, string system, string filePath, long size, string coverPath, string steamAppId)
        {
            return string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "{{\"id\":\"{0}\",\"title\":\"{1}\",\"system\":\"{2}\",\"path\":\"{3}\",\"size\":{4},\"coverPath\":\"{5}\",\"steamAppId\":\"{6}\"}}",
                JsonEsc(id),
                JsonEsc(title),
                JsonEsc(system),
                JsonEsc(filePath),
                size,
                JsonEsc(coverPath),
                JsonEsc(steamAppId)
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

            try
            {
                Process proc = null;
                if (!string.IsNullOrEmpty(steamAppId) || rom.StartsWith("steam://", StringComparison.OrdinalIgnoreCase))
                {
                    string uri = !string.IsNullOrEmpty(steamAppId) ? "steam://rungameid/" + steamAppId : rom;
                    Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                    return "{\"ok\":true,\"detached\":true}";
                }
                else if (string.IsNullOrEmpty(exe) && !string.IsNullOrEmpty(rom) && File.Exists(rom))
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
                        return "{\"ok\":false,\"error\":\"Emulator executable not found. Configure its path in Settings -> Station.\"}";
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

        private static bool KillActiveExternalProcess()
        {
            lock (_stationLock)
            {
                try
                {
                    if (_activeExtProc != null && !_activeExtProc.HasExited)
                    {
                        _activeExtProc.Kill();
                        return true;
                    }
                }
                catch { }
                return false;
            }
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
