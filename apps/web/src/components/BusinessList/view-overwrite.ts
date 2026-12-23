import type { useAppProps } from 'antd/es/app/context';
import { viewCopy } from './view-copy';

/**
 * OVR-3（P0-2 / P0-9）：保存命中另一个已有视图时的统一「点名覆盖」确认。
 * 三处视图入口（list-view-toolbar / document-view-menu / report-view-menu）只走这里，保证文案与行为一致：
 * - 标题点名目标视图：「已存在名为「X」的视图，是否覆盖？」；确认按钮动作词「覆盖」、取消「取消」；
 * - 确认才执行 onOverwrite（调用方按既有 model.save 覆盖并选中）；
 * - 取消只关闭本确认：不写入、目标视图数据不动，底层输入弹窗保持打开并保留已输入名称。
 * 使用 App.useApp().modal（主题/上下文一致），不引入静态 Modal.confirm。
 */
export function confirmViewOverwrite(modal: useAppProps['modal'], name: string, onOverwrite: () => void): void {
  modal.confirm({
    title: viewCopy.overwriteConfirm(name),
    okText: viewCopy.overwriteButton,
    cancelText: viewCopy.cancel,
    onOk: onOverwrite,
  });
}
