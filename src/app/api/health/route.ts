import { connection } from "next/server";
import { getDb } from "@/server/db/client";
import { handle } from "@/server/http";

export async function GET() {
  // Must run outside handle(): during prerendering it rejects on purpose, and handle() would log that as an error.
  await connection();
  return handle(async () => {
    await getDb();
    return Response.json({ status: "ok" });
  });
}
