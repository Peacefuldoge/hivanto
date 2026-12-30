// SPDX-License-Identifier: MPL-2.0
using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed partial class Setup {
    static void CreateLauncher() {
        string launcher = Path.Combine(Home,"Hivanto","Hivanto-" + ReleaseTag + ".exe");
        if (!String.Equals(Self.Location,launcher,StringComparison.OrdinalIgnoreCase))
            File.Copy(Self.Location,launcher,true);
        string menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Hivanto");
        Directory.CreateDirectory(menu);
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic shortcut = shell.CreateShortcut(Path.Combine(menu,"Hivanto.lnk"));
        shortcut.TargetPath = launcher;
        shortcut.Arguments = "--home";
        shortcut.WorkingDirectory = App;
        shortcut.IconLocation = launcher + ",0";
        shortcut.Save();
    }

    ListView recent;
    string SelectedPath {
        get { return recent.SelectedItems.Count == 0 ? null : (string)recent.SelectedItems[0].Tag; }
    }
    Button open, remove, git;
    Label empty;
    void ProjectHome(bool preview) {
        Text = T("Hivanto · 项目管理","Hivanto · Projects");
        Line(T("开始协作","Start collaborating"),30,186,500,36,15,ink,true);
        Line(ReleaseTag,544,186,78,36,11,purple,true);
        Line(T("新建空白空间即可讨论。打开本地项目时，请只授权可信的目录。",
               "Start a blank discussion or authorize a trusted local project."),
             31,224,580,28,10,ink);
        var create = ActionButton(T("新建协作空间","New workspace"),32,266,184,true);
        var folder = ActionButton(T("打开文件夹","Open folder"),228,266,184,false);
        var repo = ActionButton(T("导入 Git 仓库","Import Git repo"),424,266,184,false);
        create.Click += delegate { Execute("new",null); };
        folder.Click += delegate { Pick(false); };
        repo.Click += delegate { Pick(true); };
        Line(T("最近项目","Recent projects"),31,324,430,32,11,ink,true);
        open = ActionButton(T("打开","Open"),490,508,118,true);
        git = ActionButton(T("启用 Git","Enable Git"),32,508,132,false);
        remove = ActionButton(T("移除授权","Remove access"),176,508,154,false);
        recent = new ListView { Bounds = new Rectangle(32,365,576,100), BorderStyle = BorderStyle.None,
            BackColor = Color.FromArgb(249,247,254), ForeColor = ink, View = View.Details,
            MultiSelect = false, FullRowSelect = true, HideSelection = false,
            ShowItemToolTips = true, HeaderStyle = ColumnHeaderStyle.None };
        recent.Columns.Add("",165);
        recent.Columns.Add("",382);
        empty = Line(T("还没有最近项目","No recent projects yet"),32,365,576,100,10,ink);
        empty.TextAlign = ContentAlignment.MiddleCenter;
        empty.BackColor = recent.BackColor;
        Controls.Add(recent);
        status = Line("",31,468,580,36,9,ink);
        open.Click += delegate { Execute("reopen",SelectedPath); };
        recent.DoubleClick += delegate { if (SelectedPath != null) open.PerformClick(); };
        remove.Click += delegate { Execute("remove",SelectedPath); };
        git.Click += delegate { Execute("init-git",SelectedPath); };
        recent.SelectedIndexChanged += delegate { Selection(); };
        ShowList(new string[0]);
        if (!preview) Shown += delegate { Execute("list",null); };
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
    }

    void Selection() {
        open.Enabled = remove.Enabled = git.Enabled = SelectedPath != null;
    }

    void ShowList(string[] items) {
        recent.BeginUpdate();
        try {
            recent.Items.Clear();
            foreach (var path in items) {
                var item = new ListViewItem(new string[] { Path.GetFileName(path),path });
                item.Tag = item.ToolTipText = path;
                recent.Items.Add(item);
            }
        } finally { recent.EndUpdate(); }
        recent.Visible = items.Length > 0;
        empty.Visible = items.Length == 0;
        if (items.Length > 0) recent.Items[0].Selected = true;
        Selection();
    }

    bool Confirm(string text,string path) {
        return MessageBox.Show(this,text + "\n\n" + path,Text,MessageBoxButtons.YesNo,
            MessageBoxIcon.Question,MessageBoxDefaultButton.Button2) == DialogResult.Yes;
    }

    void Pick(bool repo) {
        using (var picker = new FolderBrowserDialog { ShowNewFolderButton = false,
            Description = repo ? T("选择已有提交的 Git 根目录","Select a repository root with a commit") :
                                 T("选择可信的项目文件夹","Select a trusted project folder") }) {
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            if (Confirm(T("允许已注册的 Hivanto 客户端访问此项目并打开协作空间？",
                          "Allow registered Hivanto clients to access this project and open its workspace?"),picker.SelectedPath))
                Execute(repo ? "import" : "open",picker.SelectedPath);
        }
    }

    async void Execute(string action,string path) {
        if (busy || (path == null && action != "new" && action != "list")) return;
        if (action == "init-git" && !Confirm(T("在此目录初始化 Git？不会暂存或提交文件。",
            "Initialize Git here? No files will be staged or committed."),path)) return;
        if (action == "remove" && !Confirm(T("移除此首页授权？文件、运行中的任务和单独配置的目录授权会保留。",
            "Remove this home grant? Files, active sessions and separate directory grants are kept."),path)) return;
        busy = true;
        UseWaitCursor = true;
        status.Text = T("正在处理…","Working…");
        try {
            var node = Find("node.exe");
            string prefix = "bin/hivanto.mjs project ";
            if (action != "list") {
                string args = prefix + action + (path == null ? "" : " " + Quote(path)) +
                    (action == "init-git" ? " --confirm" : "");
                await Task.Run(() => Run(node,args,App));
            }
            string json = await Task.Run(() => Run(node,prefix + "list",App));
            ShowList(new JavaScriptSerializer().Deserialize<string[]>(json));
            status.Text = action == "list" ? "" : action == "init-git" ?
                T("Git 已启用。请自行选择文件并创建首次提交。","Git initialized. Select files and make your first commit.") :
                action == "remove" ? T("已移除此首页授权。","Removed this home grant.") :
                T("已请求浏览器打开项目协作空间。","Requested the workspace in your browser.");
        } catch (Exception) {
            status.Text = action == "import" ? T("请选择已有提交的 Git 仓库根目录。","Choose a Git root with at least one commit.") :
                action == "init-git" ? T("请确认当前目录和上级目录没有已有仓库。","Check for an existing repository here or in a parent directory.") :
                T("请检查项目路径、安装目录和 Node.js 环境。","Check the project path, installation and Node.js.");
        } finally {
            busy = false;
            UseWaitCursor = false;
        }
    }
}
