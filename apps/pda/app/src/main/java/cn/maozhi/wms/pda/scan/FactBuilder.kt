package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.CatalogItem
import cn.maozhi.wms.pda.data.ScanFact
import org.json.JSONObject
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

object FactBuilder {
    fun create(planId: String, item: CatalogItem, deviceId: String): ScanFact =
        createFor(planId, item.barcode, item.weightGrams, item.catalogVersion, deviceId)

    /** 标准事实正文（UUID 与正文一经保存不再改写）：含录制时的目录版本与参考重量。 */
    fun createFor(planId: String, barcode: String, weightGrams: Long, catalogVersion: Int, deviceId: String): ScanFact {
        require(weightGrams > 0 && weightGrams % 100 == 0L) { "目录缺少有效实重，禁止猜测重量" }
        require(catalogVersion > 0) { "目录版本不支持" }
        val id = UUID.randomUUID().toString()
        val json = JSONObject().put("id", id).put("barcode", barcode)
            .put("weightGrams", weightGrams).put("catalogVersion", catalogVersion)
            .put("weightSource", "catalog").put("deviceId", deviceId)
            .put("scannedAt", now()).put("planVersion", 1)
        return ScanFact(id, planId, barcode, json.toString(), catalogVersion = catalogVersion)
    }

    /**
     * 本机无法形成有效事实（未知码/缺参考重量）时的待核对原文记录：
     * 不猜测重量、不伪造目录版本；保留完整原码、UUID 与录制时间，联网后交服务端核验。
     */
    fun createPending(planId: String, barcode: String, deviceId: String, catalogVersion: Int): ScanFact {
        require(barcode.isNotBlank()) { "请扫描条码" }
        val id = UUID.randomUUID().toString()
        val json = JSONObject().put("id", id).put("barcode", barcode)
            .put("catalogVersion", catalogVersion).put("deviceId", deviceId)
            .put("scannedAt", now()).put("planVersion", 1)
            .put("pendingReview", true).put("weightSource", "pending")
        return ScanFact(id, planId, barcode, json.toString(), catalogVersion = catalogVersion)
    }

    private fun now(): String = Instant.now().truncatedTo(ChronoUnit.MILLIS).toString()
}
