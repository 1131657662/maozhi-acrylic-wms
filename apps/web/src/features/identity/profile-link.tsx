import { useRef, useState } from 'react';
import { Tooltip } from 'antd';
import { Link } from '@umijs/max';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../auth/use-session';
import { identityKeys } from './queries';
import { identityCopy as t } from './copy';
import { componentSize } from '../../theme/design-tokens';

export function ProfileLink() {
  const anchor = useRef<HTMLAnchorElement>(null);
  const [open, setOpen] = useState(false);
  const session = useSession();
  const profile = useQuery({ ...identityKeys.profile, enabled: Boolean(session.data), retry: false });
  const name = profile.data?.displayName || profile.data?.username || t.title;
  return (
    <Tooltip
      title={name}
      trigger={['hover', 'focus']}
      open={open}
      onOpenChange={(next) => {
        const link = anchor.current;
        setOpen(Boolean(next && link && link.scrollWidth > link.clientWidth));
      }}
    >
      <Link
        ref={anchor}
        to="/me"
        style={{
          maxWidth: componentSize.identityName,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          display: 'block',
        }}
      >
        {name}
      </Link>
    </Tooltip>
  );
}
