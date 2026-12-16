import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { iso } from "./dates";
import { notifyUsers } from "./notify";

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

// Próxima fecha en la que la tarea debe volver a aparecer (siempre después de hoy)
function nextDate(rec) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  if (rec.type === "days") {
    d.setDate(d.getDate() + rec.every);
  } else {
    do {
      d.setDate(d.getDate() + 1);
    } while (d.getDay() !== rec.weekday);
  }
  return iso(d);
}

function describe(rec) {
  if (rec.type === "weekday") return `Cada ${DAYS[rec.weekday]}`;
  if (rec.every === 1) return "Cada día";
  return `Cada ${rec.every} días`;
}

const shortDate = (s) => s.split("-").reverse().slice(0, 2).join("/");

// Formulario usado tanto para crear como para editar
function TaskForm({ initial, members, onSave, onCancel, label }) {
  const r = initial?.recurrence;
  const [title, setTitle] = useState(initial?.title || "");
  const [assignee, setAssignee] = useState(initial?.assignedTo || "");
  const [recurring, setRecurring] = useState(!!r);
  const [type, setType] = useState(r?.type || "days");
  const [every, setEvery] = useState(r?.every || 1);
  const [weekday, setWeekday] = useState(r?.weekday ?? 5);
  const [rotate, setRotate] = useState(r?.rotate || false);

  const submit = (e) => {
    e.preventDefault();
    const recurrence = recurring
      ? { type, every: Math.max(1, Number(every) || 1), weekday: Number(weekday), rotate }
      : null;
    onSave({ title: title.trim(), assignedTo: assignee, recurrence });
    if (!initial) {
      setTitle("");
    }
  };

  return (
    <form className="task-form" onSubmit={submit}>
      <div className="row">
        <input
          placeholder="Tarea (ej. Limpiar la cocina)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Sin asignar</option>
          {members.map((m) => (
            <option key={m.uid} value={m.uid}>{m.name}</option>
          ))}
        </select>
      </div>

      <div className="row wrap">
        <label className="check">
          <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
          🔁 Repetir
        </label>

        {recurring && (
          <>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="days">Cada cierto número de días</option>
              <option value="weekday">Un día fijo de la semana</option>
            </select>

            {type === "days" ? (
              <label className="check">
                Cada
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={every}
                  onChange={(e) => setEvery(e.target.value)}
                  style={{ width: 70 }}
                />
                día(s)
              </label>
            ) : (
              <select value={weekday} onChange={(e) => setWeekday(e.target.value)}>
                {DAY_ORDER.map((d) => (
                  <option key={d} value={d}>Cada {DAYS[d]}</option>
                ))}
              </select>
            )}

            <label className="check">
              <input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} />
              Rotar responsable
            </label>
          </>
        )}
      </div>

      <div className="row">
        <button className="primary">{label}</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
      </div>
    </form>
  );
}

