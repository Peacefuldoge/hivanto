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

    static string HomeCommand(string args) {
        if (!File.Exists(Path.Combine(App,"bin","hivantoji.mjs")))
            throw new FileNotFoundException("bin/hivantoji.mjs","bin/hivantoji.mjs");
        return Run(Find("node.exe"),"bin/hivantoji.mjs " + args,App);
    }

    static string HomeError(Exception ex, string fallback) {
        var missing = ex as FileNotFoundException;
        if (missing != null && missing.FileName == "node.exe")
            return T("找不到 Node.js。请安装 22.16+，或设置 fnm 默认版本后重试。",
                     "Node.js not found. Install 22.16+ or set the fnm default, then retry.");
        if (missing != null && missing.FileName == "bin/hivantoji.mjs")
            return T("缺少 bin/hivantoji.mjs，请检查快捷方式指向的安装目录。",
                     "Missing bin/hivantoji.mjs. Check the shortcut's installation folder.");
        if (ex is TimeoutException) return T("操作超时，请刷新列表后重试。","Operation timed out. Refresh the list before retrying.");
        return ex is CommandError ? ex.Message : fallback;
    }

    static void LaunchHub() {
        try {
            HomeCommand("hub --open --app");
        } catch (Exception ex) {
            MessageBox.Show(
                HomeError(ex,T("无法打开总控工作台。请检查 Hivantoji 安装目录和 Node.js 环境。",
                  "Could not open Workspace. Check the Hivantoji installation and Node.js.")),
                T("Hivantoji · 总控工作台", "Hivantoji · Workspace"),
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            Environment.ExitCode = 1;
        }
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
    LinkLabel refresh;
    int commandGeneration;
    CheckBox showArchived;
    Label empty;
    void ProjectHome(bool preview) {
        Text = T("Hivantoji · 工作空间","Hivantoji · Workspaces");
        TitleRow(T("工作空间","Workspaces"));
        Line(T("从总控工作台查看所有项目和会话，也可以直接打开下方的空间。",
               "View all projects and conversations in the hub, or open a workspace below."),
             29,220,582,28,10,ink);
        var hub = ActionButton(T("打开总控工作台","Open Workspace"),32,256,576,true);
        hub.Font = new Font(Font, FontStyle.Bold);
        var create = ActionButton(T("新建空间","New workspace"),32,308,184,false);
        var folder = ActionButton(T("打开文件夹","Open folder"),228,308,184,false);
        var repo = ActionButton(T("导入 Git 仓库","Import Git repo"),424,308,184,false);
        if (!preview) {
            hub.Click += delegate { Execute("hub",null); };
            create.Click += delegate { Execute("create",null); };
            folder.Click += delegate { Pick(false); };
            repo.Click += delegate { Pick(true); };
        }
        var heading = Line(T("最近使用","Recent"),29,362,276,32,11,ink,true);
        refresh = new LinkLabel { Text=T("刷新","Refresh"), AutoSize=false, LinkColor=purple,
            TextAlign=ContentAlignment.MiddleRight, LinkBehavior=LinkBehavior.HoverUnderline };
        if (!preview) refresh.LinkClicked += delegate { Execute("list",null); };
        Controls.Add(refresh);
        showArchived = new CheckBox {Text=T("显示已归档","Show archived"), AutoSize=false, ForeColor=purple,
            TextAlign=ContentAlignment.MiddleLeft, CheckAlign=ContentAlignment.MiddleLeft };
        Controls.Add(showArchived);
        // Use native check box metrics after DPI scaling. Both labels share the
        // heading's centre line and the right edge follows the list below.
        Load += delegate {
            int gap = (16 * DeviceDpi + 48) / 96;
            int width = showArchived.GetPreferredSize(Size.Empty).Width;
            showArchived.Bounds = new Rectangle(recent.Right - width, heading.Top, width, heading.Height);
            refresh.Bounds = new Rectangle(showArchived.Left - gap * 6, heading.Top, gap * 5, heading.Height);
        };
        showArchived.CheckedChanged += delegate { ShowList(entries); };
        open = ActionButton(T("打开","Open"),502,592,106,true);
        rename = ActionButton(T("重命名","Rename"),32,592,92,false);
        archive = ActionButton(T("归档","Archive"),132,592,92,false);
        git = ActionButton(T("启用 Git","Enable Git"),232,592,122,false);
        remove = ActionButton(T("移除授权","Remove access"),362,592,132,false);
        recent = new ListView { Bounds = new Rectangle(32,402,576,141), BorderStyle = BorderStyle.None,
            BackColor = Color.FromArgb(249,247,254), ForeColor = ink, View = View.Details,
            MultiSelect = false, FullRowSelect = true, HideSelection = false,
            ShowItemToolTips = true, HeaderStyle = ColumnHeaderStyle.Nonclickable };
        recent.Columns.Add(T("空间名称","Workspace name"),194);
        recent.Columns.Add(T("空间类型","Workspace type"),140);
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
        empty = Line(T("新建空间或打开文件夹，开始第一次协作。","Create a workspace or open a folder to get started."),32,432,576,111,10,ink);
        empty.TextAlign = ContentAlignment.MiddleCenter;
        empty.BackColor = recent.BackColor;
        Controls.Add(recent);
        status = Line("",29,546,582,40,9,ink);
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
        rename.Enabled = open.Enabled = !busy && selected && !Archived;
        archive.Enabled = !busy && selected;
        archive.Text = Archived ? T("恢复","Restore") : T("归档","Archive");
        remove.Visible = selected && !IsFree;
        remove.Enabled = !busy && selected && !IsFree;
        bool showGit = selected && !Archived && (IsFree || Selected[3] == "folder");
        git.Visible = showGit;
        git.Enabled = !busy && showGit;
        remove.Left = showGit ? git.Right + (archive.Left - rename.Right) : git.Left;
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

    void ShowList(string[][] items,string preferred = null) {
        string key = preferred ?? (Selected == null ? null : Selected[0]);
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
                if (row[0] == key || String.Equals(row[2],key,StringComparison.OrdinalIgnoreCase)) next = recent.Items.Count;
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
        string json = HomeCommand("space outputs " + Guid.Parse(Selected[0]));
        var outputs = new JavaScriptSerializer().Deserialize<string[]>(json);
        if (outputs.Length == 0) return "";
        using (var dialog = new Form { Text = T("选择要导入的成果","Select project outputs"), Font = Font,
                StartPosition = FormStartPosition.CenterParent, ClientSize = new Size(620,370),
                BackColor = Color.White, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false }) {
            var choices = new CheckedListBox { CheckOnClick = true, HorizontalScrollbar = true,
                Bounds = new Rectangle(20,56,580,240), BorderStyle = BorderStyle.FixedSingle };
            var hint = new Label { Text = T("同名文件请只选一个版本。原始成果和历史都将保留。",
                "Choose one version per file. The original outputs and history will stay available."), Bounds = new Rectangle(18,14,584,36), TextAlign=ContentAlignment.MiddleLeft };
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
        catch (Exception ex) {
            status.Text = HomeError(ex,T("请检查重复文件名、文件大小及空间目录。","Check duplicate paths, file sizes and the workspace directory."));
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

    void SetHomeBusy(bool value) {
        busy = value;
        UseWaitCursor = value;
        foreach (Control control in Controls)
            if (control is Button) control.Enabled = !value;
        showArchived.Enabled = recent.Enabled = !value;
        Selection();
    }

    async void Execute(string action,string path,string options = "") {
        if (busy) return;
        if (path == null && action != "create" && action != "list" && action != "hub") {
            status.Text = T("请先选择空间。","Select a workspace first.");
            return;
        }
        if (action == "archive" && !Confirm(T("归档后将在最近使用中隐藏。文件、历史和已有授权都会保留。",
            "Hide from Recent? Files, history and access will be kept."),Selected[1])) return;
        if (action == "init-git" && !Confirm(T("在此目录初始化 Git？不会暂存或提交文件。",
            "Initialize Git here? No files will be staged or committed."),path)) return;
        if (action == "remove" && !Confirm(T("移除此首页授权？文件、运行中的任务和单独配置的目录授权会保留。",
            "Remove this home grant? Files, active sessions and separate directory grants are kept."),path)) return;
        // A slow catalog (e.g. many Git folders) must not swallow clicks on
        // Open Workspace or New workspace. Ignore an older refresh on return.
        int generation = ++commandGeneration;
        refresh.Enabled = false;
        bool listing = action == "list";
        if (!listing) SetHomeBusy(true);
        status.Text = listing ? T("正在刷新最近使用…","Refreshing recent workspaces…") :
            action == "hub" ? T("正在打开总控工作台…","Opening Workspace…") :
            action == "create" ? T("正在新建空间…","Creating a workspace…") : T("正在处理…","Working…");
        string preferred = null;
        string outcome = null;
        try {
            if (!listing) {
                string args;
                if (action == "hub") args = "hub --open --app";
                else if (action == "create") args = "space create";
                else if (action == "archive" || action == "restore" || action == "rename" || action == "open-space") {
                    if (!System.Text.RegularExpressions.Regex.IsMatch(Selected[0],@"^(?:[a-f0-9]{24}|[a-f0-9-]{36})$"))
                        throw new InvalidOperationException();
                    args = "space " + (action == "open-space" ? "open" : action) + " " + Selected[0] + options;
                }
                else if (action == "promote") args = "space promote " + Guid.Parse(Selected[0]) + " " + Quote(path) + options;
                else args = "project " + action + " " + Quote(path) + (action == "init-git" ? " --confirm" : "");
                string result = await Task.Run(() => HomeCommand(args));
                if (action == "create" || action == "open" || action == "import" || action == "promote") {
                    var data = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,object>>(result);
                    object identity;
                    if (data != null && data.TryGetValue(action == "create" ? "id" : "root",out identity))
                        preferred = identity as string;
                }
            }
            outcome = listing ? null : action == "hub" ? T("已请求打开总控工作台。","Requested Workspace.") :
                action == "create" ? T("已新建空间并请求浏览器打开。","Created a workspace and requested it in your browser.") :
                action == "promote" ? T("已创建并绑定新项目。","Project created and linked.") :
                action == "archive" || action == "restore" || action == "rename" ? T("已更新空间，文件保留。","Workspace updated. Files kept.") :
                action == "init-git" ?
                T("Git 已启用。请自行选择文件并创建首次提交。","Git initialized. Select files and make your first commit.") :
                action == "remove" ? T("已移除此首页授权。","Removed this home grant.") :
                T("已请求浏览器打开工作空间。","Requested the workspace in your browser.");
        } catch (Exception ex) {
            outcome = HomeError(ex,action == "promote" ? T("转换未完成。请检查目标路径、同名成果和 Git 配置。原文件保留。","Check destination, duplicate outputs and Git settings. Originals kept.") :
                action == "hub" ? T("未能打开总控工作台，请检查安装和浏览器设置。","Could not open Workspace. Check installation and browser settings.") :
                action == "create" ? T("未能打开新空间，请先检查最近使用列表。","Could not open the new workspace. Check Recent before retrying.") :
                action == "import" ? T("请选择已有提交的 Git 仓库根目录。","Choose a Git root with at least one commit.") :
                action == "init-git" ? T("请确认当前目录和上级目录没有已有仓库。","Check for an existing repository here or in a parent directory.") :
                T("请检查项目路径、安装目录和 Node.js 环境。","Check the project path, installation and Node.js."));
        } finally {
            if (!listing && !IsDisposed) SetHomeBusy(false);
        }
        if (IsDisposed || generation != commandGeneration) return;
        if (outcome != null) status.Text = outcome;
        // Creation can succeed before browser launch fails. Refresh either way
        // and keep the original action's diagnostic visible.
        try {
            string json = await Task.Run(() => HomeCommand("space catalog"));
            if (IsDisposed || generation != commandGeneration) return;
            ShowList(new JavaScriptSerializer().Deserialize<string[][]>(json),preferred);
            if (listing) status.Text = T("已刷新最近使用。","Recent workspaces refreshed.");
        } catch (Exception ex) {
            if (!IsDisposed && generation == commandGeneration)
                status.Text = listing ? HomeError(ex,T("刷新失败，请检查安装目录。","Refresh failed. Check your installation.")) :
                    outcome + T(" 列表刷新失败。"," List refresh failed.");
        } finally {
            if (!IsDisposed && generation == commandGeneration) refresh.Enabled = true;
        }
    }
}
