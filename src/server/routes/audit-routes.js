import express from "express";
import { once } from "node:events";
import { auditExportQuery, exportAuditBatch, listAudit } from "../services/audit-export-service.js";
import { safeCsvCell } from "../services/report-utils.js";
import { HttpError } from "../views/problem-view.js";

const cell = safeCsvCell;
const headers = ["event_id","occurred_at","actor_user_id","actor","action","target_type","target_id","target_name","reason","metadata"];

export const auditRoutes = (app, requireCapability) => {
  const router = express.Router();
  router.use(requireCapability("users:write", "platform-audit:read"));
  router.use((req, _res, next) => req.tenantId ? next() : next(new HttpError(403, "Forbidden", "Choose an organization to view its audit events.")));
  router.get("/", async (req, res, next) => {
    try { res.json(await listAudit(req)); } catch (error) { next(error); }
  });
  router.get("/export.csv", async (req, res, next) => {
    try {
      const query = auditExportQuery(req);
      let rows = await exportAuditBatch(query);
      res.type("text/csv").set("Content-Disposition", `attachment; filename=${req.tenantId}-audit-${new Date().toISOString().slice(0, 10)}.csv`);
      res.write(`${headers.join(",")}\n`);
      while (rows.length && !res.destroyed) {
        for (const row of rows) {
          const line = headers.map((key) => key === "metadata" ? JSON.stringify(row[key] || {}) : row[key]).map(cell).join(",");
          if (!res.write(`${line}\n`)) await once(res, "drain");
        }
        if (rows.length < 500) break;
        rows = await exportAuditBatch(query, rows.at(-1));
      }
      res.end();
    } catch (error) { if (res.headersSent) res.destroy(error); else next(error); }
  });
  app.use("/api/v1/audit-events", router);
};
