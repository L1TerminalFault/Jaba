"use client";

import * as real from "@/actions";
import {
  isDemoMode,
  demoAddMonthlyReportExpense,
  demoCreateCarryover,
  demoCreateDepartment,
  demoCreateDispatch,
  demoCreateOutputProduct,
  demoCreateProduction,
  demoCreatePurchase,
  demoCreateRawMaterial,
  demoDeleteMonthlyReport,
  demoGenerateMonthlyReport,
  demoGetDashboardSummary,
  demoGetSystemLogs,
  demoGetSystemLogStats,
  demoGetTransactionForEdit,
  demoGetTransactionsFeed,
  demoListCarryovers,
  demoListDepartments,
  demoListFloorStocks,
  demoListMonthlyReports,
  demoListOutputProducts,
  demoListRawMaterials,
  demoRemoveMonthlyReportExpense,
  demoResetMonthlyCycle,
  demoSetProductPrice,
  demoSetRawMaterialPrice,
  demoToggleDepartmentStatus,
  demoToggleOutputProductStatus,
  demoToggleRawMaterialStatus,
  demoUpdateCarryoverStatus,
  demoUpdateDepartment,
  demoUpdateOutputProduct,
  demoUpdateRawMaterial,
  demoUpdateTransaction,
  demoVoidTransaction,
} from "@/lib/demo-store";

/**
 * Client-side action router:
 * - When signed out (Demo Mode active), executes entirely in RAM with zero server/DB calls.
 * - When signed in, forwards directly to the real Next.js Server Actions in `@/actions`.
 */

// Raw Materials
export const listRawMaterialsAction: typeof real.listRawMaterialsAction = (params) =>
  isDemoMode() ? demoListRawMaterials(params) : real.listRawMaterialsAction(params);

export const createRawMaterialAction: typeof real.createRawMaterialAction = (input) =>
  isDemoMode() ? demoCreateRawMaterial(input) : real.createRawMaterialAction(input);

export const updateRawMaterialAction: typeof real.updateRawMaterialAction = (id, input) =>
  isDemoMode() ? demoUpdateRawMaterial(id, input) : real.updateRawMaterialAction(id, input);

export const toggleRawMaterialStatusAction: typeof real.toggleRawMaterialStatusAction = (id, isActive) =>
  isDemoMode() ? demoToggleRawMaterialStatus(id, isActive) : real.toggleRawMaterialStatusAction(id, isActive);

export const setRawMaterialPriceAction: typeof real.setRawMaterialPriceAction = (rawMaterialId, unitPrice) =>
  isDemoMode() ? demoSetRawMaterialPrice(rawMaterialId, unitPrice) : real.setRawMaterialPriceAction(rawMaterialId, unitPrice);

// Output Products
export const listOutputProductsAction: typeof real.listOutputProductsAction = (params) =>
  isDemoMode() ? demoListOutputProducts(params) : real.listOutputProductsAction(params);

export const createOutputProductAction: typeof real.createOutputProductAction = (input) =>
  isDemoMode() ? demoCreateOutputProduct(input) : real.createOutputProductAction(input);

export const updateOutputProductAction: typeof real.updateOutputProductAction = (id, input) =>
  isDemoMode() ? demoUpdateOutputProduct(id, input) : real.updateOutputProductAction(id, input);

export const toggleOutputProductStatusAction: typeof real.toggleOutputProductStatusAction = (id, isActive) =>
  isDemoMode() ? demoToggleOutputProductStatus(id, isActive) : real.toggleOutputProductStatusAction(id, isActive);

export const setProductPriceAction: typeof real.setProductPriceAction = (productId, unitPrice) =>
  isDemoMode() ? demoSetProductPrice(productId, unitPrice) : real.setProductPriceAction(productId, unitPrice);

// Departments
export const listDepartmentsAction: typeof real.listDepartmentsAction = (params) =>
  isDemoMode() ? demoListDepartments(params) : real.listDepartmentsAction(params);

export const createDepartmentAction: typeof real.createDepartmentAction = (input) =>
  isDemoMode() ? demoCreateDepartment(input) : real.createDepartmentAction(input);

export const updateDepartmentAction: typeof real.updateDepartmentAction = (id, input) =>
  isDemoMode() ? demoUpdateDepartment(id, input) : real.updateDepartmentAction(id, input);

export const toggleDepartmentStatusAction: typeof real.toggleDepartmentStatusAction = (id, isActive) =>
  isDemoMode() ? demoToggleDepartmentStatus(id, isActive) : real.toggleDepartmentStatusAction(id, isActive);

