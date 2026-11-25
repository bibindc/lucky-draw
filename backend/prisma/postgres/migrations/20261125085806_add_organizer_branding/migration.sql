-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "logoUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "organizerSubtitle" TEXT;

-- CreateTable
CREATE TABLE "SiteLogo" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "size" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteLogo_pkey" PRIMARY KEY ("id")
);

