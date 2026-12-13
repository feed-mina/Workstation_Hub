using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using MinaDesk;

class DesktopSmoke {
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr handle,uint command);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int msg,IntPtr w,IntPtr l);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    static string data, result, shots;static Hub hub;
    static readonly List<string> passed=new List<string>();
    static void Check(bool b,string name){if(!b)throw new Exception(name);passed.Add(name);Report();}
    static void Report(){File.WriteAllLines(result,passed.ToArray());}
    static async Task Wait(Func<bool> pred,string name,int seconds=32){var watch=Stopwatch.StartNew();while(!pred()){if(watch.Elapsed.TotalSeconds>seconds)throw new TimeoutException(name+" · "+String.Join(" / ",hub.Windows.Select(p=>p.Key+":"+String.Join(",",p.Value.Controls.OfType<Label>().Select(l=>l.Text)))));await Task.Delay(100);}}
    static async Task<DeskWindow> Pick(string key){
        var previous=hub.Windows.Values.FirstOrDefault();
        hub.PanelItems[key].PerformClick();
        await Wait(()=>hub.Windows.ContainsKey(key)&&hub.Windows[key].Ready,key+" selected from tray",50);
        var window=hub.Windows[key];
        Check(hub.Windows.Count==1&&window.Visible&&window.ShowInTaskbar&&window.MinimizeBox&&window.MaximizeBox&&GetWindow(window.Handle,4)==IntPtr.Zero,key+" is the only taskbar panel");
        Check(hub.PanelItems.Where(pair=>pair.Value.Checked).Select(pair=>pair.Key).SequenceEqual(new[]{key}),key+" is the only checked tray entry");
        if(previous!=null&&previous.Key!=key)Check(previous.IsDisposed,"previous panel disposed on switch to "+key);
        return window;
    }
    static async Task<string> Js(string key,string script){
        DeskWindow window;
        if(!hub.Windows.TryGetValue(key,out window))window=await Pick(key);
        return await window.Browser.CoreWebView2.ExecuteScriptAsync(script);
    }
    static async Task Dom(string key,string test,string name,int seconds=8){var clock=Stopwatch.StartNew();while(await Js(key,test)!="true"){if(clock.Elapsed.TotalSeconds>seconds)throw new Exception(name+" · "+await Js(key,"document.body.innerText.slice(0,190)"));await Task.Delay(100);}Check(true,name);}
    static async Task Capture(string key,string name){var window=await Pick(key);using(var s=File.Create(Path.Combine(shots,name+".png")))await window.Browser.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,s);}
    static async Task<Rectangle> CheckWindow(string key){
        var window=await Pick(key);
        var area=Screen.FromControl(window).WorkingArea;
        var start=window.Bounds;
        int dx=start.Right+10<=area.Right ? 10 : -10;
        int dy=start.Bottom+8<=area.Bottom ? 8 : -8;
        window.Bounds=Settings.Fit(new Rectangle(start.X+dx,start.Y+dy,start.Width-5,start.Height-3));
        await Task.Delay(450);
        var moved=window.Bounds;
        Check(moved.Location!=start.Location,key+" moved independently");
        SendMessage(window.Handle,0x112,(IntPtr)0xF020,IntPtr.Zero);
        await Wait(()=>IsIconic(window.Handle),key+" minimize");
        Check(hub.PanelItems[key].Checked,key+" minimize keeps tray selection");
        if(key=="pc"){
            string before=await Js(key,"chartHistory.at(-1).time");
            await Task.Delay(1800);
            Check(before==await Js(key,"chartHistory.at(-1).time"),"sampling paused while minimized");
        }
        SendMessage(window.Handle,0x112,(IntPtr)0xF120,IntPtr.Zero);
        await Wait(()=>!IsIconic(window.Handle)&&window.Bounds==moved,key+" native restore");
        return moved;
    }
    static async Task CheckTray(){
        Check(hub.Windows.Count==0&&hub.Tray.Visible&&hub.Tray.Icon!=null,"starts in the tray with legacy enabled flags");
        Check(hub.PanelItems.Count==6&&!hub.PanelItems.Values.Any(item=>item.Checked),"tray offers six panels and starts with none selected");
        var macro=await Pick("macro");
        Check(macro.Text.EndsWith(" · Mini Workstation Hub"),"macro pad keeps the hub name");
        Check(macro.Bounds==Settings.Fit(new Rectangle(30,30,480,400)),"legacy saved bounds survive the upgrade");
        foreach(var key in Hub.Keys.Skip(1))await Pick(key);
        var selected=hub.Windows["widgets"];
        Check(await Pick("widgets")==selected,"selecting the active entry keeps the same panel");
        selected.Close();await Wait(()=>hub.Windows.Count==0,"close via X");
        Check(selected.IsDisposed&&hub.Tray.Visible&&!hub.PanelItems.Values.Any(item=>item.Checked),"X leaves the tray available with no open panel");
        await Pick("macro");
    }
    static async Task Run(){
        await Dom("macro","['work_start','work_end','volume_mute','skills'].every(id=>!!document.querySelector('#keys [data-key='+id+']'))","existing macro keys and skill entry");
        await Dom("macro","document.getElementById('developer-show').hidden","desktop panel selection is available in the tray");
        await Dom("pc","/^\\d+%$/.test(document.getElementById('cpu').innerText)&&document.querySelectorAll('#plot path').length===2","real CPU/RAM chart");
        await Dom("pc","document.querySelectorAll('.pc-sensors dd').length===4&&document.getElementById('cpu-temperature').textContent!=='—'","hardware panel shows driver or sensor availability",15);
        await Dom("dev","document.querySelectorAll('#dev-tabs button').length===5&&document.querySelectorAll('.dev-card').length===32&&!document.querySelector('.dev-card').disabled","five developer tabs and 32 initial Codex cards");
        await Js("dev","document.querySelector('[data-card=codex-model-comparison]').click()");
        await Dom("dev","document.querySelector('#model-dialog').open&&document.querySelectorAll('#model-comparison select').length===2&&document.querySelector('#model-comparison').innerText.includes('기본 콘텍스트')","model comparison shows two selectable models");
        await Js("dev","document.getElementById('model-close').click()");
        await Dom("widgets","document.querySelectorAll('#widget-dock button').length===9&&!!document.querySelector('#calendar-days [aria-current=date]')","clock, calendar and nine shortcuts");
        await Js("widgets","document.getElementById('calendar-next').click()");
        await Dom("widgets","!document.querySelector('#calendar-days [aria-current=date]')","calendar can navigate to next month");
        await Js("dev","document.getElementById('dev-tab-1').click();document.querySelector('[data-card=gh-code]').click()");
        await Dom("dev","document.getElementById('dev-result-summary').textContent.includes('GitHub 저장소가 연결된 프로젝트')","GitHub requires a repository instead of showing sample data");
        await Js("dev","document.getElementById('dev-tab-0').click();document.querySelector('[data-card=model]').click();document.querySelector('#dev-dialog-content select').value='GPT-6.2 Sol';document.querySelector('#dev-dialog-actions button').click()");
        await Dom("dev","document.getElementById('dev-context-line').textContent.includes('GPT-6.2 Sol')","model preference saved");
        await Dom("dev","!document.getElementById('dev-layout')&&!document.getElementById('dev-windows')&&!!document.getElementById('tt-wash')","developer screen has no multi-window controls and retains its theme");
        await Dom("widgets","!!document.getElementById('tt-wash')&&getComputedStyle(document.documentElement).getPropertyValue('--tt-tint').trim().length>0","time theme reaches independent windows");
        await Dom("pc","!document.getElementById('time-context').hidden&&document.querySelector('#time-context-period use').getAttribute('href').startsWith('time-theme-icons.svg#')&&!!document.getElementById('time-context-period').getAttribute('aria-label')","the time-of-day indicator uses a labeled SVG");
        Check(hub.Windows["pc"].Text=="PC 성능","PC performance has a native title");
        var moved=new Dictionary<string,Rectangle>();
        foreach(var key in Hub.Keys)moved[key]=await CheckWindow(key);
        await Js("dev","document.getElementById('dev-tab-2').click();document.querySelector('[data-card=tool-focus]').click()");
        await Dom("macro","document.querySelector('[data-key=focus]').getAttribute('aria-pressed')==='true'","developer tool and macro share focus state");
        await Dom("log","document.getElementById('history').textContent.includes('집중 표시')","event reaches log window");
        await Js("home","document.getElementById('open-room').click()");
        await Dom("home","document.querySelector('#room-stage canvas')!==null","native WebView 3D scene",15);
        await Dom("home","['room-window','room-dryer','room-camera','lamp-card','ac-card'].every(id=>document.querySelector('#room-dialog #'+id))","five devices share the 3D window");
        await Js("home","document.querySelector('#room-controls [data-home=lamp]').click();document.getElementById('close-room').click()");
        await Dom("home","document.querySelector('#studio-controls #brightness').value==='0'&&!document.querySelector('#room-stage canvas')","3D toggle and cleanup");
        await Dom("macro","!document.querySelector('[data-key=work_start]').disabled","work start remains available with the smart-home panel closed");
        await Dom("home","document.getElementById('brightness').value==='0'","tray on rebuilds view from shared state");
        await Js("macro","document.getElementById('edit').click();document.querySelector('[data-key=vscode]').click();document.getElementById('key-name').value='작업 앱';document.getElementById('apply').click();document.getElementById('edit').click()");
        await Dom("macro","document.querySelector('[data-key=vscode] b').textContent==='작업 앱'","key editor persists");
        await Capture("macro","native-macro");await Capture("pc","native-pc");await Capture("home","native-home");await Capture("log","native-log");
        var developer=await Pick("dev");
        developer.WindowState=FormWindowState.Maximized;
        await Js("dev","document.getElementById('dev-tab-0').click()");
        await Task.Delay(300);
        await Capture("dev","native-developer-console");
        hub.Windows["dev"].WindowState=FormWindowState.Normal;
        var widgets=await Pick("widgets");
        widgets.WindowState=FormWindowState.Maximized;
        await Task.Delay(300);
        await Capture("widgets","native-widgets");
        hub.Windows["widgets"].WindowState=FormWindowState.Normal;
        foreach(var name in Hub.Keys){
            var window=await Pick(name);
            Check(window.Bounds==moved[name],name+" selection restores saved position");
        }
        await Js("widgets","window.chrome.webview.postMessage({type:'developer-widget',id:'usage-accounts'})");
        await Wait(()=>hub.Windows.Count==1&&hub.Windows.ContainsKey("dev")&&hub.Windows["dev"].Ready,"developer handoff replaces widgets");
        await Dom("dev","document.getElementById('ai-dialog').open","widget account action hands off to the developer panel");
        var saved=Settings.Load(Path.Combine(data,"windows.json"));
        Check(saved.Panels["pc"].Bounds()==moved["pc"],"panel position written to disk");
    }
    static async Task CheckRestart(){
        var saved=Settings.Load(Path.Combine(data,"windows.json"));
        Check(hub.Windows.Count==0&&hub.Tray.Visible,"second run starts in the tray");
        var pc=await Pick("pc");
        Check(pc.Bounds==saved.Panels["pc"].Bounds(),"new process restores bounds once selected");
    }
    static async Task Reopen(){
        await Dom("macro","document.querySelector('[data-key=vscode] b').textContent==='작업 앱'","new process restores edited key name");
        await Dom("dev","!!document.getElementById('tt-wash')&&document.getElementById('dev-context-line').textContent.includes('GPT-6.2 Sol')","new process keeps time theme and restores developer preference");
    }
    static void ExitFromTray(){
        hub.Tray.ContextMenuStrip.Items.OfType<ToolStripMenuItem>().Single(item=>item.Text=="작업실 종료").PerformClick();
        Check(!hub.Tray.Visible&&hub.Windows.Count==0,"tray exit closes the app and removes the icon");
    }
    [STAThread]static int Main(string[] args){
        data=args[0];result=args[1];shots=args[2];Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        bool reopen=args.Skip(3).Contains("reopen"),trayOnly=args.Skip(3).Contains("tray-only");
        if(!reopen)File.WriteAllText(Path.Combine(data,"windows.json"),"{\"Layout\":\"extended\",\"Panels\":{\"macro\":{\"Enabled\":true,\"X\":30,\"Y\":30,\"Width\":480,\"Height\":400},\"pc\":{\"Enabled\":true}}}");
        using(hub=new Hub(data,null)){
            var kickoff=new System.Windows.Forms.Timer{Interval=200};
            kickoff.Tick+=async(s,e)=>{
                kickoff.Stop();
                try {
                    if(reopen){await CheckRestart();if(!trayOnly)await Reopen();}
                    else {await CheckTray();if(!trayOnly)await Run();}
                    ExitFromTray();
                    passed.Add("PASS");Report();
                }catch(Exception ex){passed.Add("FAIL "+ex);Report();}
                finally{hub.ExitThread();}
            };
            kickoff.Start();Application.Run(hub);
        }
        return passed.Last()=="PASS"?0:1;
    }
}

