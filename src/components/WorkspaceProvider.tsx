"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import type { WorkspaceDataset } from "@/lib/types";
import type { StorageBackendMode } from "@/lib/db/store";

interface WorkspaceContextValue {
  dataset: WorkspaceDataset;
  storageMode: StorageBackendMode;
  refreshing: boolean;
  selectedYear: number;
  selectedMonth: number;
  setMonthYear: (year: number, month: number) => void;
  refresh: () => Promise<void>;
  toast: { tone: "sage" | "critical" | "warn" | "info"; text: string } | null;
  notify: (tone: "sage" | "critical" | "warn" | "info", text: string) => void;
  clearToast: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  initialDataset,
  initialStorageMode,
  children,
}: {
  initialDataset: WorkspaceDataset;
  initialStorageMode: StorageBackendMode;
  children: React.ReactNode;
}) {
  const [dataset, setDataset] = useState<WorkspaceDataset>(initialDataset);
  const [storageMode, setStorageMode] = useState<StorageBackendMode>(initialStorageMode);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedYear, setSelectedYear] = useState(2026);
  const [selectedMonth, setSelectedMonth] = useState(12);
  const [toast, setToast] = useState<WorkspaceContextValue["toast"]>(null);

  const notify = useCallback(
    (tone: "sage" | "critical" | "warn" | "info", text: string) => {
      setToast({ tone, text });
    },
    []
  );

  const clearToast = useCallback(() => setToast(null), []);

  const setMonthYear = useCallback((year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/workspace", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && data.dataset) {
        setDataset(data.dataset);
        if (data.storage_mode) setStorageMode(data.storage_mode);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        dataset,
        storageMode,
        refreshing,
        selectedYear,
        selectedMonth,
        setMonthYear,
        refresh,
        toast,
        notify,
        clearToast,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider");
  }
  return ctx;
}
