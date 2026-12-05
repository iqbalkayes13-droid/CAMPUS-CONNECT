import { NextResponse } from "next/server";
import { generateCsrfToken, setCsrfCookie } from "@/lib/security/csrf";

export async function GET() {
  const csrfToken = generateCsrfToken();
  const response = NextResponse.json(
    { csrfToken },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
  setCsrfCookie(response, csrfToken);
  return response;
}
