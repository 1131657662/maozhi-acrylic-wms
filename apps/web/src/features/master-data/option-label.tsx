import { Typography } from 'antd';
import type { KeyboardEvent } from 'react';
import { OverflowText } from '../../components/OverflowText';
import { masterCopy as t } from './copy';
import './select-popup.css';

/** The combobox keeps DOM focus while arrow keys move its active option. */
export function focusOptionCopy(event: KeyboardEvent) {
  const input = event.target;
  if (event.key !== 'F2' || !(input instanceof HTMLInputElement) || input.getAttribute('aria-expanded') !== 'true') return;
  const option = document.getElementById(input.getAttribute('aria-activedescendant') ?? '');
  const button = option?.querySelector<HTMLButtonElement>('.master-select-copy button');
  if (button) {
    event.preventDefault();
    event.stopPropagation();
    button.focus();
  }
}

type OptionFields = {
  name: string;
  model?: string | null;
  note?: string | null;
  hideCode?: boolean;
} & ({ code: string } | { plate: string });

export function MasterOptionLabel(props: OptionFields) {
  const vehicle = 'plate' in props;
  const code = vehicle || props.hideCode ? '' : props.code;
  const note = props.note ?? props.model ?? '';
  return (
    <div className="master-select-option">
      <span className="master-select-name">
        <OverflowText text={props.name} tabIndex={-1} />
      </span>
      <span className="master-select-code">
        <OverflowText text={code} tabIndex={-1} />
      </span>
      <span className="master-select-model">
        <OverflowText text={note} tabIndex={-1} />
      </span>
      {!props.hideCode && (
        <Typography.Text
          className="master-select-copy"
          copyable={{
            text: vehicle ? props.plate : code,
            tooltips: vehicle ? [t.copyPlate, t.copiedPlate] : [t.copyCode, t.copiedCode],
            tabIndex: -1,
          }}
        />
      )}
    </div>
  );
}
