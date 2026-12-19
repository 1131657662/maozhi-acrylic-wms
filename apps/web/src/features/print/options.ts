import type {
  PrintJobStatus,
  PrintOptions,
  PrintTemplate,
  PrintTemplateCapabilities,
} from '@wms/contracts';
import { printCopy } from './copy';

export interface PanelOptionState {
  showOwnerName: boolean;
  showConsigneeName: boolean;
  copies: number;
}

export interface PrintOptionSupport {
  showOwnerName: boolean;
  showConsigneeName: boolean;
}

/** 入口定义里与显示选项有关的最小信息。 */
export interface PrintButtonOptionInfo {
  targetType: string;
}

function domainOf(button: PrintButtonOptionInfo | undefined): 'document' | 'report' | 'statement' {
  if (button?.targetType === 'report') return 'report';
  if (button?.targetType === 'statement') return 'statement';
  return 'document';
}

export function defaultOptionState(defaultCopies = 1): PanelOptionState {
  return { showOwnerName: true, showConsigneeName: true, copies: defaultCopies };
}

/** 入库入口只有「显示货主名称」；其他单据入口按模板能力提供两项。 */
export function optionSupport(
  button: PrintButtonOptionInfo | undefined,
  templates: readonly PrintTemplate[],
): PrintOptionSupport {
  if (!button || domainOf(button) !== 'document') return { showOwnerName: false, showConsigneeName: false };
  const showOwnerName = templates.some((template) => template.capabilities.showOwnerName);
  const showConsigneeName =
    button.targetType === 'inbound' ? false : templates.some((template) => template.capabilities.showConsigneeName);
  return { showOwnerName, showConsigneeName };
}

/** 模板实际支持的选项（入库入口不提供收货方名称）。 */
export function templateSupport(button: PrintButtonOptionInfo, template: PrintTemplate): PrintOptionSupport {
  if (domainOf(button) !== 'document') return { showOwnerName: false, showConsigneeName: false };
  return {
    showOwnerName: template.capabilities.showOwnerName,
    showConsigneeName: button.targetType === 'inbound' ? false : template.capabilities.showConsigneeName,
  };
}

/** 已勾选但所选模板不支持的选项中文名（点击模板前拦截，避免「勾了没生效」）。 */
export function unsupportedCheckedOptions(
  button: PrintButtonOptionInfo,
  template: PrintTemplate,
  state: PanelOptionState,
): string[] {
  if (domainOf(button) !== 'document') return [];
  const support = templateSupport(button, template);
  const labels: string[] = [];
  if (state.showOwnerName && !support.showOwnerName) labels.push(printCopy.panel.showOwnerName);
  if (button.targetType !== 'inbound' && state.showConsigneeName && !support.showConsigneeName)
    labels.push(printCopy.panel.showConsigneeName);
  return labels;
}

/**
 * 组装 document_print 的 options：
 * - 入库只有 showOwnerName，并且始终显式传 showConsigneeName=false；
 * - 模板不支持的开关必须显式传 false（服务端缺省为 true，会按模板不支持拒绝）。
 */
export function buildDocumentOptions(
  button: PrintButtonOptionInfo,
  template: PrintTemplate,
  state: PanelOptionState,
): PrintOptions {
  if (domainOf(button) !== 'document') return { showOwnerName: false, showConsigneeName: false, copies: 1 };
  const support = templateSupport(button, template);
  return {
    showOwnerName: state.showOwnerName && support.showOwnerName,
    showConsigneeName: state.showConsigneeName && support.showConsigneeName,
    copies: Math.min(50, Math.max(1, Math.round(state.copies || 1))),
  };
}

/** 当前模板未支持的显示项，用于模板行副信息的「模板未支持」提示。 */
export function unsupportedCapabilityLabels(
  button: PrintButtonOptionInfo,
  template: PrintTemplate,
): string[] {
  if (domainOf(button) !== 'document') return [];
  const labels: string[] = [];
  if (!template.capabilities.showOwnerName) labels.push(printCopy.panel.showOwnerName);
  if (button.targetType !== 'inbound' && !template.capabilities.showConsigneeName)
    labels.push(printCopy.panel.showConsigneeName);
  return labels;
}

export function isJobActive(status: PrintJobStatus): boolean {
  return ['waiting', 'running', 'cancel_requested'].includes(status);
}

export function isJobRetryable(status: PrintJobStatus, failedItems: number): boolean {
  return ['failed', 'partial'].includes(status) && failedItems > 0;
}

export function isJobReprintable(status: PrintJobStatus): boolean {
  return ['succeeded', 'partial'].includes(status);
}

export function isJobCancellable(status: PrintJobStatus): boolean {
  return ['waiting', 'running'].includes(status);
}

export function isFileDownloadable(status: PrintJobStatus, fileState: string): boolean {
  return ['succeeded', 'partial', 'cancelled'].includes(status) && fileState === 'ready';
}

/** 单据打印可打印状态（与 B9-1 服务端校验同源；最终以服务端为准）。 */
export function isDocumentPrintable(buttonKey: string, status: string, postingState?: string): boolean {
  if (buttonKey.startsWith('inbound.')) return postingState === 'confirmed';
  if (buttonKey === 'outbound.task.print') return ['open', 'partially_shipped'].includes(status);
  if (buttonKey.startsWith('outbound.')) return ['confirmed', 'partially_shipped', 'short_closed'].includes(status);
  return true;
}

export function capabilitiesLabel(capabilities: PrintTemplateCapabilities): string[] {
  const labels: string[] = [];
  if (capabilities.showOwnerName) labels.push(printCopy.panel.showOwnerName);
  if (capabilities.showConsigneeName) labels.push(printCopy.panel.showConsigneeName);
  return labels;
}
