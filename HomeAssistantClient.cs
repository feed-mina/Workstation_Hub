using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    internal sealed class HaEntity {
        internal string Id, Name, State, Updated;
        internal int Features;
        internal Dictionary<string,object> Attributes;
        internal bool Available { get { return State!="unavailable" && State!="unknown"; } }
        internal object Attribute(string key) {
            object value;
            return Attributes!=null && Attributes.TryGetValue(key,out value)?value:null;
        }
        internal bool IsMusicAssistantSpeaker {
            get { return Attribute("mass_player_type") is string && !Equals(Attribute("device_class"),"tv"); }
        }
        internal bool IsVolumeMuted { get { return Equals(Attribute("is_volume_muted"),true); } }
        internal int? VolumePercent {
            get {
                var volume=Number("volume_level");
                return volume>=0 && volume<=1?(int?)Math.Round(volume.Value*100,MidpointRounding.AwayFromZero):null;
            }
        }
        internal string MediaTitle { get { return Attribute("media_title") as string; } }
        internal string MediaRevision { get { return String.Join("\n",State,Updated,Attribute("media_content_id"),MediaTitle); } }
        internal bool HasOption(string key,string option) {
            var values=Attribute(key) as IEnumerable;
            return values!=null && values.Cast<object>().Any(value=>String.Equals(option,value as string,StringComparison.Ordinal));
        }
        internal double? Number(string key) {
            object value=Attribute(key);
            double number;
            return value!=null && Double.TryParse(Convert.ToString(value,System.Globalization.CultureInfo.InvariantCulture),
                System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out number) &&
                !Double.IsNaN(number) && !Double.IsInfinity(number)?(double?)number:null;
        }
        internal double? BrightnessPercent {
            get {
                var brightness=Number("brightness");
                return State=="off"?(double?)0:brightness.HasValue?(double?)Math.Round(Math.Max(0,Math.Min(255,brightness.Value))*100/255):null;
            }
        }
    }
    internal sealed class HomeAssistantClient : IDisposable {
        internal const int TimeoutSeconds=8;
        readonly HttpClient client;
        internal Dictionary<string,HaEntity> Entities=new Dictionary<string,HaEntity>();
        internal HashSet<string> Services=new HashSet<string>();
        internal string Status="Home Assistant 연결 전";
        internal DateTime? UpdatedUtc;
        internal HomeAssistantClient() : this(new HttpClientHandler { AllowAutoRedirect=false }) {}
        internal HomeAssistantClient(HttpMessageHandler handler) { client=new HttpClient(handler) { Timeout=TimeSpan.FromSeconds(TimeoutSeconds) }; }
        internal static Uri BaseAddress(string address) {
            Uri uri;
            if(!Uri.TryCreate(address,UriKind.Absolute,out uri) || (uri.Scheme!="http" && uri.Scheme!="https") || uri.UserInfo.Length>0 || uri.Query.Length>0 || uri.Fragment.Length>0)
                throw new ArgumentException("Home Assistant 주소를 http://집주소:8123 형식으로 입력하세요.");
            return new Uri(address.TrimEnd('/')+"/");
        }
        internal async Task<object> Request(SmartSettings settings,string path,object data,CancellationToken token) {
            using(var request=new HttpRequestMessage(data==null?HttpMethod.Get:HttpMethod.Post,new Uri(BaseAddress(settings.HaAddress),"api/"+path))) {
                request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",LocalData.Unprotect(settings.HaTokenProtected));
                if(data!=null) request.Content=new StringContent(LocalData.Encode(data),Encoding.UTF8,"application/json");
                using(var response=await client.SendAsync(request,token)) {
                    if(response.StatusCode==HttpStatusCode.Unauthorized) throw new InvalidOperationException("Home Assistant 연결 토큰을 확인하세요.");
                    if(response.StatusCode==HttpStatusCode.Forbidden && path.StartsWith("config/automation/config/",StringComparison.Ordinal))
                        throw new InvalidOperationException("Home Assistant 관리자 계정의 연결 토큰으로 집 자동화를 편집하세요.");
                    if(!response.IsSuccessStatusCode) throw new InvalidOperationException("Home Assistant 응답 오류 · "+(int)response.StatusCode);
                    return LocalData.Decode<object>(await response.Content.ReadAsStringAsync());
                }
            }
        }
        internal async Task<Dictionary<string,HaEntity>> ReadEntities(SmartSettings settings,CancellationToken token) {
            var states=(IEnumerable)await Request(settings,"states",null,token);
            var entities=new Dictionary<string,HaEntity>();
            foreach(Dictionary<string,object> state in states) {
                var attributes=(Dictionary<string,object>)state["attributes"];
                string id=(string)state["entity_id"];
                object updated;state.TryGetValue("last_updated",out updated);
                object name,features;
                entities[id]=new HaEntity { Id=id,State=(string)state["state"],Updated=updated as string,Attributes=attributes,
                    Name=attributes.TryGetValue("friendly_name",out name)?Convert.ToString(name):id,
                    Features=attributes.TryGetValue("supported_features",out features)?Convert.ToInt32(features):0 };
            }
            return entities;
        }
        internal async Task Refresh(SmartSettings settings,CancellationToken token) {
            if(String.IsNullOrEmpty(settings.HaTokenProtected)) { Status="설정에서 Home Assistant를 연결하세요."; UpdatedUtc=null; return; }
            try {
                var entities=await ReadEntities(settings,token);
                var services=new HashSet<string>();
                foreach(Dictionary<string,object> domain in (IEnumerable)await Request(settings,"services",null,token))
                    foreach(string name in ((Dictionary<string,object>)domain["services"]).Keys) services.Add(domain["domain"]+"."+name);
                Entities=entities; Services=services; UpdatedUtc=DateTime.UtcNow; Status="Home Assistant 연결됨";
            } catch(OperationCanceledException) {
                if(token.IsCancellationRequested)throw;
                Status="Home Assistant 응답 시간이 초과됐어요.";UpdatedUtc=null;
            }
            catch(Exception ex) { Status=ex is HttpRequestException?"Home Assistant에 연결할 수 없습니다.":ex.Message; UpdatedUtc=null; }
        }
        internal HaEntity Find(string id) { HaEntity entity; return id!=null && Entities.TryGetValue(id,out entity)?entity:null; }
        internal object View(string id) {
            var entity=Find(id);
            return entity==null?null:new { id=entity.Id,name=entity.Name,state=entity.State,available=UpdatedUtc.HasValue&&entity.Available };
        }
        bool SpeakerSupports(string id,int feature,string service) {
            return Regex.IsMatch(id??"",@"\Amedia_player\.[a-z0-9_]+\z") && Can(id,feature) && Services.Contains(service);
        }
        internal bool CanStopMusic(string id) { return SpeakerSupports(id,4096,"media_player.media_stop"); }
        internal string MusicPlaybackIssue(string id) {
            if(String.IsNullOrEmpty(id))return "이 방에서 사용할 구글 스피커를 선택하세요.";
            var entity=Find(id);
            if(!IsReady(entity))return "선택한 스피커의 Home Assistant 연결을 확인하세요.";
            if(!Services.Contains("music_assistant.play_media"))return "소리만 듣기를 사용하려면 Home Assistant에 Music Assistant를 연결하고 YouTube Music 제공자와 스피커를 설정하세요.";
            if(!entity.IsMusicAssistantSpeaker)return "방과 기기에서 Music Assistant 표시가 있는 스피커를 선택하세요.";
            if(!SpeakerSupports(id,512,"music_assistant.play_media") || !CanStopMusic(id))
                return "이 스피커의 재생과 정지 기능을 Music Assistant에서 확인하세요.";
            return null;
        }
        internal object SpeakerView(string id) {
            if(String.IsNullOrEmpty(id))return null;
            var entity=Find(id);
            bool available=IsReady(entity);
            return new { id,name=entity==null?id:entity.Name,state=available?entity.State:null,available,
                volume=available?entity.VolumePercent:null,muted=available&&entity.IsVolumeMuted,
                canSetVolume=SpeakerSupports(id,4,"media_player.volume_set"),
                canUnmute=available&&entity.IsVolumeMuted&&SpeakerSupports(id,8,"media_player.volume_mute") };
        }
        internal Task<object> PlayMusic(SmartSettings settings,string entity,string address,string type,CancellationToken token) {
            string issue=MusicPlaybackIssue(entity);
            if(issue!=null)throw new InvalidOperationException(issue);
            return Request(settings,"services/music_assistant/play_media",new {
                entity_id=entity,media_id=address,media_type=type,enqueue="replace"
            },token);
        }
        internal bool Can(string id,int feature) {
            var entity=Find(id);
            return IsReady(entity) && (entity.Features & feature)!=0;
        }
        internal bool IsReady(HaEntity entity) {
            return UpdatedUtc.HasValue && DateTime.UtcNow-UpdatedUtc.Value<TimeSpan.FromSeconds(20) && entity!=null && entity.Available;
        }
        bool LightReady(HaEntity entity,string service) {
            return IsReady(entity) && Regex.IsMatch(entity.Id,@"^light\.[a-z0-9_]+$") && Services.Contains(service);
        }
        static bool SupportsBrightness(HaEntity entity) {
            return new[]{"brightness","color_temp","hs","xy","rgb","rgbw","rgbww","white"}
                .Any(mode=>entity.HasOption("supported_color_modes",mode));
        }
        bool ClimateModeReady(HaEntity entity,string mode) {
            return IsReady(entity) && Regex.IsMatch(entity.Id,@"^climate\.[a-z0-9_]+$") &&
                Services.Contains("climate.set_hvac_mode") && entity.HasOption("hvac_modes",mode);
        }
        bool ClimateTargetReady(HaEntity entity) {
            return IsReady(entity) && Regex.IsMatch(entity.Id,@"^climate\.[a-z0-9_]+$") &&
                entity.State=="cool" && (entity.Features&1)!=0 && Services.Contains("climate.set_temperature") &&
                entity.Number("temperature").HasValue && entity.Number("min_temp")<entity.Number("max_temp");
        }
        internal object LampView(string id) {
            if(String.IsNullOrEmpty(id))return null;
            var entity=Find(id);
            bool available=IsReady(entity);
            bool on=available && entity.State=="on";
            return new { name=entity==null?id:entity.Name,state=available?entity.State:null,available,
                value=available?entity.BrightnessPercent:null,canToggle=LightReady(entity,on?"light.turn_off":"light.turn_on"),
                canAdjust=LightReady(entity,"light.turn_on") && Services.Contains("light.turn_off") && SupportsBrightness(entity) };
        }
        internal object ClimateView(string id) {
            if(String.IsNullOrEmpty(id))return null;
            var entity=Find(id);
            bool available=IsReady(entity);
            return new { name=entity==null?id:entity.Name,state=available?entity.State:null,available,
                value=available?entity.Number("temperature"):null,min=available?entity.Number("min_temp"):null,
                max=available?entity.Number("max_temp"):null,
                canToggle=ClimateModeReady(entity,available && entity.State=="cool"?"off":"cool"),canAdjust=ClimateTargetReady(entity) };
        }
        internal bool ScriptReady(string id) { var entity=Find(id); return UpdatedUtc.HasValue && DateTime.UtcNow-UpdatedUtc.Value<TimeSpan.FromSeconds(20) && entity!=null && entity.Available && id.StartsWith("script.") && Services.Contains("script.turn_on"); }
        internal async Task<byte[]> Camera(SmartSettings settings,string entity,CancellationToken token,int maxBytes=20*1024*1024) {
            var device=Find(entity);
            if(!UpdatedUtc.HasValue || device==null || !device.Available || !Regex.IsMatch(entity,@"^camera\.[a-z0-9_]+$"))throw new InvalidOperationException("사진 수집용 카메라를 연결하세요.");
            using(var request=new HttpRequestMessage(HttpMethod.Get,new Uri(BaseAddress(settings.HaAddress),"api/camera_proxy/"+entity))) {
                request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",LocalData.Unprotect(settings.HaTokenProtected));
                using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token)) {
                    response.EnsureSuccessStatusCode();
                    if(response.Content.Headers.ContentLength>maxBytes)throw new IOException("카메라 사진이 너무 큽니다.");
                    using(var input=await response.Content.ReadAsStreamAsync())
                    using(var output=new System.IO.MemoryStream()) {
                        var buffer=new byte[65536];int count;
                        while((count=await input.ReadAsync(buffer,0,buffer.Length,token))>0) {
                            output.Write(buffer,0,count);
                            if(output.Length>maxBytes)throw new IOException("카메라 사진이 너무 큽니다.");
                        }
                        return output.ToArray();
                    }
                }
            }
        }
        internal async Task Execute(SmartSettings settings,RoomBinding room,string action,CancellationToken token,string value=null) {
            string service,entity;
            var data=new Dictionary<string,object>();
            switch(action) {
                case "start": service="vacuum.start";entity=room.Vacuum;if(!Can(entity,8192))throw new InvalidOperationException("청소 시작 지원과 기기 연결을 확인하세요.");break;
                case "pause": service="vacuum.pause";entity=room.Vacuum;if(!Can(entity,4))throw new InvalidOperationException("일시정지 지원과 기기 연결을 확인하세요.");break;
                case "return": service="vacuum.return_to_base";entity=room.Vacuum;if(!Can(entity,16))throw new InvalidOperationException("복귀 지원과 기기 연결을 확인하세요.");break;
                case "room-clean": service="script.turn_on";entity=room.CleanScript;if(!ScriptReady(entity))throw new InvalidOperationException("이 방의 청소 스크립트를 먼저 연결하세요.");break;
                case "classic": case "pop":
                    service="music_assistant.play_media";entity=room.Speaker;
                    if(!Can(entity,512))throw new InvalidOperationException("음악 재생 장치 연결을 확인하세요.");
                    string playlist=action=="classic"?room.Classic:room.Pop;
                    if(String.IsNullOrWhiteSpace(playlist))throw new InvalidOperationException("재생목록을 설정에서 연결하세요.");
                    data["media_id"]=playlist;data["media_type"]="playlist";data["enqueue"]="replace";break;
                case "music-stop": service="media_player.media_stop";entity=room.Speaker;if(!CanStopMusic(entity))throw new InvalidOperationException("이 장치의 정지 지원과 연결을 확인하세요.");break;
                case "speaker-volume":
                    entity=room.Speaker;service="media_player.volume_set";
                    int volume;
                    if(!Int32.TryParse(value,System.Globalization.NumberStyles.None,System.Globalization.CultureInfo.InvariantCulture,out volume) || volume>100)
                        throw new ArgumentException("볼륨은 0~100%에서 선택하세요.");
                    if(!SpeakerSupports(entity,4,service))
                        throw new InvalidOperationException("볼륨 조절을 지원하는 스피커의 연결을 확인하세요.");
                    data["volume_level"]=volume/100.0;
                    break;
                case "speaker-unmute":
                    entity=room.Speaker;service="media_player.volume_mute";
                    if(!SpeakerSupports(entity,8,service))
                        throw new InvalidOperationException("음소거 해제를 지원하는 스피커의 연결을 확인하세요.");
                    data["is_volume_muted"]=false;
                    break;
                case "lamp-on": case "lamp-off": case "lamp-brightness":
                    entity=room.Lamp;
                    var lamp=Find(entity);
                    service=action=="lamp-off"?"light.turn_off":"light.turn_on";
                    if(action=="lamp-brightness") {
                        int brightness;
                        if(!Int32.TryParse(value,out brightness) || brightness<0 || brightness>100)
                            throw new ArgumentException("스탠드 밝기는 0~100%에서 선택하세요.");
                        if(lamp==null || !SupportsBrightness(lamp))throw new InvalidOperationException("밝기 조절을 지원하는 스탠드를 연결하세요.");
                        if(brightness==0)service="light.turn_off";
                        else data["brightness_pct"]=brightness;
                    }
                    if(!LightReady(lamp,service))throw new InvalidOperationException("책상 스탠드 연결 상태를 확인하세요.");
                    break;
                case "cool-on": case "cool-off":
                    entity=room.Climate;
                    service="climate.set_hvac_mode";
                    string mode=action=="cool-on"?"cool":"off";
                    if(!ClimateModeReady(Find(entity),mode))throw new InvalidOperationException("냉방기의 연결과 지원 모드를 확인하세요.");
                    data["hvac_mode"]=mode;
                    break;
                case "cool-colder": case "cool-warmer":
                    entity=room.Climate;
                    service="climate.set_temperature";
                    var climate=Find(entity);
                    if(!ClimateTargetReady(climate))throw new InvalidOperationException("냉방을 켜고 설정 온도 조절을 지원하는지 확인하세요.");
                    double step=climate.Number("target_temp_step").GetValueOrDefault(1);
                    double target=climate.Number("temperature").Value+(action=="cool-warmer"?1:-1)*(step>0?step:1);
                    data["temperature"]=Math.Round(Math.Max(climate.Number("min_temp").Value,Math.Min(climate.Number("max_temp").Value,target)),6);
                    break;
                default: throw new ArgumentException("지원하지 않는 집 명령입니다.");
            }
            if(!Services.Contains(service) || !Regex.IsMatch(entity??"",@"^[a-z_]+\.[a-z0-9_]+$")) throw new InvalidOperationException("Home Assistant에서 해당 동작을 사용할 수 없습니다.");
            data["entity_id"]=entity;
            await Request(settings,"services/"+service.Replace('.', '/'),data,token);
        }
        public void Dispose() { client.Dispose(); }
    }
}
