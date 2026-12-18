package cn.maozhi.wms.pda

import cn.maozhi.wms.pda.data.ScanFact
import cn.maozhi.wms.pda.scan.FactBuilder
import cn.maozhi.wms.pda.scan.FactSync
import cn.maozhi.wms.pda.scan.ScanRules
import cn.maozhi.wms.pda.scan.SyncOutcome
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** P24 回传冲突保留、同 UUID 幂等、未知码不伪造重量。 */
class FactSyncTest {
    private fun detail(vararg rows: JSONObject): JSONObject {
        val facts = JSONArray(); rows.forEach { facts.put(it) }
        return JSONObject().put("facts", facts)
    }

    @Test fun acceptedValidFactBecomesSynced() {
        val out = FactSync.accepted(detail(JSONObject().put("id", "F-1")), "F-1")
        assertTrue(out is SyncOutcome.Accepted)
        assertEquals("synced", out.state)
        assertEquals("", out.notice)
    }

    @Test fun acceptedWithoutEchoedFactIsNotMarkedConfirmed() {
        // 200 但回执里找不到本事实：结果无法确认，保留并重试；不得标成已确认/有效。
        val out = FactSync.accepted(detail(JSONObject().put("id", "OTHER")), "F-1")
        assertTrue(out is SyncOutcome.Retained)
        assertEquals("failed", out.state)
        assertTrue(out.notice.contains("未确认"))
        val empty = FactSync.accepted(JSONObject(), "F-1")
        assertTrue(empty is SyncOutcome.Retained)
        assertEquals("failed", empty.state)
    }

    @Test fun pendingReviewRecordIsNeverCountedAsConfirmed() {
        val row = JSONObject().put("id", "F-1").put("reviewStatus", "pending")
            .put("reviewReasons", JSONArray().put("line_missing").put("unmapped"))
        val out = FactSync.accepted(detail(row), "F-1")
        assertEquals("review", out.state)
        assertTrue(out.notice.contains("未找到原计划行"))
        assertTrue(out.notice.contains("条码未对应商品"))
        assertFalse(out.notice.contains("line_missing"))
        assertFalse(out.notice.contains("unmapped"))
        val fact = ScanFact("F-1", "P1", "000123", "{}", state = out.state, kind = "unmapped")
        assertFalse(ScanRules.countsAsLocalValid(fact))
        assertFalse(ScanRules.countsAsServerEffective(fact))
    }

    @Test fun acceptedPendingReviewIsRetainedAsReviewNotEmpty() {
        val row = JSONObject().put("id", "F-1").put("reviewStatus", "pending")
            .put("reviewReasons", JSONArray().put("line_changed").put("directory_corrected"))
        val out = FactSync.accepted(detail(row), "F-1")
        assertEquals("review", out.state)
        assertTrue(out.notice.contains("所选计划行已变更"))
        assertTrue(out.notice.contains("目录商品已纠正"))
        assertFalse(out.notice.contains("line_changed"))
        assertTrue(out.notice.contains("待核对"))
    }

    @Test fun allEightReviewReasonCodesRenderChineseAndUnknownFallsBack() {
        val expected = mapOf(
            "directory_corrected" to "目录商品已纠正",
            "line_changed" to "所选计划行已变更",
            "product_changed" to "商品已变更",
            "line_cancelled" to "计划行已取消",
            "unmapped" to "条码未对应商品",
            "line_missing" to "未找到原计划行",
            "device_mismatch" to "设备记录与单据不一致",
            "plan_changed" to "计划已变更",
        )
        for ((code, label) in expected) {
            val text = FactSync.reviewTextFrom(listOf(code), null)
            assertTrue("code=$code text=$text", text.contains(label))
            assertFalse("code=$code text=$text", text.contains(code))
        }
        // 未知值不直接上屏，兜底“待核对”。
        assertEquals("待核对", FactSync.reviewTextFrom(listOf("catalog_changed", "owner_mismatch", "product_mismatch"), null))
        assertEquals("待核对", FactSync.reviewTextFrom(emptyList(), null))
        // 服务端中文说明优先。
        assertEquals("目录商品已纠正，请核对", FactSync.reviewTextFrom(listOf("unmapped"), "目录商品已纠正，请核对"))
    }

    @Test fun validFactWithAbsentOrNullReviewStatusIsSynced() {
        // 后端冻结：有效事实不写 reviewStatus（缺省视为有效）；显式 null 同样有效。
        val absent = FactSync.accepted(detail(JSONObject().put("id", "F-1")), "F-1")
        assertEquals("synced", absent.state)
        val explicitNull = FactSync.accepted(detail(JSONObject().put("id", "F-1").put("reviewStatus", JSONObject.NULL)), "F-1")
        assertEquals("synced", explicitNull.state)
    }

