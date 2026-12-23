import { db } from "../../apps/api/src/domain";
import {
  connection,
  processOrder,
} from "../../apps/api/src/modules/commerce/models/intake";

const [connectionId, external, point] = process.argv.slice(2);
async function pause(at: string) {
  if (point === at) {
    process.send!({ at });
    await new Promise(() => {});
  }
}
async function run() {
  await db.$transaction(
    async (tx) => {
      const c = await connection(tx, connectionId);
      const row = await tx.commerceOrder.findUniqueOrThrow({
        where: { connectionId_external: { connectionId, external } },
      });
      await pause("before-create");
      await processOrder(tx, c, row);
      await pause("before-commit");
    },
    { timeout: 30000 },
  );
  await pause("committed");
}
run().catch(() => process.exit(1));
