using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Web;

namespace MinaDesk {
    public sealed class YouTubeSource {
        public string Id { get; set; }
        public string Name { get; set; }
        public string Address { get; set; }

        internal static readonly Regex VideoId=new Regex(@"\A[A-Za-z0-9_-]{11}\z");
        static readonly Regex PlaylistId=new Regex(@"\A[A-Za-z0-9_-]{2,128}\z");
        static readonly Regex MusicUri=new Regex(@"\A(?:library|ytmusic(?:--[A-Za-z0-9_-]+)?)://(?<type>track|playlist)/[A-Za-z0-9_.-]{1,200}\z");
        internal static readonly string LibraryAddress="https://www.youtube.com/feed/you";

        internal static string Normalize(string address) {
            address=(address??"").Trim();
            if(address.Length<=2048 && MusicUri.IsMatch(address))return address;
            Uri uri;
            if(address.Length>2048 || !Uri.TryCreate(address,UriKind.Absolute,out uri) || uri.Scheme!="https" || uri.UserInfo.Length!=0 || !uri.IsDefaultPort)
                throw new ArgumentException("https로 시작하는 유튜브 영상·재생목록 주소를 입력하세요.");
            bool shortLink=uri.Host=="youtu.be", music=uri.Host=="music.youtube.com";
            if(!shortLink && !music && uri.Host!="www.youtube.com" && uri.Host!="youtube.com" && uri.Host!="m.youtube.com")
                throw new ArgumentException("유튜브 영상 또는 재생목록의 주소를 입력하세요.");
            var query=HttpUtility.ParseQueryString(uri.Query);
            string path=uri.AbsolutePath.TrimEnd('/'), list=query["list"], video=null;
            if(shortLink)video=path.TrimStart('/');
            else if(path=="/watch")video=query["v"];
            else if(path.StartsWith("/shorts/",StringComparison.Ordinal))video=path.Substring(8);
            else if(path!="/playlist")throw new ArgumentException("보관함에서 원하는 영상 또는 재생목록을 먼저 연 다음 주소를 복사하세요.");
            if(list=="WL" || list=="LL")
                throw new ArgumentException("나중에 볼 동영상과 좋아요 목록은 유튜브에서 열고, 원하는 개별 영상의 공유 링크를 복사하세요.");
            if((shortLink || path!="/playlist") && !VideoId.IsMatch(video??"") || list!=null && !PlaylistId.IsMatch(list) || video==null && list==null)
                throw new ArgumentException("영상 번호 또는 재생목록 번호가 들어 있는 주소를 확인하세요.");
            return "https://"+(music?"music.youtube.com":"www.youtube.com")+(video==null?"/playlist?list="+list:"/watch?v="+video+(list==null?"":"&list="+list));
        }

        internal static IEnumerable<YouTubeSource> ForRoom(RoomBinding room) {
            if(room.YouTubeSources!=null)return room.YouTubeSources;
            var links=new List<YouTubeSource>();
            foreach(var legacy in new[]{room.Classic,room.Pop}) {
                if(String.IsNullOrWhiteSpace(legacy))continue;
                string address=legacy.Trim();
                try { address=Normalize(address); }
                catch(ArgumentException) {}
                if(links.Any(item=>String.Equals(item.Address,address,StringComparison.Ordinal)))continue;
                links.Add(new YouTubeSource {Id="legacy-"+links.Count,Name="기존 재생목록 "+(links.Count+1),Address=address});
            }
            return links;
        }

        internal bool TryVideo(out string video,out string playlist) {
            video=null;playlist=null;
            Uri uri;
            if(!Uri.TryCreate(Address,UriKind.Absolute,out uri) || uri.Scheme!="https" || !uri.IsDefaultPort || uri.UserInfo.Length!=0 ||
                (uri.Host!="www.youtube.com" && uri.Host!="music.youtube.com"))return false;
            var query=HttpUtility.ParseQueryString(uri.Query);
            video=query["v"];playlist=query["list"];
            return (video!=null && VideoId.IsMatch(video) || video==null && playlist!=null) &&
                (playlist==null || PlaylistId.IsMatch(playlist) && playlist!="WL" && playlist!="LL");
        }

        internal string MusicAddress(bool legacy,out string type) {
            type=null;
            var match=MusicUri.Match(Address??"");
            if(match.Success) {type=match.Groups["type"].Value;return Address;}
            string video,playlist;
            if(TryVideo(out video,out playlist) && Address.StartsWith("https://music.youtube.com/",StringComparison.Ordinal)) {
                type=video==null?"playlist":"track";
                return "ytmusic://"+type+"/"+(video??playlist);
            }
            if(legacy && !String.IsNullOrWhiteSpace(Address) && !TryVideo(out video,out playlist)) {type="playlist";return Address;}
            return null;
        }

        // The music.youtube.com page for a YouTube Music link, for listening on this computer.
        // Music Assistant library IDs have no public page and stay on the speaker route.
        internal string MusicBrowserAddress() {
            string video,playlist;
            if((Address??"").StartsWith("https://music.youtube.com/",StringComparison.Ordinal) && TryVideo(out video,out playlist))
                return "https://music.youtube.com/"+(video==null?"playlist?list="+playlist:"watch?v="+video+(playlist==null?"":"&list="+playlist));
            var match=MusicUri.Match(Address??"");
            if(!match.Success || !Address.StartsWith("ytmusic",StringComparison.Ordinal))return null;
            string id=Address.Substring(Address.LastIndexOf('/')+1);
            if(match.Groups["type"].Value=="track")
                return VideoId.IsMatch(id)?"https://music.youtube.com/watch?v="+id:null;
            return PlaylistId.IsMatch(id) && id!="WL" && id!="LL"?"https://music.youtube.com/playlist?list="+id:null;
        }

        internal string DefaultName() {
            string video,playlist;
            if(TryVideo(out video,out playlist))return (Address.StartsWith("https://music.youtube.com/",StringComparison.Ordinal)?"YouTube Music":"유튜브")+
                (video==null?" 목록 · "+playlist:" · "+video);
            return "Music Assistant · "+Address;
        }
    }
}
