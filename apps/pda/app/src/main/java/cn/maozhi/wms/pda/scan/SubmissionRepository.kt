package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.CachedPlan
import cn.maozhi.wms.pda.data.PendingSubmission
import cn.maozhi.wms.pda.data.ScanDao
import cn.maozhi.wms.pda.network.ApiClient
import cn.maozhi.wms.pda.network.ApiFailure
import org.json.JSONObject
import java.util.UUID

class SubmissionRepository(private val dao: ScanDao, private val api: ApiClient) {
    suspend fun freeze(planId: String) {
        // P24：待核对/冲突记录已保留（或本机原文保留），可留给网页核对；只有尚未上传/上传失败的记录阻止结束扫码。
        require(dao.facts(planId).none { it.state == "pending" || it.state == "failed" }) {
            "仍有未上传或上传失败的扫码记录，暂不能结束扫码"
        }
        val command = dao.submission(planId) ?: createCommand(planId)
        try {
            val result = api.post("/scan/plans/$planId/submit", command.payload, command.key) as JSONObject
            dao.savePlan(CachedPlan(planId, result.toString()))
            dao.removeSubmission(planId)
        } catch (error: ApiFailure) {
            if (error.code in listOf("STALE_PLAN", "PLAN_CLOSED", "SCAN_CLOSED")) dao.removeSubmission(planId)
            throw error
        }
    }
    private suspend fun createCommand(planId: String): PendingSubmission {
        val plan = api.get("/scan/plans/$planId") as JSONObject
        require(plan.getString("status") == "open" && plan.isNull("scanClosedAt")) { "该单已结束扫码或确认，请刷新查看" }
        dao.savePlan(CachedPlan(planId, plan.toString()))
        val body = JSONObject().put("revision", plan.getInt("revision")).put("digest", plan.getString("digest"))
        return PendingSubmission(planId, UUID.randomUUID().toString(), body.toString()).also { dao.saveSubmission(it) }
    }
}
