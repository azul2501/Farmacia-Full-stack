"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/features/auth/context/session-context";
import { paymentMethodLabels } from "@/features/shared/utils/formatters";

export type SaleDetail = {
  id: string;
  number: string;
  sold_at: string;
  branch_name: string;
  branch_address?: string;
  branch_phone?: string;
  cashier_name: string;
  customer_name: string | null;
  subtotal: string;
  discount_total: string;
  total: string;
  change_total: string;
  balance_due?: string;
  notes: string;
  items: Array<{ id: string; product_name: string; presentation: string; batch_number: string | null; quantity: string; unit_price: string; discount: string; line_total: string }>;
  payments: Array<{ id: string; method: string; amount: string; received_amount: string | null; reference: string }>;
};

export type TicketPaper = "thermal" | "a4";

const PAPER_KEY = "botica.ticket-paper";
const AUTO_PRINT_KEY = "botica.ticket-auto-print";

// Preferencias de la PC de la caja: se guardan en el navegador, no en el servidor.
export function readTicketPaper(): TicketPaper {
  try {
    return window.localStorage.getItem(PAPER_KEY) === "a4" ? "a4" : "thermal";
  } catch {
    return "thermal";
  }
}

export function saveTicketPaper(paper: TicketPaper) {
  try {
    window.localStorage.setItem(PAPER_KEY, paper);
  } catch {
    // Sin almacenamiento (modo privado): se usa 80 mm.
  }
}

export function readAutoPrint(): boolean {
  try {
    return window.localStorage.getItem(AUTO_PRINT_KEY) !== "false";
  } catch {
    return true;
  }
}

export function saveAutoPrint(enabled: boolean) {
  try {
    window.localStorage.setItem(AUTO_PRINT_KEY, String(enabled));
  } catch {
    // Sin almacenamiento: vuelve al valor por defecto (imprimir).
  }
}

export const ticketPaperLabels: Record<TicketPaper, string> = { thermal: "Térmica 80 mm", a4: "A4" };

function money(value: string) {
  return new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));
}

function integer(value: string) {
  return Math.round(Number(value)).toLocaleString("es-PE");
}

export function SaleDocument({ sale, paper }: { sale: SaleDetail; paper: TicketPaper }) {
  const { company } = useSession();
  const tradeName = company?.tradeName || company?.legalName || "Botica Farma";
  const legalName = company?.legalName && company.legalName !== tradeName ? company.legalName : "";
  return (
    <article className={`sale-document paper-${paper}`}>
      <header>
        <img src="/legacy/logo/logo.png" alt="" />
        <h1>{tradeName}</h1>
        {legalName ? <p>{legalName}</p> : null}
        {company?.taxId ? <p>RUC {company.taxId}</p> : null}
        {sale.branch_address ? <p>{sale.branch_address}</p> : <p>{sale.branch_name}</p>}
        {sale.branch_phone ? <p>Tel. {sale.branch_phone}</p> : null}
        <strong>NOTA DE VENTA {sale.number}</strong>
      </header>
      <dl className="sale-print-meta">
        <div><dt>Fecha</dt><dd>{new Date(sale.sold_at).toLocaleString("es-PE")}</dd></div>
        <div><dt>Cajero</dt><dd>{sale.cashier_name}</dd></div>
        <div><dt>Cliente</dt><dd>{sale.customer_name ?? "Público general"}</dd></div>
      </dl>
      <table>
        <thead><tr><th>Producto</th><th>Cant.</th><th>P. unit.</th><th>Total</th></tr></thead>
        <tbody>{sale.items.map((item) => <tr key={item.id}><td>{item.product_name}<small>{item.presentation}{item.batch_number ? ` / Lote ${item.batch_number}` : ""}</small></td><td>{integer(item.quantity)}</td><td>{money(item.unit_price)}</td><td>{money(item.line_total)}</td></tr>)}</tbody>
      </table>
      <dl className="sale-print-totals">
        <div><dt>Subtotal</dt><dd>S/ {money(sale.subtotal)}</dd></div>
        {Number(sale.discount_total) > 0 ? <div><dt>Descuento</dt><dd>S/ {money(sale.discount_total)}</dd></div> : null}
        <div className="total"><dt>Total</dt><dd>S/ {money(sale.total)}</dd></div>
        {sale.payments.map((payment) => <div key={payment.id}><dt>{paymentMethodLabels[payment.method] ?? payment.method}</dt><dd>S/ {money(payment.received_amount ?? payment.amount)}</dd></div>)}
        {Number(sale.change_total) > 0 ? <div><dt>Vuelto</dt><dd>S/ {money(sale.change_total)}</dd></div> : null}
      </dl>
      {sale.notes ? <p className="sale-print-notes">{sale.notes}</p> : null}
      <footer>Gracias por su compra.</footer>
    </article>
  );
}

function waitForImages(root: HTMLElement) {
  const pending = Array.from(root.querySelectorAll("img")).filter((image) => !image.complete);
  return Promise.all(pending.map((image) => new Promise<void>((resolve) => {
    image.addEventListener("load", () => resolve(), { once: true });
    image.addEventListener("error", () => resolve(), { once: true });
  })));
}

/**
 * Imprime la nota en la misma pestaña: dibuja el ticket fuera de la vista y abre la impresión del navegador.
 * Con Chrome abierto con --kiosk-printing, sale directo a la impresora predeterminada sin preguntar.
 */
function TicketPrintPortal({ sale, paper, onDone }: { sale: SaleDetail; paper: TicketPaper; onDone: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let cancelled = false;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      document.body.classList.remove("is-printing-ticket");
      window.removeEventListener("afterprint", finish);
      onDoneRef.current();
    };
    void (async () => {
      if (rootRef.current) await waitForImages(rootRef.current);
      if (cancelled) return;
      document.body.classList.add("is-printing-ticket");
      window.addEventListener("afterprint", finish);
      window.print();
      // Si el navegador no avisa con afterprint, se limpia igual (en pantalla el ticket nunca se ve).
      window.setTimeout(finish, 60_000);
    })();
    return () => {
      cancelled = true;
      document.body.classList.remove("is-printing-ticket");
      window.removeEventListener("afterprint", finish);
    };
  }, []);

  return createPortal(<div className="print-portal" ref={rootRef}><SaleDocument sale={sale} paper={paper} /></div>, document.body);
}

export function useSalePrinter() {
  const [job, setJob] = useState<{ sale: SaleDetail; paper: TicketPaper; key: number } | null>(null);
  const printSale = useCallback((sale: SaleDetail) => setJob({ sale, paper: readTicketPaper(), key: Date.now() }), []);
  const done = useCallback(() => setJob(null), []);
  const printPortal = job ? <TicketPrintPortal key={job.key} sale={job.sale} paper={job.paper} onDone={done} /> : null;
  return { printSale, printPortal, printing: Boolean(job) };
}
