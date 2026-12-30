// SPDX-License-Identifier: MPL-2.0
using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Hivanto Setup")]
[assembly: AssemblyProduct("Hivanto")]

internal sealed class Setup : Form {
    const string Source = "https://github.com/Peacefuldoge/hivanto.git";
    static readonly Assembly Self = typeof(Setup).Assembly;
    static readonly string ReleaseTag = "v" + Self.GetName().Version.ToString(3);
    static readonly string Home = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string App = Path.Combine(Home, "Hivanto", "app");
    static bool chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    static string T(string zh, string en) { return chinese ? zh : en; }

    readonly Color ink = Color.FromArgb(53, 35, 78), purple = Color.FromArgb(105, 68, 200);
    readonly Label status, project;
    readonly Button browse, install;
    string root;
    bool busy, done;

    Label Line(string text, int x, int y, int w, int h, float size, Color color, bool bold = false) {
        var label = new Label { Text = text, Bounds = new Rectangle(x,y,w,h), ForeColor = color,
            Font = new Font(Font.FontFamily, size, bold ? FontStyle.Bold : FontStyle.Regular),
            UseMnemonic = false, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true };
        Controls.Add(label);
        return label;
    }

    Button ActionButton(string text, int x, int y, int width, bool primary) {
        var button = new Button { Text = text, Bounds = new Rectangle(x,y,width,40),
            BackColor = primary ? purple : Color.FromArgb(239,232,255),
            ForeColor = primary ? Color.White : purple, FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand };
        button.FlatAppearance.BorderSize = 0;
        Controls.Add(button);
        return button;
    }

