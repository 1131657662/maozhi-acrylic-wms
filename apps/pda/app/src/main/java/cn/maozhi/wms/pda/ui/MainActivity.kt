package cn.maozhi.wms.pda.ui

import android.app.AlertDialog
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import cn.maozhi.wms.pda.auth.SessionStore
import cn.maozhi.wms.pda.auth.AuthText
import cn.maozhi.wms.pda.data.AppStore
import cn.maozhi.wms.pda.network.ApiClient
import cn.maozhi.wms.pda.network.ApiFailure
import cn.maozhi.wms.pda.scan.PlanRepository
import cn.maozhi.wms.pda.scan.ScanRepository
import cn.maozhi.wms.pda.scan.SubmissionRepository
import cn.maozhi.wms.pda.scan.SyncRepository
import cn.maozhi.wms.pda.scan.CatalogRepository
import cn.maozhi.wms.pda.scan.HandoffRepository
import cn.maozhi.wms.pda.scan.RetargetRepository
import cn.maozhi.wms.pda.scan.ScanText
import cn.maozhi.wms.pda.data.CatalogProductOption
import cn.maozhi.wms.pda.sync.SyncWorker
import android.widget.EditText
import android.widget.Spinner
import android.widget.ArrayAdapter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private val session by lazy { SessionStore(this) }
    private val dao by lazy { AppStore.get(this).dao() }
    private val api by lazy { ApiClient(session) }
    private lateinit var body: LinearLayout
    private lateinit var notice: TextView
    private var busy = false
    private var selectedLine: String? = null
    private var stopObservingExpiry: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (session.token().isEmpty()) showLogin() else perform {
            if (session.selectedPlan.isEmpty()) showPlans() else showScan()
            SyncWorker.schedule(this@MainActivity)
        }
    }
    override fun onStart() {
        super.onStart()
        stopObservingExpiry = session.observeExpiry { runOnUiThread { showLogin() } }
        if (session.needsReauthentication) showLogin()
    }
    override fun onStop() {
        stopObservingExpiry?.invoke(); stopObservingExpiry = null
        super.onStop()
    }
    private fun page(): LinearLayout {
        val root = Ui.column(this)
        root.setBackgroundColor(Ui.teal)
        notice = Ui.text(root, "本地演示环境 · 不连接真实作业", 14f)
        notice.setTextColor(android.graphics.Color.WHITE)
        notice.setPadding(Ui.dp(this, 18), Ui.dp(this, 10), Ui.dp(this, 18), Ui.dp(this, 10))
        val scroll = ScrollView(this)
        scroll.setBackgroundColor(android.graphics.Color.rgb(243, 246, 245))
        body = Ui.column(this)
        scroll.addView(body)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        return body
    }
    private fun perform(action: suspend () -> Unit): Boolean {
        if (busy) {
            if (::notice.isInitialized) notice.text = "正在处理，请等待后重试；输入未提交。"
            return false
        }
        busy = true
        lifecycleScope.launch {
            try { action() }
            catch (error: Exception) {
                if (error is ApiFailure && error.status == 401 && session.needsReauthentication) {
                    showLogin(); return@launch
                }
                if (!::notice.isInitialized) page()
                notice.text = when {
                    error is ApiFailure && error.code == "INVALID_CREDENTIALS" -> AuthText.invalidCredentials
                    error is ApiFailure && error.status == 429 -> AuthText.locked
                    error is IllegalArgumentException && !error.message.isNullOrBlank() -> error.message!!
                    else -> "操作未完成，扫码记录已保留。请检查网络后重试或联系管理员。"
                }
                notice.setTextColor(android.graphics.Color.rgb(168, 44, 44))
            } finally { busy = false }
        }
        return true
    }
    private fun showLogin() {
        LoginScreen.render(page(), session.endpoint) { credentials -> perform { login(credentials) } }
        if (session.needsReauthentication) notice.text = AuthText.expired
    }
    private suspend fun login(credentials: Credentials) {
        session.endpoint = credentials.endpoint
        val result = withContext(Dispatchers.IO) {
            api.post("/auth/login", JSONObject().put("username", credentials.username)
                .put("password", credentials.password).put("channel", "pda").toString()) as JSONObject
        }
        session.save(result.getString("token"))
        showPlans()
        refresh()
        showPlans()
        SyncWorker.schedule(this)
        if (result.optBoolean("passwordChangeRecommended")) notice.text = AuthText.legacyPassword
    }
    private suspend fun showPlans() {
        val plans = withContext(Dispatchers.IO) { dao.plans() }
        PlanScreen.render(page(), plans, PlanActions(
            open = { id -> session.selectedPlan = id; perform { showScan() } },
            refresh = { perform { refresh(); showPlans() } }, logout = { logout() },
        ))
    }
    private suspend fun refresh() = withContext(Dispatchers.IO) {
        PlanRepository(dao, api).refresh()
        val owners = PlanRepository(dao, api).owners()
        if (owners.isEmpty()) CatalogRepository(dao, api).refresh()
        else {
            var failure: Exception? = null
            for (owner in owners) {
                try {
                    CatalogRepository(dao, api).refresh(owner)
                } catch (error: Exception) {
                    if (error is kotlinx.coroutines.CancellationException) throw error
                    if (failure == null) failure = error
                }
            }
            failure?.let { throw it }
        }
        HandoffRepository(dao, api, session).exchange()
    }
    private suspend fun showScan() {
        val id = session.selectedPlan
        val planJson = withContext(Dispatchers.IO) { JSONObject(dao.plan(id)?.json ?: error("计划未缓存")) }
        val version = withContext(Dispatchers.IO) { cn.maozhi.wms.pda.scan.planCatalog(dao, planJson) }
        val orderSyncedAt = withContext(Dispatchers.IO) { dao.syncState()?.plansSyncedAt.orEmpty() }
        val head = withContext(Dispatchers.IO) {
            planJson.optString("ownerCode").takeIf { it.isNotBlank() }?.let { dao.ownerHead(it) }
        }
        val catalogSyncedAt = head?.syncedAt ?: version?.syncedAt.orEmpty()
        val facts = withContext(Dispatchers.IO) { dao.facts(id) }
        val retargets = withContext(Dispatchers.IO) { dao.retargets(id) }
        val model = Pair(planJson, facts)
        val parent = page()
        val publishKind = when (version?.publishKind) {
            "scan_ready" -> "商品扫码可用"
            "reference" -> "参考资料（未映射条码不作有效扫码项）"
            else -> "目录"
        }
        Ui.text(parent, "本机条码目录 ${version?.version?.let { "第 ${it} 版" } ?: "未下载"} · $publishKind · " +
            "已映射 ${version?.mappedCount ?: head?.mappedCount ?: 0} / 未映射 ${version?.unmappedCount ?: head?.unmappedCount ?: 0} · 可离线作业", 14f)
        ScanScreen.render(parent, model, selectedLine, ScanActions(
            scan = { barcode -> perform { scan(id, barcode) } },
            line = { selectedLine = it },
            recheck = { perform { withContext(Dispatchers.IO) {
                HandoffRepository(dao, api, session).recheck(); HandoffRepository(dao, api, session).exchange()
            }; showScan(); notice.text = "新交接清单已上报，请在网页端确认" } },
            refreshCatalog = { perform { withContext(Dispatchers.IO) {
                val owner = JSONObject(dao.plan(id)?.json ?: "{}").optString("ownerCode")
                if (owner.isNotBlank()) CatalogRepository(dao, api).refresh(owner) else CatalogRepository(dao, api).refresh()
                HandoffRepository(dao, api, session).exchange()
            }; showScan() } },
            sync = { perform { withContext(Dispatchers.IO) { HandoffRepository(dao, api, session).exchange(); SyncRepository(dao, api).sync(id) }; showScan() } },
            records = { perform { showRecords() } }, freeze = { freezeDialog(model.first) },
            home = { session.selectedPlan = ""; perform { showPlans() } },
            retarget = { loadRetargetDialog(id) },
        ), ScanExtra(
            orderSyncedAt = orderSyncedAt, catalogSyncedAt = catalogSyncedAt,
            publishKind = version?.publishKind.orEmpty(),
            mappedCount = version?.mappedCount ?: 0, unmappedCount = version?.unmappedCount ?: 0,
            retargets = retargets,
        ))
    }
    private suspend fun scan(id: String, barcode: String) {
        val message = withContext(Dispatchers.IO) { ScanRepository(dao, session).enqueue(id, barcode, selectedLine) }
        showScan()
        notice.text = "✓ $message"
        SyncWorker.schedule(this)
    }
    private suspend fun showRecords() {
        val facts = withContext(Dispatchers.IO) { dao.facts(session.selectedPlan) }
        val parent = page()
        Ui.title(parent, "本机扫码记录")
        Ui.text(parent, "本机已记待联网 ${facts.count { it.state == "pending" }} · 上传未完成 ${facts.count { it.state == "failed" }} · " +
            "已上传待核对 ${facts.count { it.state == "review" }} · 冲突保留 ${facts.count { it.state == "conflict" }} · 本机待核对原码 ${facts.count { it.state == "held" }}", 14f)
        Ui.text(parent, "上传结果不明时请联网查看已收到的记录，不能只看本机失败条数判断。网页端支持按原单批量确认交接。", 14f)
        if (facts.isEmpty()) Ui.text(parent, "暂无本机记录")
        facts.forEach { fact ->
            val card = Ui.card(parent)
            Ui.text(card, fact.barcode)
            val raw = JSONObject(fact.payload)
            val state = ScanScreen.factState(fact)
            val weight = raw.optLong("weightGrams", 0)
            val weightText = if (weight > 0) "${weight / 1000.0} kg · " else ""
            val kindText = if (fact.state == "synced" || fact.kind == "valid") "" else " · ${ScanScreen.factKind(fact.kind)}"
            Ui.text(card, "$state$kindText · $weightText" +
                (if (fact.catalogVersion > 0) "原目录 v${fact.catalogVersion}" else "本机无目录版本"), 15f)
            if (fact.error.isNotEmpty()) Ui.text(card, ScanText.display(fact.error), 14f)
        }
        Ui.button(parent, "返回连续扫码") { perform { showScan() } }
    }
    private fun loadRetargetDialog(id: String) {
        lifecycleScope.launch {
            val targets = withContext(Dispatchers.IO) {
                runCatching { RetargetRepository(dao, session).targets(id) }.getOrElse { emptyList() }
            }
            if (targets.isEmpty()) {
                if (::notice.isInitialized) notice.text = "本机当前货主目录没有可用目标商品；请先联网同步目录后再试。"
                return@launch
            }
            retargetDialog(id, targets)
        }
    }
    private fun targetLabel(option: CatalogProductOption): String {
        val name = listOf(option.productName.orEmpty().trim(), option.productModel.orEmpty().trim())
            .filter { it.isNotBlank() }.joinToString(" / ")
        val external = option.productExternalCode?.takeIf { !isInternalProductCode(it) }
        return when {
            name.isNotBlank() && !external.isNullOrBlank() -> "$name · $external"
            name.isNotBlank() -> name
            !external.isNullOrBlank() -> external
            isInternalProductCode(option.productCode) -> "目标商品"
            else -> option.productCode
        }
    }
    private fun retargetDialog(id: String, targets: List<CatalogProductOption>) {
        val code = EditText(this).apply { hint = "完整条码"; setSingleLine(true) }
        val spinner = Spinner(this).apply {
            contentDescription = "目标商品（改货通知）"
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, targets.map { targetLabel(it) })
            setSelection(0)
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Ui.dp(context, 20), Ui.dp(context, 8), Ui.dp(context, 20), 0)
        }
        Ui.text(box, "目标商品（来自改货通知）", 14f)
        box.addView(spinner)
        box.addView(code)
        AlertDialog.Builder(this).setTitle("临时换规格（待对应计划行）")
            .setMessage("只有本机完整码查出属于目标商品才会暂记；暂记不作为有效发货，回网由网页核对并关联本单正式新行。")
            .setView(box)
            .setNegativeButton("取消", null)
            .setPositiveButton("暂记") { _, _ ->
                val target = targets.getOrElse(spinner.selectedItemPosition) { targets.first() }
                perform {
                    val message = withContext(Dispatchers.IO) {
                        RetargetRepository(dao, session).enqueue(id, target.productCode, code.text.toString().trim(), selectedLine)
                    }
                    showScan(); notice.text = "✓ $message"
                }
            }.show()
    }
    private fun freezeDialog(plan: JSONObject) {
        AlertDialog.Builder(this).setTitle("结束扫码")
            .setMessage("计划 ${plan.getInt("plannedPackages")} 包 / ${ScanScreen.tonnes(plan.getLong("plannedWeightGrams"))} 吨\n" +
                "已上传 ${plan.getInt("actualPackages")} 包 / ${ScanScreen.tonnes(plan.getLong("actualWeightGrams"))} 吨\n" +
                "请先处理本机尚未上传的扫码记录；待核对与冲突记录会保留并在网页核对。结束扫码不扣库存，出库数量以网页填写并确认为准。")
            .setNegativeButton("继续扫码", null).setPositiveButton("结束扫码") { _, _ -> perform {
                withContext(Dispatchers.IO) { SubmissionRepository(dao, api).freeze(session.selectedPlan) }
                showScan(); notice.text = "已结束扫码，待网页确认出库数量。"
            } }.show()
    }
    private fun logout() {
        AlertDialog.Builder(this).setTitle("退出登录？").setMessage("扫码队列与本机记录保留。")
            .setNegativeButton("取消", null).setPositiveButton("退出") { _, _ -> perform {
                withContext(Dispatchers.IO) { runCatching { api.post("/auth/logout", "{}") } }
                session.clear(); showLogin()
            } }.show()
    }
}
