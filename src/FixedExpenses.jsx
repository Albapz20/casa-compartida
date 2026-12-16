import { useState } from "react";
import { addDoc, collection, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { CATEGORIES, catOf, payerName } from "./categories";
import PayerSelect from "./PayerSelect";
import { currentMonth, shiftMonth } from "./dates";

function FixedForm({ initial, members, userId, onSave, onCancel, label }) {
  const [concept, setConcept] = useState(initial?.concept || "");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [category, setCategory] = useState(initial ? catOf(initial) : "Facturas");
  const [day, setDay] = useState(initial?.day || 1);
  const [paidBy, setPaidBy] = useState(initial?.paidBy || userId);
  const multi = members.length > 1;

  const submit = async (e) => {
    e.preventDefault();
    await onSave({
      concept: concept.trim(),
      amount: parseFloat(amount),
      category,
      day: Math.min(31, Math.max(1, Number(day) || 1)),
      paidBy: multi ? paidBy : userId,
    });
    if (!initial) {
      setConcept("");
      setAmount("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input
          className="grow2"
          placeholder="Concepto (ej. Alquiler)"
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
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.keys(CATEGORIES).map((c) => (
            <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>
          ))}
        </select>
        <label className="check day">
          Día
          <input type="number" min="1" max="31" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 64 }} />
          de cada mes
        </label>
        {multi && <PayerSelect value={paidBy} onChange={setPaidBy} members={members} prefix="Paga" />}
      </div>

      <div className="actions">
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

export default function FixedExpenses({ familyId, members, userId }) {
  const fixed = useCollection(familyId, "fixed");
  const [editingId, setEditingId] = useState(null);
  const multi = members.length > 1;

  const ref = (id) => doc(db, "families", familyId, "fixed", id);

  const add = (data) => {
    const now = currentMonth();
    // Si su día de este mes ya pasó, se asume que ya lo registraste: empieza el mes que viene.
    const lastGenerated = data.day < new Date().getDate() ? now : shiftMonth(now, -1);
    return addDoc(collection(db, "families", familyId, "fixed"), { ...data, active: true, lastGenerated });
  };

  const saveEdit = async (f, data) => {
    await updateDoc(ref(f.id), data);
    setEditingId(null);
  };

  const monthlyTotal = fixed.filter((f) => f.active !== false).reduce((s, f) => s + f.amount, 0);
    const subsTotal = fixed
    .filter((f) => f.active !== false && f.category === "Suscripciones")
    .reduce((s, f) => s + f.amount, 0);
  const sorted = [...fixed].sort((a, b) => a.day - b.day);

  return (
    <details className="fixed-box">
      <summary>
        🔁 Gastos fijos mensuales ({fixed.length}) · {monthlyTotal.toFixed(2)} €/mes
      </summary>

      <p className="muted">
        Se añaden solos a los gastos cuando llega su día. Editar un gasto fijo solo afecta a los meses futuros.
              {subsTotal > 0 && (
                 <p className="muted">📺 Suscripciones activas: <b>{subsTotal.toFixed(2)} €/mes</b> ({(subsTotal * 12).toFixed(0)} € al año)</p>
               )}
      </p>

      <FixedForm members={members} userId={userId} onSave={add} label="Añadir gasto fijo" />

      <ul className="list">
        {sorted.map((f) =>
          editingId === f.id ? (
            <li key={f.id} className="editing">
              <div className="grow">
                <FixedForm
                  initial={f}
                  members={members}
                  userId={userId}
                  label="Guardar"
                  onSave={(data) => saveEdit(f, data)}
                  onCancel={() => setEditingId(null)}
                />
              </div>
            </li>
          ) : (
            <li key={f.id} className={f.active === false ? "paused" : ""}>
              <span className="cat-icon" style={{ background: CATEGORIES[catOf(f)].color + "22" }}>
                {CATEGORIES[catOf(f)].icon}
              </span>
              <span className="grow">
                {f.concept}
                <small className="muted">
                  {" "}· día {f.day} de cada mes{multi ? ` · ${payerName(f.paidBy, members)}` : ""}
                  {f.active === false ? " · en pausa" : ""}
                </small>
              </span>
              <b>{f.amount.toFixed(2)} €</b>
              <button
                className="icon"
                onClick={() => updateDoc(ref(f.id), { active: f.active === false })}
                title={f.active === false ? "Reactivar" : "Pausar"}
              >
                {f.active === false ? "▶️" : "⏸️"}
              </button>
              <button className="icon" onClick={() => setEditingId(f.id)} title="Editar">✏️</button>
              <button className="icon" onClick={() => deleteDoc(ref(f.id))} title="Eliminar">🗑️</button>
            </li>
          )
        )}
        {!sorted.length && <p className="muted">Aún no hay gastos fijos.</p>}
      </ul>
    </details>
  );
}