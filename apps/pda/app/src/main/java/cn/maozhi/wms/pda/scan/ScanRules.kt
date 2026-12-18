package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.LocalCatalogEntry
import cn.maozhi.wms.pda.data.LocalCatalogVersion
import cn.maozhi.wms.pda.data.ScanFact
import org.json.JSONObject

/** 本机录制判定：不是成功项；上传后由服务端按当前单据/目录重新核验。 */
enum class ScanKind(val wire: String) {
    VALID("valid"),
    UNMAPPED("unmapped"),
    MISMATCH("mismatch"),
    UNKNOWN("unknown"),
    NO_LINE("no_line"),
    LINE_MISSING("line_missing");

    companion object {
        fun from(value: String?): ScanKind = entries.firstOrNull { it.wire == value } ?: VALID
    }
}

sealed class ScanDecision {
    abstract val lineId: String?
    abstract val notices: List<String>
    /** 可保存的本机记录（是否成功项由 kind 区分）。 */
    data class Record(
        val kind: ScanKind,
        override val lineId: String?,
        override val notices: List<String>,
        val entry: LocalCatalogEntry?,
    ) : ScanDecision()
    /** 不写本机记录（重复、单据已结束等）。 */
    data class Rejected(val reason: String) : ScanDecision() {
        override val lineId: String? = null
        override val notices: List<String> = emptyList()
    }
}

/**
 * P24 本地扫码校验（纯逻辑，JVM 可测）：
 * 1. 只用当前计划货主/当前目录的精确完整条码；条码不截断、不归一、不按前缀推断；
 * 2. 未映射/错商品/未知码/原行失效/未选行都保存为“待联网核验/待核对”记录，不形成成功项；
 * 3. 操作者已选原行（或单行唯一行）时保留原行；同品多行必须有操作者选中的行，不自动换行；
 *    所选原行已不在本机缓存计划中时仍保留原行并记为待核对（回网由服务端按当前单据核验）；
 * 4. 判重按本单（planId + barcode），不做全局条码查重；计划包数只提示超出，不阻断留痕。
 */
object ScanRules {
    fun decide(
        plan: JSONObject,
        selectedLine: String?,
        barcode: String,
        catalog: LocalCatalogVersion?,
        entry: LocalCatalogEntry?,
        duplicateInPlan: Boolean,
        localValidInLine: Int = 0,
    ): ScanDecision {
        if (barcode.isBlank()) return ScanDecision.Rejected("请扫描条码")
        if (plan.optString("status") != "open" || !plan.isNull("scanClosedAt")) {
            return ScanDecision.Rejected("该单已结束扫码或出库")
        }
        if (duplicateInPlan) return ScanDecision.Rejected("本单已记录此条码，请勿重复扫描")
        val rows = plan.getJSONArray("lines")
        val lines = (0 until rows.length()).map { rows.getJSONObject(it) }
        // 原行：操作者选中的行优先；单行单可自动取唯一行；多行未选行时为空。
        val resolvedLineId = selectedLine ?: if (lines.size == 1) lines.single().getString("id") else null
        val line = resolvedLineId?.let { id -> lines.firstOrNull { it.getString("id") == id } }
        val lineMissing = resolvedLineId != null && line == null
        if (catalog == null) {
            return ScanDecision.Record(
                ScanKind.UNKNOWN, resolvedLineId,
                listOf("本机暂无该货主当前目录，已按待核对原码保留，联网同步目录后核验"), null,
            )
        }
        // 目录版本与条目版本不一致（同步切换中）按未知处理，避免用旧条目误判新目录。
        if (entry == null || entry.version != catalog.version) {
            return ScanDecision.Record(
                ScanKind.UNKNOWN, resolvedLineId,
                listOf("本机目录未找到此条码，已按待核对原码保留，联网同步目录后核验"), null,
            )
        }
        val mappingKnown = entry.mappingStatus.isNotEmpty() || entry.productCode != null ||
            entry.legacyProduct != null || catalog.ownerCode.isNotEmpty()
        if (!mappingKnown) {
            // 旧全局目录（升级前下载、无商品映射信息）只读兼容：沿用旧行为，只按选中行/单行记录，
            // 回网后仍由服务端按当前货主目录重新核验。
            if (resolvedLineId == null) {
                return ScanDecision.Record(
                    ScanKind.NO_LINE, null,
                    listOf("本单有多行商品，请先选择商品行；本包已按待核对暂存"), entry,
                )
            }
            if (lineMissing) return lineMissingDecision(resolvedLineId, entry)
            return ScanDecision.Record(ScanKind.VALID, resolvedLineId, listOf("旧目录兼容记录，联网后按当前目录核验"), entry)
        }
        val mappedProduct = mappedProduct(entry, catalog)
            ?: return ScanDecision.Record(
                ScanKind.UNMAPPED, resolvedLineId,
                listOf("该条码尚未对应有效商品，已按待核对暂存并保留原行；未映射条码不能作为有效发货结果"), entry,
            )
        if (resolvedLineId == null) {
            return ScanDecision.Record(
                ScanKind.NO_LINE, null,
                listOf("本单有多行商品，请先选择商品行；本包已按待核对暂存"), entry,
            )
        }
        if (lineMissing) return lineMissingDecision(resolvedLineId, entry)
        if (line!!.optString("productCode") != mappedProduct) {
            return ScanDecision.Record(
                ScanKind.MISMATCH, resolvedLineId,
                listOf("条码商品与本单所选商品行不一致，已按待核对暂存并保留原行；请核对实物后选择正确商品行"), entry,
            )
        }
        val notices = mutableListOf<String>()
        val planned = line.optInt("plannedPackages", -1)
        val actual = line.optInt("actualPackages", 0)
        if (planned >= 0 && actual + localValidInLine >= planned) {
            notices.add("已达到或超出本行计划包数，仍可继续记录，出库数量以网页确认为准")
        }
        return ScanDecision.Record(ScanKind.VALID, resolvedLineId, notices, entry)
    }

