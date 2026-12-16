import { useState } from "react";
import {
  addDoc, collection, deleteDoc, doc, increment, serverTimestamp, setDoc, updateDoc, writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import ExpenseForm from "./ExpenseForm";
import { saveExpense } from "./expenseApi";

const SECTIONS = {
  "Frutas y verduras": "🥦",
  "Carne y pescado": "🥩",
  "Lácteos y huevos": "🥛",
  "Panadería": "🥖",
  "Despensa": "🥫",
  "Bebidas": "🥤",
  "Congelados": "🧊",
  "Limpieza": "🧽",
  "Higiene": "🧴",
  "Mascotas": "🐾",
  "Otros": "📦",
};
const UNITS = ["ud", "kg", "g", "l", "pack", "caja"];

const step = (u) => (u === "g" ? 100 : u === "kg" || u === "l" ? 0.5 : 1);
const sectionOf = (i) => (SECTIONS[i.section] ? i.section : "Otros");
const histId = (name) => "h_" + encodeURIComponent(name.trim().toLowerCase());

export default function Shopping({ familyId, members, user }) {
  const items = useCollection(familyId, "shopping");
  const history = useCollection(familyId, "shoppingHistory");

  const [name, setName] = useState("");
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState("ud");
  const [section, setSection] = useState("Despensa");
  const [checkout, setCheckout] = useState(false);
  const [clearAfter, setClearAfter] = useState(true);

  const itemRef = (id) => doc(db, "families", familyId, "shopping", id);

  const addItem = async ({ name, qty, unit, section }) => {
    const clean = name.trim();
    if (!clean) return;
    await Promise.all([
      addDoc(collection(db, "families", familyId, "shopping"), {
        name: clean, qty, unit, section, bought: false, createdAt: serverTimestamp(),
      }),
      setDoc(
        doc(db, "families", familyId, "shoppingHistory", histId(clean)),
        { name: clean, qty, unit, section, count: increment(1) },
        { merge: true }
      ),
    ]);
  };

  const onNameChange = (v) => {
    setName(v);
    const h = history.find((x) => x.name.toLowerCase() === v.trim().toLowerCase());
    if (h) {
      setSection(h.section);
      setUnit(h.unit);
      setQty(h.qty || 1);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    await addItem({ name, qty: Number(qty) || 1, unit, section });
    setName("");
    setQty(1);
  };

  const change = (i, dir) => {
    const s = step(i.unit);
    const q = Math.max(s, Number(((i.qty ?? 1) + dir * s).toFixed(2)));
    updateDoc(itemRef(i.id), { qty: q });
  };

  const toggle = (i) => updateDoc(itemRef(i.id), { bought: !i.bought });
  const remove = (i) => deleteDoc(itemRef(i.id));

  const bought = items.filter((i) => i.bought);

  const clearBought = async () => {
    if (!bought.length) return;
    const batch = writeBatch(db);
    bought.forEach((i) => batch.delete(itemRef(i.id)));
    await batch.commit();
  };

  const onList = new Set(items.filter((i) => !i.bought).map((i) => i.name.toLowerCase()));
  const habitual = history
    .filter((h) => !onList.has(h.name.toLowerCase()))
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .slice(0, 14);

  const groups = Object.keys(SECTIONS)
    .map((s) => ({
      s,
      list: items
        .filter((i) => sectionOf(i) === s)
        .sort((a, b) => Number(a.bought) - Number(b.bought) || a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.list.length);

  return (
    <section>
      <form className="xform" onSubmit={submit}>
        <div className="xrow">
          <input
            className="grow2"
            list="habituales"
            placeholder="Producto (ej. Leche)"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            required
          />
          <datalist id="habituales">
            {history.map((h) => <option key={h.id} value={h.name} />)}
          </datalist>
          <input className="sm" type="number" min="0.1" step="any" value={qty} onChange={(e) => setQty(e.target.value)} title="Cantidad" />
          <select className="sm" value={unit} onChange={(e) => setUnit(e.target.value)} title="Unidad">
            {UNITS.map((u) => <option key={u}>{u}</option>)}
          </select>
        </div>
        <div className="xrow">
          <select value={section} onChange={(e) => setSection(e.target.value)}>
            {Object.keys(SECTIONS).map((s) => (
              <option key={s} value={s}>{SECTIONS[s]} {s}</option>
            ))}
          </select>
          <button className="primary auto">Añadir</button>
        </div>
      </form>

      {habitual.length > 0 && (
        <>
          <p className="muted">Habituales (toca para añadir):</p>
          <div className="quick">
            {habitual.map((h) => (
              <button
                key={h.id}
                onClick={() => addItem({ name: h.name, qty: h.qty || 1, unit: h.unit || "ud", section: h.section || "Otros" })}
              >
                {SECTIONS[h.section] || "📦"} {h.name}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="row between">
        <p className="muted" style={{ margin: 0 }}>{items.filter((i) => !i.bought).length} por comprar</p>
        <div className="row" style={{ margin: 0 }}>
          {bought.length > 0 && !checkout && (
            <button className="primary" onClick={() => setCheckout(true)}>🧾 Registrar gasto</button>
          )}
          <button onClick={clearBought}>🧹 Quitar comprados</button>
        </div>
      </div>

      {checkout && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>🧾 Gasto de la compra</h3>
          <ExpenseForm
            defaults={{ concept: "Compra" }}
            lockCategory="Alimentación"
            members={members}
            userId={user.uid}
            label="Guardar gasto"
            onSave={async (data, ticket) => {
              await saveExpense(familyId, data, ticket);
              if (clearAfter) await clearBought();
              setCheckout(false);
            }}
            onCancel={() => setCheckout(false)}
          />
          <label className="check">
            <input type="checkbox" checked={clearAfter} onChange={(e) => setClearAfter(e.target.checked)} />
            Quitar de la lista los {bought.length} productos comprados
          </label>
        </div>
      )}

      {groups.map((g) => (
        <div key={g.s}>
          <h4 className="section-head">{SECTIONS[g.s]} {g.s}</h4>
          <ul className="list">
            {g.list.map((i) => (
              <li key={i.id} className={i.bought ? "done" : ""}>
                <input type="checkbox" checked={i.bought} onChange={() => toggle(i)} />
                <span className="grow cap">{i.name}</span>
                <span className="qty">
                  <button onClick={() => change(i, -1)}>−</button>
                  <span>{i.qty ?? 1} {i.unit || "ud"}</span>
                  <button onClick={() => change(i, 1)}>+</button>
                </span>
                <button className="icon" onClick={() => remove(i)} title="Eliminar">🗑️</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!items.length && <p className="muted">La lista está vacía.</p>}
    </section>
  );
}