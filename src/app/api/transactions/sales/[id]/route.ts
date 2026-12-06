/// Deprecated: SaleTransaction endpoints are deprecated.
// import { NextRequest, NextResponse } from "next/server";
// import { getSaleTransactionById, voidSaleTransaction } from "@/db/methods";
// ...

import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { success: false, error: "Sales endpoint is deprecated." },
    { status: 410 },
  );
}

export async function POST() {
  return NextResponse.json(
    { success: false, error: "Sales endpoint is deprecated." },
    { status: 410 },
  );
}
