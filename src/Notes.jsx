import { useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";

const COLORS = ["#fff3b0", "#c9f2d9", "#cfe3ff", "#ffd6e7", "#e5dcff"];

function NoteForm({ initial, onSave, onCancel, label }) {
  const [title, setTitle] = useState(initial?.title || "");
  const [text, setText] = useState(initial?.text || "");
  const [color, setColor] = useState(initial?.color || COLORS[0]);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim() && !text.trim()) return;
    await onSave({ title: title.trim(), text: text.trim(), color });
    if (!initial) {
      setTitle("");
      setText("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <input placeholder="Título (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea placeholder="Escribe tu nota…" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <div className="swatches">
          {COLORS.map((c) => (
            <button
              type="button"
              key={c}
              className={c === color ? "on" : ""}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label="Color de la nota"
            />
          ))}
        </div>
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

export default function Notes({ familyId }) {
  const notes = useCollection(familyId, "notes");
  const [editingId, setEditingId] = useState(null);
  const [q, setQ] = useState("");

  const ref = (id) => doc(db, "families", familyId, "notes", id);

  const add = (data) =>
    addDoc(collection(db, "families", familyId, "notes"), {
      ...data,
      pinned: false,
      updatedAt: serverTimestamp(),
    });

  const saveEdit = async (n, data) => {
    await updateDoc(ref(n.id), { ...data, updatedAt: serverTimestamp() });
    setEditingId(null);
  };

  const ms = (n) => n.updatedAt?.toMillis?.() ?? Date.now();
  const term = q.trim().toLowerCase();

  const shown = notes
    .filter((n) => `${n.title || ""} ${n.text || ""}`.toLowerCase().includes(term))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || ms(b) - ms(a));

  return (
    <section>
      <NoteForm onSave={add} label="Guardar nota" />

      {notes.length > 3 && (
        <input
          className="search"
          placeholder="🔎 Buscar en las notas…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}

      <div className="notes">
        {shown.map((n) =>
          editingId === n.id ? (
            <div key={n.id} className="panel" style={{ gridColumn: "1 / -1" }}>
              <NoteForm
                initial={n}
                label="Guardar"
                onSave={(data) => saveEdit(n, data)}
                onCancel={() => setEditingId(null)}
              />
            </div>
          ) : (
            <article key={n.id} className="note" style={{ background: n.color || COLORS[0] }}>
              {n.title && <h4>{n.pinned ? "📌 " : ""}{n.title}</h4>}
              {!n.title && n.pinned && <h4>📌</h4>}
              {n.text && <p>{n.text}</p>}
              <div className="note-actions">
                <button onClick={() => updateDoc(ref(n.id), { pinned: !n.pinned })} title={n.pinned ? "Desfijar" : "Fijar"}>
                  📌
                </button>
                <button onClick={() => setEditingId(n.id)} title="Editar">✏️</button>
                <button onClick={() => deleteDoc(ref(n.id))} title="Eliminar">🗑️</button>
              </div>
            </article>
          )
        )}
      </div>
      {!shown.length && <p className="muted">{notes.length ? "Ninguna nota coincide." : "Aún no tienes notas."}</p>}
    </section>
  );
}