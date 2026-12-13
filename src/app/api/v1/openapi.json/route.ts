import { openApiDocument } from "@/lib/openapi";

export function GET(req: Request) {
  return Response.json(openApiDocument(new URL(req.url).origin), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  });
}
