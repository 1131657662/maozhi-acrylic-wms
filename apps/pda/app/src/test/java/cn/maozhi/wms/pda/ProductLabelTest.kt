package cn.maozhi.wms.pda

import cn.maozhi.wms.pda.ui.isInternalProductCode
import cn.maozhi.wms.pda.ui.productLabel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProductLabelTest {
    private val uuid = "7ddad035-eb83-11f1-9f86-00155d547359"

    @Test fun hidesInternalUuidCode() {
        assertTrue(isInternalProductCode(uuid))
        assertEquals("腈纶短纤", productLabel("腈纶短纤", uuid))
        assertEquals("腈纶短纤", productLabel("腈纶短纤", uuid.uppercase()))
    }

    @Test fun keepsHistoricalCode() {
        assertFalse(isInternalProductCode("ACR-032"))
        assertEquals("腈纶历史 · ACR-032", productLabel("腈纶历史", "ACR-032"))
    }

    @Test fun handlesMissingCode() {
        assertEquals("腈纶短纤", productLabel("腈纶短纤", null))
        assertEquals("腈纶短纤", productLabel("腈纶短纤", ""))
        assertFalse(isInternalProductCode(null))
    }
}
