import { Prisma } from "@prisma/client";

// The generated client describes the tables and columns this API was built to use.
// A zero-row projection checks column resolution and SELECT grants under the
// actual runtime login, without reading business records or migration metadata.
const identifier = (name: string) => Prisma.raw('"' + name.replaceAll('"', '""') + '"');
const projections = Prisma.dmmf.datamodel.models.map(model => {
  const columns = model.fields.filter(field => field.kind !== "object")
    .map(field => identifier(field.dbName ?? field.name));
  return Prisma.sql`SELECT 1 FROM (SELECT ${Prisma.join(columns)} FROM ${identifier(model.dbName ?? model.name)} LIMIT 0) AS probe`;
});

export async function checkDatabase(client: Pick<Prisma.TransactionClient, "$queryRaw">) {
  await client.$queryRaw(Prisma.join(projections, " UNION ALL "));
}
