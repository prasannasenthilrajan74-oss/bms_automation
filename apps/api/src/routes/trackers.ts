import { Router } from "express";
import { createTrackerSchema, updateTrackerSchema } from "@showwatch/shared";
import type { TrackerService } from "../services/trackerService.js";
import { validateBody } from "../middleware/validate.js";

export function createTrackersRouter(trackerService: TrackerService) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const trackers = await trackerService.listTrackers();
      res.json({ trackers });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/",
    validateBody(createTrackerSchema),
    async (req, res, next) => {
      try {
        const tracker = await trackerService.createTracker(req.body);
        res.status(201).json({ tracker });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/:id", async (req, res, next) => {
    try {
      const tracker = await trackerService.getTrackerById(String(req.params.id));
      if (!tracker) {
        res.status(404).json({ error: "Tracker not found" });
        return;
      }
      res.json({ tracker });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    "/:id",
    validateBody(updateTrackerSchema),
    async (req, res, next) => {
      try {
        const tracker = await trackerService.updateTracker(
          String(req.params.id),
          req.body
        );
        if (!tracker) {
          res.status(404).json({ error: "Tracker not found" });
          return;
        }
        res.json({ tracker });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete("/:id", async (req, res, next) => {
    try {
      const deleted = await trackerService.deleteTracker(String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: "Tracker not found" });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/pause", async (req, res, next) => {
    try {
      const tracker = await trackerService.pauseTracker(String(req.params.id));
      if (!tracker) {
        res.status(404).json({ error: "Tracker not found" });
        return;
      }
      res.json({ tracker });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/resume", async (req, res, next) => {
    try {
      const tracker = await trackerService.resumeTracker(String(req.params.id));
      if (!tracker) {
        res.status(404).json({ error: "Tracker not found" });
        return;
      }
      res.json({ tracker });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
