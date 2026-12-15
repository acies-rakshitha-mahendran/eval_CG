// src/present/SolutionsPage.tsx
import React, { useCallback, useEffect, useState } from "react";
import {
  SOLUTIONS,
  SLOT_CONFIGS,
  DROPDOWN_OPTIONS,
  PRICE_TABLE,
  DEFAULT_SPECS,
  SOLUTION_DEFAULTS,
  lookupSlot,
  type SolutionId,
} from "../solutionsData";

const fmtCurrency = (n: number) =>
  "$" + Math.round(n).toLocaleString("en-US");

const CAT_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  HW: { bg: "#EBF5E1", text: "#2d6a10", border: "#81b558" },
  SW: { bg: "#E8F4FD", text: "#1565C0", border: "#64b5f6" },
  CT: { bg: "#F3E5F5", text: "#6A1B9A", border: "#ce93d8" },
};

const TYPE_COLORS: Record<string, { bg: string; text: string }> = {
  "One-Time": { bg: "#FFF8E1", text: "#E65100" },
  "Annual":   { bg: "#E8F5E9", text: "#2E7D32" },
};

// ── Compatibility rules: if requirerSpec is selected for requirerSlot,
//    the requiredSlot must have one of minSpecs. Otherwise requirerSlot is reset to "".
interface CompatRule {
  requirerSlot: number;
  requirerSpec: string;
  requiredSlot: number;
  minSpecs: string[];
}

const COMPAT_RULES: Record<SolutionId, CompatRule[]> = {
  1: [
    { requirerSlot: 1, requirerSpec: "Variable-Speed",    requiredSlot: 3, minSpecs: ["Advanced Sensors", "Premium Sensors"] },
    { requirerSlot: 3, requirerSpec: "Premium Sensors",   requiredSlot: 4, minSpecs: ["Professional"] },
    { requirerSlot: 5, requirerSpec: "Advanced PM",        requiredSlot: 3, minSpecs: ["Advanced Sensors", "Premium Sensors"] },
  ],
  2: [
    { requirerSlot: 1, requirerSpec: "E-Drive",           requiredSlot: 3, minSpecs: ["Advanced Sensors", "Premium Sensors"] },
    { requirerSlot: 3, requirerSpec: "Premium Sensors",   requiredSlot: 4, minSpecs: ["Professional"] },
  ],
  3: [
    { requirerSlot: 1, requirerSpec: "OptimaLINE",        requiredSlot: 4, minSpecs: ["Professional"] },
    { requirerSlot: 2, requirerSpec: "Advanced CA",        requiredSlot: 3, minSpecs: ["Advanced Probes"] },
    { requirerSlot: 5, requirerSpec: "Voyage Log",         requiredSlot: 4, minSpecs: ["Standard", "Professional"] },
  ],
  4: [
    { requirerSlot: 1, requirerSpec: "Premium VRF",        requiredSlot: 4, minSpecs: ["Advanced BAS"] },
    { requirerSlot: 2, requirerSpec: "Premium IAQ",        requiredSlot: 4, minSpecs: ["Advanced BAS"] },
    { requirerSlot: 3, requirerSpec: "Smart Thermostat",   requiredSlot: 4, minSpecs: ["Basic BAS", "Advanced BAS"] },
    { requirerSlot: 5, requirerSpec: "Advanced EnMgmt",    requiredSlot: 4, minSpecs: ["Basic BAS", "Advanced BAS"] },
  ],
  5: [
    { requirerSlot: 3, requirerSpec: "Advanced Detection", requiredSlot: 4, minSpecs: ["Basic EMS", "Advanced EMS"] },
  ],
};

/** Run compatibility checks and return corrected specs (setting violators to ""). */
function applyCompatibility(
  solutionId: SolutionId,
  specs: Record<number, string>
): Record<number, string> {
  const corrected = { ...specs };
  const rules = COMPAT_RULES[solutionId] ?? [];
  let changed = true;

  // Iterate until stable (handles cascading resets)
  while (changed) {
    changed = false;
    for (const rule of rules) {
      const requirerSpec = corrected[rule.requirerSlot] ?? "";
      if (requirerSpec !== rule.requirerSpec) continue;
      const dependencySpec = corrected[rule.requiredSlot] ?? "";
      if (!rule.minSpecs.includes(dependencySpec)) {
        corrected[rule.requirerSlot] = "";
        changed = true;
        break;
      }
    }
  }
  return corrected;
}

