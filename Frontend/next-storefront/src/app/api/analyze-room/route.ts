import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";

const execFileAsync = promisify(execFile);

async function runLocalCliAnalysis(buffer: Buffer, originalName: string) {
  // In production Docker container, Python is not present; only use CLI in development environments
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
  const ext = path.extname(originalName) || ".jpg";
  const uploadDir = path.resolve(path.dirname(scriptPath), "generated_images");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const tmpFilePath = path.join(uploadDir, `room_upload_${tmpId}${ext}`);

  await fs.promises.writeFile(tmpFilePath, buffer);

  try {
    const { stdout } = await execFileAsync("python3", [scriptPath, tmpFilePath], {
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
    try {
      await fs.promises.unlink(tmpFilePath);
    } catch {
      // ignore tmp cleanup error
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    
    // Safely reject arbitrary filesystem paths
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

    const filename = file.name || "room.jpg";
    const fileBuffer = Buffer.from(await file.arrayBuffer());
    if (fileBuffer.length === 0) {
      return NextResponse.json({ error: "Room image buffer is empty" }, { status: 400 });
    }
    const inpaintExisting = formData.get("inpaint_existing_rug") === "true" ? "true" : "false";
    const candidateEndpoints = [
      process.env.VISUALIZER_API_URL ? `${process.env.VISUALIZER_API_URL.replace(/\/$/, "")}/api/analyze-room` : null,
      "http://127.0.0.1:8000/api/analyze-room",
    ].filter(Boolean) as string[];

    let analysis: any = null;

    // 1. Try forwarding to FastAPI visualizer service first
    for (const endpoint of candidateEndpoints) {
      try {
        const upstreamForm = new FormData();
        const blob = new Blob([fileBuffer], { type: file.type || "image/jpeg" });
        upstreamForm.append("room_image", blob, filename);
        upstreamForm.append("inpaint_existing_rug", inpaintExisting);

        const upstreamRes = await fetch(endpoint, {
          method: "POST",
          body: upstreamForm,
          signal: AbortSignal.timeout(60000), // 60s timeout
        });

        if (upstreamRes.ok) {
          analysis = await upstreamRes.json();
          break;
        }
      } catch {
        // Upstream port unavailable or network restricted; silently fallback to CLI
      }
    }

    // 2. Resilient fallback to local Python CLI runner if upstream was unreachable
    if (!analysis) {
      try {
        analysis = await runLocalCliAnalysis(fileBuffer, filename);
      } catch (cliErr: unknown) {
        console.error("Local visualizer CLI runner failed:", cliErr);
      }
    }

    // Defensive check: ensure analysis is a valid object before property access
    if (!analysis || typeof analysis !== "object") {
      return NextResponse.json(
        {
          error: "The AI visualizer service is currently unavailable. Please verify the backend service is running.",
        },
        { status: 503 }
      );
    }

    // Securely rewrite image URLs to use the same-origin proxy
    // /images/mask_xxx.png -> /api/visualizer-images/mask_xxx.png
    if (typeof analysis.occlusion_mask_url === "string") {
      const parts = analysis.occlusion_mask_url.split("/");
      const maskFilename = parts[parts.length - 1];
      if (/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$/.test(maskFilename)) {
        analysis.occlusion_mask_url = `/api/visualizer-images/${maskFilename}`;
      }
    }

    if (typeof analysis.floor_support_mask_url === "string") {
      const parts = analysis.floor_support_mask_url.split("/");
      const supportFilename = parts[parts.length - 1];
      if (/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$/.test(supportFilename)) {
        analysis.floor_support_mask_url = `/api/visualizer-images/${supportFilename}`;
      }
    }

    if (typeof analysis.debug_overlay_url === "string") {
      const parts = analysis.debug_overlay_url.split("/");
      const debugFilename = parts[parts.length - 1];
      if (/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$/.test(debugFilename)) {
        analysis.debug_overlay_url = `/api/visualizer-images/${debugFilename}`;
      }
    }

    if (typeof analysis.clean_floor_url === "string") {
      const parts = analysis.clean_floor_url.split("/");
      const cleanFilename = parts[parts.length - 1];
      if (/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$/.test(cleanFilename)) {
        analysis.clean_floor_url = `/api/visualizer-images/${cleanFilename}`;
      }
    }

    return NextResponse.json(analysis);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Analysis request failed";
    console.error("Room analysis route error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
