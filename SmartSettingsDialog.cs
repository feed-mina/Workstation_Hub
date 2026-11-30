using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MinaDesk {
    internal sealed class SmartSettingsDialog : Form {
        internal SmartSettings Value { get; private set; }
        readonly SmartSettings original, draft;
        readonly SmartSetupTheme theme;
        readonly TextBox address, token, inbox, archive, ffmpeg;
        readonly CheckBox watch, daily, upload, capture;
        readonly NumericUpDown hour;
        readonly ComboBox mode;
        static readonly string[] VideoModes={"clips","images10",MediaTools.TenMinuteClips};
        readonly Label connection, google, footer;
        readonly Button refresh, save;
        readonly SmartRoomSettings roomSettings;
        readonly CancellationTokenSource closing=new CancellationTokenSource();
        readonly List<Panel> pages=new List<Panel>();
        readonly List<Button> pageButtons=new List<Button>();
        readonly YouTubeArchive youtube;
        bool reading, authorizing;

        internal SmartSettingsDialog(Form owner,SmartSettings settings,YouTubeArchive uploader,string palette,HomeAssistantClient current,string roomId) {
            original=settings;
            draft=LocalData.Decode<SmartSettings>(LocalData.Encode(settings));
            if(draft.Rooms==null || draft.Rooms.Count==0)draft.Rooms=new SmartSettings().Rooms;
            youtube=uploader;
            theme=new SmartSetupTheme(palette);theme.StyleForm(this,owner);
            Text="스마트홈 연결 · Mini Workstation Hub";ClientSize=new Size(950,700);MinimumSize=new Size(775,510);
            StartPosition=FormStartPosition.CenterParent;AutoScaleMode=AutoScaleMode.Dpi;ShowInTaskbar=false;MinimizeBox=false;

            var shell=new TableLayoutPanel { Dock=DockStyle.Fill,ColumnCount=2,RowCount=2,Margin=new Padding(0) };
            shell.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,190));shell.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
            shell.RowStyles.Add(new RowStyle(SizeType.Percent,100));shell.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Controls.Add(shell);
            var sidebar=new Panel { Dock=DockStyle.Fill,BackColor=theme.Sidebar,Padding=new Padding(15,16,12,10),Margin=new Padding(0) };
            var navigation=SmartSetupTheme.Stack();sidebar.Controls.Add(navigation);shell.Controls.Add(sidebar,0,0);shell.SetRowSpan(sidebar,2);
            SmartSetupTheme.Add(navigation,theme.Text("MINA DESK"));
            SmartSetupTheme.Add(navigation,theme.Text("스마트홈 설정",true));
            var host=new Panel { Dock=DockStyle.Fill, Margin=new Padding(0) };
            shell.Controls.Add(host,1,0);
            var home=AddPage(host,navigation,"집 연결");
            var rooms=AddPage(host,navigation,"방과 기기");
            var files=AddPage(host,navigation,"영상 보관");
            var account=AddPage(host,navigation,"유튜브");

            SmartSetupTheme.Add(home,theme.Text("집 연결",true));
            SmartSetupTheme.Add(home,theme.Text("Home Assistant에 연결하고 사용할 수 있는 기기를 확인하세요."));
            var homeCard=theme.Section("Home Assistant");
            address=theme.Input("Home Assistant 주소",draft.HaAddress);
            token=theme.Input("장기 액세스 토큰","",true);
            AddField(homeCard,"Home Assistant 주소",address);
            AddField(homeCard,"장기 액세스 토큰 · 비워두면 기존 값 유지",token);
            refresh=theme.Button("연결 확인 · 기기 목록 읽기",true);
            refresh.Click+=async(s,e)=>await ReadInventory();
            connection=theme.Text("");
            var homeButtons=SmartSetupTheme.Row();
            homeButtons.Controls.Add(refresh);
            var openRooms=theme.Button("방과 기기 열기");openRooms.Click+=(s,e)=>ShowPage(1);homeButtons.Controls.Add(openRooms);
            SmartSetupTheme.Add(homeCard,homeButtons);SmartSetupTheme.Add(homeCard,connection);
            SmartSetupTheme.Add(homeCard,theme.Text("Home Assistant의 프로필 → 보안에서 만든 토큰을 여기에 입력하세요. Windows 사용자 암호화로 이 PC에 보관합니다."));
            SmartSetupTheme.Add(home,homeCard);
            roomSettings=new SmartRoomSettings(theme,this,draft,rooms,ReadInventory,roomId);

            SmartSetupTheme.Add(files,theme.Text("영상 보관",true));
            SmartSetupTheme.Add(files,theme.Text("휴대폰에서 받은 영상과 PC에 보관할 영상을 관리하세요."));
            var folders=theme.Section("폴더 및 영상 편집 도구");
            inbox=theme.Input("휴대폰 전송 폴더",draft.Inbox);
            archive=theme.Input("영상 보관 폴더",draft.Archive);
            ffmpeg=theme.Input("FFmpeg 위치",draft.Ffmpeg);
            AddPath(folders,"휴대폰 전송 앱이 파일을 넣는 폴더",inbox,false);
            AddPath(folders,"PC의 원본·완성 영상 보관 폴더",archive,false);
            AddPath(folders,"ffmpeg.exe · 같은 폴더에 ffprobe.exe가 있어야 합니다",ffmpeg,true);
            SmartSetupTheme.Add(files,folders);

            var automation=theme.Section("자동 처리");
            mode=new ComboBox { AccessibleName="영상 편집 방식",DropDownStyle=ComboBoxStyle.DropDownList,Width=275,
                FlatStyle=FlatStyle.Flat,BackColor=theme.Page,ForeColor=theme.Ink };
            mode.Items.AddRange(new object[]{"영상 클립 · 원래 길이로 연결","사진 원본 · 10분으로 편집","타임랩스 영상 클립 · 10분으로 편집"});
            mode.SelectedIndex=Math.Max(0,Array.IndexOf(VideoModes,draft.VideoMode));
            AddField(automation,"영상 편집 방식",mode);
            var durationHelp=theme.Text("클립을 촬영 순서로 연결합니다. 10분보다 짧으면 반복하고, 길면 빠르게 재생합니다.");
            mode.SelectedIndexChanged+=(s,e)=>durationHelp.Visible=mode.SelectedIndex==2;
            SmartSetupTheme.Add(automation,durationHelp);
            durationHelp.Visible=mode.SelectedIndex==2;
            watch=theme.Check("앱 실행 중 폴더 자동 수집",draft.WatchFolder);
            capture=theme.Check("연결한 카메라를 약 6초마다 사진으로 수집",draft.CaptureCamera);
            daily=theme.Check("전날 원본을 매일 예약 편집",draft.DailyJobs);
            upload=theme.Check("완성 영상을 자동으로 비공개 업로드",draft.AutoUpload);
            hour=new NumericUpDown { AccessibleName="매일 예약 시각",Minimum=0,Maximum=23,Width=70,
                Value=Math.Max(0,Math.Min(23,draft.RunHour)),BackColor=theme.Page,ForeColor=theme.Ink };
            SmartSetupTheme.Add(automation,watch);SmartSetupTheme.Add(automation,capture);SmartSetupTheme.Add(automation,daily);
            var schedule=SmartSetupTheme.Row();
            schedule.Controls.Add(theme.Text("매일 현지 시각"));schedule.Controls.Add(hour);schedule.Controls.Add(theme.Text("시 이후"));
            SmartSetupTheme.Add(automation,schedule);SmartSetupTheme.Add(automation,upload);
            SmartSetupTheme.Add(automation,theme.Text("앱과 PC가 켜져 있을 때 실행하며, 다음 실행에서 작업을 이어갑니다. 휴대폰 원본 정리는 PC에 보관된 것을 확인한 뒤 진행하세요."));
            SmartSetupTheme.Add(files,automation);

            SmartSetupTheme.Add(account,theme.Text("유튜브",true));
            SmartSetupTheme.Add(account,theme.Text("비공개로 영상을 올릴 계정을 연결하세요."));
            var accountCard=theme.Section("유튜브 계정");
            google=theme.Text(String.IsNullOrEmpty(draft.OAuthTokensProtected)?"유튜브 연결 전":"유튜브 연결 정보 저장됨");
            var import=theme.Button("Google 데스크톱 연결 파일 선택");
            var connect=theme.Button("Google에서 내 유튜브 연결",true);
            import.Click+=(s,e)=>ImportGoogleClient();
            connect.Click+=async(s,e)=>await ConnectGoogle(import,connect);
            SmartSetupTheme.Add(accountCard,google);SmartSetupTheme.Add(accountCard,import);SmartSetupTheme.Add(accountCard,connect);
            SmartSetupTheme.Add(accountCard,theme.Text("YouTube Data API가 켜진 Google Cloud 프로젝트의 데스크톱 연결 파일(JSON)을 사용합니다. 기본 브라우저에서 로그인하고 요청 권한을 승인합니다. 자동 업로드는 영상 보관에서 설정합니다."));
            foreach(var entry in new[]{new[]{"Hub 개인정보 안내","https://github.com/feed-mina/Workstation_Hub/blob/main/docs/privacy.md"},
                new[]{"YouTube 서비스 약관","https://www.youtube.com/t/terms"},new[]{"Google 개인정보처리방침","https://policies.google.com/privacy"}}) {
                string url=entry[1];
                var link=new LinkLabel { Text=entry[0], AutoSize=true, LinkColor=theme.Accent, ActiveLinkColor=theme.Warning };
                link.LinkClicked+=(s,e)=>Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
                SmartSetupTheme.Add(accountCard,link);
            }
            SmartSetupTheme.Add(account,accountCard);

            var bar=new TableLayoutPanel { AutoSize=true,ColumnCount=3,RowCount=1,Dock=DockStyle.Fill,BackColor=theme.Sidebar,Margin=new Padding(0),Padding=new Padding(12,6,12,6) };
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            footer=theme.Text("");footer.Anchor=AnchorStyles.Left;
            save=theme.Button("설정 저장",true);save.Click+=(s,e)=>Save();
            var cancel=theme.Button("취소");cancel.DialogResult=DialogResult.Cancel;
            bar.Controls.Add(footer,0,0);bar.Controls.Add(cancel,1,0);bar.Controls.Add(save,2,0);
            shell.Controls.Add(bar,1,1);CancelButton=cancel;

            bool hasToken=!String.IsNullOrWhiteSpace(draft.HaTokenProtected);
            bool hasCurrent=hasToken && current!=null && current.UpdatedUtc.HasValue &&
                DateTime.UtcNow-current.UpdatedUtc.Value<TimeSpan.FromSeconds(30);
            SetInventory(hasCurrent?current.Entities.Values.ToArray():new HaEntity[0],hasCurrent,
                hasCurrent?"Home Assistant 연결됨":hasToken?"기기 목록을 읽어 주세요.":"Home Assistant 주소와 토큰을 입력하세요.");
            address.TextChanged+=(s,e)=>ResetInventory();
            token.TextChanged+=(s,e)=>ResetInventory();
            ShowPage(hasToken?1:0);
            if(hasToken && !hasCurrent)Shown+=async(s,e)=>await ReadInventory();
        }

        TableLayoutPanel AddPage(Panel host,TableLayoutPanel navigation,string title) {
            var page=new Panel { Dock=DockStyle.Fill,AutoScroll=true,Padding=new Padding(20,15,19,14),Visible=false };
            var content=SmartSetupTheme.Stack();page.Controls.Add(content);host.Controls.Add(page);
            int position=pages.Count;pages.Add(page);
            var navigationButton=theme.Button(title);
            navigationButton.Dock=DockStyle.Top;navigationButton.TextAlign=ContentAlignment.MiddleLeft;
            navigationButton.Click+=(s,e)=>ShowPage(position);
            pageButtons.Add(navigationButton);SmartSetupTheme.Add(navigation,navigationButton);
            return content;
        }

        void ShowPage(int index) {
            for(int i=0;i<pages.Count;i++) {
                pages[i].Visible=i==index;
                theme.Highlight(pageButtons[i],i==index);
            }
            pages[index].BringToFront();
        }

        void AddField(TableLayoutPanel parent,string title,Control field) {
            SmartSetupTheme.Add(parent,theme.Text(title));SmartSetupTheme.Add(parent,field);
        }

        void AddPath(TableLayoutPanel panel,string title,TextBox field,bool executable) {
            AddField(panel,title,field);
            var pick=theme.Button("찾기");
            pick.AccessibleName=field.AccessibleName+" 찾아보기";
            pick.Click+=(s,e)=> {
                if(executable) {
                    using(var dialog=new OpenFileDialog { Filter="FFmpeg|ffmpeg.exe" })
                        if(dialog.ShowDialog(this)==DialogResult.OK)field.Text=dialog.FileName;
                } else {
                    using(var dialog=new FolderBrowserDialog { SelectedPath=field.Text })
                        if(dialog.ShowDialog(this)==DialogResult.OK)field.Text=dialog.SelectedPath;
                }
            };
            SmartSetupTheme.Add(panel,pick);
        }

        void ResetInventory() {
            SetInventory(new HaEntity[0],false,"주소 또는 토큰을 변경했어요. 기기 목록을 다시 읽어 주세요.");
        }

        void SetInventory(ICollection<HaEntity> devices,bool ready,string status) {
            connection.Text=ready?status+" · "+devices.Count+"개 기기를 읽었어요.":status;
            connection.ForeColor=ready?theme.Accent:theme.Muted;
            footer.Text=status;
            footer.ForeColor=ready?theme.Accent:theme.Muted;
            roomSettings.SetInventory(devices,ready,status);
        }

        async Task ReadInventory() {
            if(reading)return;
            reading=true;refresh.Enabled=false;save.Enabled=false;address.Enabled=false;token.Enabled=false;
            SetInventory(new HaEntity[0],false,"Home Assistant에서 기기 목록을 읽는 중입니다.");
            var cancellation=closing.Token;
            try {
                ApplyConnection();
                if(String.IsNullOrEmpty(draft.HaTokenProtected)) {
                    SetInventory(new HaEntity[0],false,"장기 액세스 토큰을 먼저 입력하세요.");
                    return;
                }
                using(var client=new HomeAssistantClient()) {
                    var devices=await client.ReadEntities(draft,cancellation);
                    if(!IsDisposed && !cancellation.IsCancellationRequested)SetInventory(devices.Values,true,"Home Assistant 연결됨");
                }
            } catch(OperationCanceledException) {
                if(!IsDisposed && !cancellation.IsCancellationRequested)
                    SetInventory(new HaEntity[0],false,"Home Assistant가 "+HomeAssistantClient.TimeoutSeconds+"초 안에 응답하지 않았어요. 서버가 열리는지 확인한 뒤 다시 읽어 주세요.");
            } catch(HttpRequestException) {
                if(!IsDisposed && !cancellation.IsCancellationRequested)
                    SetInventory(new HaEntity[0],false,"Home Assistant에 접속할 수 없어요. 주소나 서버 실행 상태를 확인해 주세요.");
            } catch(Exception ex) {
                if(!IsDisposed && !cancellation.IsCancellationRequested)SetInventory(new HaEntity[0],false,ex.Message);
            } finally {
                reading=false;
                if(!IsDisposed && !cancellation.IsCancellationRequested) {
                    refresh.Enabled=true;address.Enabled=true;token.Enabled=true;save.Enabled=!authorizing;
                }
            }
        }

        void ImportGoogleClient() {
            using(var dialog=new OpenFileDialog { Filter="Google OAuth JSON|*.json" }) {
                if(dialog.ShowDialog(this)!=DialogResult.OK)return;
                try {
                    draft.OAuthClientProtected=LocalData.Protect(LocalData.Encode(YouTubeArchive.ImportClient(dialog.FileName)));
                    draft.OAuthTokensProtected="";
                    google.Text="연결 파일을 확인했어요. Google에서 유튜브를 연결하세요.";
                } catch(Exception ex) { google.Text=ex.Message; }
            }
        }

        async Task ConnectGoogle(Button import,Button connect) {
            if(authorizing)return;
            if(String.IsNullOrEmpty(draft.OAuthClientProtected)) { google.Text="Google 데스크톱 연결 파일을 먼저 선택하세요.";return; }
            authorizing=true;connect.Enabled=false;import.Enabled=false;save.Enabled=false;
            google.Text="기본 브라우저에서 직접 로그인·승인하세요.";
            var cancellation=closing.Token;
            try {
                await youtube.Authorize(draft,cancellation);
                if(!IsDisposed && !cancellation.IsCancellationRequested)google.Text="유튜브 연결됨 · 설정을 저장하세요.";
            } catch(Exception) {
                if(!IsDisposed && !cancellation.IsCancellationRequested)google.Text="연결을 마치지 못했어요. Google 승인과 API 설정을 확인하세요.";
            } finally {
                authorizing=false;
                if(!IsDisposed && !cancellation.IsCancellationRequested) { connect.Enabled=true;import.Enabled=true;save.Enabled=!reading; }
            }
        }

        void ApplyConnection() {
            string nextAddress=address.Text.Trim();
            var target=HomeAssistantClient.BaseAddress(nextAddress);
            var previousToken=original.HaTokenProtected;
            string nextToken=token.Text.Trim();
            if(nextToken.Length>0)draft.HaTokenProtected=LocalData.Protect(nextToken);
            else {
                if(!String.IsNullOrEmpty(previousToken) && !SameHomeAddress(original.HaAddress,target))
                    throw new ArgumentException("Home Assistant 주소가 바뀌었어요. 새 주소의 토큰을 입력하세요.");
                draft.HaTokenProtected=previousToken;
            }
            draft.HaAddress=nextAddress;
        }

        static bool SameHomeAddress(string oldAddress,Uri target) {
            try { return HomeAssistantClient.BaseAddress(oldAddress).Equals(target); }
            catch(ArgumentException) { return false; }
            catch(UriFormatException) { return false; }
        }

        void Save() {
            if(reading||authorizing)return;
            try {
                ApplyConnection();
                string input=Path.GetFullPath(inbox.Text.Trim()).TrimEnd(Path.DirectorySeparatorChar);
                string output=Path.GetFullPath(archive.Text.Trim()).TrimEnd(Path.DirectorySeparatorChar);
                if(input.Equals(output,StringComparison.OrdinalIgnoreCase)||input.StartsWith(output+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||output.StartsWith(input+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new ArgumentException("전송 폴더와 보관 폴더는 서로 겹치지 않게 선택하세요.");
                if(draft.Rooms.Count==0||draft.Rooms.Any(r=>String.IsNullOrWhiteSpace(r.Name)||!System.Text.RegularExpressions.Regex.IsMatch(r.Id??"", @"^[a-f0-9]{32}$")))throw new ArgumentException("방 이름을 확인하세요.");
                if(!String.IsNullOrWhiteSpace(ffmpeg.Text) && (!File.Exists(ffmpeg.Text.Trim())||!File.Exists(Path.Combine(Path.GetDirectoryName(ffmpeg.Text.Trim()),"ffprobe.exe"))))throw new ArgumentException("ffmpeg.exe와 ffprobe.exe가 있는 폴더를 확인하세요.");
                draft.Inbox=input;draft.Archive=output;draft.Ffmpeg=ffmpeg.Text.Trim();draft.WatchFolder=watch.Checked;
                draft.DailyJobs=daily.Checked;draft.AutoUpload=upload.Checked;draft.CaptureCamera=capture.Checked;
                draft.RunHour=(int)hour.Value;draft.VideoMode=VideoModes[mode.SelectedIndex];
                if((draft.WatchFolder||draft.DailyJobs) && String.IsNullOrEmpty(draft.Ffmpeg))throw new ArgumentException("자동 영상 작업을 켜기 전에 FFmpeg 위치를 지정하세요.");
                if(draft.AutoUpload && String.IsNullOrEmpty(draft.OAuthTokensProtected))throw new ArgumentException("유튜브 계정을 연결한 후 자동 업로드를 켜세요.");
                if(draft.CaptureCamera && (String.IsNullOrEmpty(draft.HaTokenProtected)||!draft.Rooms.Any(r=>!String.IsNullOrWhiteSpace(r.Camera))))throw new ArgumentException("사진 수집을 켜기 전에 Home Assistant와 수집할 카메라를 연결하세요.");
                if(draft.CaptureCamera && draft.DailyJobs && draft.VideoMode!="images10")throw new ArgumentException("카메라 사진의 예약 편집은 사진 원본 · 10분 모드를 선택하세요.");
                Value=draft;DialogResult=DialogResult.OK;Close();
            } catch(Exception ex) {
                footer.Text=ex.Message;footer.ForeColor=theme.Warning;
            }
        }

        protected override void OnFormClosed(FormClosedEventArgs e) { closing.Cancel();base.OnFormClosed(e); }
        protected override void Dispose(bool disposing) { if(disposing)closing.Dispose();base.Dispose(disposing); }
    }
}
