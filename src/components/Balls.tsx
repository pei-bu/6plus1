import type { Draw } from "../types";

export type BallSize = "xs" | "sm" | "md" | "lg";

interface BallProps {
  number: number;
  color: "red" | "blue";
  size?: BallSize;
  muted?: boolean;
  pop?: boolean;
  index?: number;
}

export function Ball({ number, color, size = "md", muted = false, pop = false, index = 0 }: BallProps) {
  return (
    <span
      className={`ball ball--${color} ball--${size}${muted ? " is-muted" : ""}${pop ? " ball--pop" : ""}`}
      style={pop ? { animationDelay: `${Math.min(index, 8) * 45}ms` } : undefined}
      aria-label={`${color === "red" ? "红球" : "蓝球"} ${String(number).padStart(2, "0")}`}
    >
      {String(number).padStart(2, "0")}
    </span>
  );
}

interface BallRowProps {
  reds: number[];
  blues: number[];
  size?: BallSize;
  /** 传入开奖命中号码后，命中的球保持高亮，其余球置灰；传 null 表示尚无开奖数据。 */
  hits?: { reds: readonly number[]; blues: readonly number[] } | null;
  compact?: boolean;
  pop?: boolean;
}

/** 一注号码：红球 + 小分隔符 + 蓝球。 */
export function BallRow({ reds, blues, size = "sm", hits = null, compact = false, pop = false }: BallRowProps) {
  const hitReds = hits ? new Set(hits.reds) : null;
  const hitBlues = hits ? new Set(hits.blues) : null;
  let index = 0;
  return (
    <div className={`ball-row${compact ? " ball-row--compact" : ""}`} aria-label={`红球 ${reds.join(" ")}，蓝球 ${blues.join(" ")}`}>
      {reds.map((number) => (
        <Ball
          key={`r-${number}`}
          number={number}
          color="red"
          size={size}
          muted={Boolean(hitReds && !hitReds.has(number))}
          pop={pop}
          index={index++}
        />
      ))}
      <span className="ball-row__plus" aria-hidden="true">
        +
      </span>
      {blues.map((number) => (
        <Ball
          key={`b-${number}`}
          number={number}
          color="blue"
          size={size}
          muted={Boolean(hitBlues && !hitBlues.has(number))}
          pop={pop}
          index={index++}
        />
      ))}
    </div>
  );
}

export function DrawBalls({ draw, size = "md", pop = true }: { draw: Draw; size?: BallSize; pop?: boolean }) {
  return <BallRow reds={draw.reds} blues={[draw.blue]} size={size} pop={pop} />;
}
