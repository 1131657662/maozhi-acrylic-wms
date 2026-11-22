import { Table } from 'antd';
import type { ReactNode } from 'react';

export function DocumentSummaryRow({
  label,
  labelSpan = 1,
  values,
}: {
  label: string;
  labelSpan?: number;
  values: ReactNode[];
}) {
  return (
    <Table.Summary.Row>
      <Table.Summary.Cell index={0} colSpan={labelSpan}>
        {label}
      </Table.Summary.Cell>
      {values.map((value, index) => (
        <Table.Summary.Cell key={index} index={labelSpan + index} align="right">
          {value}
        </Table.Summary.Cell>
      ))}
    </Table.Summary.Row>
  );
}
