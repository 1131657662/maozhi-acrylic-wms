package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.auth.SessionStore
import cn.maozhi.wms.pda.data.CatalogProductOption
import cn.maozhi.wms.pda.data.LocalRetargetRecord
import cn.maozhi.wms.pda.data.ScanDao
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * 临时换规格（明确改货通知）：
 * 指定目标商品 → 本机完整码必须属于该目标 → 暂记为原单本趟“待对应计划行”→ 回网由 Web 核对并关联正式新行。
 * 不绕过商品校验、不成为有效发货；本机查不到完整码/不属于目标时拒绝暂记（不伪造）。
 */
class RetargetRepository(private val dao: ScanDao, private val session: SessionStore) {
    /** 当前计划货主目录里可指定的目标商品（仅已映射到有效商品的条目）。 */
    suspend fun targets(planId: String): List<CatalogProductOption> {
        val plan = JSONObject(dao.plan(planId)?.json ?: error("请先在线下载计划"))
        val catalog = planCatalog(dao, plan) ?: return emptyList()
        return dao.catalogProducts(catalog.version)
    }

    suspend fun enqueue(planId: String, targetProductCode: String, barcode: String, selectedLine: String? = null): String = mutex.withLock {
        require(barcode.isNotBlank()) { "请扫描或输入完整条码" }
        require(targetProductCode.isNotBlank()) { "请指定通知的目标商品" }
        val plan = JSONObject(dao.plan(planId)?.json ?: error("请先在线下载计划"))
        require(plan.optString("status") == "open" && plan.isNull("scanClosedAt")) { "该单已结束扫码或出库" }
        val catalog = planCatalog(dao, plan) ?: error("本机尚无该货主当前目录，无法校验临时换规格；请联网同步后再试")
        val entry = dao.versionEntry(catalog.version, barcode) ?: error("本机目录查不到该完整码，请联网同步目录后再暂记")
        val mapped = ScanRules.mappedProduct(entry, catalog) ?: error("该完整码未对应有效商品，不能暂记")
        require(mapped == targetProductCode) { "该完整码不属于指定目标商品，不能暂记；请核对实物与改货通知" }
        val existing = dao.findRetarget(planId, barcode)
        if (existing != null) {
            require(existing.state in setOf("failed", "conflict") && existing.targetProductCode == targetProductCode) {
                "本单已暂记此条码（待对应计划行），请勿重复"
            }
            // 同一 UUID/正文重新排队回传（服务端按 clientKey 幂等），不新建记录、不改写原码。
            dao.updateRetarget(existing.id, "pending", "")
            return "${ScanText.localRecorded}：$barcode 已重新排队回传待对应计划行（$targetProductCode）"
        }
        val id = UUID.randomUUID().toString()
        val scannedAt = Instant.now().truncatedTo(ChronoUnit.MILLIS).toString()
        val payload = JSONObject().put("id", id).put("planId", planId).put("barcode", barcode)
            .put("productCode", targetProductCode).put("catalogVersion", entry.version).put("weightGrams", entry.weightGrams)
            .put("deviceId", session.deviceId).put("scannedAt", scannedAt).put("planVersion", 1).put("retarget", true)
        dao.saveRetarget(
            LocalRetargetRecord(
                id = id, planId = planId, barcode = barcode, targetProductCode = targetProductCode,
                targetProductName = entry.productName.orEmpty(), lineId = selectedLine,
                catalogVersion = entry.version, weightGrams = entry.weightGrams, payload = payload.toString(),
                state = "pending", error = "",
            ),
        )
        val name = entry.productName?.takeIf { it.isNotBlank() }?.let { "（$it）" }.orEmpty()
        "${ScanText.localRecorded}：$barcode 已暂记至待对应计划行为 $targetProductCode$name；回网由网页核对关联正式新行，不作为有效发货"
    }

    companion object { private val mutex = Mutex() }
}
