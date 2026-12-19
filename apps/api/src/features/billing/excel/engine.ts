import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const enginePath = fileURLToPath(new URL('../../../../../../scripts/billing-excel/lib/template-engine.mjs', import.meta.url));
const manifestIndexPath = fileURLToPath(new URL('../../../../../../docs/references/billing-templates/manifest.json', import.meta.url));
export interface BillingExcelEngine {
  TEMPLATE_KEY: string; TEMPLATE_VERSION: string; SCHEMA_VERSION: string;
  validateFrozenInvoice(frozen: unknown): unknown;
  generateWorkbookBuffer(frozen: unknown, options?: { cacheMode?: 'export' | 'stale' }): Promise<{ buffer: Buffer; fileName: string; plan: unknown }>;
  computeSnapshotSha256(frozen: unknown): string;
}
let loaded: BillingExcelEngine | null = null;
export async function billingExcelEngine(): Promise<BillingExcelEngine> {
  if (!existsSync(enginePath) || !existsSync(manifestIndexPath)) throw new Error('Billing Excel engine assets unavailable');
  if (!loaded) loaded = (await import(pathToFileURL(enginePath).href)) as BillingExcelEngine;
  return loaded;
}
export function billingExcelManifestIndexPath(): string { return manifestIndexPath; }