export default function Tasks({ familyId, members }) {
  const tasks = useCollection(familyId, "tasks");
  const [filter, setFilter] = useState("all");
  const [editingId, setEditingId] = useState(null);

  const taskRef = (id) => doc(db, "families", familyId, "tasks", id);

  // Reactiva las tareas recurrentes cuya fecha ya ha llegado
  useEffect(() => {
    const todayStr = iso();
    tasks
      .filter((t) => t.recurrence && t.done && t.nextDue && t.nextDue <= todayStr)
      .forEach((t) => {
        const data = { done: false };
        if (t.recurrence.rotate && members.length) {
          const i = members.findIndex((m) => m.uid === t.assignedTo);
          data.assignedTo = members[(i + 1) % members.length].uid;
        }
        updateDoc(taskRef(t.id), data);
      });
  }, [tasks, members, familyId]);

  const add = async (data) => {
    await addDoc(collection(db, "families", familyId, "tasks"), {
      ...data,
      done: false,
      nextDue: null,
      createdAt: serverTimestamp(),
    });
    if (data.assignedTo) {
      notifyUsers(familyId, [data.assignedTo], `te ha asignado la tarea «${data.title}»`, "task");
    }
  };

  const toggle = (t) => {
    if (!t.done && t.recurrence) {
      updateDoc(taskRef(t.id), { done: true, doneAt: iso(), nextDue: nextDate(t.recurrence) });
    } else {
      updateDoc(taskRef(t.id), { done: !t.done });
    }
  };

  const saveEdit = async (t, data) => {
    const update = { ...data };
    if (!data.recurrence) update.nextDue = null;
    else if (t.done) update.nextDue = nextDate(data.recurrence);
    await updateDoc(taskRef(t.id), update);
    if (data.assignedTo && data.assignedTo !== t.assignedTo) {
      notifyUsers(familyId, [data.assignedTo], `te ha asignado la tarea «${data.title}»`, "task");
    }
    setEditingId(null);
  };

  const remove = (t) => deleteDoc(taskRef(t.id));

  const reassign = async (t, uid) => {
    await updateDoc(taskRef(t.id), { assignedTo: uid });
    if (uid) notifyUsers(familyId, [uid], `te ha asignado la tarea «${t.title}»`, "task");
  };

  const autoAssign = async () => {
    const pending = tasks.filter((t) => !t.assignedTo && !t.done);
    if (!pending.length) return;
    const batch = writeBatch(db);
    const shuffled = [...members].sort(() => Math.random() - 0.5);
    const counts = {};
    pending.forEach((t, i) => {
      const uid = shuffled[i % shuffled.length].uid;
      counts[uid] = (counts[uid] || 0) + 1;
      batch.update(taskRef(t.id), { assignedTo: uid });
    });
    await batch.commit();
    Object.entries(counts).forEach(([uid, n]) =>
      notifyUsers(familyId, [uid], `te ha repartido ${n} tarea${n > 1 ? "s" : ""}`, "task")
    );
  };

  const visible = tasks
    .filter((t) => filter === "all" || (filter === "done" ? t.done : !t.done))
    .sort((a, b) => Number(a.done) - Number(b.done));

  const doneCount = tasks.filter((t) => t.done).length;

  return (
    <section>
      <TaskForm members={members} onSave={add} label="Añadir tarea" />

      <div className="row between">
        <div className="chips">
          {[["all", "Todas"], ["pending", "Pendientes"], ["done", "Hechas"]].map(([k, l]) => (
            <button key={k} className={filter === k ? "chip active" : "chip"} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
        <button onClick={autoAssign}>🎲 Repartir sin asignar</button>
      </div>

      <p className="muted">{doneCount} de {tasks.length} completadas</p>

      <ul className="list">
        {visible.map((t) =>
          editingId === t.id ? (
            <li key={t.id} className="editing">
              <div className="grow">
                <TaskForm
                  initial={t}
                  members={members}
                  label="Guardar cambios"
                  onSave={(data) => saveEdit(t, data)}
                  onCancel={() => setEditingId(null)}
                />
              </div>
            </li>
          ) : (
            <li key={t.id} className={t.done ? "done" : ""}>
              <input type="checkbox" checked={t.done} onChange={() => toggle(t)} />
              <div className="grow">
                <span className="task-title">{t.title}</span>
                {t.recurrence && (
                  <div className="badge-line">
                    <span className="badge">🔁 {describe(t.recurrence)}</span>
                    {t.done && t.nextDue && (
                      <span className="muted"> · vuelve el {shortDate(t.nextDue)}</span>
                    )}
                  </div>
                )}
              </div>
              <select value={t.assignedTo || ""} onChange={(e) => reassign(t, e.target.value)}>
                <option value="">Sin asignar</option>
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>{m.name}</option>
                ))}
              </select>
              <button className="icon" onClick={() => setEditingId(t.id)} title="Editar">✏️</button>
              <button className="icon" onClick={() => remove(t)} title="Eliminar">🗑️</button>
            </li>
          )
        )}
        {!visible.length && <p className="muted">No hay tareas aquí.</p>}
      </ul>
    </section>
  );
}