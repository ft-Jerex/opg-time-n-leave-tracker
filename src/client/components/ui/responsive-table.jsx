import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";

export function CardMoreMenu({ label, items, borderless = false }) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, right: 16, openUp: false });
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const visibleItems = (items || []).filter(Boolean);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onViewportChange = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open]);

  if (!visibleItems.length) return null;

  const toggleMenu = (event) => {
    event.stopPropagation();
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const approxHeight = visibleItems.length * 46 + 16;
      const openUp = rect.bottom + approxHeight > window.innerHeight - 16;
      setMenuPos({
        top: openUp ? Math.max(16, rect.top - approxHeight - 6) : rect.bottom + 6,
        right: Math.max(16, window.innerWidth - rect.right),
        openUp,
      });
    }
    setOpen((current) => !current);
  };

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More actions for ${label}`}
        onClick={toggleMenu}
        className={
          borderless
            ? `grid h-9 w-9 shrink-0 place-items-center rounded-[8px] text-[#A3A3A3] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                open ? "bg-white/[0.1] text-white" : ""
              }`
            : `grid h-11 w-11 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] text-[#E5E5E5] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                open ? "border-[#4A4A4A] bg-[#242424] text-white" : ""
              }`
        }
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={`Actions for ${label}`}
          style={{
            position: "fixed",
            top: `${menuPos.top}px`,
            right: `${menuPos.right}px`,
          }}
          className="glass-surface z-50 w-52 max-w-[calc(100vw-2rem)] rounded-[20px] border p-2 text-left text-white shadow-2xl"
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                  item.onSelect?.();
                }}
                className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  item.danger
                    ? "text-[#FCA5A5] hover:bg-red-500/15"
                    : "text-[#F5F5F5] hover:bg-white/10"
                }`}
              >
                {Icon ? (
                  <Icon
                    className={`h-4 w-4 shrink-0 ${item.danger ? "text-[#FCA5A5]" : "text-[#B3B3B3]"}`}
                    aria-hidden="true"
                  />
                ) : null}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function MobileDataCard({
  row,
  columns,
  rowLabel,
  getMobileActions,
  onRowClick,
}) {
  const [expanded, setExpanded] = useState(false);

  const primaryCol = columns.find((col) => col.isPrimary) || columns[0];
  const statusCol = columns.find((col) => col.isStatus);
  const secondaryCols = columns.filter(
    (col) => col !== primaryCol && col !== statusCol && !col.isActions,
  );

  // Tables with > 6 columns keep the 3 most important fields visible and collapse the rest.
  const hasManyColumns = columns.length > 6;
  const visibleSecondaryCols = hasManyColumns
    ? secondaryCols.filter((col) => col.importantOnMobile).slice(0, 1)
    : secondaryCols;
  const initialCount = hasManyColumns
    ? Math.max(1, visibleSecondaryCols.length)
    : secondaryCols.length;
  const coreCols = hasManyColumns
    ? (visibleSecondaryCols.length ? visibleSecondaryCols : secondaryCols.slice(0, initialCount))
    : secondaryCols;
  const extraCols = hasManyColumns
    ? secondaryCols.filter((col) => !coreCols.includes(col))
    : [];

  const actions = getMobileActions ? getMobileActions(row) : [];
  const primaryContent = primaryCol?.renderCardPrimary
    ? primaryCol.renderCardPrimary(row)
    : primaryCol?.render(row);
  const statusContent = statusCol?.renderCardValue
    ? statusCol.renderCardValue(row)
    : statusCol?.render(row);

  return (
    <article
      onClick={
        onRowClick
          ? (event) => {
              if (event.target.closest("button, a, input, select, [role='menu']")) return;
              onRowClick(row);
            }
          : undefined
      }
      className={`rounded-[12px] border border-[#262626] bg-[#121212] p-4 ${
        onRowClick ? "cursor-pointer" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="wrap-anywhere min-w-0 flex-1 text-sm font-semibold text-white">
          {primaryContent}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {statusContent ? <div className="shrink-0">{statusContent}</div> : null}
          {actions.length ? <CardMoreMenu label={rowLabel} items={actions} /> : null}
        </div>
      </div>

      {coreCols.length || (expanded && extraCols.length) ? (
        <dl className="mt-3 space-y-2.5 border-t border-[#1F1F1F] pt-3">
          {coreCols.map((col) => (
            <div key={col.key} className="flex items-baseline justify-between gap-4">
              <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">{col.label}</dt>
              <dd className="wrap-anywhere min-w-0 text-right text-sm text-[#E5E5E5]">
                {col.renderCardValue ? col.renderCardValue(row) : col.render(row)}
              </dd>
            </div>
          ))}
          {expanded
            ? extraCols.map((col) => (
                <div key={col.key} className="flex items-baseline justify-between gap-4">
                  <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">{col.label}</dt>
                  <dd className="wrap-anywhere min-w-0 text-right text-sm text-[#E5E5E5]">
                    {col.renderCardValue ? col.renderCardValue(row) : col.render(row)}
                  </dd>
                </div>
              ))
            : null}
        </dl>
      ) : null}

      {extraCols.length ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="mt-3 flex min-h-[44px] w-full items-center justify-between rounded-[8px] border border-[#262626] bg-[#161616] px-3 text-xs font-semibold text-[#D4D4D4] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span>{expanded ? "Hide details" : `Details (${extraCols.length})`}</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      ) : null}
    </article>
  );
}

/**
 * Shared responsive table:
 * - Below 640px (`sm:hidden`): stacked cards with bold primary header, top-right status & "More" menu,
 *   label/value pairs, and "Details" expander when columns exceed 6.
 * - Tablet (640px–1023px): semantic table hiding `priority: "low"` columns (`hidden lg:table-cell`).
 * - Desktop (1024px+): full semantic table.
 * - `mode="wide"`: keeps horizontal table across all viewports with right-edge scroll shadow and sticky first column.
 */
export function ResponsiveDataTable({
  ariaLabel,
  columns,
  rows,
  getRowKey,
  getRowLabel,
  getMobileActions,
  onRowClick,
  footer = null,
  mode = "card",
  tableMinWidthClass = "lg:min-w-[780px]",
}) {
  if (!rows?.length) return null;

  if (mode === "wide") {
    return (
      <div
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
        className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <div className="table-scroll-shadow overflow-x-auto">
          <table className={`w-full min-w-[720px] ${tableMinWidthClass} border-collapse text-left text-sm`}>
            <thead>
              <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                {columns.map((col, idx) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-4 py-3.5 font-semibold whitespace-nowrap ${
                      idx === 0 ? "sticky left-0 z-10 bg-[#171717]" : ""
                    } ${col.align === "right" ? "text-right" : ""} ${col.headerClassName || ""}`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F1F1F]">
              {rows.map((row, rowIndex) => (
                <tr
                  key={getRowKey(row, rowIndex)}
                  onClick={
                    onRowClick
                      ? (event) => {
                          if (event.target.closest("button, a, input, select")) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                  className={`transition-colors hover:bg-[#171717] ${
                    onRowClick ? "cursor-pointer" : ""
                  }`}
                >
                  {columns.map((col, idx) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3.5 ${
                        idx === 0 ? "sticky left-0 z-10 bg-[#121212]" : ""
                      } ${col.align === "right" ? "text-right" : ""} ${col.cellClassName || ""}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {footer}
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-0">
      {/* Mobile (< 640px): stacked card list */}
      <div role="region" aria-label={ariaLabel} className="space-y-3 sm:hidden">
        {rows.map((row, rowIndex) => (
          <MobileDataCard
            key={getRowKey(row, rowIndex)}
            row={row}
            columns={columns}
            rowLabel={getRowLabel ? getRowLabel(row) : `row ${rowIndex + 1}`}
            getMobileActions={getMobileActions}
            onRowClick={onRowClick}
          />
        ))}
        {footer ? (
          <div className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212]">
            {footer}
          </div>
        ) : null}
      </div>

      {/* Tablet (640px–1023px) & Desktop (1024px+): semantic table */}
      <div
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
        className="hidden overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:block"
      >
        <div className="overflow-x-auto">
          <table className={`w-full min-w-full ${tableMinWidthClass} border-collapse text-left text-sm`}>
            <thead>
              <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-3 py-3 font-semibold xl:px-4 ${
                      col.priority === "low" ? "hidden lg:table-cell" : ""
                    } ${col.align === "right" ? "text-right" : ""} ${col.headerClassName || ""}`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F1F1F]">
              {rows.map((row, rowIndex) => (
                <tr
                  key={getRowKey(row, rowIndex)}
                  onClick={
                    onRowClick
                      ? (event) => {
                          if (event.target.closest("button, a, input, select")) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                  className={`transition-colors hover:bg-[#171717] ${
                    onRowClick ? "group cursor-pointer" : ""
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-3 align-middle xl:px-4 ${
                        col.priority === "low" ? "hidden lg:table-cell" : ""
                      } ${col.align === "right" ? "text-right" : ""} ${col.cellClassName || ""}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {footer}
      </div>
    </div>
  );
}
