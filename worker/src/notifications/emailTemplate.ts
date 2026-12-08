import {
  PLATFORM_BASE_URLS,
  PLATFORM_DISPLAY_NAMES,
  formatIstDateTime,
  validatePlatformUrl,
  type Platform,
} from "@showwatch/shared";

export interface OpeningEmailParams {
  movieTitle: string;
  theatreName: string;
  city: string;
  platform: Platform;
  showDate: string;
  language?: string | null;
  format?: string | null;
  detectedAt: Date;
  bookingUrl: string | null;
  isDeepLink: boolean;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function resolveSafeBookingLink(
  rawUrl: string | null,
  platform: Platform,
  isDeepLink: boolean
): { url: string; label: string } {
  if (rawUrl) {
    const check = validatePlatformUrl(rawUrl, platform);
    if (check.valid) {
      return {
        url: check.normalizedUrl,
        label: isDeepLink ? "Book Tickets" : "Open Official Platform Page",
      };
    }
  }
  return {
    url: PLATFORM_BASE_URLS[platform],
    label: "Open Official Platform Page",
  };
}

export function buildOpeningEmail(params: OpeningEmailParams): {
  subject: string;
  html: string;
  text: string;
  safeBookingUrl: string;
} {
  const platformName = PLATFORM_DISPLAY_NAMES[params.platform];
  const detectedAtIst = formatIstDateTime(params.detectedAt);
  const languageLabel = params.language?.trim() || "All Languages";
  const formatLabel = params.format?.trim() || "All Formats";
  const safeLink = resolveSafeBookingLink(
    params.bookingUrl,
    params.platform,
    params.isDeepLink
  );

  const subject = `🎟️ Tickets Open! ${params.movieTitle} — ${params.theatreName}`;

  const text = [
    "SHOWWATCH — BOOKING ALERT",
    "",
    "Tickets are now available!",
    "",
    `Movie: ${params.movieTitle}`,
    `Theatre: ${params.theatreName}`,
    `City: ${params.city}`,
    `Platform: ${platformName}`,
    `Show Date: ${params.showDate}`,
    `Language: ${languageLabel}`,
    `Format: ${formatLabel}`,
    "",
    "Booking Status: OPEN",
    "",
    `Detected At: ${detectedAtIst}`,
    "",
    "BOOK TICKETS:",
    safeLink.url,
    "",
    "This alert was automatically generated",
    "by your private ShowWatch tracker.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#09090b;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#18181b;border:1px solid #27272a;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #27272a;background:linear-gradient(135deg,#18181b 0%,#1e1b4b 100%);">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;color:#a5b4fc;text-transform:uppercase;">
                SHOWWATCH — BOOKING ALERT
              </div>
              <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">
                Tickets are now available!
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;width:130px;">Movie</td>
                  <td style="padding:8px 0;color:#ffffff;font-size:14px;font-weight:600;">${escapeHtml(params.movieTitle)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Theatre</td>
                  <td style="padding:8px 0;color:#ffffff;font-size:14px;font-weight:600;">${escapeHtml(params.theatreName)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">City</td>
                  <td style="padding:8px 0;color:#e4e4e7;font-size:14px;">${escapeHtml(params.city)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Platform</td>
                  <td style="padding:8px 0;color:#e4e4e7;font-size:14px;">${escapeHtml(platformName)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Show Date</td>
                  <td style="padding:8px 0;color:#e4e4e7;font-size:14px;">${escapeHtml(params.showDate)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Language</td>
                  <td style="padding:8px 0;color:#e4e4e7;font-size:14px;">${escapeHtml(languageLabel)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Format</td>
                  <td style="padding:8px 0;color:#e4e4e7;font-size:14px;">${escapeHtml(formatLabel)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Booking Status</td>
                  <td style="padding:8px 0;">
                    <span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:#14532d;color:#4ade80;font-size:12px;font-weight:700;letter-spacing:0.05em;">
                      OPEN
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#a1a1aa;font-size:13px;">Detected At</td>
                  <td style="padding:8px 0;color:#e4e4e7;font-size:13px;">${escapeHtml(detectedAtIst)}</td>
                </tr>
              </table>

              <div style="margin-top:24px;text-align:center;">
                <a href="${escapeHtml(safeLink.url)}" target="_blank" rel="noopener noreferrer"
                   style="display:inline-block;padding:14px 28px;background-color:#10b981;color:#052e16;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
                  ${escapeHtml(safeLink.label)}
                </a>
              </div>
              <p style="margin:14px 0 0;font-size:12px;color:#71717a;word-break:break-all;text-align:center;">
                Direct URL: <a href="${escapeHtml(safeLink.url)}" style="color:#818cf8;text-decoration:underline;">${escapeHtml(safeLink.url)}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;border-top:1px solid #27272a;background-color:#111114;font-size:12px;color:#71717a;text-align:center;">
              This alert was automatically generated by your private ShowWatch tracker.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text, safeBookingUrl: safeLink.url };
}
