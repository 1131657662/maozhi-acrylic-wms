package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.ScanFact
import org.json.JSONObject

/** 回传结果（纯逻辑，JVM 可测）。状态只前进不回滚；任何结果都不删除本机记录。 */
sealed class SyncOutcome {
    abstract val state: String
    abstract val notice: String
    /** 200 已接收并保存：有效（synced）或待核对（review），都不是丢弃。 */
    data class Accepted(override val state: String, override val notice: String) : SyncOutcome()
    /** 4xx/其他拒绝或结果无法确认：保留本机记录，冲突/失败状态可见，不改写正文、不重分配。 */
    data class Retained(override val state: String, override val notice: String) : SyncOutcome()
}

object FactSync {
    /**
     * 只有含有效参考重量与目录版本的标准事实才能构造合法信封；
     * 未知码/缺重量只有本机待核对原文（pendingReview），不能伪造重量或版本上传。
     */
    fun uploadable(fact: ScanFact): Boolean {
        val payload = runCatching { JSONObject(fact.payload) }.getOrNull() ?: return false
        return payload.optString("weightSource") == "catalog" && payload.optLong("weightGrams", 0) > 0 &&
            payload.optInt("catalogVersion", 0) > 0 && !payload.optBoolean("pendingReview", false)
    }

    /**
     * 200 已接收：回读回执 facts[] 中本事实的 reviewStatus。
     * - reviewStatus=pending → 服务端已保存但待核对（review，保留，不能当有效，也不能丢弃）；
     * - reviewStatus=null/缺省 → 服务端按当前单据/当前目录核验为有效（synced）；
     * - 回执中找不到本事实 → 结果无法确认，按 failed 保留重试（同 UUID/正文/上下文幂等），**不得**标成已确认。
     */
    fun accepted(detail: JSONObject, factId: String): SyncOutcome {
        val row = findFact(detail, factId)
            ?: return SyncOutcome.Retained("failed", "上传结果未确认：回执未包含该记录，本机已保留待核对，可联网重试")
        if (row.optString("reviewStatus") != "pending") return SyncOutcome.Accepted("synced", "")
        return SyncOutcome.Accepted("review", reviewText(row))
    }

    /**
     * 4xx/失败分类：403/409/422 是服务端拒绝（冲突保留）；401 需重新登录（调用方抛出）；
     * 其余（网络/5xx）是上传结果不明，保留并重试。
     */
    fun rejected(status: Int, message: String): SyncOutcome {
        val state = if (status in listOf(403, 409, 422)) "conflict" else "failed"
        return SyncOutcome.Retained(state, message.ifBlank { "同步失败" })
    }

    private fun findFact(detail: JSONObject, factId: String): JSONObject? {
        val rows = detail.optJSONArray("facts") ?: return null
        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            if (row.optString("id") == factId) return row
        }
        return null
    }

    /** 待核对原因文本：优先服务端 reviewNote，否则由原因码拼中文说明（不把记录当作有效）。 */
    fun reviewText(row: JSONObject): String {
        val note = row.optString("reviewNote").takeIf { it.isNotBlank() && it != "null" }
        val reasons = row.optJSONArray("reviewReasons")
        val codes = if (reasons == null) emptyList() else (0 until reasons.length()).map { reasons.optString(it) }.filter { it.isNotBlank() }
        return reviewTextFrom(codes, note)
    }

    /**
     * 迁移 062 `catalog_entry_review_marks.reason_code` CHECK 的 8 个值 → 界面中文；
     * 未知值不直接上屏，兜底“待核对”。服务端 reviewNote/notice 优先。
     */
    private val reviewLabels = mapOf(
        "directory_corrected" to "目录商品已纠正",
        "line_changed" to "所选计划行已变更",
        "product_changed" to "商品已变更",
        "line_cancelled" to "计划行已取消",
        "unmapped" to "条码未对应商品",
        "line_missing" to "未找到原计划行",
        "device_mismatch" to "设备记录与单据不一致",
        "plan_changed" to "计划已变更",
    )

    fun reviewTextFrom(codes: List<String>, note: String?): String {
        val labels = codes.mapNotNull { reviewLabels[it] }.distinct()
        val given = note?.trim()?.takeIf { it.isNotBlank() && it != "null" }
        return given ?: if (labels.isEmpty()) ScanText.reviewPending else "${ScanText.reviewPending}：${labels.joinToString("、")}"
    }
}