export interface SolutionsState {
  solutionId: SolutionId;
  fleetSize: number;
  agreementLength: number;
  specs: Record<number, string>;
  slotPrices: number[];
  hwAfterDiscount: number;
  swAnnualRecurring: number;
  ctAnnualRecurring: number;
  annualRecurring: number;
  year1Investment: number;
  totalCost5yr: number;
}

type Props = {
  onDataChange: (state: SolutionsState) => void;
  initialFleetSize?: number;
  initialAgreementLength?: number;
};

export const SolutionsPage: React.FC<Props> = ({
  onDataChange,
  initialFleetSize = 5,
  initialAgreementLength = 5,
}) => {
  const [solutionId, setSolutionId] = useState<SolutionId>(1);
  const [fleetSize, setFleetSize] = useState(initialFleetSize);
  const [agreementLength, setAgreementLength] = useState(initialAgreementLength);
  const [specs, setSpecs] = useState<Record<number, string>>(
    applyCompatibility(1, DEFAULT_SPECS[1])
  );
  const [discounts, setDiscounts] = useState<Record<number, number>>({1:0,2:0,3:0,4:0,5:0,6:0});
  const [filterCat, setFilterCat] = useState<"All" | "HW" | "SW" | "CT">("All");
  const [sortBy, setSortBy] = useState<"default" | "price-asc" | "price-desc" | "value-desc">("default");

  const changeSolution = (id: SolutionId) => {
    setSolutionId(id);
    const newSpecs = applyCompatibility(id, DEFAULT_SPECS[id]);
    setSpecs(newSpecs);
    const defaults = SOLUTION_DEFAULTS[id];
    setFleetSize(defaults.D8);
    setAgreementLength(defaults.D9);
    setDiscounts({1:0,2:0,3:0,4:0,5:0,6:0});
  };

  const setSpec = (slot: number, value: string) => {
    setSpecs((prev) => {
      const next = applyCompatibility(solutionId, { ...prev, [slot]: value });
      return next;
    });
  };

  const setDiscount = (slot: number, value: number) =>
    setDiscounts((prev) => ({ ...prev, [slot]: value }));

  const emit = useCallback(() => {
    const slotPrices: number[] = [];
    let hwAfterDiscount = 0;
    let swAnnualRecurring = 0;
    let ctAnnualRecurring = 0;

    SLOT_CONFIGS[solutionId].forEach((slot) => {
      const spec = specs[slot.slotNumber] ?? "";
      const { price } = spec ? lookupSlot(solutionId, slot.slotNumber, spec) : { price: 0 };
      slotPrices.push(price);
      const disc = discounts[slot.slotNumber] ?? 0;
      const amount = price * fleetSize * (1 - disc / 100);
      if (slot.pricingType === "One-Time") {
        hwAfterDiscount += amount;
      } else {
        if (slot.category === "SW") {
          swAnnualRecurring += amount;
        } else if (slot.category === "CT") {
          ctAnnualRecurring += amount;
        }
      }
    });
    const annualRecurring = swAnnualRecurring + ctAnnualRecurring;

    onDataChange({
      solutionId,
      fleetSize,
      agreementLength,
      specs,
      slotPrices,
      hwAfterDiscount,
      swAnnualRecurring,
      ctAnnualRecurring,
      annualRecurring,
      year1Investment: hwAfterDiscount + annualRecurring,
      totalCost5yr: hwAfterDiscount + annualRecurring * agreementLength,
    });
  }, [solutionId, fleetSize, agreementLength, specs, discounts, onDataChange]);

  useEffect(() => { emit(); }, [emit]);

  const allSlots = SLOT_CONFIGS[solutionId];
  const solution = SOLUTIONS.find((s) => s.id === solutionId)!;

  // Apply filter + sort to table rows
  const slots = React.useMemo(() => {
    let rows = [...allSlots];
    if (filterCat !== "All") {
      rows = rows.filter((s) => s.category === filterCat);
    }
    if (sortBy === "price-asc" || sortBy === "price-desc") {
      rows = rows.sort((a, b) => {
        const specA = specs[a.slotNumber] ?? "";
        const specB = specs[b.slotNumber] ?? "";
        const pA = specA ? lookupSlot(solutionId, a.slotNumber, specA).price : 0;
        const pB = specB ? lookupSlot(solutionId, b.slotNumber, specB).price : 0;
        return sortBy === "price-asc" ? pA - pB : pB - pA;
      });
    } else if (sortBy === "value-desc") {
      rows = rows.sort((a, b) => {
        const specA = specs[a.slotNumber] ?? "";
        const specB = specs[b.slotNumber] ?? "";
        const vA = specA ? lookupSlot(solutionId, a.slotNumber, specA).price : 0;
        const vB = specB ? lookupSlot(solutionId, b.slotNumber, specB).price : 0;
        return vB - vA;
      });
    }
    return rows;
  }, [allSlots, filterCat, sortBy, solutionId, specs]);

  // Compute footer totals (always from full slot list, not filtered)
  let hwTotal = 0, hwDiscAmt = 0, annualTotalAfterDisc = 0;
  allSlots.forEach((slot) => {
    const spec = specs[slot.slotNumber] ?? "";
    const { price } = spec ? lookupSlot(solutionId, slot.slotNumber, spec) : { price: 0 };
    const disc = discounts[slot.slotNumber] ?? 0;
    const discountedUnitPrice = price * (1 - disc / 100);
    if (slot.pricingType === "One-Time") {
      hwTotal += price * fleetSize;
      hwDiscAmt += price * fleetSize * (disc / 100);
    } else {
      annualTotalAfterDisc += discountedUnitPrice * fleetSize;
    }
  });
  const hwAfterDisc = hwTotal - hwDiscAmt;
  const year1 = hwAfterDisc + annualTotalAfterDisc;

  const stepperBtn: React.CSSProperties = {
    width: 28, height: 28,
    border: "1px solid rgba(85,136,59,0.3)",
    borderRadius: 7,
    background: "#fff",
    color: "#55883B",
    fontWeight: 700,
    fontSize: 15,
    cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
    flexShrink: 0,
    lineHeight: 1,
  };

  const thStyle: React.CSSProperties = {
    padding: "9px 10px",
    color: "#475569",
    fontWeight: 700,
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    borderBottom: "2px solid rgba(85,136,59,0.15)",
    background: "linear-gradient(to bottom, #f8fafc, #f0f4f0)",
    whiteSpace: "nowrap",
    textAlign: "left",
  };

  const sortLabel = sortBy === "default" ? "Sort" : sortBy === "price-asc" ? "Price ↑" : sortBy === "price-desc" ? "Price ↓" : "Value ↓";

  return (
    <div
      className="present-body"
      style={{
        padding: "1rem 1.25rem",
        overflowY: "visible",   // let present-shell be the scroll container
        display: "flex",
        flexDirection: "column",
        width: "100%"
      }}
    >
      {/* ── Controls Row ── */}
      <div
        style={{
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "flex-end",
          marginBottom: 16,
          padding: "12px 16px",
          background: "linear-gradient(135deg, #f8fafc, #f0f7ea)",
          borderRadius: 12,
          border: "1px solid rgba(85,136,59,0.15)",
        }}
      >
        {/* Solution Selector */}
        <div style={{ flex: "1 1 260px", minWidth: 220 }}>
          <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#334155", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Solution
          </label>
          <div style={{ position: "relative" }}>
            <select
              value={solutionId}
              onChange={(e) => changeSolution(parseInt(e.target.value) as SolutionId)}
              style={{
                width: "100%",
                padding: "0.5rem 2rem 0.5rem 0.75rem",
                borderRadius: 8,
                border: "1.5px solid rgba(85,136,59,0.4)",
                background: "#fff",
                color: "#0f172a",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                appearance: "none",
              }}
            >
              {SOLUTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.icon}  {s.name} ({s.industry})
                </option>
              ))}
            </select>
            <div style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", pointerEvents: "none", color: "#55883B", fontSize: 11 }}>▼</div>
          </div>
          <div style={{ fontSize: 10, color: "#64748b", marginTop: 3 }}>{solution.description}</div>
        </div>

        {/* Fleet Size */}
        <div>
          <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#334155", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Fleet / Units
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <button style={stepperBtn} onClick={() => setFleetSize((n) => Math.max(1, n - 1))}>−</button>
            <input
              type="number" min={1} value={fleetSize}
              onChange={(e) => setFleetSize(Math.max(1, parseInt(e.target.value) || 1))}
              style={{ width: 60, textAlign: "center", padding: "0.45rem 0.4rem", borderRadius: 7, border: "1.5px solid rgba(85,136,59,0.3)", fontSize: 14, fontWeight: 700, background: "#fff" }}
            />
            <button style={stepperBtn} onClick={() => setFleetSize((n) => n + 1)}>+</button>
          </div>
          <div style={{ fontSize: 9, color: "#94a3b8", marginTop: 3 }}>{solution.unitLabel}s</div>
        </div>

        {/* Agreement Length */}
        <div>
          <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#334155", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Agreement (Yrs)
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <button style={stepperBtn} onClick={() => setAgreementLength((n) => Math.max(1, n - 1))}>−</button>
            <input
              type="number" min={1} value={agreementLength}
              onChange={(e) => setAgreementLength(Math.max(1, parseInt(e.target.value) || 1))}
              style={{ width: 60, textAlign: "center", padding: "0.45rem 0.4rem", borderRadius: 7, border: "1.5px solid rgba(85,136,59,0.3)", fontSize: 14, fontWeight: 700, background: "#fff" }}
            />
            <button style={stepperBtn} onClick={() => setAgreementLength((n) => n + 1)}>+</button>
          </div>
          <div style={{ fontSize: 9, color: "#94a3b8", marginTop: 3 }}>Years</div>
        </div>

      </div>

      {/* ── Table ── */}
      <div className="glass-card" style={{ padding: 0, overflow: "hidden", borderRadius: 18 }}>
        {/* Sort & Filter controls - above solution title */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center", margin: "0 16px 16px", flexWrap: "wrap" }}>
          {/* Filter by category */}
          <div style={{ display: "flex", gap: 3, background: "rgba(85,136,59,0.12)", borderRadius: 10, padding: "5px 8px", border: "1px solid rgba(85,136,59,0.2)" }}>
            {(["All", "HW", "SW", "CT"] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setFilterCat(cat)}
                style={{
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  background: filterCat === cat ? "#55883B" : "transparent",
                  color: filterCat === cat ? "#fff" : "#2d6a10",
                  transition: "all 0.15s",
                }}
              >
                {cat === "All" ? "All" : cat === "HW" ? "Hardware" : cat === "SW" ? "Software" : "Maintenance"}
              </button>
            ))}
          </div>

          {/* Sort */}
          <button
            onClick={() => setSortBy((prev) => {
              if (prev === "default") return "price-asc";
              if (prev === "price-asc") return "price-desc";
              if (prev === "price-desc") return "value-desc";
              return "default";
            })}
            style={{
              padding: "8px 12px",
              borderRadius: 10,
              border: "1px solid rgba(85,136,59,0.3)",
              background: "#fff",
              color: "#0f172a",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {sortLabel}
          </button>
        </div>

        {/* Table header strip */}
        <div
          style={{
            padding: "8px 16px",
            background: "#55883B",
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            borderRadius: "10px 10px 0 0",
          }}
        >
          <span style={{ fontSize: 15 }}>{solution.icon}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>
              {solution.name}: Component Configuration
            </div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)" }}>
              {fleetSize} {solution.unitLabel}{fleetSize !== 1 ? "s" : ""} · {agreementLength}-Yr Agreement
            </div>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          {(() => {
            // Compute average discount across active (spec-selected) slots for footer
            const activeSlots = allSlots.filter((s) => !!(specs[s.slotNumber] ?? ""));
            const avgDisc = activeSlots.length > 0
              ? Math.round(activeSlots.reduce((sum, s) => sum + (discounts[s.slotNumber] ?? 0), 0) / activeSlots.length)
              : 0;

            const CAT_LABEL: Record<string, string> = {
              HW: "Hardware",
              SW: "Software",
              CT: "Maintenance Contract",
            };

            return (
              <table style={{ width: "100%", minWidth: 780, borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {(["#", "Component", "Type", "New / Upgrade", "Spec Options", "Price / Unit", "Frequency", "Qty", "Disc %", "Amount"] as const).map((h) => (
                      <th key={h} style={{
                        ...thStyle,
                        textAlign: h === "Amount" || h === "Price / Unit" ? "right" : (h === "Qty" ? "center" : "left"),
                        minWidth: h === "Price / Unit" ? 130 : h === "Frequency" ? 100 : undefined,
                        paddingRight: h === "Price / Unit" ? 24 : undefined,
                      }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {slots.map((slot, idx) => {
                    const spec = specs[slot.slotNumber] ?? "";
                    const { price } = spec ? lookupSlot(solutionId, slot.slotNumber, spec) : { price: 0, value: 0 };
                    const disc = discounts[slot.slotNumber] ?? 0;
                    const isHW = slot.pricingType === "One-Time";
                    const qty = isHW ? fleetSize : agreementLength;
                    const effectiveQty = isHW ? fleetSize : fleetSize * agreementLength;
                    const amount = price * effectiveQty * (1 - disc / 100);
                    const options = DROPDOWN_OPTIONS[`slot${slot.slotNumber}`]?.[solutionId] ?? [];
                    const catColor = CAT_COLORS[slot.category];
                    const typeColor = TYPE_COLORS[slot.pricingType];
                    const rowBg = idx % 2 === 0 ? "#fff" : "rgba(248,250,252,0.6)";
                    // Price is per unit; annual components are per unit per year.
                    // Quantity is fleet size for hardware and agreement length for SW/CT.

                    // Check if this slot has any compatibility warning
                    const rules = COMPAT_RULES[solutionId] ?? [];
                    const hasViolation = rules.some((r) => {
                      if (r.requiredSlot !== slot.slotNumber) return false;
                      const reqSlotSpec = specs[r.requirerSlot] ?? "";
                      if (reqSlotSpec !== r.requirerSpec) return false;
                      return !r.minSpecs.includes(spec);
                    });

                    const tdBase: React.CSSProperties = {
                      padding: "8px 10px",
                      borderBottom: idx < slots.length - 1 ? "1px solid rgba(148,163,184,0.1)" : "none",
                      verticalAlign: "middle",
                      fontSize: 12,
                      color: "#0f172a",
                      background: rowBg,
                    };

                    const cleanedOptions = options.filter((opt) => opt !== "None");

                    return (
                      <tr key={slot.slotNumber} style={{ outline: hasViolation ? "2px solid #fbbf24" : "none" }}>
                        {/* Slot number */}
                        <td style={tdBase}>
                          <div style={{
                            width: 26, height: 26, borderRadius: "50%",
                            background: "#55883B",
                            color: "#fff", fontWeight: 700, fontSize: 11,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            boxShadow: "0 2px 5px rgba(85,136,59,0.3)",
                          }}>
                            {slot.slotNumber}
                          </div>
                        </td>
                        {/* Component name */}
                        <td style={{ ...tdBase, fontWeight: 600, fontSize: 12 }}>{slot.componentName}</td>
                        {/* Type (full name) */}
                        <td style={tdBase}>
                          <span style={{ background: catColor.bg, color: catColor.text, border: `1px solid ${catColor.border}`, borderRadius: 5, padding: "2px 6px", fontSize: 10, fontWeight: 700, whiteSpace: "nowrap" }}>
                            {CAT_LABEL[slot.category] ?? slot.category}
                          </span>
                        </td>
                        {/* New / Upgrade */}
                        <td style={{ ...tdBase, textAlign: "center" }}>
                          <span style={{
                            display: "inline-block",
                            background: slot.upgradeType === "Replacement" ? "#fef3c7" : "#e0f2fe",
                            color: slot.upgradeType === "Replacement" ? "#92400e" : "#0369a1",
                            borderRadius: 5,
                            padding: "3px 8px",
                            fontSize: 10,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                          }}>
                            {slot.upgradeType === "Replacement" ? "Upgrade" : "New"}
                          </span>
                        </td>
                        {/* Spec dropdown */}
                        <td style={tdBase}>
                          <select
                            value={spec}
                            onChange={(e) => setSpec(slot.slotNumber, e.target.value)}
                            style={{
                              padding: "5px 8px", borderRadius: 7,
                              border: `1.5px solid ${hasViolation ? "#fbbf24" : "rgba(85,136,59,0.25)"}`,
                              background: spec === "" ? "#fff8ed" : "#f8fafc",
                              fontSize: 11, fontWeight: 500, cursor: "pointer",
                              minWidth: 150, color: "#0f172a",
                            }}
                          >
                            <option value="">None</option>
                            {cleanedOptions.map((opt) => {
                              const data = PRICE_TABLE[`S${solutionId}C${slot.slotNumber}`]?.[opt];
                              return (
                                <option key={opt} value={opt}>
                                  {opt}{data ? ` (${fmtCurrency(data)})` : ""}
                                </option>
                              );
                            })}
                          </select>
                          {hasViolation && (
                            <div style={{ fontSize: 9, color: "#d97706", marginTop: 2 }}>
                              ⚠ Required by another slot's spec
                            </div>
                          )}
                        </td>
                        {/* Price / Unit (no /yr suffix) */}
                        <td style={{ ...tdBase, textAlign: "right", fontWeight: 600, color: "#334155", minWidth: 130, paddingRight: 24 }}>
                          {spec ? fmtCurrency(price) : "—"}
                        </td>
                        {/* Frequency */}
                        <td style={tdBase}>
                          <span style={{ background: typeColor.bg, color: typeColor.text, borderRadius: 5, padding: "2px 6px", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}>
                            {slot.pricingType}
                          </span>
                        </td>
                        {/* Qty: fleetSize for HW, agreementLength for SW/CT */}
                        <td style={{ ...tdBase, color: "#64748b", fontWeight: 600, textAlign: "center" }}>
                          {qty}
                        </td>
                        {/* Discount */}
                        <td style={tdBase}>
                          {spec ? (
                            <select
                              value={disc}
                              onChange={(e) => setDiscount(slot.slotNumber, parseInt(e.target.value))}
                              style={{
                                padding: "4px 6px", borderRadius: 7,
                                border: "1px solid rgba(148,163,184,0.35)",
                                background: "#f8fafc", fontSize: 11, cursor: "pointer",
                                color: disc > 0 ? "#55883B" : "#334155",
                                fontWeight: disc > 0 ? 700 : 400,
                              }}
                            >
                              {[0, 5, 10, 15, 20].map((d) => <option key={d} value={d}>{d}%</option>)}
                            </select>
                          ) : (
                            <span style={{ fontSize: 10, color: "#d0d7de" }}>—</span>
                          )}
                        </td>
                        {/* Amount */}
                        <td style={{ ...tdBase, textAlign: "right", fontWeight: 700 }}>
                          {spec ? (
                            <span style={{ color: amount > 0 ? "#0f172a" : "#94a3b8" }}>{fmtCurrency(amount)}</span>
                          ) : <span style={{ color: "#d0d7de" }}>—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#f0f7ea" }}>
                    {/* #, Component, Type, Spec Options, Price/Unit → colSpan 5 for totals label */}
                    <td colSpan={5} style={{
                      padding: "8px 10px", textAlign: "right",
                      fontWeight: 700, fontSize: 12, color: "#334155",
                      borderTop: "2px solid rgba(85,136,59,0.15)",
                    }}>
                      <span style={{ marginRight: 20 }}>HW (after disc): <strong style={{ color: "#E65100" }}>{fmtCurrency(hwAfterDisc)}</strong></span>
                      <span>Annual SW+CT: <strong style={{ color: "#1565C0" }}>{fmtCurrency(annualTotalAfterDisc)}/yr</strong></span>
                    </td>
                    {/* Frequency — empty */}
                    <td style={{ borderTop: "2px solid rgba(85,136,59,0.15)", background: "#f0f7ea" }} />
                    {/* Qty — empty */}
                    <td style={{ borderTop: "2px solid rgba(85,136,59,0.15)", background: "#f0f7ea" }} />
                    {/* Disc % — average */}
                    <td style={{
                      padding: "8px 10px", borderTop: "2px solid rgba(85,136,59,0.15)",
                      background: "#f0f7ea", textAlign: "left",
                    }}>
                      <span style={{
                        display: "inline-block",
                        background: avgDisc > 0 ? "rgba(85,136,59,0.12)" : "rgba(148,163,184,0.1)",
                        color: avgDisc > 0 ? "#2d6a10" : "#64748b",
                        borderRadius: 5, padding: "2px 7px",
                        fontWeight: 700, fontSize: 11,
                      }}>
                        {avgDisc}% avg
                      </span>
                    </td>
                    {/* Amount — Year-1 Total */}
                    <td style={{
                      padding: "8px 10px", fontWeight: 800, color: "#55883B", fontSize: 14,
                      textAlign: "right", borderTop: "2px solid rgba(85,136,59,0.15)",
                      background: "#f0f7ea",
                    }}>
                      {fmtCurrency(year1)}
                      <div style={{ fontSize: 9, color: "#94a3b8", fontWeight: 400 }}>Year-1 Total</div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            );
          })()}
        </div>
      </div>

      {/* ── Legend ── */}
      <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap", fontSize: 10, color: "#64748b" }}>
        {Object.entries(CAT_COLORS).map(([cat, c]) => (
          <span key={cat} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: c.bg, border: `1px solid ${c.border}`, display: "inline-block" }} />
            <b style={{ color: c.text }}>{cat === "HW" ? "Hardware" : cat === "SW" ? "Software" : "Maintenance Contract"}</b>
            {" = "}{cat === "HW" ? "One-Time cost · Qty = Fleet Units" : "Annual cost · Qty = Agreement Years"}
          </span>
        ))}
        <span style={{ color: "#d97706" }}>⚠ Yellow border = compatibility requirement</span>
      </div>
    </div>
  );
};
