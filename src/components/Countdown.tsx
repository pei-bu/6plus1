import { useEffect, useState } from "react";
import { countdownTo, pad2 } from "../lib/format";

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}

interface CountdownProps {
  targetMs: number;
  nowMs: number;
  variant?: "hero" | "inline" | "mini";
}

export function Countdown({ targetMs, nowMs, variant = "hero" }: CountdownProps) {
  const parts = countdownTo(targetMs, nowMs);
  if (variant === "inline") {
    return (
      <span className="countdown-inline" aria-label="倒计时">
        {parts.days > 0 ? `${parts.days} 天 ` : ""}
        {pad2(parts.hours)}:{pad2(parts.minutes)}:{pad2(parts.seconds)}
      </span>
    );
  }
  if (variant === "mini") {
    return (
      <span className="countdown-mini">
        {parts.days > 0 ? `${parts.days}天 ` : ""}
        {pad2(parts.hours)}:{pad2(parts.minutes)}
      </span>
    );
  }
  const cells: Array<[number, string]> = [
    [parts.days, "天"],
    [parts.hours, "时"],
    [parts.minutes, "分"],
    [parts.seconds, "秒"],
  ];
  return (
    <div className="countdown" aria-label={`距离开奖还有 ${parts.days} 天 ${parts.hours} 小时 ${parts.minutes} 分 ${parts.seconds} 秒`}>
      {cells.map(([value, label], index) => (
        <div className="countdown__group" key={label}>
          <div className="countdown__cell">
            <span className="countdown__value">{pad2(value)}</span>
            <span className="countdown__label">{label}</span>
          </div>
          {index < cells.length - 1 ? <span className="countdown__colon" aria-hidden="true">:</span> : null}
        </div>
      ))}
    </div>
  );
}
