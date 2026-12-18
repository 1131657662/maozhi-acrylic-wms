package cn.maozhi.wms.pda.data

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * P24：本地目录版本按货主隔离。`ownerCode` 为空表示旧全局目录（只读兼容，不再用于新作业校验）。
 * `publishKind` 记录发布态（reference / scan_ready）；`syncedAt` 是本机完成同步的时间（UTC ISO）。
 */
@Entity(tableName = "catalog_versions_local")
data class LocalCatalogVersion(
    @PrimaryKey val version: Int,
    val entryCount: Int,
    val sha: String,
    val verified: Boolean,
    val ownerCode: String = "",
    val publishKind: String = "",
    val publishedAt: String? = null,
    val syncedAt: String = "",
    val mappedCount: Int = 0,
    val unmappedCount: Int = 0,
)

/**
 * 条目除条码/参考重量外，保存当时货主目录的商品归属快照。
 * `mappingStatus`：mapped（可作有效扫码项）/ unmapped / invalid / ambiguous（仅资料，不形成成功项）。
 * `legacyProduct` 仅旧全局目录使用，保留以兼容旧本地数据。
 */
@Entity(tableName = "catalog_entries_local", primaryKeys = ["version", "barcode"])
data class LocalCatalogEntry(
    val version: Int,
    val barcode: String,
    val sourceSpec: String?,
    val weightGrams: Long,
    val legacyProduct: String?,
    val productId: String? = null,
    val productCode: String? = null,
    val productExternalCode: String? = null,
    val productName: String? = null,
    val productModel: String? = null,
    val mappingStatus: String = "",
)

/** 每个货主当前使用的目录版本与本机同步时间。 */
@Entity(tableName = "catalog_owner_head_local")
data class LocalOwnerCatalogHead(
    @PrimaryKey val ownerCode: String,
    val version: Int,
    val syncedAt: String,
    val publishKind: String = "",
    val publishedAt: String? = null,
    val entryCount: Int = 0,
    val mappedCount: Int = 0,
    val unmappedCount: Int = 0,
    val sha: String = "",
)

/** 最近一次订单清单同步时间（本机）：离线页面据此显示“上次订单同步”。 */
@Entity(tableName = "sync_state_local")
data class LocalSyncState(
    @PrimaryKey val id: Int = 1,
    val plansSyncedAt: String = "",
)

/** 本机当前货主目录里可选的目标商品（临时换规格只从已映射商品中指定，不凭空输入）。 */
data class CatalogProductOption(
    val productCode: String,
    val productName: String? = null,
    val productModel: String? = null,
    val productExternalCode: String? = null,
)

@Entity(tableName = "catalog_head_local")
data class LocalCatalogHead(@PrimaryKey val id: Int = 1, val version: Int)

@Entity(tableName = "fact_context_local")
data class LocalFactContext(@PrimaryKey val factId: String, val json: String)

@Entity(tableName = "handoff_local")
data class LocalHandoff(@PrimaryKey val id: Int = 1, val header: String, val records: String, val registered: Boolean)

/** 临时换规格 / 待对应计划行的本机暂记：不改写原单，也不形成有效发货。 */
@Entity(tableName = "pending_retarget_local")
data class LocalRetargetRecord(
    @PrimaryKey val id: String,
    val planId: String,
    val barcode: String,
    val targetProductCode: String,
    val targetProductName: String = "",
    val lineId: String? = null,
    val catalogVersion: Int = 0,
    val weightGrams: Long = 0,
    val payload: String,
    val state: String = "pending",
    val error: String = "",
)
