using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MinaDesk {
    internal sealed class RoomDeviceField {
        internal readonly string Title, Domain, Hint;
        internal readonly Func<RoomBinding,string> Read;
        internal readonly Action<RoomBinding,string> Write;
        RoomDeviceField(string title,string domain,string hint,Func<RoomBinding,string> read,Action<RoomBinding,string> write) {
            Title=title;Domain=domain;Hint=hint;Read=read;Write=write;
        }

        internal static readonly RoomDeviceField Vacuum=new RoomDeviceField("청소기","vacuum","청소 시작, 일시정지, 충전기로 복귀",r=>r.Vacuum,(r,v)=>r.Vacuum=v);
        internal static readonly RoomDeviceField Speaker=new RoomDeviceField("구글 스피커","media_player","소리만 듣기는 Music Assistant 표시가 있는 스피커를 선택하세요.",r=>r.Speaker,(r,v)=>r.Speaker=v);
        internal static readonly RoomDeviceField Window=new RoomDeviceField("창문 센서","binary_sensor","창문 열림과 닫힘 상태 보기",r=>r.Window,(r,v)=>r.Window=v);
        internal static readonly RoomDeviceField Dryer=new RoomDeviceField("건조기 센서","sensor","건조기 작동 상태 보기",r=>r.Dryer,(r,v)=>r.Dryer=v);
        internal static readonly RoomDeviceField Script=new RoomDeviceField("방별 청소 동작","script","Home Assistant에서 먼저 시험한 방 청소 동작",r=>r.CleanScript,(r,v)=>r.CleanScript=v);
        internal static readonly RoomDeviceField Camera=new RoomDeviceField("CCTV","camera","3D 작업실 사진 보기와 영상 수집에 사용할 카메라",r=>r.Camera,(r,v)=>r.Camera=v);
        internal static readonly RoomDeviceField Lamp=new RoomDeviceField("책상 스탠드","light","스탠드 전원과 지원되는 밝기 조절",r=>r.Lamp,(r,v)=>r.Lamp=v);
        // Not tied to a room: one speaker and one speech engine serve the reservation card on this PC.
        internal static readonly RoomDeviceField ReservationSpeaker=new RoomDeviceField("예약 재생 스피커","media_player","예약 안내를 읽을 구글 스피커. 이 스피커를 연결한 방에 예약 재생 카드가 나옵니다.",null,null);
        internal static readonly RoomDeviceField ReservationTts=new RoomDeviceField("음성 읽기 엔진","tts","새 예약의 문장을 읽을 Home Assistant 음성 읽기(TTS) 엔진",null,null);
        internal static readonly RoomDeviceField Climate=new RoomDeviceField("작업실 냉방","climate","냉방 모드 전원과 지원되는 온도 조절",r=>r.Climate,(r,v)=>r.Climate=v);

        internal bool AcceptsId(string id) {
            return Regex.IsMatch(id??"", "^"+Domain+@"\.[a-z0-9_]+$");
        }

        internal IEnumerable<HaEntity> Find(IEnumerable<HaEntity> inventory,string query,bool includeUnavailable,string current) {
            return inventory.Where(device=>AcceptsId(device.Id) && (includeUnavailable || device.Available) &&
                (device.Id==current || IsRelevant(device)) &&
                (String.IsNullOrEmpty(query) || Contains(device.Name,query) || Contains(device.Id,query)))
                .OrderByDescending(device=>this==Speaker && device.IsMusicAssistantSpeaker)
                .ThenBy(device=>device.Name,StringComparer.CurrentCultureIgnoreCase).ThenBy(device=>device.Id,StringComparer.Ordinal);
        }

        bool IsRelevant(HaEntity device) {
            if(this==Window) {
                object kind;
                string deviceClass=device.Attributes!=null && device.Attributes.TryGetValue("device_class",out kind)?Convert.ToString(kind):"";
                return deviceClass=="window" || deviceClass=="opening" || Contains(device.Name,"창문") ||
                    Contains(device.Name,"window") || Contains(device.Id,"window");
            }
            return this!=Dryer || Contains(device.Name,"건조기") || Contains(device.Name,"dryer") || Contains(device.Id,"dryer");
        }
        static bool Contains(string value,string query) {
            return (value??"").IndexOf(query,StringComparison.OrdinalIgnoreCase)>=0;
        }
    }

    internal sealed class SmartRoomSettings {
        readonly SmartSetupTheme theme;
        readonly SmartSettings draft;
        readonly Form owner;
        readonly FlowLayoutPanel roomButtons=SmartSetupTheme.Row();
        readonly Dictionary<RoomDeviceField,Label> statuses=new Dictionary<RoomDeviceField,Label>();
        readonly Dictionary<Label,Func<string>> shared=new Dictionary<Label,Func<string>>();
        readonly TextBox name;
        readonly Label inventoryStatus;
        readonly Button addRoom,removeRoom,vacuumHelp;
        IEnumerable<HaEntity> inventory=new HaEntity[0];
        bool inventoryReady, filling;
        RoomBinding selected;
        Button selectedRoomButton;

        internal SmartRoomSettings(SmartSetupTheme theme,Form owner,SmartSettings draft,TableLayoutPanel page,Func<Task> refresh,string roomId) {
            this.theme=theme;this.draft=draft;this.owner=owner;
            SmartSetupTheme.Add(page,theme.Text("방과 기기",true));
            SmartSetupTheme.Add(page,theme.Text("방을 고르고 기기 이름을 선택하세요."));
            var inventoryRow=SmartSetupTheme.Row();
            inventoryStatus=theme.Text("");
            var reload=theme.Button("기기 목록 다시 읽기");
            reload.Click+=async(s,e)=> {
                reload.Enabled=false;
                try { await refresh(); }
                finally { if(!reload.IsDisposed)reload.Enabled=true; }
            };
            vacuumHelp=theme.Button("청소기 추가 방법");
            vacuumHelp.Click+=(s,e)=>ShowVacuumHelp();
            inventoryRow.Controls.Add(reload);inventoryRow.Controls.Add(vacuumHelp);
            SmartSetupTheme.Add(page,inventoryRow);SmartSetupTheme.Add(page,inventoryStatus);

            addRoom=theme.Button("방 추가");
            addRoom.Click+=(s,e)=> { var room=new RoomBinding();draft.Rooms.Add(room);SelectRoom(room);name.Focus();name.SelectAll(); };
            SmartSetupTheme.Add(page,theme.Text("설정할 방",true));SmartSetupTheme.Add(page,roomButtons);
            var identity=theme.Section("방 이름");
            name=theme.Input("방 이름","");
            name.TextChanged+=(s,e)=> {
                if(filling)return;
                selected.Name=name.Text.Trim();
                selectedRoomButton.Text=RoomName(selected);
            };
            removeRoom=theme.Button("이 방 삭제");
            removeRoom.Click+=(s,e)=> {
                if(draft.Rooms.Count<2)return;
                int index=draft.Rooms.IndexOf(selected);
                draft.Rooms.RemoveAt(index);
                SelectRoom(draft.Rooms[Math.Min(index,draft.Rooms.Count-1)]);
            };
            SmartSetupTheme.Add(identity,name);SmartSetupTheme.Add(identity,removeRoom);SmartSetupTheme.Add(page,identity);

            var cards=new TableLayoutPanel { Dock=DockStyle.Top, AutoSize=true, AutoSizeMode=AutoSizeMode.GrowAndShrink,
                ColumnCount=2, RowCount=3, Margin=new Padding(0) };
            cards.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,50));cards.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,50));
            cards.RowStyles.Add(new RowStyle(SizeType.AutoSize));cards.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            cards.Controls.Add(DeviceCard(RoomDeviceField.Vacuum),0,0);
            cards.Controls.Add(DeviceCard(RoomDeviceField.Speaker),1,0);
            cards.Controls.Add(DeviceCard(RoomDeviceField.Window),0,1);
            cards.Controls.Add(DeviceCard(RoomDeviceField.Dryer),1,1);
            cards.Controls.Add(DeviceCard(RoomDeviceField.Lamp),0,2);
            cards.Controls.Add(DeviceCard(RoomDeviceField.Climate),1,2);
            SmartSetupTheme.Add(page,cards);

            AddOptions(page,"방별 청소 동작 설정",DeviceCard(RoomDeviceField.Script));
            var media=theme.Section("구글 스피커 재생목록과 CCTV");
            SmartSetupTheme.Add(media,theme.Text("유튜브 영상·재생목록 주소는 스마트홈의 구글 스피커 연결 카드에서 관리합니다."));
            SmartSetupTheme.Add(media,DeviceCard(RoomDeviceField.Camera));
            AddOptions(page,"구글 스피커 재생목록과 CCTV 설정",media);
            var reservation=theme.Section("예약 재생");
            SmartSetupTheme.Add(reservation,theme.Text("고른 스피커와 음성 읽기 엔진은 이 PC의 설정 파일에만 저장합니다."));
            SmartSetupTheme.Add(reservation,SharedCard(RoomDeviceField.ReservationSpeaker,()=>draft.ReservationSpeaker,value=>draft.ReservationSpeaker=value));
            SmartSetupTheme.Add(reservation,SharedCard(RoomDeviceField.ReservationTts,()=>draft.ReservationTts,value=>draft.ReservationTts=value));
            // Shown open until a speaker is chosen, so the card's setup button lands on the choice.
            AddOptions(page,"예약 재생 설정",reservation,String.IsNullOrEmpty(draft.ReservationSpeaker));
            SelectRoom(draft.Rooms.Find(room=>room.Id==roomId)??draft.Rooms[0]);
        }

        static string RoomName(RoomBinding room) { return String.IsNullOrWhiteSpace(room.Name)?"이름 없는 방":room.Name; }

        void SelectRoom(RoomBinding room) {
            selected=room;filling=true;
            name.Text=room.Name??"";
            filling=false;removeRoom.Enabled=draft.Rooms.Count>1;
            roomButtons.Controls.Remove(addRoom);
            foreach(var old in roomButtons.Controls.Cast<Control>().ToArray())old.Dispose();
            foreach(var entry in draft.Rooms) {
                RoomBinding item=entry;
                var button=theme.Button(RoomName(item),item==room);
                button.Click+=(s,e)=> { SelectRoom(item);selectedRoomButton.Focus(); };
                roomButtons.Controls.Add(button);
                if(item==room)selectedRoomButton=button;
            }
            roomButtons.Controls.Add(addRoom);
            UpdateDevices();
        }

        TableLayoutPanel DeviceCard(RoomDeviceField field) {
            var card=theme.Section(field.Title);
            card.Margin=new Padding(0,0,8,8);
            SmartSetupTheme.Add(card,theme.Text(field.Hint,false,205));
            var status=theme.Text("",false,205);statuses.Add(field,status);
            SmartSetupTheme.Add(card,status);
            var pick=theme.Button("선택");
            pick.AccessibleName=field.Title+" 선택";
            pick.Click+=(s,e)=> {
                using(var picker=new RoomDevicePicker(theme,owner,RoomName(selected),field,inventory,inventoryReady,field.Read(selected))) {
                    if(picker.ShowDialog(owner)!=DialogResult.OK)return;
                    if(picker.ApplyToAllRooms) {
                        foreach(var room in draft.Rooms)field.Write(room,picker.Value);
                    } else {
                        field.Write(selected,picker.Value);
                    }
                    UpdateDevices();
                }
            };
            SmartSetupTheme.Add(card,pick);
            return card;
        }

        TableLayoutPanel SharedCard(RoomDeviceField field,Func<string> read,Action<string> write) {
            var card=theme.Section(field.Title);
            card.Margin=new Padding(0,0,8,8);
            SmartSetupTheme.Add(card,theme.Text(field.Hint,false,205));
            var status=theme.Text("",false,205);shared.Add(status,read);
            SmartSetupTheme.Add(card,status);
            var pick=theme.Button("선택");
            pick.AccessibleName=field.Title+" 선택";
            pick.Click+=(s,e)=> {
                using(var picker=new RoomDevicePicker(theme,owner,"예약 재생",field,inventory,inventoryReady,read()??"")) {
                    if(picker.ShowDialog(owner)!=DialogResult.OK)return;
                    write(picker.Value);
                    UpdateDevices();
                }
            };
            SmartSetupTheme.Add(card,pick);
            return card;
        }

        void AddOptions(TableLayoutPanel parent,string title,Control content,bool open=false) {
            var button=theme.Button(title+(open?" 접기":" 열기"));
            content.Visible=open;
            button.Click+=(s,e)=> {
                content.Visible=!content.Visible;
                button.Text=title+(content.Visible?" 접기":" 열기");
            };
            SmartSetupTheme.Add(parent,button);SmartSetupTheme.Add(parent,content);
        }

        internal void SetInventory(IEnumerable<HaEntity> devices,bool ready,string status) {
            inventory=devices;inventoryReady=ready;
            bool anyVacuum=inventory.Any(device=>RoomDeviceField.Vacuum.AcceptsId(device.Id));
            bool workingVacuum=inventory.Any(device=>RoomDeviceField.Vacuum.AcceptsId(device.Id) && device.Available);
            inventoryStatus.Text=!ready?status:!anyVacuum?"청소기가 목록에 없어요. Home Assistant에서 청소기를 먼저 추가해 주세요.":
                !workingVacuum?"청소기가 검색됐지만 현재 응답하지 않아요.":statuses.Keys.Sum(field=>field.Find(inventory,"",false,field.Read(selected)).Count())+"개 기기를 선택할 수 있어요.";
            inventoryStatus.ForeColor=ready&&workingVacuum?theme.Accent:theme.Warning;
            vacuumHelp.Visible=ready&&!anyVacuum;
            UpdateDevices();
        }

        void UpdateDevices() {
            foreach(var pair in statuses)ShowDevice(pair.Value,pair.Key.Read(selected));
            foreach(var pair in shared)ShowDevice(pair.Key,pair.Value());
        }

        void ShowDevice(Label label,string id) {
            var device=inventory.FirstOrDefault(item=>item.Id==id);
            label.Text=String.IsNullOrEmpty(id)?"연결 전":device!=null?
                device.Name+(device.Available?" · 선택됨":" · 연결 불가"):
                id+(inventoryReady?" · 목록에서 찾을 수 없음":" · 저장된 기기");
            label.ForeColor=device!=null&&device.Available?theme.Accent:theme.Muted;
        }

        void ShowVacuumHelp() {
            using(var form=new Form { Text="청소기를 목록에 추가하는 법",ClientSize=new Size(500,210),
                StartPosition=FormStartPosition.CenterParent,ShowInTaskbar=false,MinimizeBox=false,MaximizeBox=false }) {
                theme.StyleForm(form,owner);
                var content=SmartSetupTheme.Stack();content.Padding=new Padding(18);
                SmartSetupTheme.Add(content,theme.Text("청소기를 목록에 추가하는 법",true));
                SmartSetupTheme.Add(content,theme.Text("1. 청소기의 제조사와 모델을 확인하세요."));
                SmartSetupTheme.Add(content,theme.Text("2. Home Assistant의 설정 → 기기 및 서비스에서 해당 연동을 추가하세요."));
                SmartSetupTheme.Add(content,theme.Text("3. 이 창에서 기기 목록을 다시 읽고 청소기 이름을 선택하세요."));
                var close=theme.Button("닫기",true);close.DialogResult=DialogResult.Cancel;
                SmartSetupTheme.Add(content,close);form.CancelButton=close;form.Controls.Add(content);
                form.ShowDialog(owner);
            }
        }
    }

    internal sealed class RoomDevicePicker : Form {
        sealed class Choice {
            internal readonly HaEntity Device;
            internal Choice(HaEntity device){Device=device;}
            public override string ToString(){
                return Device.Name+"   ·   "+Device.Id+(Device.IsMusicAssistantSpeaker?"   ·   Music Assistant":"")+
                    (Device.Available?"":"   ·   연결 불가");
            }
        }
        internal string Value { get; private set; }
        internal bool ApplyToAllRooms { get; private set; }

        internal RoomDevicePicker(SmartSetupTheme theme,Form owner,string room,RoomDeviceField field,IEnumerable<HaEntity> inventory,bool ready,string current) {
            theme.StyleForm(this,owner);
            bool isSpeaker=field==RoomDeviceField.Speaker;
            Text=field.Title+" 선택";ClientSize=new Size(610,isSpeaker?475:440);MinimumSize=new Size(530,400);
            StartPosition=FormStartPosition.CenterParent;ShowInTaskbar=false;MinimizeBox=false;
            var scroller=new Panel { Dock=DockStyle.Fill, AutoScroll=true, Padding=new Padding(17) };
            var stack=SmartSetupTheme.Stack();scroller.Controls.Add(stack);Controls.Add(scroller);
            SmartSetupTheme.Add(stack,theme.Text(room+" · "+field.Title,true));
            var search=theme.Input("기기 이름 또는 ID","");SmartSetupTheme.Add(stack,theme.Text("기기 이름 또는 ID로 검색"));SmartSetupTheme.Add(stack,search);
            var unavailable=theme.Check("연결 불가 기기도 표시");SmartSetupTheme.Add(stack,unavailable);
            var choices=new ListBox { AccessibleName="검색된 기기",Dock=DockStyle.Top,Height=145,IntegralHeight=false,
                BackColor=theme.Sidebar,ForeColor=theme.Ink,BorderStyle=BorderStyle.FixedSingle };
            var state=theme.Text("");SmartSetupTheme.Add(stack,choices);SmartSetupTheme.Add(stack,state);
            var manual=theme.Check("기기 ID 직접 입력");SmartSetupTheme.Add(stack,manual);
            var id=theme.Input("기기 ID",current);id.Visible=false;SmartSetupTheme.Add(stack,id);
            CheckBox allRooms=null;
            if(isSpeaker) {
                allRooms=theme.Check("이 스피커를 모든 방에 연결");
                SmartSetupTheme.Add(stack,allRooms);
            }
            var buttons=SmartSetupTheme.Row();
            var accept=theme.Button("이 기기 선택",true);
            var clear=theme.Button("현재 기기 해제");clear.Visible=!String.IsNullOrEmpty(current);
            var cancel=theme.Button("취소");cancel.DialogResult=DialogResult.Cancel;
            buttons.Controls.Add(accept);buttons.Controls.Add(clear);buttons.Controls.Add(cancel);SmartSetupTheme.Add(stack,buttons);

            Action update=()=> {
                var selected=choices.SelectedItem as Choice;
                accept.Enabled=manual.Checked?field.AcceptsId(id.Text.Trim()):selected!=null&&selected.Device.Available;
            };
            Action filter=()=> {
                var matches=field.Find(inventory,search.Text.Trim(),unavailable.Checked,current).Select(d=>new Choice(d)).ToArray();
                choices.BeginUpdate();choices.Items.Clear();choices.Items.AddRange(matches);
                choices.SelectedIndex=Array.FindIndex(matches,item=>item.Device.Id==current);
                choices.EndUpdate();
                state.Text=matches.Length>0?matches.Length+"개 기기":!ready?"기기 목록을 먼저 읽으면 이름으로 선택할 수 있어요.":
                    field==RoomDeviceField.Vacuum?"검색된 청소기가 없어요. 검색 조건이나 Home Assistant 연동을 확인하세요.":"검색된 기기가 없어요. 검색 조건을 확인하세요.";
                update();
            };
            search.TextChanged+=(s,e)=>filter();unavailable.CheckedChanged+=(s,e)=>filter();
            choices.SelectedIndexChanged+=(s,e)=>update();id.TextChanged+=(s,e)=>update();
            manual.CheckedChanged+=(s,e)=> { id.Visible=manual.Checked;choices.Enabled=!manual.Checked;update();if(manual.Checked)id.Focus(); };
            accept.Click+=(s,e)=> {
                if(!accept.Enabled)return;
                Value=manual.Checked?id.Text.Trim():((Choice)choices.SelectedItem).Device.Id;
                ApplyToAllRooms=allRooms!=null && allRooms.Checked;
                DialogResult=DialogResult.OK;
            };
            choices.DoubleClick+=(s,e)=> { if(accept.Enabled&&!manual.Checked)accept.PerformClick(); };
            clear.Click+=(s,e)=> { Value="";DialogResult=DialogResult.OK; };
            AcceptButton=accept;CancelButton=cancel;
            Shown+=(s,e)=>search.Focus();
            filter();
        }
    }
}
