import { Router } from "express";
import type { PrismaClient } from "@prisma/client";

export function createNotificationsRouter(prisma: PrismaClient) {
  const router = Router();

  const fetchNotifications = async (limit: number) => {
    return prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        availabilityEvent: {
          include: {
            tracker: {
              select: {
                id: true,
                movieTitle: true,
                city: true,
                language: true,
                format: true,
              },
            },
            theatre: { select: { id: true, theatreName: true } },
          },
        },
      },
    });
  };

  router.get("/", async (req, res, next) => {
    try {
      const limit = Math.min(Number(req.query.limit ?? 50) || 50, 200);
      const notifications = await fetchNotifications(limit);
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  router.get("/history", async (req, res, next) => {
    try {
      const limit = Math.min(Number(req.query.limit ?? 50) || 50, 200);
      const notifications = await fetchNotifications(limit);
      res.json({ history: notifications });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
