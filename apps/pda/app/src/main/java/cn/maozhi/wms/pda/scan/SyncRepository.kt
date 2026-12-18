package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.CachedPlan
import cn.maozhi.wms.pda.data.ScanDao
import cn.maozhi.wms.pda.data.ScanFact
import cn.maozhi.wms.pda.network.ApiClient
import cn.maozhi.wms.pda.network.ApiFailure
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

/**
 * 回网上传：
 * - 事实信封 `{schemaVersion:2, fact, context?}` 保留原 UUID/正文/原目录版本/原计划行；
 * - 200 后按 `facts[].reviewStatus` 回读：pending → 本机 `review`（已上传·待核对，保留），null → `synced`（有效）；
 * - 4xx（409/422/403）→ `conflict`（冲突保留，不丢弃、不重分配、不改写正文）；网络失败 → `failed`（可重试）；
 * - 相同 UUID 同正文重试幂等；同 UUID 改正文由服务端拒绝并留证；
 * - 临时换规格/待对应计划行走 `outbound/:id/trips/active/pending-items`（不形成有效发货）。
 */
class SyncRepository(private val dao: ScanDao, private val api: ApiClient) {
    suspend fun sync(planId: String? = null) = mutex.withLock {
        var failed = 0
        val planIds = if (planId == null) dao.allFacts().map { it.planId }.toSet() else setOf(planId)
        for (fact in dao.allFacts().filter { it.state in RETRYABLE && (planId == null || it.planId == planId) }) {
            if (!FactSync.uploadable(fact)) {
                dao.updateState(fact.id, "held", ScanText.heldReasonNoWeight)
                continue
            }
            val context = dao.context(fact.id)
            val envelope = JSONObject().put("schemaVersion", 2).put("fact", JSONObject(fact.payload))
            if (context != null) envelope.put("context", JSONObject(context.json))
            try {
                val result = api.post("/scan/plans/${fact.planId}/facts", envelope.toString()) as JSONObject
                val outcome = FactSync.accepted(result, fact.id)
                dao.updateState(fact.id, outcome.state, outcome.notice)
                dao.savePlan(CachedPlan(fact.planId, result.toString()))
                if (outcome is SyncOutcome.Retained) failed++
            } catch (error: ApiFailure) {
                val outcome = FactSync.rejected(error.status, error.message ?: "同步失败")
                dao.updateState(fact.id, outcome.state, outcome.notice)
                if (error.status == 401) throw error
                failed++
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                dao.updateState(fact.id, "failed", "上传结果待核对，扫码记录已保留；联网重试会检查记录是否已收到")
                throw error
            }
        }
        failed += uploadRetargets(planId)
        for (id in planIds) NoticeRepository(dao, api).refresh(id)
        runCatching { refreshRetargets(planId) }
        check(failed == 0) { "$failed 条待处理记录保留在冲突队列；其他记录已独立补传" }
    }

    private suspend fun uploadRetargets(planId: String?): Int {
        var failed = 0
        for (item in dao.pendingRetargets().filter { planId == null || it.planId == planId }) {
            val body = JSONObject().put("productCode", item.targetProductCode).put("barcode", item.barcode)
                .put("pieces", 1).put("measureMode", "piece_weight").put("entryMethod", "scan").put("clientKey", item.id)
            try {
                api.post("/outbound/${item.planId}/trips/active/pending-items", body.toString(), item.id)
                dao.updateRetarget(item.id, "sent", "")
            } catch (error: ApiFailure) {
                val state = if (error.status in listOf(400, 403, 409, 422)) "conflict" else "failed"
                dao.updateRetarget(item.id, state, error.message ?: "待对应计划行回传失败")
                if (error.status == 401) throw error
                failed++
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                dao.updateRetarget(item.id, "failed", "待对应计划行结果待核对，本机记录已保留")
                throw error
            }
        }
        return failed
    }

    /** 回读待对应计划行状态：Web 关联正式行后本机显示“已关联正式行”。 */
    private suspend fun refreshRetargets(planId: String?) {
        val ids = (if (planId == null) dao.allRetargets().map { it.planId } else listOf(planId)).toSet()
        for (id in ids) {
            val page = try {
                api.get("/outbound/$id/trips/active/pending-items") as JSONObject
            } catch (_: Exception) { continue }
            val items = page.optJSONArray("items") ?: continue
            for (i in 0 until items.length()) {
                val row = items.optJSONObject(i) ?: continue
                val clientKey = row.optString("clientKey")
                if (clientKey.isBlank()) continue
                val local = dao.retarget(clientKey) ?: continue
                val state = when (row.optString("status")) {
                    "assigned" -> "assigned"
                    "revoked" -> "revoked"
                    else -> "sent"
                }
                dao.updateRetarget(local.id, state, if (state == "assigned") "待对应计划行已关联正式行，待网页确认发货" else "")
            }
        }
    }

    companion object {
        private val RETRYABLE = setOf("pending", "failed")
        private val mutex = Mutex()
    }
}
