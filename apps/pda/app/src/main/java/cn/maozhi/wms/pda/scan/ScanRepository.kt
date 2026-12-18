package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.auth.SessionStore
import cn.maozhi.wms.pda.data.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

class ScanRepository(private val dao: ScanDao, private val session: SessionStore) {
    /**
     * 本机扫码录制。不再全局条码查重、不再用计划包数硬拦；未映射/错商品/原行失效/未知码/多行未选行
     * 保存为“待联网核验/待核对”记录（kind 非 valid），不形成成功项。
     * 只要本机目录有参考重量能构成不可变事实，且操作者已选原行（或单行唯一行），就保存原行上下文并回传；
     * 未知码/缺重量只保留本机“待核对原码”，不伪造重量与目录版本。
     */
    suspend fun enqueue(planId: String, barcode: String, selectedLine: String? = null): String = mutex.withLock {
        require(barcode.isNotBlank()) { "请扫描条码" }
        val plan = JSONObject(dao.plan(planId)?.json ?: error("请先在线下载计划"))
        val catalog = catalogFor(plan)
        val entry = catalog?.let { dao.versionEntry(it.version, barcode) }
        val local = dao.facts(planId)
        val lines = plan.getJSONArray("lines")
        val resolvedLine = selectedLine ?: if (lines.length() == 1) lines.getJSONObject(0).getString("id") else null
        val decision = ScanRules.decide(
            plan = plan,
            selectedLine = selectedLine,
            barcode = barcode,
            catalog = catalog,
            entry = entry,
            // 本单判重：原码待核对（held，无法组成事实）不阻止联网补到目录后重扫形成有效记录。
            duplicateInPlan = ScanRules.isDuplicateInPlan(local, barcode),
            localValidInLine = local.count { ScanRules.countsAsLocalValid(it) && it.lineId == resolvedLine },
        )
        val record = when (decision) {
            is ScanDecision.Rejected -> throw IllegalArgumentException(decision.reason)
            is ScanDecision.Record -> decision
        }
        val formable = ScanRules.formableFact(entry, record.kind)
        val fact = recordFact(planId, barcode, record, catalog, entry, formable)
        // 只要操作者已选原行（或单行唯一行）且能构成事实，就带原行上下文上传（未映射/错商品/原行失效也不例外），
        // 由服务端保存待核对并保留原行；未选行（多行单据）或无事实时不上送计划行，不自动挂行。
        val context = if (formable && record.lineId != null) {
            LocalFactContext(fact.id, FactContexts.build(JSONObject(fact.payload), record.lineId, entry?.sourceSpec))
        } else null
        dao.persist(fact, context)
        val weightText = entry?.takeIf { formable && it.weightGrams > 0 }
            ?.let { " · ${it.weightGrams / 1000.0} kg · 目录 v${it.version}" } ?: ""
        val prefix = when {
            !formable -> ScanText.heldLocal
            record.kind == ScanKind.VALID -> ScanText.localRecorded
            else -> ScanText.pendingReview
        }
        buildString {
            append("$prefix：$barcode$weightText")
            record.notices.forEach { append("；$it") }
        }
    }

    /** 当前计划货主对应的本机目录；计划无货主（旧缓存）时回退旧全局目录（只读兼容）。 */
    suspend fun catalogFor(plan: JSONObject): LocalCatalogVersion? = planCatalog(dao, plan)

    private suspend fun recordFact(
        planId: String,
        barcode: String,
        record: ScanDecision.Record,
        catalog: LocalCatalogVersion?,
        entry: LocalCatalogEntry?,
        formable: Boolean,
    ): ScanFact {
        val created = if (!formable) {
            // 未知码/缺参考重量：不猜测重量，保留原码与本地目录版本（无则 0）。
            FactBuilder.createPending(planId, barcode, session.deviceId, catalog?.version ?: 0)
        } else {
            FactBuilder.createFor(planId, barcode, entry!!.weightGrams, entry.version, session.deviceId)
        }
        val reason = if (!formable) {
            if (record.kind == ScanKind.UNKNOWN) ScanText.heldReasonUnknown else ScanText.heldReasonNoWeight
        } else record.notices.joinToString("；")
        return created.copy(
            kind = record.kind.wire,
            lineId = record.lineId,
            catalogVersion = created.catalogVersion,
            state = if (formable) "pending" else "held",
            error = reason,
        )
    }

    companion object { private val mutex = Mutex() }
}
