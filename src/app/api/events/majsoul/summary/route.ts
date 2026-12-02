import { NextResponse } from "next/server";
import { getMajsoulSummary } from "@/lib/majsoul";

export const dynamic = "force-dynamic";

export async function GET() {
  const summary = await getMajsoulSummary();
  return NextResponse.json(summary);
}
