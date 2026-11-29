package cn.maozhi.wms.pda.ui

// P2-1：商品身份是内部 UUID（新建商品的 master_products.code = product_id），PDA 界面不展示；
// 历史人工编码（如 ACR-032）仍作为辅助信息保留。规则与 @wms/contracts/product-code 保持一致。
private val INTERNAL_PRODUCT_CODE =
    Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOption.IGNORE_CASE)

fun isInternalProductCode(code: String?): Boolean = !code.isNullOrBlank() && INTERNAL_PRODUCT_CODE.matches(code)

fun productLabel(name: String?, code: String?): String {
    val label = name?.trim().orEmpty()
    return if (code.isNullOrBlank() || isInternalProductCode(code)) label else "$label · $code"
}
