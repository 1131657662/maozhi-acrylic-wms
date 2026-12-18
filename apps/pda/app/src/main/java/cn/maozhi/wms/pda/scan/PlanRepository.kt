package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.CachedPlan
import cn.maozhi.wms.pda.data.LocalSyncState
import cn.maozhi.wms.pda.data.ScanDao
import cn.maozhi.wms.pda.network.ApiClient
import org.json.JSONObject

class PlanRepository(private val dao: ScanDao, private val api: ApiClient) {
    /** 同步本机可见计划并记录“上次订单同步时间”（离线页面持续显示）。 */
    suspend fun refresh() {
        var page = 1
        do {
            val result = api.get("/scan/plans?page=$page&pageSize=50") as JSONObject
            val rows = result.getJSONArray("items")
            for (i in 0 until rows.length()) {
                val plan = rows.getJSONObject(i)
                val detail = api.get("/scan/plans/${plan.getString("id")}") as JSONObject
                dao.savePlan(CachedPlan(detail.getString("id"), detail.toString()))
            }
            page++
        } while ((page - 1) * 50 < result.getInt("total"))
        dao.saveSyncState(LocalSyncState(id = 1, plansSyncedAt = SyncTime.now()))
    }

    /** 本机缓存计划去重后的货主编码（用于按货主刷新设备当前目录）。 */
    suspend fun owners(): Set<String> = dao.plans().mapNotNull { cached ->
        runCatching { JSONObject(cached.json).optString("ownerCode") }.getOrNull()?.takeIf { it.isNotBlank() }
    }.toSet()
}
