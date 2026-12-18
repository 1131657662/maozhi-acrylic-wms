package cn.maozhi.wms.pda

import cn.maozhi.wms.pda.data.LocalCatalogEntry
import cn.maozhi.wms.pda.data.LocalCatalogVersion
import cn.maozhi.wms.pda.scan.ScanDecision
import cn.maozhi.wms.pda.scan.ScanKind
import cn.maozhi.wms.pda.scan.ScanRules
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** P24 本地校验：货主当前目录、同品多行选行、未映射/错商品/未知码为待核对而非成功、包数只提示。 */
class ScanRulesTest {
    private fun plan(vararg lines: JSONObject, status: String = "open", closed: Boolean = false, owner: String = "OWN-1"): JSONObject {
        val rows = JSONArray(); lines.forEach { rows.put(it) }
        return JSONObject().put("id", "PLAN-1").put("status", status).put("ownerCode", owner)
            .put("lines", rows).put("facts", JSONArray())
            .put("scanClosedAt", if (closed) "2026-12-01T00:00:00.000Z" else JSONObject.NULL)
    }
    private fun line(id: String, product: String, planned: Int = 10, actual: Int = 0) = JSONObject()
        .put("id", id).put("productCode", product).put("plannedPackages", planned).put("actualPackages", actual)
    private fun catalog(version: Int = 2, owner: String = "OWN-1", verified: Boolean = true) =
        LocalCatalogVersion(version, 1, "sha", verified, ownerCode = owner)
    private fun entry(
        barcode: String, product: String?, status: String = "mapped", version: Int = 2,
        weight: Long = 300000, legacy: String? = null, spec: String? = "规格A",
    ) = LocalCatalogEntry(version, barcode, spec, weight, legacy, productId = product?.let { "id-$it" },
        productCode = product, productName = "品名", productModel = "型号", mappingStatus = status)

    private fun record(decision: ScanDecision): ScanDecision.Record {
        assertTrue("expected record but was $decision", decision is ScanDecision.Record)
        return decision as ScanDecision.Record
    }

