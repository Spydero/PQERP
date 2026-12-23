import { PrismaClient, Prisma, type Role } from "@prisma/client";
import { z } from "zod";

export const db = new PrismaClient();
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const label = z.string().trim().min(1).max(160);
export const localDate = z.iso
  .date()
  .transform((value) => new Date(value + "T00:00:00Z"));
export type Context = {
  tx: Prisma.TransactionClient;
  orgId: string;
  userId: string;
  role: Role;
  customRights?: string[];
};
export class AfterCommit<T> {
  constructor(readonly run: () => Promise<T>) {}
}
