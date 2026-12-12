using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace TurboBublik;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new GameWindow(args));
    }
}

sealed class GameWindow : Form
{
    private readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(8,21,52), AllowExternalDrop = false };
    private readonly System.Windows.Forms.Timer inputTimer = new() { Interval = 12 };
    private readonly bool checking;
    private readonly string config;
    private const string Profile = "League";
    private const string StorageKey = "turboBublik.open.v6";
    private const string GameUrl = "https://turbo-bublik.invalid/";
    private readonly string checkPath = Path.Combine(AppContext.BaseDirectory, "check");
    private bool full;
    private uint? lastPacket;
    private int controller = -1;
    private long nextSearch;
    protected override bool ShowWithoutActivation => checking;

    public GameWindow(string[] args)
    {
        bool pair=args.Contains("--check-pair"), controls=args.Contains("--check-input"), stress=args.Contains("--stress");
        checking=pair || controls || stress || args.Contains("--check") || args.Contains("--check-full") || args.Contains("--check-pad");
        int.TryParse(args.FirstOrDefault(x=>x.StartsWith("--track="))?.Substring(8),out int id);
        config=JsonSerializer.Serialize(new { kind=controls?"controls":stress?"stress":"test",two=pair||controls,
            layout=args.Contains("--vertical")?"vertical":"horizontal",@short=args.Contains("--check")||args.Contains("--check-pad")||stress,
            padOnly=args.Contains("--check-pad"), track=Math.Clamp(id,0,10),stress,quality=args.Contains("--max")?2:args.Contains("--fast")?0:1 });
        Text = "Турбо Бублик 6.0";
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(8,21,52);
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Controls.Add(web);
        if (checking) {
            ShowInTaskbar = false;
            Opacity = 0;
            Directory.CreateDirectory(checkPath);
        }
        ToggleScreen();
        Shown += async (_,_) => await OpenGame();
        inputTimer.Tick += (_,_) => ReadController();
        FormClosing += (_,_) => { StopRumble(); inputTimer.Stop(); };
        FormClosed += (_,_) => { inputTimer.Dispose(); web.Dispose(); };
    }
    private void ToggleScreen()
    {
        var monitor = IsHandleCreated ? Screen.FromControl(this) : Screen.PrimaryScreen!;
        full = !full;
        WindowState = FormWindowState.Normal;
        FormBorderStyle = full ? FormBorderStyle.None : FormBorderStyle.Sizable;
        var r = monitor.WorkingArea;
        int w = Math.Min(1600, r.Width*4/5), h = Math.Min(w*9/16, r.Height*4/5);
        Bounds = full ? monitor.Bounds : new Rectangle(r.Left+(r.Width-w)/2, r.Top+(r.Height-h)/2, w, h);
    }
    private async Task OpenGame()
    {
        try {
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "BublikGames", checking ? Profile+"Test6" : Profile);
            string flags = "--autoplay-policy=no-user-gesture-required";
            if(checking) flags += " --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --mute-audio";
            var settings = new CoreWebView2EnvironmentOptions(flags);
            var env = await CoreWebView2Environment.CreateAsync(null,profile,settings);
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreDevToolsEnabled = checking;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.IsMuted = checking;
            core.NewWindowRequested += (_,e) => e.Handled = true;
            core.NavigationStarting += (_,e) => e.Cancel = e.Uri != GameUrl;
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_,e) => {
                if(e.Request.Uri != GameUrl){
                    e.Response = env.CreateWebResourceResponse(null,404,"Not found","");
                    return;
                }
                var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Race.html")!;
                e.Response = env.CreateWebResourceResponse(stream,200,"OK",
                    "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:");
            };
            if(checking) {
                using var input = Assembly.GetExecutingAssembly().GetManifestResourceStream("Bench.js")!;
                using var reader = new StreamReader(input);
                await core.AddScriptToExecuteOnDocumentCreatedAsync(reader.ReadToEnd()+"\nseedBench("+config+",'"+StorageKey+"');");
            }
            core.WebMessageReceived += (_,e) => {
                if(e.Source != GameUrl) return;
                string command;
                try { command=e.TryGetWebMessageAsString(); } catch(ArgumentException) { return; }
                if(command.StartsWith("rumble:") && !checking && ContainsFocus && controller>=0) {
                    var fields=command.Substring(7).Split(',');
                    if(fields.Length==3 && ushort.TryParse(fields[0],out var low) && ushort.TryParse(fields[1],out var high)
                            && int.TryParse(fields[2],out var length)){
                        var pulse=new Motors { Low=low, High=high };
                        XInputSetState(controller,ref pulse);
                        rumbleUntil=Environment.TickCount64+Math.Clamp(length,0,500);
                    }
                }
                switch(command) {
                    case "screen": BeginInvoke(ToggleScreen); break;
                    case "exit": BeginInvoke(Close); break;
                }
            };
            core.NavigationCompleted += async (_,e) => {
                if(checking) await TestGame(e.IsSuccess);
                else { web.Focus(); inputTimer.Start(); }
            };
            core.Navigate(GameUrl);
        } catch(Exception ex) {
            if(checking) File.WriteAllText(Path.Combine(checkPath,"error.txt"),ex.ToString());
            else MessageBox.Show(this,"Можно запустить TurboBublik.html в Edge.\n\n"+ex.Message,Text);
            Close();
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    struct State {
        public uint Packet;
        public ushort Buttons;
        public byte LeftTrigger, RightTrigger;
        public short LeftX, LeftY, RightX, RightY;
    }
    [DllImport("xinput1_4.dll")]
    static extern uint XInputGetState(int index, out State state);

    private long rumbleUntil;
    [StructLayout(LayoutKind.Sequential)]
    struct Motors { public ushort Low, High; }
    [DllImport("xinput1_4.dll")]
    static extern uint XInputSetState(int index,ref Motors motors);
    private void StopRumble() {
        if(rumbleUntil==0 || controller<0)return;
        var off=new Motors();
        XInputSetState(controller,ref off);
        rumbleUntil=0;
    }

    // Steam Link can present a virtual Xbox controller instead of a physical
    // DualSense. Send state transitions, leaving browser gamepads available.
    private void ReadController()
    {
        long now = Environment.TickCount64;
        if(!ContainsFocus || now>=rumbleUntil) StopRumble();
        if(!ContainsFocus){
            if(lastPacket.HasValue) ReleaseController();
            return;
        }
        if(controller < 0 && now < nextSearch) return;
        if(controller < 0){
            nextSearch = now + 760;
            for(int i=0;i<4;i++) if(XInputGetState(i,out _) == 0){controller=i;break;}
        }
        if(controller<0) return;
        if(XInputGetState(controller,out State state)!=0) {
            StopRumble();
            controller = -1;
            ReleaseController();
            return;
        }
        if(state.Packet==lastPacket) return;
        lastPacket=state.Packet;
        bool Key(int mask) => (state.Buttons & mask)!=0;
        bool[] keys = [Key(4096),Key(8192),Key(16384),Key(32768),Key(256),Key(512),state.LeftTrigger>100,state.RightTrigger>100,
                       Key(32),Key(16),Key(64),Key(128),Key(1),Key(2),Key(4),Key(8)];
        var msg = new { type="xinput",pad = new { index=controller,x=state.LeftX/32768.0,y=state.LeftY/-32768.0,spin=state.RightX/32768.0,gas=state.RightTrigger/256.0,brake=state.LeftTrigger/256.0,buttons=keys } };
        web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(msg));
    }
    private void ReleaseController()
    {
        lastPacket=null;
        web.CoreWebView2.PostWebMessageAsJson("{\"type\":\"xinput\",\"pad\":null}");
    }


    // The test runner sees the same origin and controllers as a normal game
    // but opens a separate WebView2 data folder with no access to live saves.
    private async Task TestGame(bool loaded)
    {
        try {
            if(!loaded)throw new InvalidOperationException("Document unavailable");
            var core=web.CoreWebView2;
            await core.ExecuteScriptAsync("benchmark("+config+").then(r=>window.report6=r).catch(e=>window.report6={error:e.stack||String(e)});void 0");
            for(int i=0;i<600;i++){
                await Task.Delay(500);
                if(await core.ExecuteScriptAsync("!!window.report6")!="true")continue;
                string state=await core.ExecuteScriptAsync("window.report6");
                File.WriteAllText(Path.Combine(checkPath,"result.json"),state);
                using var f=File.Create(Path.Combine(checkPath,"screen.jpg"));
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg,f);
                return;
            }
            throw new TimeoutException(await core.ExecuteScriptAsync("window.turboTelemetry?.()"));
        } catch(Exception ex) {
            File.WriteAllText(Path.Combine(checkPath,"error.txt"),ex.ToString());
        } finally { BeginInvoke(Close); }
    }
}

