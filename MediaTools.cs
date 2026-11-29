using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    internal sealed class MediaInfo {
        internal double Seconds;
        internal bool Image;
        internal DateTime? CapturedUtc;
    }
    internal static class MediaTools {
        internal const string TenMinuteClips="clips10";
        const int TargetSeconds=600;
        const int FramesPerSecond=24;
        const string FitFrame="scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1";
        internal static readonly HashSet<string> ImageExtensions=new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".jpg", ".jpeg", ".png" };
        internal static readonly HashSet<string> VideoExtensions=new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp4", ".mov", ".mkv", ".m4v" };
        internal static bool Supported(string file) { string extension=Path.GetExtension(file);return ImageExtensions.Contains(extension)||VideoExtensions.Contains(extension); }
        internal static async Task<string> Run(string executable,string arguments,int seconds,CancellationToken cancel) {
            if(!File.Exists(executable))throw new FileNotFoundException("설정에서 ffmpeg.exe 위치를 지정하세요.");
            using(var process=new Process { StartInfo=new ProcessStartInfo(executable,arguments) { UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true } })
            using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(cancel)) {
                timeout.CancelAfter(TimeSpan.FromSeconds(seconds));
                process.Start();
                var output=process.StandardOutput.ReadToEndAsync();
                var error=process.StandardError.ReadToEndAsync();
                try {
                    while(!process.HasExited) await Task.Delay(150,timeout.Token);
                    string text=await output;
                    await error;
                    if(process.ExitCode!=0)throw new IOException("영상 도구 실행 실패 · 코덱과 파일을 확인하세요. 종료 코드 "+process.ExitCode);
                    return text;
                } catch {
                    try {
                        if(!process.HasExited) {
                            process.Kill();
                            process.WaitForExit(5000);
                        }
                    } catch(InvalidOperationException) {}
                    throw;
                }
            }
        }
        internal static async Task<MediaInfo> Probe(string ffmpeg,string file,CancellationToken cancel,bool videoDuration=false) {
            string probe=Path.Combine(Path.GetDirectoryName(ffmpeg??"")??"","ffprobe.exe");
            string select=videoDuration?" -select_streams V:0":"";
            string text=await Run(probe,"-v error"+select+" -show_format -show_streams -of json "+ProjectLauncher.Quote(file),45,cancel);
            var root=LocalData.Decode<Dictionary<string,object>>(text);
            var streams=((IEnumerable)root["streams"]).Cast<Dictionary<string,object>>().ToList();
            if(!streams.Any(s=>s.ContainsKey("codec_type")&&(string)s["codec_type"]=="video"))throw new IOException("영상 또는 사진 화면을 찾을 수 없습니다.");
            var format=(Dictionary<string,object>)root["format"];
            double length=Duration(format);
            if(videoDuration) {
                var stream=streams[0];
                double videoLength=Duration(stream);
                object streamTags,tagDuration;
                TimeSpan taggedLength;
                if(videoLength<=0 && stream.TryGetValue("tags",out streamTags) && ((Dictionary<string,object>)streamTags).TryGetValue("DURATION",out tagDuration)) {
                    string value=Convert.ToString(tagDuration).Trim();
                    int point=value.IndexOf('.');
                    // Matroska's duration tag can have nine fractional digits, while TimeSpan accepts seven.
                    if(point>=0 && value.Length>point+8)value=value.Substring(0,point+8);
                    if(TimeSpan.TryParse(value,CultureInfo.InvariantCulture,out taggedLength))videoLength=taggedLength.TotalSeconds;
                }
                if(videoLength>0)length=videoLength;
            }
            bool image=ImageExtensions.Contains(Path.GetExtension(file));
            if(!image && (length<=0 || Double.IsInfinity(length) || Double.IsNaN(length)))throw new IOException("영상 재생 길이를 확인할 수 없습니다.");
            DateTimeOffset captured;
            DateTime? utc=null;
            object tags,creation;
            if(format.TryGetValue("tags",out tags) && ((Dictionary<string,object>)tags).TryGetValue("creation_time",out creation) && DateTimeOffset.TryParse(Convert.ToString(creation),CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out captured))utc=captured.UtcDateTime;
            return new MediaInfo { Seconds=length,Image=image,CapturedUtc=utc };
        }
        static double Duration(Dictionary<string,object> metadata) {
            object value;
            double seconds;
            return metadata.TryGetValue("duration",out value) && Double.TryParse(Convert.ToString(value),NumberStyles.Float,CultureInfo.InvariantCulture,out seconds)
                && seconds>0 && !Double.IsInfinity(seconds)?seconds:0;
        }

        internal static DateTime? FilenameTime(string name) {
            var match=Regex.Match(name,@"(?<!\d)(\d{8})[-_](\d{6})(?!\d)");
            DateTime value;
            return match.Success && DateTime.TryParseExact(match.Groups[1].Value+match.Groups[2].Value,"yyyyMMddHHmmss",CultureInfo.InvariantCulture,DateTimeStyles.AssumeLocal,out value)?(DateTime?)value.ToUniversalTime():null;
        }
        internal static async Task Render(SmartSettings settings,ArchiveJob job,IList<ArchiveItem> items,CancellationToken cancel) {
            var ordered=items.OrderBy(i=>i.CapturedUtc).ThenBy(i=>i.OriginalName,StringComparer.OrdinalIgnoreCase).ToList();
            if(ordered.Count==0)throw new IOException("편집할 원본이 없습니다.");
            bool photos=job.Mode=="images10";
            bool tenMinuteClips=job.Mode==TenMinuteClips;
            if(photos && ordered.Any(i=>!i.Image))throw new IOException("하루 10분 사진 모드에는 사진 원본만 선택하세요.");
            if((job.Mode=="clips" || tenMinuteClips) && ordered.Any(i=>i.Image))throw new IOException("클립 모드에는 영상 원본만 선택하세요.");

            string folder=Path.Combine(settings.Archive,"완성 영상");
            Directory.CreateDirectory(folder);
            string final=Path.Combine(folder,job.Id+".mp4");
            string temporary=Path.Combine(folder,job.Id+".part.mp4");
            string list=Path.Combine(folder,job.Id+".txt");
            try {
                if(tenMinuteClips) {
                    await RenderTenMinuteClips(settings.Ffmpeg,ordered,Path.Combine(folder,job.Id+".clips"),temporary,cancel);
                } else {
                    var lines=new List<string> { "ffconcat version 1.0" };
                    foreach(var item in ordered) {
                        // Quote ffconcat paths separately from process arguments.
                        lines.Add("file '"+item.Path.Replace("\\","/").Replace("'","'\\''")+"'");
                        if(photos)lines.Add("duration "+(TargetSeconds/(double)ordered.Count).ToString("R",CultureInfo.InvariantCulture));
                    }
                    if(photos)lines.Add(lines[lines.Count-2]);
                    File.WriteAllLines(list,lines,new UTF8Encoding(false));
                    string options=photos?" -t "+TargetSeconds:"";
                    await Run(settings.Ffmpeg,"-nostdin -hide_banner -loglevel error -y -f concat -safe 0 -i "+ProjectLauncher.Quote(list)+options+" -an -vf "+ProjectLauncher.Quote("scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24")+" -fps_mode cfr -c:v libx264 -preset veryfast -pix_fmt yuv420p -movflags +faststart "+ProjectLauncher.Quote(temporary),7200,cancel);
                }
                var info=await Probe(settings.Ffmpeg,temporary,cancel,tenMinuteClips);
                double tolerance=tenMinuteClips?1.0/FramesPerSecond:1;
                if((photos || tenMinuteClips) && Math.Abs(info.Seconds-TargetSeconds)>tolerance)
                    throw new IOException("완성 영상의 10분 길이 검사를 통과하지 못했습니다. 실제 길이 "+info.Seconds.ToString("0.###",CultureInfo.InvariantCulture)+"초");
                cancel.ThrowIfCancellationRequested();
                if(File.Exists(final))File.Replace(temporary,final,null);else File.Move(temporary,final);
                job.Output=final;
            } finally {
                if(File.Exists(list))File.Delete(list);
                if(File.Exists(temporary))File.Delete(temporary);
            }
        }

        static async Task RenderTenMinuteClips(string ffmpeg,IList<ArchiveItem> items,string folder,string output,CancellationToken cancel) {
            const int targetFrames=TargetSeconds*FramesPerSecond;
            if(items.Count>targetFrames)throw new IOException("10분 영상에 넣을 수 있는 원본은 "+targetFrames+"개까지입니다.");

            var lengths=new List<double>();
            foreach(var item in items) {
                cancel.ThrowIfCancellationRequested();
                var media=await Probe(ffmpeg,item.Path,cancel,true);
                lengths.Add(media.Seconds);
            }
            double totalSeconds=lengths.Sum();
            int cycleFrames=Math.Max(items.Count,(int)Math.Round(Math.Min(totalSeconds,TargetSeconds)*FramesPerSecond));
            var frameCounts=new List<int>();
            var files=new List<string>();
            Directory.CreateDirectory(folder);
            try {
                double elapsed=0;
                int assigned=0;
                for(int i=0;i<items.Count;i++) {
                    cancel.ThrowIfCancellationRequested();
                    elapsed+=lengths[i];
                    // Round cumulative boundaries and leave at least one frame for every clip.
                    int boundary=(int)Math.Round(elapsed/totalSeconds*cycleFrames);
                    boundary=Math.Max(assigned+1,Math.Min(boundary,cycleFrames-(items.Count-i-1)));
                    int frames=boundary-assigned;
                    assigned=boundary;
                    string name=i.ToString("D5",CultureInfo.InvariantCulture)+".mp4";
                    double rate=totalSeconds>TargetSeconds?frames/(FramesPerSecond*lengths[i]):1;
                    string filter="settb=AVTB,setpts=(PTS-STARTPTS)*"+rate.ToString("R",CultureInfo.InvariantCulture)
                        +",fps=24:start_time=0:round=up:eof_action=pass,"+FitFrame+",tpad=stop_mode=clone:stop="+frames;
                    string args="-nostdin -hide_banner -loglevel error -xerror -y -i "+ProjectLauncher.Quote(items[i].Path)
                        +" -map 0:V:0 -map_metadata -1 -an -vf "+ProjectLauncher.Quote(filter)+" -frames:v "+frames
                        +" -fps_mode cfr -c:v libx264 -preset veryfast -bf 0 -pix_fmt yuv420p -video_track_timescale 24000 "
                        +ProjectLauncher.Quote(Path.Combine(folder,name));
                    await Run(ffmpeg,args,7200,cancel);
                    frameCounts.Add(frames);
                    files.Add(name);
                }

                string list=Path.Combine(folder,"clips.txt");
                var lines=new List<string> { "ffconcat version 1.0" };
                int totalFrames=0;
                // Repeat the normalized clips when short. Use cumulative offsets to avoid rounding drift at each join.
                for(int i=0;totalFrames<targetFrames;i=(i+1)%files.Count) {
                    decimal start=Math.Round(totalFrames*1000000m/FramesPerSecond);
                    totalFrames+=frameCounts[i];
                    decimal end=Math.Round(totalFrames*1000000m/FramesPerSecond);
                    lines.Add("file "+files[i]);
                    lines.Add("duration "+((end-start)/1000000m).ToString("F6",CultureInfo.InvariantCulture));
                }
                File.WriteAllLines(list,lines,new UTF8Encoding(false));
                await Run(ffmpeg,"-nostdin -hide_banner -loglevel error -y -f concat -i "+ProjectLauncher.Quote(list)
                    +" -map 0:v:0 -c:v copy -frames:v "+targetFrames+" -movflags +faststart "+ProjectLauncher.Quote(output),7200,cancel);
            } finally { Directory.Delete(folder,true); }
        }
    }
}
