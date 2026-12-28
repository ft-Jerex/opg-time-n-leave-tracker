import express from "express";
import { send } from "../controllers/resource-controller.js";
import {
  integrationRateLimit,
  requireIntegrationAuth,
  requireIntegrationScope,
} from "../middleware/integration-auth.js";
import * as service from "../services/integration-service.js";
import { HttpError } from "../views/problem-view.js";

const REPORT_PRESET_SCOPES = {
  "payroll-timesheet": "attendance:read",
  "organization-absenteeism": "attendance:read",
  "overtime-by-department": "attendance:read",
  "leave-taken": "leave:read",
  "leave-balance-liability": "leave:read",
};

const requireReportPresetScope = (req, res, next) => {
  const scope = REPORT_PRESET_SCOPES[req.params.preset];
  if (!scope) {
    return next(new HttpError(404, "Not Found", "Unknown report preset."));
  }
  return requireIntegrationScope(scope)(req, res, next);
};

export const integrationRoutes = (app, {
  authMiddleware = requireIntegrationAuth,
  rateLimitMiddleware = integrationRateLimit,
} = {}) => {
  const router = express.Router();
  router.use(authMiddleware);
  router.use(rateLimitMiddleware);

  // Organization & employee resolution
  router.get("/organization", requireIntegrationScope("employees:read"), send(service.getOrganization));
  router.get("/employees", requireIntegrationScope("employees:read"), send(service.listEmployees));

  // Clock-in / clock-out & live status
  router.get("/attendance/status", requireIntegrationScope("attendance:clock", "attendance:read"), send(service.getAttendanceStatus));
  router.post("/attendance/clock-in", requireIntegrationScope("attendance:clock"), async (req, res, next) => {
    try {
      const { statusCode, body, replayed } = await service.clockIn(req);
      if (replayed) res.set("Idempotency-Replayed", "true");
      res.status(statusCode).json(body);
    } catch (error) {
      next(error);
    }
  });
  router.post("/attendance/clock-out", requireIntegrationScope("attendance:clock"), async (req, res, next) => {
    try {
      const { statusCode, body, replayed } = await service.clockOut(req);
      if (replayed) res.set("Idempotency-Replayed", "true");
      res.status(statusCode).json(body);
    } catch (error) {
      next(error);
    }
  });

  // Attendance sheets & logs
  router.get("/attendance/timesheet.xls", requireIntegrationScope("attendance:read"), async (req, res, next) => {
    try {
      const result = await service.exportMonthlyTimesheetXls(req);
      res
        .type("application/vnd.ms-excel")
        .set("Content-Disposition", `attachment; filename=${req.tenantId}-monthly-timesheet-${result.month}.xls`)
        .send(result.workbook);
    } catch (error) {
      next(error);
    }
  });
  router.get("/attendance/timesheet.csv", requireIntegrationScope("attendance:read"), async (req, res, next) => {
    try {
      const result = await service.exportMonthlyTimesheetCsv(req);
      res
        .type("text/csv")
        .set("Content-Disposition", `attachment; filename=${req.tenantId}-monthly-timesheet-${result.month}.csv`)
        .send(result.csv);
    } catch (error) {
      next(error);
    }
  });
  router.get("/attendance/timesheet", requireIntegrationScope("attendance:read"), send(service.getMonthlyTimesheet));
  router.get("/attendance/sessions", requireIntegrationScope("attendance:read"), send(service.listAttendanceSessions));
  router.get("/attendance/summaries", requireIntegrationScope("attendance:read"), send(service.listAttendanceSummaries));

  // Leave reports & balances
  router.get("/leave/balances", requireIntegrationScope("leave:read"), send(service.listLeaveBalances));
  router.get("/leave/requests", requireIntegrationScope("leave:read"), send(service.listLeaveRequests));

  // Organization reports (attendance + leave presets)
  router.get("/reports/:preset.csv", requireReportPresetScope, async (req, res, next) => {
    try {
      const { result, csv } = await service.exportPresetReportCsv(req, req.params.preset);
      res
        .type("text/csv")
        .set("Content-Disposition", `attachment; filename=${req.tenantId}-${req.params.preset}-${result.from}-to-${result.to}.csv`)
        .send(csv);
    } catch (error) {
      next(error);
    }
  });
  router.get("/reports/:preset", requireReportPresetScope, async (req, res, next) => {
    try {
      res.json(await service.runPresetReport(req, req.params.preset));
    } catch (error) {
      next(error);
    }
  });

  app.use("/api/v1/integrations/v1", router);
};
