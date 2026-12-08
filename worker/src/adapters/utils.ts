import type { MonitoringTarget } from "@showwatch/shared";

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "of",
  "in",
  "at",
  "cinema",
  "cinemas",
  "multiplex",
  "theatre",
  "theater",
  "screen",
  "screens",
  "mall",
  "road",
  "near",
]);

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function slugifyCity(city: string): string {
  const norm = normalizeText(city);
  const aliases: Record<string, string> = {
    bangalore: "bengaluru",
    bengaluru: "bengaluru",
    delhi: "delhi-ncr",
    "new delhi": "delhi-ncr",
    ncr: "delhi-ncr",
    mumbai: "mumbai",
    chennai: "chennai",
    hyderabad: "hyderabad",
    pune: "pune",
    kolkata: "kolkata",
    kochi: "kochi",
    ahmedabad: "ahmedabad",
  };
  return aliases[norm] ?? norm.replace(/\s+/g, "-");
}

export function slugifyMovieTitle(title: string): string {
  return normalizeText(title).replace(/\s+/g, "-");
}

export function matchesMovieTitle(candidate: string, target: string): boolean {
  const cNorm = normalizeText(candidate);
  const tNorm = normalizeText(target);
  if (!cNorm || !tNorm) return false;
  if (cNorm === tNorm) return true;

  const cTokens = cNorm.split(" ").filter(Boolean);
  const tTokens = tNorm.split(" ").filter(Boolean);
  if (tTokens.length === 0) return false;

  // Every significant token of target must appear in candidate,
  // and lengths shouldn't diverge wildly (avoid matching "Avatar" to "Avatar The Way of Water Part 3 Documentary")
  const cSet = new Set(cTokens);
  const allTargetPresent = tTokens.every((t) => cSet.has(t));
  if (!allTargetPresent) return false;

  return cTokens.length <= tTokens.length + 2;
}

