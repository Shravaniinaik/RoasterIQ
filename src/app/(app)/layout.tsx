import React from "react";
import { loadWorkspaceDataset } from "@/lib/db/store";
import { WorkspaceProvider } from "@/components/WorkspaceProvider";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function AppGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { mode, dataset } = await loadWorkspaceDataset();
  return (
    <WorkspaceProvider initialDataset={dataset} initialStorageMode={mode}>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
