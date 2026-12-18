package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.LocalCatalogEntry
import cn.maozhi.wms.pda.data.LocalCatalogVersion
import org.json.JSONObject

data class CatalogSyncManifest(
    val version: Int,
    val entryCount: Int,
    val contentSha256: String,
    val entriesSha256: String,
    val ownerCode: String,
    val publishKind: String,
    val publishedAt: String?,
    val mappedCount: Int,
    val unmappedCount: Int,
)

/**
 * P24 设备目录同步解析（纯逻辑，JVM 可测）：
 * - `contentSha256` 是目录语义摘要（覆盖货主/商品归属等），用于版本一致性；
 * - `entriesSha256` 是条目完整性摘要（json-entries-v1：按条码排序的 [barcode,sourceSpec,weightGrams]），设备据此校验；
 * - 旧接口无 `entriesSha256` 时回退 `contentSha256`（旧全局目录兼容）；
 * - 同步时间以本机收到响应的时刻记录（不依赖设备时钟与服务器时间）。
 */
object CatalogSync {
    const val HASH_VERSION = "json-entries-v1"

    fun entriesDigest(manifest: JSONObject): String =
        manifest.optString("entriesSha256").ifBlank { manifest.getString("contentSha256") }

    fun parseManifest(manifest: JSONObject, requestedOwner: String?, items: List<LocalCatalogEntry>, syncedAt: String): CatalogSyncManifest {
        require(manifest.getString("hashVersion") == HASH_VERSION) { "目录校验协议不支持" }
        val version = manifest.getInt("versionId")
        val contentSha = manifest.getString("contentSha256")
        val entriesSha = entriesDigest(manifest)
        require(CatalogHash.entries(items) == entriesSha) { "目录校验失败，原版本仍可扫码" }
        val owner = manifest.optString("ownerCode").takeIf { it.isNotBlank() && it != "null" }
            ?: requestedOwner?.takeIf { it.isNotBlank() } ?: ""
        val publishKind = manifest.optString("publishKind").takeIf { it.isNotBlank() && it != "null" }
            ?: manifest.optString("publishStatus").takeIf { it.isNotBlank() } ?: ""
        val publishedAt = manifest.optString("publishedAt").takeIf { it.isNotBlank() && it != "null" }
        val probe = LocalCatalogVersion(version, items.size, contentSha, true, owner, publishKind, publishedAt, syncedAt)
        val computedMapped = items.count { ScanRules.mappedProduct(it, probe) != null }
        return CatalogSyncManifest(
            version = version,
            entryCount = items.size,
            contentSha256 = contentSha,
            entriesSha256 = entriesSha,
            ownerCode = owner,
            publishKind = publishKind,
            publishedAt = publishedAt,
            mappedCount = manifest.optInt("mappedCount", computedMapped),
            unmappedCount = manifest.optInt("unmappedCount", items.size - computedMapped),
        )
    }

    fun parseEntry(row: JSONObject, version: Int): LocalCatalogEntry {
        val weight = row.optLong("weightGrams", 0)
        require(row.getInt("catalogVersion") == version && weight > 0 && weight % 100 == 0L) { "目录条目无效" }
        val productCode = row.optString("productCode").takeIf { it.isNotBlank() && it != "null" }
        val externalCode = row.optString("productExternalCode").takeIf { it.isNotBlank() && it != "null" }
        val productId = row.optString("productId").takeIf { it.isNotBlank() && it != "null" }
        val mappingStatus = row.optString("mappingStatus").takeIf { it.isNotBlank() && it != "null" } ?: ""
        return LocalCatalogEntry(
            version = version,
            barcode = row.getString("barcode"),
            sourceSpec = if (row.isNull("sourceSpec")) null else row.getString("sourceSpec"),
            weightGrams = weight,
            legacyProduct = row.optString("legacyProduct").takeIf { it.isNotBlank() && it != "null" },
            productId = productId,
            productCode = productCode,
            productExternalCode = externalCode,
            productName = row.optString("productName").takeIf { it.isNotBlank() && it != "null" },
            productModel = row.optString("productModel").takeIf { it.isNotBlank() && it != "null" },
            mappingStatus = mappingStatus,
        )
    }
}
