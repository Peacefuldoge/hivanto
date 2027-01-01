// SPDX-License-Identifier: MPL-2.0
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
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
    TextBox filter;
    // The animation has no browser or network dependency at launch.
    sealed class StudioBanner : Control {
        readonly Timer timer = new Timer { Interval=100 };
        readonly System.Diagnostics.Stopwatch clock = new System.Diagnostics.Stopwatch();
        readonly Image frames;
        readonly Stream source;
        readonly Icon logo;
        readonly Font brand, note;
        public StudioBanner(Font basis,bool preview) {
            DoubleBuffered=true;
            AccessibleRole=AccessibleRole.StaticText;
            AccessibleName="Hivantoji "+ReleaseTag;
            source=Self.GetManifestResourceStream("companion.png");
            if(source!=null)frames=Image.FromStream(source);
            logo=new Icon(Self.GetManifestResourceStream("app.ico"),32,32);
            brand=new Font(basis.FontFamily,13f,FontStyle.Bold);
            note=new Font(basis.FontFamily,9.5f);
            if(!preview && frames!=null && SystemInformation.IsMenuAnimationEnabled && !SystemInformation.HighContrast){
                timer.Tick+=delegate { Invalidate(); };
                VisibleChanged+=delegate {
                    if(Visible){clock.Start();timer.Start();}
                    else {timer.Stop();clock.Stop();}
                };
                HandleCreated+=delegate { if(Visible){clock.Start();timer.Start();} };
            }
        }
        protected override void Dispose(bool disposing) {
            if(disposing){
                timer.Dispose();brand.Dispose();note.Dispose();logo.Dispose();
                if(frames!=null)frames.Dispose();
                if(source!=null)source.Dispose();
            }
            base.Dispose(disposing);
        }
        protected override void OnPaint(PaintEventArgs e) {
            var g=e.Graphics;
            bool contrast=SystemInformation.HighContrast;
            g.Clear(contrast?SystemColors.Window:Color.FromArgb(245,246,253));
            var scale=Width/232f;
            var dark=contrast?SystemColors.WindowText:Color.FromArgb(31,36,63);
            var muted=contrast?SystemColors.WindowText:Color.FromArgb(94,102,132);
            g.DrawIcon(logo,Rectangle.Round(new RectangleF(22*scale,31*scale,36*scale,36*scale)));
            var flags=TextFormatFlags.SingleLine|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPrefix;
            var version=ReleaseTag;
            #if LOCAL_PREVIEW
            version+=" dev";
            #endif
            TextRenderer.DrawText(g,"Hivantoji",brand,Rectangle.Round(new RectangleF(64*scale,22*scale,153*scale,32*scale)),dark,flags);
            TextRenderer.DrawText(g,version,note,Rectangle.Round(new RectangleF(65*scale,52*scale,154*scale,20*scale)),muted,flags);
            g.ScaleTransform(scale,Height/570f);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            using(var line=new Pen(Color.FromArgb(222,225,240))){
                g.DrawLine(line,231,0,231,570);
                g.DrawLine(line,20,338,212,338);
            }
            if(!contrast){
                using(var tint=new SolidBrush(Color.FromArgb(232,229,255)))g.FillEllipse(tint,-60,492,330,165);
                using(var mint=new SolidBrush(Color.FromArgb(213,242,240)))g.FillEllipse(mint,66,518,270,175);
            }
            if(frames!=null){
                float lift=(float)Math.Sin(clock.ElapsedMilliseconds*Math.PI/5000.0)*1.1f;
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.DrawImage(frames,new RectangleF(48,405+lift,136,119),new RectangleF(0,0,192,168),GraphicsUnit.Pixel);
            }
        }
    }

    void ProjectHome(bool preview) {
        Text = T("Hivantoji · 工作空间","Hivantoji · Workspaces");
        BackColor=SystemColors.Window;
        var rail=new StudioBanner(Font,preview){Bounds=new Rectangle(0,0,232,570)};
        Controls.Add(rail);
        var hub = ActionButton(T("打开总控工作台","Open Workspace"),18,104,196,true);
        hub.Height=48;
        hub.Font = new Font(Font, FontStyle.Bold);
        var create = ActionButton(T("新建空间","New workspace"),18,172,196,false);
        var folder = ActionButton(T("打开文件夹","Open folder"),18,226,196,false);
        var repo = ActionButton(T("导入 Git 仓库","Import Git repo"),18,280,196,false);
        ((StudioButton)hub).Symbol="spark";
        ((StudioButton)create).Symbol="plus";
        ((StudioButton)folder).Symbol="folder";
        ((StudioButton)repo).Symbol="repo";
        if (!preview) {
            hub.Click += delegate { Execute("hub",null); };
            create.Click += delegate { Execute("create",null); };
            folder.Click += delegate { Pick(false); };
            repo.Click += delegate { Pick(true); };
        }
        var heading = Line(T("最近使用","Recent"),257,23,220,40,15,ink,true);
        refresh = new LinkLabel { Text=T("刷新","Refresh"), AutoSize=false, LinkColor=purple,
            TextAlign=ContentAlignment.MiddleRight, LinkBehavior=LinkBehavior.HoverUnderline };
        if (!preview) refresh.LinkClicked += delegate { Execute("list",null); };
        Controls.Add(refresh);
        var location = new LinkLabel { Text=T("新空间位置","Save location"), LinkColor=purple,
            TextAlign=ContentAlignment.MiddleRight, LinkBehavior=LinkBehavior.HoverUnderline };
        Controls.Add(location);
        location.TextAlign=ContentAlignment.MiddleCenter;
        location.BackColor=SystemInformation.HighContrast?SystemColors.Window:Color.FromArgb(245,246,253);
        location.SetBounds(18,350,196,34);
        rail.BackColor=location.BackColor;
        rail.Controls.AddRange(new Control[]{hub,create,folder,repo,location});
        rail.SendToBack();
        var searchBox=new Panel {Bounds=new Rectangle(260,76,568,38),BackColor=SystemColors.Window};
        searchBox.Paint+=(sender,e)=>{
            var g=e.Graphics;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            float scale=searchBox.DeviceDpi/96f;
            g.ScaleTransform(scale,scale);
            using(var path=new GraphicsPath()){
                path.AddArc(1,1,16,16,180,90);path.AddArc(550,1,16,16,270,90);
                path.AddArc(550,20,16,16,0,90);path.AddArc(1,20,16,16,90,90);path.CloseFigure();
                using(var edge=new Pen(filter.Focused?purple:Color.FromArgb(207,212,228),1.2f))g.DrawPath(edge,path);
            }
            using(var pen=new Pen(Color.FromArgb(95,105,140),1.5f)){
                g.DrawEllipse(pen,14,11,12,12);g.DrawLine(pen,24,21,30,27);
            }
        };
        Controls.Add(searchBox);
        filter=new TextBox { Bounds=new Rectangle(42,9,442,23),BorderStyle=BorderStyle.None,
            AccessibleName=T("搜索名称或目录","Search by name or path") };
        searchBox.Controls.Add(filter);
        searchBox.Controls.Add(new Label{Text="Ctrl + F",Bounds=new Rectangle(489,5,68,27),TextAlign=ContentAlignment.MiddleCenter,ForeColor=Color.FromArgb(95,105,140),Font=new Font(Font.FontFamily,9f)});
        filter.GotFocus+=delegate{searchBox.Invalidate();};
        filter.LostFocus+=delegate{searchBox.Invalidate();};
        searchBox.Click+=delegate{filter.Focus();};
        filter.TextChanged+=delegate {ShowList(entries);};
        filter.KeyDown+=(sender,e)=>{
            if(e.KeyCode==Keys.Enter){e.SuppressKeyPress=true;open.PerformClick();}
            if(e.KeyCode==Keys.Escape){e.SuppressKeyPress=true;filter.Clear();}
        };
        KeyPreview=true;
        KeyDown+=(sender,e)=>{if(e.Control && e.KeyCode==Keys.F){e.SuppressKeyPress=true;filter.Focus();filter.SelectAll();}};
        if (!preview) location.LinkClicked += async delegate {
            if (!create.Enabled) return;
            try {
                var json=await Task.Run(()=>HomeCommand("space location"));
                var paths=new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,string>>(json);
                using(var picker=new FolderBrowserDialog { SelectedPath=paths["path"], ShowNewFolderButton=true,
                    Description=T("选择新自由空间的存放位置。已有空间保持原位置。当前：","Choose where to save new workspaces. Existing workspaces stay in place. Current: ")+paths["path"] }) {
                    if(picker.ShowDialog(this)==DialogResult.OK) Execute("location",picker.SelectedPath);
                }
            } catch(Exception ex) { status.Text=HomeError(ex,T("无法读取位置","Could not read location")); }
        };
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
        open = ActionButton(T("打开","Open"),731,507,97,true);
        rename = ActionButton(T("重命名","Rename"),260,507,84,false);
        archive = ActionButton(T("归档","Archive"),352,507,83,false);
        git = ActionButton(T("启用 Git","Enable Git"),443,507,114,false);
        remove = ActionButton(T("移除授权","Remove access"),565,507,126,false);
        recent = new ListView { Bounds = new Rectangle(260,124,568,324), BorderStyle = BorderStyle.None,
            BackColor = SystemColors.Window, ForeColor = ink, View = View.Details,
            MultiSelect = false, FullRowSelect = true, HideSelection = false,
            ShowItemToolTips = true, HeaderStyle = ColumnHeaderStyle.Nonclickable };
        recent.Columns.Add(T("空间名称","Workspace name"),178);
        recent.Columns.Add(T("空间类型","Workspace type"),125);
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
        recent.SmallImageList = new ImageList { ImageSize = new Size(1,46) };
        empty = Line(T("新建空间或打开文件夹，开始第一次协作。","Create a workspace or open a folder to get started."),260,167,568,264,10,ink);
        empty.TextAlign = ContentAlignment.MiddleCenter;
        empty.BackColor = recent.BackColor;
        if(!SystemInformation.HighContrast) {
            recent.OwnerDraw=true;
            recent.DrawColumnHeader += (sender,e) => {
                var r=e.Bounds;
                using(var fill=new SolidBrush(Color.FromArgb(245,246,251)))e.Graphics.FillRectangle(fill,r);
                r.Inflate(-8*recent.DeviceDpi/96,0);
                TextRenderer.DrawText(e.Graphics,e.Header.Text,recent.Font,r,Color.FromArgb(82,93,126),
                    TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.EndEllipsis);
            };
            recent.DrawSubItem += (sender,e) => {
                bool selected=e.Item.Selected;
                var r=e.Bounds;
                using(var fill=new SolidBrush(selected?Color.FromArgb(240,238,255):Color.White))e.Graphics.FillRectangle(fill,r);
                if(selected && e.ColumnIndex==0)using(var bar=new SolidBrush(purple))
                    e.Graphics.FillRectangle(bar,r.Left,r.Top,3*recent.DeviceDpi/96,r.Height);
                r.Inflate(-(e.ColumnIndex==2?5:8)*recent.DeviceDpi/96,0);
                if(e.ColumnIndex==1 && r.Width>10){
                    int pad=recent.DeviceDpi*5/96;
                    int h=recent.DeviceDpi*25/96;
                    var kind=((string[])e.Item.Tag)[3];
                    var color=kind=="free"?purple:kind=="git"?Color.FromArgb(16,115,108):Color.FromArgb(51,94,173);
                    var tag=new Rectangle(r.X,r.Y+(r.Height-h)/2,Math.Min(r.Width,TextRenderer.MeasureText(e.SubItem.Text,recent.Font).Width+pad*2),h);
                    using(var fill=new SolidBrush(Color.FromArgb(18,color)))e.Graphics.FillRectangle(fill,tag);
                    TextRenderer.DrawText(e.Graphics,e.SubItem.Text,recent.Font,tag,color,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.EndEllipsis);
                    return;
                }
                if(r.Width>0)TextRenderer.DrawText(e.Graphics,e.SubItem.Text,recent.Font,r,selected?purple:e.SubItem.ForeColor,
                    TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);
            };
        }
        Controls.Add(recent);
        status = Line("",258,453,572,48,9,ink);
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
                var query=filter.Text.Trim();
                if(query.Length>0 && row[1].IndexOf(query,StringComparison.OrdinalIgnoreCase)<0 &&
                   row[2].IndexOf(query,StringComparison.OrdinalIgnoreCase)<0)continue;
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
        empty.Text=filter.Text.Trim().Length==0 ? T("新建空间或打开文件夹，开始第一次协作。","Create a workspace or open a folder to get started.") : T("未找到匹配的空间","No matching workspaces");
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
            if (control is Button || control is StudioBanner) control.Enabled = !value;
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
                else if (action == "location") args = "space location " + Quote(path);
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
                action == "location" ? T("新空间位置已更新：","New workspace location: ") + path :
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
