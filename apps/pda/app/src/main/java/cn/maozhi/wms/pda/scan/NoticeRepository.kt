package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.ScanDao
import cn.maozhi.wms.pda.network.ApiClient
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

/**
 * 回读服务端对已收妥扫码记录的核对结果：
 * `reviewStatus='pending'` → 本机标记“已上传·待核对”（保留，不丢、不当有效）；否则只更新提示。
 */
class NoticeRepository(private val dao: ScanDao, private val api: ApiClient) {
    suspend fun refresh(planId: String) {
        try {
            var after = ""
            do {
                val page = api.get("/scan/plans/$planId/fact-contexts?afterFactId=$after") as JSONObject
                val rows = page.getJSONArray("items")
                for (i in 0 until rows.length()) {
                    val row = rows.getJSONObject(i)
                    val factId = row.getString("factId")
                    val notice = if (row.isNull("notice")) "" else row.getString("notice")
                    if (row.optString("reviewStatus") == "pending") {
                        val reasons = row.optJSONArray("reviewReasons")
                        val codes = if (reasons == null) emptyList() else (0 until reasons.length()).map { reasons.optString(it) }.filter { it.isNotBlank() }
                        val text = FactSync.reviewTextFrom(codes, notice)
                        dao.updateState(factId, "review", text)
                    } else {
                        dao.notice(factId, notice)
                    }
                }
                after = if (page.isNull("nextFactId")) "" else page.getString("nextFactId")
            } while (after.isNotEmpty())
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            for (fact in dao.facts(planId).filter { it.state == "synced" })
                dao.notice(fact.id, "已收妥；版本差异提示暂不可用，联网同步可重试")
        }
    }
}
