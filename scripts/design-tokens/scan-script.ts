import ts from 'typescript';
import { dimensionKind, hasRawDimension, rawColors } from './values.ts';
import type { Finding } from './types.ts';

const tokenModuleFile = 'apps/web/src/theme/design-tokens.ts';
// 新增主题 token 时同步更新期望字段与专项测试。
const themeColorFields = new Set([
  'colorPrimary',
  'colorBgLayout',
  'colorBgContainer',
  'colorBorder',
  'colorBorderSecondary',
  'colorText',
  'colorTextSecondary',
  'colorTextTertiary',
  'colorSuccess',
  'colorSuccessBg',
  'colorWarning',
  'colorWarningBg',
  'colorError',
  'colorErrorBg',
  'colorInfo',
  'colorInfoBg',
]);
const chartPaletteSize = 6;

function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isAsExpression(current) || ts.isTypeAssertionExpression(current) || ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

function topLevelExportConst(ast: ts.SourceFile, name: string): ts.VariableDeclaration | undefined {
  let found: ts.VariableDeclaration | undefined;
  for (const statement of ast.statements) {
    if (
      !ts.isVariableStatement(statement) ||
      !(statement.declarationList.flags & ts.NodeFlags.Const) ||
      !statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== name) continue;
      if (found) throw new Error(`${ast.fileName}: ${name} 须为唯一的顶层 export const 声明`);
      found = declaration;
    }
  }
  return found;
}

function themeInitializer(declaration: ts.VariableDeclaration | undefined): ts.Expression | undefined {
  let node = declaration?.initializer;
  while (node && (ts.isParenthesizedExpression(node) || (ts.isAsExpression(node) && node.type.getText() === 'const'))) {
    node = node.expression;
  }
  return node;
}

function validateThemeTokens(
  file: string,
  declaration: ts.VariableDeclaration | undefined,
): ts.ObjectLiteralExpression {
  const initializer = themeInitializer(declaration);
  if (!initializer || !ts.isObjectLiteralExpression(initializer)) {
    throw new Error(`${file}: T1_THEME_TOKENS 必须是直接对象字面量`);
  }

  const seen = new Set<string>();
  for (const property of initializer.properties) {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) {
      throw new Error(`${file}: T1_THEME_TOKENS 只能包含直接静态字段`);
    }
    const name = property.name.text;
    if (!themeColorFields.has(name)) {
      throw new Error(`${file}: T1_THEME_TOKENS 存在未知字段 ${name}`);
    }
    if (seen.has(name)) {
      throw new Error(`${file}: T1_THEME_TOKENS 字段重复 ${name}`);
    }
    seen.add(name);
    if (!ts.isStringLiteral(property.initializer) || !isHexColor(property.initializer.text)) {
      throw new Error(`${file}: T1_THEME_TOKENS.${name} 必须是直接静态六位十六进制色值`);
    }
  }

  for (const field of themeColorFields) {
    if (!seen.has(field)) throw new Error(`${file}: T1_THEME_TOKENS 缺少字段 ${field}`);
  }
  return initializer;
}

function validateChartPalette(
  file: string,
  declaration: ts.VariableDeclaration | undefined,
): ts.ArrayLiteralExpression {
  const initializer = declaration?.initializer && unwrapExpression(declaration.initializer);
  if (!initializer || !ts.isArrayLiteralExpression(initializer) || initializer.elements.length !== chartPaletteSize) {
    throw new Error(`${file}: chartPalette 必须是恰好 ${chartPaletteSize} 项的静态色板`);
  }
  for (const element of initializer.elements) {
    if (!ts.isStringLiteral(element) || !isHexColor(element.text)) {
      throw new Error(`${file}: chartPalette 只能包含静态六位十六进制色值`);
    }
  }
  return initializer;
}

function isHexColor(value: string): boolean {
  return /^#[\da-f]{6}$/i.test(value);
}

function isAllowedTokenColor(
  node: ts.StringLiteral,
  tokenObject: ts.ObjectLiteralExpression | undefined,
  chartPalette: ts.ArrayLiteralExpression,
): boolean {
  const parent = node.parent;
  if (parent === chartPalette) return true;
  return ts.isPropertyAssignment(parent) && parent.parent === tokenObject && parent.initializer === node;
}

function propertyName(node: ts.PropertyName | ts.JsxAttributeName): string | undefined {
  if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) return node.text;
  if (ts.isComputedPropertyName(node) && ts.isStringLiteralLike(node.expression)) return node.expression.text;
  return undefined;
}

function dimensionLiterals(node: ts.Node): { node: ts.Node; value: string }[] {
  if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) return [{ node, value: node.text }];
  if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
    return [{ node, value: node.text }];
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) return [{ node, value: node.getText() }];
  if (ts.isConditionalExpression(node))
    return [...dimensionLiterals(node.whenTrue), ...dimensionLiterals(node.whenFalse)];
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) return [];
  const literals: { node: ts.Node; value: string }[] = [];
  ts.forEachChild(node, (child) => {
    literals.push(...dimensionLiterals(child));
  });
  return literals;
}

function assertValidSyntax(file: string, source: string): void {
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ESNext },
  });
  const error = result.diagnostics?.find((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  if (error) throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`);
}

function dimensionAssignment(node: ts.Node): { name: string; value: ts.Node } | undefined {
  if ((ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) && node.initializer) {
    return { name: propertyName(node.name) ?? '', value: node.initializer };
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    if (ts.isPropertyAccessExpression(node.left)) return { name: node.left.name.text, value: node.right };
    if (ts.isElementAccessExpression(node.left) && ts.isStringLiteralLike(node.left.argumentExpression)) {
      return { name: node.left.argumentExpression.text, value: node.right };
    }
  }
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === 'setProperty'
  ) {
    const [name, value] = node.arguments;
    if (name && value && ts.isStringLiteralLike(name)) return { name: name.text, value };
  }
  return undefined;
}

function dimensionFindings(node: ts.Node): { node: ts.Node; kind: 'padding' | 'radius'; value: string }[] {
  const assignment = dimensionAssignment(node);
  const kind = dimensionKind(assignment?.name ?? '');
  if (!assignment || !kind) return [];
  return dimensionLiterals(assignment.value)
    .filter((literal) => hasRawDimension(literal.value, kind))
    .map((literal) => ({ ...literal, kind }));
}

export function scanScript(file: string, source: string): Finding[] {
  assertValidSyntax(file, source);
  const findings: Finding[] = [];
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const tokenObjectLiteral =
    file === tokenModuleFile ? validateThemeTokens(file, topLevelExportConst(ast, 'T1_THEME_TOKENS')) : undefined;
  const chartPalette =
    file === tokenModuleFile ? validateChartPalette(file, topLevelExportConst(ast, 'chartPalette')) : undefined;
  const workbenchBackground =
    file === tokenModuleFile ? topLevelExportConst(ast, 'workbenchBackground')?.initializer : undefined;
  const add = (node: ts.Node, kind: Finding['kind'], value: string): void => {
    const position = ast.getLineAndCharacterOfPosition(node.getStart(ast));
    findings.push({ file, line: position.line + 1, column: position.character + 1, kind, value });
  };
  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      for (const match of rawColors(node.text)) {
        if (ts.isStringLiteral(node) && chartPalette && isAllowedTokenColor(node, tokenObjectLiteral, chartPalette))
          continue;
        if (node === workbenchBackground && ts.isStringLiteral(node) && node.text === '#F7F8FA') continue;
        add(node, 'color', match.value);
      }
    }
    for (const literal of dimensionFindings(node)) add(literal.node, literal.kind, literal.value);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return findings;
}
