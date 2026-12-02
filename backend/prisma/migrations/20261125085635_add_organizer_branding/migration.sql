-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN "logoUpdatedAt" DATETIME;
ALTER TABLE "SiteSettings" ADD COLUMN "organizerSubtitle" TEXT;

-- CreateTable
CREATE TABLE "SiteLogo" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "mimeType" TEXT NOT NULL,
    "data" BLOB NOT NULL,
    "size" INTEGER NOT NULL,
    "updatedAt" DATETIME NOT NULL
);
