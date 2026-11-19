import { Button, Tooltip, type ButtonProps } from 'antd';

export function HintIconButton(props: ButtonProps & { 'aria-label': string }) {
  const button = <Button {...props} />;
  return (
    <Tooltip title={props['aria-label']} trigger={['hover', 'focus']}>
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
