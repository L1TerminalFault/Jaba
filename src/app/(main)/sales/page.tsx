/// Deprecated: Sales route is deprecated along with SaleTransaction and ProductStock.
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function DeprecatedSalesPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/inventory");
  }, [router]);

  return null;
}
