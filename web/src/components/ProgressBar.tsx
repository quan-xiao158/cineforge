interface ProgressBarProps {
  /** 0..100 for determinate mode, null/undefined for indeterminate mode */
  percent?: number | null;
  label: string;
  detail?: string;
}

export function ProgressBar({ percent, label, detail }: ProgressBarProps) {
  const isDeterminate =
    typeof percent === "number" && Number.isFinite(percent) && percent >= 0;
  const clamped = isDeterminate ? Math.max(0, Math.min(100, percent)) : undefined;

  return (
    <div className="cf-progress-wrap">
      <div
        role="status"
        aria-live="polite"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          fontSize: 12,
        }}
      >
        <span style={{ color: "var(--cf-text-secondary)", fontWeight: 500 }}>
          {label}
        </span>
        <span className="tnum muted">
          {detail ? `${detail} · ` : ""}
          {clamped !== undefined ? `${clamped.toFixed(1)}%` : "进行中…"}
        </span>
      </div>
      {clamped !== undefined ? (
        <progress
          className="cf-progress"
          value={clamped}
          max={100}
          aria-label={label}
        />
      ) : (
        <progress className="cf-progress" aria-label={label} />
      )}
    </div>
  );
}
