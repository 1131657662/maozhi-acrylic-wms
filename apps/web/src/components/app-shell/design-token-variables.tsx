import { theme } from 'antd';
import { createDesignCssText } from '../../theme/design-tokens';

/**
 * Publishes the design CSS variables on `:root` so the official ProLayout header
 * (rendered outside page content) uses the same tokens as the pages.
 */
export function DesignTokenVariables() {
  const { token } = theme.useToken();
  return <style>{createDesignCssText(token)}</style>;
}
