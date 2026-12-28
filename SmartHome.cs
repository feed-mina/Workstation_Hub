using System;
using System.Diagnostics;
using System.Drawing;
using Microsoft.Web.WebView2.Core;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MinaDesk {
    internal sealed class SmartHome : IDisposable {
        readonly string configFile;
        readonly Action changed;
        readonly Action<string,string> log;
        readonly Func<string> theme;
        readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer { Interval=6000 };
        readonly CancellationTokenSource stop=new CancellationTokenSource();
        readonly YouTubeArchive youtube=new YouTubeArchive();
        readonly SpeakerReservations reservations=new SpeakerReservations();
        HomeAssistantClient ha=new HomeAssistantClient();
        ArchiveEngine archive;
        SmartSettings config;
        bool polling,configuring,disposed,executing;
        Form settingsOwner;
        string settingsRoomId;
        readonly Func<Task<CoreWebView2Environment>> environment;
        readonly Action<string> openYouTube;
        YouTubePlayerWindow player;
        RoomBinding speakerRoom;
        DateTime speakerRequested;
        string speakerBaseline, speakerState, speakerTitle;
        bool speakerStarted, speakerStopping;
        string error="";
        internal string DashboardAddress {
            get {
                try {return String.IsNullOrWhiteSpace(config.HaTokenProtected)?null:HomeAssistantClient.BaseAddress(config.HaAddress).AbsoluteUri;}
                catch(ArgumentException){return null;}catch(UriFormatException){return null;}
            }
        }
        internal SmartHome(string data,Action stateChanged,Action<string,string> writeLog,Func<string> currentTheme,Func<Task<CoreWebView2Environment>> environment,Action<string> openYouTube) {
            this.environment=environment;this.openYouTube=openYouTube;
            changed=stateChanged;log=writeLog;theme=currentTheme;configFile=Path.Combine(data,"smart-home.json");
            try { config=LocalData.Read(configFile,()=>SmartSettings.New(data)); }
            catch { config=SmartSettings.New(data);error="스마트홈 설정을 읽지 못했습니다. 설정을 확인하세요."; }
            try { archive=new ArchiveEngine(data,()=>config,changed,Save,message=>log("영상 보관",message),youtube); }
            catch { error="영상 보관 기록을 읽지 못했습니다. 원본과 기록 백업을 확인하세요."; }
            timer.Tick+=async(s,e)=>await Tick();timer.Start();
        }
        void Save() { LocalData.Write(configFile,config); }
        async Task Tick() {
            if(disposed||configuring||polling||executing)return;
            polling=true;
            try {
                var current=ha;var configuration=config;
                await current.Refresh(configuration,stop.Token);
                if(disposed || current!=ha || configuring)return;
                if(configuration.Rooms.Any(room=>SpeakerReservations.AppliesTo(configuration,room.Speaker)))
                    await reservations.RefreshTimes(current,configuration,stop.Token);
                if(disposed || current!=ha || configuring)return;
                UpdateSpeaker();
                if(settingsOwner!=null || executing)return;
                if(config.CaptureCamera && archive!=null) {
                    foreach(var room in config.Rooms.Where(r=>!String.IsNullOrEmpty(r.Camera))) {
                        if(settingsOwner!=null || executing)return;
                        try { await archive.Capture(room.Id,await ha.Camera(config,room.Camera,stop.Token),DateTime.UtcNow,stop.Token); }
                        catch(OperationCanceledException) { throw; }
                        catch { error="카메라 사진 수집에 빈 구간이 생겼습니다. 연결 상태를 확인하세요."; }
                    }
                }
                if(archive!=null && settingsOwner==null && !executing) {
                    // A long render/upload must not stop HA state refresh or the independent capture timer.
                    var work=archive.Tick();
                    if(work.IsCompleted)await work;
                }
            } catch(OperationCanceledException) {}
            catch { error="스마트홈 연결과 영상 설정을 확인하세요."; }
            finally { polling=false;if(!disposed) { changed();OpenPendingSettings(); } }
        }
        internal object Snapshot() {
            // Until a room shows the card, every room with a speaker asks for the reservation speaker.
            bool reservationRoom=config.Rooms.Any(r=>SpeakerReservations.AppliesTo(config,r.Speaker));
            return new {
                status=ha.Status,updatedUtc=ha.UpdatedUtc.HasValue?ha.UpdatedUtc.Value.ToString("o"):null,error,
                connected=ha.UpdatedUtc.HasValue,busy=executing,archive=archive==null?null:archive.Snapshot(),
                watch=config.WatchFolder,daily=config.DailyJobs,autoUpload=config.AutoUpload,capture=config.CaptureCamera,videoMode=config.VideoMode,
                // playbackOutputs tells the shared screen that this host can route sound; the phone app does not set it.
                youtubeConnected=!String.IsNullOrEmpty(config.OAuthTokensProtected),playbackOutputs=true,
                playback=player!=null?new {mode="video",state=player.PlaybackState,title=player.CurrentTitle,room=(string)null,output=player.OutputLabel}:
                    speakerRoom!=null?new {mode="speaker",state=speakerState,title=speakerTitle,room=speakerRoom.Name,output=(string)null}:null,
                stopPlayback=player!=null || speakerRoom!=null && ha.CanStopMusic(speakerRoom.Speaker),
                rooms=config.Rooms.Select(r=> {
                    string playbackIssue=ha.MusicPlaybackIssue(r.Speaker);
                    return new {
                        id=r.Id,name=r.Name,vacuum=ha.View(r.Vacuum),speaker=ha.SpeakerView(r.Speaker),window=ha.View(r.Window),dryer=ha.View(r.Dryer),camera=ha.View(r.Camera),
                        speakerReservations=reservations.Build(ha,config,r.Speaker,DateTimeOffset.UtcNow),
                        reservationSetup=!reservationRoom && !String.IsNullOrEmpty(r.Speaker),
                        lamp=ha.LampView(r.Lamp),ac=ha.ClimateView(r.Climate),cameraPreview=!String.IsNullOrEmpty(r.Camera),
                        start=ha.Can(r.Vacuum,8192),pause=ha.Can(r.Vacuum,4),home=ha.Can(r.Vacuum,16),roomClean=ha.ScriptReady(r.CleanScript),
                        playMusic=playbackIssue==null,playbackIssue,
                        youtubeSources=YouTubeSource.ForRoom(r).Select(link=> {
                            string video,list,type;
                            return new {id=link.Id,name=link.Name,video=link.TryVideo(out video,out list),
                                audio=link.MusicAddress(link.Id.StartsWith("legacy-",StringComparison.Ordinal),out type)!=null,
                                computerAudio=link.MusicBrowserAddress()!=null};
                        }).ToArray()
                    };
                }).ToArray()
            };
        }
        internal void Configure(Form owner,string roomId=null) {
            if(disposed || configuring || owner.IsDisposed)return;
            if(polling || executing) { settingsOwner=owner;settingsRoomId=roomId;return; }
            if(archive!=null && archive.Busy) { MessageBox.Show(owner,"영상 작업이 끝난 뒤 설정을 바꿔 주세요.","영상 작업 중");return; }
            configuring=true;
            try {
                using(var dialog=new SmartSettingsDialog(owner,config,youtube,theme(),ha,roomId)) {
                    if(dialog.ShowDialog(owner)!=DialogResult.OK)return;
                    LocalData.Write(configFile,dialog.Value);
                    if(config.HaAddress!=dialog.Value.HaAddress)ClearSpeaker();
                    config=dialog.Value;
                    var previous=ha;ha=new HomeAssistantClient();previous.Dispose();error="";
                }
            } catch(Exception ex) { MessageBox.Show(owner,ex.Message,"스마트홈 설정"); }
            finally { configuring=false;if(!disposed)changed(); }
        }
        void OpenPendingSettings() {
            if(polling || executing || settingsOwner==null)return;
            var owner=settingsOwner;settingsOwner=null;
            string roomId=settingsRoomId;settingsRoomId=null;
            if(owner.IsDisposed || !owner.IsHandleCreated)return;
            owner.BeginInvoke(new Action(()=>Configure(owner,roomId)));
        }
        internal async Task<string> Execute(Form owner,string action,string roomId,string id) {
            if(action=="camera-shot")return await TakeRoomPicture((DeskWindow)owner,roomId,id);
            if(configuring || executing)throw new InvalidOperationException("현재 요청을 마친 뒤 다시 눌러 주세요.");
            executing=true;changed();
            try { return await ExecuteOne(owner,action,roomId,id); }
            finally { executing=false;if(!disposed) { changed();OpenPendingSettings(); } }
        }
        async Task<string> TakeRoomPicture(DeskWindow owner,string roomId,string requestId) {
            string image=null,failure=null;
            bool started=false;
            try {
                if(configuring || executing)throw new InvalidOperationException("현재 요청을 마친 뒤 다시 눌러 주세요.");
                var room=config.Rooms.FirstOrDefault(r=>r.Id==roomId);
                if(room==null)throw new InvalidOperationException("선택한 방의 CCTV 연결을 확인하세요.");
                executing=true;started=true;changed();
                using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(stop.Token)) {
                    timeout.CancelAfter(TimeSpan.FromSeconds(12));
                    // Keep base64 and its message envelope within the WebView serializer limit.
                    byte[] photo=await ha.Camera(config,room.Camera,timeout.Token,1400*1024);
                    string format=photo.Length>3 && photo[0]==0xff && photo[1]==0xd8 && photo[2]==0xff?"jpeg":
                        photo.Length>8 && photo.Take(8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10})?"png":null;
                    if(format==null)throw new IOException("CCTV가 JPEG 또는 PNG 사진을 반환하지 않았습니다.");
                    image="data:image/"+format+";base64,"+Convert.ToBase64String(photo);
                }
            } catch(OperationCanceledException) { failure="CCTV 응답이 늦습니다. 연결을 확인해 주세요."; }
            catch(Exception ex) { failure=ex is System.Net.Http.HttpRequestException?"CCTV에서 사진을 가져올 수 없습니다.":ex.Message; }
            finally {
                if(started) {
                    executing=false;
                    if(!disposed) { changed();OpenPendingSettings(); }
                }
            }
            if(!disposed && !owner.IsDisposed)owner.Send(new {kind="room-camera",roomId,requestId,image,error=failure});
            return failure??"CCTV 현재 사진을 불러왔습니다.";
        }
        async Task<string> ExecuteOne(Form owner,string action,string roomId,string id) {
            var room=config.Rooms.FirstOrDefault(r=>r.Id==roomId);
            if(room==null)throw new InvalidOperationException("설정에서 방을 선택하세요.");
            if(action=="speaker-routine-on" || action=="speaker-routine-off") {
                await WaitForPoll();
                return await SpeakerReservations.SetRoutine(ha,config,room.Speaker,id,action=="speaker-routine-on",stop.Token);
            }
            if(action=="speaker-routine-add")return await EditDailyRoutine(owner,room,null);
            if(action=="speaker-routine-time") {
                if(String.IsNullOrWhiteSpace(id))throw new ArgumentException("시간을 변경할 예약을 선택하세요.");
                return await EditDailyRoutine(owner,room,id);
            }
            if(action=="speaker-work-cycle") {
                Process.Start(new ProcessStartInfo(DeveloperCalendar.WorkCycleOrigin+"/meetings/list"){UseShellExecute=true});
                return "Work-Cycle 예약 재생과 스피커 설정을 열었습니다.";
            }
            if(action!=null && action.StartsWith("youtube-",StringComparison.Ordinal))return await ExecuteYouTube(owner,room,action,id);
            if(new[]{"import","date","prepare","prepare-extra","retry","upload","resolve-upload","open-job"}.Contains(action) && archive==null)throw new IOException(error);
            if(new[]{"retry","upload","resolve-upload","open-job","prepare-extra"}.Contains(action) && !archive.Jobs.Any(j=>j.Id==id && j.RoomId==roomId))throw new ArgumentException("선택한 방의 영상 작업을 확인하세요.");
            if(action=="import") {
                if(archive==null)throw new IOException(error);
                using(var files=new OpenFileDialog { Multiselect=true,Filter="영상·사진|*.mp4;*.mov;*.mkv;*.m4v;*.jpg;*.jpeg;*.png" }) {
                    if(files.ShowDialog(owner)!=DialogResult.OK)return "가져오기 취소";
                    int count=0;
                    foreach(string file in files.FileNames) { await archive.Import(file,room.Id,null);count++; }
                    return count+"개 원본 확인 · 날짜가 없으면 촬영 날짜를 지정하세요.";
                }
            }
            if(action=="date") {
                var item=archive.Items.Single(i=>i.Id==id && i.RoomId==roomId);
                using(var form=new Form { Text="촬영 시각 확인",Width=430,Height=190,StartPosition=FormStartPosition.CenterParent }) {
                    var date=new DateTimePicker { Format=DateTimePickerFormat.Custom,CustomFormat="yyyy-MM-dd HH:mm:ss",Value=item.CapturedUtc.ToLocalTime(),Dock=DockStyle.Top };
                    var label=new Label { Text=item.OriginalName+"\n실제 촬영 날짜와 시각을 확인하세요.",Dock=DockStyle.Top,Height=50 };
                    var confirm=new Button { Text="이 촬영 시각으로 확인",Dock=DockStyle.Bottom,DialogResult=DialogResult.OK };
                    form.Controls.Add(date);form.Controls.Add(label);form.Controls.Add(confirm);
                    if(form.ShowDialog(owner)==DialogResult.OK)await archive.ConfirmDate(item.Id,date.Value);
                }
                return "촬영 시각 확인을 마쳤습니다.";
            }
            if(action=="prepare" || action=="prepare-extra") {
                bool additional=action=="prepare-extra";
                string mode=config.VideoMode;
                if(additional) {
                    var existing=archive.Jobs.Single(j=>j.Id==id);
                    id=existing.Day;mode=existing.Mode??config.VideoMode;
                }
                DateTime day;
                if(!DateTime.TryParseExact(id,"yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.None,out day))throw new ArgumentException("편집할 촬영 날짜를 선택하세요.");
                if(mode=="images10" && MessageBox.Show(owner,"수집된 사진으로 10분 영상을 만듭니다. 장면이 적거나 누락된 시간에는 같은 사진이 반복됩니다. 편집할까요?","사진 편집 확인",MessageBoxButtons.YesNo)!=DialogResult.Yes)return "편집 취소";
                await archive.Prepare(room.Id,id,additional,mode);
                return mode==MediaTools.TenMinuteClips?"10분 타임랩스 편집을 준비했습니다.":"날짜별 영상 편집을 준비했습니다.";
            }
            if(action=="retry") { await archive.Retry(id);return "작업 재시도 예약됨"; }
            if(action=="resolve-upload") {
                using(var form=new Form { Text="중복 업로드 방지 · Studio 결과 확인",ClientSize=new System.Drawing.Size(530,245),StartPosition=FormStartPosition.CenterParent }) {
                    var note=new Label { Text="YouTube Studio에서 이 날짜의 영상을 확인하세요.\n이미 있으면 영상 주소의 ID 11자를 입력합니다.\n새 업로드는 기존 영상이 없음을 확인한 경우에만 선택하세요.",Dock=DockStyle.Top,Height=85 };
                    var video=new TextBox { Dock=DockStyle.Top,MaxLength=11 };
                    var fresh=new CheckBox { Text="Studio에서 기존 영상이 없음을 확인했습니다 · 새로 올리기",Dock=DockStyle.Top,Height=50 };
                    var studio=new Button { Text="YouTube Studio 열기",Dock=DockStyle.Top,Height=30 };studio.Click+=(s,e)=>Process.Start(new ProcessStartInfo("https://studio.youtube.com/"){UseShellExecute=true});
                    var confirm=new Button { Text="확인 결과 적용",Dock=DockStyle.Bottom,DialogResult=DialogResult.OK };
                    form.Controls.Add(fresh);form.Controls.Add(video);form.Controls.Add(studio);form.Controls.Add(note);form.Controls.Add(confirm);
                    if(form.ShowDialog(owner)!=DialogResult.OK)return "업로드 결과 확인 취소";
                    await archive.Resolve(id,video.Text.Trim(),fresh.Checked);
                }
                return "업로드 확인 결과를 적용했습니다.";
            }
            if(action=="upload") {
                if(MessageBox.Show(owner,"이 완성 영상을 연결한 유튜브 계정에 비공개로 올릴까요?","유튜브 업로드",MessageBoxButtons.YesNo)!=DialogResult.Yes)return "업로드 취소";
                await archive.UploadNow(id);return "비공개 업로드 예약됨";
            }
            if(action=="open-inbox" || action=="open-archive") {
                string folder=action=="open-inbox"?Path.Combine(config.Inbox,room.Id):config.Archive;
                Directory.CreateDirectory(folder);Process.Start(new ProcessStartInfo(folder) { UseShellExecute=true });return "영상 폴더 열림";
            }
            if(action=="open-job") {
                var job=archive.Jobs.Single(j=>j.Id==id && j.RoomId==roomId);
                if(job.State=="done" && !String.IsNullOrEmpty(job.VideoId))Process.Start(new ProcessStartInfo("https://www.youtube.com/watch?v="+job.VideoId) { UseShellExecute=true });
                else if(File.Exists(job.Output))Process.Start(new ProcessStartInfo(job.Output) { UseShellExecute=true });
                else throw new IOException("아직 완성 영상이 없습니다.");
                return "완성 영상 열림";
            }
            bool speakerControl=action=="speaker-volume" || action=="speaker-unmute";
            if(speakerControl)await WaitForPoll();
            await ha.Execute(config,room,action,stop.Token,id);
            await ha.Refresh(config,stop.Token);
            if(speakerControl)return room.Name+" · 구글 스피커에 "+(action=="speaker-volume"?"볼륨 변경을":"음소거 해제를")+" 요청했습니다.";
            string device=action.StartsWith("lamp-",StringComparison.Ordinal)?"책상 스탠드":action.StartsWith("cool-",StringComparison.Ordinal)?"작업실 냉방":action;
            return room.Name+" · "+device+" 요청을 보냈습니다.";
        }
        async Task<string> EditDailyRoutine(Form owner,RoomBinding room,string id) {
            if(!SpeakerReservations.AppliesTo(config,room.Speaker))
                throw new ArgumentException("스마트홈 설정에서 예약 재생 스피커를 이 방의 구글 스피커로 고르세요.");
            await WaitForPoll();
            bool creating=id==null;
            TimeSpan? original=creating?(TimeSpan?)null:await reservations.ReadEditTime(ha,config,room.Speaker,id,stop.Token);
            using(var form=new Form {
                Text=creating?"집 자동화 추가":"매일 실행 시간 변경",
                ClientSize=new Size(460,creating?286:148),
                FormBorderStyle=FormBorderStyle.FixedDialog,StartPosition=FormStartPosition.CenterParent,
                MinimizeBox=false,MaximizeBox=false
            }) {
                var content=new FlowLayoutPanel {Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,Padding=new Padding(12)};
                var title=new TextBox {Width=420,MaxLength=80,AccessibleName="예약 제목"};
                var message=new TextBox {Width=420,Height=70,Multiline=true,MaxLength=500,AccessibleName="스피커가 읽을 문장"};
                var time=new DateTimePicker {Width=130,Format=DateTimePickerFormat.Custom,CustomFormat="HH:mm",ShowUpDown=true,
                    Value=DateTime.Today.Add(original??TimeSpan.FromHours(9)),AccessibleName="실행 시간 (한국 시간)"};
                if(creating)content.Controls.AddRange(new Control[]{new Label{Text="예약 제목",AutoSize=true},title,
                    new Label{Text="스피커가 읽을 문장",AutoSize=true},message});
                content.Controls.AddRange(new Control[]{new Label{Text="매일 실행할 시간 (한국 시간)",AutoSize=true},time});
                var footer=new FlowLayoutPanel {Width=420,Height=44,FlowDirection=FlowDirection.RightToLeft};
                var save=new Button {Text="저장",DialogResult=DialogResult.OK};
                var cancel=new Button {Text="취소",DialogResult=DialogResult.Cancel};
                footer.Controls.AddRange(new Control[]{save,cancel});
                content.Controls.Add(footer);
                form.Controls.Add(content);form.AcceptButton=save;form.CancelButton=cancel;
                if(form.ShowDialog(owner)!=DialogResult.OK)return "예약 편집을 취소했습니다.";
                await ha.Refresh(config,stop.Token);
                var when=new TimeSpan(time.Value.Hour,time.Value.Minute,0);
                return await reservations.SaveDaily(ha,config,room.Speaker,id,original,when,title.Text,message.Text,stop.Token);
            }
        }
        async Task<string> ExecuteYouTube(Form owner,RoomBinding room,string action,string id) {
            if(action=="youtube-output") {
                YouTubePlayerWindow.OpenSoundSettings();
                return "Windows 소리 설정을 열었습니다. 출력에서 블루투스로 연결한 구글 스피커를 선택하고 음소거를 확인하세요.";
            }
            if(action=="youtube-library") {
                openYouTube(YouTubeSource.LibraryAddress);
                return "유튜브 보관함을 열었습니다. 원하는 영상이나 재생목록의 주소를 복사해 주세요.";
            }
            var links=YouTubeSource.ForRoom(room).ToList();
            if(action=="youtube-add") {
                using(var dialog=new Form {Text="유튜브 링크 연결",ClientSize=new Size(570,220),
                    FormBorderStyle=FormBorderStyle.FixedDialog,StartPosition=FormStartPosition.CenterParent,MinimizeBox=false,MaximizeBox=false}) {
                    var hint=new Label {Text="유튜브 영상·재생목록 주소를 붙여 넣으세요. 스피커는 YouTube Music 주소나 Music Assistant의 곡·재생목록 주소를 사용합니다.",
                        Dock=DockStyle.Top,Height=50,Padding=new Padding(7,6,7,0)};
                    var address=new TextBox {Dock=DockStyle.Top,MaxLength=2048,AccessibleName="영상 또는 재생목록 주소"};
                    var nameLabel=new Label {Text="목록에서 볼 이름 (선택)",Dock=DockStyle.Top,Height=29,Padding=new Padding(7,6,0,0)};
                    var name=new TextBox {Dock=DockStyle.Top,MaxLength=100,AccessibleName="목록에서 볼 이름"};
                    var detail=new Label {Dock=DockStyle.Fill,Padding=new Padding(7,8,7,0),ForeColor=Color.DarkRed};
                    var save=new Button {Text="링크 연결",Dock=DockStyle.Bottom,Height=34};
                    save.Click+=(sender,args)=> {
                        try {
                            string normalized=YouTubeSource.Normalize(address.Text);
                            if(links.Any(link=>link.Address==normalized))throw new ArgumentException("이미 이 방에 연결한 주소입니다.");
                            if(links.Count>=50)throw new ArgumentException("한 방에 링크 50개까지 연결할 수 있어요.");
                            var entry=new YouTubeSource {Id=Guid.NewGuid().ToString("N"),Address=normalized,Name=name.Text.Trim()};
                            if(entry.Name.Length==0)entry.Name=entry.DefaultName();
                            links.Add(entry);
                            try {SaveSources(room,links);}
                            catch {links.Remove(entry);throw;}
                            dialog.DialogResult=DialogResult.OK;
                        } catch(Exception ex) {detail.Text=ex.Message;}
                    };
                    dialog.AcceptButton=save;
                    dialog.Controls.Add(detail);dialog.Controls.Add(save);dialog.Controls.Add(name);dialog.Controls.Add(nameLabel);dialog.Controls.Add(address);dialog.Controls.Add(hint);
                    dialog.ActiveControl=address;
                    return dialog.ShowDialog(owner)==DialogResult.OK?"유튜브 링크를 연결했습니다.":"링크 연결 취소";
                }
            }
            if(action=="youtube-stop") {
                if(player!=null){player.Close();return "작은 창 재생을 정지했습니다.";}
                return await StopSpeaker()?"스피커 재생을 정지했습니다.":"스피커 정지 상태를 확인하고 있습니다.";
            }
            var source=links.FirstOrDefault(link=>link.Id==id);
            if(source==null)throw new ArgumentException("먼저 재생할 링크를 선택하세요.");
            if(action=="youtube-remove") {
                if(MessageBox.Show(owner,"선택한 링크를 이 방의 목록에서 제거할까요?","유튜브 링크 제거",MessageBoxButtons.YesNo)!=DialogResult.Yes)
                    return "링크 제거 취소";
                links.Remove(source);SaveSources(room,links);return "선택한 링크를 제거했습니다.";
            }
            string video,list,type;
            if(action=="youtube-video" || action=="youtube-video-google") {
                if(!source.TryVideo(out video,out list))throw new ArgumentException("작은 창에서 열 수 있는 유튜브 주소를 선택하세요.");
                if(speakerRoom!=null && !await StopSpeaker())return "스피커가 정지한 뒤 작은 창을 다시 눌러 주세요.";
                if(player!=null)player.Close();
                bool googleOutput=action=="youtube-video-google";
                var window=new YouTubePlayerWindow(source,googleOutput,environment,openYouTube,()=>{if(!disposed)changed();});
                player=window;
                window.FormClosed+=(sender,args)=> {
                    if(player==window)player=null;
                    if(!disposed)changed();
                };
                window.Show();
                return googleOutput?"유튜브 작은 창을 열었습니다. Windows 소리 출력에서 블루투스로 연결한 구글 스피커를 고른 뒤 재생을 누르세요.":
                    "유튜브 작은 창을 열었습니다. 소리는 Windows에서 선택한 출력으로 재생됩니다.";
            }
            if(action=="youtube-audio-computer") {
                string address=source.MusicBrowserAddress();
                if(address==null)throw new ArgumentException("컴퓨터에서 소리만 들으려면 YouTube Music 링크를 선택하세요.");
                if(speakerRoom!=null && !await StopSpeaker())return "스피커가 정지한 뒤 다시 눌러 주세요.";
                openYouTube(address);
                if(player!=null)player.Close();
                return "YouTube Music을 브라우저에서 열었습니다. 재생과 정지는 브라우저에서 하세요.";
            }
            if(action=="youtube-audio") {
                string address=source.MusicAddress(source.Id.StartsWith("legacy-",StringComparison.Ordinal),out type);
                if(address==null)throw new ArgumentException("스피커에서는 YouTube Music에 있는 곡이나 Music Assistant의 재생목록을 선택하세요.");
                await WaitForPoll();
                string issue=ha.MusicPlaybackIssue(room.Speaker);
                if(issue!=null)throw new InvalidOperationException(issue);
                if(speakerRoom!=null && (speakerStopping || speakerRoom.Speaker!=room.Speaker) && !await StopSpeaker())
                    return "이전 스피커가 정지한 뒤 다시 눌러 주세요.";
                if(player!=null)player.Close();
                speakerBaseline=ha.Find(room.Speaker).MediaRevision;
                speakerRoom=room;speakerRequested=DateTime.UtcNow;speakerStarted=false;speakerStopping=false;
                speakerState="스피커 재생 확인 중";speakerTitle=null;
                try {await ha.PlayMusic(config,room.Speaker,address,type,stop.Token);}
                catch {speakerState="스피커 재생 응답을 확인해 주세요.";throw;}
                await ha.Refresh(config,stop.Token);
                UpdateSpeaker();
                return "구글 스피커에 재생을 요청했습니다. 제목은 실제 재생을 확인한 뒤 표시됩니다.";
            }
            throw new ArgumentException("지원하지 않는 유튜브 명령입니다.");
        }

        void SaveSources(RoomBinding room,System.Collections.Generic.List<YouTubeSource> links) {
            var previous=room.YouTubeSources;
            room.YouTubeSources=links;
            try {Save();}
            catch {room.YouTubeSources=previous;throw;}
        }

        async Task WaitForPoll() {
            while(polling)await Task.Delay(50,stop.Token);
        }

        async Task<bool> StopSpeaker() {
            if(speakerRoom==null)return true;
            await WaitForPoll();
            if(speakerRoom==null)return true;
            if(!ha.CanStopMusic(speakerRoom.Speaker))
                throw new InvalidOperationException("스피커가 다시 연결되면 정지할 수 있습니다.");
            await ha.Execute(config,speakerRoom,"music-stop",stop.Token);
            speakerStopping=true;speakerState="스피커 정지 확인 중";speakerTitle=null;
            await ha.Refresh(config,stop.Token);
            UpdateSpeaker();
            return speakerRoom==null;
        }

        void UpdateSpeaker() {
            if(speakerRoom==null)return;
            var speaker=ha.Find(speakerRoom.Speaker);
            if(!ha.UpdatedUtc.HasValue || speaker==null || !speaker.Available) {
                speakerState="스피커 연결 확인 필요";speakerTitle=null;return;
            }
            bool inactive=speaker.State=="idle" || speaker.State=="off" || speaker.State=="standby";
            if(speakerStopping) {
                if(inactive || speaker.State=="paused")ClearSpeaker();
                else speakerState="스피커 정지 확인 중";
                return;
            }
            bool hasMedia=speaker.State=="playing" || speaker.State=="paused";
            if(!speakerStarted && hasMedia && speaker.MediaRevision!=speakerBaseline)speakerStarted=true;
            if(speakerStarted && inactive){ClearSpeaker();return;}
            if(speakerStarted && hasMedia) {
                speakerState=speaker.State=="playing"?"재생 중":"일시정지";
                speakerTitle=speaker.MediaTitle;
                return;
            }
            speakerState=DateTime.UtcNow-speakerRequested<TimeSpan.FromSeconds(18)?"스피커 재생 확인 중":"Music Assistant의 곡과 스피커 연결을 확인하세요.";
            speakerTitle=null;
        }

        void ClearSpeaker() {
            speakerRoom=null;speakerTitle=null;speakerState=null;speakerBaseline=null;speakerStarted=false;speakerStopping=false;
        }

        public void Dispose() {
            disposed=true;if(player!=null)player.Close();timer.Dispose();stop.Cancel();ha.Dispose();if(archive!=null)archive.Dispose();youtube.Dispose();
        }
    }
}
