using System;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MinaDesk {
    public sealed class WidgetEvent {
        public string date {get;set;}
        public string time {get;set;}
        public string title {get;set;}
        public string[] sources {get;set;}
    }

    public sealed class WidgetCalendarPayload {
        public string month {get;set;}
        public string workStatus {get;set;}
        public string googleStatus {get;set;}
        public WidgetEvent[] events {get;set;}
    }

    internal sealed class DeveloperCalendar : IDisposable {
        internal const string WorkCycleOrigin="https://work-cycle.evolvix.workers.dev";
        const string Endpoint=WorkCycleOrigin+"/hub-calendar";
        internal const string ConnectPage=WorkCycleOrigin+"/hub-calendar-connect";
        static readonly Regex Code=new Regex(@"\Awh1_[A-Za-z0-9_-]{43}\z",RegexOptions.CultureInvariant);
        readonly DeveloperPreferenceStore prefs;
        readonly Action changed;
        readonly string file;
        readonly HttpClient http;
        CancellationTokenSource active;
        WidgetCalendarPayload payload;
        string month,token,status;
        bool busy,disposed;

        internal DeveloperCalendar(DeveloperPreferenceStore prefs,string data,Action changed,HttpMessageHandler handler=null) {
            this.prefs=prefs;this.changed=changed;
            file=Path.Combine(data,"widget-calendar.json");
            http=new HttpClient(handler??new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
            http.Timeout=TimeSpan.FromSeconds(22);
            http.MaxResponseContentBufferSize=2*1024*1024;
            try {
                token=LocalData.Unprotect(LocalData.Read<string>(file,()=>null));
                if(!Code.IsMatch(token))token=null;
            }catch(Exception ex) {
                if(!(ex is CryptographicException || ex is IOException || ex is UnauthorizedAccessException ||
                    ex is ArgumentException || ex is InvalidOperationException || ex is FormatException))throw;
                status="저장된 연결을 읽을 수 없습니다. 다시 연결해 주세요.";
            }
        }
        internal bool HasProvider {
            get {
                Uri site;
                return Uri.TryCreate(prefs.WebAddress("web-work-cycle"),UriKind.Absolute,out site) &&
                    site.GetLeftPart(UriPartial.Authority)==WorkCycleOrigin;
            }
        }
        internal object Snapshot() {
            bool supported=HasProvider;
            return new {kind="calendar-state",month,supported,connected=supported && token!=null,busy,
                status=supported?status:prefs.WebAddress("web-work-cycle")==null?null:"업무 시작 사이트에서 일정 조회를 지원하지 않습니다.",
                payload=supported?payload:null};
        }
        internal async Task SiteChanged() {
            if(active!=null){active.Cancel();active=null;}
            payload=null;status=null;busy=false;changed();
            if(HasProvider && month!=null)await Load(month);
        }
        internal async Task Load(string requestedMonth) {
            DateTime parsed;
            if(disposed || !DateTime.TryParseExact(requestedMonth,"yyyy-MM",CultureInfo.InvariantCulture,DateTimeStyles.None,out parsed) || parsed.Year<1900 || parsed.Year>9998)return;
            if(requestedMonth==month && busy)return;
            month=requestedMonth;
            if(!HasProvider || token==null){changed();return;}
            await ReadMonth(requestedMonth,token,false);
        }
        internal async Task Connect(string code) {
            if(disposed || !HasProvider)return;
            code=(code??"").Trim();
            if(!Code.IsMatch(code))throw new ArgumentException("Work-cycle에서 받은 연결 코드를 확인해 주세요.");
            await ReadMonth(month??DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(9)).ToString("yyyy-MM",CultureInfo.InvariantCulture),code,true);
        }
        async Task ReadMonth(string requestedMonth,string code,bool connecting) {
            if(active!=null)active.Cancel();
            var request=new CancellationTokenSource();active=request;
            if(connecting || payload==null || payload.month!=requestedMonth)payload=null;
            month=requestedMonth;busy=true;
            status=connecting?"연결 코드를 확인하고 있습니다.":"일정을 불러오는 중입니다.";
            changed();
            try {
                using(var message=Request(HttpMethod.Get,"?month="+requestedMonth,code))
                using(var response=await http.SendAsync(message,request.Token)) {
                    if(disposed || active!=request)return;
                    if((int)response.StatusCode>=300 && (int)response.StatusCode<400) {
                        status="Work-cycle 일정 연결 주소에 접근할 수 없습니다. 서버 설정을 확인해 주세요.";return;
                    }
                    if(response.StatusCode==HttpStatusCode.Unauthorized){
                        payload=null;
                        if(!connecting){
                            token=null;
                            try{LocalData.Write(file,"");}
                            catch(IOException){}catch(UnauthorizedAccessException){}
                        }
                        status=connecting?"코드가 만료됐거나 바뀌었습니다. Work-cycle에서 다시 발급해 주세요.":"일정 연결이 만료됐습니다. 다시 연결해 주세요.";return;
                    }
                    if(!response.IsSuccessStatusCode) {
                        status=response.StatusCode==HttpStatusCode.ServiceUnavailable?
                            "Work-cycle 일정 서버를 확인할 수 없습니다. 잠시 뒤 다시 시도해 주세요.":
                            "일정 조회 실패 (HTTP "+(int)response.StatusCode+")";
                        return;
                    }
                    var result=LocalData.Decode<WidgetCalendarPayload>(await response.Content.ReadAsStringAsync());
                    if(disposed || active!=request)return;
                    if(result==null || result.month!=requestedMonth || result.events==null) {
                        status="일정 응답 형식을 확인할 수 없습니다.";return;
                    }
                    if(connecting) {
                        LocalData.Write(file,LocalData.Protect(code));
                        token=code;
                    }
                    payload=result;status=null;
                }
            }catch(Exception ex) {
                if(!disposed && active==request)
                    status=ex is TaskCanceledException?"일정 조회 시간 초과":ex is HttpRequestException?"일정 서버에 연결하지 못했습니다.":ex is IOException||ex is UnauthorizedAccessException||ex is CryptographicException?"이 PC에 연결을 저장하지 못했습니다.":"일정 응답을 처리하지 못했습니다.";
            }finally {
                if(active==request){
                    if(status!=null && payload!=null)status+=" 마지막으로 확인한 일정을 표시합니다.";
                    active=null;busy=false;if(!disposed)changed();
                }
                request.Dispose();
            }
        }
        internal void Disconnect() {
            if(disposed)return;
            if(token!=null)LocalData.Write(file,"");
            token=null;
            if(active!=null){active.Cancel();active=null;}
            payload=null;busy=false;status=null;changed();
        }
        static HttpRequestMessage Request(HttpMethod method,string query,string code) {
            var message=new HttpRequestMessage(method,Endpoint+query);
            message.Headers.Authorization=new AuthenticationHeaderValue("Bearer",code);
            return message;
        }
        internal static string AskCode(IWin32Window owner) {
            using(var form=new Form{Text="Work-cycle 일정 연결",StartPosition=FormStartPosition.CenterParent,
                FormBorderStyle=FormBorderStyle.FixedDialog,ClientSize=new Size(435,165),MinimizeBox=false,MaximizeBox=false,ShowInTaskbar=false,
                AutoScaleMode=AutoScaleMode.Font}) {
                var prompt=new Label{Text="Work-cycle에서 복사한 코드를 붙여넣고 연결을 확인하세요.",AutoSize=true,Location=new Point(12,15)};
                var input=new TextBox{Location=new Point(12,46),Width=325,UseSystemPasswordChar=true,MaxLength=64,AccessibleName="Work-cycle 연결 코드"};
                var paste=new Button{Text="붙여넣기",Location=new Point(348,44)};
                var help=new Label{Text="연결 코드는 wh1_로 시작합니다.",AutoSize=true,Location=new Point(12,76)};
                var connect=new Button{Text="연결 확인",DialogResult=DialogResult.OK,Location=new Point(260,120),Enabled=false};
                var cancel=new Button{Text="취소",DialogResult=DialogResult.Cancel,Location=new Point(346,120)};
                paste.Click+=(s,e)=>{input.SelectAll();input.Paste();input.Focus();};
                input.TextChanged+=(s,e)=>connect.Enabled=Code.IsMatch(input.Text.Trim());
                form.Controls.AddRange(new Control[]{prompt,input,paste,help,connect,cancel});
                form.AcceptButton=connect;form.CancelButton=cancel;
                return form.ShowDialog(owner)==DialogResult.OK?input.Text:null;
            }
        }
        public void Dispose(){disposed=true;if(active!=null)active.Cancel();http.Dispose();}
    }
}
