using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using MinaDesk;

class SmartHomeTests {
    sealed class Handler : HttpMessageHandler {
        internal Func<HttpRequestMessage,Task<HttpResponseMessage>> Run;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token) { return Run(request); }
    }
    static int passed;
    static void Check(bool condition,string name) { if(!condition)throw new Exception(name);Console.WriteLine("PASS "+name);passed++; }
    static HttpResponseMessage Json(string text,int status=200) { return new HttpResponseMessage((HttpStatusCode)status){Content=new StringContent(text,Encoding.UTF8,"application/json")}; }
    static async Task Reject(Func<Task> run,string name) { bool rejected=false;try { await run(); }catch(InvalidOperationException) { rejected=true; }catch(ArgumentException) { rejected=true; }Check(rejected,name); }
    static async Task RoomChoices() {
        var requestPaths=new List<string>();
        var handler=new Handler { Run=request=> {
            requestPaths.Add(request.RequestUri.AbsolutePath);
            if(!request.RequestUri.AbsolutePath.EndsWith("/states"))return Task.FromResult(Json("{}",503));
            return Task.FromResult(Json("["+
                "{\"entity_id\":\"vacuum.living\",\"state\":\"docked\",\"attributes\":{\"friendly_name\":\"거실 로봇청소기\"}},"+
                "{\"entity_id\":\"vacuum.bedroom\",\"state\":\"unavailable\",\"attributes\":{\"friendly_name\":\"침실 로봇청소기\"}},"+
                "{\"entity_id\":\"binary_sensor.laptop_camera_in_use\",\"state\":\"on\",\"attributes\":{}},"+
                "{\"entity_id\":\"binary_sensor.living_window\",\"state\":\"off\",\"attributes\":{\"device_class\":\"window\"}},"+
                "{\"entity_id\":\"sensor.laptop_battery\",\"state\":\"50\",\"attributes\":{}},"+
                "{\"entity_id\":\"sensor.laundry_dryer\",\"state\":\"idle\",\"attributes\":{}}]"));
        }};
        var settings=new SmartSettings { HaTokenProtected=LocalData.Protect("test-token") };
        using(var client=new HomeAssistantClient(handler)) {
            var inventory=(await client.ReadEntities(settings,CancellationToken.None)).Values;
            Check(requestPaths.SequenceEqual(new[]{"/api/states"}),"settings lists devices even when the services endpoint is unavailable");
            Check(RoomDeviceField.Vacuum.Find(inventory,"청소기",false,null).Single().Id=="vacuum.living","vacuum picker searches friendly names and hides offline items");
            Check(RoomDeviceField.Vacuum.Find(inventory,"BEDROOM",true,null).Single().Id=="vacuum.bedroom","vacuum picker searches IDs and can show offline items");
            Check(RoomDeviceField.Window.Find(inventory,"",false,null).Single().Id=="binary_sensor.living_window","window picker omits unrelated laptop sensors");
            Check(RoomDeviceField.Dryer.Find(inventory,"",false,null).Single().Id=="sensor.laundry_dryer","dryer picker omits unrelated laptop sensors");
            var room=settings.Rooms[0];var originalId=room.Id;
            RoomDeviceField.Vacuum.Write(room,"vacuum.living");
            var reloaded=LocalData.Decode<SmartSettings>(LocalData.Encode(settings));
            Check(reloaded.Rooms[0].Id==originalId&&reloaded.Rooms[0].Vacuum=="vacuum.living"&&String.IsNullOrEmpty(reloaded.Rooms[1].Vacuum),
                "selected entity persists in the existing room and leaves other rooms intact");
            Check(!RoomDeviceField.Vacuum.AcceptsId("media_player.living"),"manual vacuum binding rejects another device domain");
        }
        using(var client=new HomeAssistantClient(new Handler { Run=request=> {
            var cancelled=new TaskCompletionSource<HttpResponseMessage>();cancelled.SetCanceled();return cancelled.Task;
        }})) {
            client.UpdatedUtc=DateTime.UtcNow;
            await client.Refresh(settings,CancellationToken.None);
            Check(!client.UpdatedUtc.HasValue&&!String.IsNullOrEmpty(client.Status),"background timeout clears the last connected status");
        }
    }
    static async Task Ha() {
        int calls=0;bool offline=false;string posted=null,path=null;
        var handler=new Handler { Run=async request=> {
            Check(request.Headers.Authorization.Scheme=="Bearer","HA bearer header");
            if(offline)return Json("{}",503);
            if(request.Method==HttpMethod.Post) { calls++;posted=await request.Content.ReadAsStringAsync();path=request.RequestUri.AbsolutePath;return Json("[]"); }
            if(request.RequestUri.AbsolutePath.EndsWith("states"))return Json("[{\"entity_id\":\"vacuum.robot\",\"state\":\"docked\",\"attributes\":{\"supported_features\":8212}},{\"entity_id\":\"script.bedroom\",\"state\":\"off\",\"attributes\":{}},{\"entity_id\":\"media_player.nest\",\"state\":\"idle\",\"attributes\":{\"supported_features\":4620,\"mass_player_type\":\"player\",\"volume_level\":0.45,\"is_volume_muted\":true}},{\"entity_id\":\"media_player.nest_cast\",\"state\":\"idle\",\"attributes\":{\"supported_features\":4620}},{\"entity_id\":\"binary_sensor.window\",\"state\":\"unknown\",\"attributes\":{}},"+
                "{\"entity_id\":\"light.desk\",\"state\":\"on\",\"attributes\":{\"brightness\":128,\"supported_color_modes\":[\"brightness\"]}},"+
                "{\"entity_id\":\"climate.studio\",\"state\":\"cool\",\"attributes\":{\"hvac_modes\":[\"off\",\"cool\"],\"supported_features\":1,\"temperature\":23,\"min_temp\":18,\"max_temp\":23.5,\"target_temp_step\":1}}]");
            return Json("[{\"domain\":\"vacuum\",\"services\":{\"start\":{},\"pause\":{},\"return_to_base\":{}}},{\"domain\":\"script\",\"services\":{\"turn_on\":{}}},{\"domain\":\"music_assistant\",\"services\":{\"play_media\":{}}},"+
                "{\"domain\":\"media_player\",\"services\":{\"media_stop\":{},\"volume_set\":{},\"volume_mute\":{}}},{\"domain\":\"light\",\"services\":{\"turn_on\":{},\"turn_off\":{}}},"+
                "{\"domain\":\"climate\",\"services\":{\"set_hvac_mode\":{},\"set_temperature\":{}}}]");
        }};
        var settings=new SmartSettings { HaAddress="http://127.0.0.1:8123",HaTokenProtected=LocalData.Protect("test-token") };
        var room=new RoomBinding { Vacuum="vacuum.robot",CleanScript="script.bedroom",Speaker="media_player.nest",Classic="library://playlist/1",Lamp="light.desk",Climate="climate.studio" };
        using(var ha=new HomeAssistantClient(handler)) {
            await ha.Refresh(settings,CancellationToken.None);
            Check(ha.Can(room.Vacuum,8192)&&ha.ScriptReady(room.CleanScript),"capabilities from HA");
            Check(!ha.Find("binary_sensor.window").Available,"unknown window is unavailable");
            await ha.Execute(settings,room,"room-clean",CancellationToken.None);
            Check(path=="/api/services/script/turn_on"&&posted.Contains("script.bedroom"),"room uses mapped script");
            await ha.Execute(settings,room,"classic",CancellationToken.None);
            Check(path=="/api/services/music_assistant/play_media"&&posted.Contains("library://playlist/1")&&posted.Contains("playlist"),"music uses configured playlist");
            await ha.PlayMusic(settings,room.Speaker,"ytmusic://track/AbCdEfG1234","track",CancellationToken.None);
            Check(path=="/api/services/music_assistant/play_media"&&posted.Contains("ytmusic://track/AbCdEfG1234")&&posted.Contains("media_player.nest"),
                "selected track is sent through Music Assistant to the configured speaker");
            Check(ha.CanStopMusic(room.Speaker),"registered speakers advertise a usable stop action");
            Check(ha.Find(room.Speaker).VolumePercent==45 && ha.Find(room.Speaker).IsVolumeMuted,"speaker status reports volume and mute");
            await ha.Execute(settings,room,"speaker-volume",CancellationToken.None,"45");
            var payload=LocalData.Decode<Dictionary<string,object>>(posted);
            Check(path=="/api/services/media_player/volume_set" && (string)payload["entity_id"]==room.Speaker &&
                Convert.ToDouble(payload["volume_level"])==0.45,"45 percent maps to 0.45 for the selected speaker");
            await ha.Execute(settings,room,"speaker-volume",CancellationToken.None,"0");
            payload=LocalData.Decode<Dictionary<string,object>>(posted);
            Check(Convert.ToDouble(payload["volume_level"])==0,"zero percent is a valid volume");
            await ha.Execute(settings,room,"speaker-volume",CancellationToken.None,"100");
            payload=LocalData.Decode<Dictionary<string,object>>(posted);
            Check(Convert.ToDouble(payload["volume_level"])==1,"100 percent is a valid volume");
            await ha.Execute(settings,room,"speaker-unmute",CancellationToken.None);
            payload=LocalData.Decode<Dictionary<string,object>>(posted);
            Check(path=="/api/services/media_player/volume_mute" && (string)payload["entity_id"]==room.Speaker &&
                !(bool)payload["is_volume_muted"],"speaker can leave mute explicitly");
            await Reject(()=>ha.Execute(settings,room,"speaker-volume",CancellationToken.None,"101"),"out-of-range volume is rejected");
            await Reject(()=>ha.Execute(settings,room,"speaker-volume",CancellationToken.None,"-1"),"negative volume is rejected");
            Check(ha.MusicPlaybackIssue(null)!=null && ha.MusicPlaybackIssue(room.Speaker)==null &&
                RoomDeviceField.Speaker.Find(ha.Entities.Values,"",false,null).First().Id==room.Speaker,
                "unbound rooms need a selection and Music Assistant speakers are shown before native Cast");
            await Reject(()=>ha.PlayMusic(settings,"media_player.nest_cast","ytmusic://track/AbCdEfG1234","track",CancellationToken.None),
                "native Cast is not sent to the Music Assistant play service");
            await ha.Execute(settings,room,"music-stop",CancellationToken.None);
            Check(path=="/api/services/media_player/media_stop"&&posted.Contains("media_player.nest"),"stop targets the same configured speaker");
            Check(ha.Find(room.Lamp).BrightnessPercent==50,"brightness 0-255 is displayed as a percentage");
            await ha.Execute(settings,room,"lamp-brightness",CancellationToken.None,"42");
            Check(path=="/api/services/light/turn_on"&&posted.Contains("\"brightness_pct\":42")&&posted.Contains("light.desk"),"brightness is sent to the configured desk lamp");
            await ha.Execute(settings,room,"lamp-brightness",CancellationToken.None,"0");
            Check(path=="/api/services/light/turn_off","zero brightness turns the configured light off");
            await Reject(()=>ha.Execute(settings,room,"lamp-brightness",CancellationToken.None,"101"),"invalid brightness is rejected");
            await ha.Execute(settings,room,"cool-warmer",CancellationToken.None);
            Check(path=="/api/services/climate/set_temperature"&&posted.Contains("\"temperature\":23.5")&&posted.Contains("climate.studio"),"temperature stays within the cooling device limits");
            await ha.Execute(settings,room,"cool-off",CancellationToken.None);
            Check(path=="/api/services/climate/set_hvac_mode"&&posted.Contains("\"hvac_mode\":\"off\""),"cooling off selects the device's off mode");
            ha.UpdatedUtc=DateTime.UtcNow.AddMinutes(-1);
            await Reject(()=>ha.Execute(settings,room,"start",CancellationToken.None),"stale state blocks commands");
            Check(!ha.ScriptReady(room.CleanScript),"stale scripts disabled");
            offline=true;await ha.Refresh(settings,CancellationToken.None);
            Check(!ha.UpdatedUtc.HasValue&&!ha.Can(room.Vacuum,8192),"disconnect disables cached controls");
            await Reject(()=>ha.Execute(settings,room,"shell",CancellationToken.None),"unlisted action rejected");
            await Reject(()=>ha.Execute(settings,room,"cool-on",CancellationToken.None),"disconnected cooling command is rejected");
            await Reject(()=>ha.Execute(settings,room,"speaker-volume",CancellationToken.None,"40"),"disconnected volume command is rejected");
            Check(calls==12,"no unintended command after failures");
        }
    }
    static async Task SpeakerRoutines() {
        const string speaker="media_player.test_speaker";
        const string routine="codex_daily_morning_0800";
        const string entity="automation.renamed_morning";
        var settings=new SmartSettings { HaAddress="http://127.0.0.1:8123",HaTokenProtected=LocalData.Protect("test-token"),ReservationSpeaker=speaker };
        var requests=new List<string>();
        var state="on";
        bool applies=true;
        string posted=null;
        var handler=new Handler { Run=async request=> {
            var path=request.RequestUri.AbsolutePath;
            if(request.Method==HttpMethod.Post) {
                requests.Add(path);posted=await request.Content.ReadAsStringAsync();
                if(applies)state=path.EndsWith("turn_on",StringComparison.Ordinal)?"on":"off";
                return Json("[]");
            }
            if(path=="/api/states")return Json(LocalData.Encode(new[]{new {
                entity_id=entity,state,attributes=new {id=routine,last_triggered="2026-12-06T08:00:00+09:00"}
            }}));
            return Json("[{\"domain\":\"automation\",\"services\":{\"turn_on\":{},\"turn_off\":{}}}]");
        }};
        using(var client=new HomeAssistantClient(handler)) {
            var token=CancellationToken.None;
            await client.Refresh(settings,token);
            var unchosen=new SmartSettings { HaAddress=settings.HaAddress,HaTokenProtected=settings.HaTokenProtected };
            Check(new SpeakerReservations().Build(client,unchosen,speaker,DateTimeOffset.UtcNow)==null && !SpeakerReservations.AppliesTo(unchosen,speaker)
                && !SpeakerReservations.AppliesTo(unchosen,null) && !SpeakerReservations.AppliesTo(unchosen,""),"no reservation card exists until a speaker is chosen on this PC");
            await Reject(()=>SpeakerReservations.SetRoutine(client,unchosen,speaker,routine,false,token),"routines cannot be toggled before a speaker is chosen");
            Check(new SpeakerReservations().Build(client,settings,"media_player.other",DateTimeOffset.UtcNow)==null,"only the chosen speaker's room shows the card");
            var card=LocalData.Encode(new SpeakerReservations().Build(client,settings,speaker,DateTimeOffset.UtcNow));
            Check(card.Contains(routine)&&card.Contains("\"enabled\":true")&&card.Contains("\"canToggle\":true"),"the visible routine exposes a confirmed state and a toggle");
            await SpeakerReservations.SetRoutine(client,settings,speaker,routine,false,token);
            var payload=LocalData.Decode<Dictionary<string,object>>(posted);
            Check(requests.Single()=="/api/services/automation/turn_off"&&Equals(payload["entity_id"],entity)&&Equals(payload["stop_actions"],false)
                && client.Find(entity).State=="off","disable follows the stable ID after a rename, preserves running actions and checks the new state");
            await SpeakerReservations.SetRoutine(client,settings,speaker,routine,true,token);
            payload=LocalData.Decode<Dictionary<string,object>>(posted);
            Check(requests.Last()=="/api/services/automation/turn_on"&&!payload.ContainsKey("stop_actions")&&client.Find(entity).State=="on","enable checks the refreshed Home Assistant state");
            await SpeakerReservations.SetRoutine(client,settings,speaker,routine,true,token);
            await Reject(()=>SpeakerReservations.SetRoutine(client,settings,speaker,"arbitrary_automation",false,token),"unlisted automation is rejected");
            await Reject(()=>SpeakerReservations.SetRoutine(client,settings,"media_player.other",routine,false,token),"another room's speaker cannot toggle the routines");
            Check(requests.Count==2,"repeated requests and rejected targets do not send commands");
            applies=false;
            await Reject(()=>SpeakerReservations.SetRoutine(client,settings,speaker,routine,false,token),"a successful HTTP response without the requested state does not report success");
            client.UpdatedUtc=DateTime.UtcNow.AddMinutes(-1);
            await Reject(()=>SpeakerReservations.SetRoutine(client,settings,speaker,routine,false,token),"stale state blocks a routine toggle");
            Check(requests.Count==3,"stale actions do not call Home Assistant");
        }
    }
    static async Task EditSpeakerRoutines() {
        const string speaker="media_player.test_speaker";
        const string tts="tts.test_engine";
        const string morningId="codex_daily_morning_0800";
        const string morningEntity="automation.renamed_morning";
        const string configRoute="/api/config/automation/config/";
        var config=new Dictionary<string,string> {{morningId,
            "{\"alias\":\"기존 아침 안내\",\"trigger\":[{\"platform\":\"time\",\"at\":\"08:00:00\",\"id\":\"fixed\"}],"+
            "\"action\":[{\"action\":\"script.existing\"}],\"initial_state\":false,\"mode\":\"queued\"}"}};
        var entities=new Dictionary<string,string> {{morningId,morningEntity}};
        bool morningEnabled=false;
        int writes=0;
        var handler=new Handler { Run=async request=> {
            var path=request.RequestUri.AbsolutePath;
            if(path.StartsWith(configRoute,StringComparison.Ordinal)) {
                string id=path.Substring(configRoute.Length);
                if(request.Method==HttpMethod.Post) {
                    writes++;config[id]=await request.Content.ReadAsStringAsync();
                    if(!entities.ContainsKey(id))entities[id]="automation.custom_announcement";
                    else if(id==morningId)morningEnabled=true;
                    return Json("{\"result\":\"ok\"}");
                }
                string body;
                return config.TryGetValue(id,out body)?Json(body):Json("{}",404);
            }
            if(path=="/api/config")return Json("{\"time_zone\":\"Asia/Seoul\"}");
            if(path=="/api/services/automation/turn_off"){morningEnabled=false;return Json("[]");}
            if(path=="/api/states") {
                var states=entities.Select(item=>(object)new {
                    entity_id=item.Value,state=item.Key==morningId&&!morningEnabled?"off":"on",
                    attributes=new {id=item.Key,friendly_name=item.Key==morningId?"기존 아침 안내":"새 안내"}
                }).ToList();
                states.Add(new {entity_id=speaker,state="off",attributes=new {supported_features=12}});
                states.Add(new {entity_id=tts,state="ready",attributes=new {}});
                return Json(LocalData.Encode(states));
            }
            return Json("[{\"domain\":\"automation\",\"services\":{\"turn_on\":{},\"turn_off\":{}}},"+
                "{\"domain\":\"media_player\",\"services\":{\"volume_set\":{},\"volume_mute\":{}}},{\"domain\":\"tts\",\"services\":{\"speak\":{}}}]");
        }};
        var settings=new SmartSettings {HaAddress="http://127.0.0.1:8123",HaTokenProtected=LocalData.Protect("test-token"),ReservationSpeaker=speaker,ReservationTts=tts};
        using(var client=new HomeAssistantClient(handler)) {
            var token=CancellationToken.None;
            var schedules=new SpeakerReservations();
            await client.Refresh(settings,token);
            await schedules.RefreshTimes(client,settings,token);
            Check(LocalData.Encode(schedules.Build(client,settings,speaker,DateTimeOffset.UtcNow)).Contains("\"time\":\"08:00\""),"the list reads the actual Home Assistant time");
            var original=await schedules.ReadEditTime(client,settings,speaker,morningId,token);
            await schedules.SaveDaily(client,settings,speaker,morningId,original,new TimeSpan(8,25,0),null,null,token);
            Check(config[morningId].Contains("08:25:00")&&config[morningId].Contains("script.existing")&&config[morningId].Contains("\"mode\":\"queued\"")
                &&config[morningId].Contains("\"initial_state\":false")&&client.Find(morningEntity).State=="off","time edit preserves actions and restores the enabled state after reload");
            await Reject(()=>schedules.SaveDaily(client,settings,speaker,morningId,original,new TimeSpan(9,0,0),null,null,token),"a stale editor does not overwrite a newer time");
            await Reject(()=>schedules.SaveDaily(client,settings,speaker,null,null,new TimeSpan(9,0,0),"시험","{{ states }}",token),"custom text is treated as an announcement, not a template");
            var silent=new SmartSettings {HaAddress=settings.HaAddress,HaTokenProtected=settings.HaTokenProtected,ReservationSpeaker=speaker};
            Check(LocalData.Encode(schedules.Build(client,silent,speaker,DateTimeOffset.UtcNow)).Contains("\"canAdd\":false,\"speechChosen\":false"),"adding stays off until a speech engine is chosen");
            await Reject(()=>schedules.SaveDaily(client,silent,speaker,null,null,new TimeSpan(19,5,0),"새 안내","정리할 시간입니다.",token),"a routine cannot be added without a chosen speech engine");
            Check(writes==1,"a rejected routine is not written to Home Assistant");
            await schedules.SaveDaily(client,settings,speaker,null,null,new TimeSpan(19,5,0),"새 안내","정리할 시간입니다.",token);
            var custom=config.Single(item=>item.Key.StartsWith("wsh_speaker_daily_",StringComparison.Ordinal));
            Check(writes==2&&custom.Value.Contains("19:05:00")&&custom.Value.Contains("tts.speak")&&custom.Value.Contains("정리할 시간입니다.")
                &&custom.Value.Contains("work_cycle_speaker_volume")&&custom.Value.Contains(speaker)&&custom.Value.Contains(tts),"the new routine stores a daily Korean announcement using scheduled volume");
            var afterRestart=new SpeakerReservations();
            await afterRestart.RefreshTimes(client,settings,token);
            var card=LocalData.Encode(afterRestart.Build(client,settings,speaker,DateTimeOffset.UtcNow));
            Check(card.Contains("08:25")&&card.Contains("19:05")&&card.Contains(custom.Key),"edited and newly added schedule times survive a Hub restart");
        }
    }
    static void PlaybackLinks() {
        var room=new RoomBinding {Classic="https://youtu.be/AbCdEfG1234?list=PLdemo12&si=ignored",Pop="https://www.youtube.com/watch?v=AbCdEfG1234&list=PLdemo12"};
        var links=YouTubeSource.ForRoom(room).ToList();
        Check(links.Count==1 && links[0].Address=="https://www.youtube.com/watch?v=AbCdEfG1234&list=PLdemo12","legacy duplicates are normalized per room");
        string video,list,type;
        Check(links[0].TryVideo(out video,out list) && video=="AbCdEfG1234" && list=="PLdemo12","selected video keeps its playlist");
        Check(links[0].MusicAddress(true,out type)==null,"normal YouTube videos are not sent as audio");
        Check(links[0].MusicBrowserAddress()==null,"normal YouTube links do not open the audio-only route");
        room.YouTubeSources=new List<YouTubeSource>();
        var persisted=LocalData.Decode<RoomBinding>(LocalData.Encode(room));
        Check(!YouTubeSource.ForRoom(persisted).Any(),"removed legacy links do not reappear after restart");
        var music=new YouTubeSource {Address=YouTubeSource.Normalize("https://music.youtube.com/watch?v=AbCdEfG1234&list=PLdemo12")};
        Check(music.MusicAddress(false,out type)=="ytmusic://track/AbCdEfG1234" && type=="track","chosen YouTube Music track is sent as a track");
        Check(music.MusicBrowserAddress()==music.Address,"desktop browser playback keeps the track and playlist");
        music.Address=YouTubeSource.Normalize("https://music.youtube.com/playlist?list=PLdemo12");
        Check(music.MusicAddress(false,out type)=="ytmusic://playlist/PLdemo12" && type=="playlist","YouTube Music playlist is sent as a playlist");
        Check(music.MusicBrowserAddress()=="https://music.youtube.com/playlist?list=PLdemo12","a YouTube Music playlist opens its own page on the computer");
        Check(new YouTubeSource {Address="ytmusic--demo://track/AbCdEfG1234"}.MusicBrowserAddress()=="https://music.youtube.com/watch?v=AbCdEfG1234","YouTube Music provider track links open the official website");
        Check(new YouTubeSource {Address="ytmusic://playlist/PLdemo12"}.MusicBrowserAddress()=="https://music.youtube.com/playlist?list=PLdemo12","YouTube Music provider playlists open the official website");
        Check(new YouTubeSource {Address="ytmusic://playlist/WL"}.MusicBrowserAddress()==null && new YouTubeSource {Address="ytmusic://track/short"}.MusicBrowserAddress()==null,"private lists and malformed track IDs are not opened");
        Check(new YouTubeSource {Address="library://track/123"}.MusicBrowserAddress()==null,"Music Assistant library IDs stay on the speaker route");
        foreach(string url in new[]{"https://youtube.com.example.org/watch?v=AbCdEfG1234","https://www.youtube.com/playlist?list=WL",
            "https://www.youtube.com/feed/you","https://www.youtube.com/watch?list=PLdemo12","http://www.youtube.com/watch?v=AbCdEfG1234"}) {
            bool rejected=false;
            try {YouTubeSource.Normalize(url);} catch(ArgumentException) {rejected=true;}
            Check(rejected,"unsupported source rejected: "+url);
        }
    }
    static SmartSettings Google() { return new SmartSettings { OAuthTokensProtected=LocalData.Protect(LocalData.Encode(new GoogleTokens { Access="test",Refresh="test-refresh",ExpiresUtc=DateTime.UtcNow.AddHours(1) })) }; }
    static async Task Youtube(string folder) {
        string video=Path.Combine(folder,"upload.mp4");File.WriteAllBytes(video,new byte[9000000]);
        int posts=0,chunks=0;long offset=0;bool verified=false;
        var handler=new Handler { Run=async request=> {
            if(request.Method==HttpMethod.Post) {
                posts++;var body=await request.Content.ReadAsStringAsync();Check(body.Contains("\"privacyStatus\":\"private\""),"upload always requests private");
                var response=Json("{}");response.Headers.Location=new Uri("https://www.googleapis.com/upload/youtube/v3/videos?upload_id=test");return response;
            }
            if(request.Method==HttpMethod.Get) { verified=true;return Json("{\"items\":[{\"status\":{\"privacyStatus\":\"private\"},\"processingDetails\":{\"processingStatus\":\"succeeded\"}}]}"); }
            var range=request.Content.Headers.ContentRange;
            if(!range.HasRange) { var response=Json("{}",308);if(offset>0)response.Headers.TryAddWithoutValidation("Range","bytes=0-"+(offset-1));return response; }
            Check(range.From==offset,"chunk resumes at server offset");chunks++;offset=range.To.Value+1;
            if(chunks==1)throw new HttpRequestException("connection lost after server accepted chunk");
            return Json("{\"id\":\"AbCdEfGhI12\"}");
        }};
        using(var youtube=new YouTubeArchive(handler)) {
            var job=new ArchiveJob { Output=video };var config=Google();bool interrupted=false;
            try { await youtube.Upload(config,job,"test",()=>{},()=>{},CancellationToken.None); }catch(HttpRequestException) { interrupted=true; }
            Check(interrupted&&job.UploadStarted&&!String.IsNullOrEmpty(job.SessionProtected),"session persisted before interrupted transfer");
            job=LocalData.Decode<ArchiveJob>(LocalData.Encode(job));
            await youtube.Upload(config,job,"test",()=>{},()=>{},CancellationToken.None);
            Check(posts==1&&chunks==2&&job.State=="processing"&&job.VideoId=="AbCdEfGhI12","restart resumes without creating duplicate video");
            await youtube.Check(config,job,()=>{},()=>{},CancellationToken.None);
            Check(verified&&job.State=="done","done requires successful processing and private status");
        }
        int attempts=0;
        using(var youtube=new YouTubeArchive(new Handler { Run=request=> { attempts++;return Task.FromResult(Json("{}",410)); } })) {
            var job=new ArchiveJob { Output=video,UploadStarted=true,SessionProtected=LocalData.Protect("https://www.googleapis.com/upload/youtube/v3/videos?upload_id=expired") };
            await youtube.Upload(Google(),job,"test",()=>{},()=>{},CancellationToken.None);
            Check(job.State=="review"&&attempts==1,"expired session waits for Studio review");
        }
        using(var youtube=new YouTubeArchive(new Handler { Run=request=>Task.FromResult(Json("{\"items\":[{\"status\":{\"privacyStatus\":\"public\"},\"processingDetails\":{\"processingStatus\":\"succeeded\"}}]}")) })) {
            var job=new ArchiveJob { VideoId="AbCdEfGhI12" };await youtube.Check(Google(),job,()=>{},()=>{},CancellationToken.None);
            Check(job.State=="review","public video never marked safely archived");
        }
    }
    static async Task Archive(string folder,string ffmpeg) {
        string data=Path.Combine(folder,"archive-test");Directory.CreateDirectory(data);
        var config=SmartSettings.New(data);config.Ffmpeg=ffmpeg;
        var room=config.Rooms[0];byte[] photo;
        using(var bitmap=new Bitmap(16,16))using(var stream=new MemoryStream()) { bitmap.Save(stream,ImageFormat.Jpeg);photo=stream.ToArray(); }
        using(var youtube=new YouTubeArchive()) {
            using(var archive=new ArchiveEngine(data,()=>config,()=>{},()=>{},message=>{},youtube)) {
                await archive.Capture(room.Id,photo,DateTime.UtcNow.AddSeconds(-6),CancellationToken.None);
                await archive.Capture(room.Id,photo,DateTime.UtcNow,CancellationToken.None);
                Check(archive.Items.Count()==2&&archive.Items.Select(i=>i.Path).Distinct().Count()==1,"identical snapshots retain two capture times and one original");
                var job=archive.Queue(room.Id,DateTime.Now.ToString("yyyy-MM-dd"),"images10");
                Check(job.Inputs.Count==2,"photo queue preserves chronological frame receipts");
                await Reject(()=>archive.ConfirmDate(job.Inputs[0],DateTime.Now),"used original date cannot be changed");
            }
            using(var recovered=new ArchiveEngine(data,()=>config,()=>{},()=>{},message=>{},youtube)) {
                Check(recovered.Items.Count()==2&&recovered.Jobs.Count==1,"archive journal and jobs recover after restart");
            }
            File.AppendAllText(Path.Combine(data,"archive-receipts.ndjson"),"{truncated");
            using(var recovered=new ArchiveEngine(data,()=>config,()=>{},()=>{},message=>{},youtube)) {
                Check(recovered.Items.Count()==2&&Directory.GetFiles(data,"*.recovery-*").Length==1,"crash-truncated journal is backed up and recovered");
            }
            if(String.IsNullOrEmpty(ffmpeg))return;
            string clip=Path.Combine(folder,"20261123_120000.mp4");
            await MediaTools.Run(ffmpeg,"-hide_banner -loglevel error -y -f lavfi -i color=c=green:s=320x240:d=1 -c:v libx264 "+ProjectLauncher.Quote(clip),60,CancellationToken.None);
            using(var archive=new ArchiveEngine(data,()=>config,()=>{},()=>{},message=>{},youtube)) {
                var item=await archive.Import(clip,room.Id,null);
                Check(item.DateConfirmed&&item.Day=="2026-11-23"&&item.Seconds>0,"real clip validated and capture filename parsed");
                string duplicate=Path.Combine(folder,"again.mp4");File.Copy(clip,duplicate);
                var repeat=await archive.Import(duplicate,room.Id,null);
                Check(item.Id==repeat.Id,"renamed source is deduplicated by content hash");
                archive.Jobs.First(j=>j.Mode=="images10").State="ready";
                await archive.Prepare(room.Id,item.Day);await archive.Tick();
                var job=archive.Jobs.Single(j=>j.Day==item.Day);
                Check(job.State=="ready"&&File.Exists(job.Output),"real clip render completes without automatic upload");
                Check(File.Exists(clip)&&File.Exists(item.Path),"source and archived original preserved");
                var original=await MediaTools.Probe(ffmpeg,job.Output,CancellationToken.None);
                Check(Math.Abs(original.Seconds-1)<0.05,"original clip mode preserves duration");
                await TenMinuteClips(folder,ffmpeg,config,archive,room.Id,item,photo);
                var photoJob=archive.Jobs.First(j=>j.Mode=="images10");
                await MediaTools.Render(config,photoJob,archive.Items.Where(i=>photoJob.Inputs.Contains(i.Id)).ToList(),CancellationToken.None);
                var result=await MediaTools.Probe(ffmpeg,photoJob.Output,CancellationToken.None);
                Check(Math.Abs(result.Seconds-600)<1,"real photo render passes 600-second probe");
            }
        }
    }
    static async Task TenMinuteClips(string folder,string ffmpeg,SmartSettings config,ArchiveEngine archive,string room,ArchiveItem first,byte[] photo) {
        var cancel=CancellationToken.None;
        string second=Path.Combine(folder,"20261123_120001.mkv");
        await MediaTools.Run(ffmpeg,"-hide_banner -loglevel error -y -f lavfi -i color=c=blue:s=90x160:r=15:d=1.5 -f lavfi -i anullsrc=r=48000:cl=mono:d=4 -c:v mpeg4 -c:a aac "+ProjectLauncher.Quote(second),60,cancel);
        await archive.Import(second,room,null);
        await archive.Capture(room,photo,first.CapturedUtc,cancel);
        config.VideoMode=MediaTools.TenMinuteClips;
        await archive.Prepare(room,first.Day);
        await archive.Prepare(room,first.Day);
        var shortJob=archive.Jobs.Single(j=>j.Day==first.Day&&j.Mode==MediaTools.TenMinuteClips);
        Check(shortJob.Inputs.Count==2,"ten-minute mode can re-edit an existing day and selects video from mixed originals");
        await archive.Tick();
        Check(shortJob.State=="ready","short clips render locally: "+shortJob.Detail);
        var shortRender=await MediaTools.Probe(ffmpeg,shortJob.Output,cancel,true);
        Check(Math.Abs(shortRender.Seconds-600)<0.001,"mixed short clips render to exactly 600 seconds");
        Check(await FrameColor(ffmpeg,shortJob.Output,folder,"0.5",false) &&
            await FrameColor(ffmpeg,shortJob.Output,folder,"1.3",true) &&
            await FrameColor(ffmpeg,shortJob.Output,folder,"2.8",false),"short clips keep chronological order and repeat at their video length");

        var yesterday=DateTime.Today.AddDays(-1);
        var beforeFirst=first.CapturedUtc.ToLocalTime().Date.AddDays(-1);
        var longDay=yesterday<beforeFirst?yesterday:beforeFirst;
        string longFirst=Path.Combine(folder,"long-green.mp4");
        string longSecond=Path.Combine(folder,"long-blue.mp4");
        await MediaTools.Run(ffmpeg,"-hide_banner -loglevel error -y -f lavfi -i color=c=green:s=64x48:r=2:d=360 -c:v libx264 "+ProjectLauncher.Quote(longFirst),60,cancel);
        await MediaTools.Run(ffmpeg,"-hide_banner -loglevel error -y -f lavfi -i color=c=blue:s=48x64:r=2:d=360 -c:v libx264 "+ProjectLauncher.Quote(longSecond),60,cancel);
        var last=await archive.Import(longSecond,room,longDay.AddHours(13).ToUniversalTime());
        await archive.Import(longFirst,room,longDay.AddHours(12).ToUniversalTime());
        config.DailyJobs=true;
        config.RunHour=0;
        await archive.Tick();
        var longJob=archive.Jobs.Single(j=>j.Day==last.Day);
        Check(longJob.State=="ready","scheduled long clips render locally: "+longJob.Detail);
        var longRender=await MediaTools.Probe(ffmpeg,longJob.Output,cancel,true);
        Check(Math.Abs(longRender.Seconds-600)<0.001,"long clips render to exactly 600 seconds");
        Check(await FrameColor(ffmpeg,longJob.Output,folder,"290",false) &&
            await FrameColor(ffmpeg,longJob.Output,folder,"310",true) &&
            await FrameColor(ffmpeg,longJob.Output,folder,"599",true),"long clips play faster in capture order through the final scene");
        Check(Directory.GetDirectories(Path.GetDirectoryName(longJob.Output),"*.clips").Length==0,"clip render removes intermediate segments");
    }

    static async Task<bool> FrameColor(string ffmpeg,string video,string folder,string seconds,bool blue) {
        string frame=Path.Combine(folder,"frame.bmp");
        await MediaTools.Run(ffmpeg,"-hide_banner -loglevel error -y -ss "+seconds+" -i "+ProjectLauncher.Quote(video)
            +" -frames:v 1 -update 1 "+ProjectLauncher.Quote(frame),60,CancellationToken.None);
        using(var image=new Bitmap(frame)) {
            var color=image.GetPixel(image.Width/2,image.Height/2);
            return blue?color.B>color.G+50:color.G>color.B+50;
        }
    }

    static int Main(string[] args) {
        string folder=Path.Combine(Path.GetTempPath(),"Hub-smart-test-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(folder);
        try { PlaybackLinks();Ha().GetAwaiter().GetResult();RoomChoices().GetAwaiter().GetResult();SpeakerRoutines().GetAwaiter().GetResult();EditSpeakerRoutines().GetAwaiter().GetResult();Youtube(folder).GetAwaiter().GetResult();Archive(folder,args.Length>0?args[0]:null).GetAwaiter().GetResult();Console.WriteLine("RESULT "+passed+" checks passed");return 0; }
        catch(Exception ex) { Console.Error.WriteLine(ex);return 1; }
    }
}
