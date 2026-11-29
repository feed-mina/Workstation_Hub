using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace MinaDesk {
    internal sealed class UsageWindow {
        public int minutes {get;set;}
        public double remaining {get;set;}
        public long? resetsAt {get;set;}
    }

    internal sealed class DailyUsage {
        public string date {get;set;}
        public long tokens {get;set;}
    }

    internal sealed class ClaudeUsageRecord {
        public string generation {get;set;}
        public string account {get;set;}
        public long checkedAt {get;set;}
        public UsageWindow[] windows {get;set;}
    }

    internal sealed class ClaudeResetRecord {
        public string account {get;set;}
        public long checkedAt {get;set;}
        public int count {get;set;}
    }

    internal static class AiUsageData {
        internal const string ClaudeGenerationFile="claude-enabled.txt",ClaudeUsageFile="claude-usage.json",ClaudeResetFile="claude-resets.json";
        internal static string ClaudeFolder {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".claude","workstation-hub");}}
        internal static long Now {get{return DateTimeOffset.UtcNow.ToUnixTimeSeconds();}}
        internal static Dictionary<string,object> Object(Dictionary<string,object> row,string key) {return Field(row,key) as Dictionary<string,object>;}
        internal static string Text(Dictionary<string,object> row,string key) {return Field(row,key) as string;}
        internal static object Field(Dictionary<string,object> row,string key) {
            object value;
            return row!=null && row.TryGetValue(key,out value)?value:null;
        }
        internal static string AccountKey(string email,string scope) {
            if(String.IsNullOrWhiteSpace(email))return null;
            using(var sha=SHA256.Create())return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(
                email.Trim().ToLowerInvariant()+"\n"+(scope??"").Trim().ToLowerInvariant())));
        }
        internal static string ClaudeAccount(Dictionary<string,object> auth) {
            return Equals(Field(auth,"loggedIn"),true) && Text(auth,"authMethod")=="claude.ai"
                ?AccountKey(Text(auth,"email"),Text(auth,"orgId")):null;
        }
        internal static UsageWindow[] CodexWindows(Dictionary<string,object> response) {
            var buckets=Object(response,"rateLimitsByLimitId");
            var limits=Object(buckets,"codex");
            if(limits==null) {
                var legacy=Object(response,"rateLimits");
                string id=Text(legacy,"limitId");
                if(id==null || id=="codex")limits=legacy;
            }
            return new[]{CodexWindow(Object(limits,"primary")),CodexWindow(Object(limits,"secondary"))}
                .Where(window=>window!=null).GroupBy(window=>window.minutes).Select(group=>group.First()).ToArray();
        }
        internal static int? CodexResets(Dictionary<string,object> response) {
            long? count=Whole(Field(Object(response,"rateLimitResetCredits"),"availableCount"));
            return count>=0 && count<=Int32.MaxValue?(int?)count.Value:null;
        }
        internal static DailyUsage[] CodexActivity(Dictionary<string,object> response) {
            var buckets=Field(response,"dailyUsageBuckets") as IList;
            if(buckets==null)return null;
            var days=new SortedDictionary<string,DailyUsage>(StringComparer.Ordinal);
            foreach(var row in buckets.OfType<Dictionary<string,object>>()) {
                string date=Text(row,"startDate");
                DateTime day;
                long? tokens=Whole(Field(row,"tokens"));
                if(tokens>=0 && DateTime.TryParseExact(date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out day))
                    days[date]=new DailyUsage{date=date,tokens=tokens.Value};
            }
            return days.Values.ToArray();
        }
        static UsageWindow CodexWindow(Dictionary<string,object> row) {
            long? minutes=Whole(Field(row,"windowDurationMins"));
            return minutes>0 && minutes<=Int32.MaxValue
                ?Window(row,(int)minutes.Value,"usedPercent","resetsAt"):null;
        }
        internal static UsageWindow[] ClaudeWindows(Dictionary<string,object> limits) {
            return new[]{Window(Object(limits,"five_hour"),300,"used_percentage","resets_at"),
                         Window(Object(limits,"seven_day"),10080,"used_percentage","resets_at")}
                .Where(window=>window!=null).ToArray();
        }
        static UsageWindow Window(Dictionary<string,object> row,int minutes,string usedKey,string resetKey) {
            double? used=Number(Field(row,usedKey));
            if(!used.HasValue || used<0 || used>100)return null;
            long? time=Whole(Field(row,resetKey));
            return new UsageWindow{minutes=minutes,remaining=100-used.Value,resetsAt=time>0 && time<=253402300799?time:null};
        }
        static double? Number(object value) {
            if(!(value is int || value is long || value is double || value is decimal))return null;
            double number=Convert.ToDouble(value,CultureInfo.InvariantCulture);
            return Double.IsNaN(number) || Double.IsInfinity(number)?(double?)null:number;
        }
        static long? Whole(object value) {
            var number=Number(value);
            return number.HasValue && number>=Int64.MinValue && number<9223372036854775808d && number==Math.Truncate(number.Value)
                ?(long?)number.Value:null;
        }
    }
}
