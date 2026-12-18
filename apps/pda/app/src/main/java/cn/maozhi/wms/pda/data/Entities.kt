package cn.maozhi.wms.pda.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * 本机扫码记录。`kind` 是录制时的本机判定（valid / unmapped / mismatch / unknown / no_line），
 * 不是成功项；只有服务端回执确认有效才是有效发货结果（由 Web 确认实发）。
 * 判重按本单（planId + barcode），不再按全局条码判重；同一包可出现在同车不同收货方各自的计划中。
 * `lineId` 为录制时操作者选中的原计划行（未知码/未选行时为空）；`catalogVersion` 为录制时的目录版本。
 */
@Entity(tableName = "facts", indices = [Index(value = ["planId", "barcode"]), Index("planId")])
data class ScanFact(
    @PrimaryKey val id: String,
    val planId: String,
    val barcode: String,
    val payload: String,
    val state: String = "pending",
    val error: String = "",
    val kind: String = "valid",
    val lineId: String? = null,
    val catalogVersion: Int = 0,
)

@Entity(tableName = "plans")
data class CachedPlan(@PrimaryKey val id: String, val json: String)

/** 旧全局目录兼容表（旧本地数据/旧流程查询）；新作业校验不使用。 */
@Entity(tableName = "catalog")
data class CatalogItem(
    @PrimaryKey val barcode: String,
    val productCode: String,
    val weightGrams: Long,
    val catalogVersion: Int,
)

@Entity(tableName = "submissions")
data class PendingSubmission(@PrimaryKey val planId: String, val key: String, val payload: String)
