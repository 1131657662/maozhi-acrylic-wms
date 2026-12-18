package cn.maozhi.wms.pda.data

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * P24：本地库 2 → 3。
 * - 目录版本/条目增加货主、发布态、发布时间、同步时间与商品映射快照（旧行为空/默认值，旧全局目录只读兼容）；
 * - 新增按货主的当前目录 head、订单同步时间、临时换规格暂记表；
 * - 扫码记录增加本机判定、原计划行、原目录版本；判重由全局条码改为本单（planId+barcode）。
 * 旧记录/旧目录条目/旧上下文不改写、不删除。
 */
object CatalogMigrationV3 : Migration(2, 3) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE catalog_versions_local ADD COLUMN ownerCode TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE catalog_versions_local ADD COLUMN publishKind TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE catalog_versions_local ADD COLUMN publishedAt TEXT")
        db.execSQL("ALTER TABLE catalog_versions_local ADD COLUMN syncedAt TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE catalog_versions_local ADD COLUMN mappedCount INTEGER NOT NULL DEFAULT 0")
        db.execSQL("ALTER TABLE catalog_versions_local ADD COLUMN unmappedCount INTEGER NOT NULL DEFAULT 0")

        db.execSQL("ALTER TABLE catalog_entries_local ADD COLUMN productId TEXT")
        db.execSQL("ALTER TABLE catalog_entries_local ADD COLUMN productCode TEXT")
        db.execSQL("ALTER TABLE catalog_entries_local ADD COLUMN productExternalCode TEXT")
        db.execSQL("ALTER TABLE catalog_entries_local ADD COLUMN productName TEXT")
        db.execSQL("ALTER TABLE catalog_entries_local ADD COLUMN productModel TEXT")
        db.execSQL("ALTER TABLE catalog_entries_local ADD COLUMN mappingStatus TEXT NOT NULL DEFAULT ''")

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS catalog_owner_head_local (ownerCode TEXT NOT NULL, version INTEGER NOT NULL, " +
                "syncedAt TEXT NOT NULL, publishKind TEXT NOT NULL, publishedAt TEXT, entryCount INTEGER NOT NULL, " +
                "mappedCount INTEGER NOT NULL, unmappedCount INTEGER NOT NULL, sha TEXT NOT NULL, PRIMARY KEY(ownerCode))"
        )
        db.execSQL("CREATE TABLE IF NOT EXISTS sync_state_local (id INTEGER NOT NULL, plansSyncedAt TEXT NOT NULL, PRIMARY KEY(id))")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS pending_retarget_local (id TEXT NOT NULL, planId TEXT NOT NULL, barcode TEXT NOT NULL, " +
                "targetProductCode TEXT NOT NULL, targetProductName TEXT NOT NULL, lineId TEXT, catalogVersion INTEGER NOT NULL, weightGrams INTEGER NOT NULL, " +
                "payload TEXT NOT NULL, state TEXT NOT NULL, error TEXT NOT NULL, PRIMARY KEY(id))"
        )

        db.execSQL("ALTER TABLE facts ADD COLUMN kind TEXT NOT NULL DEFAULT 'valid'")
        db.execSQL("ALTER TABLE facts ADD COLUMN lineId TEXT")
        db.execSQL("ALTER TABLE facts ADD COLUMN catalogVersion INTEGER NOT NULL DEFAULT 0")
        db.execSQL("DROP INDEX IF EXISTS index_facts_barcode")
        // 判重按本单（应用层在本单已有非“待核对原文”记录时拒绝重复）；不用唯一索引，
        // 以便联网补到目录后可用同一完整码重新形成有效记录，原“待核对原文”记录仍保留。
        db.execSQL("CREATE INDEX IF NOT EXISTS index_facts_planId_barcode ON facts (planId, barcode)")
        db.execSQL("CREATE INDEX IF NOT EXISTS index_facts_planId ON facts (planId)")
    }
}
