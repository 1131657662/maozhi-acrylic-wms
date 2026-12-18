package cn.maozhi.wms.pda

import cn.maozhi.wms.pda.scan.FactContexts
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** t13：待核对事实（未映射/错商品/原行失效/未选行）只要已选原行，scan 上下文必须带原行与原始规格。 */
class FactContextsTest {
    private fun payload(): JSONObject = JSONObject().put("id", "F-1").put("scannedAt", "2026-12-18T02:00:00.000Z")

    @Test fun contextKeepsOriginalLineAndSourceSpec() {
        val json = JSONObject(FactContexts.build(payload(), "LINE-ORIGINAL", "规格A"))
        assertEquals("LINE-ORIGINAL", json.getString("outboundLineId"))
        assertEquals("规格A", json.getString("sourceSpec"))
        assertEquals("2026-12-18T02:00:00.000Z", json.getString("resolvedAt"))
    }

    @Test fun nullSourceSpecIsExplicitNull() {
        val json = JSONObject(FactContexts.build(payload(), "LINE-ORIGINAL", null))
        assertEquals("LINE-ORIGINAL", json.getString("outboundLineId"))
        assertTrue(json.isNull("sourceSpec"))
    }

    @Test fun retryWithSameInputsYieldsIdenticalContext() {
        val first = FactContexts.build(payload(), "LINE-ORIGINAL", "规格A")
        val second = FactContexts.build(payload(), "LINE-ORIGINAL", "规格A")
        assertEquals(first, second)
    }
}
