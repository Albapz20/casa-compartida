import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import DonutChart from "./DonutChart";
import MonthBars from "./MonthBars";
import ExpenseForm from "./ExpenseForm";
import FixedExpenses from "./FixedExpenses";
import { spaceLabel } from "./FamilyIcon";
import { CATEGORIES, JOINT, catOf, payerName } from "./categories";
import { saveExpense, deleteExpense } from "./expenseApi";
import { currentMonth, shiftMonth, monthLong, monthShort } from "./dates";

function TicketModal({ familyId, expenseId, onClose }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getDoc(doc(db, "families", familyId, "tickets", expenseId))
      .then((s) => (s.exists() ? setSrc(s.data().data) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [familyId, expenseId]);

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        {src && <img src={src} alt="Ticket" />}
        {!src && !failed && <p className="muted">Cargando…</p>}
        {failed && <p className="error">No se pudo cargar el ticket.</p>}
        <p><button onClick={onClose}>Cerrar</button></p>
      </div>
    </div>
  );
}

// Copia un gasto (y su ticket) a otra de tus unidades
function CopyModal({ expense, fromId, spaces, userId, onClose }) {
  const targets = spaces.filter((s) => s.id !== fromId);
  const [dest, setDest] = useState(targets[0]?.id || "");
  const [state, setState] = useState("idle"); // idle | busy | done | error

  const copy = async () => {
    setState("busy");
    try {
      const space = targets.find((s) => s.id === dest);
      let paidBy = expense.paidBy;
      if (paidBy === JOINT) {
        if (space.members.length < 2) paidBy = userId;
      } else if (!space.members.includes(paidBy)) {
        paidBy = userId;
      }

      let ticket;
      if (expense.hasTicket) {
        const s = await getDoc(doc(db, "families", fromId, "tickets", expense.id));
        if (s.exists()) ticket = s.data().data;
      }

      await saveExpense(
        dest,
        {
          concept: expense.concept,
          amount: expense.amount,
          category: expense.category,
          date: expense.date,
          paidBy,
        },
        ticket
      );
      setState("done");
    } catch {
      setState("error");
    }
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>📋 Copiar gasto a otra unidad</h3>
        <p className="muted"><b>{expense.concept}</b> · {expense.amount.toFixed(2)} €</p>
        {state === "done" ? (
          <p>✅ Copiado. El original sigue en esta unidad.</p>
        ) : (
          <>
            <select value={dest} onChange={(e) => setDest(e.target.value)} style={{ width: "100%" }}>
              {targets.map((s) => <option key={s.id} value={s.id}>{spaceLabel(s)}</option>)}
            </select>
            {state === "error" && <p className="error">No se pudo copiar.</p>}
            <p>
              <button className="primary" onClick={copy} disabled={state === "busy"}>
                {state === "busy" ? "Copiando…" : "Copiar"}
              </button>
            </p>
          </>
        )}
        <p><button onClick={onClose}>Cerrar</button></p>
      </div>
    </div>
  );
}

