using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Timer=System.Windows.Forms.Timer;

namespace MinaDesk {
    sealed class Hub : ApplicationContext {
        internal static readonly string[] Keys={"macro","pc","home","log","dev","widgets"};
        internal static readonly string[] Titles={"매크로 패드","PC 성능","스마트홈","작업 기록","개발자 컨트롤","보조 위젯"};
        static readonly HashSet<string> MacroActions=new HashSet<string>{"work_start","work_end","volume_mute","vscode","terminal","record","media","screenshot","focus","light_toggle","ac_toggle","pc_lock","youtube_upload","naver_blog_upload"};
        internal readonly Dictionary<string,DeskWindow> Windows=new Dictionary<string,DeskWindow>();
        internal readonly Dictionary<string,ToolStripMenuItem> Toggles=new Dictionary<string,ToolStripMenuItem>();
        internal readonly Settings Config;
        internal readonly Icon Chick;
        internal readonly NotifyIcon Tray;
        internal readonly string DataDir;
        internal readonly JavaScriptSerializer Json=new JavaScriptSerializer();
        readonly string file; readonly ContextMenuStrip menu;
        readonly Timer save=new Timer{Interval=350}, sample=new Timer{Interval=1500}, gpuTimer=new Timer{Interval=6000}, instanceTimer=new Timer{Interval=500};
        readonly Telemetry telemetry=new Telemetry();
        readonly MacroCommands commands;
        readonly RemoteControl remote=new RemoteControl();
        bool remoteAsking;
        readonly ProjectSkills skills;
        readonly SmartHome smart;
        readonly DeveloperConsole developer;
        readonly WorkHistory history;
        readonly Timer historyTimer=new Timer{Interval=5000};
        readonly Timer projectSyncTimer=new Timer{Interval=60000};
        readonly Timer usageTimer=new Timer{Interval=10000};
        readonly Timer themeTimer=new Timer{Interval=30000};
        WorkEntry[] sharedHistory=new WorkEntry[0];
        string publishedId, historyStatus="이 PC", historyError;
        bool historySyncing;
        bool gpuReading;
        readonly HashSet<string> active=new HashSet<string>();
        readonly Dictionary<string,object> studio=new Dictionary<string,object>{{"lamp",true},{"brightness",80},{"bar",true},{"kelvin",4500},{"ac",false},{"target",23},{"presence",true},{"door",false}};
        string mode="대기";bool ending;
        string macroHandoff,developerHandoff;
        static readonly HashSet<string> ClaudeMacros=new HashSet<string>{"claude_ask","claude_continue","claude_review","claude_daily"};
        internal bool FocusEnabled {get{return active.Contains("focus");}}
        internal string HomeDashboard {get{return smart.DashboardAddress;}}
        System.Threading.Tasks.Task<CoreWebView2Environment> environment;
        internal System.Threading.Tasks.Task<CoreWebView2Environment> EnvironmentTask(){
            if(environment==null || environment.IsFaulted)environment=CoreWebView2Environment.CreateAsync(null,Path.Combine(DataDir,"WebView2"));
            return environment;
        }
        internal Hub(string data,EventWaitHandle activate) {
            CoreWebView2Environment.SetLoaderDllFolderPath(AppDomain.CurrentDomain.BaseDirectory);
            DataDir=data;Directory.CreateDirectory(data);
            file=Path.Combine(data,"windows.json");Config=Settings.Load(file);
            try { history=new WorkHistory(data); }
            catch (Exception ex) { if (!(ex is IOException || ex is UnauthorizedAccessException || ex is ArgumentException || ex is InvalidOperationException)) throw;
                historyError="작업 기록 파일을 열 수 없습니다.";
            }
            commands=new MacroCommands(data,()=>{if(!ending)Broadcast();});
            skills=new ProjectSkills(data,()=>{if(!ending)Broadcast();},AddLog);
            commands.ProjectFolder=()=>skills.ToolFolder;
            commands.HasProject=()=>skills.HasProject;
            smart=new SmartHome(data,()=>{if(!ending)Broadcast();},AddLog,()=>Config.Theme,EnvironmentTask,commands.OpenYouTube);
            developer=new DeveloperConsole(this,skills,commands);
            Chick=new Icon(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"chick.ico"));
            menu=new ContextMenuStrip{ShowCheckMargin=true,ShowImageMargin=false};
            var label=menu.Items.Add("MINA DESK   ·   기능 켜기 / 끄기");label.Enabled=false;
            menu.Items.Add(new ToolStripSeparator());
            for(int i=0;i<Keys.Length;i++){
                string key=Keys[i];var item=new ToolStripMenuItem(Titles[i]){Checked=Config.Panels[key].Enabled,Name=key};
                item.Click+=(s,e)=>Enable(key,!Config.Panels[key].Enabled);menu.Items.Add(item);Toggles[key]=item;
            }
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("켜진 창 모두 복원",null,(s,e)=>Restore(false));
            menu.Items.Add("창 위치 정리",null,(s,e)=>ResetPositions());
            var layouts=new ToolStripMenuItem("창 배치");
            layouts.DropDownItems.Add("기존 4창",null,(s,e)=>ChangeLayout("original"));
            layouts.DropDownItems.Add("6창 확장",null,(s,e)=>ChangeLayout("extended"));
            layouts.DropDownItems.Add("개발자 모드",null,(s,e)=>ChangeLayout("focus"));
            menu.Items.Add(layouts);
            menu.Items.Add("매크로 설정",null,(s,e)=>{DeskWindow owner;if(Windows.TryGetValue("macro",out owner))commands.Configure(owner);else{Enable("macro",true);commands.Configure(Windows["macro"]);}});
            menu.Items.Add("스마트홈 연결",null,(s,e)=>{if(!Config.Panels["home"].Enabled)Enable("home",true);smart.Configure(Windows["home"]);});
            menu.Items.Add("작업실 종료",null,(s,e)=>ExitThread());
            Tray=new NotifyIcon{Icon=Chick,Text="Mini Workstation Hub · 병아리 메뉴",ContextMenuStrip=menu,Visible=true};
            Tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)menu.Show(Cursor.Position);};
            save.Tick+=(s,e)=>{save.Stop();Save();};
            sample.Tick+=(s,e)=>{DeskWindow win;if(Windows.TryGetValue("pc",out win)&&win.Ready)win.Send(telemetry.Sample());};
            gpuTimer.Tick+=(s,e)=>SampleGpu();
            usageTimer.Tick+=(s,e)=>RefreshUsage();
            if(activate!=null){instanceTimer.Tick+=(s,e)=>{if(activate.WaitOne(0))Restore(true);};instanceTimer.Start();}
            foreach(var key in Keys)if(Config.Panels[key].Enabled)Open(key);
            AddLog("작업실","앱을 시작했습니다.");
            historyTimer.Tick+=(s,e)=>SyncHistory();historyTimer.Start();SyncHistory();
            projectSyncTimer.Tick+=async(s,e)=>await skills.SyncBackground();projectSyncTimer.Start();
            themeTimer.Tick+=(s,e)=>ApplyTimeTheme();themeTimer.Start();
        }
        internal void Remember(string key,Rectangle bounds) {if(ending)return;Config.Panels[key].Remember(bounds);save.Stop();save.Start();}
        void Save(){try{Config.Save(file);}catch(IOException){Tray.Text="Mini Workstation Hub · 창 설정 저장 실패";}catch(UnauthorizedAccessException){Tray.Text="Mini Workstation Hub · 창 설정 저장 권한 확인";}}
        internal void Ready(DeskWindow win) {
            win.ApplyTimeTheme(DateTime.Now,CurrentWeather);
            if(!Settings.IsExtension(win.Key))win.Send(Snapshot());
            if(win.Key=="log")SendHistory();
            if(win.Key=="dev"){win.Send(developer.Snapshot());DeliverDeveloper(win);}
            if(win.Key=="widgets"){
                win.Send(developer.WidgetSnapshot());
                win.Send(developer.CalendarSnapshot());
                win.Send(developer.UsageSnapshot());
            }
            RefreshSampling();
            if(win.Key=="macro"){DeliverMacro(win);RefreshSkills();}
            else if(win.Key=="dev" && !Config.Panels["macro"].Enabled)RefreshSkills();
        }
        async void RefreshSkills(){await skills.Refresh();}
        void Open(string key){
            var entry=Config.Panels[key];
            var rect=entry.Width>0 && entry.Height>0?Settings.Fit(entry.Bounds()):Settings.Initial(key,Config.Layout);
            var window=new DeskWindow(this,key,Titles[Array.IndexOf(Keys,key)],rect);
            Windows.Add(key,window);window.Show();
        }
        internal void Enable(string key,bool on) {
            if(ending || Config.Panels[key].Enabled==on)return;
            Config.Panels[key].Enabled=on;Toggles[key].Checked=on;
            if(on)Open(key);
            else {DeskWindow win;if(Windows.TryGetValue(key,out win)){
                if(win.WindowState==FormWindowState.Normal)Config.Panels[key].Remember(win.Bounds);
                Windows.Remove(key);win.Dispose();
                if(key=="macro")remote.Reset();
            }}
            Save();RefreshSampling();AddLog("기능",Titles[Array.IndexOf(Keys,key)]+(on?" 켜짐":" 꺼짐"));Broadcast();
        }
        internal void Restore(bool recoverEmpty) {
            if(Windows.Count==0 && recoverEmpty)Enable("macro",true);
            foreach(var w in Windows.Values){if(w.WindowState==FormWindowState.Minimized)w.WindowState=FormWindowState.Normal;w.Show();w.Activate();}
        }
        void ResetPositions(){
            foreach(string key in Keys){
                var r=Settings.Initial(key,Config.Layout);
                DeskWindow w;
                if(Windows.TryGetValue(key,out w)){w.WindowState=FormWindowState.Normal;w.Bounds=r;}
                Config.Panels[key].Remember(r);
            }
            Save();
        }
        internal void ChangeLayout(string layout) {
            if(ending || !Settings.ValidLayout(layout))return;
            Config.Layout=layout;
            foreach(var key in Keys) {
                bool on=layout!="original" || !Settings.IsExtension(key);
                Enable(key,on);
            }
            ResetPositions();
            Broadcast();
        }
        // 테마는 고르지 않는다. PC 시각을 따라 제목 표시줄 색과 창 제목(시간대·날씨 이모지)이 저절로 바뀐다.
        internal WidgetWeatherForecast CurrentWeather{get{return developer==null?null:developer.CurrentWeather;}}
        void ApplyTimeTheme() {
            if(ending)return;
            var now=DateTime.Now;var weather=CurrentWeather;
            foreach(var win in Windows.Values)if(!win.IsDisposed)win.ApplyTimeTheme(now,weather);
        }
        void ShowPanel(string key) {
            if(!Config.Panels[key].Enabled)Enable(key,true);
            var win=Windows[key];
            if(win.WindowState==FormWindowState.Minimized)win.WindowState=FormWindowState.Normal;
            win.Show();win.Activate();
        }
        internal void ShowMacro(string handoff) {
            macroHandoff=handoff;
            ShowPanel("macro");
            DeliverMacro(Windows["macro"]);
        }
        void DeliverMacro(DeskWindow win) {
            if(!win.Ready || macroHandoff==null)return;
            win.Send(new {kind="macro-handoff",view=macroHandoff});
            macroHandoff=null;
        }
        // A Claude macro key opens the developer window, which owns the request dialog and the answer panel.
        internal void ShowDeveloper(string handoff) {
            developerHandoff=handoff;
            ShowPanel("dev");
            DeliverDeveloper(Windows["dev"]);
        }
        void DeliverDeveloper(DeskWindow win) {
            if(!win.Ready || developerHandoff==null)return;
            win.Send(new {kind="developer-quick",id=developerHandoff});
            developerHandoff=null;
        }
        internal string TodayLog() {
            if(history==null)return "(작업 기록을 읽을 수 없습니다.)";
            var today=DateTime.Now.Date;
            var rows=history.Snapshot().Where(row=>row.At.ToLocalTime().Date==today)
                .Select(row=>row.At.ToLocalTime().ToString("HH:mm")+" "+row.Source+" · "+row.Detail).ToArray();
            if(rows.Length==0)return "(오늘 허브 작업 기록이 없습니다.)";
            var text=new System.Text.StringBuilder();
            for(int i=rows.Length-1;i>=0 && text.Length+rows[i].Length<2800;i--)text.Insert(0,rows[i]+"\r\n");
            return text.ToString().TrimEnd();
        }
        internal void RefreshSampling(){
            DeskWindow win;
            commands.Sampling(!ending&&Windows.TryGetValue("macro",out win)&&win.Ready&&win.WindowState!=FormWindowState.Minimized);
            if(WidgetsActive){if(!usageTimer.Enabled){usageTimer.Start();RefreshUsage();}}
            else usageTimer.Stop();
            bool should=!ending&&Windows.TryGetValue("pc",out win)&&win.Ready&&win.WindowState!=FormWindowState.Minimized;
            if(should && !gpuTimer.Enabled){gpuTimer.Start();SampleGpu();}
            else if(!should)gpuTimer.Stop();
            if(should==sample.Enabled)return;
            telemetry.Reset();
            if(should){sample.Start();Windows["pc"].Send(telemetry.Sample());}else sample.Stop();
        }
        internal bool WidgetsActive {
            get {DeskWindow win;return !ending&&Windows.TryGetValue("widgets",out win)&&win.Ready&&win.Visible&&win.WindowState!=FormWindowState.Minimized;}
        }
        async void RefreshUsage() {
            if(!WidgetsActive)return;
            try{await developer.RefreshUsage();}
            catch(IOException){}catch(UnauthorizedAccessException){}
        }
        internal void BroadcastUsage() {
            DeskWindow win;
            if(!ending && Windows.TryGetValue("widgets",out win))win.Send(developer.UsageSnapshot());
        }
        async void SampleGpu(){
            if(ending||gpuReading||!gpuTimer.Enabled)return;
            DeskWindow requested;
            if(!Windows.TryGetValue("pc",out requested))return;
            gpuReading=true;
            try {
                var value=await System.Threading.Tasks.Task.Run(()=>GpuTelemetry.Sample());
                if(!ending && gpuTimer.Enabled && !requested.IsDisposed)requested.Send(value);
            }catch(Exception){
                if(!ending && gpuTimer.Enabled && !requested.IsDisposed)requested.Send(new {kind="gpu-sample",status="Windows GPU 카운터를 읽을 수 없습니다."});
            }finally{gpuReading=false;}
        }
        object Snapshot(){return new {kind="state",version=typeof(Hub).Assembly.GetName().Version.ToString(3),theme=Config.Theme,mode,home=studio,smart=smart.Snapshot(),macro=commands.Snapshot(),remote=new{name=RemoteControl.Clean(Environment.MachineName,24),commands=RemoteControl.Catalog()},claudeButtons=true,skills=skills.Snapshot(),active=active.ToArray(),enabled=Config.Panels.ToDictionary(p=>p.Key,p=>p.Value.Enabled)};}
        void Broadcast(){
            var state=Snapshot();
            foreach(var w in Windows.Values)if(!Settings.IsExtension(w.Key))w.Send(state);
            BroadcastDeveloper();
        }
        internal void BroadcastDeveloper() {
            if(ending)return;
            DeskWindow win;
            if(Windows.TryGetValue("dev",out win) && win.Ready)win.Send(developer.Snapshot());
            if(Windows.TryGetValue("widgets",out win) && win.Ready)win.Send(developer.WidgetSnapshot());
        }
        internal string ToggleFocus(){
            if(!active.Remove("focus"))active.Add("focus");
            string detail="집중 표시 "+(FocusEnabled?"켜짐":"꺼짐")+" · 허브 안에 표시";
            AddLog("매크로",detail);Broadcast();return detail;
        }
        internal void LogDeveloper(string title,string summary){AddLog("개발자 컨트롤",title+" · "+summary);}
        void AddLog(string source,string detail){
            if(history==null)return;
            try { history.Add(source,detail);historyError=null; }
            catch (Exception ex) { if (!(ex is IOException || ex is UnauthorizedAccessException || ex is InvalidOperationException)) throw; historyError="이 PC에 기록을 저장하지 못했습니다."; }
            SendHistory();
        }
        void SendHistory(){
            DeskWindow win;
            if(!Windows.TryGetValue("log",out win)||!win.Ready)return;
            var local=history==null?new WorkEntry[0]:history.Snapshot();
            var rows=WorkHistory.Recent(local.Concat(sharedHistory));
            win.Send(new {kind="history",status=historyError??historyStatus,
                items=rows.Select(row=>new {id=row.Id,time=row.At.ToLocalTime().ToString("yyyy-MM-dd HH:mm:ss"),pc=row.Pc,source=row.Source,detail=row.Detail}).ToArray()});
        }
        async void SyncHistory(){
            string folder=Config.HistoryShare;
            if(ending||historySyncing||history==null||String.IsNullOrEmpty(folder))return;
            historySyncing=true;
            var local=history.Snapshot();
            string previous=publishedId;
            try {
                var remote=await System.Threading.Tasks.Task.Run(()=>history.Sync(folder,local,previous));
                if(ending||folder!=Config.HistoryShare)return;
                sharedHistory=remote;publishedId=local.Select(row=>row.Id).LastOrDefault();
                historyStatus="공유 연결됨";
            } catch (Exception ex) { if (!(ex is IOException || ex is UnauthorizedAccessException || ex is ArgumentException || ex is InvalidOperationException)) throw;
                if(folder==Config.HistoryShare)historyStatus="공유 연결 실패 · 이 PC에는 계속 저장";
            } finally { historySyncing=false;if(!ending)SendHistory(); }
        }
        void ConfigureHistory(DeskWindow owner){
            using(var dialog=new Form{Text="작업 기록 공유",ClientSize=new Size(520,147),StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
                var hint=new Label{Left=12,Top=12,Width=494,Height=55,
                    Text="두 PC에 같은 네트워크 공유 폴더를 입력하세요. 기록 내용과 PC 이름이 공유됩니다. 비워 두면 이 PC에만 저장합니다."};
                var input=new TextBox{Left=12,Top=68,Width=496,Text=Config.HistoryShare??""};
                var apply=new Button{Text="저장",Left=348,Top=104,DialogResult=DialogResult.OK};
                var cancel=new Button{Text="취소",Left=431,Top=104,DialogResult=DialogResult.Cancel};
                dialog.Controls.AddRange(new Control[]{hint,input,apply,cancel});dialog.AcceptButton=apply;dialog.CancelButton=cancel;
                if(dialog.ShowDialog(owner)!=DialogResult.OK)return;
                var folder=input.Text.Trim();
                Uri address;
                if(folder.Length>0&&(!folder.StartsWith(@"\\")||!Uri.TryCreate(folder,UriKind.Absolute,out address)||!address.IsUnc||address.Segments.Length<2||folder.StartsWith(@"\\?\")||folder.StartsWith(@"\\.\"))){
                    MessageBox.Show(owner,@"Windows 공유 폴더 주소를 입력하세요. 예: \\서버\공유폴더","작업 기록 공유");return;
                }
                if(folder==Config.HistoryShare)return;
                Config.HistoryShare=folder;sharedHistory=new WorkEntry[0];publishedId=null;
                historyStatus=folder.Length==0?"이 PC":"공유 연결 확인 중";
                Save();SendHistory();SyncHistory();
            }
        }
        static string StringValue(Dictionary<string,object> m,string k){object obj;return m.TryGetValue(k,out obj)?obj as string:null;}
        internal async void Receive(DeskWindow sender,string data){
            DeskWindow current;
            if(data.Length>16384||!Windows.TryGetValue(sender.Key,out current)||current!=sender)return;
            Dictionary<string,object> msg;
            try{msg=Json.Deserialize<Dictionary<string,object>>(data);}catch(ArgumentException){return;}catch(InvalidOperationException){return;}
            if(msg==null)return;
            string type=StringValue(msg,"type"),id=StringValue(msg,"id");
            if(id=="mic_mute")id="volume_mute";
            if(type=="ready"){if(sender.Key=="macro")remote.Reset();sender.Ready=true;Ready(sender);return;}
            if(sender.Key=="macro" && type!=null && type.StartsWith("link-",StringComparison.Ordinal)){await HandleLink(sender,type,msg);return;}
            if(sender.Key=="dev" && (type=="developer-ai" || type=="developer-models")){await developer.HandleUtility(sender,type,msg);return;}
            if(type=="developer-show" && sender.Key=="macro"){ShowPanel("dev");return;}
            if(sender.Key=="dev" && (type=="developer-run" || type=="developer-choose" || type=="developer-result-open" || type=="developer-auto-branches" || type=="developer-cancel")){
                if(type=="developer-choose" && (id=="layout" || id=="panel")) {
                    sender.BeginInvoke(new Action(async()=>{if(!ending && !sender.IsDisposed)await developer.Handle(sender,type,msg);}));
                    return;
                }
                await developer.Handle(sender,type,msg);return;
            }
            if(type=="developer-widget" && sender.Key=="widgets"){await developer.Handle(sender,type,msg);return;}
            if(type=="skills-close" && sender.Key=="macro") { sender.SkillLibrary(false);return; }
            if(type=="projects-open" && sender.Key=="macro"){sender.SkillLibrary(true);return;}
            if(type=="github-device-page" && sender.Key=="macro"){await skills.Handle(sender,type,msg);return;}
            if(sender.Key=="macro" && (type=="skills-open" || type=="skills-refresh" || type=="skill-project-add" || type=="skill-project-select" || type=="skill-start-apps" || type=="skill-save" || type=="skill-remove" || type=="skill-run" || type=="skill-button-options" || type=="github-login" || type=="github-cancel" || type=="github-refresh" || type=="github-logout" || type=="github-share-connect" || type=="github-sync" || type=="github-register" || type=="project-config" || type=="project-bind" || type=="project-conflict" || type=="project-open-app")) {
                if(type=="skills-open")sender.SkillLibrary(true);
                await skills.Handle(sender,type,msg);if(!ending)sender.Send(new{kind="skills-result",action=type});return;
            }
            if(type=="history-settings"&&sender.Key=="log"){ConfigureHistory(sender);return;}
            if(type=="macro-settings"&&sender.Key=="macro"){commands.Configure(sender);return;}
            if(type=="account-settings"&&sender.Key=="macro"){commands.ConfigureAccounts(sender);return;}
            if(type=="smart-settings"&&sender.Key=="home"){smart.Configure(sender,StringValue(msg,"roomId"));return;}
            if(type=="smart"&&sender.Key=="home") {
                string result;
                try { result=await smart.Execute(sender,StringValue(msg,"action"),StringValue(msg,"roomId"),StringValue(msg,"itemId")); }
                catch(Exception ex) { result="스마트홈 확인 필요 · "+ex.Message; }
                if(!ending) { AddLog("스마트홈",result);Broadcast();sender.Send(new{kind="notice",text=result}); }
                return;
            }
            string text=null;
            if(type=="macro"&&sender.Key=="macro"&&id!=null&&ClaudeMacros.Contains(id)){
                AddLog("매크로","Claude 버튼 · "+DeveloperResult.Limit(StringValue(msg,"label")??id,40));
                ShowDeveloper(id.Replace('_','-'));return;
            }
            if(type=="macro"&&sender.Key=="macro"&&MacroActions.Contains(id)){
                if(MacroCommands.Supported.Contains(id)) {
                    text=await commands.Execute(id,sender);
                    if(ending)return;
                    AddLog("PC 명령",text);Broadcast();sender.Send(new{kind="notice",text});return;
                }
                bool linked=id=="light_toggle"||id=="ac_toggle";
                if(linked&&!Config.Panels["home"].Enabled){sender.Send(new {kind="notice",text="트레이에서 스마트홈을 먼저 켜세요."});return;}
                if(id=="work_start"||id=="work_end"){
                    bool on=id=="work_start";mode=on?"업무":"퇴근";
                    if(on){text=skills.StartApps(developer.WorkSite);AddLog("매크로","업무 시작 · 선택한 AI 앱 열기 요청");Broadcast();sender.Send(new {kind="notice",text});return;}
                    AddLog("매크로","퇴근 · PC 잠금 요청");
                    text=await commands.Execute("pc_lock",sender);
                    if(!ending){AddLog("PC 명령",text);Broadcast();sender.Send(new {kind="notice",text});}
                    return;
                }else if(id=="light_toggle"){bool on=!((bool)studio["lamp"]||(bool)studio["bar"]);studio["lamp"]=studio["bar"]=on;if(on&&(int)studio["brightness"]==0)studio["brightness"]=65;}
                else if(id=="ac_toggle")studio["ac"]=!(bool)studio["ac"];
                else if(id=="focus"){sender.Send(new {kind="notice",text=ToggleFocus()});return;}
                text=(StringValue(msg,"label")??id);if(text.Length>40)text=text.Substring(0,40);text+=" · 시연";
            }else if(type=="home"&&sender.Key=="home"){
                if(id=="lamp"||id=="bar"||id=="ac"||id=="presence"||id=="door"){studio[id]=!(bool)studio[id];if(id=="lamp"&&(bool)studio[id]&&(int)studio["brightness"]==0)studio["brightness"]=65;}
                else{
                    object val;if(!msg.TryGetValue("value",out val)||!(val is int))return;int n=(int)val;
                    if(id=="brightness"&&n>=0&&n<=100){studio[id]=n;studio["lamp"]=n>0;}
                    else if(id=="kelvin"&&(n==3000||n==4500||n==6500)){studio[id]=n;studio["bar"]=true;}
                    else if(id=="target"&&n>=18&&n<=28){studio[id]=n;studio["ac"]=true;}else return;
                }
                var names=new Dictionary<string,string>{{"lamp","스탠드"},{"bar","라이트바"},{"ac","냉방"},{"presence","재실"},{"door","문 열림"},{"brightness","밝기"},{"kelvin","색온도"},{"target","목표 온도"}};
                var value=studio[id];text=names[id]+" · "+(value is bool?((bool)value?"켜짐":"꺼짐"):value.ToString())+" (시연)";
            }else return;
            AddLog(sender.Key=="macro"?"매크로":"스마트홈",text);Broadcast();sender.Send(new {kind="notice",text});
        }
        // 기기 직접 연결(ui/link.js)의 요청. 상대 기기가 보낸 글자는 화면에서 한 번 걸러져 오지만 여기서 다시 확인합니다.
        async System.Threading.Tasks.Task HandleLink(DeskWindow sender,string type,Dictionary<string,object> msg) {
            string session=StringValue(msg,"session");
            if(type=="link-copy") {
                string code=StringValue(msg,"code");bool copied=false;
                if(RemoteControl.ValidInvite(code)) {
                    try{Clipboard.SetText(code);copied=true;}catch(System.Runtime.InteropServices.ExternalException){}
                }
                sender.Send(new{kind="link-copied",ok=copied});return;
            }
            if(type=="link-open"){if(remote.Open(session))AddLog("기기 연결","직접 연결됨 · 원격 명령은 허용 전");return;}
            if(type=="link-close"){if(remote.Close(session))AddLog("기기 연결","연결 종료 · 원격 명령 허용 해제");return;}
            if(type=="link-sent") {
                string sent=RemoteControl.Name(StringValue(msg,"id"));
                if(sent!=null && remote.Session!=null)AddLog("기기 연결","상대 PC로 보냄 · "+sent);
                return;
            }
            if(type=="link-ask") {
                string code=StringValue(msg,"code");
                if(remoteAsking)return;
                if(!remote.CanAsk(session) || !RemoteControl.ValidCode(code)){sender.Send(new{kind="link-grant",session,ok=false});return;}
                string name=RemoteControl.Clean(StringValue(msg,"name"),24);
                string question="직접 연결된 기기"+(name.Length>0?"("+name+")":"")+"가 이 PC에 아래 명령을 보낼 수 있게 허용할까요?\n\n· "+RemoteControl.AllowedNames().Replace(" · ","\n· ")+
                    "\n\n확인 번호: "+code.Substring(0,3)+" "+code.Substring(3)+"\n상대 기기 화면의 확인 번호와 같을 때만 '예'를 누르세요.\n\n연결을 끊거나 매크로 창을 닫으면 허용도 끝납니다.";
                remoteAsking=true;DialogResult answer;
                try{answer=MessageBox.Show(sender,question,"기기 직접 연결 · 원격 명령 허용",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2);}
                finally{remoteAsking=false;}
                if(ending || sender.IsDisposed)return;
                // 확인 창이 떠 있는 동안 연결이 끊겼다면 허용하지 않습니다.
                bool allow=answer==DialogResult.Yes && session==remote.Session;
                remote.Decide(session,allow);
                AddLog("기기 연결",allow?"원격 명령 허용 · "+RemoteControl.AllowedNames():"원격 명령 허용 안 함");
                sender.Send(new{kind="link-grant",session,ok=allow});return;
            }
            if(type=="link-command") {
                object number;
                if(!msg.TryGetValue("n",out number) || !(number is int))return;
                string id=StringValue(msg,"id"),refusal=remote.Refusal(session,id,DateTime.UtcNow);
                if(refusal!=null){sender.Send(new{kind="link-result",session,n=(int)number,ok=false,text=refusal});return;}
                string text=await commands.Execute(id,sender);
                if(ending)return;
                AddLog("원격 명령",text);Broadcast();
                bool done=!text.StartsWith("실행 실패",StringComparison.Ordinal) && text!="이미 실행 중입니다.";
                if(!sender.IsDisposed)sender.Send(new{kind="link-result",session,n=(int)number,ok=done,text});
            }
        }
        internal void ScheduleClose(DeskWindow w){w.BeginInvoke(new Action(()=>{if(!ending&&Windows.ContainsKey(w.Key)&&Windows[w.Key]==w)Enable(w.Key,false);}));}
        protected override void ExitThreadCore(){
            if(!ending){ending=true;themeTimer.Stop();themeTimer.Dispose();projectSyncTimer.Stop();projectSyncTimer.Dispose();historyTimer.Stop();historyTimer.Dispose();usageTimer.Stop();usageTimer.Dispose();save.Stop();sample.Stop();gpuTimer.Stop();gpuTimer.Dispose();instanceTimer.Stop();Save();Tray.Visible=false;
                foreach(var w in Windows.Values.ToArray())w.Dispose();Windows.Clear();
                developer.Dispose();skills.Dispose();smart.Dispose();commands.Dispose();Tray.Dispose();menu.Dispose();save.Dispose();sample.Dispose();instanceTimer.Dispose();Chick.Dispose();}
            base.ExitThreadCore();
        }
    }
}
