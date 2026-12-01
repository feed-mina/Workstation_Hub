using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace MinaDesk {
    // 직접 연결된 상대 기기가 보낼 수 있는 PC 명령의 문지기.
    // 화면(ui/link.js)이 한 번 걸러서 넘기지만, 실행 여부는 여기서 다시 판단합니다:
    // 지금 연결의 요청인지, 이 PC 사용자가 확인 창에서 허용했는지, 허용 목록의 명령인지, 너무 잦지 않은지.
    internal sealed class RemoteControl {
        // 대화상자를 띄우거나 파일·프로그램을 여는 명령은 넣지 않습니다.
        internal static readonly string[] Allowed={"pc_lock","volume_mute"};
        static readonly Dictionary<string,string> Names=new Dictionary<string,string>{{"pc_lock","PC 잠금"},{"volume_mute","볼륨 음소거"}};
        internal static readonly TimeSpan Gap=TimeSpan.FromSeconds(1);
        string session;bool asked,granted;DateTime last=DateTime.MinValue;

        internal string Session { get { return session; } }
        internal bool Granted { get { return granted; } }
        internal static bool ValidSession(string value) { return value!=null && Regex.IsMatch(value,@"\A[0-9a-f]{32}\z"); }
        internal static bool ValidCode(string value) { return value!=null && Regex.IsMatch(value,@"\A[0-9]{6}\z"); }
        internal static bool ValidInvite(string value) { return value!=null && value.Length<=8000 && Regex.IsMatch(value,@"\AWSH1\.[A-Za-z0-9+/]+={0,2}\z"); }
        internal static string Name(string id) { string name;return id!=null && Names.TryGetValue(id,out name)?name:null; }
        internal static string AllowedNames() { return String.Join(" · ",Allowed.Select(id=>Names[id])); }
        internal static object[] Catalog() { return Allowed.Select(id=>(object)new{id,label=Names[id]}).ToArray(); }
        // 상대가 보낸 기기 이름처럼 화면·기록에 그대로 보일 글자에서 제어 문자를 지우고 길이를 자릅니다.
        internal static string Clean(string value,int limit) {
            if(value==null)return "";
            var text=new StringBuilder();
            foreach(char c in value)if(!Char.IsControl(c))text.Append(c);
            string result=text.ToString().Trim();
            return result.Length>limit?result.Substring(0,limit):result;
        }
        // 새 연결이 열릴 때마다 허용 상태를 처음으로 되돌립니다.
        internal bool Open(string id) {
            if(!ValidSession(id))return false;
            session=id;asked=granted=false;last=DateTime.MinValue;return true;
        }
        // 확인 창은 연결 한 번에 한 번만 띄웁니다. 거절한 연결이 창을 반복해서 띄우지 못합니다.
        internal bool CanAsk(string id) { return ValidSession(id) && id==session && !asked; }
        internal void Decide(string id,bool allow) { if(id!=null && id==session){asked=true;granted=allow;} }
        // 실행해도 되면 null, 아니면 상대에게 돌려줄 거절 이유.
        internal string Refusal(string id,string command,DateTime now) {
            if(!ValidSession(id) || id!=session)return "지금 연결의 요청이 아닙니다.";
            if(!granted)return "이 PC에서 허용하지 않은 요청입니다.";
            if(command==null || !Allowed.Contains(command))return "허용 목록에 없는 명령입니다.";
            if(now-last<Gap)return "요청이 너무 빠릅니다. 잠시 뒤 다시 보내세요.";
            last=now;return null;
        }
        internal bool Close(string id) { if(id==null || id!=session)return false;Reset();return true; }
        internal void Reset() { session=null;asked=granted=false;last=DateTime.MinValue; }
    }
}
