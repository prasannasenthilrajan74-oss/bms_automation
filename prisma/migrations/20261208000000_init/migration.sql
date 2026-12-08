-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('BOOKMYSHOW', 'PVR_INOX', 'DISTRICT', 'TICKETNEW');

-- CreateEnum
CREATE TYPE "TrackerLifecycleStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "MonitoringStatus" AS ENUM ('WAITING', 'OPEN', 'UNKNOWN', 'ERROR', 'PAUSED', 'UNSUPPORTED');

-- CreateEnum
CREATE TYPE "MappingStatus" AS ENUM ('VERIFIED', 'UNVERIFIED', 'MANUAL_URL', 'UNSUPPORTED', 'INVALID');

-- CreateEnum
CREATE TYPE "AvailabilityProcessingState" AS ENUM ('OPEN', 'EMAIL_PENDING', 'EMAIL_SENT', 'EMAIL_FAILED', 'EMAIL_SKIPPED');

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "Owner" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Owner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "alertEmail" TEXT NOT NULL,
    "defaultCity" TEXT NOT NULL DEFAULT 'Bengaluru',
    "defaultIntervalSeconds" INTEGER NOT NULL DEFAULT 120,
    "emailNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "stopAfterFirstAlertDefault" BOOLEAN NOT NULL DEFAULT false,
    "stopAfterTargetDateDefault" BOOLEAN NOT NULL DEFAULT true,
    "logRetentionDays" INTEGER NOT NULL DEFAULT 14,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tracker" (
    "id" TEXT NOT NULL,
    "movieTitle" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "language" TEXT,
    "format" TEXT,
    "targetDate" DATE NOT NULL,
    "dateRangeStart" DATE,
    "dateRangeEnd" DATE,
    "status" "TrackerLifecycleStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentState" "MonitoringStatus" NOT NULL DEFAULT 'WAITING',
    "checkIntervalSeconds" INTEGER NOT NULL DEFAULT 120,
    "stopAfterTargetDate" BOOLEAN NOT NULL DEFAULT true,
    "stopAfterFirstAlert" BOOLEAN NOT NULL DEFAULT false,
    "lastCheckedAt" TIMESTAMP(3),
    "nextCheckAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tracker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackerTheatre" (
    "id" TEXT NOT NULL,
    "trackerId" TEXT NOT NULL,
    "theatreName" TEXT NOT NULL,
    "theatreLocation" TEXT,
    "city" TEXT NOT NULL,

    CONSTRAINT "TrackerTheatre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackerPlatform" (
    "id" TEXT NOT NULL,
    "trackerId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TrackerPlatform_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformTarget" (
    "id" TEXT NOT NULL,
    "trackerId" TEXT NOT NULL,
    "theatreId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "platformMovieId" TEXT,
    "platformTheatreId" TEXT,
    "verifiedBookingUrl" TEXT,
    "mappingStatus" "MappingStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "lastStatus" "MonitoringStatus" NOT NULL DEFAULT 'WAITING',
    "lastCheckedAt" TIMESTAMP(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "backoffUntil" TIMESTAMP(3),

    CONSTRAINT "PlatformTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonitoringLog" (
    "id" TEXT NOT NULL,
    "trackerId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "theatreId" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "MonitoringStatus" NOT NULL,
    "responseTimeMs" INTEGER NOT NULL,
    "errorMessage" TEXT,
    "evidenceReference" TEXT,

    CONSTRAINT "MonitoringLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AvailabilityEvent" (
    "id" TEXT NOT NULL,
    "trackerId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "theatreId" TEXT NOT NULL,
    "targetDate" DATE NOT NULL,
    "previousStatus" "MonitoringStatus" NOT NULL,
    "newStatus" "MonitoringStatus" NOT NULL,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bookingUrl" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "processingState" "AvailabilityProcessingState" NOT NULL DEFAULT 'OPEN',

    CONSTRAINT "AvailabilityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "availabilityEventId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "deliveryStatus" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "providerMessageId" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerHeartbeat" (
    "id" TEXT NOT NULL,
    "workerName" TEXT NOT NULL,
    "lastHeartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activeJobs" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB,

    CONSTRAINT "WorkerHeartbeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Owner_email_key" ON "Owner"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_ownerId_idx" ON "Session"("ownerId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Tracker_status_nextCheckAt_idx" ON "Tracker"("status", "nextCheckAt");

-- CreateIndex
CREATE INDEX "Tracker_targetDate_idx" ON "Tracker"("targetDate");

-- CreateIndex
CREATE INDEX "TrackerTheatre_trackerId_idx" ON "TrackerTheatre"("trackerId");

-- CreateIndex
CREATE INDEX "TrackerPlatform_trackerId_idx" ON "TrackerPlatform"("trackerId");

-- CreateIndex
CREATE UNIQUE INDEX "TrackerPlatform_trackerId_platform_key" ON "TrackerPlatform"("trackerId", "platform");

-- CreateIndex
CREATE INDEX "PlatformTarget_trackerId_platform_idx" ON "PlatformTarget"("trackerId", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformTarget_trackerId_theatreId_platform_key" ON "PlatformTarget"("trackerId", "theatreId", "platform");

-- CreateIndex
CREATE INDEX "MonitoringLog_trackerId_checkedAt_idx" ON "MonitoringLog"("trackerId", "checkedAt" DESC);

-- CreateIndex
CREATE INDEX "MonitoringLog_platform_checkedAt_idx" ON "MonitoringLog"("platform", "checkedAt" DESC);

-- CreateIndex
CREATE INDEX "MonitoringLog_checkedAt_idx" ON "MonitoringLog"("checkedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "AvailabilityEvent_eventKey_key" ON "AvailabilityEvent"("eventKey");

-- CreateIndex
CREATE INDEX "AvailabilityEvent_trackerId_detectedAt_idx" ON "AvailabilityEvent"("trackerId", "detectedAt" DESC);

-- CreateIndex
CREATE INDEX "AvailabilityEvent_detectedAt_idx" ON "AvailabilityEvent"("detectedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_availabilityEventId_key" ON "Notification"("availabilityEventId");

-- CreateIndex
CREATE INDEX "Notification_deliveryStatus_nextRetryAt_idx" ON "Notification"("deliveryStatus", "nextRetryAt");

-- CreateIndex
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkerHeartbeat_workerName_key" ON "WorkerHeartbeat"("workerName");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackerTheatre" ADD CONSTRAINT "TrackerTheatre_trackerId_fkey" FOREIGN KEY ("trackerId") REFERENCES "Tracker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackerPlatform" ADD CONSTRAINT "TrackerPlatform_trackerId_fkey" FOREIGN KEY ("trackerId") REFERENCES "Tracker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformTarget" ADD CONSTRAINT "PlatformTarget_trackerId_fkey" FOREIGN KEY ("trackerId") REFERENCES "Tracker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformTarget" ADD CONSTRAINT "PlatformTarget_theatreId_fkey" FOREIGN KEY ("theatreId") REFERENCES "TrackerTheatre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoringLog" ADD CONSTRAINT "MonitoringLog_trackerId_fkey" FOREIGN KEY ("trackerId") REFERENCES "Tracker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoringLog" ADD CONSTRAINT "MonitoringLog_theatreId_fkey" FOREIGN KEY ("theatreId") REFERENCES "TrackerTheatre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvailabilityEvent" ADD CONSTRAINT "AvailabilityEvent_trackerId_fkey" FOREIGN KEY ("trackerId") REFERENCES "Tracker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvailabilityEvent" ADD CONSTRAINT "AvailabilityEvent_theatreId_fkey" FOREIGN KEY ("theatreId") REFERENCES "TrackerTheatre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_availabilityEventId_fkey" FOREIGN KEY ("availabilityEventId") REFERENCES "AvailabilityEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
