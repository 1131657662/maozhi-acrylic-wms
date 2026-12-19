const ALLOWED_FUNCTIONS = new Set(['ROUND', 'SUM']);
const ALLOWED_NUMBER_LITERALS = new Set(['0', '2', '4', '10']);

export function formulaPolicyViolations(formula) {
  const text = String(formula).replace(/^=/, '');
  const violations = [];
  if (/[\[\]"']/.test(text)) violations.push('结构化引用/字符串不在白名单');
  for (const match of text.matchAll(/([A-Za-z_][A-Za-z0-9_.]*)\(/g)) {
    if (!ALLOWED_FUNCTIONS.has(match[1].toUpperCase())) violations.push(`未允许函数 ${match[1]}`);
  }
  for (const match of text.matchAll(/(?<![A-Za-z0-9_$.])\d+(?:\.\d+)?/g)) {
    if (!ALLOWED_NUMBER_LITERALS.has(match[0])) violations.push(`出现非结构常量/位次 ${match[0]}`);
  }
  if (/!\$?[A-Z]+\$?\d/.test(text)) {
    const allowedPrefixes = ['分月分仓汇总!', '仓储明细!', '型号仓租明细!', '包库租金明细!', '装卸明细!', '附加费明细!', '装柜核对!'];
    const refs = [...text.matchAll(/(?:'([^']+)'|([^\s+\-*/(),:!]+))!/g)].map((m) => `${m[1] || m[2]}!`);
    for (const ref of refs) if (!allowedPrefixes.includes(ref)) violations.push(`未允许跨表引用 ${ref}`);
  }
  return violations;
}

export function isStorageFormula(role) {
  return role.startsWith('storage.');
}
