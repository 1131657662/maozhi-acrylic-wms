package cn.maozhi.wms.pda

import android.content.Context
import androidx.room.Room
import androidx.test.platform.app.InstrumentationRegistry
import cn.maozhi.wms.pda.auth.SessionStore
import cn.maozhi.wms.pda.data.*
import cn.maozhi.wms.pda.scan.CatalogHash
import cn.maozhi.wms.pda.scan.ScanRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import java.util.UUID

/**
 * P24 端侧验证（仅在模拟器/隔离调试包运行，不等于实体设备验收）：
 * Room 2→3 迁移保留旧数据；货主当前目录本地校验；本单判重；未映射/错商品/未知码/未选行按待核对保留。
 */
class P24OwnerCatalogTest {
    private val ctx: Context = InstrumentationRegistry.getInstrumentation().targetContext

    private fun legacyV2(name: String) {
        val db = ctx.openOrCreateDatabase(name, Context.MODE_PRIVATE, null)
        db.execSQL("CREATE TABLE IF NOT EXISTS facts (id TEXT NOT NULL, planId TEXT NOT NULL, barcode TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL, error TEXT NOT NULL, PRIMARY KEY(id))")
        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_facts_barcode ON facts (barcode)")
        db.execSQL("CREATE INDEX IF NOT EXISTS index_facts_planId ON facts (planId)")
        db.execSQL("CREATE TABLE IF NOT EXISTS plans (id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(id))")
        db.execSQL("CREATE TABLE IF NOT EXISTS catalog (barcode TEXT NOT NULL, productCode TEXT NOT NULL, weightGrams INTEGER NOT NULL, catalogVersion INTEGER NOT NULL, PRIMARY KEY(barcode))")
        db.execSQL("CREATE TABLE IF NOT EXISTS submissions (planId TEXT NOT NULL, key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(planId))")
        db.execSQL("CREATE TABLE IF NOT EXISTS catalog_versions_local (version INTEGER NOT NULL, entryCount INTEGER NOT NULL, sha TEXT NOT NULL, verified INTEGER NOT NULL, PRIMARY KEY(version))")
        db.execSQL("CREATE TABLE IF NOT EXISTS catalog_entries_local (version INTEGER NOT NULL, barcode TEXT NOT NULL, sourceSpec TEXT, weightGrams INTEGER NOT NULL, legacyProduct TEXT, PRIMARY KEY(version, barcode))")
        db.execSQL("CREATE TABLE IF NOT EXISTS catalog_head_local (id INTEGER NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(id))")
        db.execSQL("CREATE TABLE IF NOT EXISTS fact_context_local (factId TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(factId))")
        db.execSQL("CREATE TABLE IF NOT EXISTS handoff_local (id INTEGER NOT NULL, header TEXT NOT NULL, records TEXT NOT NULL, registered INTEGER NOT NULL, PRIMARY KEY(id))")
        db.execSQL("INSERT INTO catalog_versions_local(version,entryCount,sha,verified) VALUES(1,1,'legacy-sha',1)")
        db.execSQL("INSERT INTO catalog_entries_local(version,barcode,sourceSpec,weightGrams,legacyProduct) VALUES(1,'LEGACY-1','旧规格',300000,'ACR-032')")
        db.execSQL("INSERT INTO catalog_head_local(id,version) VALUES(1,1)")
        db.execSQL("INSERT INTO facts(id,planId,barcode,payload,state,error) VALUES('OLD-FACT','P-OLD','LEGACY-1','{\"id\":\"OLD-FACT\"}','synced','')")
        db.execSQL("INSERT INTO fact_context_local(factId,json) VALUES('OLD-FACT','{\"outboundLineId\":\"L-OLD\"}')")
        db.execSQL("INSERT INTO plans(id,json) VALUES('P-OLD','{}')")
        db.version = 2
        db.close()
    }

    private fun plan(owner: String): JSONObject = JSONObject().put("id", "P24-PLAN").put("status", "open").put("ownerCode", owner)
        .put("scanClosedAt", JSONObject.NULL).put("facts", JSONArray())
        .put("lines", JSONArray()
            .put(JSONObject().put("id", "L-003").put("productCode", "P-003").put("productName", "品名003").put("plannedPackages", 5).put("actualPackages", 0))
            .put(JSONObject().put("id", "L-566").put("productCode", "P-566").put("productName", "品名566").put("plannedPackages", 5).put("actualPackages", 0)))

