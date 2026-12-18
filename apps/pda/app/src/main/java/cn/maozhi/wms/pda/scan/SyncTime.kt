package cn.maozhi.wms.pda.scan

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/** 端侧业务文案（P24 离线展示）。 */
object ScanText {
    /** 本机已记但尚未得到服务端回执：绝不能显示为服务器已确认。 */
    const val localRecorded = "本机已记，待联网核验"
    const val pendingReview = "待核对已暂存（本机已记，待联网核验）"
    const val reviewPending = "待核对"
    const val conflictRetained = "冲突保留，待核对"
    const val notSynced = "尚未同步"
    /** 未知码/缺参考重量：无法构成合法事实，只在本机保留原码，明确不是服务器已确认。 */
    const val heldLocal = "本机待核对原码（未上传，不是服务器已确认）"
    const val heldReasonUnknown = "本机待核对原码：本机目录无此条码或缺少参考重量，未上传，不是服务器已确认；联网补充目录后可重新扫描"
    const val heldReasonNoWeight = "本机待核对原码：缺少有效参考重量，未上传，不是服务器已确认"
    /** 上屏前去掉接口附加的追踪后缀（不把追踪号/内部标识显示给操作者），只保留业务中文。 */
    fun display(text: String): String = text.substringBefore(" · ").trim().take(160)
}

/** 同步时间统一显示为本地时间；无记录显示“尚未同步”，不显示库值。 */
object SyncTime {
    private val formatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")

    fun now(): String = Instant.now().truncatedTo(ChronoUnit.MILLIS).toString()

    fun format(iso: String?, zone: ZoneId = ZoneId.systemDefault()): String {
        if (iso.isNullOrBlank()) return ScanText.notSynced
        return runCatching { formatter.format(Instant.parse(iso).atZone(zone)) }.getOrDefault(ScanText.notSynced)
    }
}
