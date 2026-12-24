import type { ButtonProps } from 'antd';
import { Button } from 'antd';
import type { ReactNode, Ref } from 'react';
import { HintTooltip } from '../../components/HintTooltip';

/**
 * O1 / P0-9：打印/导出触发统一规则。
 * 仅点击或键盘 Enter/Space 打开面板（不 hover/focus 自动打开含 Select/Input 的面板）；
 * 禁用原因复用 O2 的 HintTooltip（hover/focus 可达），按钮保持可聚焦、aria-disabled 由业务层判定。
 */
export function PrintTrigger({
  buttonRef,
  label,
  ariaLabel,
  testId,
  disabled = false,
  disabledReason,
  open,
  onClick,
  type = 'default',
  size = 'middle',
  icon,
  className,
}: {
  buttonRef?: Ref<HTMLButtonElement>;
  label: ReactNode;
  ariaLabel?: string;
  testId?: string;
  disabled?: boolean;
  disabledReason?: ReactNode;
  open: boolean;
  onClick: () => void;
  type?: ButtonProps['type'];
  size?: ButtonProps['size'];
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <HintTooltip title={disabled ? (disabledReason ?? '') : ''}>
      <Button
        ref={buttonRef}
        type={type}
        size={size}
        icon={icon}
        aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
        aria-disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={disabled ? `wms-print-trigger-disabled${className ? ` ${className}` : ''}` : className}
        data-testid={testId}
        onClick={(event) => {
          event.stopPropagation();
          if (disabled) return;
          onClick();
        }}
      >
        {label}
      </Button>
    </HintTooltip>
  );
}
