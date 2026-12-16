import { useState } from "react";
import {
  addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { iso, currentMonth, shiftMonth, monthLong } from "./dates";
import { notifyUsers } from "./notify";

const TYPES = {
  Cita: "🩺",
  Cumpleaños: "🎂",
  Visita: "👥",
  Viaje: "✈️",
  Evento: "🎉",
  Recordatorio: "📌",
};
const WEEK = ["L", "M", "X", "J", "V", "S", "D"];

const longDay = (s) =>
  new Date(s + "T12:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
const shortDay = (s) =>
  new Date(s + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
const dayDiff = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);

const ms = (x) => x.createdAt?.toMillis?.() ?? Date.now();
const when = (x) =>
  x.createdAt?.toDate
    ? x.createdAt.toDate().toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "ahora";

// ¿El evento ocurre el día d?
const covers = (e, d) => {
  if (e.endDate) return e.date <= d && d <= e.endDate;
  return e.date === d || (e.yearly && e.date.slice(5) === d.slice(5) && e.date < d);
};

function EventForm({ initial, defaultDate, onSave, onCancel, label }) {
  const [title, setTitle] = useState(initial?.title || "");
  const [date, setDate] = useState(initial?.date || defaultDate);
  const [multi, setMulti] = useState(!!initial?.endDate);
  const [endDate, setEndDate] = useState(initial?.endDate || initial?.date || defaultDate);
  const [time, setTime] = useState(initial?.time || "");
  const [type, setType] = useState(initial?.type || "Evento");
  const [yearly, setYearly] = useState(initial?.yearly || false);
  const [note, setNote] = useState(initial?.note || "");

  const onStart = (v) => {
    setDate(v);
    if (endDate < v) setEndDate(v);
  };

  const submit = async (e) => {
    e.preventDefault();
    const hasEnd = multi && endDate > date;
    await onSave({
      title: title.trim(),
      date,
      endDate: hasEnd ? endDate : "",
      time,
      type,
      yearly: hasEnd ? false : yearly,
      note: note.trim(),
    });
    if (!initial) {
      setTitle("");
      setNote("");
    }
  };

  return (
    <form className="xform" onSubmit={submit}>
      <div className="xrow">
        <input
          className="grow2"
          placeholder="Título (ej. Viaje a Roma)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {Object.keys(TYPES).map((t) => (
            <option key={t} value={t}>{TYPES[t]} {t}</option>
          ))}
        </select>
      </div>
      <div className="xrow">
        <label className="check">
          {multi ? "Desde" : "Día"}
          <input type="date" value={date} onChange={(e) => onStart(e.target.value)} required />
        </label>
        {multi && (
          <label className="check">
            Hasta
            <input type="date" value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} required />
          </label>
        )}
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} title="Hora (opcional)" />
      </div>
      <div className="xrow">
        <label className="check">
          <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
          📆 Varios días
        </label>
        {!multi && (
          <label className="check">
            <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />
            Cada año
          </label>
        )}
      </div>
      <textarea
        style={{ minHeight: 60 }}
        placeholder="Nota del evento (opcional)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="actions">
        <span className="spacer" />
        {onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
        <button className="primary">{label}</button>
      </div>
    </form>
  );
}

function Comments({ familyId, event, on, list, members, user }) {
  const [text, setText] = useState("");
  const multi = members.length > 1;
  const nameOf = (uid) => members.find((m) => m.uid === uid)?.name || "Antiguo miembro";

  const send = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    await addDoc(collection(db, "families", familyId, "eventComments"), {
      eventId: event.id,
      on,
      text: t,
      by: user.uid,
      createdAt: serverTimestamp(),
    });
  };

  const remove = (c) => deleteDoc(doc(db, "families", familyId, "eventComments", c.id));

  return (
    <div className="thread">
      {list.map((c) => (
        <div key={c.id} className={"comment" + (c.by === user.uid ? " mine" : "")}>
          <div className="c-head">
            <b>{c.by === user.uid ? "Tú" : nameOf(c.by)}</b>
            <small className="muted"> · {when(c)}</small>
            {c.by === user.uid && (
              <button className="icon" onClick={() => remove(c)} title="Borrar comentario">✖</button>
            )}
          </div>
          <p>{c.text}</p>
        </div>
      ))}
      {!list.length && <p className="muted" style={{ margin: 0 }}>Aún no hay comentarios.</p>}
      <form className="row" onSubmit={send} style={{ margin: "0.5rem 0 0" }}>
        <input
          placeholder={multi ? "Escribe un comentario para la casa…" : "Escribe un comentario…"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="primary">Enviar</button>
      </form>
    </div>
  );
}

