CREATE TABLE "Invitation" (
  id TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"(id) ON UPDATE CASCADE,
  email TEXT NOT NULL,
  role "Role" NOT NULL CHECK (role IN ('Admin','Operator')),
  "inviterId" TEXT NOT NULL REFERENCES "User"(id) ON UPDATE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  UNIQUE ("orgId",email)
);
