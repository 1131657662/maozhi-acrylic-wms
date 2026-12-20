import { Tooltip } from 'antd';
import {
  cloneElement,
  memo,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';

const ellipsis: CSSProperties = {
  display: 'block',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  position: 'relative',
};
const anchor: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };
type TriggerProps = HTMLAttributes<HTMLElement> & { 'data-testid'?: string };
type Props = {
  text: string;
  children?: ReactNode;
  link?: ReactElement<TriggerProps>;
  tabIndex?: 0 | -1;
  /** 供既有 DOM 契约（如默认视图名称/提示条）保留 data-testid，不改变测量与提示规则。 */
  testId?: string;
  style?: CSSProperties;
  className?: string;
};
type Measurement = { text: string; children: ReactNode; width: number; clipped: boolean; element: HTMLElement };

function ActiveHint({
  measurement,
  id,
  dismiss,
}: {
  measurement: Measurement;
  id: string;
  dismiss: (value: null) => void;
}) {
  useEffect(() => {
    const { element } = measurement;
    const observer = new ResizeObserver(() => {
      if (element.scrollWidth <= element.clientWidth) dismiss(null);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [measurement, dismiss]);
  return (
    <Tooltip id={id} title={measurement.text} open trigger={[]}>
      <span aria-hidden="true" style={anchor} />
    </Tooltip>
  );
}

export const OverflowText = memo(function OverflowText({
  text,
  children,
  link,
  tabIndex = 0,
  testId,
  style,
  className,
}: Props) {
  const cache = useRef<Measurement | null>(null);
  const [active, setActive] = useState<Measurement | null>(null);
  const id = useId();
  const show = (element: HTMLElement) => {
    const width = element.clientWidth;
    if (
      !cache.current ||
      cache.current.element !== element ||
      cache.current.text !== text ||
      cache.current.children !== children ||
      cache.current.width !== width
    ) {
      cache.current = { text, children, width, clipped: element.scrollWidth > width, element };
    }
    setActive(cache.current.clipped ? cache.current : null);
  };
  const open = active !== null && active.text === text && active.children === children;
  if (active && !open) setActive(null);
  const props: TriggerProps = {
    className: className ? `ellipsis ${className}` : 'ellipsis',
    style: style ? { ...ellipsis, ...style } : ellipsis,
    'data-testid': testId,
    tabIndex,
    'aria-describedby': open ? id : undefined,
    onMouseEnter: (event) => show(event.currentTarget),
    onFocus: (event) => show(event.currentTarget),
    onMouseLeave: (event) => {
      if (!event.currentTarget.matches(':focus-within')) setActive(null);
    },
    onBlur: (event) => {
      if (!event.currentTarget.matches(':hover')) setActive(null);
    },
    onKeyDown: (event) => {
      if (event.key === 'Escape') setActive(null);
    },
  };
  const content = (
    <>
      {children ?? text}
      {open && <ActiveHint measurement={active} id={id} dismiss={setActive} />}
    </>
  );
  return link ? cloneElement(link, props, content) : <span {...props}>{content}</span>;
});
