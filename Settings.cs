using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace MinaDesk {
    public class PanelSettings {
        public int X {get;set;} public int Y {get;set;}
        public int Width {get;set;} public int Height {get;set;}
        public Rectangle Bounds() {return new Rectangle(X,Y,Width,Height);}
        public void Remember(Rectangle rect) {X=rect.X; Y=rect.Y; Width=rect.Width; Height=rect.Height;}
    }
    public class Settings {
        public string HistoryShare {get;set;}
        public string Theme {get;set;}
        public Dictionary<string,PanelSettings> Panels {get;set;}
        public Settings(){ Panels=new Dictionary<string,PanelSettings>();Theme="green"; }
        internal static Settings Load(string file) {
            Settings value=null;
            try { value=new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(file)); } catch(IOException){} catch(ArgumentException){} catch(InvalidOperationException){}
            if(value==null || value.Panels==null) value=new Settings();
            value.Theme="green"; // 네온 테마는 0.10에서 없앰. 예전 설정 파일의 "neon"도 녹색으로 읽는다
            foreach(string id in Hub.Keys) if(!value.Panels.ContainsKey(id)||value.Panels[id]==null)
                value.Panels[id]=new PanelSettings();
            return value;
        }
        internal void Save(string file) {
            string temp=file+".tmp";
            File.WriteAllText(temp,new JavaScriptSerializer().Serialize(this));
            if(File.Exists(file)) File.Replace(temp,file,null); else File.Move(temp,file);
        }
        internal static Rectangle Fit(Rectangle proposed) {
            var area=Screen.FromRectangle(proposed).WorkingArea;
            int w=Math.Min(area.Width,Math.Max(280,proposed.Width));
            int h=Math.Min(area.Height,Math.Max(153,proposed.Height));
            return new Rectangle(Math.Max(area.Left,Math.Min(proposed.X,area.Right-w)),Math.Max(area.Top,Math.Min(proposed.Y,area.Bottom-h)),w,h);
        }
        internal static bool IsExtension(string key) { return key=="dev" || key=="widgets"; }
        internal static Rectangle Initial() {
            var area=Screen.PrimaryScreen.WorkingArea;
            int width=Math.Min(area.Width,960);
            int height=Math.Min(area.Height,720);
            return new Rectangle(area.Left+(area.Width-width)/2,area.Top+(area.Height-height)/2,width,height);
        }
    }
}

