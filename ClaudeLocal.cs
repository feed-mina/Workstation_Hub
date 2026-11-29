using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    internal sealed class ClaudeOutcome {
        internal bool Ok;
        internal string Text;
        internal int Denied;
    }

    internal sealed class ClaudeSubmission {
        internal string SessionId,Model;
        // Completes when Claude Code prints its final result line or exits.
        internal Task<ClaudeOutcome> Completion;
    }

    // Reads the newline-delimited JSON that `claude -p --output-format stream-json` prints.
    internal sealed class ClaudeStream {
        internal string SessionId,Model,Result;
        internal bool Finished,Error;
        internal int Denied;

        internal void Read(string line) {
            if(String.IsNullOrWhiteSpace(line) || line.Length>8*1024*1024)return;
            Dictionary<string,object> row;
            try {row=LocalData.Decode<Dictionary<string,object>>(line);}
            catch(ArgumentException){return;}
            catch(InvalidOperationException){return;}
            if(row==null)return;
            string type=Text(row,"type"),id=Text(row,"session_id");
            if(SessionId==null && id!=null) {
                try {SessionId=DeveloperPreferenceStore.SessionId(id);}
                catch(ArgumentException){}
            }
            if(type=="system" && Text(row,"subtype")=="init" && Model==null)Model=Text(row,"model");
            if(type!="result")return;
            Finished=true;
            object flag,denials;
            Error=row.TryGetValue("is_error",out flag) && flag is bool && (bool)flag;
            Result=Text(row,"result");
            if(row.TryGetValue("permission_denials",out denials)) {
                var list=denials as ICollection;
                if(list!=null)Denied=list.Count;
            }
        }
        static string Text(Dictionary<string,object> row,string key) {
            object value;
            return row.TryGetValue(key,out value)?value as string:null;
        }
    }

    internal static class ClaudeLocal {
        internal const string ReadOnly="읽기만";

        internal static string ModelId(string label) {
            return label!=DeveloperPreferenceStore.ClaudeModels[0] && DeveloperPreferenceStore.ClaudeModels.Contains(label)?label:null;
        }
        internal static string EffortId(string label) {
            return label!=DeveloperPreferenceStore.ClaudeEfforts[0] && DeveloperPreferenceStore.ClaudeEfforts.Contains(label)?label:null;
        }
        // "읽기만" keeps Claude Code's manual mode, where a non-interactive run denies anything that needs approval.
        internal static string PermissionId(string label) {
            return label==DeveloperPreferenceStore.ClaudePermissions[0]?"acceptEdits":"default";
        }
        // Every value comes from a fixed list, so the command line needs no quoting. The request itself goes through stdin.
        internal static string Arguments(string model,string effort,string permission) {
            if(permission!="acceptEdits" && permission!="default")throw new ArgumentException("Claude 권한 단계를 확인하세요.");
            if(model!=null && ModelId(model)==null)throw new ArgumentException("Claude 모델을 확인하세요.");
            if(effort!=null && EffortId(effort)==null)throw new ArgumentException("Claude 생각 깊이를 확인하세요.");
            return "-p --output-format stream-json --verbose --permission-mode "+permission+
                (model==null?"":" --model "+model)+(effort==null?"":" --effort "+effort);
        }

        internal static Task<ClaudeSubmission> Submit(string executable,string folder,string prompt,string model,string effort,string permission,CancellationToken stop) {
            if(String.IsNullOrEmpty(executable) || !File.Exists(executable))throw new InvalidOperationException("Claude Code 프로그램을 설치하고 AI 계정에서 로그인하세요.");
            if(!Directory.Exists(folder))throw new DirectoryNotFoundException("Claude에 연결할 로컬 프로젝트 폴더를 확인하세요.");
            if(String.IsNullOrWhiteSpace(prompt))throw new ArgumentException("보낼 요청문을 입력하세요.");
            string arguments=Arguments(model,effort,permission);
            var accepted=new TaskCompletionSource<ClaudeSubmission>(TaskCreationOptions.RunContinuationsAsynchronously);
            var finished=new TaskCompletionSource<ClaudeOutcome>(TaskCreationOptions.RunContinuationsAsynchronously);
            Task.Run(async ()=>{
                var errors=new StringBuilder();
                try {
                    var info=new ProcessStartInfo(executable,arguments){
                        WorkingDirectory=folder,UseShellExecute=false,CreateNoWindow=true,
                        RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                        StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
                    };
                    using(var process=new Process{StartInfo=info})
                    using(var startup=CancellationTokenSource.CreateLinkedTokenSource(stop)) {
                        startup.CancelAfter(TimeSpan.FromSeconds(90));
                        process.ErrorDataReceived+=(sender,line)=>{
                            if(line.Data==null)return;
                            lock(errors){if(errors.Length<2000)errors.AppendLine(line.Data);}
                        };
                        process.Start();
                        process.BeginErrorReadLine();
                        using(startup.Token.Register(()=>Stop(process))) try {
                            // Write UTF-8 independently of the Windows console ANSI code page, then close stdin so the run starts.
                            var input=new StreamWriter(process.StandardInput.BaseStream,new UTF8Encoding(false));
                            await input.WriteAsync(prompt);
                            await input.FlushAsync();
                            input.Close();
                            var stream=new ClaudeStream();
                            string line;
                            while((line=await process.StandardOutput.ReadLineAsync())!=null) {
                                stream.Read(line);
                                if(stream.SessionId!=null && !accepted.Task.IsCompleted) {
                                    startup.CancelAfter(Timeout.Infinite);
                                    accepted.TrySetResult(new ClaudeSubmission{SessionId=stream.SessionId,Model=stream.Model,Completion=finished.Task});
                                }
                                if(stream.Finished)break;
                            }
                            // After a natural exit, the second wait lets the remaining error lines arrive.
                            if(!stream.Finished && process.WaitForExit(3000))process.WaitForExit();
                            if(!accepted.Task.IsCompleted) {
                                string detail;
                                lock(errors){detail=errors.ToString().Trim();}
                                if(stream.Finished && !String.IsNullOrWhiteSpace(stream.Result))detail=stream.Result;
                                throw new InvalidOperationException("Claude Code가 대화를 시작하지 못했습니다. AI 계정에서 로그인과 버전을 확인하세요."+
                                    (detail.Length==0?"":"\r\n"+DeveloperResult.Limit(detail,600)));
                            }
                            finished.TrySetResult(stream.Finished?
                                new ClaudeOutcome{Ok=!stream.Error,Text=stream.Result,Denied=stream.Denied}:
                                new ClaudeOutcome{Text="Claude Code가 결과를 보내지 않고 끝났습니다. 터미널에서 대화를 이어 열어 확인하세요."});
                        } finally {Stop(process);}
                    }
                }catch(Exception ex) {
                    accepted.TrySetException(ex is InvalidOperationException?ex:
                        new InvalidOperationException("Claude Code를 실행하지 못했습니다. 설치와 로그인을 확인하세요.",ex));
                    finished.TrySetResult(new ClaudeOutcome{Text="Claude Code 연결이 끊겼습니다. 터미널에서 대화를 이어 열어 확인하세요."});
                }
            });
            return accepted.Task;
        }

        // Continues a conversation in a visible terminal, where Claude Code asks the user for each permission.
        internal static void OpenTerminal(string executable,string folder,string session) {
            if(String.IsNullOrEmpty(executable) || !File.Exists(executable) || executable.Contains("\""))
                throw new InvalidOperationException("Claude Code 프로그램을 설치하고 AI 계정에서 로그인하세요.");
            if(!Directory.Exists(folder))throw new DirectoryNotFoundException("이어 열 로컬 프로젝트 폴더를 확인하세요.");
            string resume=session==null?"--continue":"--resume "+DeveloperPreferenceStore.SessionId(session);
            using(var opened=Process.Start(new ProcessStartInfo("cmd.exe","/k \"\""+executable+"\" "+resume+"\""){
                WorkingDirectory=folder,UseShellExecute=true
            })){}
        }

        static void Stop(Process process) {
            try {if(!process.HasExited)process.Kill();}
            catch(InvalidOperationException){}
            catch(Win32Exception){}
        }
    }
}
