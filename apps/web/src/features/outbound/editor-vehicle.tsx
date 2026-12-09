import { ProForm } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { normalizePlate, plateSchema } from '@wms/contracts';
import { Form } from 'antd';
import { VehicleInput } from '../master-data/vehicle-field';
import { vehicleKeys } from '../master-data/vehicle-keys';
import { planEditorCopy as text } from './editor-copy';

/** P8-F：出库计划车牌必填；已有/将新建/已停用给出中文提示，新车牌可直接输入。 */
export function OutboundVehicleField() {
  const value: string = Form.useWatch('vehicleNo') ?? '';
  const plate = normalizePlate(value);
  const lookup = useQuery({ ...vehicleKeys.list({ q: plate, match: 'exact', pageSize: 1 }), enabled: !!plate });
  const match = lookup.data?.items[0];
  const hint =
    !plate || !lookup.isSuccess
      ? undefined
      : !match
        ? text.newPlate
        : match.active
          ? text.existingPlate
          : text.inactivePlate;
  return (
    <ProForm.Item
      name="vehicleNo"
      label={text.vehicle}
      extra={hint}
      rules={[
        { required: true, whitespace: true },
        {
          validator: async (_, input?: string) => {
            if (input?.trim() && !plateSchema.safeParse(input).success) throw new Error(text.invalidPlate);
            if (match && !match.active) throw new Error(text.inactivePlate);
          },
        },
      ]}
    >
      <VehicleInput placeholder={text.vehicleHint} />
    </ProForm.Item>
  );
}
