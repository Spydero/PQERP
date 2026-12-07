import { replenishment } from "./modules/replenishment/routes";
import { reports } from "./modules/reports/routes";
import finance from "./modules/finance/routes";
import { activate, activation } from "./modules/organization/models/staff";
import express, { type ErrorRequestHandler } from "express";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { checkDatabase } from "./database-readiness";
import { db, Problem } from "./http";
import organizations from "./modules/organization/routes/organizations";
import catalog from "./modules/catalog/routes/skus";
import inventory from "./modules/inventory/routes/receipts";

import returns from "./modules/returns/routes/returns";
import sales from "./modules/sales/routes/orders";
import purchasing from "./modules/purchasing/routes/orders";

import { commerce, hooks } from "./modules/commerce/routes";
import { startWooScanner } from "./modules/commerce/scan";
import { startWorker } from "./modules/commerce/intake";

const origin = new URL(process.env.BETTER_AUTH_URL!).origin;
const auth = betterAuth({
  databaseHooks: { user: { create: { before: async user => !user.email.toLowerCase().endsWith("@staff.invalid") } } },
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: { enabled: true },
});
const app = express();
let databaseReady = false;
const unavailable = "Workspace database unavailable. Check the API database connection, apply pending migrations and verify runtime grants.";
app.use("/api", (_req, res, next) => {
  if (databaseReady) return next();
  res.set("Cache-Control", "no-store").set("Retry-After", "5").status(503).json({ message: unavailable });
});
app.use("/api/webhooks/v1/orders", hooks);
app.all("/api/auth/{*path}", toNodeHandler(auth));
app.use("/api", express.json(), async (req, res, next) => {
  if (
    !["GET", "HEAD"].includes(req.method) &&
    ((req.get("origin") && req.get("origin") !== origin) ||
      !req.is("application/json"))
  ) {
    throw new Problem(403, "Request origin or content type rejected.");
  }
  if (req.method === "POST" && req.path === "/staff/activate") {
    res.set("Cache-Control", "no-store").json(await activate(activation.parse(req.body)));
    return;
  }
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });
  if (!session) throw new Problem(401, "Sign in to continue.");
  res.locals.userId = session.user.id;
  next();
});
app.use("/api",reports);
app.use("/api/inventory", replenishment);
app.use("/api/organizations", organizations);
app.use("/api/catalog", catalog);
app.use("/api/inventory", inventory);
app.use("/api/purchasing", purchasing);
app.use("/api/finance",finance);
app.use("/api/sales", commerce, sales);
app.use("/api/returns", returns);
const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  // Parser errors can contain the raw request, including credentials.
  if (err?.type === "entity.parse.failed" && err.status === 400) {
    res.status(400).json({ message: "Invalid JSON request body." });
    return;
  }
  if (err?.type === "entity.too.large" && err.status === 413) {
    res.status(413).json({ message: "Request body exceeds the size limit." });
    return;
  }
  if (err instanceof ZodError) {
    res
      .status(422)
      .json({
        message: err.issues
          .map((i) => [i.path.join("."), i.message].filter(Boolean).join(": "))
          .join(", "),
      });
    return;
  }
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    ["P2025", "P2002"].includes(err.code)
  ) {
    const missing = err.code === "P2025";
    res
      .status(missing ? 404 : 409)
      .json({
        message: missing ? "Record not found." : "This record already exists.",
      });
    return;
  }
  if (!(err instanceof Problem)) console.error(err);
  res
    .status(err instanceof Problem ? err.status : 500)
    .json({
      message: err instanceof Problem ? err.message : "Request failed.",
    });
};
app.use(errors);
async function prepareDatabase() {
  try {
    await checkDatabase(db);
  } catch (error) {
    console.error(unavailable, error instanceof Error ? error.message : "");
    setTimeout(prepareDatabase, 5000).unref();
    return;
  }
  databaseReady = true;
  startWorker();
  startWooScanner();
}

const port = Number(process.env.PQERP_API_PORT ?? 4100);
void prepareDatabase().then(() => {
  const server = app.listen(port, "127.0.0.1", () => {
    const address = server.address();
    console.log(`PQERP API listening on port ${typeof address === "object" && address ? address.port : port}`);
  });
});
