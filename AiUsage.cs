using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    internal sealed class AiUsage : IDisposable {
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern int GetCurrentPackageFullName(ref uint length,IntPtr name);
        const string CaptureAlias="workstation-hub-claude-usage.exe";
        static readonly UsageWindow[] Empty=new UsageWindow[0];
        readonly AiAccounts accounts;
        readonly string workingDirectory,claudeFolder;
        readonly Action changed;
        readonly CancellationTokenSource lifetime=new CancellationTokenSource();
        readonly string generationPath,usagePath,resetPath;
        UsageWindow[] codexWindows=Empty;
        DailyUsage[] codexActivity;
        ClaudeUsageRecord claudeUsage;
        ClaudeResetRecord claudeReset;
        string codexAccount,claudeAccount,codexStatus,claudeStatus,claudeSignature;
        int? codexResets;
        long? codexCheckedAt;
        DateTime nextProbe;
        bool refreshing,disposed;
        int codexVersion,claudeVersion;

        internal AiUsage(AiAccounts accounts,string workingDirectory,Action changed) {
            this.accounts=accounts;this.workingDirectory=workingDirectory;this.changed=changed;
            // Claude Code runs outside the Hub's Store package and must see the same files.
            claudeFolder=AiUsageData.ClaudeFolder;
            generationPath=Path.Combine(claudeFolder,AiUsageData.ClaudeGenerationFile);
            usagePath=Path.Combine(claudeFolder,AiUsageData.ClaudeUsageFile);
            resetPath=Path.Combine(claudeFolder,AiUsageData.ClaudeResetFile);
        }

        internal object Snapshot() {
            bool codexLinked=accounts.Linked("gpt"),claudeLinked=accounts.Linked("claude");
            return new {kind="ai-usage-state",busy=refreshing,providers=new[]{
                new {id="codex",status=codexLinked?codexStatus??"조회 대기":"연결 필요",checkedAt=codexLinked?codexCheckedAt:null,
                    windows=codexLinked?codexWindows:Empty,activity=codexLinked?codexActivity:null,reset=codexLinked?codexResets:null,resetAt=(long?)null,manual=false,linked=codexLinked},
                new {id="claude",status=claudeLinked?claudeStatus??"확인 대기":"연결 필요",checkedAt=claudeLinked && claudeUsage!=null?(long?)claudeUsage.checkedAt:null,
                    windows=claudeLinked && claudeUsage!=null?claudeUsage.windows:Empty,activity=(DailyUsage[])null,reset=claudeLinked && claudeReset!=null?(int?)claudeReset.count:null,
                    resetAt=claudeLinked && claudeReset!=null?(long?)claudeReset.checkedAt:null,manual=claudeLinked && claudeAccount!=null,linked=claudeLinked}
            }};
        }

        internal async Task Refresh(bool force) {
            if(disposed)return;
            if(ReadClaude())changed();
            if(refreshing || (!force && DateTime.UtcNow<nextProbe) || (!accounts.Linked("gpt") && !accounts.Linked("claude")))return;
            nextProbe=DateTime.UtcNow.AddMinutes(5);
            refreshing=true;changed();
            try {await Task.WhenAll(RefreshCodex(),RefreshClaude());}
            finally {refreshing=false;if(!disposed)changed();}
        }

        async Task RefreshCodex() {
            if(!accounts.Linked("gpt"))return;
            int version=codexVersion;
            Dictionary<string,object> account=null,response=null,activity=null;
            string status=null;
            try {
                await Task.Run(async ()=>{
                    string executable=AiCli.Find("gpt");
                    if(executable==null){status="Codex CLI 설치 필요";return;}
                    await CodexLocal.ReadUsage(executable,workingDirectory,value=>account=value,value=>response=value,value=>activity=value,lifetime.Token);
                });
            }catch(Exception){status="조회 실패";}
            if(disposed || version!=codexVersion || !accounts.Linked("gpt"))return;

            string type=AiUsageData.Text(account,"type");
            string identity=AiUsageData.AccountKey(AiUsageData.Text(account,"email"),AiUsageData.Text(account,"planType"));
            if(identity==null || identity!=codexAccount)ClearCodex();
            codexAccount=identity;
            codexActivity=AiUsageData.CodexActivity(activity);
            if(response!=null) {
                codexWindows=AiUsageData.CodexWindows(response);
                codexResets=AiUsageData.CodexResets(response);
                codexCheckedAt=AiUsageData.Now;
                codexStatus="자동 조회";
            }else if(status!=null || type=="chatgpt")codexStatus=codexCheckedAt.HasValue?"한도 조회 실패 · 이전 값":status??"한도 조회 실패";
            else codexStatus=type==null?"Codex 로그인 필요":"ChatGPT 구독 로그인 필요";
            changed();
        }

        async Task RefreshClaude() {
            if(!accounts.Linked("claude"))return;
            int version=claudeVersion;
            string identity=null;
            var status=AiLoginStatus.Unknown;
            try {status=await Task.Run(()=>accounts.CheckStatus("claude",out identity));}
            catch(IOException){}catch(UnauthorizedAccessException){}catch(InvalidOperationException){}
            if(disposed || version!=claudeVersion || !accounts.Linked("claude"))return;
            if(identity!=claudeAccount) {
                claudeUsage=null;claudeReset=null;claudeSignature=null;
                var previous=ReadSmall<ClaudeResetRecord>(resetPath);
                if(identity!=null && previous!=null && previous.account==identity && previous.count>=0 && previous.checkedAt>0 && previous.checkedAt<=AiUsageData.Now)
                    claudeReset=previous;
                else if(identity!=null && previous!=null)DeleteLocal(resetPath);
            }
            claudeAccount=identity;
            if(identity!=null)ReadClaude();
            else switch(status) {
                case AiLoginStatus.MissingCli:claudeStatus="Claude Code 설치 필요";break;
                case AiLoginStatus.SignedOut:claudeStatus="Claude 로그인 필요";break;
                case AiLoginStatus.OtherAuth:claudeStatus="Claude 구독 로그인 필요";break;
                default:claudeStatus="Claude 계정 확인 필요";break;
            }
            changed();
        }

        bool ReadClaude() {
            if(claudeAccount==null || !accounts.Linked("claude"))return false;
            string marker=ReadText(generationPath);
            var record=marker==null?null:ReadSmall<ClaudeUsageRecord>(usagePath);
            if(record!=null && (record.generation!=marker || record.account!=claudeAccount || record.checkedAt<=0 || record.checkedAt>AiUsageData.Now+30 || record.windows==null))record=null;
            if(record!=null)record.windows=record.windows.Where(window=>window!=null && (window.minutes==300 || window.minutes==10080) &&
                window.remaining>=0 && window.remaining<=100 && (!window.resetsAt.HasValue || (window.resetsAt>0 && window.resetsAt<=253402300799))).ToArray();
            string status=marker==null?"상태 줄 연결 필요":record==null?"Claude Code 첫 수신 대기":
                AiUsageData.Now-record.checkedAt>=600?"Claude Code · 이전 수신값":"Claude Code 수신";
            string signature=record==null?null:LocalData.Encode(record);
            if(status==claudeStatus && signature==claudeSignature)return false;
            claudeUsage=record;claudeStatus=status;claudeSignature=signature;
            return true;
        }

        internal object PrepareClaude() {
            if(!accounts.Linked("claude"))throw new InvalidOperationException("개발자 컨트롤의 AI 계정에서 Claude Code를 먼저 연결하세요.");
            string cli=AiCli.Find("claude");
            if(cli==null)throw new InvalidOperationException("Claude Code를 설치한 뒤 연결하세요.");
            string source=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ClaudeUsageCapture.exe");
            if(!File.Exists(source))throw new InvalidOperationException("앱 폴더에 Claude 사용량 수집기가 없습니다. 최신 Workstation Hub를 설치하세요.");
            uint length=0;
            string command=GetCurrentPackageFullName(ref length,IntPtr.Zero)==122?CaptureAlias:source;
            Directory.CreateDirectory(claudeFolder);
            if(!File.Exists(generationPath))File.WriteAllText(generationPath,Guid.NewGuid().ToString("N"));
            if(ReadClaude())changed();
            string bash=BashArgument(command)+" "+BashArgument(cli);
            string power="& "+PowerShellArgument(command)+" "+PowerShellArgument(cli);
            return new {kind="ai-usage-setup",bash=SettingsSnippet(bash),power=SettingsSnippet(power),bashCommand=bash,powerCommand=power};
        }

        static string BashArgument(string path) {return "'"+path.Replace('\\','/').Replace("'","'\\''")+"'";}
        static string PowerShellArgument(string path) {return "'"+path.Replace("'","''")+"'";}
        static string SettingsSnippet(string command) {return LocalData.Encode(new {statusLine=new {type="command",command}});}

        internal void SaveManual(string input) {
            if(!accounts.Linked("claude") || claudeAccount==null)throw new InvalidOperationException("Claude 계정을 먼저 확인하세요.");
            if(input==null){DeleteLocal(resetPath);claudeReset=null;changed();return;}
            int count;
            if(!Int32.TryParse(input,NumberStyles.None,CultureInfo.InvariantCulture,out count))throw new ArgumentException("남은 횟수를 0 이상의 정수로 입력하세요.");
            var record=new ClaudeResetRecord{account=claudeAccount,checkedAt=AiUsageData.Now,count=count};
            LocalData.Write(resetPath,record);
            claudeReset=record;changed();
        }

        internal void AccountChanged(string provider) {
            if(provider=="gpt"){++codexVersion;ClearCodex();codexStatus=null;}
            else if(provider=="claude") {
                ++claudeVersion;claudeAccount=null;claudeUsage=null;claudeReset=null;claudeSignature=null;claudeStatus=null;
                if(!accounts.Linked("claude")) {
                    DeleteLocal(generationPath);DeleteLocal(usagePath);DeleteLocal(resetPath);
                }
            }
            nextProbe=DateTime.MinValue;
            changed();
        }

        void ClearCodex(){codexAccount=null;codexWindows=Empty;codexActivity=null;codexResets=null;codexCheckedAt=null;}
        static void DeleteLocal(string file) {
            if(File.Exists(file))File.Delete(file);
            if(File.Exists(file+".bak"))File.Delete(file+".bak");
        }
        static T ReadSmall<T>(string path) where T:class {
            string text=ReadText(path);
            if(text==null)return null;
            try{return LocalData.Decode<T>(text);}catch(ArgumentException){return null;}catch(InvalidOperationException){return null;}
        }
        static string ReadText(string path) {
            try{return File.Exists(path) && new FileInfo(path).Length<=32000?File.ReadAllText(path):null;}
            catch(IOException){return null;}catch(UnauthorizedAccessException){return null;}
        }
        public void Dispose(){disposed=true;lifetime.Cancel();}
    }
}
