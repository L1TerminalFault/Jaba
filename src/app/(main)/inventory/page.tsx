"use client";

import { useEffect, useState, Suspense, useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  listOutputProductsAction,
  listRawMaterialsAction,
  listDepartmentsAction,
  listFloorStocksAction,
} from "@/lib/demo-actions";
import { usePermissions } from "@/lib/rbac-client";
import { usePolling, DEFAULT_POLLING_INTERVAL_MS } from "@/lib/polling";
import type {
  OutputProductDTO,
  RawMaterialDTO,
  DepartmentDTO,
  ProductionFloorStockDTO,
} from "@/types";
import InventoryHeader, {
  type InventoryTab,
  type InventoryOperationTab,
} from "./components/InventoryHeader";
import MaterialStockList from "./components/MaterialStockList";
import DepartmentFloorStockList from "./components/DepartmentFloorStockList";
import QuickPurchaseModal from "./components/QuickPurchaseModal";
import BatchPurchaseModal from "./components/BatchPurchaseModal";
import BatchTransferModal, {
  BatchTransferForm,
} from "./components/BatchTransferModal";
import BatchProductionModal, {
  BatchProductionForm,
} from "./components/BatchProductionModal";
import LogCarryoverModal, {
  LogCarryoverForm,
} from "./components/LogCarryoverModal";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  loadingInventory: "Loading inventory stock balances...",
  loadingPage: "Loading inventory...",
  verifyingAccess: "Verifying access permissions...",
};

function InventoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { permissions, isLoading: rbacLoading } = usePermissions();

  const paramTab = searchParams.get("tab") as InventoryTab | null;
  const initialTab: InventoryTab =
    paramTab === "departments" || paramTab === "warehouse"
      ? paramTab
      : "warehouse";

  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);

  const [products, setProducts] = useState<OutputProductDTO[]>([]);
  const [materials, setMaterials] = useState<RawMaterialDTO[]>([]);
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [floorStocks, setFloorStocks] = useState<ProductionFloorStockDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [purchaseMaterial, setPurchaseMaterial] =
    useState<RawMaterialDTO | null>(null);

  const [showBatchPurchase, setShowBatchPurchase] = useState(false);
  const [showBatchTransfer, setShowBatchTransfer] = useState(false);
  const [showBatchProduction, setShowBatchProduction] = useState(false);
  const [showLogCarryover, setShowLogCarryover] = useState(false);

  const allowedOperations = useMemo<InventoryOperationTab[]>(() => {
    const ops: InventoryOperationTab[] = [];
    if (permissions.canDispatchMaterials) ops.push("issue");
    if (permissions.canProduce) ops.push("produce");
    if (permissions.canManageCarryover) ops.push("carryover");
    return ops;
  }, [
    permissions.canDispatchMaterials,
    permissions.canProduce,
    permissions.canManageCarryover,
  ]);

  const [activeOperation, setActiveOperation] =
    useState<InventoryOperationTab>("issue");

  const effectiveOperation: InventoryOperationTab | undefined =
    allowedOperations.includes(activeOperation)
      ? activeOperation
      : allowedOperations[0];

  const fetchData = useCallback(
    async (silent = false) => {
      if (rbacLoading || !permissions.canViewInventory) return;

      if (!silent) setLoading(true);
      const [prodRes, matRes, deptRes, floorRes] = await Promise.all([
        listOutputProductsAction({ limit: 100 }),
        listRawMaterialsAction({ limit: 100 }),
        listDepartmentsAction({ limit: 100 }),
        listFloorStocksAction(),
      ]);

      if (prodRes.success && prodRes.data) {
        setProducts(prodRes.data.items);
      }
      if (matRes.success && matRes.data) {
        setMaterials(matRes.data.items);
      }
      if (deptRes.success && deptRes.data) {
        setDepartments(deptRes.data.items);
      }
      if (floorRes.success && floorRes.data) {
        setFloorStocks(floorRes.data);
      }
      if (!silent) setLoading(false);
    },
    [rbacLoading, permissions.canViewInventory],
  );

  useEffect(() => {
    if (rbacLoading) return;

    if (!permissions.canViewInventory) {
      router.replace("/settings");
    }
  }, [rbacLoading, permissions.canViewInventory, router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  usePolling(() => fetchData(true), {
    intervalMs: DEFAULT_POLLING_INTERVAL_MS,
    enabled: !rbacLoading && permissions.canViewInventory,
  });

  if (rbacLoading || !permissions.canViewInventory) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
        <p className="text-xs text-theme-text/60">{STRINGS.verifyingAccess}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <InventoryHeader
        activeTab={activeTab}
        onTabChange={setActiveTab}
        activeOperation={effectiveOperation}
        onOperationChange={setActiveOperation}
        onOpenBatchPurchase={() => setShowBatchPurchase(true)}
        onOpenBatchTransfer={() => setShowBatchTransfer(true)}
        onOpenBatchProduction={() => setShowBatchProduction(true)}
        onOpenLogCarryover={() => setShowLogCarryover(true)}
      />

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-theme-text/60">
            {STRINGS.loadingInventory}
          </p>
        </div>
      ) : (
        <>
          {effectiveOperation && (
            <div className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-5 sm:p-6 backdrop-blur-xl shadow-xl">
              {effectiveOperation === "issue" && (
                <BatchTransferForm
                  departments={departments}
                  materials={materials}
                  onSuccess={fetchData}
                  inline
                />
              )}
              {effectiveOperation === "produce" && (
                <BatchProductionForm
                  departments={departments}
                  products={products}
                  floorStocks={floorStocks}
                  onSuccess={fetchData}
                  inline
                />
              )}
              {effectiveOperation === "carryover" && (
                <LogCarryoverForm
                  departments={departments}
                  products={products}
                  onSuccess={fetchData}
                  inline
                />
              )}
            </div>
          )}
      
          {(!effectiveOperation || permissions.canViewLogs) &&
            (activeTab === "warehouse" ? (
              <MaterialStockList
                materials={materials}
                onRecordPurchase={(mat) => {
                  if (permissions.canPurchaseRawMaterials) setPurchaseMaterial(mat);
                }}
              />
            ) : (
              <DepartmentFloorStockList
                floorStocks={floorStocks}
                departments={departments}
              />
            ))}
        </>
      )}

      {permissions.canPurchaseRawMaterials && (
        <>
          <QuickPurchaseModal
            material={purchaseMaterial}
            onClose={() => setPurchaseMaterial(null)}
            onSuccess={fetchData}
          />
          <BatchPurchaseModal
            isOpen={showBatchPurchase}
            materials={materials}
            onClose={() => setShowBatchPurchase(false)}
            onSuccess={fetchData}
          />
        </>
      )}

      {permissions.canDispatchMaterials && (
        <BatchTransferModal
          isOpen={showBatchTransfer}
          departments={departments}
          materials={materials}
          onClose={() => setShowBatchTransfer(false)}
          onSuccess={fetchData}
        />
      )}

      {permissions.canProduce && (
        <BatchProductionModal
          isOpen={showBatchProduction}
          departments={departments}
          products={products}
          floorStocks={floorStocks}
          onClose={() => setShowBatchProduction(false)}
          onSuccess={fetchData}
        />
      )}

      {permissions.canManageCarryover && (
        <LogCarryoverModal
          isOpen={showLogCarryover}
          departments={departments}
          products={products}
          onClose={() => setShowLogCarryover(false)}
          onSuccess={fetchData}
        />
      )}
    </div>
  );
}

export default function InventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 text-center text-xs text-theme-text/50">
          {STRINGS.loadingPage}
        </div>
      }
    >
      <InventoryContent />
    </Suspense>
  );
}
