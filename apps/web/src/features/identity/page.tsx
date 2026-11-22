import { Alert, Col, Flex, Row, Skeleton } from 'antd';
import { UserOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from '@umijs/max';
import { PageShell } from '../../components/ui/PageShell';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { identityKeys } from './queries';
import { identityCopy as t } from './copy';
import { ProfileCard } from './profile';
import { PasswordCard } from './password';
import { SessionsCard } from './sessions';
import { LogoutCard } from './logout';
import { useEffect } from 'react';

export function IdentityPage() {
  const profile = useQuery(identityKeys.profile);
  const { search, hash, key } = useLocation();
  const ready = Boolean(profile.data);
  useEffect(() => {
    if (!ready) return;
    const id = hash.slice(1) || 'profile';
    if (!['profile', 'password', 'sessions'].includes(id)) return;
    const section = document.getElementById(id);
    section?.scrollIntoView({ block: 'nearest' });
    section?.querySelector<HTMLElement>(id === 'sessions' ? 'h2' : 'input')?.focus({ preventScroll: true });
  }, [hash, key, ready]);
  return (
    <PageShell title={t.title} description={t.description} icon={<UserOutlined />}>
      <Flex vertical gap={spacing[16]}>
        {new URLSearchParams(search).get('password') === 'required' && (
          <Alert type="warning" showIcon title={t.legacyPassword} />
        )}
        {profile.error && <RequestError error={profile.error} retry={() => profile.refetch()} />}
        {profile.isLoading && <Skeleton active />}
        {profile.data && (
          <>
            <Row gutter={[spacing[16], spacing[16]]}>
              <Col id="profile" xs={24} lg={12}>
                <ProfileCard profile={profile.data} />
              </Col>
              <Col id="password" xs={24} lg={12}>
                <PasswordCard />
              </Col>
            </Row>
            <section id="sessions">
              <SessionsCard />
            </section>
            <LogoutCard />
          </>
        )}
      </Flex>
    </PageShell>
  );
}
