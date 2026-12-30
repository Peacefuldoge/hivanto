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
    string[] Selected {
        get { return recent.SelectedItems.Count == 0 ? null : (string[])recent.SelectedItems[0].Tag; }
    }
    string SelectedPath { get { return Selected == null ? null : Selected[2]; } }
    bool IsFree { get { return Selected != null && Selected[3] != "project"; } }
    bool Archived { get { return Selected != null && Selected[3] == "archived"; } }
    Button open, remove, git;
    Label empty;
    void ProjectHome(bool preview) {
        Text = T("Hivanto · 空间与项目","Hivanto · Spaces and projects");
        Line(T("开始协作","Start collaborating"),30,186,500,36,15,ink,true);
        Line(ReleaseTag,544,186,78,36,11,purple,true);
        Line(T("自由空间可以保存讨论和文件。选择已有空间，可将成果转为新项目。",
               "Start in a free workspace or turn its outputs into a project."),
             31,224,580,28,10,ink);
        var create = ActionButton(T("新建自由空间","New free space"),32,266,184,true);
        var folder = ActionButton(T("打开文件夹","Open folder"),228,266,184,false);
        var repo = ActionButton(T("导入 Git 仓库","Import Git repo"),424,266,184,false);
        create.Click += delegate { Execute("create",null); };
        folder.Click += delegate { Pick(false); };
        repo.Click += delegate { Pick(true); };
        Line(T("自由空间与项目","Spaces and projects"),31,324,430,32,11,ink,true);
        open = ActionButton(T("打开","Open"),490,508,118,true);
        git = ActionButton(T("启用 Git","Enable Git"),32,508,132,false);
        remove = ActionButton(T("移除授权","Remove access"),176,508,154,false);
        recent = new ListView { Bounds = new Rectangle(32,365,576,100), BorderStyle = BorderStyle.None,
            BackColor = Color.FromArgb(249,247,254), ForeColor = ink, View = View.Details,
            MultiSelect = false, FullRowSelect = true, HideSelection = false,
            ShowItemToolTips = true, HeaderStyle = ColumnHeaderStyle.None };
        recent.Columns.Add("",165);
        recent.Columns.Add("",382);
        empty = Line(T("还没有空间或项目","No workspaces or projects yet"),32,365,576,100,10,ink);
        empty.TextAlign = ContentAlignment.MiddleCenter;
        empty.BackColor = recent.BackColor;
        Controls.Add(recent);
        status = Line("",31,468,580,36,9,ink);
        open.Click += delegate { Execute(IsFree ? "open-space" : "reopen", SelectedPath); };
        recent.DoubleClick += delegate { if (SelectedPath != null) open.PerformClick(); };
        remove.Click += delegate { Execute(IsFree ? (Archived ? "restore" : "archive") : "remove", SelectedPath); };
        git.Click += delegate { if (IsFree) Promote(); else Execute("init-git",SelectedPath); };
        recent.SelectedIndexChanged += delegate { Selection(); };
        ShowList(new string[0][]);
        if (!preview) Shown += delegate { Execute("list",null); };
        else Load += delegate {
            ShowList(new string[][] {
                new string[] { "demo",T("研究方案","Research plan"),T("演示数据 · 两轮讨论","Demo · Two rounds of discussion"),"free" },
                new string[] { "","ResearchHub",@"D:\Projects\ResearchHub","project" },
                new string[] { "demo",T("界面草图","UI sketches"),T("演示数据 · 已归档","Demo · Archived"),"archived" }
            });
        };
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
    }

    void Selection() {
        remove.Enabled = SelectedPath != null;
        open.Enabled = git.Enabled = SelectedPath != null && !Archived;
        remove.Text = !IsFree ? T("移除授权","Remove access") : Archived ? T("恢复空间","Restore") : T("归档空间","Archive");
        git.Text = IsFree ? T("转为项目","To project") : T("启用 Git","Enable Git");
    }

    void ShowList(string[][] items) {
        recent.BeginUpdate();
        try {
            recent.Items.Clear();
            foreach (var row in items) {
                string kind = row[3] == "project" ? T("项目","Project") : row[3] == "archived" ? T("归档","Archived") : T("自由","Free");
                var item = new ListViewItem(new string[] { kind+" · "+row[1],row[2] });
                item.Tag = row;
                item.ToolTipText = row[2];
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

    string PickOutputs() {
        string json = Run(Find("node.exe"),"bin/hivanto.mjs space outputs " + Guid.Parse(Selected[0]),App);
        var outputs = new JavaScriptSerializer().Deserialize<string[]>(json);
        if (outputs.Length == 0) return "";
        using (var dialog = new Form { Text = T("选择要导入的成果","Select project outputs"), Font = Font,
                StartPosition = FormStartPosition.CenterParent, ClientSize = new Size(620,370),
                BackColor = Color.White, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false }) {
            var choices = new CheckedListBox { CheckOnClick = true, HorizontalScrollbar = true,
                Bounds = new Rectangle(20,56,580,240), BorderStyle = BorderStyle.FixedSingle };
            var hint = new Label { Text = T("同名文件请只选一个版本。原始成果和历史都将保留。",
                "Choose one version per file. The original outputs and history will stay available."), Bounds = new Rectangle(20,18,580,32) };
            var next = new Button { Text = T("继续","Continue"), Bounds = new Rectangle(478,310,122,40), DialogResult = DialogResult.OK };
            var cancel = new Button { Text = T("取消","Cancel"), Bounds = new Rectangle(342,310,122,40), DialogResult = DialogResult.Cancel };
            foreach (string file in outputs) {
                string[] parts = file.Split(new char[] {'/'},3);
                choices.Items.Add(parts[2] + "    ·    " + parts[1].Substring(0,8));
            }
            dialog.Controls.AddRange(new Control[] { hint,choices,next,cancel });
            dialog.AcceptButton = next;
            dialog.CancelButton = cancel;
            if (dialog.ShowDialog(this) != DialogResult.OK) return null;
            var names = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var files = new System.Text.StringBuilder();
            foreach (int i in choices.CheckedIndices) {
                if (!names.Add(outputs[i].Split(new char[] {'/'},3)[2])) throw new InvalidOperationException();
                files.Append(" ").Append(Quote(outputs[i]));
            }
            return files.ToString();
        }
    }

    void Promote() {
        if (busy || !IsFree || Archived) return;
        string files;
        try { files = PickOutputs(); }
        catch {
            status.Text = T("请检查重复文件名、文件大小及空间目录。","Check duplicate paths, file sizes and the workspace directory.");
            return;
        }
        if (files == null) return;
        using (var picker = new SaveFileDialog { AddExtension = false, OverwritePrompt = false,
                Title = T("指定一个尚不存在的新项目目录","Choose a new project folder name"), FileName = "Hivanto-Project" }) {
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            string target = picker.FileName;
            if (!Confirm(T("将所选成果复制到新目录，授权该项目并绑定后续批次？",
                           "Copy the selected outputs, authorize and bind this new project?"),target)) return;
            bool init = Confirm(T("在新项目中启用 Git？选择否将保留普通文件夹。","Initialize Git? Choose No for a plain folder."),target);
            bool commit = init && files.Length > 0 && Confirm(T("将复制的成果加入 Git 并创建首次提交？需要已配置 Git 身份和至少一个成果。",
                                           "Stage the copied files and create the initial commit? Requires Git identity and at least one output."),target);
            Execute("promote",target,files+" --confirm"+(init?" --git":"")+(commit?" --commit":""));
        }
    }

    async void Execute(string action,string path,string options = "") {
        if (busy || (path == null && action != "create" && action != "list")) return;
        if (action == "init-git" && !Confirm(T("在此目录初始化 Git？不会暂存或提交文件。",
            "Initialize Git here? No files will be staged or committed."),path)) return;
        if (action == "remove" && !Confirm(T("移除此首页授权？文件、运行中的任务和单独配置的目录授权会保留。",
            "Remove this home grant? Files, active sessions and separate directory grants are kept."),path)) return;
        busy = true;
        UseWaitCursor = true;
        status.Text = T("正在处理…","Working…");
        try {
            var node = Find("node.exe");
            string prefix = "bin/hivanto.mjs ";
            if (action != "list") {
                string args;
                if (action == "create") args = "space create";
                else if (action == "archive" || action == "restore" || action == "open-space")
                    args = "space " + (action == "open-space" ? "open" : action) + " " + Guid.Parse(Selected[0]);
                else if (action == "promote") args = "space promote " + Guid.Parse(Selected[0]) + " " + Quote(path) + options;
                else args = "project " + action + " " + Quote(path) + (action == "init-git" ? " --confirm" : "");
                await Task.Run(() => Run(node,prefix + args,App));
            }
            string json = await Task.Run(() => Run(node,prefix + "space home",App));
            ShowList(new JavaScriptSerializer().Deserialize<string[][]>(json));
            status.Text = action == "list" ? "" : action == "promote" ? T("已创建并绑定新项目。","Project created and linked.") :
                action == "archive" || action == "restore" ? T("已更新空间，文件保留。","Workspace updated. Files kept.") :
                action == "init-git" ?
                T("Git 已启用。请自行选择文件并创建首次提交。","Git initialized. Select files and make your first commit.") :
                action == "remove" ? T("已移除此首页授权。","Removed this home grant.") :
                T("已请求浏览器打开项目协作空间。","Requested the workspace in your browser.");
        } catch (Exception) {
            status.Text = action == "promote" ? T("转换未完成。请检查目标路径、同名成果和 Git 配置。原文件保留。","Check destination, duplicate outputs and Git settings. Originals kept.") :
                action == "import" ? T("请选择已有提交的 Git 仓库根目录。","Choose a Git root with at least one commit.") :
                action == "init-git" ? T("请确认当前目录和上级目录没有已有仓库。","Check for an existing repository here or in a parent directory.") :
                T("请检查项目路径、安装目录和 Node.js 环境。","Check the project path, installation and Node.js.");
        } finally {
            busy = false;
            UseWaitCursor = false;
        }
    }
}
