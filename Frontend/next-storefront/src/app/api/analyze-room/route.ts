import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import crypto from "crypto";

const execFileAsync = promisify(execFile);

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateLimitBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitBuckets.get(ip) || []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateLimitBuckets.set(ip, recent);
  if (rateLimitBuckets.size > 1000) {
    for (const [k, v] of rateLimitBuckets) {
      if (v.every((ts) => ts <= windowStart)) rateLimitBuckets.delete(k);
    }
  }
  return false;
}

async function runLocalCliAnalysis(buffer: Buffer, safeExt: string) {
  if (process.env.NODE_ENV === "production") {
    return null;
  }

  const candidateScripts = [
    path.resolve(process.cwd(), "../Backend/visualizer/cli_analyze.py"),
    path.resolve(process.cwd(), "Backend/visualizer/cli_analyze.py"),
    path.resolve(process.cwd(), "../../Backend/visualizer/cli_analyze.py"),
  ];

  let scriptPath: string | null = null;
  for (const p of candidateScripts) {
    if (fs.existsSync(p)) {
      scriptPath = p;
      break;
    }
  }

  if (!scriptPath) {
    throw new Error("Local visualizer analysis script not found");
  }

  const tmpId = crypto.randomUUID();
  const uploadDir = path.resolve(path.dirname(scriptPath), "generated_images");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const tmpFilePath = path.join(uploadDir, `room_upload_${tmpId}${safeExt}`);

  await fs.promises.writeFile(tmpFilePath, buffer);

  const venvPython = path.resolve(path.dirname(scriptPath), "venv/bin/python3");
  const pythonBin = fs.existsSync(venvPython) ? venvPython : "python3";

  try {
    const { stdout } = await execFileAsync(pythonBin, [scriptPath, tmpFilePath], {
      maxBuffer: 25 * 1024 * 1024,
      timeout: 120000,
    });

    const lines = stdout.trim().split("\n");
    let jsonLine = "";
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith("{") && line.endsWith("}")) {
        jsonLine = line;
        break;
      }
    }
    if (!jsonLine) {
      jsonLine = lines[lines.length - 1];
    }
    return JSON.parse(jsonLine);
  } finally {
    await fs.promises.unlink(tmpFilePath).catch(() => null);
  }
}

function rewriteVisualizerImageUrl(rawUrl: unknown): unknown {
  if (typeof rawUrl !== "string") return rawUrl;
  const parts = rawUrl.split("/");
  const file = parts[parts.length - 1];
  if (/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$/.test(file)) {
    return `/api/visualizer-images/${file}`;
  }
  return rawUrl;
}

export async function POST(req: NextRequest) {
  try {
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        { error: "Too many room analysis requests. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const formData = await req.formData();

    if (formData.has("room_path")) {
      return NextResponse.json(
        { error: "Direct room_path is disabled for security. Please upload a room_image." },
        { status: 400 }
      );
    }

    const file = formData.get("room_image") as File | null;
    if (!file || !(file instanceof Blob) || file.size === 0) {
      return NextResponse.json({ error: "No room image provided" }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Room image exceeds 15 MB upload limit" },
        { status: 413 }
      );
    }

    const rawMime = (file.type || "").toLowerCase();
    const rawExt = path.extname(file.name || "room.jpg").toLowerCase();
    if (rawMime && !ALLOWED_MIME_TYPES.has(rawMime)) {
      return NextResponse.json(
        { error: "Unsupported file type. Please upload a JPEG, PNG, or WebP image." },
        { status: 415 }
      );
    }
    const safeExt = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : ".jpg";

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    if (fileBuffer.length === 0) {
      return NextResponse.json({ error: "Room image buffer is empty" }, { status: 400 });
    }

    // Verify actual image magic bytes (do not rely on spoofable or empty client file.type)
    const isJpeg = fileBuffer.length >= 3 && fileBuffer[0] === 0xff && fileBuffer[1] === 0xd8 && fileBuffer[2] === 0xff;
    const isPng =
      fileBuffer.length >= 8 &&
      fileBuffer[0] === 0x89 &&
      fileBuffer[1] === 0x50 &&
      fileBuffer[2] === 0x4e &&
      fileBuffer[3] === 0x47 &&
      fileBuffer[4] === 0x0d &&
      fileBuffer[5] === 0x0a &&
      fileBuffer[6] === 0x1a &&
      fileBuffer[7] === 0x0a;
    const isWebp =
      fileBuffer.length >= 12 &&
      fileBuffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      fileBuffer.subarray(8, 12).toString("ascii") === "WEBP";

    if (!isJpeg && !isPng && !isWebp) {
      return NextResponse.json(
        { error: "Invalid image file. Only JPEG, PNG, and WebP images are supported." },
        { status: 415 }
      );
    }

    const detectedMime = isPng ? "image/png" : isWebp ? "image/webp" : "image/jpeg";
    const detectedExt = isPng ? ".png" : isWebp ? ".webp" : ".jpg";
    const verifiedFilename = `room${detectedExt}`;

    const inpaintExisting = formData.get("inpaint_existing_rug") === "true" ? "true" : "false";
    const configuredUrl = process.env.VISUALIZER_API_URL?.replace(/\/$/, "");
    const candidateEndpoints = configuredUrl
      ? [`${configuredUrl}/api/analyze-room`]
      : process.env.NODE_ENV !== "production"
      ? ["http://127.0.0.1:8000/api/analyze-room"]
      : [];

    let analysis: Record<string, unknown> | null = null;

    for (const endpoint of candidateEndpoints) {
      try {
        const upstreamForm = new FormData();
        const blob = new Blob([fileBuffer], { type: detectedMime });
        upstreamForm.append("room_image", blob, verifiedFilename);
        upstreamForm.append("inpaint_existing_rug", inpaintExisting);

        const internalKey = process.env.INTERNAL_API_SECRET?.trim();
        const upstreamRes = await fetch(endpoint, {
          method: "POST",
          headers: internalKey ? { "x-internal-api-key": internalKey } : undefined,
          body: upstreamForm,
          signal: AbortSignal.timeout(90000),
        });

        if (upstreamRes.ok) {
          analysis = await upstreamRes.json();
          break;
        }
        console.warn(`Visualizer upstream returned HTTP ${upstreamRes.status} at ${endpoint}`);
      } catch (upstreamErr) {
        console.warn(`Visualizer upstream request failed at ${endpoint}:`, upstreamErr);
      }
    }

    if (!analysis) {
      try {
        analysis = await runLocalCliAnalysis(fileBuffer, detectedExt || safeExt);
      } catch (cliErr) {
        console.error("Local visualizer CLI runner failed:", cliErr);
      }
    }

    if (!analysis || typeof analysis !== "object") {
      return NextResponse.json(
        {
          error: "The AI visualizer service is currently unavailable. Please try again shortly.",
        },
        { status: 503 }
      );
    }

    analysis.occlusion_mask_url = rewriteVisualizerImageUrl(analysis.occlusion_mask_url);
    analysis.floor_support_mask_url = rewriteVisualizerImageUrl(analysis.floor_support_mask_url);
    analysis.debug_overlay_url = rewriteVisualizerImageUrl(analysis.debug_overlay_url);
    analysis.clean_floor_url = rewriteVisualizerImageUrl(analysis.clean_floor_url);

    return NextResponse.json(analysis);
  } catch (err) {
    console.error("Room analysis route error:", err);
    return NextResponse.json({ error: "Analysis request failed" }, { status: 500 });
  }
}
