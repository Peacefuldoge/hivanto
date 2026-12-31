// SPDX-License-Identifier: MPL-2.0
using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed partial class Setup {
    static bool CreateLauncher(bool includeDesktop) {
        string launcher = Path.Combine(Home,"Hivantoji","Hivantoji-" + ReleaseTag + ".exe");
        if (!String.Equals(Self.Location,launcher,StringComparison.OrdinalIgnoreCase))
            File.Copy(Self.Location,launcher,true);
        string menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Hivantoji");
        return CreateShortcuts(launcher,menu,includeDesktop ?
            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) : null);
    }

    static bool CreateShortcuts(string launcher,string menu,string desktop) {
        Directory.CreateDirectory(menu);
        SaveShortcut(launcher,Path.Combine(menu,"Hivantoji.lnk"),false);
        if (desktop == null) return true;
        // An optional shortcut must not prevent opening the installed home.
        try {
            if (!Directory.Exists(desktop)) return false;
            SaveShortcut(launcher,Path.Combine(desktop,"Hivantoji.lnk"),true);
            return true;
        } catch (Exception) { return false; }
    }

    static void SaveShortcut(string launcher,string path,bool protectExisting) {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic shortcut = shell.CreateShortcut(path);
        if (protectExisting && File.Exists(path)) {
            string prior = shortcut.TargetPath;
            if (shortcut.Arguments != "--home" ||
                !String.Equals(Path.GetDirectoryName(prior),Path.GetDirectoryName(launcher),StringComparison.OrdinalIgnoreCase) ||
                !System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(prior),@"^Hivantoji-v[0-9]+\.[0-9]+\.[0-9]+\.exe$"))
                throw new IOException("A different desktop shortcut already exists.");
        }
        shortcut.TargetPath = launcher;
        shortcut.Arguments = "--home";
        shortcut.WorkingDirectory = App;
        shortcut.IconLocation = launcher + ",0";
        shortcut.Save();
    }

    ListView recent;
    string[][] entries = new string[0][];
    string[] Selected {
        get { return recent.SelectedItems.Count == 0 ? null : (string[])recent.SelectedItems[0].Tag; }
    }
    string SelectedPath { get { return Selected == null ? null : Selected[2]; } }
    bool IsFree { get { return Selected != null && Selected[3] == "free"; } }
    bool Archived { get { return Selected != null && Selected[4] == "archived"; } }
    Button open, remove, git, rename, archive;
    CheckBox showArchived;
    Label empty;
    void ProjectHome(bool preview) {
        Text = T("Hivantoji · 工作空间","Hivantoji · Workspaces");
        Line(T("工作空间","Workspaces"),30,184,500,36,15,ink,true);
        Line(ReleaseTag,544,184,78,36,11,purple,true);
        Line(T("在空间中管理对话、文件和交付成果。也可以直接打开已有项目。",
               "Organize conversations, files and deliveries, or open an existing project."),
             31,220,580,28,10,ink);
        var create = ActionButton(T("新建空间","New workspace"),32,260,184,true);
        var folder = ActionButton(T("打开文件夹","Open folder"),228,260,184,false);
        var repo = ActionButton(T("导入 Git 仓库","Import Git repo"),424,260,184,false);
        if (!preview) {
            create.Click += delegate { Execute("create",null); };
            folder.Click += delegate { Pick(false); };
            repo.Click += delegate { Pick(true); };
        }
        Line(T("最近使用","Recent"),31,314,285,32,11,ink,true);
        var refresh = new LinkLabel { Text=T("刷新","Refresh"), AutoSize=true, LinkColor=purple,
            LinkBehavior=LinkBehavior.HoverUnderline, Location=new Point(chinese?418:376,322) };
        if (!preview) refresh.LinkClicked += delegate { Execute("list",null); };
        Controls.Add(refresh);
        showArchived = new CheckBox {Text=T("显示已归档","Show archived"), AutoSize=true, ForeColor=purple,
            Location=new Point(chinese?491:462,321) };
        Controls.Add(showArchived);
        showArchived.CheckedChanged += delegate { ShowList(entries); };
        open = ActionButton(T("打开","Open"),502,544,106,true);
        rename = ActionButton(T("重命名","Rename"),32,544,92,false);
        archive = ActionButton(T("归档","Archive"),132,544,92,false);
        git = ActionButton(T("启用 Git","Enable Git"),232,544,122,false);
        remove = ActionButton(T("移除授权","Remove access"),362,544,132,false);
        recent = new ListView { Bounds = new Rectangle(32,354,576,141), BorderStyle = BorderStyle.None,
            BackColor = Color.FromArgb(249,247,254), ForeColor = ink, View = View.Details,
            MultiSelect = false, FullRowSelect = true, HideSelection = false,
            ShowItemToolTips = true, HeaderStyle = ColumnHeaderStyle.Nonclickable };
        recent.Columns.Add(T("空间名称","Workspace name"),210);
        recent.Columns.Add(T("空间类型","Workspace type"),143);
        recent.Columns.Add(T("位置","Location"),-2);
        // Wait for native scrollbar layout to finish before sizing the final column.
        recent.ClientSizeChanged += delegate {
            if (recent.IsHandleCreated) recent.BeginInvoke(new MethodInvoker(FitLocationColumn));
        };
        recent.ColumnWidthChanged += (s,e) => {
            if (e.ColumnIndex < 2) FitLocationColumn();
            else RefreshLocations();
        };
        // Increase row height without rescaling the labels.
        recent.SmallImageList = new ImageList { ImageSize = new Size(1,27) };
        empty = Line(T("新建空间或打开文件夹，开始第一次协作。","Create a workspace or open a folder to get started."),32,384,576,111,10,ink);
        empty.TextAlign = ContentAlignment.MiddleCenter;
        empty.BackColor = recent.BackColor;
        Controls.Add(recent);
        status = Line("",31,498,580,40,9,ink);
        if (!preview) {
            open.Click += delegate { Execute("open-space",SelectedPath); };
            recent.DoubleClick += delegate { if (SelectedPath != null) open.PerformClick(); };
            rename.Click += delegate { RenameSpace(); };
            archive.Click += delegate { Execute(Archived ? "restore" : "archive",SelectedPath); };
            remove.Click += delegate { Execute("remove",SelectedPath); };
            git.Click += delegate { if (IsFree) Promote(); else Execute("init-git",SelectedPath); };
        }
        recent.SelectedIndexChanged += delegate { Selection(); };
        ShowList(entries);
        if (!preview) Shown += delegate { Execute("list",null); };
        else Load += delegate {
            ShowList(new string[][] {
                new string[] { "demo",T("研究方案","Research plan"),"","free","active" },
                new string[] { "demo",T("实验数据分析","Experiment analysis"),@"D:\Data\Experiment","folder","active" },
                new string[] { "demo","ResearchHub",@"D:\Projects\Neuroscience\Experiment-2026\ResearchHub","git","active" },
                new string[] { "demo",T("界面草图","UI sketches"),"","free","active" }
            });
        };
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
    }

    void Selection() {
        bool selected = Selected != null;
        rename.Enabled = open.Enabled = selected && !Archived;
        archive.Enabled = selected;
        archive.Text = Archived ? T("恢复","Restore") : T("归档","Archive");
        remove.Visible = selected && !IsFree;
        git.Visible = selected && !Archived && (IsFree || Selected[3] == "folder");
        git.Enabled = git.Visible;
        git.Text = IsFree ? T("转为项目","To project") : T("启用 Git","Enable Git");
    }

    void FitLocationColumn() {
        // The last column fills the client area left by the other columns and any scrollbar.
        if (!recent.IsHandleCreated || recent.ClientSize.Width == 0) return;
        var columns = recent.Columns;
        int remaining = Math.Max(1,recent.ClientSize.Width - columns[0].Width - columns[1].Width);
        if (columns[2].Width != remaining) columns[2].Width = remaining;
        else RefreshLocations();
    }

    bool FitsLocation(string text, int width) {
        const TextFormatFlags flags = TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix;
        return TextRenderer.MeasureText(text,recent.Font,Size.Empty,flags).Width <= width;
    }

    string LocationText(string path, int width) {
        if (FitsLocation(path,width)) return path;
        string root = Path.GetPathRoot(path);
        if (String.IsNullOrEmpty(root)) return path;
        var parts = path.Substring(root.Length).Split(new char[] { '\\','/' },StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2) return path;
        string leaf = parts[parts.Length - 1];
        if (parts.Length > 2) {
            string both = Path.Combine(root,parts[0],"…",leaf);
            if (FitsLocation(both,width)) return both;
        }
        string last = Path.Combine(root,"…",leaf);
        // If even the leaf is too long, let the native control end-truncate the original.
        return FitsLocation(last,width) ? last : path;
    }

    void RefreshLocations() {
        // The native details view reserves six logical pixels on either side.
        int width = recent.Columns[2].Width - (12 * recent.DeviceDpi + 95) / 96;
        foreach (ListViewItem item in recent.Items) {
            var row = (string[])item.Tag;
            if (row[4] == "archived" || row[3] == "free" || row[3] == "unborn") continue;
            string text = LocationText(row[2],width);
            if (item.SubItems[2].Text != text) item.SubItems[2].Text = text;
        }
    }

    void ShowList(string[][] items) {
        string key = Selected == null ? null : Selected[0];
        entries = items;
        recent.BeginUpdate();
        int next = 0;
        try {
            recent.Items.Clear();
            foreach (var row in entries) {
                bool archived = row[4] == "archived";
                if (!showArchived.Checked && archived) continue;
                string kind = row[3] == "free" ? T("自由空间","Free workspace") :
                    row[3] == "folder" ? T("文件夹","Folder") : T("Git 项目","Git project");
                string location = row[3] == "free" ? T("由 Hivantoji 管理","Managed by Hivantoji") : row[2];
                if (row[3] == "unborn") location = T("等待首次提交","No commits yet");
                var item = new ListViewItem(new string[] { row[1],kind,archived ? T("已归档","Archived") : location });
                item.Tag = row;
                item.ToolTipText = row[2];
                item.UseItemStyleForSubItems = false;
                item.SubItems[1].ForeColor = purple;
                item.SubItems[2].ForeColor = Color.FromArgb(96,90,118);
                if (row[0] == key) next = recent.Items.Count;
                recent.Items.Add(item);
            }
        } finally { recent.EndUpdate(); }
        FitLocationColumn();
        empty.Visible = recent.Items.Count == 0;
        if (recent.Items.Count > 0) {
            recent.Items[next].Selected = true;
            recent.Items[next].EnsureVisible();
        }
        Selection();
    }

    void RenameSpace() {
        if (busy || Selected == null || Archived) return;
        using (var dialog = new Form {Text=T("重命名空间","Rename workspace"), Font=Font,
                StartPosition=FormStartPosition.CenterParent, ClientSize=new Size(404,124),
                BackColor=Color.White, FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, MinimizeBox=false}) {
            var input = new TextBox { Text=Selected[1], MaxLength=80, Bounds=new Rectangle(20,18,364,28) };
            var ok = new Button { Text=T("保存","Save"), Bounds=new Rectangle(274,66,110,38), DialogResult=DialogResult.OK };
            var cancel = new Button { Text=T("取消","Cancel"), Bounds=new Rectangle(154,66,110,38), DialogResult=DialogResult.Cancel };
            dialog.Controls.AddRange(new Control[]{input,ok,cancel});
            dialog.AcceptButton=ok;
            dialog.CancelButton=cancel;
            if (dialog.ShowDialog(this)!=DialogResult.OK) return;
            string name=input.Text.Trim();
            if(name.Length==0 || name.Contains("\"") || name.EndsWith("\\")){
                status.Text=T("请填写名称，避免双引号和末尾反斜杠。","Enter a name without double quotes or trailing backslashes.");
                return;
            }
            Execute("rename",SelectedPath," -- "+Quote(name));
        }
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
            if (Confirm(T("允许已注册的 Hivantoji 客户端访问此项目并打开协作空间？",
                          "Allow registered Hivantoji clients to access this project and open its workspace?"),picker.SelectedPath))
                Execute(repo ? "import" : "open",picker.SelectedPath);
        }
    }

    string PickOutputs() {
        string json = Run(Find("node.exe"),"bin/hivantoji.mjs space outputs " + Guid.Parse(Selected[0]),App);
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
                Title = T("指定一个尚不存在的新项目目录","Choose a new project folder name"), FileName = "Hivantoji-Project" }) {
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
        if (action == "archive" && !Confirm(T("归档后将在最近使用中隐藏。文件、历史和已有授权都会保留。",
            "Hide from Recent? Files, history and access will be kept."),Selected[1])) return;
        if (action == "init-git" && !Confirm(T("在此目录初始化 Git？不会暂存或提交文件。",
            "Initialize Git here? No files will be staged or committed."),path)) return;
        if (action == "remove" && !Confirm(T("移除此首页授权？文件、运行中的任务和单独配置的目录授权会保留。",
            "Remove this home grant? Files, active sessions and separate directory grants are kept."),path)) return;
        busy = true;
        UseWaitCursor = true;
        status.Text = T("正在处理…","Working…");
        try {
            var node = Find("node.exe");
            string prefix = "bin/hivantoji.mjs ";
            if (action != "list") {
                string args;
                if (action == "create") args = "space create";
                else if (action == "archive" || action == "restore" || action == "rename" || action == "open-space") {
                    if (!System.Text.RegularExpressions.Regex.IsMatch(Selected[0],@"^(?:[a-f0-9]{24}|[a-f0-9-]{36})$"))
                        throw new InvalidOperationException();
                    args = "space " + (action == "open-space" ? "open" : action) + " " + Selected[0] + options;
                }
                else if (action == "promote") args = "space promote " + Guid.Parse(Selected[0]) + " " + Quote(path) + options;
                else args = "project " + action + " " + Quote(path) + (action == "init-git" ? " --confirm" : "");
                await Task.Run(() => Run(node,prefix + args,App));
            }
            string json = await Task.Run(() => Run(node,prefix + "space catalog",App));
            ShowList(new JavaScriptSerializer().Deserialize<string[][]>(json));
            status.Text = action == "list" ? "" : action == "promote" ? T("已创建并绑定新项目。","Project created and linked.") :
                action == "archive" || action == "restore" || action == "rename" ? T("已更新空间，文件保留。","Workspace updated. Files kept.") :
                action == "init-git" ?
                T("Git 已启用。请自行选择文件并创建首次提交。","Git initialized. Select files and make your first commit.") :
                action == "remove" ? T("已移除此首页授权。","Removed this home grant.") :
                T("已请求浏览器打开工作空间。","Requested the workspace in your browser.");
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
