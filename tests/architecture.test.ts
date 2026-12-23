import assert from "node:assert/strict";
import { globSync, readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import test from "node:test";
import ts from "typescript";

const modules = "apps/api/src/modules";

test("business modules keep routes, controllers and models separate", () => {
  for (const entry of readdirSync(modules, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const cwd = join(modules, entry.name);
    // Finance exposes the valuation engine through its existing endpoints.
    const layers =
      entry.name === "valuation"
        ? ["models"]
        : ["routes", "controllers", "models"];
    for (const layer of layers) {
      assert.ok(
        globSync(layer + "/**/*.ts", { cwd }).length,
        cwd + " needs " + layer,
      );
    }
    for (const file of globSync("**/*.ts", { cwd })) {
      assert.ok(
        layers.some((layer) => file.startsWith(layer + sep)),
        join(cwd, file),
      );
    }
  }
});

test("routers delegate, controllers avoid database access and models stay independent of Express", () => {
  for (const file of [
    "apps/api/src/http.ts",
    ...globSync(modules + "/**/*.ts"),
  ]) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true, // Track parents to distinguish database access from unrelated identifiers.
    );
    const route = file.split(sep).includes("routes");
    const model = file.split(sep).includes("models");
    function visit(node: ts.Node) {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const path = node.moduleSpecifier.text;
        if (route)
          assert.match(path, /^(express$|\.\/|\.\.\/controllers\/)/, file);
        if (model)
          assert.doesNotMatch(
            path,
            /^express$|\/http(\.ts)?$|\/(controllers|routes)(\/|$)/,
            file,
          );
        if (!model && !route) assert.doesNotMatch(path, /\/routes(\/|$)/, file);
        if (!model) assert.notEqual(path, "@prisma/client", file);
      }
      if (
        !model &&
        ts.isIdentifier(node) &&
        (ts.isPropertyAccessExpression(node.parent) ||
          ts.isBindingElement(node.parent) ||
          ts.isImportSpecifier(node.parent))
      ) {
        assert.doesNotMatch(
          node.text,
          /^(tx|db|prisma|\$transaction|\$queryRaw)$/,
          file,
        );
      }
      if (route && ts.isCallExpression(node)) {
        assert.ok(
          !node.arguments.some(
            (arg) => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg),
          ),
          file + " contains an inline handler",
        );
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
});

test("web views use the API boundary", () => {
  for (const file of globSync("apps/web/src/**/*.{ts,tsx}")) {
    const imports = ts.preProcessFile(
      readFileSync(file, "utf8"),
      true,
      true,
    ).importedFiles;
    for (const { fileName } of imports)
      assert.doesNotMatch(
        fileName,
        /@prisma\/client|@pq\/api|\/api\/src\//,
        file,
      );
  }
});