    @Test fun mappedBarcodeMatchingSelectedLineIsLocalValid() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003"), line("L2", "P-566")), "L1", "000123", catalog(), entry("000123", "P-003"), false))
        assertEquals(ScanKind.VALID, d.kind)
        assertEquals("L1", d.lineId)
        assertEquals("000123", d.entry!!.barcode)
    }

    @Test fun singleLinePlanIsAutoSelected() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), null, "000123", catalog(), entry("000123", "P-003"), false))
        assertEquals(ScanKind.VALID, d.kind)
        assertEquals("L1", d.lineId)
    }

    @Test fun unmappedBarcodeIsReviewNotSuccess() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", catalog(), entry("000123", null, status = "unmapped"), false))
        assertEquals(ScanKind.UNMAPPED, d.kind)
        assertTrue(d.notices.joinToString().contains("待核对"))
    }

    @Test fun invalidOrAmbiguousMappingIsReviewNotSuccess() {
        for (status in listOf("invalid", "ambiguous", "pending", "unmapped")) {
            val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", catalog(), entry("000123", "P-003", status = status), false))
            assertEquals("status=$status", ScanKind.UNMAPPED, d.kind)
        }
    }

    @Test fun wrongProductForSelectedLineIsReviewWithOriginalLine() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003"), line("L2", "P-566")), "L1", "000123", catalog(), entry("000123", "P-566"), false))
        assertEquals(ScanKind.MISMATCH, d.kind)
        assertEquals("L1", d.lineId)
    }

    @Test fun unknownBarcodeIsReview() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "NOT-IN-CATALOG", catalog(), null, false))
        assertEquals(ScanKind.UNKNOWN, d.kind)
        assertEquals("L1", d.lineId)
    }

    @Test fun multiLineWithoutSelectionIsNoLineEvenIfProductMatchesOneLine() {
        val p = plan(line("L1", "P-003"), line("L2", "P-566"))
        val matchedSingle = record(ScanRules.decide(p, null, "000123", catalog(), entry("000123", "P-566"), false))
        assertEquals(ScanKind.NO_LINE, matchedSingle.kind)
        assertEquals(null, matchedSingle.lineId)
        // 同品多行也必须由操作者选行，不自动取第一行或任意一行。
        val sameProduct = plan(line("L1", "P-003"), line("L2", "P-003"))
        val same = record(ScanRules.decide(sameProduct, null, "000123", catalog(), entry("000123", "P-003"), false))
        assertEquals(ScanKind.NO_LINE, same.kind)
        assertEquals(null, same.lineId)
    }

    @Test fun selectedLineMissingFromCachedPlanIsRetainedAsReviewWithOriginalLine() {
        // 所选原行已不在本机缓存计划中：不回退成“未选行”或丢弃，保留原行并记为待核对（回网由服务端核验）。
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "GONE", "000123", catalog(), entry("000123", "P-003"), false))
        assertEquals(ScanKind.LINE_MISSING, d.kind)
        assertEquals("GONE", d.lineId)
        assertTrue(d.notices.joinToString().contains("原行"))
    }

    @Test fun unmappedWithSelectedLineKeepsOriginalLineForContext() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", catalog(), entry("000123", null, status = "unmapped"), false))
        assertEquals(ScanKind.UNMAPPED, d.kind)
        assertEquals("L1", d.lineId)
        // 所选原行不在缓存计划中时，未映射记录也保留原行（不因冲突省略原行）。
        val missing = record(ScanRules.decide(plan(line("L1", "P-003")), "GONE", "000123", catalog(), entry("000123", null, status = "unmapped"), false))
        assertEquals(ScanKind.UNMAPPED, missing.kind)
        assertEquals("GONE", missing.lineId)
    }

    @Test fun unknownWithSelectedLineKeepsOriginalLineButCannotFormFact() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "GONE", "NOT-IN-CATALOG", catalog(), null, false))
        assertEquals(ScanKind.UNKNOWN, d.kind)
        assertEquals("GONE", d.lineId)
        assertTrue(ScanRules.formableFact(null, ScanKind.UNKNOWN).not())
    }

    @Test fun formableFactRequiresKnownValidWeightAndNotUnknown() {
        val known = entry("000123", "P-003")
        assertTrue(ScanRules.formableFact(known, ScanKind.VALID))
        assertTrue(ScanRules.formableFact(known, ScanKind.UNMAPPED))
        assertTrue(ScanRules.formableFact(known, ScanKind.MISMATCH))
        assertTrue(ScanRules.formableFact(known, ScanKind.LINE_MISSING))
        assertTrue(ScanRules.formableFact(known, ScanKind.NO_LINE))
        assertTrue(ScanRules.formableFact(null, ScanKind.UNKNOWN).not())
        assertTrue(ScanRules.formableFact(known.copy(weightGrams = 0), ScanKind.UNMAPPED).not())
        assertTrue(ScanRules.formableFact(known.copy(weightGrams = 300050), ScanKind.UNMAPPED).not())
    }

    @Test fun duplicateInPlanIsRejected() {
        val d = ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", catalog(), entry("000123", "P-003"), duplicateInPlan = true)
        assertTrue(d is ScanDecision.Rejected)
        assertTrue((d as ScanDecision.Rejected).reason.contains("本单"))
    }

    @Test fun closedPlanIsRejected() {
        val closed = ScanRules.decide(plan(line("L1", "P-003"), closed = true), "L1", "000123", catalog(), entry("000123", "P-003"), false)
        assertTrue(closed is ScanDecision.Rejected)
        val frozen = ScanRules.decide(plan(line("L1", "P-003"), status = "frozen"), "L1", "000123", catalog(), entry("000123", "P-003"), false)
        assertTrue(frozen is ScanDecision.Rejected)
    }

    @Test fun overPlanIsNoticeNotBlock() {
        val d = record(ScanRules.decide(
            plan(line("L1", "P-003", planned = 3, actual = 2)), "L1", "000123", catalog(), entry("000123", "P-003"),
            false, localValidInLine = 1,
        ))
        assertEquals(ScanKind.VALID, d.kind)
        assertTrue(d.notices.joinToString().contains("计划包数"))
    }

    @Test fun missingCatalogKeepsBarcodeAsReview() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", null, null, false))
        assertEquals(ScanKind.UNKNOWN, d.kind)
        assertTrue(d.notices.joinToString().contains("待核对"))
    }

    @Test fun staleEntryVersionIsUnknownNotValid() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", catalog(version = 3), entry("000123", "P-003", version = 2), false))
        assertEquals(ScanKind.UNKNOWN, d.kind)
    }

    @Test fun ownerCatalogWithoutMappingIsUnmapped() {
        val d = record(ScanRules.decide(plan(line("L1", "P-003")), "L1", "000123", catalog(), entry("000123", null, status = ""), false))
        assertEquals(ScanKind.UNMAPPED, d.kind)
    }

    @Test fun legacyGlobalCatalogWithoutMappingInfoStillWorks() {
        // 升级前的旧全局目录（ownerCode 为空、无映射字段）沿用旧行为：按选中行/单行记录，联网后由服务端重验。
        val legacyEntry = LocalCatalogEntry(1, "000123", "旧规格", 300000, null)
        val d = record(ScanRules.decide(plan(line("L1", "P-003"), owner = ""), "L1", "000123", catalog(version = 1, owner = ""), legacyEntry, false))
        assertEquals(ScanKind.VALID, d.kind)
        assertEquals("L1", d.lineId)
    }
}
