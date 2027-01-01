// SPDX-License-Identifier: MPL-2.0
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Hivantoji Setup")]
[assembly: AssemblyProduct("Hivantoji")]

internal sealed partial class Setup : Form {
    const string Source = "https://github.com/Peacefuldoge/hivantoji.git";
    static readonly Assembly Self = typeof(Setup).Assembly;
    static readonly string ReleaseTag = "v" + Self.GetName().Version.ToString(3);
    static readonly string Home = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static string App = Path.Combine(Home, "Hivantoji", "app");
    static bool chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    static string T(string zh, string en) { return chinese ? zh : en; }

    readonly Color ink = Color.FromArgb(27, 33, 56), purple = Color.FromArgb(93, 72, 201);
    Label status;
    Button install;
    CheckBox desktopShortcut;
    bool busy, done;

    Label Line(string text, int x, int y, int w, int h, float size, Color color, bool bold = false) {
        var label = new Label { Text = text, Bounds = new Rectangle(x,y,w,h), ForeColor = color,
            Font = new Font(Font.FontFamily, size, bold ? FontStyle.Bold : FontStyle.Regular),
            UseMnemonic = false, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true };
        Controls.Add(label);
        return label;
    }

    // Labels have a small GDI text inset. Keep their visible edges on the
    // same 32 px inset as the buttons, with the version against the right edge.
    void TitleRow(string title) {
        Line(title,29,184,454,36,15,ink,true);
        #if LOCAL_PREVIEW
        Line(ReleaseTag+" dev",484,184,127,36,10,purple,true)
        #else
        Line(ReleaseTag,484,184,127,36,10,purple,true)
        #endif
        .TextAlign = ContentAlignment.MiddleRight;
    }

