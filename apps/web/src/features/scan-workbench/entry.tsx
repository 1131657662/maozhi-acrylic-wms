import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { SCAN_FRAGMENT_MIN } from '@wms/contracts';
import { Button, Flex, Input, Select, type InputRef } from 'antd';
import { text, sourceText } from './copy';
import { Candidates } from './candidates';
import type { CountingCommand } from './use-counting-command';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';

export function CountingEntry({
  id,
  lineId,
  productCode,
  ownerCode,
  command,
}: {
  id: string;
  lineId: string;
  productCode: string;
  ownerCode?: string;
  command: CountingCommand;
}) {
  const [value, setValue] = useState('');
  const [searched, setSearched] = useState('');
  const typed = useDeferredValue(value.trim());
  const query = searched || (typed.length >= SCAN_FRAGMENT_MIN ? typed : '');
  // P5-3 现场入口默认：只决定打开时的初始录入方式与焦点，扫码/手工始终可切换，不做服务端阻断。
  const effective = useOwnerCapabilityEffective(ownerCode);
  const preferredSource = effective.data?.siteWork.defaultPickMode === 'scan' ? 'scanner' : 'manual';
  const [source, setSource] = useState<'manual' | 'scanner' | null>(null);
  const input = useRef<InputRef>(null);
  useEffect(() => {
    if (source === null && effective.data && preferredSource === 'scanner') input.current?.focus();
  }, [effective.data, preferredSource, source]);
  const activeSource = source ?? preferredSource;
  async function add() {
    if (!value.trim() || command.busy) return;
    try {
      await command.run({ kind: 'record', input: { barcode: value.trim(), productCode, lineId, source: activeSource } });
      setValue('');
      setSearched('');
    } catch {
      /* The shared command error stays visible. */
    }
  }
  return (
    <Flex vertical gap="small">
      <Select
        aria-label={text.source}
        value={activeSource}
        onChange={setSource}
        disabled={command.busy}
        options={(['manual', 'scanner'] as const).map((value) => ({ value, label: sourceText[value] }))}
      />
      <Input
        ref={input}
        aria-label={text.input}
        placeholder={text.placeholder}
        value={value}
        disabled={command.busy}
        onChange={(e) => {
          setValue(e.target.value);
          setSearched('');
        }}
        onPressEnter={(e) => {
          if (!e.repeat) void add();
        }}
      />
      <Button disabled={!value.trim() || command.busy} onClick={() => setSearched(value.trim())}>
        {text.search}
      </Button>
      {query && (
        <Candidates
          key={`${lineId}:${query}`}
          id={id}
          lineId={lineId}
          productCode={productCode}
          query={query}
          command={command}
        />
      )}
    </Flex>
  );
}
