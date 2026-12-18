package cn.maozhi.wms.pda.scan

import cn.maozhi.wms.pda.data.*
import cn.maozhi.wms.pda.network.ApiClient
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.security.MessageDigest
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

object CatalogHash {
    fun sha(text: String): String = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
    /**
     * 设备条目完整性摘要（json-entries-v1）：只覆盖条码、规格、参考重量，按条码排序；
     * 与服务端 manifest 的 entriesSha256 算法一致。P24 语义摘要 contentSha256（含货主/商品归属等）不由此计算。
     */
    fun entries(items: List<LocalCatalogEntry>): String {
        val rows = JSONArray()
        items.sortedBy { it.barcode }.forEach { rows.put(JSONArray().put(it.barcode).put(it.sourceSpec ?: JSONObject.NULL).put(it.weightGrams)) }
        // Android JSON escapes slash; the server's JSON.stringify does not.
        return sha(rows.toString().replace("\\/", "/"))
    }
}

class CatalogRepository(private val dao: ScanDao, private val api: ApiClient) {
    /**
     * 同步目录。
     * @param ownerCode 为某货主同步其当前发布目录（P24 设备当前目录）；为空时走旧全局目录只读入口（旧设备/旧流程兼容）。
     * @return 同步到的目录版本号。
     */
    suspend fun refresh(ownerCode: String? = null): Int = mutex.withLock {
        val owner = ownerCode?.takeIf { it.isNotBlank() }
        val path = if (owner != null) "/scan/catalog/manifest?ownerCode=${URLEncoder.encode(owner, "UTF-8")}" else "/scan/catalog/manifest"
        val manifest = api.get(path) as JSONObject
        require(manifest.getString("hashVersion") == CatalogSync.HASH_VERSION) { "目录校验协议不支持" }
        val version = manifest.getInt("versionId")
        val items = download(version, manifest)
        require(items.size == manifest.getInt("entryCount") && items.map { it.barcode }.toSet().size == items.size) { "目录条数不完整或重复" }
        val syncedAt = SyncTime.now()
        val info = CatalogSync.parseManifest(manifest, owner, items, syncedAt)
        val localVersion = LocalCatalogVersion(
            version = info.version,
            entryCount = info.entryCount,
            sha = info.contentSha256,
            verified = true,
            ownerCode = info.ownerCode,
            publishKind = info.publishKind,
            publishedAt = info.publishedAt,
            syncedAt = syncedAt,
            mappedCount = info.mappedCount,
            unmappedCount = info.unmappedCount,
        )
        if (info.ownerCode.isBlank()) {
            // 旧全局目录只读入口：保持旧行为，只更新 legacy head（不用于新作业写路径）。
            dao.activate(localVersion, items)
        } else {
            dao.activateOwner(
                localVersion,
                items,
                LocalOwnerCatalogHead(
                    ownerCode = info.ownerCode,
                    version = info.version,
                    syncedAt = syncedAt,
                    publishKind = info.publishKind,
                    publishedAt = info.publishedAt,
                    entryCount = info.entryCount,
                    mappedCount = info.mappedCount,
                    unmappedCount = info.unmappedCount,
                    sha = info.contentSha256,
                ),
            )
        }
        info.version
    }

    private fun download(version: Int, manifest: JSONObject): List<LocalCatalogEntry> {
        val items = mutableListOf<LocalCatalogEntry>(); var after = ""
        do {
            val page = api.get("/scan/catalog/versions/$version/entries?limit=1000&afterBarcode=${URLEncoder.encode(after, "UTF-8")}") as JSONObject
            require(page.getInt("versionId") == version && page.getString("contentSha256") == manifest.getString("contentSha256") &&
                page.getInt("entryCount") == manifest.getInt("entryCount")) { "目录分页版本不一致" }
            val pageEntriesSha = page.optString("entriesSha256")
            require(pageEntriesSha.isBlank() || pageEntriesSha == CatalogSync.entriesDigest(manifest)) { "目录分页摘要不一致" }
            val manifestOwner = manifest.optString("ownerCode").takeIf { it.isNotBlank() && it != "null" } ?: ""
            val pageOwner = page.optString("ownerCode").takeIf { it.isNotBlank() && it != "null" }
            require(pageOwner == null || pageOwner == manifestOwner) { "目录分页货主不一致" }
            val rows = page.getJSONArray("items")
            for (i in 0 until rows.length()) items.add(CatalogSync.parseEntry(rows.getJSONObject(i), version))
            val next = if (page.isNull("nextBarcode")) null else page.getString("nextBarcode")
            require(next == null || next > after) { "目录分页游标没有前进" }
            require(items.size <= manifest.getInt("entryCount")) { "目录超过声明条数" }
            after = next ?: ""
        } while (after.isNotEmpty())
        return items
    }
    companion object { private val mutex = Mutex() }
}

/** 当前计划对应的本机目录：按计划货主取货主当前目录；旧缓存计划无货主时回退旧全局目录（只读兼容）。 */
suspend fun planCatalog(dao: ScanDao, plan: JSONObject): LocalCatalogVersion? {
    val owner = plan.optString("ownerCode")
    return if (owner.isNotBlank()) dao.ownerCatalog(owner) else dao.currentCatalog()
}
