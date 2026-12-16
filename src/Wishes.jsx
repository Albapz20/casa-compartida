import { useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { CATEGORIES } from "./categories";
import { saveExpense } from "./expenseApi";
import { iso } from "./dates";

const PRIOS = { Alta: 0, Media: 1, Baja: 2 };
const PRIO_COLOR = { Alta: "#ef5b5b", Media: "#f5a524", Baja: "#34c38f" };
const eur = (n) => `${(n || 0).toFixed(2)} €`;
const href = (u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

function WishForm({ initial, onSave, onCancel, label }) {
  const [name, setName] = useState(initial?.name || "");
  const [price, setPrice] = useState(initial?.price ?? "");
  const [link, setLink] = useState(initial?.link || "");
  const [priority, setPriority] = useState(initial?.priority || "Media");
  const [category, setCategory] = useState(initial?.category || "Otros");

  const submit = async (e) => {
    e.preventDefault();
    await onSave({
      name: name.trim(),
      price: price === "" ? null : parseFloat(price),
      link: link.trim(),
      priority,
      category,
    });
    if (!initial) {
      setName("");
      setPrice("");
      setLink("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input className="grow2" placeholder="¿Qué te gustaría comprar?" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className="amt" type="number" min="0" step="0.01" placeholder="Precio €" value={price} onChange={(e) => setPrice(e.target.value)} />
      </div>
      <div className="xrow">
        <input placeholder="Enlace (opcional)" value={link} onChange={(e) => setLink(e.target.value)} />
        <select value={priority} onChange={(e) => setPriority(e.target.value)} title="Prioridad">
          {Object.keys(PRIOS).map((p) => <option key={p} value={p}>Prioridad {p.toLowerCase()}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} title="Categoría del gasto al comprarlo">
          {Object.keys(CATEGORIES).map((c) => <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>)}
        </select>
      </div>
      <div className="actions">
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

export default function Wishes({ familyId, user }) {
  const wishes = useCollection(familyId, "wishes");
  const [editingId, setEditingId] = useState(null);
  const [showBought, setShowBought] = useState(false);

  const ref = (id) => doc(db, "families", familyId, "wishes", id);

  const add = (data) =>
    addDoc(collection(db, "families", familyId, "wishes"), {
      ...data,
      bought: false,
      createdAt: serverTimestamp(),
    });

  const buy = async (w) => {
    let price = w.price;
    if (!price) {
      const v = window.prompt("¿Cuánto has pagado (€)?");
      price = parseFloat(String(v || "").replace(",", "."));
      if (!(price > 0)) return;
    }
    await saveExpense(
      familyId,
      { concept: w.name, amount: price, category: w.category || "Otros", date: iso(), paidBy: user.uid },
      undefined
    );
    await updateDoc(ref(w.id), { bought: true, boughtAt: iso(), price });
  };

  const pending = wishes
    .filter((w) => !w.bought)
    .sort((a, b) => PRIOS[a.priority] - PRIOS[b.priority] || (a.name || "").localeCompare(b.name || ""));
  const bought = wishes.filter((w) => w.bought).sort((a, b) => (b.boughtAt || "").localeCompare(a.boughtAt || ""));
  const total = pending.reduce((s, w) => s + (w.price || 0), 0);

  return (
    <section>
      <WishForm onSave={add} label="Añadir deseo" />

      {pending.length > 0 && (
        <p className="muted">{pending.length} deseo(s) · en total <b>{eur(total)}</b></p>
      )}

      <ul className="list">
        {pending.map((w) =>
          editingId === w.id ? (
            <li key={w.id} className="editing">
              <div className="grow">
                <WishForm
                  initial={w}
                  label="Guardar"
                  onSave={async (d) => {
                    await updateDoc(ref(w.id), d);
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
              </div>
            </li>
          ) : (
            <li key={w.id}>
              <span className="prio" style={{ background: PRIO_COLOR[w.priority] }} title={`Prioridad ${w.priority?.toLowerCase()}`} />
              <span className="grow">
                {w.name}
                {w.link && (
                  <small> · <a href={href(w.link)} target="_blank" rel="noopener noreferrer">ver enlace</a></small>
                )}
              </span>
              {w.price ? <b>{eur(w.price)}</b> : <span className="muted">sin precio</span>}
              <button onClick={() => buy(w)} title="Lo he comprado: se registra como gasto">Comprado</button>
              <button className="icon" onClick={() => setEditingId(w.id)} title="Editar">✏️</button>
              <button className="icon" onClick={() => deleteDoc(ref(w.id))} title="Eliminar">🗑️</button>
            </li>
          )
        )}
        {!pending.length && <p className="muted">Tu lista está vacía. Apunta aquí lo que quieras comprarte.</p>}
      </ul>

      {bought.length > 0 && (
        <>
          <button className="link" onClick={() => setShowBought(!showBought)}>
            {showBought ? "Ocultar" : "Ver"} comprados ({bought.length})
          </button>
          {showBought && (
            <ul className="list">
              {bought.map((w) => (
                <li key={w.id} className="done">
                  <span className="grow">{w.name}<small className="muted"> · {w.boughtAt} · pasado a gastos</small></span>
                  <b>{eur(w.price)}</b>
                  <button className="icon" onClick={() => deleteDoc(ref(w.id))} title="Quitar de la lista">🗑️</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}