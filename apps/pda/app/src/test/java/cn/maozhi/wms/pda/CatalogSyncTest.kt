package cn.maozhi.wms.pda

import cn.maozhi.wms.pda.data.LocalCatalogEntry
import cn.maozhi.wms.pda.scan.CatalogHash
import cn.maozhi.wms.pda.scan.CatalogSync
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** P24 货主当前目录 manifest/entries 解析：entriesSha256 校验、映射字段、旧接口兼容。 */
class CatalogSyncTest {
    private fun entry(barcode: String, spec: String? = "规格A", weight: Long = 300000): LocalCatalogEntry =
        LocalCatalogEntry(2, barcode, spec, weight, null, productId = "00000000-0000-0000-0000-000000000001",
            productCode = "SKU-003", productExternalCode = "EXT-003", productName = "品名", productModel = "型号", mappingStatus = "mapped")

    private fun manifest(contentSha: String, entriesSha: String?, owner: String? = "OWN-1"): JSONObject =
        JSONObject().put("versionId", 2).put("entryCount", 1).put("contentSha256", contentSha)
            .put("hashVersion", "json-entries-v1").put("ownerCode", owner ?: JSONObject.NULL)
            .put("publishKind", "scan_ready").put("publishedAt", "2026-12-18T01:00:00.000Z")
            .put("mappedCount", 1).put("unmappedCount", 0)
            .apply { if (entriesSha != null) put("entriesSha256", entriesSha) }

    @Test fun entriesDigestUsesEntriesSha256NotNullSemanticContentSha() {
        val items = listOf(entry("000123"))
        val entriesSha = CatalogHash.entries(items)
        val semantic = "a".repeat(64)
        val m = manifest(semantic, entriesSha)
        val info = CatalogSync.parseManifest(m, "OWN-1", items, "2026-12-18T02:00:00.000Z")
        assertEquals(entriesSha, info.entriesSha256)
        assertEquals(semantic, info.contentSha256)
        assertEquals("OWN-1", info.ownerCode)
        assertEquals("scan_ready", info.publishKind)
        assertEquals(1, info.mappedCount)
        assertEquals(0, info.unmappedCount)
    }

    @Test fun semanticContentShaCannotBeUsedToVerifyEntriesWhenEntriesShaExists() {
        val items = listOf(entry("000123"))
        val m = manifest(CatalogHash.entries(items), "b".repeat(64))
        assertTrue(runCatching { CatalogSync.parseManifest(m, "OWN-1", items, "2026-12-18T02:00:00.000Z") }.isFailure)
    }

    @Test fun legacyManifestWithoutEntriesShaFallsBackToContentSha() {
        val items = listOf(LocalCatalogEntry(1, "LEGACY-1", "旧规格", 300000, null))
        val digest = CatalogHash.entries(items)
        val m = JSONObject().put("versionId", 1).put("entryCount", 1).put("contentSha256", digest)
            .put("hashVersion", "json-entries-v1")
        val info = CatalogSync.parseManifest(m, null, items, "2026-12-18T02:00:00.000Z")
        assertEquals("", info.ownerCode)
        assertEquals(digest, info.entriesSha256)
    }

    @Test fun unsupportedHashVersionIsRejected() {
        val items = listOf(entry("000123"))
        val m = manifest("a".repeat(64), CatalogHash.entries(items)).put("hashVersion", "json-entries-v9")
        assertTrue(runCatching { CatalogSync.parseManifest(m, "OWN-1", items, "2026-12-18T02:00:00.000Z") }.isFailure)
    }

    @Test fun parseEntryKeepsMappingAndProductSnapshots() {
        val row = JSONObject().put("barcode", "000123").put("sourceSpec", "规格A").put("weightGrams", 302500)
            .put("catalogVersion", 2).put("mappingStatus", "mapped").put("productId", "00000000-0000-0000-0000-000000000001")
            .put("productCode", "SKU-003").put("productExternalCode", "EXT-003")
            .put("productName", "品名").put("productModel", "型号")
        val e = CatalogSync.parseEntry(row, 2)
        assertEquals("000123", e.barcode)
        assertEquals("SKU-003", e.productCode)
        assertEquals("EXT-003", e.productExternalCode)
        assertEquals("mapped", e.mappingStatus)
        assertEquals(302500, e.weightGrams)
    }

    @Test fun parseEntryRejectsInvalidWeightAndVersion() {
        val badWeight = JSONObject().put("barcode", "000123").put("weightGrams", 302501).put("catalogVersion", 2)
        assertTrue(runCatching { CatalogSync.parseEntry(badWeight, 2) }.isFailure)
        val badVersion = JSONObject().put("barcode", "000123").put("weightGrams", 302500).put("catalogVersion", 1)
        assertTrue(runCatching { CatalogSync.parseEntry(badVersion, 2) }.isFailure)
    }

    @Test fun unmappedEntryWithoutProductCodeIsNotMapped() {
        val row = JSONObject().put("barcode", "000123").put("weightGrams", 302500).put("catalogVersion", 2)
            .put("mappingStatus", "unmapped")
        val e = CatalogSync.parseEntry(row, 2)
        val catalog = cn.maozhi.wms.pda.data.LocalCatalogVersion(2, 1, "sha", true, ownerCode = "OWN-1")
        assertEquals(null, cn.maozhi.wms.pda.scan.ScanRules.mappedProduct(e, catalog))
    }
}
