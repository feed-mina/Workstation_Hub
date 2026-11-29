using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    internal static class ClaudeUsageCapture {
        static int Main(string[] args) {
            if(args.Length==0 || !Path.IsPathRooted(args[0]) || !File.Exists(args[0]))return 1;
            bool quiet=args.Length>1 && args[1]=="--quiet";
            try {
                Console.InputEncoding=new UTF8Encoding(false);
                Console.OutputEncoding=new UTF8Encoding(false);
                var input=new StringBuilder();
                var buffer=new char[4096];
                int read;
                while((read=Console.In.Read(buffer,0,buffer.Length))>0) {
                    if(input.Length+read>1024*1024)return 1;
                    input.Append(buffer,0,read);
                }
                var data=LocalData.Decode<Dictionary<string,object>>(input.ToString());
                var limits=AiUsageData.Object(data,"rate_limits");
                if(limits==null)return 0;
                long checkedAt=AiUsageData.Now;
                var windows=AiUsageData.ClaudeWindows(limits);
                if(!quiet && windows.Length>0)Console.WriteLine("Claude Code · "+String.Join(" / ",windows.Select(w=>
                    (w.minutes==300?"5시간 ":"주간 ")+w.remaining.ToString("0.#")+"% 남음")));

                string folder=AiUsageData.ClaudeFolder;
                string enabled=Path.Combine(folder,AiUsageData.ClaudeGenerationFile);
                if(!File.Exists(enabled))return 0;
                string generation=File.ReadAllText(enabled);
                Guid marker;
                if(!Guid.TryParseExact(generation,"N",out marker))return 0;
                string account=ReadAccount(args[0]);
                if(account==null)return 0;
                Save(folder,enabled,new ClaudeUsageRecord{generation=generation,account=account,checkedAt=checkedAt,windows=windows});
                return 0;
            }catch(IOException){return 1;}
            catch(UnauthorizedAccessException){return 1;}
            catch(ArgumentException){return 1;}
            catch(Win32Exception){return 1;}
            catch(InvalidOperationException){return 1;}
            catch(AggregateException){return 1;}
        }

        static string ReadAccount(string executable) {
            var info=new ProcessStartInfo(executable,"auth status --json"){
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,
                StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
            };
            using(var process=Process.Start(info)) {
                if(process==null)return null;
                var output=process.StandardOutput.ReadToEndAsync();
                var error=process.StandardError.ReadToEndAsync();
                if(!process.WaitForExit(3000)) {
                    try{process.Kill();}catch(InvalidOperationException){}catch(Win32Exception){}
                    return null;
                }
                if(process.ExitCode!=0 || !Task.WaitAll(new[]{output,error},500) || output.Result.Length>24000)return null;
                return AiUsageData.ClaudeAccount(LocalData.Decode<Dictionary<string,object>>(output.Result));
            }
        }

        static void Save(string folder,string enabled,ClaudeUsageRecord value) {
            using(var gate=new Mutex(false,@"Local\MinaDesk.WorkstationHub.ClaudeUsage.v1")) {
                try{if(!gate.WaitOne(350))return;}catch(AbandonedMutexException){}
                try {
                    if(!File.Exists(enabled) || File.ReadAllText(enabled)!=value.generation)return;
                    string target=Path.Combine(folder,AiUsageData.ClaudeUsageFile);
                    ClaudeUsageRecord previous=null;
                    try{previous=LocalData.Read<ClaudeUsageRecord>(target,()=>null);}
                    catch(ArgumentException){}catch(InvalidOperationException){}
                    if(previous!=null && previous.generation==value.generation && previous.checkedAt>value.checkedAt)return;
                    LocalData.Write(target,value);
                } finally {gate.ReleaseMutex();}
            }
        }
    }
}
