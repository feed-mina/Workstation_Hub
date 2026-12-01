package com.minadesk.workstationhub

/**
 * 기기 직접 연결(ui/link.js)에서 휴대폰이 맡는 역할. 휴대폰은 조종하는 쪽만 하고 원격 명령을 받지 않습니다.
 * 데스크톱 RemoteControl.cs 의 휴대폰판이며 같은 모양 검사를 씁니다.
 */
internal object RemoteLink {
    const val REFUSAL = "휴대폰은 원격 명령을 받지 않습니다."
    private val session = Regex("\\A[0-9a-f]{32}\\z")
    private val invite = Regex("\\AWSH1\\.[A-Za-z0-9+/]+={0,2}\\z")
    /** 상대 PC 가 받아 주는 명령의 이름. 기록에 남길 때만 쓰고, 목록에 없는 것은 기록하지 않습니다. */
    private val names = mapOf("pc_lock" to "PC 잠금", "volume_mute" to "볼륨 음소거")

    fun validSession(value: String?): Boolean = value != null && session.matches(value)
    fun validInvite(value: String?): Boolean = value != null && value.length <= 8000 && invite.matches(value)
    fun name(id: String?): String? = if (id == null) null else names[id]
    /** 기기 이름처럼 상대 화면에 그대로 보일 글자에서 제어 문자를 지우고 길이를 자릅니다. */
    fun clean(value: String?, limit: Int): String = (value ?: "").filterNot { it.isISOControl() }.trim().take(limit)
}
