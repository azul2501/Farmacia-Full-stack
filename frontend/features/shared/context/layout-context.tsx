"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

type LayoutContextValue = {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  toggleSidebar: () => void;
  openMobileSidebar: () => void;
  closeMobileSidebar: () => void;
};

const LayoutContext = createContext<LayoutContextValue | null>(null);

export function LayoutProvider({ children }: { children: React.ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Funciones estables: si cambiaran al abrir el menú, el efecto del Sidebar que lo cierra al cambiar de
  // página se volvería a ejecutar y el menú del celular se cerraría en el mismo instante en que se abre.
  const toggleSidebar = useCallback(() => setSidebarCollapsed((current) => !current), []);
  const openMobileSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  const value = useMemo<LayoutContextValue>(
    () => ({ sidebarCollapsed, mobileSidebarOpen, toggleSidebar, openMobileSidebar, closeMobileSidebar }),
    [closeMobileSidebar, mobileSidebarOpen, openMobileSidebar, sidebarCollapsed, toggleSidebar],
  );

  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

export function useAppLayout() {
  const context = useContext(LayoutContext);
  if (!context) throw new Error("useAppLayout debe usarse dentro de LayoutProvider");
  return context;
}
