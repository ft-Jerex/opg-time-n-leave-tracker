import { createHash, timingSafeEqual } from "node:crypto";
import express from "express";
import { parseRecruitmentMonth, readRecruitmentTimeInMonth } from "../services/recruitment-time-in-service.js";

function validBearer(request, secret) {
  const value = request.get("authorization") || "";
  if (typeof secret !== "string" || secret.length < 32 || !/^Bearer [^\s]{32,256}$/.test(value)) return false;
  const expected = createHash("sha256").update(secret).digest();
  const actual = createHash("sha256").update(value.slice(7)).digest();
  return timingSafeEqual(expected, actual);
}

export function recruitmentTimeInRoutes(app, { secret = process.env.RECRUITMENT_TIME_IN_SECRET, readMonth = readRecruitmentTimeInMonth } = {}) {
  const router = express.Router();
  router.use((_req, response, next) => { response.set("Cache-Control", "no-store"); next(); });
  router.get("/", async (request, response) => {
    if (!validBearer(request, secret)) return response.status(401).json({ error: "Unauthorized" });
    if (Object.keys(request.query).length !== 1 || typeof request.query.month !== "string")
      return response.status(400).json({ error: "Invalid month" });
    let month;
    try { month = parseRecruitmentMonth(request.query.month); }
    catch { return response.status(400).json({ error: "Invalid month" }); }
    try { return response.json(await readMonth(month)); }
    catch { return response.status(502).json({ error: "Time In could not be loaded" }); }
  });
  app.use("/api/v1/integrations/recruitment-time-in", router);
}
