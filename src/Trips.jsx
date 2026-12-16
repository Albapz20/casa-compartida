import { useState } from "react";
import {
  addDoc, collection, deleteDoc, doc, getDoc, serverTimestamp, updateDoc, writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import DonutChart from "./DonutChart";
import PayerSelect from "./PayerSelect";
import { JOINT, payerName } from "./categories";
import { iso } from "./dates";

const TCATS = {
  Transporte:  { color: "#5b8def", icon: "🚆" },
  Alojamiento: { color: "#a66cff", icon: "🏨" },
  Comida:      { color: "#34c38f", icon: "🍽️" },
  Ocio:        { color: "#f5a524", icon: "🎟️" },
  Compras:     { color: "#ec5fa7", icon: "🛍️" },
  Otros:       { color: "#9aa3b2", icon: "📦" },
};
const tcat = (x) => (TCATS[x.category] ? x.category : "Otros");
const eur = (n) => `${n.toFixed(2)} €`;
const fmt = (s) => new Date(s + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const round2 = (n) => Math.round(n * 100) / 100;

// Cuánto ha pagado cada uno, cuánto le toca y su saldo (positivo = le deben)
function calc(items, people) {
  const paid = {}, share = {}, bal = {};
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  people.forEach((u) => { paid[u] = 0; share[u] = 0; bal[u] = 0; });
  items.forEach((i) => {
    if (i.kind === "payment") {
      add(bal, i.from, i.amount);
      add(bal, i.to, -i.amount);
      return;
    }
    if (i.paidBy === JOINT) return; // cuenta conjunta: nadie debe nada
    const split = i.splitAmong?.length ? i.splitAmong : people;
    add(paid, i.paidBy, i.amount);
    add(bal, i.paidBy, i.amount);
    split.forEach((u) => {
      add(share, u, i.amount / split.length);
      add(bal, u, -i.amount / split.length);
    });
  });
  return { paid, share, bal };
}

// Pagos mínimos para dejarlo todo saldado
function transfers(bal) {
  const cr = [], de = [];
  Object.entries(bal).forEach(([u, v]) => {
    const c = round2(v);
    if (c > 0.005) cr.push([u, c]);
    else if (c < -0.005) de.push([u, -c]);
  });
  cr.sort((a, b) => b[1] - a[1]);
  de.sort((a, b) => b[1] - a[1]);
  const out = [];
  let i = 0, j = 0;
  while (i < de.length && j < cr.length) {
    const amt = Math.min(de[i][1], cr[j][1]);
    out.push({ from: de[i][0], to: cr[j][0], amount: round2(amt) });
    de[i][1] = round2(de[i][1] - amt);
    cr[j][1] = round2(cr[j][1] - amt);
    if (de[i][1] <= 0.005) i++;
    if (cr[j][1] <= 0.005) j++;
  }
  return out;
}

function TripForm({ initial, members, onSave, onCancel, label, showCal }) {
  const [name, setName] = useState(initial?.name || "");
  const [start, setStart] = useState(initial?.start || iso());
  const [end, setEnd] = useState(initial?.end || iso());
  const [budget, setBudget] = useState(initial?.budget ?? "");
  const [people, setPeople] = useState(initial?.people || members.map((m) => m.uid));
  const [cal, setCal] = useState(true);
  const [err, setErr] = useState("");

  const toggle = (uid) =>
    setPeople((p) => (p.includes(uid) ? p.filter((x) => x !== uid) : [...p, uid]));
  const onStart = (v) => {
    setStart(v);
    if (end < v) setEnd(v);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!people.length) return setErr("Elige al menos una persona.");
    await onSave(
      {
        name: name.trim(),
        start,
        end: end < start ? start : end,
        budget: budget === "" ? null : parseFloat(budget),
        people,
      },
      cal
    );
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input className="grow2" placeholder="Nombre del viaje (ej. Roma)" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className="amt" type="number" min="0" step="0.01" placeholder="Presupuesto € (opc.)" value={budget} onChange={(e) => setBudget(e.target.value)} />
      </div>
      <div className="xrow">
        <label className="check">Desde <input type="date" value={start} onChange={(e) => onStart(e.target.value)} required /></label>
        <label className="check">Hasta <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required /></label>
      </div>
      {members.length > 1 && (
        <div>
          <p className="muted" style={{ margin: "0 0 0.3rem" }}>¿Quién va?</p>
          <div className="picks">
            {members.map((m) => (
              <label key={m.uid} className={people.includes(m.uid) ? "on" : ""}>
                <input type="checkbox" hidden checked={people.includes(m.uid)} onChange={() => toggle(m.uid)} />
                {people.includes(m.uid) ? "✔ " : ""}{m.name}
              </label>
            ))}
          </div>
        </div>
      )}
      {showCal && (
        <label className="check">
          <input type="checkbox" checked={cal} onChange={(e) => setCal(e.target.checked)} />
          📅 Añadir al calendario
        </label>
      )}
      {err && <p className="error">{err}</p>}
      <div className="actions">
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

function TripExpenseForm({ initial, trip, people, userId, onSave, onCancel, label }) {
  const multi = people.length > 1;
  const inRange = (d) => d >= trip.start && d <= trip.end;
  const [concept, setConcept] = useState(initial?.concept || "");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [category, setCategory] = useState(initial ? tcat(initial) : "Comida");
  const [date, setDate] = useState(initial?.date || (inRange(iso()) ? iso() : trip.start));
  const [paidBy, setPaidBy] = useState(
    initial?.paidBy || (people.some((p) => p.uid === userId) ? userId : people[0]?.uid)
  );
  const [split, setSplit] = useState(
    initial?.splitAmong?.length ? initial.splitAmong : people.map((p) => p.uid)
  );
  const [err, setErr] = useState("");

  const toggle = (uid) =>
    setSplit((s) => (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]));

  const submit = async (e) => {
    e.preventDefault();
    const joint = paidBy === JOINT;
    if (multi && !joint && !split.length) return setErr("Elige entre quién se reparte.");
    await onSave({
      concept: concept.trim(),
      amount: parseFloat(amount),
      category,
      date,
      paidBy: multi ? paidBy : people[0]?.uid || userId,
      splitAmong: multi && !joint ? split : [],
    });
    if (!initial) {
      setConcept("");
      setAmount("");
    }
    setErr("");
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input className="grow2" placeholder="Concepto (ej. Cena)" value={concept} onChange={(e) => setConcept(e.target.value)} required />
        <input className="amt" type="number" min="0" step="0.01" placeholder="Importe €" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="xrow">
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.keys(TCATS).map((c) => <option key={c} value={c}>{TCATS[c].icon} {c}</option>)}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        {multi && <PayerSelect value={paidBy} onChange={setPaidBy} members={people} />}
      </div>
      {multi && paidBy !== JOINT && (
        <div>
          <p className="muted" style={{ margin: "0 0 0.3rem" }}>Se reparte entre:</p>
          <div className="picks">
            {people.map((p) => (
              <label key={p.uid} className={split.includes(p.uid) ? "on" : ""}>
                <input type="checkbox" hidden checked={split.includes(p.uid)} onChange={() => toggle(p.uid)} />
                {split.includes(p.uid) ? "✔ " : ""}{p.name}
              </label>
            ))}
          </div>
        </div>
      )}
      {err && <p className="error">{err}</p>}
      <div className="actions">
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

function TripDetail({ trip, items, members, user, familyId, onBack, onUpdate, onDelete }) {
  const [editingTrip, setEditingTrip] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const itemRef = (id) => doc(db, "families", familyId, "tripItems", id);
  const nameOf = (uid) => payerName(uid, members);
  const people = members.filter((m) => trip.people.includes(m.uid));
  const multi = trip.people.length > 1;

  const mine = items.filter((i) => i.tripId === trip.id);
  const exps = mine.filter((i) => i.kind === "expense").sort((a, b) => b.date.localeCompare(a.date));
  const pays = mine.filter((i) => i.kind === "payment");
  const total = exps.reduce((s, i) => s + i.amount, 0);

  const { paid, share, bal } = calc(mine, trip.people);
  const pending = transfers(bal);

  const byCat = Object.keys(TCATS)
    .map((label) => ({
      label,
      icon: TCATS[label].icon,
      color: TCATS[label].color,
      value: exps.filter((x) => tcat(x) === label).reduce((s, x) => s + x.amount, 0),
    }))
    .filter((d) => d.value > 0);

  const addExpense = (data) =>
    addDoc(collection(db, "families", familyId, "tripItems"), {
      ...data, tripId: trip.id, kind: "expense", createdAt: serverTimestamp(),
    });

  const saveEdit = async (x, data) => {
    await updateDoc(itemRef(x.id), data);
    setEditingId(null);
  };

  const settle = (t) =>
    addDoc(collection(db, "families", familyId, "tripItems"), {
      tripId: trip.id, kind: "payment", from: t.from, to: t.to, amount: t.amount,
      date: iso(), createdAt: serverTimestamp(),
    });

  const pct = trip.budget ? (total / trip.budget) * 100 : 0;

  return (
    <section>
      <button className="link" onClick={onBack}>← Todos los viajes</button>

      {editingTrip ? (
        <div className="panel">
          <TripForm
            initial={trip}
            members={members}
            label="Guardar viaje"
            onSave={async (data) => { await onUpdate(trip, data); setEditingTrip(false); }}
            onCancel={() => setEditingTrip(false)}
          />
        </div>
      ) : (
        <div className="row between" style={{ alignItems: "flex-start" }}>
          <div>
            <h2 className="page-title" style={{ margin: 0 }}>✈️ {trip.name}</h2>
            <p className="muted" style={{ margin: "0.2rem 0" }}>
              {fmt(trip.start)} → {fmt(trip.end)}
              {multi ? ` · ${people.map((p) => p.name).join(", ")}` : ""}
            </p>
          </div>
          <div>
            <button className="icon" onClick={() => setEditingTrip(true)} title="Editar viaje">✏️</button>
            <button className="icon" onClick={() => onDelete(trip)} title="Eliminar viaje">🗑️</button>
          </div>
        </div>
      )}

      <p className="month-summary" style={{ textAlign: "left" }}>
        Gastado: <b>{eur(total)}</b>
        {trip.budget ? <span className="muted"> de {eur(trip.budget)}</span> : null}
      </p>
      {trip.budget ? (
        <div className={"progress" + (pct > 100 ? " over" : "")}>
          <i style={{ width: `${Math.min(pct, 100)}%` }} />
        </div>
      ) : null}

      <h3 className="section-title">Añadir gasto del viaje</h3>
      <TripExpenseForm trip={trip} people={people} userId={user.uid} onSave={addExpense} label="Añadir gasto" />

      {multi && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>⚖️ Quién debe a quién</h3>
          {pending.length ? (
            pending.map((t, k) => (
              <div key={k} className="transfer">
                <span><b>{nameOf(t.from)}</b> debe <b>{eur(t.amount)}</b> a <b>{nameOf(t.to)}</b></span>
                <button onClick={() => settle(t)}>✔ Marcar pagado</button>
              </div>
            ))
          ) : (
            <p className="muted" style={{ margin: 0 }}>{exps.length ? "Todo saldado 🎉" : "Aún no hay gastos."}</p>
          )}
          {exps.length > 0 && (
            <details style={{ marginTop: "0.6rem" }}>
              <summary>Ver detalle por persona</summary>
              <table className="tbl">
                <thead>
                  <tr><th></th><th>Pagó</th><th>Le toca</th><th>Saldo</th></tr>
                </thead>
                <tbody>
                  {trip.people.map((u) => (
                    <tr key={u}>
                      <td>{nameOf(u)}</td>
                      <td>{eur(paid[u] || 0)}</td>
                      <td>{eur(share[u] || 0)}</td>
                      <td style={{ color: bal[u] >= 0 ? "#2fa36b" : "var(--danger)" }}>
                        {bal[u] > 0 ? "+" : ""}{eur(bal[u] || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">Los gastos de cuenta conjunta suman al total, pero no generan deudas.</p>
            </details>
          )}
        </div>
      )}

      {total > 0 && (
        <div className="chart-box">
          <DonutChart data={byCat} total={total} label="Total del viaje" />
          <ul className="legend">
            {byCat.map((d) => (
              <li key={d.label}>
                <span className="dot" style={{ background: d.color }} />
                {d.icon} {d.label}: <b>{eur(d.value)}</b> ({((d.value / total) * 100).toFixed(0)}%)
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="list">
        {exps.map((x) =>
          editingId === x.id ? (
            <li key={x.id} className="editing">
              <div className="grow">
                <TripExpenseForm
                  initial={x} trip={trip} people={people} userId={user.uid} label="Guardar"
                  onSave={(data) => saveEdit(x, data)} onCancel={() => setEditingId(null)}
                />
              </div>
            </li>
          ) : (
            <li key={x.id}>
              <span className="cat-icon" style={{ background: TCATS[tcat(x)].color + "22" }}>{TCATS[tcat(x)].icon}</span>
              <span className="grow">
                {x.concept}
                <small className="muted">
                  {" "}· {fmt(x.date)}{multi ? ` · ${nameOf(x.paidBy)}` : ""}
                  {multi && x.paidBy !== JOINT && x.splitAmong?.length && x.splitAmong.length < trip.people.length
                    ? ` · entre ${x.splitAmong.length}` : ""}
                </small>
              </span>
              <b>{eur(x.amount)}</b>
              <button className="icon" onClick={() => setEditingId(x.id)} title="Editar">✏️</button>
              <button className="icon" onClick={() => deleteDoc(itemRef(x.id))} title="Eliminar">🗑️</button>
            </li>
          )
        )}
        {pays.map((p) => (
          <li key={p.id} className="paid-row">
            <span className="cat-icon" style={{ background: "rgba(47,163,107,.15)" }}>💸</span>
            <span className="grow">
              {nameOf(p.from)} pagó a {nameOf(p.to)}
              <small className="muted"> · {fmt(p.date)}</small>
            </span>
            <b>{eur(p.amount)}</b>
            <button className="icon" onClick={() => deleteDoc(itemRef(p.id))} title="Deshacer">🗑️</button>
          </li>
        ))}
        {!exps.length && !pays.length && <p className="muted">Todavía no hay gastos en este viaje.</p>}
      </ul>
    </section>
  );
}

export default function Trips({ familyId, members, user }) {
  const trips = useCollection(familyId, "trips");
  const items = useCollection(familyId, "tripItems");
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);

  const col = (name) => collection(db, "families", familyId, name);
  const today = iso();

  const eventData = (t) => ({
    title: `✈️ ${t.name}`,
    date: t.start,
    endDate: t.end > t.start ? t.end : "",
  });

  const create = async (data, addToCal) => {
    const tRef = doc(col("trips"));
    const batch = writeBatch(db);
    let eventId = null;
    if (addToCal) {
      const eRef = doc(col("events"));
      eventId = eRef.id;
      batch.set(eRef, {
        ...eventData(data), time: "", type: "Viaje", yearly: false, note: "",
        createdBy: user.uid, createdAt: serverTimestamp(),
      });
    }
    batch.set(tRef, { ...data, eventId, createdBy: user.uid, createdAt: serverTimestamp() });
    await batch.commit();
    setCreating(false);
    setOpenId(tRef.id);
  };

  const update = async (trip, data) => {
    await updateDoc(doc(col("trips"), trip.id), data);
    if (trip.eventId) {
      const eRef = doc(col("events"), trip.eventId);
      const snap = await getDoc(eRef);
      if (snap.exists()) await updateDoc(eRef, eventData(data));
    }
  };

  const remove = async (trip) => {
    if (!window.confirm(`¿Eliminar el viaje "${trip.name}" y todos sus gastos?`)) return;
    const batch = writeBatch(db);
    batch.delete(doc(col("trips"), trip.id));
    items.filter((i) => i.tripId === trip.id).forEach((i) => batch.delete(doc(col("tripItems"), i.id)));
    if (trip.eventId) batch.delete(doc(col("events"), trip.eventId));
    await batch.commit();
    setOpenId(null);
  };

  const open = trips.find((t) => t.id === openId);
  if (open) {
    return (
      <TripDetail
        trip={open} items={items} members={members} user={user} familyId={familyId}
        onBack={() => setOpenId(null)} onUpdate={update} onDelete={remove}
      />
    );
  }

  const sorted = [...trips].sort((a, b) => b.start.localeCompare(a.start));
  const spent = (t) =>
    items.filter((i) => i.tripId === t.id && i.kind === "expense").reduce((s, i) => s + i.amount, 0);
  const status = (t) =>
    t.end < today ? "Terminado" : t.start > today ? "Próximo" : "En curso";

  return (
    <section>
      {creating ? (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>✈️ Nuevo viaje</h3>
          <TripForm members={members} label="Crear viaje" showCal onSave={create} onCancel={() => setCreating(false)} />
        </div>
      ) : (
        <p><button className="primary" onClick={() => setCreating(true)}>➕ Nuevo viaje</button></p>
      )}

      <div className="trips">
        {sorted.map((t) => {
          const s = spent(t);
          const pct = t.budget ? (s / t.budget) * 100 : 0;
          return (
            <button key={t.id} className="trip-card" onClick={() => setOpenId(t.id)}>
              <div className="row between" style={{ margin: 0 }}>
                <b>✈️ {t.name}</b>
                <span className="badge">{status(t)}</span>
              </div>
              <small className="muted">{fmt(t.start)} → {fmt(t.end)} · {t.people.length} persona{t.people.length > 1 ? "s" : ""}</small>
              <div>
                <b>{eur(s)}</b>
                {t.budget ? <span className="muted"> de {eur(t.budget)}</span> : null}
              </div>
              {t.budget ? (
                <div className={"progress" + (pct > 100 ? " over" : "")}>
                  <i style={{ width: `${Math.min(pct, 100)}%` }} />
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
      {!sorted.length && !creating && (
        <p className="muted">Aún no hay viajes. Crea uno para llevar sus gastos aparte y repartirlos entre todos.</p>
      )}
    </section>
  );
}