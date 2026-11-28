import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await params;

    if (!filename || !/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$/.test(filename)) {
      return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
    }

    const contentType = filename.endsWith(".png") ? "image/png" : "image/jpeg";
    const configuredBase = process.env.VISUALIZER_API_URL?.replace(/\/$/, "");
    const candidateUrls = Array.from(
      new Set(
        configuredBase
          ? [`${configuredBase}/images/${filename}`]
          : process.env.NODE_ENV !== "production"
          ? [`http://127.0.0.1:8000/images/${filename}`]
          : []
      )
    );

    for (const upstreamUrl of candidateUrls) {
      try {
        const res = await fetch(upstreamUrl, {
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });

        if (res.ok) {
          const rawCt = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
          const safeCt = rawCt === "image/png" || rawCt === "image/jpeg" ? rawCt : contentType;
          const arrayBuffer = await res.arrayBuffer();
          return new NextResponse(arrayBuffer, {
            status: 200,
            headers: {
              "Content-Type": safeCt,
              "Cache-Control": "public, max-age=3600, immutable",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
      } catch {
        // Fallback to local filesystem if upstream is unreachable
      }
    }

    const candidatePaths = [
      path.resolve(process.cwd(), "../Backend/visualizer/generated_images", filename),
      path.resolve(process.cwd(), "Backend/visualizer/generated_images", filename),
      path.resolve(process.cwd(), "../../Backend/visualizer/generated_images", filename),
    ];

    for (const localPath of candidatePaths) {
      if (fs.existsSync(localPath)) {
        const fileBuffer = await fs.promises.readFile(localPath);
        return new NextResponse(fileBuffer, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Cache-Control": "public, max-age=3600, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }

    return NextResponse.json({ error: "Visualizer image not found" }, { status: 404 });
  } catch (err) {
    console.error("Visualizer image proxy error:", err);
    return NextResponse.json({ error: "Failed to serve visualizer image" }, { status: 500 });
  }
}
