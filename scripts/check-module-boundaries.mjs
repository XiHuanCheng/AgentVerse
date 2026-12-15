import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const script = fileURLToPath(import.meta.url);
const root = resolve(dirname(script), "..");
const web = join(root, "apps/web/src");
const api = join(root, "apps/api/src");
const modules = [join(web, "features"), join(api, "modules")];
const features = ["chat", "plane", "guide", "marketing", "bizpilot", "datalab"];

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.[cm]?[jt]sx?$/.test(entry.name)) yield path;
  }
}

function owner(path) {
  for (const base of modules) {
    const [name, ...rest] = relative(base, path).split(sep);
    if (!name || name === ".." || name.includes(":")) continue;
    return { directory: join(base, name), path: rest.join("/") };
  }
}

function specifier(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(node.expression) && node.expression.text === "require"))) return node.arguments[0];
}

// Scan the AST rather than comments and example code embedded in strings.
// Relative TypeScript imports and emitted .js imports use the same public entry.
export function checkImports(file, text) {
  const path = resolve(root, file);
  const from = owner(path);
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  const errors = [];
  function visit(node) {
    const spec = specifier(node);
    if (spec && ts.isStringLiteralLike(spec) && spec.text.startsWith(".")) {
      const target = owner(resolve(dirname(path), spec.text.split(/[?#]/)[0]));
      if (target && target.directory !== from?.directory &&
          target.path && !/^index(?:\.[cm]?[jt]sx?)?$/.test(target.path)) {
        const line = source.getLineAndCharacterOfPosition(spec.getStart(source)).line + 1;
        errors.push(relative(root, path) + ":" + line + " imports " + spec.text +
          " privately. Use " + relative(root, target.directory) + "/index.ts");
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  const errors = [];
  for (const feature of features) {
    if (!existsSync(join(modules[0], feature, "index.ts"))) {
      errors.push("Missing Web module public entry for " + feature);
    }
  }
  let count = 0;
  for (const dir of [web, api]) {
    for (const path of sources(dir)) {
      errors.push(...checkImports(path, readFileSync(path, "utf8")));
      count++;
    }
  }
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("Module boundaries OK (" + count + " Web/API source files)");
  }
}
