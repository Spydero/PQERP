import type { Request, RequestHandler } from "express";
import { AfterCommit, label, type Context } from "./domain";
import {
  runAuthorized,
  type Permission,
} from "./modules/organization/models/authorization";

export { label, Problem, type Context } from "./domain";

export function scoped<T>(
  permission: Permission,
  action: (ctx: Context, req: Request) => Promise<T>,
  timeout?: number,
): RequestHandler {
  return async (req, res) => {
    const result = await runAuthorized(
      {
        userId: res.locals.userId,
        orgId: label.parse(req.get("X-Organization")),
        module: req.baseUrl.split("/").at(-1)!,
        permission,
        reportSnapshot:
          req.method === "GET" && req.path.startsWith("/reports/"),
        timeout,
      },
      (ctx) => action(ctx, req),
    );
    res
      .set("Cache-Control", "no-store")
      .json(result instanceof AfterCommit ? await result.run() : result);
  };
}
