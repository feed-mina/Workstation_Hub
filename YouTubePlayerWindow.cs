using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MinaDesk {
    internal sealed class YouTubePlayerWindow : Form {
        readonly Func<Task<CoreWebView2Environment>> environment;
        readonly Action changed;
        readonly Action<string> openBrowser;
        readonly YouTubeSource source;
        readonly WebView2 view=new WebView2 {Dock=DockStyle.Fill};
        readonly Label caption=new Label {Dock=DockStyle.Top,Height=32,Padding=new Padding(8,4,8,0),AutoEllipsis=true};
        readonly HttpClient metadata=new HttpClient(new HttpClientHandler {AllowAutoRedirect=false}) {
            Timeout=TimeSpan.FromSeconds(5),MaxResponseContentBufferSize=128*1024
        };
        readonly Dictionary<string,string> titles=new Dictionary<string,string>();
        readonly CancellationTokenSource lifetime=new CancellationTokenSource();
        readonly string video,playlist;
        readonly bool googleOutput;
        string currentVideo;
        int titleRequest;
        bool closed;
        internal string PlaybackState {get;private set;}
        internal string CurrentTitle {get;private set;}
        internal string OutputLabel {get;private set;}

        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]
        static extern int GetCurrentPackageFullName(ref uint length,System.Text.StringBuilder name);
        static string PlayerHost() {
            uint length=0;
            return GetCurrentPackageFullName(ref length,null)==122?"Mini-Workstation-Hub.9P7W7FZV2141":"MinaDesk.WorkstationHub";
        }

        internal static void OpenSoundSettings() {
            try {
                using(var settings=Process.Start(new ProcessStartInfo("ms-settings:sound"){UseShellExecute=true})) {}
            } catch(Win32Exception ex) {
                throw new InvalidOperationException("Windows에서 설정 → 시스템 → 소리를 열어 출력 장치와 음소거 상태를 확인해 주세요.",ex);
            }
        }

        // googleOutput: the person chose the Google speaker, so playback waits until they pick it in Windows sound output.
        internal YouTubePlayerWindow(YouTubeSource source,bool googleOutput,Func<Task<CoreWebView2Environment>> environment,Action<string> openBrowser,Action changed) {
            this.source=source;this.environment=environment;this.openBrowser=openBrowser;this.changed=changed;
            this.googleOutput=googleOutput;
            OutputLabel=googleOutput?"Windows 소리 출력 · 구글 스피커":"Windows 소리 출력 · 컴퓨터";
            if(!source.TryVideo(out video,out playlist))throw new ArgumentException("이 주소는 작은 창에서 재생할 수 없습니다.");
            Text="유튜브 작은 창 · Workstation Hub";
            ClientSize=new Size(500,408);MinimumSize=new Size(480,403);
            StartPosition=FormStartPosition.CenterScreen;
            TopMost=true;MinimizeBox=false;MaximizeBox=false;
            BackColor=Color.FromArgb(22,54,43);ForeColor=Color.White;
            var external=new Button {Text="유튜브에서 열기",Dock=DockStyle.Bottom,Height=34,FlatStyle=FlatStyle.Flat,ForeColor=Color.White};
            external.Click+=(s,e)=> {
                try { openBrowser(source.Address);Close(); }
                catch(Exception ex) { MessageBox.Show(this,ex.Message,"유튜브 열기"); }
            };
            var output=new Button {Text="Windows 소리 출력 설정",Dock=DockStyle.Bottom,Height=34,FlatStyle=FlatStyle.Flat,ForeColor=Color.White};
            output.Click+=(s,e)=> {
                try { OpenSoundSettings(); }
                catch(InvalidOperationException ex) { MessageBox.Show(this,ex.Message,"소리 출력 설정"); }
            };
            var hint=new Label {Dock=DockStyle.Bottom,Height=28,TextAlign=ContentAlignment.MiddleCenter,AutoEllipsis=true,
                Text=googleOutput?"블루투스로 연결한 구글 스피커를 고른 뒤 재생을 누르세요.":"소리는 Windows에서 선택한 출력으로 나옵니다."};
            Controls.Add(view);Controls.Add(caption);Controls.Add(hint);Controls.Add(output);Controls.Add(external);
            SetState("재생 준비 중",null);
            Shown+=async(s,e)=>await Initialize();
        }

        async Task Initialize() {
            try {
                var env=await environment();if(closed || IsDisposed)return;
                await view.EnsureCoreWebView2Async(env);if(closed || IsDisposed)return;
                var core=view.CoreWebView2;
                var address=new UriBuilder("https",PlayerHost()) {Path="/player.html",Query="v="+(video??"")+"&list="+(playlist??"")+(googleOutput?"&autoplay=0":"")};
                string page=address.Uri.AbsoluteUri;
                core.SetVirtualHostNameToFolderMapping(address.Host,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ui","youtube"),CoreWebView2HostResourceAccessKind.Deny);
                core.Settings.AreHostObjectsAllowed=false;
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                core.Settings.AreBrowserAcceleratorKeysEnabled=false;
                core.NavigationStarting+=(s,e)=>e.Cancel=e.Uri!=page;
                core.NewWindowRequested+=(s,e)=>e.Handled=true;
                core.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
                core.DownloadStarting+=(s,e)=>e.Cancel=true;
                core.ProcessFailed+=(s,e)=> {
                    if(!closed && IsHandleCreated)BeginInvoke(new Action(()=>Fail("작은 창이 종료됐어요. 유튜브에서 열어 주세요.")));
                };
                core.NavigationCompleted+=(s,e)=> {if(!e.IsSuccess)Fail("작은 창을 열 수 없습니다.");};
                core.WebMessageReceived+=async(s,e)=> {
                    if(!closed && e.Source==page && e.WebMessageAsJson.Length<256)await OnMessage(e.WebMessageAsJson);
                };
                core.Navigate(page);
            } catch(Exception) { if(!closed)Fail("작은 창을 열 수 없습니다. 유튜브에서 열어 주세요."); }
        }

        async Task OnMessage(string json) {
            Dictionary<string,string> message;
            try { message=LocalData.Decode<Dictionary<string,string>>(json); }
            catch(ArgumentException) {return;}
            catch(InvalidOperationException) {return;}
            string state,id,value;
            if(message==null || !message.TryGetValue("state",out state))return;
            if(state=="error") {Fail("유튜브에서 직접 열어 재생해 주세요.");return;}
            if(state=="ready") {SetState("재생 대기 · 플레이어의 재생 버튼을 누르세요.",null);return;}
            if(state=="ended") {Fail("재생 종료");return;}
            if(state=="buffering") {SetState("불러오는 중",null);currentVideo=null;titleRequest++;return;}
            if(state!="playing" && state!="paused")return;
            if(!message.TryGetValue("video",out id) || !YouTubeSource.VideoId.IsMatch(id??""))return;
            string nextState=state=="playing"?"재생 중":"일시정지";
            if(currentVideo==id) {SetState(nextState,CurrentTitle);return;}
            currentVideo=id;
            int request=++titleRequest;
            if(titles.TryGetValue(id,out value)) {SetState(nextState,value);return;}
            SetState(nextState,null);
            try {
                var url="https://www.youtube.com/oembed?format=json&url="+Uri.EscapeDataString("https://www.youtube.com/watch?v="+id);
                using(var response=await metadata.GetAsync(url,lifetime.Token)) {
                    if(response.IsSuccessStatusCode) {
                        var result=LocalData.Decode<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
                        object title;
                        if(result!=null && result.TryGetValue("title",out title))value=title as string;
                        if(value!=null && value.Length>256)value=value.Substring(0,256);
                    }
                }
            } catch(HttpRequestException) {} catch(OperationCanceledException) {} catch(ArgumentException) {} catch(InvalidOperationException) {}
            if(closed || request!=titleRequest)return;
            if(titles.Count>=64)titles.Clear();
            titles[id]=value;
            SetState(PlaybackState,value);
        }

        void Fail(string detail) {
            if(closed)return;
            titleRequest++;currentVideo=null;SetState(detail,null);
        }
        void SetState(string state,string title) {
            if(closed || state==PlaybackState && title==CurrentTitle)return;
            PlaybackState=state;CurrentTitle=title;
            caption.Text=title??state;
            changed();
        }
        protected override void Dispose(bool disposing) {
            if(disposing && !closed) {closed=true;lifetime.Cancel();metadata.Dispose();lifetime.Dispose();}
            base.Dispose(disposing);
        }
    }
}
