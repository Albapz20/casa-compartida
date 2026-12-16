export default function MonthBars({ months, selected, onSelect }) {
  const max = Math.max(...months.map((m) => m.total), 1);

  return (
    <div className="bars">
      {months.map((m) => (
        <button
          key={m.key}
          className={"bar-col" + (m.key === selected ? " active" : "")}
          onClick={() => onSelect(m.key)}
          title={`${m.label}: ${m.total.toFixed(2)} €`}
        >
          <span className="bar-val">{m.total > 0 ? Math.round(m.total) : ""}</span>
          <span className="bar-track">
            <span className="bar" style={{ height: `${(m.total / max) * 100}%` }} />
          </span>
          <span className="bar-label">{m.label}</span>
        </button>
      ))}
    </div>
  );
}