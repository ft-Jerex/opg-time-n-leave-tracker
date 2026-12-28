import express from "express";
import * as service from "../services/organization-report-service.js";
import { send } from "../controllers/resource-controller.js";

export const organizationReportRoutes = (app, requireCapability) => {
  const router = express.Router();
  router.get("/payroll-timesheet.xls", requireCapability("users:write"), async (req, res, next) => {
    try {
      const result = await service.generateMonthlyTimesheet(req);
      res.type("application/vnd.ms-excel").set("Content-Disposition", "attachment; filename=Monthly_Time_Logs.xls").send(result.workbook);
    } catch (error) { next(error); }
  });
  router.get("/:preset.csv", requireCapability("users:write"), async (req, res, next) => {
    try {
      const result = await service.generateReport(req, { all: true });
      const output = service.formatOrganizationReportCsv(req.params.preset, result);
      res.type("text/csv").set("Content-Disposition", `attachment; filename=${req.tenantId}-${req.params.preset}-${result.from}-to-${result.to}.csv`).send(output);
    } catch (error) { next(error); }
  });
  router.get("/:preset", requireCapability("users:write"), send(service.generateReport));
  app.use("/api/v1/reports", router);
};
