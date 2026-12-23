import { expect, test } from "@playwright/test";

// Exercise Express directly so Next.js cannot redirect a trailing slash.
test.use({ baseURL: "http://127.0.0.1:" + (process.env.PQERP_API_PORT ?? "4100") });

test("only the exact staff activation POST reaches validation before sign-in", async ({
  request,
}) => {
  const path = "/api/staff/activate";
  const options = { data: {} };
  expect((await request.post(path, options)).status()).toBe(422);
  for (const other of [path + "/", "/api/Staff/activate", path + "/extra"]) {
    expect((await request.post(other, options)).status(), other).toBe(401);
  }
  expect((await request.get(path)).status()).toBe(401);
  expect((await request.put(path, options)).status()).toBe(401);
  expect(
    (await request.fetch(path, { method: "OPTIONS", ...options })).status(),
  ).toBe(401);
  const foreign = await request.post(path, {
    ...options,
    headers: { Origin: "https://other.example" },
  });
  expect(foreign.status()).toBe(403);
});
