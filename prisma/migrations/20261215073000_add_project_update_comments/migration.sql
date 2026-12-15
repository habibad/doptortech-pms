-- CreateTable
CREATE TABLE "project_update_comments" (
    "id" UUID NOT NULL,
    "update_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "project_update_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_update_comments_update_id_created_at_idx" ON "project_update_comments"("update_id", "created_at");

-- AddForeignKey
ALTER TABLE "project_update_comments" ADD CONSTRAINT "project_update_comments_update_id_fkey" FOREIGN KEY ("update_id") REFERENCES "project_updates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_update_comments" ADD CONSTRAINT "project_update_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
