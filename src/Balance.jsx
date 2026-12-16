import { useState } from "react";
import { addDoc, collection, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { iso, currentMonth, shiftMonth, monthLong, monthShort, dateInMonth } from "./dates";

const INCOME_CATS = { Nómina: "💼", Extra: "✨", Ventas: "🏷️", Regalo: "🎁", Otros: "💰" };
const eur = (n) => `${(n || 0).toFixed(2)} €`;

// Un ingreso fijo cuenta en cada mes desde su inicio hasta su fin (si lo tiene)
const applies = (x, m) =>
  x.recurring ? x.startMonth <= m && (!x.endMonth || m <= x.endMonth) : x.date?.startsWith(m);
const dateIn = (x, m) => (x.recurring ? dateInMonth(m, x.day || 1) : x.date);

function IncomeForm({ initial, onSave, onCancel, label }) {
  const [concept, setConcept] = useState(initial?.concept || "");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [category, setCategory] = useState(initial?.category || "Nómina");
  const [date, setDate] = useState(
    initial?.recurring ? dateInMonth(initial.startMonth, initial.day || 1) : initial?.date || iso()
  );
  const [recurring, setRecurring] = useState(!!initial?.recurring);

  const submit = async (e) => {
    e.preventDefault();
    const data = { concept: concept.trim(), amount: parseFloat(amount), category, recurring };
    if (recurring) {
      data.startMonth = date.slice(0, 7);
      data.day = Number(date.slice(8));
      data.endMonth = initial?.endMonth || "";
      data.date = "";
    } else {
      data.date = date;
      data.startMonth = "";
      data.endMonth = "";
    }
    await onSave(data);
    if (!initial) {
      setConcept("");
      setAmount("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input className="grow2" placeholder="Concepto (ej. Nómina)" value={concept} onChange={(e) => setConcept(e.target.value)} required />
        <input className="amt" type="number" min="0" step="0.01" placeholder="Importe €" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="xrow">
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.keys(INCOME_CATS).map((c) => <option key={c} value={c}>{INCOME_CATS[c]} {c}</option>)}
        </select>
        <label className="check">
          {recurring ? "Desde" : "Día"}
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="check">
          <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
          🔁 Se repite cada mes
        </label>
      </div>
      <div className="actions">
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

export default function Balance({ familyId }) {
  const income = useCollection(familyId, "income");
  const expenses = useCollection(familyId, "expenses");
  const [month, setMonth] = useState(currentMonth());
  const [editingId, setEditingId] = useState(null);

  const ref = (id) => doc(db, "families", familyId, "income", id);
  const add = (data) => addDoc(collection(db, "families", familyId, "income"), data);

  const incOf = (m) => income.filter((x) => applies(x, m)).reduce((s, x) => s + x.amount, 0);
  const expOf = (m) => expenses.filter((x) => x.date?.startsWith(m)).reduce((s, x) => s + x.amount, 0);

  const inc = incOf(month);
  const exp = expOf(month);
  const bal = inc - exp;
  const rate = inc > 0 ? (bal / inc) * 100 : null;

  const months = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(currentMonth(), i - 11);
    return { key, label: monthShort(key), inc: incOf(key), exp: expOf(key) };
  });
  const max = Math.max(...months.flatMap((m) => [m.inc, m.exp]), 1);

  const list = income
    .filter((x) => applies(x, month))
    .sort((a, b) => dateIn(b, month).localeCompare(dateIn(a, month)));

  return (
    <section>
      <div className="month-nav">
        <button onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <div className="month-title">
          <strong>{monthLong(month)}</strong>
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </div>
        <button onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>

      <div className="stats">
        <div className="stat"><small>Ingresos</small><b className="pos">{eur(inc)}</b></div>
        <div className="stat"><small>Gastos</small><b className="neg">{eur(exp)}</b></div>
        <div className="stat"><small>Balance</small><b className={bal >= 0 ? "pos" : "neg"}>{bal > 0 ? "+" : ""}{eur(bal)}</b></div>
      </div>

      {rate !== null && (
        <p className="muted" style={{ textAlign: "center" }}>
          {bal >= 0
            ? `Este mes ahorras el ${rate.toFixed(0)}% de tus ingresos.`
            : "Este mes gastas más de lo que ingresas."}
        </p>
      )}
      {rate === null && exp > 0 && <p className="muted" style={{ textAlign: "center" }}>No hay ingresos apuntados este mes.</p>}

      <details className="fixed-box">
        <summary>📊 Últimos 12 meses</summary>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          <span className="pos">■</span> Ingresos &nbsp; <span className="neg">■</span> Gastos
        </p>
        <div className="bbars">
          {months.map((m) => (
            <button key={m.key} className={"bb" + (m.key === month ? " active" : "")} onClick={() => setMonth(m.key)}
              title={`${m.label}: +${m.inc.toFixed(2)} € / -${m.exp.toFixed(2)} €`}>
              <span className="bb-pair">
                <i className="inc" style={{ height: `${(m.inc / max) * 100}%` }} />
                <i className="exp" style={{ height: `${(m.exp / max) * 100}%` }} />
              </span>
              <span className="bar-label">{m.label}</span>
            </button>
          ))}
        </div>
      </details>

      <h3 className="section-title">Añadir ingreso</h3>
      <IncomeForm onSave={add} label="Añadir ingreso" />

      <h3 className="section-title">Ingresos de {monthLong(month)}</h3>
      <ul className="list">
        {list.map((x) =>
          editingId === x.id ? (
            <li key={x.id} className="editing">
              <div className="grow">
                <IncomeForm
                  initial={x}
                  label="Guardar"
                  onSave={async (d) => {
                    await updateDoc(ref(x.id), d);
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
                {x.recurring && <p className="muted">Al editar un ingreso fijo cambia en todos los meses.</p>}
              </div>
            </li>
          ) : (
            <li key={x.id}>
              <span className="cat-icon" style={{ background: "rgba(52,195,143,.18)" }}>{INCOME_CATS[x.category] || "💰"}</span>
              <span className="grow">
                {x.concept}
                <small className="muted"> · {dateIn(x, month)}{x.recurring ? (x.endMonth ? ` · 🔁 hasta ${monthLong(x.endMonth)}` : " · 🔁 fijo") : ""}</small>
              </span>
              <b className="pos">+{eur(x.amount)}</b>
              {x.recurring && !x.endMonth && (
                <button
                  className="icon"
                  title="Dejar de repetir (este mes será el último)"
                  onClick={() => window.confirm("¿Dejar de contar este ingreso a partir del mes siguiente?") && updateDoc(ref(x.id), { endMonth: currentMonth() })}
                >
                  ⏹️
                </button>
              )}
              <button className="icon" onClick={() => setEditingId(x.id)} title="Editar">✏️</button>
              <button
                className="icon"
                title="Eliminar"
                onClick={() => window.confirm(x.recurring ? "Se borrará de todos los meses. ¿Continuar?" : "¿Eliminar este ingreso?") && deleteDoc(ref(x.id))}
              >
                🗑️
              </button>
            </li>
          )
        )}
        {!list.length && <p className="muted">No hay ingresos este mes.</p>}
      </ul>
    </section>
  );
}