    @Test fun acceptedPendingReviewUsesServerNote() {
        val row = JSONObject().put("id", "F-1").put("reviewStatus", "pending")
            .put("reviewNote", "目录商品已纠正，待核对")
        val out = FactSync.accepted(detail(row), "F-1")
        assertEquals("review", out.state)
        assertEquals("目录商品已纠正，待核对", out.notice)
    }

    @Test fun conflictStatusesAreRetainedNotDropped() {
        for (status in listOf(403, 409, 422)) {
            val out = FactSync.rejected(status, "事实 ID 已使用且正文不同")
            assertEquals("conflict", out.state)
            assertEquals("事实 ID 已使用且正文不同", out.notice)
        }
        val failed = FactSync.rejected(503, "服务暂不可用")
        assertEquals("failed", failed.state)
    }

    @Test fun standardFactIsUploadableButPendingRawRecordIsNot() {
        val fact = FactBuilder.createFor("P1", "000123", 300000, 2, "device")
        assertTrue(FactSync.uploadable(fact))
        val pending = FactBuilder.createPending("P1", "NOT-IN-CATALOG", "device", 0)
        assertFalse(FactSync.uploadable(pending))
    }

    @Test fun weightKnownReviewRecordsAreUploadable() {
        // 未映射/错商品/原行失效只要目录有重量就是标准事实，必须可上传（带原行上下文由服务端保存待核对）。
        for (kind in listOf("unmapped", "mismatch", "line_missing", "no_line")) {
            val fact = FactBuilder.createFor("P1", "000123", 300000, 2, "device").copy(kind = kind, state = "pending")
            assertTrue("kind=$kind", FactSync.uploadable(fact))
        }
    }

    @Test fun pendingRawRecordDoesNotFabricateWeightOrVersion() {
        val pending = FactBuilder.createPending("P1", "NOT-IN-CATALOG", "device", 0)
        val payload = JSONObject(pending.payload)
        assertFalse(payload.has("weightGrams"))
        assertEquals("pending", payload.optString("weightSource"))
        assertTrue(payload.optBoolean("pendingReview"))
        assertEquals(0, pending.catalogVersion)
    }

    @Test fun factUuidAndPayloadStayImmutableAcrossSameInput() {
        val a = FactBuilder.createFor("P1", "000123", 300000, 2, "device")
        val b = FactBuilder.createFor("P1", "000123", 300000, 2, "device")
        // 每次新扫生成新 UUID；同一记录重试沿用已保存的 payload，不改写。
        assertTrue(a.id != b.id)
        val payload = JSONObject(a.payload)
        assertEquals(a.id, payload.getString("id"))
        assertEquals("000123", payload.getString("barcode"))
        assertEquals(300000, payload.getLong("weightGrams"))
        assertEquals(2, payload.getInt("catalogVersion"))
        assertEquals("catalog", payload.getString("weightSource"))
    }

    @Test fun duplicateIsPerPlanAndHeldRawRecordDoesNotBlockRescan() {
        val pendingValid = ScanFact("F-1", "P1", "000123", "{}", state = "pending", kind = "valid")
        val held = ScanFact("F-2", "P1", "000999", "{}", state = "held", kind = "unknown")
        assertTrue(ScanRules.isDuplicateInPlan(listOf(pendingValid), "000123"))
        assertFalse(ScanRules.isDuplicateInPlan(listOf(held), "000999"))
        assertFalse(ScanRules.isDuplicateInPlan(listOf(pendingValid), "000124"))
    }

    @Test fun onlyLocalValidCountsAsLocalProgressAndOnlySyncedIsServerEffective() {
        val localValid = ScanFact("F-1", "P1", "A", "{}", state = "pending", kind = "valid")
        val unmapped = ScanFact("F-2", "P1", "B", "{}", state = "pending", kind = "unmapped")
        val conflict = ScanFact("F-3", "P1", "C", "{}", state = "conflict", kind = "valid")
        val synced = ScanFact("F-4", "P1", "D", "{}", state = "synced", kind = "valid")
        val review = ScanFact("F-5", "P1", "E", "{}", state = "review", kind = "valid")
        assertTrue(ScanRules.countsAsLocalValid(localValid))
        assertFalse(ScanRules.countsAsLocalValid(unmapped))
        assertFalse(ScanRules.countsAsLocalValid(conflict))
        assertTrue(ScanRules.countsAsServerEffective(synced))
        assertFalse(ScanRules.countsAsServerEffective(localValid))
        assertFalse(ScanRules.countsAsServerEffective(review))
        assertEquals(2, ScanRules.countValidLocal(listOf(localValid, unmapped, conflict, synced, review)))
    }
}
