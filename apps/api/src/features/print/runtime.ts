import path from 'node:path';
import type { Database } from '../../db/mysql.ts';
import { HttpJimuClient, type JimuClient } from './jimu.ts';
import { PrintFiles } from './files.ts';

export interface PrintRuntime {
  jimu: JimuClient;
  filesRoot: string;
}

export interface PrintContext {
  db: Database;
  jimu: JimuClient;
  files: PrintFiles;
}

/**
 * 路由级打印上下文：Jimu 客户端默认只读部署环境配置（JIMU_EXPORT_BASE_URL/JIMU_API_TOKEN 等），
 * 测试可注入 fake 客户端与隔离文件目录。文件目录按数据库名隔离，不依赖用户输入。
 */
export async function createPrintContext(db: Database, runtime?: PrintRuntime): Promise<PrintContext> {
  const jimu = runtime?.jimu ?? new HttpJimuClient();
  let root = runtime?.filesRoot;
  if (!root) {
    const name = String((await db.get('SELECT DATABASE() AS name'))?.name ?? 'default');
    if (!/^[a-zA-Z0-9_]+$/.test(name)) throw new Error('Invalid print namespace');
    root = path.resolve(process.env.INIT_CWD ?? process.cwd(), '.local/print-files', name);
  }
  return { db, jimu, files: new PrintFiles(root) };
}
