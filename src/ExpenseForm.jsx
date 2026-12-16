import { useState } from "react";
import { CATEGORIES, catOf } from "./categories";
import PayerSelect from "./PayerSelect";
import { compressImage } from "./image";
import { iso } from "./dates";

// lockCategory: si se indica, no se muestra el selector y siempre se usa esa categoría
export default function ExpenseForm({
  initial, defaults = {}, members, userId, onSave, onCancel, label, lockCategory,
}) {
  const src = initial || defaults;
  const [concept, setConcept] = useState(src.concept || "");
  const [amount, setAmount] = useState(src.amount ?? "");
  const [category, setCategory] = useState(lockCategory || (src.category ? catOf(src) : "Alimentación"));
  const [date, setDate] = useState(src.date || iso());
  const [paidBy, setPaidBy] = useState(src.paidBy || userId);
  const [ticket, setTicket] = useState(undefined); // undefined = sin cambios
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const multi = members.length > 1;
  const hasTicket = ticket === undefined ? !!initial?.hasTicket : ticket !== null;

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    setBusy(true);
    try {
      setTicket(await compressImage(file));
    } catch {
      setErr("No se pudo procesar la imagen.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    await onSave(
      {
        concept: concept.trim(),
        amount: parseFloat(amount),
        category: lockCategory || category,
        date,
        paidBy: multi ? paidBy : userId,
      },
      ticket
    );
    if (!initial) {
      setConcept("");
      setAmount("");
      setTicket(undefined);
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input
          className="grow2"
          placeholder="Concepto"
          value={concept}
          onChange={(e) => setConcept(e.target.value)}
          required
        />
        <input
          className="amt"
          type="number"
          step="0.01"
          min="0"
          placeholder="Importe €"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </div>

      <div className="xrow">
        {!lockCategory && (
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {Object.keys(CATEGORIES).map((c) => (
              <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>
            ))}
          </select>
        )}
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        {multi && <PayerSelect value={paidBy} onChange={setPaidBy} members={members} />}
      </div>

      <div className="actions">
        <label className="btn">
          📷 Ticket
          <input type="file" accept="image/*" hidden onChange={pick} />
        </label>
        {busy && <span className="muted">Procesando…</span>}
        {typeof ticket === "string" && <img className="ticket-thumb" src={ticket} alt="Ticket" />}
        {ticket === undefined && initial?.hasTicket && <span className="muted">🧾 guardado</span>}
        {hasTicket && (
          <button type="button" className="chip" onClick={() => setTicket(null)}>✖ Quitar</button>
        )}
        {err && <span className="error">{err}</span>}
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary" disabled={busy}>{label}</button>
      </div>
    </form>
  );
}