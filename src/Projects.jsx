import { useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { saveExpense } from "./expenseApi";
import { iso, monthLong } from "./dates";
import { notifyUsers } from "./notify";

const MAT_UNITS = ["ud", "m", "cm", "m²", "l", "kg", "pack"];
const LEN_UNITS = ["cm", "mm", "m"];
const TYPES = { text: "Nota", measures: "Medidas", materials: "Materiales", steps: "Pasos" };

const uid = () => Math.random().toString(36).slice(2, 9);
const round2 = (n) => Math.round(n * 100) / 100;
const eur = (n) => `${(n || 0).toFixed(2)} €`;
const cost = (m) => (Number(m.price) || 0) * (Number(m.qty) || 1);

// Convierte proyectos del formato antiguo (secciones fijas) al de bloques libres
function getBlocks(p) {
  if (Array.isArray(p.blocks)) return p.blocks;
  const out = [];
  (p.sections || []).forEach((s) => {
    if (s.text) {
      out.push({ id: s.id, type: "text", title: (s.title || "").replace(/^[^\p{L}\p{N}]+/u, ""), text: s.text });
    }
  });
  if ((p.materials || []).length) out.push({ id: uid(), type: "materials", title: "Materiales", items: p.materials });
  if ((p.steps || []).length) out.push({ id: uid(), type: "steps", title: "Pasos", items: p.steps });
  return out;
}

const itemsOf = (blocks, type) => blocks.filter((b) => b.type === type).flatMap((b) => b.items || []);

const statusOf = (blocks) => {
  const mats = itemsOf(blocks, "materials");
  const steps = itemsOf(blocks, "steps");
  if (steps.length && steps.every((s) => s.done)) return "Terminado";
  if (mats.length && mats.every((m) => m.bought)) return "En marcha";
  if (mats.some((m) => m.bought)) return "Comprando";
  return "Idea";
};

/* ---------- Marco común de cada bloque ---------- */
function Block({ block, onPatch, onDelete, children }) {
  return (
    <div className="block">
      <div className="block-head">
        <input
          className="block-title"
          defaultValue={block.title || ""}
          placeholder={`Título de ${TYPES[block.type].toLowerCase()} (opcional)`}
          onBlur={(e) => e.target.value !== (block.title || "") && onPatch({ title: e.target.value })}
        />
        <span className="badge">{TYPES[block.type]}</span>
        <button onClick={onDelete}>Borrar</button>
      </div>
      {children}
    </div>
  );
}

/* ---------- Bloque: medidas ---------- */
function MeasuresBlock({ block, onPatch }) {
  const items = block.items || [];
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("cm");

  const add = (e) => {
    e.preventDefault();
    onPatch({ items: [...items, { id: uid(), label: label.trim(), value, unit }] });
    setLabel("");
    setValue("");
  };

  return (
    <>
      <ul className="list">
        {items.map((m) => (
          <li key={m.id}>
            <span className="grow">{m.label}</span>
            <b>{m.value} {m.unit}</b>
            <button onClick={() => onPatch({ items: items.filter((x) => x.id !== m.id) })}>Quitar</button>
          </li>
        ))}
        {!items.length && <p className="muted">Añade la primera medida.</p>}
      </ul>
      <form className="xform" onSubmit={add}>
        <div className="xrow">
          <input className="grow2" placeholder="Qué mide (ej. Ancho de la balda)" value={label} onChange={(e) => setLabel(e.target.value)} required />
          <input className="sm" type="number" step="any" min="0" placeholder="Valor" value={value} onChange={(e) => setValue(e.target.value)} required />
          <select className="sm" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {LEN_UNITS.map((u) => <option key={u}>{u}</option>)}
          </select>
          <button className="primary auto">Añadir</button>
        </div>
      </form>
    </>
  );
}

/* ---------- Bloque: materiales ---------- */
function MaterialForm({ initial, onSave, onCancel, label }) {
  const [name, setName] = useState(initial?.name || "");
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [unit, setUnit] = useState(initial?.unit || "ud");
  const [price, setPrice] = useState(initial?.price ?? "");
  const [store, setStore] = useState(initial?.store || "");

  const submit = async (e) => {
    e.preventDefault();
    await onSave({
      name: name.trim(),
      qty: Number(qty) || 1,
      unit,
      price: price === "" ? 0 : parseFloat(price),
      store: store.trim(),
    });
    if (!initial) {
      setName("");
      setQty(1);
      setPrice("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input className="grow2" placeholder="Material (ej. Tablón de pino 120×20)" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className="sm" type="number" min="0.01" step="any" value={qty} onChange={(e) => setQty(e.target.value)} title="Cantidad" />
        <select className="sm" value={unit} onChange={(e) => setUnit(e.target.value)} title="Unidad">
          {MAT_UNITS.map((u) => <option key={u}>{u}</option>)}
        </select>
      </div>
      <div className="xrow">
        <input type="number" min="0" step="0.01" placeholder="€ por unidad" value={price} onChange={(e) => setPrice(e.target.value)} />
        <input placeholder="Tienda (ej. Leroy Merlin)" value={store} onChange={(e) => setStore(e.target.value)} />
        {onCancel && <button type="button" className="auto" onClick={onCancel}>Cancelar</button>}
        <button className="primary auto">{label}</button>
      </div>
    </form>
  );
}

function MaterialsBlock({ block, onPatch }) {
  const items = block.items || [];
  const [editing, setEditing] = useState(null);
  const subtotal = items.reduce((s, m) => s + cost(m), 0);

  const set = (next) => onPatch({ items: next });

  return (
    <>
      <ul className="list">
        {items.map((m) =>
          editing === m.id ? (
            <li key={m.id} className="editing">
              <div className="grow">
                <MaterialForm
                  initial={m}
                  label="Guardar"
                  onSave={async (d) => {
                    await set(items.map((x) => (x.id === m.id ? { ...x, ...d } : x)));
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
              </div>
            </li>
          ) : (
            <li key={m.id} className={m.bought ? "done" : ""}>
              <input
                type="checkbox"
                checked={!!m.bought}
                onChange={() => set(items.map((x) => (x.id === m.id ? { ...x, bought: !x.bought } : x)))}
                title="Marcar como comprado"
              />
              <span className="grow">
                <span className="mat-name">{m.name}</span>
                <small className="muted">
                  {" "}· {m.qty} {m.unit}{m.store ? ` · ${m.store}` : ""}{m.inList && !m.bought ? " · en la compra" : ""}
                </small>
              </span>
              <b>{eur(cost(m))}</b>
              <button onClick={() => setEditing(m.id)}>Editar</button>
              <button onClick={() => set(items.filter((x) => x.id !== m.id))}>Quitar</button>
            </li>
          )
        )}
        {!items.length && <p className="muted">Añade el primer material.</p>}
      </ul>
      <MaterialForm
        label="Añadir material"
        onSave={(d) => set([...items, { id: uid(), ...d, bought: false, inList: false }])}
      />
      {items.length > 0 && <p className="muted" style={{ margin: 0 }}>Subtotal: <b>{eur(subtotal)}</b></p>}
    </>
  );
}

/* ---------- Bloque: pasos ---------- */
function StepsBlock({ block, onPatch, members, tasks, allBought, sendToTasks, toggleTask }) {
  const items = block.items || [];
  const [title, setTitle] = useState("");
  const [who, setWho] = useState("");
  const [locked, setLocked] = useState(true);

  const nameOf = (u) => members.find((m) => m.uid === u)?.name || "";
  const taskOf = (s) => (s.taskId ? tasks.find((t) => t.id === s.taskId) : null);
  const isDone = (s) => (taskOf(s) ? taskOf(s).done : s.done);

  const add = (e) => {
    e.preventDefault();
    onPatch({
      items: [...items, { id: uid(), title: title.trim(), assignedTo: who, needsMaterials: locked, done: false, taskId: "" }],
    });
    setTitle("");
  };

  const toggle = (s) => {
    const t = taskOf(s);
    if (t) return toggleTask(t);
    return onPatch({ items: items.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) });
  };

  return (
    <>
      <ul className="list">
        {items.map((s) => {
          const lock = s.needsMaterials && !allBought && !isDone(s);
          const linked = !!taskOf(s);
          return (
            <li key={s.id} className={isDone(s) ? "done" : ""}>
              <input type="checkbox" checked={isDone(s)} disabled={lock} onChange={() => toggle(s)} />
              <span className="grow">
                {s.title}
                <small className="muted">
                  {s.assignedTo ? ` · ${nameOf(s.assignedTo)}` : ""}
                  {lock ? " · esperando materiales" : ""}
                  {linked ? " · en tareas" : ""}
                </small>
              </span>
              {!lock && !linked && !isDone(s) && (
                <button onClick={() => sendToTasks(s, (taskId) =>
                  onPatch({ items: items.map((x) => (x.id === s.id ? { ...x, taskId } : x)) })
                )}>
                  Pasar a tareas
                </button>
              )}
              <button onClick={() => onPatch({ items: items.filter((x) => x.id !== s.id) })}>Quitar</button>
            </li>
          );
        })}
        {!items.length && <p className="muted">Añade el primer paso.</p>}
      </ul>
      <form className="xform" onSubmit={add}>
        <div className="xrow">
          <input className="grow2" placeholder="Paso (ej. Cortar y montar)" value={title} onChange={(e) => setTitle(e.target.value)} required />
          {members.length > 1 && (
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Sin asignar</option>
              {members.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
            </select>
          )}
        </div>
        <div className="xrow">
          <label className="check">
            <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
            Necesita todos los materiales
          </label>
          <button className="primary auto">Añadir paso</button>
        </div>
      </form>
    </>
  );
}

/* ---------- Detalle del proyecto ---------- */
function Detail({ project: p, familyId, members, user, onBack }) {
  const tasks = useCollection(familyId, "tasks");
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");

  const ref = doc(db, "families", familyId, "projects", p.id);
  const save = (data) => updateDoc(ref, data);
  const flash = (t) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 2500);
  };

  const blocks = getBlocks(p);
  const saveBlocks = (next) => save({ blocks: next });
  const patchBlock = (id, patch) => saveBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const delBlock = (b) => {
    const hasContent = b.text || (b.items || []).length;
    if (hasContent && !window.confirm("¿Borrar este bloque y todo lo que contiene?")) return;
    saveBlocks(blocks.filter((x) => x.id !== b.id));
  };

  // Añade un bloque nuevo con lo escrito en el cuadro
  const addBlock = async (type) => {
    const text = draft.trim();
    const block =
      type === "text"
        ? { id: uid(), type, title: "", text }
        : { id: uid(), type, title: text, items: [] };
    if (type === "text" && !text) return;
    setDraft("");
    await saveBlocks([...blocks, block]);
  };

  // ---- Totales ----
  const mats = itemsOf(blocks, "materials");
  const total = mats.reduce((s, m) => s + cost(m), 0);
  const boughtTotal = mats.filter((m) => m.bought).reduce((s, m) => s + cost(m), 0);
  const toRegister = round2(boughtTotal - (p.registered || 0));
  const allBought = mats.every((m) => m.bought);
  const pendingToList = mats.filter((m) => !m.bought && !m.inList);

  const sendToShopping = async () => {
    const ids = new Set(pendingToList.map((m) => m.id));
    await Promise.all(
      pendingToList.map((m) =>
        addDoc(collection(db, "families", familyId, "shopping"), {
          name: `${m.name} (${p.name})`,
          qty: m.qty,
          unit: m.unit,
          section: "Otros",
          bought: false,
          projectId: p.id,
          createdAt: serverTimestamp(),
        })
      )
    );
    await saveBlocks(
      blocks.map((b) =>
        b.type === "materials"
          ? { ...b, items: (b.items || []).map((m) => (ids.has(m.id) ? { ...m, inList: true } : m)) }
          : b
      )
    );
    flash(`${ids.size} material(es) añadidos a la compra`);
  };

  const registerExpense = async () => {
    if (toRegister <= 0.004) return;
    await saveExpense(
      familyId,
      { concept: `Proyecto: ${p.name}`, amount: toRegister, category: "Hogar", date: iso(), paidBy: user.uid },
      undefined
    );
    await save({ registered: round2(boughtTotal) });
    flash(`Gasto de ${eur(toRegister)} registrado en Gastos`);
  };

  const sendToTasks = async (step, linkStep) => {
    const t = await addDoc(collection(db, "families", familyId, "tasks"), {
      title: `${p.name}: ${step.title}`,
      assignedTo: step.assignedTo || "",
      done: false,
      recurrence: null,
      nextDue: null,
      projectId: p.id,
      createdAt: serverTimestamp(),
    });
        if (step.assignedTo) {
      notifyUsers(familyId, [step.assignedTo], `te ha asignado «${step.title}» del proyecto ${p.name}`, "task");
    }
    await linkStep(t.id);
    flash("Tarea creada en la lista de tareas");
  };

  const toggleTask = (t) => updateDoc(doc(db, "families", familyId, "tasks", t.id), { done: !t.done });

  const remove = async () => {
    if (!window.confirm(`¿Eliminar el proyecto "${p.name}"? Las tareas y gastos ya creados se quedan.`)) return;
    await deleteDoc(ref);
    onBack();
  };

  return (
    <section>
      <button className="link" onClick={onBack}>← Todos los proyectos</button>

      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <h2 className="page-title" style={{ margin: 0 }}>{p.name}</h2>
          <p className="muted" style={{ margin: "0.2rem 0" }}>{statusOf(blocks)}</p>
        </div>
        <button onClick={remove}>Eliminar proyecto</button>
      </div>

      {msg && <p className="info">{msg}</p>}

      {/* Resumen económico: solo si hay materiales */}
      {mats.length > 0 && (
        <div className="panel">
          <div className="row between" style={{ marginBottom: "0.3rem" }}>
            <span>Coste total: <b>{eur(total)}</b></span>
            <span className="muted">Comprado: {eur(boughtTotal)} · Pendiente: {eur(total - boughtTotal)}</span>
          </div>
          <div className="progress">
            <i style={{ width: `${total ? Math.min((boughtTotal / total) * 100, 100) : 0}%` }} />
          </div>
          <div className="row wrap" style={{ marginTop: "0.7rem", marginBottom: 0 }}>
            <label className="check">
              Mes previsto de la compra
              <input type="month" value={p.targetMonth || ""} onChange={(e) => save({ targetMonth: e.target.value })} />
            </label>
          </div>
          {p.targetMonth && (
            <p className="muted" style={{ margin: "0.5rem 0 0" }}>
              Este proyecto supondrá <b>{eur(total)}</b> en {monthLong(p.targetMonth)}.
            </p>
          )}
          <div className="row wrap" style={{ marginTop: "0.6rem", marginBottom: 0 }}>
            {toRegister > 0.004 && (
              <button className="primary" onClick={registerExpense}>Registrar gasto de {eur(toRegister)}</button>
            )}
            {pendingToList.length > 0 && (
              <button onClick={sendToShopping}>Añadir {pendingToList.length} pendiente(s) a la compra</button>
            )}
          </div>
          {(p.registered || 0) > 0 && toRegister <= 0.004 && (
            <p className="muted" style={{ margin: "0.5rem 0 0" }}>Ya registrado en Gastos: {eur(p.registered)}</p>
          )}
        </div>
      )}

      {/* Bloques de la libreta */}
      {blocks.map((b) => (
        <Block key={b.id} block={b} onPatch={(patch) => patchBlock(b.id, patch)} onDelete={() => delBlock(b)}>
          {b.type === "text" && (
            <textarea
              defaultValue={b.text || ""}
              placeholder="Escribe aquí… (se guarda al salir del cuadro)"
              onBlur={(e) => e.target.value !== (b.text || "") && patchBlock(b.id, { text: e.target.value })}
            />
          )}
          {b.type === "measures" && <MeasuresBlock block={b} onPatch={(patch) => patchBlock(b.id, patch)} />}
          {b.type === "materials" && <MaterialsBlock block={b} onPatch={(patch) => patchBlock(b.id, patch)} />}
          {b.type === "steps" && (
            <StepsBlock
              block={b}
              onPatch={(patch) => patchBlock(b.id, patch)}
              members={members}
              tasks={tasks}
              allBought={allBought}
              sendToTasks={sendToTasks}
              toggleTask={toggleTask}
            />
          )}
        </Block>
      ))}

      {/* Cuadro para escribir y elegir qué añadir */}
      <div className="composer">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Escribe lo que quieras apuntar y elige abajo qué es…"
        />
        <div className="composer-opts">
          <span className="muted">Añadir como:</span>
          <button onClick={() => addBlock("text")} disabled={!draft.trim()}>Nota</button>
          <button onClick={() => addBlock("measures")}>Medidas</button>
          <button onClick={() => addBlock("materials")}>Materiales</button>
          <button onClick={() => addBlock("steps")}>Pasos</button>
        </div>
        <small className="muted">
          Si escribes algo, será el texto de la nota o el título del bloque que elijas.
        </small>
      </div>
    </section>
  );
}

/* ---------- Lista de proyectos ---------- */
export default function Projects({ familyId, members, user }) {
  const projects = useCollection(familyId, "projects");
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  const create = async (e) => {
    e.preventDefault();
    const r = await addDoc(collection(db, "families", familyId, "projects"), {
      name: name.trim(),
      targetMonth: "",
      registered: 0,
      blocks: [],
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    setName("");
    setCreating(false);
    setOpenId(r.id);
  };

  const open = projects.find((p) => p.id === openId);
  if (open) {
    return <Detail project={open} familyId={familyId} members={members} user={user} onBack={() => setOpenId(null)} />;
  }

  const sorted = [...projects].sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  return (
    <section>
      {creating ? (
        <form className="panel xform" onSubmit={create}>
          <h3 style={{ margin: 0 }}>Nuevo proyecto</h3>
          <input placeholder="¿Qué quieres hacer? (ej. Estantería del salón)" value={name} onChange={(e) => setName(e.target.value)} required />
          <div className="actions">
            <span className="spacer" />
            <button type="button" onClick={() => setCreating(false)}>Cancelar</button>
            <button className="primary">Crear proyecto</button>
          </div>
        </form>
      ) : (
        <p><button className="primary" onClick={() => setCreating(true)}>Nuevo proyecto</button></p>
      )}

      <div className="trips">
        {sorted.map((p) => {
          const blocks = getBlocks(p);
          const mats = itemsOf(blocks, "materials");
          const steps = itemsOf(blocks, "steps");
          const total = mats.reduce((s, m) => s + cost(m), 0);
          return (
            <button key={p.id} className="trip-card" onClick={() => setOpenId(p.id)}>
              <div className="row between" style={{ margin: 0 }}>
                <b>{p.name}</b>
                <span className="badge">{statusOf(blocks)}</span>
              </div>
              {(mats.length > 0 || steps.length > 0 || p.targetMonth) && (
                <small className="muted">
                  {mats.length > 0 && `${mats.filter((m) => m.bought).length}/${mats.length} materiales`}
                  {mats.length > 0 && steps.length > 0 && " · "}
                  {steps.length > 0 && `${steps.filter((s) => s.done).length}/${steps.length} pasos`}
                  {p.targetMonth ? ` · ${monthLong(p.targetMonth)}` : ""}
                </small>
              )}
              {total > 0 && <b>{eur(total)}</b>}
            </button>
          );
        })}
      </div>
      {!sorted.length && !creating && (
        <p className="muted">
          Aquí guardas los proyectos que queréis hacer en casa. Cada uno es una libreta libre donde añades notas, medidas, materiales o pasos según lo que necesites.
        </p>
      )}
    </section>
  );
}