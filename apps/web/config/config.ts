import { defineConfig } from '@umijs/max';
import routes from './routes';
import proxy from './proxy';
import { startWorkbenchRequest } from '../src/features/workbench/initial-request';
import { startAnalysisRequest } from '../src/features/analysis/initial-request';
import { WEB_REQUEST_TIMEOUT_MS } from '../src/text';
import { T1_THEME_TOKENS } from '../src/theme/design-tokens';

const { UMI_ENV = 'dev' } = process.env;

export default defineConfig({
  routes,
  headScripts: [
    { content: `(${startWorkbenchRequest.toString()})(${WEB_REQUEST_TIMEOUT_MS});` },
    { content: `(${startAnalysisRequest.toString()})(${WEB_REQUEST_TIMEOUT_MS});` },
  ],
  proxy: proxy[UMI_ENV as keyof typeof proxy],
  fastRefresh: true,
  // Workspace contracts change with the app; do not freeze their exports in the vendor cache.
  mfsu: { exclude: ['@wms/contracts'] },
  esbuildMinifyIIFE: true,
  // B9 打印合同包含十进制大整数（19 位报表 ID 校验）的字面量；压缩目标需允许 es2020 语法。
  jsMinifierOptions: { target: ['chrome80', 'es2020'] },
  antd: {},
  layout: {
    locale: false,
    navTheme: 'light',
    colorPrimary: T1_THEME_TOKENS.colorPrimary,
  },
  title: '茂智云仓 · 腈纶仓储管理系统',
  define: {
    'process.env.NODE_ENV': process.env.NODE_ENV,
  },
});
