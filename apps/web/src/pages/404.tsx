import { Button, Result, Space } from 'antd';
import { Link } from '@umijs/max';

export default function NotFoundPage() {
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
      <Result
        status="404"
        title="页面不存在"
        subTitle="地址有误或页面已被移除。"
        extra={
          <Space>
            <Link to="/">
              <Button type="primary">返回工作台</Button>
            </Link>
            <Link to="/user/login">
              <Button>登录</Button>
            </Link>
          </Space>
        }
      />
    </div>
  );
}
