import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BILLING_EXCEL_KEY = 'billing-check-standard-monthly';
export const BILLING_EXCEL_VERSION = '1.1.0';
const templatePath = fileURLToPath(new URL('../../../../../../docs/references/billing-templates/templates/billing-check-standard-monthly-v1.1.0.xlsx', import.meta.url));
export async function excelTemplateAvailable(): Promise<boolean> {
  return existsSync(templatePath);
}
export function controlledTemplatePath(): string { return templatePath; }
