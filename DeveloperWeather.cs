using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace MinaDesk {
    public sealed class WidgetWeatherDay {
        public string date { get; set; }
        public string description { get; set; }
        public string high { get; set; }
        public string low { get; set; }
    }

    public sealed class WidgetWeatherForecast {
        public string temperature { get; set; }
        public string description { get; set; }
        public string code { get; set; }
        public WidgetWeatherDay[] days { get; set; }
        public long updatedMs { get; set; }
    }

    internal sealed class DeveloperWeather : IDisposable {
        const string DefaultCity="시흥 배곧";
        const string Forecast="https://api.open-meteo.com/v1/forecast?";
        const string Fields="&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FSeoul&forecast_days=7";
        static readonly Dictionary<string,string> Cities=new Dictionary<string,string> {
            {DefaultCity,"latitude=37.37&longitude=126.73"},{"수원","latitude=37.2636&longitude=127.0286"},
            {"서울","latitude=37.5665&longitude=126.9780"},{"인천","latitude=37.4563&longitude=126.7052"},
            {"대전","latitude=36.3504&longitude=127.3845"},{"대구","latitude=35.8714&longitude=128.6014"},
            {"광주","latitude=35.1595&longitude=126.8526"},{"부산","latitude=35.1796&longitude=129.0756"},
            {"제주","latitude=33.4996&longitude=126.5312"}
        };
        sealed class ForecastError : Exception {
            internal readonly bool Retry;
            internal ForecastError(string message,bool retry=false):base(message){Retry=retry;}
        }

        readonly DeveloperPreferenceStore prefs;
        readonly Action changed;
        readonly string file;
        readonly HttpClient http;
        readonly Dictionary<string,WidgetWeatherForecast> cache;
        readonly Dictionary<string,DateTimeOffset> retryAfter=new Dictionary<string,DateTimeOffset>();
        CancellationTokenSource request;
        string status;
        bool disposed,failed;

        string City {
            get {
                string city=prefs.Value.City??DefaultCity;
                return Cities.ContainsKey(city)?city:null;
            }
        }
        static string Label(string city) {return city==DefaultCity||city=="수원"?"경기 · "+city:city;}
        WidgetWeatherForecast Cached(string city) {
            WidgetWeatherForecast value;
            return city!=null && cache.TryGetValue(city,out value) && value!=null && value.days!=null &&
                value.days.Length==7 && value.days.All(day=>day!=null) && value.updatedMs>0 && value.updatedMs<=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()?value:null;
        }
        internal DeveloperWeather(DeveloperPreferenceStore prefs,string data,Action changed,HttpMessageHandler handler=null) {
            this.prefs=prefs;this.changed=changed;
            file=Path.Combine(data,"widget-weather.json");
            http=handler==null?new HttpClient():new HttpClient(handler);
            http.Timeout=TimeSpan.FromSeconds(12);
            http.MaxResponseContentBufferSize=128*1024;
            try {cache=LocalData.Read<Dictionary<string,WidgetWeatherForecast>>(file,()=>null)??new Dictionary<string,WidgetWeatherForecast>();}
            catch(IOException){cache=new Dictionary<string,WidgetWeatherForecast>();}
            catch(UnauthorizedAccessException){cache=new Dictionary<string,WidgetWeatherForecast>();}
            catch(ArgumentException){cache=new Dictionary<string,WidgetWeatherForecast>();}
            catch(InvalidOperationException){cache=new Dictionary<string,WidgetWeatherForecast>();}
        }
        internal object Snapshot() {
            string city=City;
            var value=Cached(city);
            return new {kind="widget-state",city,cityLabel=Label(city),cities=Cities.Keys.Select(key=>new {id=key,label=Label(key)}).ToArray(),
                weather=value,days=value==null?null:value.days,busy=request!=null,failed,
                status=status??(city==null?"지역을 선택하면 7일 예보를 조회합니다.":value==null?"예보를 불러올 준비 중입니다.":"마지막 예보"),
                updated=value==null?null:DateTimeOffset.FromUnixTimeMilliseconds(value.updatedMs).ToOffset(TimeSpan.FromHours(9)).ToString("MM-dd HH:mm",CultureInfo.InvariantCulture)+" (한국 시간)"};
        }
        internal async Task Choose(string city) {
            if(disposed || (!String.IsNullOrEmpty(city) && !Cities.ContainsKey(city)))return;
            prefs.Change(v=>v.City=city??"");
            var previous=request;request=null;
            if(previous!=null)previous.Cancel();
            status=null;failed=false;changed();
            await Refresh(false);
        }
        internal async Task Refresh(bool automatic) {
            string city=City;
            if(disposed || city==null || request!=null)return;
            DateTimeOffset limit;
            if(retryAfter.TryGetValue(city,out limit) && limit>DateTimeOffset.UtcNow){
                failed=true;status="요청 제한 · "+limit.ToOffset(TimeSpan.FromHours(9)).ToString("HH:mm",CultureInfo.InvariantCulture)+" 이후 다시 시도";
                changed();return;
            }
            var cached=Cached(city);
            if(automatic && cached!=null && DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()-cached.updatedMs<30*60*1000 && !failed) {
                status="Open-Meteo 예보";changed();return;
            }
            var active=new CancellationTokenSource();request=active;
            failed=false;status="예보 조회 중";changed();
            try {
                WidgetWeatherForecast value=null;
                try {value=await Read(city,active.Token);}
                catch(Exception ex) {
                    var error=ex as ForecastError;
                    if(active.IsCancellationRequested || !(ex is HttpRequestException || ex is TaskCanceledException || (error!=null && error.Retry)))throw;
                }
                if(value==null) {
                    await Task.Delay(900,active.Token);
                    value=await Read(city,active.Token);
                }
                if(disposed || request!=active)return;
                cache[city]=value;status="Open-Meteo 예보";
                try{LocalData.Write(file,cache);}
                catch(IOException){status="예보 표시 중 · 로컬 저장 실패";}
                catch(UnauthorizedAccessException){status="예보 표시 중 · 로컬 저장 실패";}
            }catch(Exception ex) {
                if(disposed || request!=active)return;
                var responseError=ex as ForecastError;
                string detail=responseError!=null?responseError.Message:ex is TaskCanceledException?"시간 초과":ex is HttpRequestException?"네트워크 연결 실패":"예보 데이터 형식 오류";
                failed=true;
                status=detail+(Cached(city)==null?" · 다시 시도해 주세요.":" · 마지막 예보 표시");
                System.Diagnostics.Trace.TraceWarning("Weather ({0}): {1}",city,detail);
            }finally {
                if(request==active){request=null;if(!disposed)changed();}
                active.Dispose();
            }
        }
        async Task<WidgetWeatherForecast> Read(string city,CancellationToken token) {
            using(var response=await http.GetAsync(Forecast+Cities[city]+Fields,token)) {
                if(response.StatusCode==(HttpStatusCode)429) {
                    var retry=response.Headers.RetryAfter;
                    var now=DateTimeOffset.UtcNow;
                    var limit=retry==null?now.AddMinutes(1):retry.Date??now.Add(retry.Delta??TimeSpan.FromMinutes(1));
                    retryAfter[city]=limit>now?limit:now.AddSeconds(30);
                    throw new ForecastError("요청 제한 (HTTP 429)");
                }
                if(!response.IsSuccessStatusCode)
                    throw new ForecastError("예보 서버 응답 HTTP "+(int)response.StatusCode,(int)response.StatusCode>=500);
                return Parse(await response.Content.ReadAsStringAsync());
            }
        }
        internal static WidgetWeatherForecast Parse(string json) {
            var data=LocalData.Decode<Dictionary<string,object>>(json);
            var latest=Get(data,"current") as Dictionary<string,object>;
            var daily=Get(data,"daily") as Dictionary<string,object>;
            var dates=Get(daily,"time") as IList;
            var codes=Get(daily,"weather_code") as IList;
            var highs=Get(daily,"temperature_2m_max") as IList;
            var lows=Get(daily,"temperature_2m_min") as IList;
            if(latest==null || new[]{dates,codes,highs,lows}.Any(series=>series==null || series.Count!=7))
                throw new ForecastError("7일 예보 데이터가 비어 있거나 형식이 다릅니다");
            var days=Enumerable.Range(0,7).Select(i=>new WidgetWeatherDay{
                date=FormatDate(dates[i]),description=Description(codes[i]),high=Temperature(highs[i]),low=Temperature(lows[i])
            }).ToArray();
            if(days.Any(day=>day.date=="—"))throw new ForecastError("예보 날짜 형식 오류");
            return new WidgetWeatherForecast{temperature=Temperature(Get(latest,"temperature_2m")),
                description=Description(Get(latest,"weather_code")),code=Code(Get(latest,"weather_code")),days=days,updatedMs=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};
        }
        static string Code(object value) {
            int code;
            return value!=null && Int32.TryParse(Convert.ToString(value,CultureInfo.InvariantCulture),NumberStyles.Integer,CultureInfo.InvariantCulture,out code)?code.ToString(CultureInfo.InvariantCulture):null;
        }
        // 창 제목 이모지용: 선택한 지역의 마지막 예보 (없으면 null)
        internal WidgetWeatherForecast Current {
            get {
                var value=Cached(City);
                return value!=null && DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()-value.updatedMs<6*60*60*1000?value:null;
            }
        }
        static object Get(Dictionary<string,object> item,string key) {
            object value;return item!=null && item.TryGetValue(key,out value)?value:null;
        }
        static string FormatDate(object value) {
            DateTime date;
            return DateTime.TryParseExact(value as string,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out date)?
                date.ToString("MM.dd (ddd)",CultureInfo.GetCultureInfo("ko-KR")):"—";
        }
        static string Temperature(object value) {
            double number;
            return value!=null && Double.TryParse(Convert.ToString(value,CultureInfo.InvariantCulture),NumberStyles.Float,CultureInfo.InvariantCulture,out number) &&
                !Double.IsNaN(number) && !Double.IsInfinity(number)?Math.Round(number).ToString("0",CultureInfo.InvariantCulture)+"°":"—";
        }
        static string Description(object value) {
            int code;
            if(value==null || !Int32.TryParse(Convert.ToString(value,CultureInfo.InvariantCulture),out code))return "확인 중";
            if(code==0)return "맑음";
            if(code<=3)return "구름";
            if(code<=48)return "안개";
            if(code>=95)return "뇌우";
            if((code>=71 && code<=77) || code>=85)return "눈";
            return "비";
        }
        public void Dispose(){disposed=true;if(request!=null)request.Cancel();http.Dispose();}
    }
}