export default function Expenses({ familyId, members, user, spaces = [] }) {
  const expenses = useCollection(familyId, "expenses");
  const tripItems = useCollection(familyId, "tripItems");
  const [month, setMonth] = useState(currentMonth());
  const [editingId, setEditingId] = useState(null);
  const [ticketId, setTicketId] = useState(null);
  const [copying, setCopying] = useState(null);
  const [withTrips, setWithTrips] = useState(false);
  const multi = members.length > 1;

  const add = (data, ticket) => saveExpense(familyId, data, ticket);

  const saveEdit = async (x, data, ticket) => {
    await saveExpense(familyId, data, ticket, x.id);
    setEditingId(null);
  };

  const tripOf = (m) =>
    tripItems
      .filter((i) => i.kind === "expense" && i.date?.startsWith(m))
      .reduce((s, i) => s + i.amount, 0);

  const totalOf = (m) =>
    expenses.filter((x) => x.date?.startsWith(m)).reduce((s, x) => s + x.amount, 0) +
    (withTrips ? tripOf(m) : 0);

  const monthly = expenses
    .filter((x) => x.date?.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));

  const tripMonth = tripOf(month);
  const total = totalOf(month);
  const prevTotal = totalOf(shiftMonth(month, -1));
  const diff = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null;

  const byCategory = Object.keys(CATEGORIES)
    .map((label) => ({
      label,
      icon: CATEGORIES[label].icon,
      color: CATEGORIES[label].color,
      value: monthly.filter((x) => catOf(x) === label).reduce((s, x) => s + x.amount, 0),
    }))
    .filter((d) => d.value > 0);
  if (withTrips && tripMonth > 0) {
    byCategory.push({ label: "Viajes", icon: "✈️", color: "#2bb3c0", value: tripMonth });
  }

  const months = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(currentMonth(), i - 11);
    return { key, label: monthShort(key), total: totalOf(key) };
  });

  return (
    <section>
      <ExpenseForm members={members} userId={user.uid} onSave={add} label="Añadir gasto" />

      <FixedExpenses familyId={familyId} members={members} userId={user.uid} />

      <details className="fixed-box">
        <summary>📊 Comparar con otros meses</summary>
        <MonthBars months={months} selected={month} onSelect={setMonth} />
      </details>

      <div className="month-nav">
        <button onClick={() => setMonth(shiftMonth(month, -1))} title="Mes anterior">‹</button>
        <div className="month-title">
          <strong>{monthLong(month)}</strong>
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </div>
        <button onClick={() => setMonth(shiftMonth(month, 1))} title="Mes siguiente">›</button>
      </div>

      <p className="month-summary">
        Total del mes: <b>{total.toFixed(2)} €</b>
        {diff !== null && (
          <span className={diff > 0 ? "up" : "down"}>
            {" "}{diff > 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(0)}% vs mes anterior
          </span>
        )}
      </p>

      {tripMonth > 0 && (
        <p className="trip-line">
          ✈️ Viajes este mes: <b>{tripMonth.toFixed(2)} €</b>
          <label className="check">
            <input type="checkbox" checked={withTrips} onChange={(e) => setWithTrips(e.target.checked)} />
            Incluir en el total y la gráfica
          </label>
        </p>
      )}

      {total > 0 ? (
        <div className="chart-box">
          <DonutChart data={byCategory} total={total} />
          <ul className="legend">
            {byCategory.map((d) => (
              <li key={d.label}>
                <span className="dot" style={{ background: d.color }} />
                {d.icon} {d.label}: <b>{d.value.toFixed(2)} €</b> ({((d.value / total) * 100).toFixed(0)}%)
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="muted">No hay gastos este mes.</p>
      )}

      <ul className="list">
        {monthly.map((x) =>
          editingId === x.id ? (
            <li key={x.id} className="editing">
              <div className="grow">
                <ExpenseForm
                  initial={x}
                  members={members}
                  userId={user.uid}
                  label="Guardar"
                  onSave={(data, ticket) => saveEdit(x, data, ticket)}
                  onCancel={() => setEditingId(null)}
                />
              </div>
            </li>
          ) : (
            <li key={x.id}>
              <span className="cat-icon" style={{ background: CATEGORIES[catOf(x)].color + "22" }}>
                {CATEGORIES[catOf(x)].icon}
              </span>
              <span className="grow">
                {x.concept}{" "}
                <small className="muted">
                  · {x.date}{multi ? ` · ${payerName(x.paidBy, members)}` : ""}{x.fixedId ? " · 🔁 fijo" : ""}
                </small>
              </span>
              <b>{x.amount.toFixed(2)} €</b>
              {x.hasTicket && (
                <button className="icon" onClick={() => setTicketId(x.id)} title="Ver ticket">🧾</button>
              )}
              {spaces.length > 1 && (
                <button className="icon" onClick={() => setCopying(x)} title="Copiar a otra unidad">📋</button>
              )}
              <button className="icon" onClick={() => setEditingId(x.id)} title="Editar">✏️</button>
              <button className="icon" onClick={() => deleteExpense(familyId, x.id)} title="Eliminar">🗑️</button>
            </li>
          )
        )}
      </ul>

      {ticketId && <TicketModal familyId={familyId} expenseId={ticketId} onClose={() => setTicketId(null)} />}
      {copying && (
        <CopyModal expense={copying} fromId={familyId} spaces={spaces} userId={user.uid} onClose={() => setCopying(null)} />
      )}
    </section>
  );
}