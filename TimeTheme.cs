using System;
using System.Drawing;
using System.Globalization;

namespace MinaDesk {
    // 시간대 테마: 기본 녹색은 그대로 두고, PC 시계를 따라 아침엔 금빛·밤엔 푸른빛이 아주 옅게 섞인다.
    // 05·07·…·03시가 기준점이고 그 사이는 코사인 완화로 이어진다. ui/time-theme.js 의 표와 같은 값이다.
    internal static class TimeTheme {
        sealed class Anchor {
            internal readonly int Hour; internal readonly Color Tint; internal readonly double K; internal readonly string Icon; internal readonly string Label;
            internal Anchor(int hour,string tint,double k,string icon,string label){Hour=hour;Tint=ColorTranslator.FromHtml(tint);K=k;Icon=icon;Label=label;}
        }
        static readonly Anchor[] Anchors={
            new Anchor(5,"#c98aa0",18,"sunrise","동트기 전"),
            new Anchor(7,"#ffcf7a",24,"sunrise","아침"),
            new Anchor(9,"#ffe9b0",21,"sun","이른 오전"),
            new Anchor(11,"#dff5c8",18,"sun","한낮 전"),
            new Anchor(13,"#fff1b0",20,"sun","점심"),
            new Anchor(15,"#ffd3a0",21,"sun","오후"),
            new Anchor(17,"#ff9f6a",26,"sunset","노을"),
            new Anchor(19,"#d07aa8",23,"sunset","초저녁"),
            new Anchor(21,"#7f8cff",21,"moon","저녁"),
            new Anchor(23,"#4fb8d8",20,"moon","늦은 밤"),
            new Anchor(1,"#6f6fd8",18,"stars","깊은 밤"),
            new Anchor(3,"#3f8f7a",14,"stars","새벽")
        };
        // 위치별 배율 (프로토타입 MIX와 같음)
        internal const double HeadMix=0.75, BorderMix=0.95;
        static readonly Color Caption=Color.FromArgb(24,68,51), Border=Color.FromArgb(0x45,0x69,0x5a), Ink=Color.FromArgb(0xeb,0xf9,0xda);

        static double Hour(DateTime now){return now.Hour+now.Minute/60.0+now.Second/3600.0;}
        static int Slot(double hour){return (int)Math.Floor(((hour-5+24)%24)/2);}

        internal static Color Tint(DateTime now,out double k) {
            double s=(Hour(now)-5+24)%24;int i=(int)Math.Floor(s/2);
            var a=Anchors[i];var b=Anchors[(i+1)%Anchors.Length];
            double u=(1-Math.Cos((s-i*2)/2*Math.PI))/2;
            k=a.K+(b.K-a.K)*u;
            return Mix(a.Tint,b.Tint,u);
        }
        internal static Color Mix(Color from,Color to,double amount) {
            amount=Math.Max(0,Math.Min(1,amount));
            return Color.FromArgb((int)Math.Round(from.R+(to.R-from.R)*amount),(int)Math.Round(from.G+(to.G-from.G)*amount),(int)Math.Round(from.B+(to.B-from.B)*amount));
        }
        internal static Color CaptionColor(DateTime now){double k;var tint=Tint(now,out k);return Mix(Caption,tint,k*HeadMix/100);}
        internal static Color BorderColor(DateTime now){double k;var tint=Tint(now,out k);return Mix(Border,tint,k*BorderMix/100);}
        internal static Color TextColor{get{return Ink;}}
        internal static int ColorRef(Color c){return c.R|(c.G<<8)|(c.B<<16);}

        // 0 낮 ~ 1 밤. 18시부터 어두워져 20시에 밤, 04시부터 밝아져 05:30에 낮
        internal static double Night(DateTime now) {
            double t=Hour(now);
            if(t>=20 || t<4)return 1;
            if(t>=18)return (1-Math.Cos((t-18)/2*Math.PI))/2;
            if(t<5.5)return 1-(1-Math.Cos((t-4)/1.5*Math.PI))/2;
            return 0;
        }
        static string WeatherIcon(string code,bool night) {
            int value;
            if(!Int32.TryParse(code,NumberStyles.Integer,CultureInfo.InvariantCulture,out value)||value<0||value>99)return null;
            if(value==0)return night?"moon":"sun";
            if(value<=2)return night?"cloud-moon":"cloud-sun";
            if(value==3)return "cloud";
            if(value<=48)return "fog";
            if(value<=57)return "drizzle";
            if(value<=67)return "rain";
            if(value<=77)return "snow";
            if(value<=82)return "rain";
            if(value<=86)return "snow";
            return "storm";
        }

        internal static object HeaderContext(DateTime now,WidgetWeatherForecast weather) {
            var anchor=Anchors[Slot(Hour(now))];
            string icon=weather==null?null:WeatherIcon(weather.code,Night(now)>0.5);
            string temperature=weather==null||weather.temperature=="—"?null:weather.temperature;
            return new {
                kind="time-context",periodIcon=anchor.Icon,period=anchor.Label,weatherIcon=icon,
                weather=icon==null?null:String.IsNullOrEmpty(weather.description)?"날씨":weather.description,temperature
            };
        }
    }
}
