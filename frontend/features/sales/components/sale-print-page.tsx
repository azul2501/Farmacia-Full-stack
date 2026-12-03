"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, ApiError } from "@/features/shared/api/client";
import { apiEndpoints } from "@/features/shared/api/endpoints";
import { ErrorState, LoadingState } from "@/features/shared/ui/states/async-state";
import { readTicketPaper, SaleDocument, saveTicketPaper, ticketPaperLabels, type SaleDetail, type TicketPaper } from "./sale-document";

export function SalePrintPage({ saleId }: { saleId: string }) {
  const [paper, setPaper] = useState<TicketPaper>("thermal");
  useEffect(() => setPaper(readTicketPaper()), []);
  const saleQuery = useQuery({
    queryKey: ["sale", saleId],
    queryFn: () => apiRequest<SaleDetail>(`${apiEndpoints.sales}${saleId}/`),
  });
  if (saleQuery.isLoading) return <LoadingState rows={8} />;
  if (saleQuery.error) return <ErrorState message={saleQuery.error instanceof ApiError ? saleQuery.error.message : "No se pudo cargar la venta."} onRetry={() => void saleQuery.refetch()} />;
  const sale = saleQuery.data;
  if (!sale) return null;

  function choosePaper(next: TicketPaper) {
    setPaper(next);
    saveTicketPaper(next);
  }

  return (
    <main className="print-screen">
      <div className="print-toolbar no-print">
        <div className="segmented-control">{(["thermal", "a4"] as const).map((option) => <button type="button" key={option} className={paper === option ? "is-active" : ""} onClick={() => choosePaper(option)}>{ticketPaperLabels[option]}</button>)}</div>
        <button type="button" className="app-button primary" onClick={() => window.print()}><i className="fas fa-print" /> Imprimir</button>
      </div>
      <SaleDocument sale={sale} paper={paper} />
    </main>
  );
}
