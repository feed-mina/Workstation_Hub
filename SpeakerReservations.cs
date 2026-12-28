using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    internal sealed class SpeakerReservations {
        const string RemoteSensor="sensor.work_cycle_speaker_reservations";
        const string CustomPrefix="wsh_speaker_daily_";
        const string ConfigRoute="config/automation/config/";
        const string ScheduledVolume="{{ (states('input_number.work_cycle_speaker_volume') | float(45) if states('input_number.work_cycle_speaker_settings_revision') | int(-1) >= 0 else 45) / 100 }}";
        readonly Dictionary<string,TimeSpan> times=new Dictionary<string,TimeSpan>();
        HomeAssistantClient source;
        DateTime readAgainUtc;
        static readonly DateTimeOffset Epoch=new DateTimeOffset(1970,1,1,0,0,0,TimeSpan.Zero);
        static readonly TimeSpan Seoul=TimeSpan.FromHours(9);
        static readonly DateTimeOffset LatestDisplayTime=DateTimeOffset.MaxValue-Seoul;
        static readonly string[] Statuses={"scheduled","waiting","sent","missed","expired","expires_before","revoked"};
        // Each person picks the speaker and the speech engine in settings; neither is built in.
        // These fixed automation IDs are listed only when the connected Home Assistant has them.
        // Stable IDs keep the list independent of localized friendly names or entity renames.
        static readonly Dictionary<string,string> Routines=new Dictionary<string,string> {
            {"codex_daily_morning_0800","아침 시작"},
            {"codex_daily_break_1400","잠깐 쉬기"},
            {"codex_daily_study_2000","공부 시작"},
            {"codex_daily_bedtime_2330","취침 준비"}
        };

        static DateTimeOffset? ReadTime(string value) {
            DateTimeOffset parsed;
            return DateTimeOffset.TryParse(value,CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out parsed)?(DateTimeOffset?)parsed:null;
        }
        static string DateLabel(DateTimeOffset? value) {
            return value.HasValue && value.Value<=LatestDisplayTime?value.Value.ToOffset(Seoul).ToString("MM/dd HH:mm",CultureInfo.InvariantCulture):null;
        }
        static int? Percent(object value) {
            decimal number;
            return value!=null && Decimal.TryParse(Convert.ToString(value,CultureInfo.InvariantCulture),NumberStyles.Number,CultureInfo.InvariantCulture,out number)
                && number>=0 && number<=100 && number==Decimal.Truncate(number)?(int?)number:null;
        }
        static object Field(IDictionary<string,object> row,string key) {
            object value;
            return row.TryGetValue(key,out value)?value:null;
        }
        static DateTimeOffset? Timestamp(object value) {
            long ms;
            return Int64.TryParse(Convert.ToString(value,CultureInfo.InvariantCulture),NumberStyles.Integer,CultureInfo.InvariantCulture,out ms)
                && ms>0 && ms<(LatestDisplayTime-Epoch).TotalMilliseconds?(DateTimeOffset?)Epoch.AddMilliseconds(ms):null;
        }
        static object RemoteRow(IDictionary<string,object> row) {
            var label=Field(row,"title") as string;
            var status=Field(row,"status") as string;
            var at=Timestamp(Field(row,"scheduled_at"));
            if(String.IsNullOrWhiteSpace(label) || label.Length>280 || !at.HasValue || !Statuses.Contains(status))return null;
            return new {title=label,at=DateLabel(at),sentAt=DateLabel(Timestamp(Field(row,"dispatched_at"))),
                status,mode=Field(row,"playback_mode") as string};
        }

        internal object Build(HomeAssistantClient client,SmartSettings settings,string speakerId,DateTimeOffset now) {
            if(!AppliesTo(settings,speakerId))return null;
            var connected=client.UpdatedUtc.HasValue;
            var home=new List<object>();
            if(connected) {
                foreach(var id in RoutineIds(client).OrderBy(id=>ScheduledAt(client,id)??TimeSpan.MaxValue)) {
                    var automation=FindAutomation(client,id);
                    if(automation==null)continue;

                    bool? enabled=automation.State=="on"?(bool?)true:automation.State=="off"?(bool?)false:null;
                    var label=enabled==true?"켜짐":enabled==false?"꺼짐":"확인 불가";
                    string next=null;
                    var time=ScheduledAt(client,id);
                    if(enabled==true && time.HasValue) {
                        var local=now.ToOffset(Seoul);
                        var date=new DateTimeOffset(local.Date.Add(time.Value),Seoul);
                        next=DateLabel(date>local?date:date.AddDays(1));
                    }
                    home.Add(new {id,title=RoutineTitle(id,automation),time=time.HasValue?TimeLabel(time.Value):null,status=label,next,enabled,
                        canEdit=time.HasValue && client.IsReady(automation) && enabled.HasValue,
                        canToggle=CanSetRoutine(client,automation,enabled!=true),
                        last=DateLabel(ReadTime(automation.Attribute("last_triggered") as string))});
                }
            }

            var sensor=connected?client.Find(RemoteSensor):null;
            var checkedAt=sensor!=null&&sensor.Available&&Equals(sensor.Attribute("timezone"),"Asia/Seoul")?ReadTime(sensor.State):null;
            var rows=sensor==null?null:sensor.Attribute("rows") as IEnumerable;
            var ready=checkedAt.HasValue && now-checkedAt.Value>=TimeSpan.FromSeconds(-15) && now-checkedAt.Value<=TimeSpan.FromMinutes(3)
                && rows!=null && !(rows is string) && !(rows is IDictionary);
            var workCycle=ready?rows.Cast<object>().OfType<IDictionary<string,object>>().Take(30).Select(RemoteRow).Where(row=>row!=null).ToArray():new object[0];
            var preset=connected?client.Find("input_number.work_cycle_speaker_volume"):null;
            var workCycleVolume=ready?Percent(sensor.Attribute("preset_volume")):null;
            return new {home,canAdd=CanAdd(client,settings),speechChosen=IsEntity(settings.ReservationTts,"tts"),workCycle,workCycleReady=ready,checkedAt=ready?DateLabel(checkedAt):null,
                truncated=ready&&Equals(sensor.Attribute("truncated"),true),
                presetVolume=workCycleVolume??(preset!=null&&preset.Available?Percent(preset.State):null),
                settingStatus=workCycleVolume.HasValue?(Equals(sensor.Attribute("applied"),true)?"적용 확인":"적용 여부 확인 필요"):"Home Assistant에 저장된 값"};
        }

        static bool IsEntity(string id,string domain) {
            return id!=null && Regex.IsMatch(id,@"\A"+domain+@"\.[a-z0-9_]+\z");
        }

        // The card belongs to the one speaker chosen for reservations on this PC.
        internal static bool AppliesTo(SmartSettings settings,string speakerId) {
            return IsEntity(settings.ReservationSpeaker,"media_player") && String.Equals(speakerId,settings.ReservationSpeaker,StringComparison.Ordinal);
        }

        static bool IsCustom(string id) {
            return id!=null && Regex.IsMatch(id,@"\Awsh_speaker_daily_[0-9a-f]{32}\z");
        }

        static IEnumerable<string> RoutineIds(HomeAssistantClient client) {
            return Routines.Keys.Concat(client.Entities.Values.Where(e=>e.Id.StartsWith("automation.",StringComparison.Ordinal))
                .Select(e=>e.Attribute("id") as string).Where(IsCustom).Distinct(StringComparer.Ordinal));
        }

        static string RoutineTitle(string id,HaEntity entity) {
            string title;
            return Routines.TryGetValue(id,out title)?title:entity.Name;
        }

        static bool CanAdd(HomeAssistantClient client,SmartSettings settings) {
            return IsEntity(settings.ReservationSpeaker,"media_player") && IsEntity(settings.ReservationTts,"tts")
                && client.Can(settings.ReservationSpeaker,4) && client.IsReady(client.Find(settings.ReservationTts))
                && client.Services.Contains("tts.speak") && client.Services.Contains("media_player.volume_set");
        }

        TimeSpan? ScheduledAt(HomeAssistantClient client,string id) {
            TimeSpan time;
            return source==client && times.TryGetValue(id,out time)?(TimeSpan?)time:null;
        }

        static string TimeLabel(TimeSpan time) { return time.ToString(@"hh\:mm",CultureInfo.InvariantCulture); }

        static IDictionary<string,object> DailyTrigger(IDictionary<string,object> config) {
            if(config==null)return null;
            var triggers=(Field(config,"triggers")??Field(config,"trigger")) as IList;
            var trigger=triggers!=null && triggers.Count==1?triggers[0] as IDictionary<string,object>:null;
            return trigger!=null && Equals(Field(trigger,"trigger")??Field(trigger,"platform"),"time")?trigger:null;
        }

        static TimeSpan? ReadDailyTime(IDictionary<string,object> trigger) {
            TimeSpan time;
            return trigger!=null && TimeSpan.TryParseExact(Field(trigger,"at") as string,new[]{@"hh\:mm\:ss",@"hh\:mm"},CultureInfo.InvariantCulture,out time)
                ?(TimeSpan?)time:null;
        }

        static async Task<IDictionary<string,object>> ReadConfig(HomeAssistantClient client,SmartSettings settings,string id,CancellationToken token) {
            return await client.Request(settings,ConfigRoute+id,null,token) as IDictionary<string,object>;
        }

        async Task<TimeSpan?> TryReadTime(HomeAssistantClient client,SmartSettings settings,string id,CancellationToken token) {
            try { return ReadDailyTime(DailyTrigger(await ReadConfig(client,settings,id,token))); }
            catch(HttpRequestException) { return null; }
            catch(InvalidOperationException) { return null; }
            catch(OperationCanceledException) { token.ThrowIfCancellationRequested();return null; }
        }

        internal async Task RefreshTimes(HomeAssistantClient client,SmartSettings settings,CancellationToken token) {
            if(source!=client) { source=client;times.Clear();readAgainUtc=DateTime.MinValue; }
            if(!client.UpdatedUtc.HasValue || DateTime.UtcNow<readAgainUtc)return;
            var ids=RoutineIds(client).Where(id=>FindAutomation(client,id)!=null).ToArray();
            var values=await Task.WhenAll(ids.Select(id=>TryReadTime(client,settings,id,token)));
            if(source!=client)return;
            times.Clear();
            for(int i=0;i<ids.Length;i++)if(values[i].HasValue)times[ids[i]]=values[i].Value;
            readAgainUtc=DateTime.UtcNow.AddMinutes(1);
        }

        static HaEntity FindAutomation(HomeAssistantClient client,string routineId) {
            var matches=client.Entities.Values.Where(e=>e.Id.StartsWith("automation.",StringComparison.Ordinal)
                && Equals(e.Attribute("id"),routineId)).Take(2).ToArray();
            return matches.Length==1?matches[0]:null;
        }

        static bool CanSetRoutine(HomeAssistantClient client,HaEntity automation,bool enabled) {
            return client.IsReady(automation) && (automation.State=="on" || automation.State=="off")
                && client.Services.Contains(enabled?"automation.turn_on":"automation.turn_off");
        }

        static HaEntity RequireRoutine(HomeAssistantClient client,SmartSettings settings,string speakerId,string routineId) {
            if(!AppliesTo(settings,speakerId) || routineId==null || (!Routines.ContainsKey(routineId) && !IsCustom(routineId)))
                throw new ArgumentException("이 방의 집 자동화 예약을 선택하세요.");
            var automation=FindAutomation(client,routineId);
            if(!client.IsReady(automation) || (automation.State!="on" && automation.State!="off"))
                throw new InvalidOperationException("Home Assistant에서 예약 상태와 연결을 확인하세요.");
            return automation;
        }

        internal async Task<TimeSpan> ReadEditTime(HomeAssistantClient client,SmartSettings settings,string speakerId,string routineId,CancellationToken token) {
            RequireRoutine(client,settings,speakerId,routineId);
            var time=ReadDailyTime(DailyTrigger(await ReadConfig(client,settings,routineId,token)));
            if(!time.HasValue)throw new InvalidOperationException("매일 한 번 실행하는 예약의 시간을 확인할 수 없습니다.");
            return time.Value;
        }

        static async Task CheckTimeZone(HomeAssistantClient client,SmartSettings settings,CancellationToken token) {
            var config=await client.Request(settings,"config",null,token) as IDictionary<string,object>;
            if(config==null || !Equals(Field(config,"time_zone"),"Asia/Seoul"))
                throw new InvalidOperationException("예약을 저장하려면 Home Assistant의 시간대를 서울로 설정하세요.");
        }

        internal async Task<string> SaveDaily(HomeAssistantClient client,SmartSettings settings,string speakerId,string id,TimeSpan? original,
            TimeSpan time,string title,string message,CancellationToken token) {
            if(!AppliesTo(settings,speakerId) || time<TimeSpan.Zero || time>=TimeSpan.FromDays(1) || time.Ticks%TimeSpan.TicksPerMinute!=0)
                throw new ArgumentException("매일 실행할 예약 시간을 24시간 형식으로 선택하세요.");
            await CheckTimeZone(client,settings,token);
            bool creating=id==null;
            bool enabled=true;
            IDictionary<string,object> config;
            if(creating) {
                if(!IsEntity(settings.ReservationTts,"tts"))throw new InvalidOperationException("스마트홈 설정에서 예약 재생에 쓸 음성 읽기 엔진을 고르세요.");
                if(!CanAdd(client,settings))throw new InvalidOperationException("Home Assistant에서 구글 스피커와 음성 읽기 엔진 연결을 확인하세요.");
                string speaker=settings.ReservationSpeaker;
                title=(title??"").Trim();message=(message??"").Trim();
                if(title.Length==0 || title.Length>80 || message.Length==0 || message.Length>500 ||
                    message.Contains("{{") || message.Contains("{%") || message.Contains("{#"))
                    throw new ArgumentException("제목 1~80자, 읽을 문장 1~500자를 일반 글자로 입력하세요.");
                id=CustomPrefix+Guid.NewGuid().ToString("N");
                var actions=new List<object>();
                if(client.Can(speaker,8) && client.Services.Contains("media_player.volume_mute"))
                    actions.Add(new {action="media_player.volume_mute",target=new {entity_id=speaker},data=new {is_volume_muted=false}});
                actions.Add(new {action="media_player.volume_set",target=new {entity_id=speaker},data=new {volume_level=ScheduledVolume}});
                actions.Add(new {action="tts.speak",target=new {entity_id=settings.ReservationTts},data=new {media_player_entity_id=speaker,message,language="ko",cache=true}});
                config=new Dictionary<string,object> {
                    {"alias",title},{"mode","single"},
                    {"triggers",new[]{new {trigger="time",at=time.ToString(@"hh\:mm\:ss",CultureInfo.InvariantCulture)}}},
                    {"actions",actions}
                };
            } else {
                var automation=RequireRoutine(client,settings,speakerId,id);
                title=RoutineTitle(id,automation);
                enabled=automation.State=="on";
                config=await ReadConfig(client,settings,id,token);
                var trigger=DailyTrigger(config);
                var current=ReadDailyTime(trigger);
                if(!current.HasValue || current!=original)
                    throw new InvalidOperationException("예약 시간이 다른 화면에서 바뀌었습니다. 시간을 다시 열어 확인하세요.");
                if(current==time)return title+" 예약은 이미 "+TimeLabel(time)+"입니다.";
                trigger["at"]=time.ToString(@"hh\:mm\:ss",CultureInfo.InvariantCulture);
            }
            await client.Request(settings,ConfigRoute+id,config,token);
            var saved=ReadDailyTime(DailyTrigger(await ReadConfig(client,settings,id,token)));
            if(saved!=time)throw new InvalidOperationException("Home Assistant에서 저장한 예약 시간을 확인하지 못했습니다.");
            source=client;times[id]=time;
            // The configuration endpoint starts the automation reload after saving.
            HaEntity live=null;
            for(int attempt=0;attempt<3;attempt++) {
                await Task.Delay(500,token);
                await client.Refresh(settings,token);
                live=FindAutomation(client,id);
                if(client.IsReady(live))break;
            }
            if(!client.IsReady(live))throw new InvalidOperationException("예약 시간은 저장됐습니다. Home Assistant에서 예약 상태를 확인하세요.");
            if(live.State!=(enabled?"on":"off"))await SetRoutine(client,settings,speakerId,id,enabled,token);
            return title+(creating?" 예약을 추가했습니다. ":" 예약 시간을 변경했습니다. ")+"매일 "+TimeLabel(time);
        }

        internal static async Task<string> SetRoutine(HomeAssistantClient client,SmartSettings settings,string speakerId,
            string routineId,bool enabled,CancellationToken token) {
            var automation=RequireRoutine(client,settings,speakerId,routineId);
            if(!CanSetRoutine(client,automation,enabled))throw new InvalidOperationException("Home Assistant에서 예약 상태와 연결을 확인하세요.");
            string expected=enabled?"on":"off";
            if(automation.State!=expected) {
                var data=new Dictionary<string,object> { {"entity_id",automation.Id} };
                if(!enabled)data["stop_actions"]=false;
                await client.Request(settings,enabled?"services/automation/turn_on":"services/automation/turn_off",data,token);
                await client.Refresh(settings,token);
            }
            var actual=FindAutomation(client,routineId);
            if(!client.IsReady(actual) || actual.State!=expected)
                throw new InvalidOperationException("예약 변경 요청을 보냈습니다. Home Assistant에서 적용 상태를 확인하세요.");
            return RoutineTitle(routineId,actual)+(enabled?" 예약을 켰습니다.":" 예약을 껐습니다.");
        }
    }
}