export function extractSignificantTokens(value: string): string[] {
  return normalizeText(value)
    .split(" ")
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

export function matchesTheatre(
  candidateName: string,
  candidateAddress: string | undefined | null,
  targetName: string,
  targetLocation?: string | null,
  targetCity?: string
): boolean {
  const cNameNorm = normalizeText(candidateName);
  const tNameNorm = normalizeText(targetName);
  if (!cNameNorm || !tNameNorm) return false;

  const combinedCandidate = normalizeText(
    `${candidateName} ${candidateAddress ?? ""}`
  );

  // If city is provided and candidate explicitly contains a different city check isn't needed if city page was fetched,
  // but check significant theatre tokens carefully so "PVR Orion Mall" does NOT match "PVR Forum Mall".
  const targetTokens = extractSignificantTokens(targetName);
  if (targetTokens.length === 0) return false;

  const candidateTokenSet = new Set(normalizeText(candidateName).split(" "));
  const combinedTokenSet = new Set(combinedCandidate.split(" "));

  // All non-chain specific tokens (like "orion", "forum", "phoenix", "vega", "nexus") must appear in candidate name/address
  const matchedCount = targetTokens.filter((tok) =>
    combinedTokenSet.has(tok)
  ).length;

  // Require all target tokens if <= 3 tokens, or >= 80% with at least the distinguishing non-brand tokens
  const brandWords = new Set(["pvr", "inox", "cinepolis", "miraj", "carnival", "imax"]);
  const distinctiveTargetTokens = targetTokens.filter((t) => !brandWords.has(t));

  if (distinctiveTargetTokens.length > 0) {
    const allDistinctivePresent = distinctiveTargetTokens.every(
      (t) => candidateTokenSet.has(t) || combinedTokenSet.has(t)
    );
    if (!allDistinctivePresent) return false;
  }

  // Also ensure if target specifies a chain brand ("pvr", "inox", "cinepolis"), candidate matches brand (treating PVR/INOX as merged group)
  const targetBrands = targetTokens.filter((t) => brandWords.has(t));
  if (targetBrands.length > 0) {
    const hasBrandMatch = targetBrands.some((b) => {
      if (b === "pvr" || b === "inox") {
        return candidateTokenSet.has("pvr") || candidateTokenSet.has("inox");
      }
      return candidateTokenSet.has(b);
    });
    if (!hasBrandMatch) return false;
  }

  if (matchedCount < targetTokens.length && distinctiveTargetTokens.length === 0) {
    return false;
  }

  if (targetLocation && targetLocation.trim().length > 0) {
    const locTokens = extractSignificantTokens(targetLocation);
    if (locTokens.length > 0) {
      const hasLocationMatch = locTokens.some((lt) => combinedTokenSet.has(lt));
      if (!hasLocationMatch) return false;
    }
  }

  if (targetCity && candidateAddress) {
    const cityAliases: Record<string, string[]> = {
      bengaluru: ["bengaluru", "bangalore"],
      bangalore: ["bengaluru", "bangalore"],
      "delhi ncr": ["delhi", "new delhi", "gurugram", "gurgaon", "noida", "greater noida", "faridabad", "ghaziabad"],
      delhi: ["delhi", "new delhi", "gurugram", "gurgaon", "noida", "greater noida", "faridabad", "ghaziabad"],
      mumbai: ["mumbai", "navi mumbai", "thane"],
      chennai: ["chennai"],
      hyderabad: ["hyderabad", "secunderabad"],
      pune: ["pune", "pimpri"],
      kolkata: ["kolkata", "howrah"],
      kochi: ["kochi", "ernakulam"],
      ahmedabad: ["ahmedabad", "gandhinagar"],
    };
    const normCity = normalizeText(targetCity);
    const acceptableCities = cityAliases[normCity] ?? [normCity];
    const addrLower = normalizeText(candidateAddress);
    const nameLower = normalizeText(candidateName);
    const hasTargetCity = acceptableCities.some(
      (c) => addrLower.includes(c) || nameLower.includes(c)
    );
    if (!hasTargetCity && addrLower.length > 10) {
      const otherMajorCities = Object.values(cityAliases)
        .flat()
        .filter((c) => !acceptableCities.includes(c));
      if (otherMajorCities.some((other) => addrLower.includes(other))) {
        return false;
      }
    }
  }

  return true;
}

export function matchesLanguage(
  candidateLang: string | undefined | null,
  targetLang: string | undefined | null
): boolean {
  if (!targetLang || !targetLang.trim()) return true;
  if (!candidateLang || !candidateLang.trim()) return false;
  return normalizeText(candidateLang) === normalizeText(targetLang);
}

export function matchesFormat(
  candidateFormat: string | undefined | null,
  targetFormat: string | undefined | null
): boolean {
  if (!targetFormat || !targetFormat.trim()) return true;
  if (!candidateFormat || !candidateFormat.trim()) return false;

  const cNorm = normalizeText(candidateFormat);
  const tNorm = normalizeText(targetFormat);
  if (cNorm === tNorm) return true;

  const cTokens = new Set(cNorm.split(" "));
  const tTokens = tNorm.split(" ").filter(Boolean);
  // e.g. target "IMAX" matches "IMAX 3D" or "IMAX 2D"; target "3D" matches "IMAX 3D";
  // target "2D" does NOT match "3D"
  return tTokens.every((t) => cTokens.has(t));
}

export function matchesTargetDate(
  showDateIso: string | undefined | null,
  target: MonitoringTarget
): boolean {
  if (!showDateIso || !/^\d{4}-\d{2}-\d{2}/.test(showDateIso)) return false;
  const dateOnly = showDateIso.slice(0, 10);

  if (target.dateRangeStart && target.dateRangeEnd) {
    return dateOnly >= target.dateRangeStart && dateOnly <= target.dateRangeEnd;
  }
  return dateOnly === target.targetDate;
}

export function detectAntiBotOrCaptchaHtml(
  httpStatus: number,
  html: string
): { blocked: boolean; reason?: string; rateLimited: boolean } {
  if (httpStatus === 429) {
    return { blocked: true, reason: "HTTP 429 Too Many Requests", rateLimited: true };
  }
  if (httpStatus === 403) {
    return {
      blocked: true,
      reason: "HTTP 403 Forbidden (edge/WAF access restriction)",
      rateLimited: false,
    };
  }
  const sample = html.slice(0, 20000);
  if (
    /Attention Required!\s*\|\s*Cloudflare/i.test(sample) ||
    /cf-browser-verification|__cf_chl_|\/cdn-cgi\/challenge-platform/i.test(sample) ||
    /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(sample)
  ) {
    return {
      blocked: true,
      reason: "Cloudflare anti-bot challenge detected",
      rateLimited: false,
    };
  }
  if (/g-recaptcha|h-captcha|captcha-delivery|px-captcha/i.test(sample)) {
    return {
      blocked: true,
      reason: "CAPTCHA challenge page detected",
      rateLimited: false,
    };
  }
  return { blocked: false, rateLimited: false };
}

export async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  userAgent: string
): Promise<{ status: number; body: string; finalUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": userAgent,
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9",
      },
      redirect: "follow",
    });
    const body = await resp.text();
    return { status: resp.status, body, finalUrl: resp.url };
  } finally {
    clearTimeout(timer);
  }
}

interface CachedFetchEntry {
  fetchedAt: number;
  response: { status: number; body: string; finalUrl: string };
}

const HTTP_CACHE_TTL_MS = 60_000;
const httpResponseCache = new Map<string, CachedFetchEntry>();
const inFlightFetches = new Map<
  string,
  Promise<{ status: number; body: string; finalUrl: string }>
>();

export function clearHttpFetchCache(): void {
  httpResponseCache.clear();
  inFlightFetches.clear();
}

export async function cachedFetchWithRateLimit(
  url: string,
  timeoutMs: number,
  userAgent: string,
  onBeforeNetworkFetch?: () => Promise<void>,
  ttlMs: number = HTTP_CACHE_TTL_MS
): Promise<{ status: number; body: string; finalUrl: string; fromCache: boolean }> {
  const now = Date.now();
  const cached = httpResponseCache.get(url);
  if (cached && now - cached.fetchedAt < ttlMs) {
    return { ...cached.response, fromCache: true };
  }

  const existingPromise = inFlightFetches.get(url);
  if (existingPromise) {
    const res = await existingPromise;
    return { ...res, fromCache: true };
  }

  const promise = (async () => {
    if (onBeforeNetworkFetch) {
      await onBeforeNetworkFetch();
    }
    const res = await fetchWithTimeout(url, timeoutMs, userAgent);
    if (res.status >= 200 && res.status < 300) {
      httpResponseCache.set(url, { fetchedAt: Date.now(), response: res });
    }
    return res;
  })();

  inFlightFetches.set(url, promise);
  try {
    const res = await promise;
    return { ...res, fromCache: false };
  } finally {
    inFlightFetches.delete(url);
  }
}

