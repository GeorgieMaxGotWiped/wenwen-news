import { NextResponse } from "next/server";
import { getActiveUser, isAdminEmail } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getActiveUser();
  if (!user) return NextResponse.json({ user: null });
  return NextResponse.json({
    user: {
      name: user.name,
      email: user.email,
      isAdmin: isAdminEmail(user.email),
      avatar: user.avatar ?? null,
    },
  });
}
