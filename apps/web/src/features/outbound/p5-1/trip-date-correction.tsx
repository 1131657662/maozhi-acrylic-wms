import { useRef } from 'react';
import { App, Alert, Button, Checkbox, DatePicker, Drawer, Form, Input, Skeleton, Space, Table, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  backdateThreshold,
  shanghaiToday,
  tripDateCorrectionSchema,
  TRIP_DATE_CORRECTION_REASON_MAX,
  TRIP_DATE_CORRECTION_REASON_MIN,
  type Trip,
  type TripDateCorrection,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { formCopy } from '../../../components/form-protection/copy';
import { useSubmissionKey } from '../../../components/form-protection/use-submission-key';
import { RequestError } from '../../../components/RequestError';
import { spacing } from '../../../theme/design-tokens';
import { p51Keys, refreshP51 } from './keys';
import { tripDateCopy as t, TRIP_DATE_UI } from './trip-date-copy';

interface Values {
  businessDate: Dayjs;
  reason: string;
  backdate?: boolean;
}

export function TripDateCorrectionDrawer({
  orderId,
  trip,
  onClose,
}: {
  orderId: string;
  trip: Trip;
  onClose: () => void;
}) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Values>();
  const closing = useRef(false);
  const client = useQueryClient();
  const intent = useSubmissionKey();
  const history = useQuery(p51Keys.tripDateCorrections(orderId, trip.id));
  const mutation = useMutation({
    mutationFn: (values: Values) => {
      const date = values.businessDate.format('YYYY-MM-DD');
      const body = JSON.stringify({
        businessDate: date,
        reason: values.reason.trim(),
        ...(date < backdateThreshold(shanghaiToday()) ? { backdateConfirmed: true } : {}),
      });
      return request(`/outbound/${orderId}/trips/${trip.id}/date-corrections`, tripDateCorrectionSchema, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': intent.value() },
      });
    },
    onSuccess: async () => {
      intent.clear();
      await refreshP51(client);
      await client.invalidateQueries({ queryKey: ['date-corrections'] });
      void message.success(t.success(trip.tripNo));
      onClose();
    },
  });
  const selected = Form.useWatch('businessDate', form);
  const selectedDate = selected?.format('YYYY-MM-DD');
  const old = Boolean(selectedDate && selectedDate < backdateThreshold(shanghaiToday()));
  const current = history.data?.effectiveBusinessDate ?? history.data?.businessDate ?? null;
  const blocked = history.data?.allowed === false;

  async function submit(values: Values) {
    if (old && !values.backdate) {
      form.setFields([{ name: 'backdate', errors: [t.backdate] }]);
      return;
    }
    try {
      await mutation.mutateAsync(values);
    } catch {
      /* 失败原因在抽屉内展示，输入保留。 */
    }
  }
  // OVR-5 S：仅当用户已输入未保存内容时关闭前确认；取消留在抽屉且输入保留；提交中不可关闭。
  async function requestClose() {
    if (mutation.isPending) return;
    if (!form.isFieldsTouched()) {
      onClose();
      return;
    }
    if (closing.current) return;
    closing.current = true;
    try {
      const discard = await modal.confirm({
        title: formCopy.unsaved,
        content: t.leaveHint,
        okText: formCopy.abandon,
        cancelText: formCopy.keep,
        autoFocusButton: 'cancel',
      });
      if (discard) onClose();
    } finally {
      closing.current = false;
    }
  }

  return (
    <Drawer
      open
      title={t.title(trip.tripNo)}
      size={TRIP_DATE_UI.drawerWidth}
      onClose={() => void requestClose()}
      mask={{ closable: false }}
      closable={!mutation.isPending}
    >
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          {t.intro}
        </Typography.Paragraph>
        {history.error ? (
          <RequestError error={history.error} retry={history.refetch} />
        ) : history.isLoading || !history.data ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <>
            {blocked ? <Alert type="warning" showIcon title={history.data.blockedReason ?? t.blocked} /> : null}
            <Form<Values>
              form={form}
              layout="vertical"
              disabled={mutation.isPending}
              initialValues={{
                businessDate: current ? dayjs(current) : undefined,
                reason: '',
              }}
              onFinish={(values) => void submit(values)}
            >
              <Form.Item label={t.current}>
                <Typography.Text>{current ?? t.noDate}</Typography.Text>
              </Form.Item>
              <Form.Item label={t.original}>
                <Typography.Text>{history.data.businessDate ?? t.noDate}</Typography.Text>
              </Form.Item>
              <Form.Item
                name="businessDate"
                label={t.next}
                rules={[{ required: true, message: t.next }]}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  format="YYYY-MM-DD"
                  disabledDate={(date) => date.format('YYYY-MM-DD') > shanghaiToday()}
                />
              </Form.Item>
              <Form.Item
                name="reason"
                label={t.reason}
                rules={[
                  { required: true, whitespace: true, message: t.reasonRule },
                  { min: TRIP_DATE_CORRECTION_REASON_MIN, max: TRIP_DATE_CORRECTION_REASON_MAX, message: t.reasonRule },
                ]}
              >
                <Input.TextArea
                  rows={3}
                  maxLength={TRIP_DATE_CORRECTION_REASON_MAX}
                  showCount
                  placeholder={t.reasonPlaceholder}
                />
              </Form.Item>
              {old ? (
                <Form.Item
                  name="backdate"
                  valuePropName="checked"
                  rules={[{ validator: (_, value) => (value ? Promise.resolve() : Promise.reject(new Error(t.backdate))) }]}
                >
                  <Checkbox>{t.backdate}</Checkbox>
                </Form.Item>
              ) : null}
              {mutation.error ? <TripDateError error={mutation.error} /> : null}
              <Space>
                <Button onClick={() => void requestClose()} disabled={mutation.isPending}>
                  {t.cancel}
                </Button>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={mutation.isPending}
                  disabled={blocked || mutation.isPending}
                >
                  {t.submit}
                </Button>
              </Space>
            </Form>
            <section>
              <Typography.Title level={5} style={{ marginTop: 0 }}>
                {t.historyTitle}
              </Typography.Title>
              <div className="p51-table-scroll">
                <Table<TripDateCorrection>
                  rowKey="id"
                  size="small"
                  pagination={false}
                  dataSource={history.data.records}
                  scroll={{ x: TRIP_DATE_UI.tableWidth }}
                  locale={{ emptyText: t.historyEmpty }}
                  columns={[
                    { title: t.seq, dataIndex: 'seq', width: 70, align: 'right' },
                    { title: t.before, dataIndex: 'beforeDate', width: 120 },
                    { title: t.after, dataIndex: 'afterDate', width: 120 },
                    { title: t.reason, dataIndex: 'reason' },
                    { title: t.actor, dataIndex: 'actor', width: 100 },
                    { title: t.createdAt, dataIndex: 'createdAt', width: 170 },
                  ]}
                />
              </div>
            </section>
          </>
        )}
        <Alert type="info" showIcon title={t.statementHint} />
      </Space>
    </Drawer>
  );
}

function TripDateError({ error }: { error: unknown }) {
  // R1/F25·F26：按稳定业务码呈现（关账/盘点/权限等各有真实原因），不再把任意 409 当关账或直出原文。
  return <RequestError error={error} data-testid="trip-date-error" />;
}
