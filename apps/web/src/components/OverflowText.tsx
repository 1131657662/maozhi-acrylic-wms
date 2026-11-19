import { Typography } from 'antd';
import { memo, type ReactNode } from 'react';

export const OverflowText = memo(function OverflowText({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <Typography.Text style={{ display: 'block', maxWidth: '100%', color: 'inherit' }} ellipsis={{ tooltip: text }}>
      {children ?? text}
    </Typography.Text>
  );
});
