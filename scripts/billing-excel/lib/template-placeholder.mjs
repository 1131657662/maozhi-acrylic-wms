import { SCHEMA_VERSION, TEMPLATE_KEY, TEMPLATE_VERSION } from './constants.mjs';

const NOTE = '模板占位，不是业务数据';
const PRICE0 = '0.000000';
const RAW0 = '0.0000000000';

export function placeholderInvoice() {
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: {
      invoiceNo: '{{INVOICE_NO}}', versionLabel: '{{VERSION_LABEL}}', versionKind: 'original', originalInvoiceNo: null, correctionReason: null,
      ownerName: '{{OWNER_NAME}}', currency: 'CNY', periodFrom: '{{PERIOD_FROM}}', periodTo: '{{PERIOD_TO}}', issuedDate: 'YYYY-MM-DD',
      roundingDigits: 2, storageAlgorithm: 'tonne_day', templateKey: TEMPLATE_KEY, templateVersion: TEMPLATE_VERSION,
    },
    groups: [{
      month: '{{PERIOD_FROM}}', warehouseName: '{{WAREHOUSE_NAME}}', storageMode: 'ton_day',
      storage: { rows: [{
        productName: '{{PRODUCT_NAME}}', date: 'YYYY-MM-DD', documentNo: '{{DOCUMENT_NO}}', summary: '模板占位：Q=E+N，由冻结输入填充',
        endingTonnes: '0.0000', decreaseTonnes: '0.0000', chargeableTonnes: '0.0000', unitPrice: PRICE0, rawAmount: RAW0, amount: '0.00', note: NOTE,
      }], rawSubtotal: RAW0, subtotal: '0.00' },
      modelStorage: { rows: [{ modelName: '{{MODEL_NAME}}', date: 'YYYY-MM-DD', tonnes: '0.0000', unitPrice: PRICE0, amount: '0.00', note: NOTE }], subtotal: '0.00' },
      storagePackage: { rows: [
        { agreementLabel: '{{AGREEMENT_LABEL}}', mode: 'fixed_monthly', basis: '模板占位：约定月租', quantity: null, unit: null, unitPrice: null, amount: '0.00', note: NOTE },
        { agreementLabel: '{{AGREEMENT_LABEL_2}}', mode: 'area_unit_price', basis: '模板占位：面积×月单价（固定项取2位）', quantity: '0.0000', unit: '{{AREA_UNIT}}', unitPrice: PRICE0, amount: '0.00', note: NOTE },
      ], subtotal: '0.00' },
      handling: { rows: [{ modelName: null, productName: '{{PRODUCT_NAME}}', date: 'YYYY-MM-DD', documentNo: '{{DOCUMENT_NO}}', itemName: '{{HANDLING_ITEM}}', direction: 'inbound', tonnes: '0.0000', unitPrice: PRICE0, rawAmount: RAW0, amount: '0.00', note: NOTE }], rawSubtotal: RAW0, subtotal: '0.00' },
      surcharge: { rows: [
        { name: '{{SURCHARGE_QTY_NAME}}', mode: 'quantity_price', date: 'YYYY-MM-DD', basis: '模板占位：数量×单价（可负调整）', quantity: '0.0000', unit: '{{UNIT}}', unitPrice: PRICE0, rawAmount: RAW0, amount: '0.00', note: NOTE },
        { name: '{{SURCHARGE_DIRECT_NAME}}', mode: 'direct_amount', date: 'YYYY-MM-DD', basis: '模板占位：直接应收（含负向调整）', quantity: null, unit: null, unitPrice: null, rawAmount: RAW0, amount: '0.00', note: NOTE },
      ], rawSubtotal: RAW0, subtotal: '0.00' },
      containerFee: { rows: [
        { normalizedContainerNo: 'DEMO-CN-LARGE', containerType: 'large', businessDate: 'YYYY-MM-DD', quantity: '1.0000', unitPrice: PRICE0, amount: '0.00', chargeWarehouseName: '{{WAREHOUSE_NAME}}', participatingWarehouseNames: ['{{WAREHOUSE_NAME}}', '{{OTHER_WAREHOUSE}}'], note: '模板占位：大柜展示行，不是默认柜型' },
        { normalizedContainerNo: 'DEMO-CN-SMALL', containerType: 'small', businessDate: 'YYYY-MM-DD', quantity: '1.0000', unitPrice: PRICE0, amount: '0.00', chargeWarehouseName: '{{WAREHOUSE_NAME}}', participatingWarehouseNames: ['{{WAREHOUSE_NAME}}'], note: '模板占位：小柜展示行，不是业务数据' },
      ], subtotal: '0.00' },
    }],
    invoiceTotals: { storageSubtotal: '0.00', storagePackageSubtotal: '0.00', handlingSubtotal: '0.00', surchargeSubtotal: '0.00', containerFeeSubtotal: '0.00', preRoundingTotal: '0.00', finalReceivable: '0.00', roundingDifference: '0.00', rawTotal: RAW0 },
  };
}