    // Keep native keyboard, focus, access keys and accessible names. Paint
    // only the button surface, in device pixels at the current display scale.
    sealed class StudioButton : Button {
        readonly bool primary;
        readonly Timer motion = new Timer { Interval=16 };
        float hover, target;
        bool pressed;
        public string Symbol;
        void DrawLabel(Graphics g) {
            var flags=TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.NoPrefix;
            if(String.IsNullOrEmpty(Symbol)) {
                TextRenderer.DrawText(g,Text,Font,ClientRectangle,ForeColor,flags);
                return;
            }
            int size=18*DeviceDpi/96, gap=8*DeviceDpi/96;
            int label=TextRenderer.MeasureText(g,Text,Font,Size.Empty,flags).Width;
            if(label+gap+size+8>Width){TextRenderer.DrawText(g,Text,Font,ClientRectangle,ForeColor,flags);return;}
            int x=(Width-label-gap-size)/2;
            TextRenderer.DrawText(g,Text,Font,new Rectangle(x+gap+size,0,label,Height),ForeColor,flags);
            var saved=g.Save();
            g.TranslateTransform(x,(Height-size)/2);
            g.ScaleTransform(size/20f,size/20f);
            using(var pen=new Pen(ForeColor,1.65f)){
                pen.StartCap=pen.EndCap=LineCap.Round;
                pen.LineJoin=LineJoin.Round;
                if(Symbol=="plus"){g.DrawLine(pen,10,3,10,17);g.DrawLine(pen,3,10,17,10);}
                if(Symbol=="folder")g.DrawPolygon(pen,new[]{new Point(2,4),new Point(8,4),new Point(10,6),new Point(18,6),new Point(18,16),new Point(2,16)});
                if(Symbol=="repo"){
                    g.DrawLine(pen,5,6,5,14);g.DrawBezier(pen,5,14,5,9,15,13,15,6);
                    g.DrawEllipse(pen,3,2,4,4);g.DrawEllipse(pen,3,14,4,4);g.DrawEllipse(pen,13,2,4,4);
                }
                if(Symbol=="spark"){
                    g.DrawPolygon(pen,new[]{new Point(8,3),new Point(10,9),new Point(16,11),new Point(10,13),new Point(8,19),new Point(6,13),new Point(1,11),new Point(6,9)});
                    g.DrawLine(pen,16,1,16,6);g.DrawLine(pen,13.5f,3.5f,18.5f,3.5f);
                }
            }
            g.Restore(saved);
        }
        public StudioButton(bool accent) {
            primary=accent;
            DoubleBuffered=true;
            motion.Tick += delegate {
                hover += (target-hover)*.32f;
                if(Math.Abs(hover-target)<.025f) { hover=target; motion.Stop(); }
                Invalidate();
            };
        }
        protected override void Dispose(bool disposing) {
            if(disposing)motion.Dispose();
            base.Dispose(disposing);
        }
        void Animate(float value) {
            target=value;
            if(SystemInformation.IsMenuAnimationEnabled && !SystemInformation.HighContrast) motion.Start();
            else {hover=value;Invalidate();}
        }
        protected override void OnMouseEnter(EventArgs e) {base.OnMouseEnter(e); Animate(1);}
        protected override void OnMouseLeave(EventArgs e) {base.OnMouseLeave(e); pressed=false; Animate(0);}
        protected override void OnMouseDown(MouseEventArgs e) {base.OnMouseDown(e);pressed=true;Invalidate();}
        protected override void OnMouseUp(MouseEventArgs e) {base.OnMouseUp(e);pressed=false;Invalidate();}
        protected override void OnPaint(PaintEventArgs e) {
            if(SystemInformation.HighContrast||Width<18||Height<18){base.OnPaint(e);return;}
            var g=e.Graphics;
            g.Clear(Parent==null ? Color.White : Parent.BackColor);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            var r=new Rectangle(1,1,Width-3,Height-3);
            int d=Math.Min(r.Width,Math.Min(r.Height,20*DeviceDpi/96));
            using(var path=new GraphicsPath()) {
                path.AddArc(r.Left,r.Top,d,d,180,90);path.AddArc(r.Right-d,r.Top,d,d,270,90);
                path.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);path.AddArc(r.Left,r.Bottom-d,d,d,90,90);
                path.CloseFigure();
                var left=!Enabled?Color.FromArgb(244,245,249):primary?Color.FromArgb(85,77,204):Color.White;
                var right=!Enabled?left:primary?Color.FromArgb(117,78,217):Color.White;
                using(var brush=new LinearGradientBrush(r,left,right,12f))g.FillPath(brush,path);
                if(!primary)using(var border=new Pen(Color.FromArgb(217,221,235)))g.DrawPath(border,path);
                if(Enabled){
                    using(var tint=new SolidBrush(Color.FromArgb(pressed?42:(int)(hover*26),primary?Color.White:Color.MediumSlateBlue)))
                        g.FillPath(tint,path);
                }
                if(Focused&&ShowFocusCues)using(var outline=new Pen(primary?Color.MidnightBlue:ForeColor,2))g.DrawPath(outline,path);
            }
            DrawLabel(g);
        }
    }

    Button ActionButton(string text, int x, int y, int width, bool primary) {
        var button = new StudioButton(primary) { Text = text, Bounds = new Rectangle(x,y,width,40),
            BackColor = primary ? purple : Color.FromArgb(239,232,255),
            ForeColor = primary ? Color.White : ink, FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand,
            UseMnemonic = false, TextAlign = ContentAlignment.MiddleCenter, Padding = Padding.Empty };
        button.FlatAppearance.BorderSize = 0;
        button.EnabledChanged += delegate {
            button.BackColor = button.Enabled ? (primary ? purple : Color.FromArgb(239,232,255)) : Color.FromArgb(243,241,247);
            button.ForeColor = button.Enabled ? (primary ? Color.White : purple) : Color.FromArgb(105,97,120);
        };
        Controls.Add(button);
        return button;
    }

    Setup(bool home = false, bool preview = false) {
        SuspendLayout();
        Text = T("安装 Hivantoji", "Hivantoji Setup") + "  ·  " + ReleaseTag;
        Icon = new Icon(Self.GetManifestResourceStream("app.ico"), 32, 32);
        Font = new Font(chinese ? "Microsoft YaHei UI" : "Segoe UI", 10f);
        BackColor = Color.White;
        ClientSize = home ? new Size(856,570) : new Size(640,406);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96,96);
        AutoScaleMode = AutoScaleMode.Dpi;
        if (!home) Controls.Add(new PictureBox { Image = Image.FromStream(Self.GetManifestResourceStream("hero.png")),
            SizeMode = PictureBoxSizeMode.StretchImage, Bounds = new Rectangle(0,0,640,170) });
        if (home) {
            ProjectHome(preview);
            ResumeLayout();
            return;
        }
        TitleRow(T("安装 Hivantoji", "Install Hivantoji"));
        Line(T("在同一个工作台管理项目和对话，跟踪任务进度并查看交付成果。\n安装前请准备好 Git、Node.js 22.16+ 和 npm，并保持联网。",
               "Manage projects, conversations and deliveries in one place.\nInstall Git, Node.js 22.16+ and npm first, and stay online."),
             29,222,582,50,10,ink);
        Controls.Add(new Panel { BackColor = Color.FromArgb(236,230,246), Bounds = new Rectangle(32,286,576,1) });
        status = Line(T("安装位置  ", "Install to ") + @"%LOCALAPPDATA%\Hivantoji\app",29,294,582,44,10,ink);
        desktopShortcut = new CheckBox {
            Text = T("创建桌面快捷方式","Create a desktop shortcut"), Checked = false,
            AutoSize = false, ForeColor = ink, Bounds = new Rectangle(32,342,420,40),
            CheckAlign = ContentAlignment.MiddleLeft, TextAlign = ContentAlignment.MiddleLeft
        };
        Controls.Add(desktopShortcut);
        install = ActionButton(T("一键安装","Install"),468,342,140,true);
        install.Font = new Font(Font, FontStyle.Bold);
        if (!preview) {
            AcceptButton = install;
            install.Click += Install;
        }
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
        ResumeLayout();
    }

    static string Find(string file) {
        var dirs = new System.Collections.Generic.List<string>((Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'));
        if (file == "node.exe" || file == "npm.cmd") {
            // Explorer shortcuts do not run the shell profile that activates fnm.
            // Use its stable default alias, never a temporary multishell directory.
            var fnm = Environment.GetEnvironmentVariable("FNM_DIR");
            if (!String.IsNullOrEmpty(fnm)) dirs.Add(Path.Combine(fnm,"aliases","default"));
            dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"fnm","aliases","default"));
            dirs.Add(Path.Combine(Home,"fnm","aliases","default"));
            dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs"));
        }
        foreach (var entry in dirs) {
            var dir = Environment.ExpandEnvironmentVariables(entry.Trim().Trim('"'));
            if (dir.Length < 3 || dir[1] != ':' || (dir[2] != '\\' && dir[2] != '/')) continue;
            var path = Path.Combine(dir,file);
            if (File.Exists(path)) return path;
        }
        throw new FileNotFoundException(file,file);
    }

    sealed class CommandError : Exception {
        public CommandError(string message) : base(message) {}
    }

    static string Run(string program, string args, string cwd) {
        var start = new ProcessStartInfo(program,args) { WorkingDirectory = cwd, UseShellExecute = false,
            StandardOutputEncoding = System.Text.Encoding.UTF8, StandardErrorEncoding = System.Text.Encoding.UTF8,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, CreateNoWindow = true };
        if (String.Equals(Path.GetFileName(program),"node.exe",StringComparison.OrdinalIgnoreCase))
            start.EnvironmentVariables["PATH"] = Path.GetDirectoryName(program) + ";" + start.EnvironmentVariables["PATH"];
        foreach (string key in new System.Collections.ArrayList(start.EnvironmentVariables.Keys))
            if (key.StartsWith("GIT_",StringComparison.OrdinalIgnoreCase)) start.EnvironmentVariables.Remove(key);
        start.EnvironmentVariables["GIT_TERMINAL_PROMPT"] = "0";
        start.EnvironmentVariables["GCM_INTERACTIVE"] = "never";
        using (var p = Process.Start(start)) {
            p.StandardInput.Close();
            var errors = p.StandardError.ReadToEndAsync();
            var result = p.StandardOutput.ReadToEndAsync();
            if (!p.WaitForExit(300000)) {
                p.Kill();
                throw new TimeoutException();
            }
            if (p.ExitCode != 0) {
                // Only the CLI's public diagnostic belongs in Home. Never display
                // raw child output, private browser URLs or credential material.
                const string prefix = "Hivantoji · ";
                foreach (var line in errors.Result.Split('\n')) {
                    if (!line.StartsWith(prefix,StringComparison.Ordinal)) continue;
                    string reason = line.Substring(prefix.Length).Trim();
                    if (reason.Length > 0 && reason.Length <= 160 &&
                        !System.Text.RegularExpressions.Regex.IsMatch(reason,@"(?i)https?:|127\.0\.0\.1|localhost|bearer|token|password|secret|api[-_ ]?key|[a-z0-9_-]{24,}"))
                        throw new CommandError(reason);
                }
                throw new CommandError(T("命令未完成，退出码 ","Command failed with exit code ") + p.ExitCode);
            }
            return result.Result.Trim();
        }
    }

    static string Quote(string path) {
        return "\"" + path + (path.EndsWith("\\") ? "\\" : "") + "\"";
    }

    async void Install(object sender, EventArgs e) {
        if (done) { Hide(); using (var home = new Setup(true)) home.ShowDialog(); Close(); return; }
        busy = true;
        install.Enabled = false;
        desktopShortcut.Enabled = false;
        UseWaitCursor = true;
        string error = T("请检查 Git、Node.js 22.16+ 和 npm 是否在 PATH 中。", "Check Git, Node.js 22.16+ and npm on PATH.");
        try {
            status.Text = T("正在检查环境…", "Checking requirements…");
            var git = Find("git.exe");
            var node = Find("node.exe");
            Find("npm.cmd");
            await Task.Run(() => {
                Run(git, "--version", Home);
                Run(node, "-e \"const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22||m===22&&n>=16?0:1)\"", Home);
            });
            status.Text = T("正在准备 Hivantoji…", "Preparing Hivantoji…");
            error = T("请检查 GitHub 连接和安装目录。已有安装须为官方 main 分支且没有本地改动。",
                      "Check GitHub connectivity and the install folder. Existing installs must use a clean official main branch.");
            await Task.Run(() => {
                if (!Directory.Exists(App)) {
                    Run(git, "clone --branch " + ReleaseTag + " -- " + Quote(Source) + " " + Quote(App), Home);
                    // The release branch and tag may share a name. Pin the installer to the tag.
                    Run(git, "switch -c main refs/tags/" + ReleaseTag, App);
                    Run(git, "branch --set-upstream-to=origin/main main", App);
                }
                if (!Directory.Exists(Path.Combine(App,".git")) || Run(git,"remote get-url origin",App) != Source ||
                    Run(git,"branch --show-current",App) != "main" || Run(git,"status --porcelain",App) != "")
                    throw new InvalidOperationException();
            });
            if (await Task.Run(() => Run(node,"bin/hivantoji.mjs --version",App)) != ReleaseTag.Substring(1)) {
                status.Text = T("正在检查已有安装…", "Checking existing installation…");
                error = T("更新未完成。请在任务结束后退出工作台和客户端，再重试。", "Close idle workspaces and clients before retrying the update.");
                await Task.Run(() => Run(node,"bin/hivantoji.mjs update",App));
            }
            status.Text = T("正在安装依赖、注册客户端并运行诊断…", "Installing dependencies and registering clients…");
            error = T("安装未完成。请检查 npm 网络和已安装的 AI 客户端，在安装目录运行 setup 查看详情。",
                      "Check npm connectivity and installed AI clients. Run setup in the install folder for details.");
            string result = await Task.Run(() => Run(node,"bin/hivantoji.mjs setup",App));
            error = T("已安装，但创建开始菜单快捷方式失败。请检查写入权限。", "Installed, but the Start menu shortcut could not be created. Check folder permissions.");
            bool shortcutReady = CreateLauncher(desktopShortcut.Checked);
            done = true;
            desktopShortcut.Visible = false;
            if (desktopShortcut.Checked) {
                Line(shortcutReady ? T("已创建桌面快捷方式。","Desktop shortcut created.") :
                    T("桌面快捷方式未创建，请检查同名文件或写入权限。",
                      "Check for a conflicting desktop shortcut or missing write access."),
                    29,342,423,40,9,shortcutReady ? purple : ink);
            }
            status.Text = result.Contains("HIVANTOJI_NO_CLIENTS")
                ? T("已安装。未发现客户端，安装客户端后请再次运行安装器。", "Installed. No client detected. Install a client and run setup again.")
                : T("安装完成。请在空闲时重启已注册的客户端。", "Installed. Restart registered clients when idle.");
            install.Text = T("打开首页","Open home");
        } catch (Exception) {
            status.Text = error;
        } finally {
            busy = false;
            UseWaitCursor = false;
            install.Enabled = true;
            desktopShortcut.Enabled = !done;
        }
    }

    // Show both local previews without invoking setup, opening projects or writing grants.
    static void PreviewWindows() {
        using (var setup = new Setup(false,true))
        using (var home = new Setup(true,true)) {
            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            int width = setup.Width + home.Width + 16;
            int start = area.Left + Math.Max(0,(area.Width - width)/2);
            int remaining = 2;
            foreach (var window in new[] { setup, home }) {
                window.Text += T(" · 预览"," · Preview");
                foreach (Control control in window.Controls)
                    if (control is Button || control is LinkLabel) control.Enabled = false;
                window.StartPosition = FormStartPosition.Manual;
                window.FormClosed += delegate { if (--remaining == 0) Application.ExitThread(); };
            }
            setup.Location = new Point(start,area.Top + Math.Max(0,(area.Height - setup.Height)/2));
            home.Location = new Point(Math.Max(start,Math.Min(start + setup.Width + 16,area.Right - home.Width)),
                area.Top + Math.Max(0,(area.Height - home.Height)/2));
            home.Show();
            setup.Show();
            Application.Run();
        }
    }

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        #if LOCAL_PREVIEW
        if (args.Length == 0) args = new string[] {"--local-home"};
        Environment.SetEnvironmentVariable("HIVANTOJI_PREVIEW",ReleaseTag);
        #endif
        if (args.Length == 2 && args[0] == "--preview-ui") {
            chinese = args[1] == "zh";
            PreviewWindows();
            return;
        }
        if (args.Length == 1 && (args[0] == "--hub" || args[0] == "--workspace")) {
            LaunchHub();
            return;
        }
        bool preview = args.Length == 2 && (args[0] == "--preview" || args[0] == "--preview-home");
        bool home = (args.Length == 1 && args[0] == "--home") || (preview && args[0] == "--preview-home");
        if (args.Length == 1 && args[0] == "--local-home") {
            App = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Self.Location), ".."));
            if (!File.Exists(Path.Combine(App, "bin", "hivantoji.mjs"))) {
                MessageBox.Show(T("请从 Hivantoji 源码目录的 dist 文件夹启动。","Run from the dist folder in your Hivantoji checkout."));
                return;
            }
            home = true;
        }
        if (preview) chinese = args[1] == "zh";
        using (var form = new Setup(home,preview)) {
            if (!preview) { Application.Run(form); return; }
            form.Show();
            form.Refresh();
            using (var bitmap = new Bitmap(form.Width,form.Height)) {
                form.DrawToBitmap(bitmap,new Rectangle(Point.Empty,form.Size));
                bitmap.Save((home ? "home-" : "preview-") + (chinese ? "zh.png" : "en.png"),System.Drawing.Imaging.ImageFormat.Png);
            }
        }
    }
}
