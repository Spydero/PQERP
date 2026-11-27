import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext } from "@playwright/test";
export async function createOperator(manager: APIRequestContext, client: APIRequestContext, headers: Record<string,string>) {
  const staffCode = randomUUID(), password = randomUUID();
  const response = await manager.post("/api/organizations/members", {headers, data:{name:"Stock worker", staffCode}});
  expect(response.ok()).toBeTruthy();
  const user = await response.json();
  expect((await client.post("/api/staff/activate", {data:{staffCode, code:user.code, password}})).ok()).toBeTruthy();
  expect((await client.post("/api/auth/sign-in/email", {headers:{Origin:process.env.PQERP_TEST_URL!}, data:{email:staffCode+"@staff.invalid",password}})).ok()).toBeTruthy();
  return user;
}