// extraEvents: eventos de solo lectura de otras unidades (por ejemplo, viajes en el espacio personal)
export default function Calendar({ familyId, members, user, extraEvents = [] }) {
  const ownEvents = useCollection(familyId, "events");
  const events = [...ownEvents, ...extraEvents];
  const allComments = useCollection(familyId, "eventComments");
  const [month, setMonth] = useState(currentMonth());
  const [selected, setSelected] = useState(iso());
  const [editingId, setEditingId] = useState(null);
  const [openId, setOpenId] = useState(null);

  const multi = members.length > 1;
  const nameOf = (uid) => members.find((m) => m.uid === uid)?.name || "Antiguo miembro";
  const ref = (id) => doc(db, "families", familyId, "events", id);

  const eventsOn = (d) =>
    events.filter((e) => covers(e, d)).sort((a, b) => (a.time || "").localeCompare(b.time || ""));

  // Comentarios de un evento; en los anuales, solo los de ese año
  const commentsFor = (e, on) =>
    allComments
      .filter((c) => c.eventId === e.id && (!e.yearly || c.on?.slice(0, 4) === on.slice(0, 4)))
      .sort((a, b) => ms(a) - ms(b));

  const goMonth = (m) => {
    setMonth(m);
    setSelected(m === currentMonth() ? iso() : `${m}-01`);
  };

  const [y, m] = month.split("-").map(Number);
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // la semana empieza en lunes
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];

  const rangeText = (e, on) =>
    e.endDate
      ? ` · ${shortDay(e.date)} → ${shortDay(e.endDate)}` +
        (on ? ` (día ${dayDiff(e.date, on) + 1} de ${dayDiff(e.date, e.endDate) + 1})` : "")
      : "";

  // Próximos eventos: los de varios días salen una sola vez
  const upcoming = [];
  const seen = new Set();
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = 0; i < 60 && upcoming.length < 6; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const s = iso(d);
    eventsOn(s).forEach((e) => {
      if (e.endDate) {
        if (seen.has(e.id)) return;
        seen.add(e.id);
      }
      upcoming.push({ ...e, on: s });
    });
  }

   const add = async (data) => {
    await addDoc(collection(db, "families", familyId, "events"), {
      ...data,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    notifyUsers(
      familyId,
      members.map((m) => m.uid),
      `ha añadido el evento «${data.title}» el ${shortDay(data.date)}`,
      "event"
    );
  };

  const saveEdit = async (e, data) => {
    await updateDoc(ref(e.id), data);
    setEditingId(null);
  };

  const removeEvent = async (e) => {
    if (!window.confirm("¿Eliminar el evento y todos sus comentarios?")) return;
    const batch = writeBatch(db);
    batch.delete(ref(e.id));
    allComments
      .filter((c) => c.eventId === e.id)
      .forEach((c) => batch.delete(doc(db, "families", familyId, "eventComments", c.id)));
    await batch.commit();
  };

  const today = iso();
  const dayEvents = eventsOn(selected);

  return (
    <section>
      <div className="month-nav">
        <button onClick={() => goMonth(shiftMonth(month, -1))}>‹</button>
        <div className="month-title"><strong>{monthLong(month)}</strong></div>
        <button onClick={() => goMonth(shiftMonth(month, 1))}>›</button>
      </div>

      <div className="cal-grid">
        {WEEK.map((w) => <div key={w} className="cal-head">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={"e" + i} className="cal-day empty" />;
          const evs = eventsOn(d);
          const inSpan = evs.some((e) => e.endDate);
          return (
            <button
              key={d}
              className={
                "cal-day" +
                (d === today ? " today" : "") +
                (inSpan ? " inspan" : "") +
                (d === selected ? " selected" : "")
              }
              onClick={() => { setSelected(d); setOpenId(null); }}
            >
              <span>{Number(d.slice(8))}</span>
              <span className="dots">{evs.slice(0, 3).map((e, k) => <i key={k} />)}</span>
            </button>
          );
        })}
      </div>

      <h3 className="section-title" style={{ textTransform: "capitalize" }}>{longDay(selected)}</h3>

      <ul className="list">
        {dayEvents.map((e) => {
          if (editingId === e.id && !e.readOnly) {
            return (
              <li key={e.id} className="editing">
                <div className="grow">
                  <EventForm
                    initial={e}
                    defaultDate={e.date}
                    label="Guardar"
                    onSave={(data) => saveEdit(e, data)}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              </li>
            );
          }
          const list = e.readOnly ? [] : commentsFor(e, selected);
          const open = openId === e.id;
          return (
            <li key={e.id} className="ev">
              <div className="ev-main">
                <span className="cat-icon" style={{ background: "rgba(91,108,255,.12)" }}>
                  {TYPES[e.type] || "📌"}
                </span>
                <div className="grow">
                  {e.title}
                  <small className="muted">
                    {e.time ? ` · ${e.time}` : ""}
                    {rangeText(e, selected)}
                    {e.yearly ? " · cada año" : ""}
                    {multi && e.createdBy ? ` · por ${nameOf(e.createdBy)}` : ""}
                  </small>
                  {e.note && <p className="ev-note">{e.note}</p>}
                </div>
                {!e.readOnly && (
                  <>
                    <button
                      className={"chip" + (open ? " active" : "")}
                      onClick={() => setOpenId(open ? null : e.id)}
                      title="Comentarios"
                    >
                      💬 {list.length || ""}
                    </button>
                    <button className="icon" onClick={() => setEditingId(e.id)} title="Editar">✏️</button>
                    <button className="icon" onClick={() => removeEvent(e)} title="Eliminar">🗑️</button>
                  </>
                )}
              </div>
              {open && !e.readOnly && (
                <Comments familyId={familyId} event={e} on={selected} list={list} members={members} user={user} />
              )}
            </li>
          );
        })}
        {!dayEvents.length && <p className="muted">Nada este día.</p>}
      </ul>

      <h3 className="section-title">Añadir evento</h3>
      <EventForm key={selected} defaultDate={selected} onSave={add} label="Añadir" />

      <h3 className="section-title">Próximos eventos</h3>
      <ul className="list">
        {upcoming.map((e, i) => (
          <li
            key={e.id + i}
            onClick={() => { setMonth(e.on.slice(0, 7)); setSelected(e.on); }}
            style={{ cursor: "pointer" }}
          >
            <span className="cat-icon" style={{ background: "rgba(91,108,255,.12)" }}>{TYPES[e.type] || "📌"}</span>
            <span className="grow">
              {e.title}
              <small className="muted">
                {e.endDate ? rangeText(e, null) : ` · ${shortDay(e.on)}`}
                {e.time ? ` · ${e.time}` : ""}
              </small>
            </span>
          </li>
        ))}
        {!upcoming.length && <p className="muted">No hay eventos en los próximos 60 días.</p>}
      </ul>
    </section>
  );
}