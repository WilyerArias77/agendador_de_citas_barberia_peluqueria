-- Categoría opcional de los gastos (los gastos anteriores quedan sin categoría).
ALTER TABLE "Expense" ADD COLUMN "category" TEXT NOT NULL DEFAULT '';

-- Registro de auditoría: eventos de seguridad y operación que se conservan 90 días (la tarea diaria borra los viejos).
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "level" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_event_createdAt_idx" ON "AuditLog"("event", "createdAt");

-- Igual que el resto de tablas: RLS activo sin políticas (solo el dueño de la base accede).
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "AuditLog" FROM PUBLIC;