    @Test fun migrateV2AndValidateOwnerCatalogLocally(): Unit = runBlocking(Dispatchers.IO) {
        val name = "p24-owner-${UUID.randomUUID()}.db"
        legacyV2(name)
        val db = Room.databaseBuilder(ctx, AppStore::class.java, name)
            .addMigrations(CatalogMigration, CatalogMigrationV3).build()
        val dao = db.dao()
        val old = dao.facts("P-OLD").single()
        check(old.payload == "{\"id\":\"OLD-FACT\"}" && old.kind == "valid" && old.lineId == null)
        check(dao.context("OLD-FACT")!!.json == "{\"outboundLineId\":\"L-OLD\"}")
        check(dao.currentCatalog()!!.version == 1 && dao.currentCatalog()!!.ownerCode == "")
        check(dao.versionEntry(1, "LEGACY-1")!!.legacyProduct == "ACR-032")

        val items = listOf(
            CatalogSyncInput.entry(2, "000123", "P-003", "mapped"),
            CatalogSyncInput.entry(2, "000999", null, "unmapped"),
            CatalogSyncInput.entry(2, "000566", "P-566", "mapped"),
            CatalogSyncInput.entry(2, "000777", "P-003", "mapped"),
        )
        val sha = CatalogHash.entries(items)
        dao.activateOwner(
            LocalCatalogVersion(2, items.size, sha, true, "OWN-1", "scan_ready", "2026-12-18T01:00:00.000Z", "2026-12-18T02:00:00.000Z", 3, 1),
            items,
            LocalOwnerCatalogHead("OWN-1", 2, "2026-12-18T02:00:00.000Z", "scan_ready", "2026-12-18T01:00:00.000Z", items.size, 3, 1, sha),
        )
        check(dao.ownerCatalog("OWN-1")!!.version == 2)
        check(dao.currentCatalog()!!.version == 1) // 旧全局 head 不被货主目录改写
        val plan = plan("OWN-1")
        dao.savePlan(CachedPlan("P24-PLAN", plan.toString()))
        val repo = ScanRepository(dao, SessionStore(ctx))
        repo.enqueue("P24-PLAN", "000123", "L-003")
        repo.enqueue("P24-PLAN", "000999", "L-003")
        repo.enqueue("P24-PLAN", "000566", "L-003")
        repo.enqueue("P24-PLAN", "UNKNOWN-1", "L-003")
        val rejected = runCatching { repo.enqueue("P24-PLAN", "000123", "L-003") }.exceptionOrNull()
        check(rejected is IllegalArgumentException && rejected.message!!.contains("本单"))
        val facts = dao.facts("P24-PLAN")
        check(facts.size == 4)
        val valid = facts.single { it.barcode == "000123" }
        check(valid.kind == "valid" && valid.state == "pending" && valid.lineId == "L-003" && valid.catalogVersion == 2)
        check(dao.context(valid.id)!!.json.contains("L-003"))
        val unmapped = facts.single { it.barcode == "000999" }
        // t13：未映射但已选原行：仍带原行上下文上传（服务端保存待核对并保留原行），不得因冲突省略 context。
        check(unmapped.kind == "unmapped" && unmapped.state == "pending" && unmapped.lineId == "L-003")
        check(dao.context(unmapped.id)!!.json.contains("\"outboundLineId\":\"L-003\""))
        val mismatch = facts.single { it.barcode == "000566" }
        check(mismatch.kind == "mismatch" && mismatch.state == "pending" && mismatch.lineId == "L-003")
        check(dao.context(mismatch.id)!!.json.contains("\"outboundLineId\":\"L-003\""))
        val unknown = facts.single { it.barcode == "UNKNOWN-1" }
        check(unknown.kind == "unknown" && unknown.state == "held" && unknown.catalogVersion == 0)
        check(dao.context(unknown.id) == null)
        check(!JSONObject(unknown.payload).has("weightGrams")) // 不伪造重量
        check(unknown.error.contains("本机待核对原码")) // 保留原因，明示未上传

        // t13：所选原行已不在本机缓存计划中：仍可构成事实并保留原行上下文（待核对），不丢弃。
        repo.enqueue("P24-PLAN", "000777", "GONE-LINE")
        val missing = dao.facts("P24-PLAN").single { it.lineId == "GONE-LINE" }
        check(missing.kind == "line_missing" && missing.state == "pending" && missing.barcode == "000777")
        check(dao.context(missing.id)!!.json.contains("\"outboundLineId\":\"GONE-LINE\""))

        // 多行未选行：保存为待核对（no_line），不自动任选一行。
        val noLinePlan = plan("OWN-1").put("id", "P24-NOLINE").put("lines", JSONArray()
            .put(JSONObject().put("id", "L-A").put("productCode", "P-003").put("plannedPackages", 5).put("actualPackages", 0))
            .put(JSONObject().put("id", "L-B").put("productCode", "P-003").put("plannedPackages", 5).put("actualPackages", 0)))
        dao.savePlan(CachedPlan("P24-NOLINE", noLinePlan.toString()))
        repo.enqueue("P24-NOLINE", "000123", null)
        val noLine = dao.facts("P24-NOLINE").single()
        check(noLine.kind == "no_line" && noLine.lineId == null && noLine.state == "pending")

        db.close(); ctx.deleteDatabase(name)
    }
}

/** 测试内构造本地目录条目（与 CatalogSync.parseEntry 的结果字段一致）。 */
object CatalogSyncInput {
    fun entry(version: Int, barcode: String, productCode: String?, status: String): LocalCatalogEntry =
        LocalCatalogEntry(version, barcode, "规格", 300000, null, productId = productCode?.let { "id-$it" },
            productCode = productCode, productExternalCode = null, productName = "品名", productModel = "型号", mappingStatus = status)
}
