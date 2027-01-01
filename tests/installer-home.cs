using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

internal static class HomeSmoke {
    [STAThread]
    static int Main(string[] args) {
        if (args.Length == 0) return Setup.ExerciseHome();
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        if (args[0] != "bin/hivantoji.mjs") return 10;
        string cmd = String.Join(" ",args,1,args.Length-1);
        if (cmd == "space catalog") {
            if (!File.Exists("initial")) {
                File.WriteAllText("initial","");
                for (int i=0;i<300 && !File.Exists("release");i++) Thread.Sleep(25);
                Console.WriteLine("[]");
                File.WriteAllText("returned","");
                return 0;
            }
            const string old = "[\"aaaaaaaaaaaaaaaaaaaaaaaa\",\"Old\",\"C:\\\\Old\",\"folder\",\"active\"]";
            const string added = "[\"11111111-1111-4111-8111-111111111111\",\"Created\",\"C:\\\\Space\",\"free\",\"active\"]";
            Console.WriteLine("["+old+(File.Exists("created") ? ","+added : "")+"]");
            return 0;
        }
        if (cmd == "hub --open --app") {
            if (File.Exists("failure")) {
                Console.Error.WriteLine("Hivantoji · 模拟浏览器启动失败");
                return 1;
            }
            File.WriteAllText("opened","");
            Console.WriteLine("{\"browserRequested\":true}");
            return 0;
        }
        if (cmd == "space create") {
            File.WriteAllText("created","");
            Console.WriteLine("{\"id\":\"11111111-1111-4111-8111-111111111111\",\"browserRequested\":true}");
            return 0;
        }
        return 12;
    }
}

internal sealed partial class Setup {
    static async Task Until(Func<bool> ready, string label) {
        DateTime deadline = DateTime.UtcNow.AddSeconds(6);
        while (!ready()) {
            if (DateTime.UtcNow >= deadline) throw new Exception("Timed out waiting for "+label);
            await Task.Delay(20);
        }
    }
    static Button ButtonWithText(Control owner,string text) {
        foreach (Control c in owner.Controls) {
            if (c is Button && c.Text == text) return (Button)c;
            var child = ButtonWithText(c,text);
            if (child != null) return child;
        }
        return null;
    }
    public static int ExerciseHome() {
        App = Directory.GetCurrentDirectory();
        chinese = true;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        int code = 1;
        using (var window = new Setup(true)) {
            window.Opacity = 0;
            window.ShowInTaskbar = false;
            window.StartPosition = FormStartPosition.Manual;
            window.Location = new Point(-30000,-30000);
            window.Shown += async delegate {
                try {
                    var hub = ButtonWithText(window,"打开总控工作台");
                    var create = ButtonWithText(window,"新建空间");
                    if (hub == null || create == null) throw new Exception("Missing Home action");
                    await Until(()=>File.Exists("initial"),"initial refresh");
                    hub.PerformClick();
                    if (hub.Enabled || create.Enabled) throw new Exception("actions not locked during dispatch");
                    await Until(()=>File.Exists("opened") && window.refresh.Enabled,"hub action");
                    File.WriteAllText("release","");
                    await Until(()=>File.Exists("returned"),"old catalog completion");
                    await Task.Delay(150);
                    if (window.recent.Items.Count != 1 || !window.status.Text.Contains("总控"))
                        throw new Exception("old catalog overwrote Home");
                    create.PerformClick();
                    await Until(()=>File.Exists("created") && window.refresh.Enabled,"new workspace");
                    if (window.Selected == null || window.Selected[1] != "Created" || !window.open.Enabled)
                        throw new Exception("new workspace was not selected");
                    File.WriteAllText("failure","");
                    hub.PerformClick();
                    await Until(()=>window.refresh.Enabled,"failed request");
                    if (!window.status.Text.Contains("模拟浏览器启动失败") || !create.Enabled)
                        throw new Exception("missing CLI diagnostic or stuck action buttons");
                    code=0;
                } catch (Exception e) {
                    Console.Error.WriteLine(e+" "+window.status.Text);
                } finally {
                    window.Close();
                }
            };
            Application.Run(window);
        }
        return code;
    }
}
