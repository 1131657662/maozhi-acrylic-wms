package cn.maozhi.wms.pda.ui

import android.view.KeyEvent
import android.view.inputmethod.EditorInfo
import android.widget.LinearLayout
import android.graphics.Color
import android.content.res.ColorStateList
import cn.maozhi.wms.pda.data.LocalRetargetRecord
import cn.maozhi.wms.pda.data.ScanFact
import cn.maozhi.wms.pda.scan.ScanRules
import cn.maozhi.wms.pda.scan.ScanText
import cn.maozhi.wms.pda.scan.SyncTime
import org.json.JSONObject
import java.util.Locale
import android.widget.Spinner
import android.widget.ArrayAdapter
import android.widget.AdapterView
import android.view.View

data class ScanActions(
    val scan: (String) -> Boolean, val sync: () -> Unit, val records: () -> Unit,
    val freeze: () -> Unit, val home: () -> Unit,
    val line: (String?) -> Unit, val refreshCatalog: () -> Unit, val recheck: () -> Unit,
    val retarget: () -> Unit = {},
)
data class ScanExtra(
    val orderSyncedAt: String = "",
    val catalogSyncedAt: String = "",
    val publishKind: String = "",
    val mappedCount: Int = 0,
    val unmappedCount: Int = 0,
    val retargets: List<LocalRetargetRecord> = emptyList(),
)
object ScanScreen {
    fun render(
        parent: LinearLayout,
        model: Pair<JSONObject, List<ScanFact>>,
        selectedLine: String?,
        actions: ScanActions,
        extra: ScanExtra = ScanExtra(),
    ) {
        val (plan, facts) = model
        Ui.title(parent, plan.getString("orderNo"))
        Ui.text(parent, "扫码只做计数参考，出库数量以网页填写为准", 15f)
        Ui.text(parent, "${plan.getString("customerName")} · ${plan.getString("vehicleNo")}")
        Ui.text(parent, "上次订单同步：${SyncTime.format(extra.orderSyncedAt)} · 上次目录同步：${SyncTime.format(extra.catalogSyncedAt)}", 14f)
        Ui.text(parent, "本机结果只按已同步的计划与货主目录校验，均为“${ScanText.localRecorded}”；不代表服务器已确认。", 14f)
        val card = Ui.card(parent)
        card.backgroundTintList = ColorStateList.valueOf(Ui.teal)
        val remote = plan.getJSONArray("facts")
        val ids = (0 until remote.length()).map { remote.getJSONObject(it).getString("id") }.toSet()
        // 只有本机判定“有效”的待传记录计入本机进度；未映射/错商品/未知码/未选行只列待核对。
        val localValid = facts.count { it.id !in ids && ScanRules.countsAsLocalValid(it) }
        val count = plan.getInt("actualPackages") + localValid
        val pendingUpload = facts.count { it.state == "pending" || it.state == "failed" }
        val review = facts.count { it.state == "review" || it.state == "held" || it.state == "conflict" || (it.kind != "valid" && it.state != "synced") }
        val heldLocal = facts.count { it.state == "held" }
        Ui.title(card, "当前进度 $count / ${plan.getInt("plannedPackages")} 包").setTextColor(Color.WHITE)
        Ui.text(card, "已上传有效 ${plan.getInt("actualPackages")} 包 · 本机待联网 $pendingUpload 条 · 待核对 $review 条", 15f).setTextColor(Color.WHITE)
        Ui.text(card, "${tonnes(plan.getLong("actualWeightGrams"))} 吨已回传 · ${status(plan.getString("status"), !plan.isNull("scanClosedAt"))}", 14f).setTextColor(Color.WHITE)
        if (heldLocal > 0) {
            Ui.text(parent, "本机待核对原码 $heldLocal 条（未上传，不是服务器已确认；补充目录后可重新扫描，原码记录保留）", 14f)
        }
        val canScan = plan.getString("status") == "open" && plan.isNull("scanClosedAt")
        if (canScan) {
            lineSelector(parent, plan, selectedLine, actions.line)
            barcodeInput(parent, actions)
            Ui.button(parent, "临时换规格（指定目标商品）", actions.retarget)
        }
        if (extra.retargets.isNotEmpty()) {
            val box = Ui.card(parent)
            Ui.text(box, "待对应计划行（不作为有效发货，回网由网页核对关联正式新行）", 14f)
            extra.retargets.forEach { r ->
                Ui.text(box, "${r.barcode} → ${retargetLabel(r)} · ${retargetState(r.state)}", 15f)
                if (r.error.isNotBlank()) Ui.text(box, ScanText.display(r.error), 14f)
            }
        }
        Ui.button(parent, "上传扫码记录", actions.sync)
        Ui.button(parent, "联网更新条码目录（保留本单与记录）", actions.refreshCatalog)
        Ui.button(parent, "扫码记录", actions.records)
        Ui.button(parent, if (canScan) "结束扫码" else "已结束扫码", actions.freeze).isEnabled = canScan
        Ui.text(parent, "扫码记录用于核对，不会直接扣减库存。", 14f)
        Ui.button(parent, "重新清点交接（保留扫码记录）", actions.recheck)
        Ui.button(parent, "返回扫码计划", actions.home)
    }
    private fun barcodeInput(parent: LinearLayout, actions: ScanActions) {
        val input = Ui.input(parent, "扫码条码 / 扫码枪回车")
        input.imeOptions = EditorInfo.IME_ACTION_DONE
        val submit: () -> Unit = { actions.scan(input.text.toString().trim()); Unit }
        input.setOnEditorActionListener { _, actionId, event ->
            val accepted = actionId == EditorInfo.IME_ACTION_DONE ||
                (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_UP)
            if (accepted) submit()
            accepted
        }
        Ui.button(parent, "记录条码", submit)
        input.requestFocus()
    }
    private fun lineSelector(parent: LinearLayout, plan: JSONObject, selected: String?, choose: (String?) -> Unit) {
        val rows = plan.getJSONArray("lines")
        val lines = (0 until rows.length()).map { rows.getJSONObject(it) }
        Ui.text(parent, "本单商品行（有多行时请先选择；不会按条码自动换行）", 14f)
        if (lines.size == 1) {
            choose(lines.single().getString("id"))
            Ui.text(parent, productLabel(lines.single().optString("productName"), lines.single().getString("productCode")))
            return
        }
        val spinner = Spinner(parent.context)
        spinner.contentDescription = "本单商品行"
        // P2-1：显示「品名 · 历史编码」，内部 UUID 编码不上屏。
        val labels = listOf("请选择出库单商品") + lines.map {
            "${productLabel(it.optString("productName"), it.getString("productCode"))} · ${it.getInt("plannedPackages")} 包" +
                (if (it.has("contractNo") && !it.isNull("contractNo")) " · 合同 ${it.getString("contractNo")}" else "")
        }
        spinner.adapter = ArrayAdapter(parent.context, android.R.layout.simple_spinner_dropdown_item, labels)
        spinner.setSelection(lines.indexOfFirst { it.getString("id") == selected } + 1)
        spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(p: AdapterView<*>?) { choose(null) }
            override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) { choose(lines.getOrNull(pos - 1)?.getString("id")) }
        }
        parent.addView(spinner)
    }
    fun tonnes(grams: Long): String = String.format(Locale.ROOT, "%.4f", grams / 1000000.0)
    fun status(value: String, scanClosed: Boolean = false): String = when {
        value == "open" && scanClosed -> "已结束扫码，待网页确认出库数量"
        value == "open" -> "扫码中"
        value == "frozen" -> "已结束扫码，待网页确认出库数量"
        value == "confirmed" -> "已出库（只读）"
        else -> "状态未识别，停止新增扫码"
    }
    /** 本机记录状态的中文展示（不显示库值；待核对/冲突不当作有效）。 */
    fun factState(fact: ScanFact): String = when (fact.state) {
        "synced" -> "已收到（有效）"
        "review" -> "已上传·待核对"
        "conflict" -> ScanText.conflictRetained
        "held" -> ScanText.heldLocal
        "failed" -> "上传未完成，联网重试"
        "pending" -> ScanText.localRecorded
        else -> "状态未识别"
    }
    fun factKind(kind: String): String = when (kind) {
        "valid" -> "有效项"
        "unmapped" -> "未映射待核对"
        "mismatch" -> "错商品待核对"
        "unknown" -> "未知码待核对"
        "no_line" -> "未选行待核对"
        "line_missing" -> "原行失效待核对"
        else -> "待核对"
    }
    private fun retargetLabel(r: LocalRetargetRecord): String =
        if (r.targetProductName.isBlank() && isInternalProductCode(r.targetProductCode)) "目标商品"
        else productLabel(r.targetProductName, r.targetProductCode)
    private fun retargetState(state: String): String = when (state) {
        "sent" -> "已回传，待网页核对关联正式行"
        "assigned" -> "已关联正式行，待网页确认发货"
        "revoked" -> "网页已撤销关联"
        "failed" -> "回传未完成，联网重试"
        "conflict" -> "回传被拒绝，待核对"
        else -> ScanText.localRecorded
    }
}
