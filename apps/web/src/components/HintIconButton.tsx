import { Button, Tooltip, type ButtonProps } from 'antd';

export function HintIconButton({ hideHint, ...props }: ButtonProps & { 'aria-label': string; hideHint?: boolean }) {
  const button = <Button {...props} />;
  return (
    <Tooltip title={hideHint ? null : props['aria-label']} trigger={['hover', 'focus']}>
      {props.disabled ? (
        <span tabIndex={0} aria-label={props['aria-label']}>
          {button}
        </span>
      ) : (
        button
      )}
    </Tooltip>
  );
}
