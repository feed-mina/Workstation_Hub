using System;
using System.Drawing;
using System.Globalization;

namespace MinaDesk {
    // 시간대 테마: 기본 녹색은 그대로 두고, PC 시계를 따라 아침엔 금빛·밤엔 푸른빛이 아주 옅게 섞인다.
    // 05·07·…·03시가 기준점이고 그 사이는 코사인 완화로 이어진다. ui/time-theme.js 의 표와 같은 값이다.
    internal static class TimeTheme {
        sealed class Anchor {
            internal readonly int Hour; internal readonly Color Tint; internal readonly double K; internal readonly string Emoji;
            internal Anchor(int hour,string tint,double k,string emoji){Hour=hour;Tint=ColorTranslator.FromHtml(tint);K=k;Emoji=emoji;}
        }
        static readonly Anchor[] Anchors={
            new Anchor(5,"#c98aa0",18,"\U0001F304"),   // 동트기 전 장밋빛 🌄
            new Anchor(7,"#ffcf7a",24,"\U0001F305"),   // 따뜻한 금빛 🌅
            new Anchor(9,"#ffe9b0",21,"\U0001F31E"),   // 밝은 햇살 🌞
            new Anchor(11,"#dff5c8",18,"☀️"), // 맑고 산뜻함 ☀️
            new Anchor(13,"#fff1b0",20,"\U0001F506"),  // 가장 밝은 때 🔆
            new Anchor(15,"#ffd3a0",21,"\U0001F33B"),  // 복숭아빛 오후 🌻
            new Anchor(17,"#ff9f6a",26,"\U0001F307"),  // 노을 호박빛 🌇
            new Anchor(19,"#d07aa8",23,"\U0001F306"),  // 보랏빛 어스름 🌆
            new Anchor(21,"#7f8cff",21,"\U0001F303"),  // 푸른 저녁 🌃
            new Anchor(23,"#4fb8d8",20,"\U0001F319"),  // 청록빛 밤 🌙
            new Anchor(1,"#6f6fd8",18,"\U0001F30C"),   // 깊은 남보라 🌌
            new Anchor(3,"#3f8f7a",14,"\U0001F320")    // 허브 본래 초록에 가장 가까움 🌠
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
        internal static string TimeEmoji(DateTime now){return Anchors[Slot(Hour(now))].Emoji;}

        // Open-Meteo weather_code → 이모지. 밤에는 맑음을 달로 보여 준다.
        internal static string WeatherEmoji(string code,bool night) {
            int value;
            if(code==null || !Int32.TryParse(code,NumberStyles.Integer,CultureInfo.InvariantCulture,out value))return null;
            if(value==0)return night?"\U0001F319":"☀️";
            if(value<=2)return night?"☁️":"⛅";
            if(value==3)return "☁️";
            if(value<=48)return "\U0001F32B️";
            if(value<=57)return "\U0001F326️";
            if(value<=67)return "\U0001F327️";
            if(value<=77)return "\U0001F328️";
            if(value<=82)return "\U0001F326️";
            if(value<=86)return "\U0001F328️";
            return "⛈️";
        }

        // 창 제목 뒷부분. 매크로 패드는 허브 이름을 유지하고, 나머지 창은 시간대·날씨 이모지와 기온을 보여 준다.
        internal static string TitleSuffix(string key,DateTime now,WidgetWeatherForecast weather) {
            if(key=="macro")return " · Mini Workstation Hub";
            string text="  "+TimeEmoji(now);
            if(weather!=null) {
                string icon=WeatherEmoji(weather.code,Night(now)>0.5);
                if(icon!=null)text+=" "+icon;
                if(!String.IsNullOrEmpty(weather.temperature) && weather.temperature!="—")text+=" "+weather.temperature;
            }
            return text;
        }
    }
}
