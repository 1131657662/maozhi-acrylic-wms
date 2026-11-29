import type { CSSProperties, ReactNode } from 'react';
import { Skeleton, theme } from 'antd';
import { radius, spacing } from '../../theme/design-tokens';

interface BarProps {
  width?: CSSProperties['width'];
  height?: number;
}

/** One skeleton bar. Height/width are inline so the block matches real text and controls. */
export function Bar({ width = '100%', height = 14 }: BarProps) {
  // Percentage widths need the block wrapper, otherwise the shrink-to-fit inline root collapses to 0.
  const block = typeof width === 'string' && width.endsWith('%');
  return <Skeleton.Input active block={block} size="small" style={{ width, minWidth: 0, height }} />;
}

/** Bordered surface used by skeleton cards; mirrors the real card border and radius tokens. */
export function Surface({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const { token } = theme.useToken();
  return (
    <div
      style={{
        background: token.colorBgContainer,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: radius.card,
        minWidth: 0,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function TitleRow({ back = false }: { back?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: spacing[8], minHeight: 32 }}>
      <Bar width={back ? 28 : 20} height={back ? 28 : 20} />
      <Bar width={168} height={24} />
      <div style={{ flex: 1 }} />
      <Bar width={88} height={32} />
    </div>
  );
}

export function FilterBar() {
  return (
    <Surface style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: spacing[8], padding: spacing[16] }}>
      <Bar width={180} height={32} />
      <Bar width={180} height={32} />
      <Bar width={140} height={32} />
      <Bar width={120} height={32} />
      <div style={{ flex: 1 }} />
      <Bar width={88} height={32} />
    </Surface>
  );
}

function cellWidth(index: number, ratio: number): string {
  return `${index === 0 ? ratio - 20 : ratio}%`;
}

export function TableRows({ columns = 7, rows = 6 }: { columns?: number; rows?: number }) {
  const { token } = theme.useToken();
  const grid: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    gap: spacing[16],
    alignItems: 'center',
  };
  return (
    <>
      <div style={{ ...grid, padding: spacing[16], background: token.colorFillAlter }}>
        {Array.from({ length: columns }, (_, index) => (
          <Bar key={index} width={cellWidth(index, 80)} height={12} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} style={{ ...grid, padding: spacing[16], borderTop: `1px solid ${token.colorBorderSecondary}` }}>
          {Array.from({ length: columns }, (_, index) => (
            <Bar key={index} width={cellWidth(index, 75)} height={12} />
          ))}
        </div>
      ))}
    </>
  );
}

export function TableBlock({ columns = 7, rows = 6 }: { columns?: number; rows?: number }) {
  const { token } = theme.useToken();
  return (
    <Surface style={{ overflow: 'hidden' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing[16],
          padding: spacing[16],
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        <Bar width={180} height={16} />
        <Bar width={120} height={24} />
      </div>
      <TableRows columns={columns} rows={rows} />
    </Surface>
  );
}

/** Summary block used by detail skeletons: label + value pairs in two columns. */
export function FieldGrid({ fields }: { fields: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing[16] }}>
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} style={{ display: 'grid', gap: spacing[8] }}>
          <Bar width={72} height={12} />
          <Bar width="62%" height={16} />
        </div>
      ))}
    </div>
  );
}

/** Form block used by form skeletons: label + control pairs in two columns. */
export function FormFields({ fields }: { fields: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing[16] }}>
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} style={{ display: 'grid', gap: spacing[4] }}>
          <Bar width={72} height={12} />
          <Bar width="100%" height={32} />
        </div>
      ))}
    </div>
  );
}
