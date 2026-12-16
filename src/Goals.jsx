import { useState } from "react";
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { iso, currentMonth, monthLong } from "./dates";

const ICONS = ["🎯", "✈️", "🏠", "🚗", "💻", "🎓", "💍", "🛋️", "🌴", "🎁"];
const eur = (n) => `${(n || 0).toFixed(2)} €`;
const round2 = (n) => Math.round(n * 100) / 100;
const uid = () => Math.random().toString(36).slice(2, 9);
const monthsUntil = (m) => {
  const [y1, m1] = currentMonth().split("-").map(Number);
  const [y2, m2] = m.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};
const fmt = (s) => new Date(s + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });

function GoalForm({ initial, onSave, onCancel, label }) {
  const [name, setName] = useState(initial?.name || "");
  const [icon, setIcon] = useState(initial?.icon || "🎯");
  const [target, setTarget] = useState(initial?.target ?? "");
  const [deadline, setDeadline] = useState(initial?.deadline || "");

  const submit = async (e) => {
    e.preventDefault();
    await onSave({ name: name.trim(), icon, target: parseFloat(target), deadline });
    if (!initial) {
      setName("");
      setTarget("");
      setDeadline("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <select className="sm" value={icon} onChange={(e) => setIcon(e.target.value)}>
          {ICONS.map((i) => <option key={i}>{i}</option>)}
        </select>
        <input className="grow2" placeholder="Objetivo (ej. Viaje a Japón)" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className="amt" type="number" min="1" step="0.01" placeholder="Meta €" value={target} onChange={(e) => setTarget(e.target.value)} required />
      </div>
      <div className="xrow">
        <label className="check">
          Fecha límite (opcional)
          <input type="month" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        {onCancel && <button type="button" className="auto" onClick={onCancel}>Cancelar</button>}
        <button className="primary auto">{label}</button>
      </div>
    </form>
  );
}

function GoalCard({ goal: g, familyId, members, user, shared }) {
  const ref = doc(db, "families", familyId, "goals", g.id);
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(iso());
  const [err, setErr] = useState("");

  const contribs = g.contribs || [];
  const saved = round2(contribs.reduce((s, c) => s + c.amount, 0));
  const pct = g.target ? Math.min((saved / g.target) * 100, 100) : 0;
  const left = Math.max(g.target - saved, 0);
  const done = saved >= g.target;
  const nameOf = (u) => (u === user.uid ? "Tú" : members.find((m) => m.uid === u)?.name || "Antiguo miembro");

  let hint = "";
  if (!done && g.deadline) {
    const ml = monthsUntil(g.deadline);
    if (ml < 0) hint = "La fecha límite ya ha pasado.";
    else if (ml === 0) hint = `Este es el último mes: faltan ${eur(left)}.`;
    else hint = `Para llegar en ${monthLong(g.deadline)} necesitas ${eur(left / ml)} al mes.`;
  }

  const move = async (sign) => {
    const v = parseFloat(amount);
    if (!(v > 0)) return setErr("Escribe un importe mayor que 0.");
    if (sign < 0 && v > saved) return setErr("No puedes retirar más de lo ahorrado.");
    setErr("");
    await updateDoc(ref, { contribs: arrayUnion({ id: uid(), amount: sign * v, date, by: user.uid }) });
    setAmount("");
  };

  const remove = () => {
    if (window.confirm(`¿Eliminar el objetivo "${g.name}" y su historial?`)) deleteDoc(ref);
  };

  const perPerson = members
    .map((m) => ({ name: m.uid === user.uid ? "Tú" : m.name, total: contribs.filter((c) => c.by === m.uid).reduce((s, c) => s + c.amount, 0) }))
    .filter((p) => p.total !== 0);

  if (editing) {
    return (
      <div className="block">
        <GoalForm
          initial={g}
          label="Guardar"
          onSave={async (d) => {
            await updateDoc(ref, d);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="block">
      <div className="row between" style={{ marginBottom: "0.4rem" }}>
        <b>{g.icon || "🎯"} {g.name}</b>
        <span>
          <button className="icon" onClick={() => setEditing(true)} title="Editar">✏️</button>
          <button className="icon" onClick={remove} title="Eliminar">🗑️</button>
        </span>
      </div>

      <div className={"progress" + (done ? " done" : "")}><i style={{ width: `${pct}%` }} /></div>
      <p style={{ margin: "0.5rem 0 0.2rem" }}>
        <b>{eur(saved)}</b> <span className="muted">de {eur(g.target)} · {pct.toFixed(0)}%</span>
      </p>
      {done ? (
        <p className="pos" style={{ margin: 0 }}><b>¡Objetivo conseguido! 🎉</b></p>
      ) : (
        <p className="muted" style={{ margin: 0 }}>Faltan {eur(left)}. {hint}</p>
      )}

      {shared && perPerson.length > 0 && (
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {perPerson.map((p) => `${p.name}: ${eur(p.total)}`).join(" · ")}
        </p>
      )}

      <div className="xrow" style={{ marginTop: "0.7rem" }}>
        <input type="number" min="0" step="0.01" placeholder="Importe €" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="primary auto" onClick={() => move(1)}>Aportar</button>
        <button className="auto" onClick={() => move(-1)}>Retirar</button>
      </div>
      {err && <p className="error">{err}</p>}

      {contribs.length > 0 && (
        <details style={{ marginTop: "0.5rem" }}>
          <summary className="muted">Historial ({contribs.length})</summary>
          <ul className="list">
            {[...contribs].sort((a, b) => b.date.localeCompare(a.date)).map((c) => (
              <li key={c.id}>
                <span className="grow">
                  {c.amount >= 0 ? "Aportación" : "Retirada"}
                  <small className="muted"> · {fmt(c.date)}{shared ? ` · ${nameOf(c.by)}` : ""}</small>
                </span>
                <b className={c.amount >= 0 ? "pos" : "neg"}>{c.amount >= 0 ? "+" : ""}{eur(c.amount)}</b>
                {c.by === user.uid && (
                  <button className="icon" onClick={() => updateDoc(ref, { contribs: arrayRemove(c) })} title="Borrar">🗑️</button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function Goals({ familyId, members, user }) {
  const goals = useCollection(familyId, "goals");
  const [creating, setCreating] = useState(false);
  const shared = members.length > 1;

  const add = async (data) => {
    await addDoc(collection(db, "families", familyId, "goals"), {
      ...data,
      contribs: [],
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    setCreating(false);
  };

  const savedOf = (g) => (g.contribs || []).reduce((s, c) => s + c.amount, 0);
  const sorted = [...goals].sort(
    (a, b) => Number(savedOf(a) >= a.target) - Number(savedOf(b) >= b.target) || (a.name || "").localeCompare(b.name || "")
  );
  const totalSaved = goals.reduce((s, g) => s + savedOf(g), 0);

  return (
    <section>
      {creating ? (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Nuevo objetivo de ahorro</h3>
          <GoalForm label="Crear objetivo" onSave={add} onCancel={() => setCreating(false)} />
        </div>
      ) : (
        <div className="row between">
          <button className="primary" onClick={() => setCreating(true)}>Nuevo objetivo</button>
          {goals.length > 0 && <span className="muted">Total ahorrado: <b>{eur(totalSaved)}</b></span>}
        </div>
      )}

      {sorted.map((g) => (
        <GoalCard key={g.id} goal={g} familyId={familyId} members={members} user={user} shared={shared} />
      ))}

      {!sorted.length && !creating && (
        <p className="muted">
          {shared
            ? "Crea un objetivo común (vacaciones, reforma, fondo de emergencia) y apuntad cada uno lo que aportáis."
            : "Crea un objetivo (un viaje, un ordenador, un colchón de emergencia) y apunta lo que vas ahorrando."}
        </p>
      )}
    </section>
  );
}