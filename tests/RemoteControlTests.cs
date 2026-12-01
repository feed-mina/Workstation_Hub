using System;
using System.Linq;
using MinaDesk;

static class RemoteControlTests {
    static void Require(bool condition, string message) {
        if (!condition) throw new Exception(message);
    }

    static void Main() {
        const string first = "0123456789abcdef0123456789abcdef";
        const string second = "fedcba9876543210fedcba9876543210";
        var now = new DateTime(2026, 12, 1, 9, 0, 0, DateTimeKind.Utc);
        var remote = new RemoteControl();

        Require(remote.Refusal(first, "pc_lock", now) != null, "A command before any connection must be refused.");
        Require(!remote.Open("not-a-session") && !remote.Open(null) && remote.Session == null, "Malformed session ids must not open a connection.");
        Require(remote.Open(first) && !remote.Granted, "A new connection starts without permission.");
        Require(remote.Refusal(first, "pc_lock", now) != null, "A command before the PC user's approval must be refused.");

        Require(remote.CanAsk(first) && !remote.CanAsk(second) && !remote.CanAsk(null), "Only the current connection may ask.");
        remote.Decide(second, true);
        Require(!remote.Granted && remote.CanAsk(first), "A decision for another connection must be ignored.");
        remote.Decide(first, false);
        Require(!remote.Granted && !remote.CanAsk(first), "A refused connection cannot raise the prompt again.");
        Require(remote.Refusal(first, "pc_lock", now) != null, "A refused connection cannot run commands.");

        Require(remote.Open(second) && remote.CanAsk(second), "A new connection may ask once.");
        remote.Decide(second, true);
        Require(remote.Granted, "Approval is recorded for the current connection.");
        Require(remote.Refusal(first, "pc_lock", now) != null, "The previous connection's id must not reuse the new approval.");
        foreach (var command in new[] { "vscode", "terminal", "record", "screenshot", "media", "youtube_upload", "naver_blog_upload", "work_start", "work_end", "", null, "PC_LOCK", "pc_lock " })
            Require(remote.Refusal(second, command, now) != null, "Only allow-listed commands may run: " + command);
        Require(remote.Refusal(second, "pc_lock", now) == null, "An approved allow-listed command runs.");
        Require(remote.Refusal(second, "volume_mute", now.AddMilliseconds(200)) != null, "Commands arriving too quickly are refused.");
        Require(remote.Refusal(second, "volume_mute", now.AddSeconds(1)) == null, "The next command runs after the gap.");

        Require(!remote.Close(first) && remote.Granted, "Closing another connection must not end this one.");
        Require(remote.Close(second) && !remote.Granted && remote.Session == null, "Closing the connection ends the approval.");
        Require(remote.Refusal(second, "pc_lock", now.AddMinutes(1)) != null, "A closed connection cannot run commands.");
        Require(remote.Open(second) && !remote.Granted && remote.CanAsk(second), "Reopening starts without permission.");
        remote.Decide(second, true);
        remote.Reset();
        Require(!remote.Granted && remote.Refusal(second, "pc_lock", now.AddMinutes(2)) != null, "Closing the macro window ends the approval.");

        Require(RemoteControl.Allowed.SequenceEqual(new[] { "pc_lock", "volume_mute" }), "The allow-list changed. Review the remote-control safety notes before extending it.");
        Require(RemoteControl.Catalog().Length == RemoteControl.Allowed.Length && RemoteControl.Name("pc_lock") == "PC 잠금" && RemoteControl.Name("vscode") == null, "Catalog names must match the allow-list.");
        Require(RemoteControl.ValidCode("004219") && !RemoteControl.ValidCode("4219") && !RemoteControl.ValidCode("12345a") && !RemoteControl.ValidCode(null), "The verification number is six digits.");
        Require(RemoteControl.ValidInvite("WSH1.eyJpZCI6IjAifQ==") && !RemoteControl.ValidInvite("WSH1.") && !RemoteControl.ValidInvite("hello") && !RemoteControl.ValidInvite("WSH1.abc\r\ncalc") && !RemoteControl.ValidInvite("WSH1." + new string('A', 8000)), "Only invite codes may be copied.");
        Require(RemoteControl.Clean("  Pixel\u0000 9\r\n ", 24) == "Pixel 9" && RemoteControl.Clean(new string('가', 40), 24).Length == 24 && RemoteControl.Clean(null, 24) == "", "Peer names are stripped of control characters and trimmed.");
        Console.WriteLine("PASS: approval per connection, single prompt, allow-list, pacing, close and reset, input shapes");
    }
}