// Inventory & Floor Stocks
export const listFloorStocksAction: typeof real.listFloorStocksAction = (params) =>
  isDemoMode() ? demoListFloorStocks(params) : real.listFloorStocksAction(params);

// Operational Transactions
export const createRawMaterialTransactionAction: typeof real.createRawMaterialTransactionAction = (input) =>
  isDemoMode() ? demoCreatePurchase(input) : real.createRawMaterialTransactionAction(input);

export const createMaterialDispatchAction: typeof real.createMaterialDispatchAction = (input) =>
  isDemoMode() ? demoCreateDispatch(input) : real.createMaterialDispatchAction(input);

export const createProductionEntryAction: typeof real.createProductionEntryAction = (input) =>
  isDemoMode() ? demoCreateProduction(input) : real.createProductionEntryAction(input);

// Carryovers
export const createDailyCarryoverAction: typeof real.createDailyCarryoverAction = (input) =>
  isDemoMode() ? demoCreateCarryover(input) : real.createDailyCarryoverAction(input);

export const listDailyCarryoversAction: typeof real.listDailyCarryoversAction = (params) =>
  isDemoMode() ? demoListCarryovers(params) : real.listDailyCarryoversAction(params);

export const consumeDailyCarryoverAction: typeof real.consumeDailyCarryoverAction = (id) =>
  isDemoMode() ? demoUpdateCarryoverStatus(id, "CONSUMED") : real.consumeDailyCarryoverAction(id);

export const discardDailyCarryoverAction: typeof real.discardDailyCarryoverAction = (id) =>
  isDemoMode() ? demoUpdateCarryoverStatus(id, "EXPIRED_DISCARDED") : real.discardDailyCarryoverAction(id);

export const voidDailyCarryoverAction: typeof real.voidDailyCarryoverAction = (id) =>
  isDemoMode() ? demoUpdateCarryoverStatus(id, "VOIDED") : real.voidDailyCarryoverAction(id);

// Transactions Feed, Edit & Void
export const getTransactionsFeedAction: typeof real.getTransactionsFeedAction = (params) =>
  isDemoMode() ? demoGetTransactionsFeed(params) : real.getTransactionsFeedAction(params);

export const getTransactionForEditAction: typeof real.getTransactionForEditAction = (input) =>
  isDemoMode() ? demoGetTransactionForEdit(input) : real.getTransactionForEditAction(input);

export const updateTransactionAction: typeof real.updateTransactionAction = (input) =>
  isDemoMode() ? demoUpdateTransaction(input) : real.updateTransactionAction(input);

export const voidTransactionAction: typeof real.voidTransactionAction = (input) =>
  isDemoMode() ? demoVoidTransaction(input) : real.voidTransactionAction(input);

// Dashboard & Reports
export const getDashboardSummaryAction: typeof real.getDashboardSummaryAction = (query) =>
  isDemoMode() ? demoGetDashboardSummary(query) : real.getDashboardSummaryAction(query);

export const listMonthlyReportsAction: typeof real.listMonthlyReportsAction = (params) =>
  isDemoMode() ? demoListMonthlyReports() : real.listMonthlyReportsAction(params);

export const generateMonthlyReportAction: typeof real.generateMonthlyReportAction = () =>
  isDemoMode() ? demoGenerateMonthlyReport() : real.generateMonthlyReportAction();

export const addMonthlyReportExpenseAction: typeof real.addMonthlyReportExpenseAction = (input) =>
  isDemoMode() ? demoAddMonthlyReportExpense(input) : real.addMonthlyReportExpenseAction(input);

export const removeMonthlyReportExpenseAction: typeof real.removeMonthlyReportExpenseAction = (input) =>
  isDemoMode() ? demoRemoveMonthlyReportExpense(input) : real.removeMonthlyReportExpenseAction(input);

export const deleteMonthlyReportAction: typeof real.deleteMonthlyReportAction = (input) =>
  isDemoMode() ? demoDeleteMonthlyReport(input) : real.deleteMonthlyReportAction(input);

export const resetMonthlyCycleAction: typeof real.resetMonthlyCycleAction = (confirmationText) =>
  isDemoMode() ? demoResetMonthlyCycle() : real.resetMonthlyCycleAction(confirmationText);

// System Logs
export const getSystemLogsAction: typeof real.getSystemLogsAction = (params) =>
  isDemoMode() ? demoGetSystemLogs(params) : real.getSystemLogsAction(params);

export const getSystemLogStatsAction: typeof real.getSystemLogStatsAction = () =>
  isDemoMode() ? demoGetSystemLogStats() : real.getSystemLogStatsAction();