    Setup() {
        SuspendLayout();
        Text = T("安装 Hivanto", "Hivanto Setup") + "  ·  " + ReleaseTag;
        Icon = new Icon(Self.GetManifestResourceStream("app.ico"), 32, 32);
        Font = new Font(chinese ? "Microsoft YaHei UI" : "Segoe UI", 10f);
        BackColor = Color.White;
        ClientSize = new Size(640, 460);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96,96);
        AutoScaleMode = AutoScaleMode.Dpi;
        Controls.Add(new PictureBox { Image = Image.FromStream(Self.GetManifestResourceStream("hero.png")),
            SizeMode = PictureBoxSizeMode.StretchImage, Bounds = new Rectangle(0,0,640,170) });
        Line(T("选择可信的 Git 项目", "Choose a trusted Git project"), 30,189,480,36,15,ink,true);
        Line(ReleaseTag, 544,190,78,36,11,purple,true);
        Line(T("请选择已有提交的项目根目录。安装器将为检测到的 AI 客户端注册 Hivanto，\n并保留已有授权。需要联网、Git、Node.js 22.16+ 和 npm。",
               "Choose a repository root with a commit. Setup registers Hivanto with detected AI clients and keeps existing grants. Requires internet, Git, Node.js 22.16+ and npm."),
             31,230,580,55,10,ink);
        project = Line(T("尚未选择项目", "No project selected"), 32,299,450,40,10,ink);
        project.BackColor = Color.FromArgb(249,247,254);
        project.Padding = new Padding(10,0,8,0);
        browse = ActionButton(T("浏览…","Browse…"),492,299,116,false);
        browse.Click += delegate {
            using (var picker = new FolderBrowserDialog { Description = T("选择 Git 项目根目录", "Select a Git repository root"), ShowNewFolderButton = false }) {
                if (picker.ShowDialog(this) == DialogResult.OK) {
                    root = project.Text = picker.SelectedPath;
                    install.Enabled = true;
                    status.Text = T("准备安装到 ", "Install to ") + @"%LOCALAPPDATA%\Hivanto\app";
                }
            }
        };
        Controls.Add(new Panel { BackColor = Color.FromArgb(236,230,246), Bounds = new Rectangle(32,365,576,1) });
        status = Line(T("安装位置  ", "Install to ") + @"%LOCALAPPDATA%\Hivanto\app",31,377,425,62,9,ink);
        install = ActionButton(T("开始安装","Install"),468,387,140,true);
        install.EnabledChanged += delegate {
            install.BackColor = install.Enabled ? purple : Color.FromArgb(231,224,243);
        };
        install.Enabled = false;
        install.Click += Install;
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
        ResumeLayout();
    }

    static string Find(string file) {
        foreach (var entry in Environment.GetEnvironmentVariable("PATH").Split(';')) {
            var dir = entry.Trim().Trim('"');
            if (dir.Length < 3 || dir[1] != ':' || dir[2] != '\\') continue;
            var path = Path.Combine(dir,file);
            if (File.Exists(path)) return path;
        }
        throw new FileNotFoundException(file);
    }

    static string Run(string program, string args, string cwd) {
        var start = new ProcessStartInfo(program,args) { WorkingDirectory = cwd, UseShellExecute = false,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, CreateNoWindow = true };
        foreach (string key in new System.Collections.ArrayList(start.EnvironmentVariables.Keys))
            if (key.StartsWith("GIT_",StringComparison.OrdinalIgnoreCase)) start.EnvironmentVariables.Remove(key);
        start.EnvironmentVariables["GIT_TERMINAL_PROMPT"] = "0";
        start.EnvironmentVariables["GCM_INTERACTIVE"] = "never";
        using (var p = Process.Start(start)) {
            p.StandardInput.Close();
            p.BeginErrorReadLine();
            var result = p.StandardOutput.ReadToEndAsync();
            if (!p.WaitForExit(300000)) {
                p.Kill();
                throw new TimeoutException();
            }
            if (p.ExitCode != 0) throw new InvalidOperationException();
            return result.Result.Trim();
        }
    }

    static string Quote(string path) {
        return "\"" + path + (path.EndsWith("\\") ? "\\" : "") + "\"";
    }

    async void Install(object sender, EventArgs e) {
        if (done) { Close(); return; }
        busy = true;
        browse.Enabled = install.Enabled = false;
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
            error = T("请选择已有提交的 Git 项目根目录。", "Select a Git root with at least one commit.");
            await Task.Run(() => {
                Run(git, "rev-parse --verify HEAD^{commit}", root);
                if (Run(git, "rev-parse --show-prefix", root) != "") throw new InvalidOperationException();
            });
            status.Text = T("正在准备 Hivanto…", "Preparing Hivanto…");
            error = T("请检查 GitHub 连接和安装目录。已有安装须为官方 main 分支且没有本地改动。",
                      "Check GitHub connectivity and the install folder. Existing installs must use a clean official main branch.");
            await Task.Run(() => {
                if (!Directory.Exists(App)) {
                    Run(git, "clone --branch " + ReleaseTag + " -- " + Quote(Source) + " " + Quote(App), Home);
                    Run(git, "switch -c main", App);
                    Run(git, "branch --set-upstream-to=origin/main main", App);
                }
                if (!Directory.Exists(Path.Combine(App,".git")) || Run(git,"remote get-url origin",App) != Source ||
                    Run(git,"branch --show-current",App) != "main" || Run(git,"status --porcelain",App) != "")
                    throw new InvalidOperationException();
            });
            status.Text = T("正在安装依赖、注册客户端并运行诊断…", "Installing dependencies and registering clients…");
            error = T("安装未完成。请检查 npm 网络和已安装的 AI 客户端，在安装目录运行 setup 查看详情。",
                      "Check npm connectivity and installed AI clients. Run setup in the install folder for details.");
            await Task.Run(() => Run(node,"bin/hivanto.mjs setup --root " + Quote(root),App));
            done = true;
            status.Text = T("安装完成。请在任务结束后重启已连接的 AI 客户端。", "Setup complete. Restart connected clients when idle.");
            install.Text = T("完成","Finish");
        } catch (Exception) {
            status.Text = error;
        } finally {
            busy = false;
            UseWaitCursor = false;
            browse.Enabled = !done;
            install.Enabled = true;
        }
    }

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool preview = args.Length == 2 && args[0] == "--preview";
        if (preview) chinese = args[1] == "zh";
        using (var form = new Setup()) {
            if (!preview) { Application.Run(form); return; }
            form.Show();
            form.Refresh();
            using (var bitmap = new Bitmap(form.Width,form.Height)) {
                form.DrawToBitmap(bitmap,new Rectangle(Point.Empty,form.Size));
                bitmap.Save(chinese ? "preview-zh.png" : "preview-en.png",System.Drawing.Imaging.ImageFormat.Png);
            }
        }
    }
}