    private fun lineMissingDecision(lineId: String, entry: LocalCatalogEntry) = ScanDecision.Record(
        ScanKind.LINE_MISSING, lineId,
        listOf("所选原商品行已不在本机缓存计划中，已按待核对暂存并保留原行；联网后由服务端按当前单据核验"), entry,
    )

    /**
     * 条目映射到的系统商品编码。新目录要求 mappingStatus=mapped 且有商品编码（master_products.code）；
     * 旧全局目录（ownerCode 为空且版本已验证）沿用 legacyProduct 兼容旧本地数据。
     */
    fun mappedProduct(entry: LocalCatalogEntry, catalog: LocalCatalogVersion): String? {
        val status = entry.mappingStatus
        if (status.isNotEmpty()) {
            if (status != "mapped") return null
            return entry.productCode?.takeIf { it.isNotBlank() }
        }
        entry.productCode?.takeIf { it.isNotBlank() }?.let { return it }
        if (catalog.ownerCode.isEmpty() && catalog.verified) return entry.legacyProduct?.takeIf { it.isNotBlank() }
        return null
    }

    /** 本机有效判定：只算本机已记/已接收的有效项（待核对/冲突/未映射/错商品都不计入），用于超出提示与进度展示。 */
    fun countsAsLocalValid(fact: ScanFact): Boolean =
        fact.kind == ScanKind.VALID.wire && fact.state !in setOf("conflict", "review", "held")

    /** 服务端确认有效（已收到且为有效项）：只有这类记录计入已确认进度；本机待联网核验不算。 */
    fun countsAsServerEffective(fact: ScanFact): Boolean =
        fact.kind == ScanKind.VALID.wire && fact.state == "synced"

    fun countValidLocal(facts: List<ScanFact>, lineId: String? = null): Int =
        facts.count { countsAsLocalValid(it) && (lineId == null || it.lineId == lineId) }

    /** 本单判重：同单已有同一完整码的记录即重复；原码待核对（held，无法组成事实）不阻止补目录后重扫。 */
    fun isDuplicateInPlan(facts: List<ScanFact>, barcode: String): Boolean =
        facts.any { it.barcode == barcode && it.state != "held" }

    /** 本机目录里有有效参考重量、可构成不可变事实（未知码/缺重量不能构造）。 */
    fun formableFact(entry: LocalCatalogEntry?, kind: ScanKind): Boolean =
        kind != ScanKind.UNKNOWN && entry != null && entry.weightGrams > 0 && entry.weightGrams % 100 == 0L
}

/**
 * 计划行上下文（scan 请求 context）：保留操作者选中的原行与原始规格；上传结果与重试都用同一份已保存上下文。
 * 未选行（多行单据且无选择）或无法形成事实时不构造 context（不自动挂到任意行）。
 */
object FactContexts {
    fun build(payload: JSONObject, lineId: String, sourceSpec: String?): String =
        JSONObject().put("outboundLineId", lineId)
            .put("sourceSpec", sourceSpec ?: JSONObject.NULL)
            .put("resolvedAt", payload.getString("scannedAt")).toString()
}
