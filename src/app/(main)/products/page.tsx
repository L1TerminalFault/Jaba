/// Deprecated: ProductStock is deprecated; redirecting to /inventory.
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function DeprecatedProductsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/inventory");
  }, [router]);

  return null;
}
