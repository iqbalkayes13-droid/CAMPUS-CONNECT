import { NextResponse } from "next/server";
import prisma from "@/lib/db";

export async function GET() {
  const [universities, departments] = await Promise.all([
    prisma.university.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.department.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
  ]);

  return NextResponse.json({ universities, departments }, { status: 200 });
}
