export default function DonutChart({ data, total, label = "Total del mes" }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const gap = data.length > 1 ? 3 : 0;
  let offset = 0;

  return (
    <svg viewBox="0 0 200 200" width="240" height="240" role="img" aria-label="Gastos por categoría">
      <g transform="rotate(-90 100 100)">
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--line)" strokeWidth="24" />
        {data.map((d) => {
          const len = Math.max((d.value / total) * c - gap, 0.5);
          const circle = (
            <circle
              key={d.label}
              cx="100" cy="100" r={r}
              fill="none"
              stroke={d.color}
              strokeWidth="24"
              strokeLinecap="round"
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={-offset}
              style={{ transition: "all .6s ease" }}
            />
          );
          offset += (d.value / total) * c;
          return circle;
        })}
      </g>
      <text x="100" y="94" textAnchor="middle" fontSize="11" style={{ fill: "var(--muted)" }}>{label}</text>
      <text x="100" y="118" textAnchor="middle" fontSize="22" fontWeight="700" style={{ fill: "var(--text)" }}>
        {total.toFixed(2)} €
      </text>
    </svg>
  );
}