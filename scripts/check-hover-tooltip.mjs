import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

export function nativeTitles(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits = [];
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      if (ts.isIdentifier(tag) && ts.isIntrinsicJsxName(tag.text) && tag.text !== 'iframe') {
        for (const prop of node.attributes.properties) {
          const attributes =
            ts.isJsxSpreadAttribute(prop) && ts.isObjectLiteralExpression(prop.expression)
              ? prop.expression.properties
              : [prop];
          for (const attribute of attributes) {
            if (
              attribute.name &&
              (ts.isIdentifier(attribute.name) || ts.isStringLiteral(attribute.name)) &&
              attribute.name.text === 'title'
            ) {
              hits.push(
                `${file}:${tree.getLineAndCharacterOfPosition(attribute.getStart(tree)).line + 1} <${tag.text}>`,
              );
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return hits;
}

function* sourceFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory() && !['.umi', '.umi-production', '.umi-test', 'node_modules'].includes(entry.name))
      yield* sourceFiles(file);
    if (entry.isFile() && entry.name.endsWith('.tsx')) yield file;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = fileURLToPath(new URL('../apps/web/src/', import.meta.url));
  const files = [...sourceFiles(root)];
  const violations = files.flatMap((file) => nativeTitles(relative(root, file), readFileSync(file, 'utf8')));
  for (const item of violations) console.error(`${item}: 原生 title 不可用作提示`);
  console.log(`TSX ${files.length}；裸 DOM title ${violations.length}；语义例外：iframe 的可访问名称。`);
  process.exitCode = violations.length ? 1 : 0;
}
