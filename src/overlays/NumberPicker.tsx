import { useMemo, useState } from "react";
import { combinations, MAX_BLUES, MAX_REDS } from "../../shared/lottery.mjs";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";

const RED_NUMBERS = Array.from({ length: 33 }, (_, i) => i + 1);
const BLUE_NUMBERS = Array.from({ length: 16 }, (_, i) => i + 1);

interface NumberPickerProps {
  title: string;
  initialReds: number[];
  initialBlues: number[];
  onClose: () => void;
  onDone: (reds: number[], blues: number[]) => void;
}

export function NumberPicker({ title, initialReds, initialBlues, onClose, onDone }: NumberPickerProps) {
  const [reds, setReds] = useState<number[]>(() => [...initialReds].sort((a, b) => a - b));
  const [blues, setBlues] = useState<number[]>(() => [...initialBlues].sort((a, b) => a - b));
  const [hint, setHint] = useState("");

  const metrics = useMemo(() => {
    const valid = reds.length >= 6 && blues.length >= 1;
    const bets = valid ? combinations(reds.length, 6) * blues.length : 0;
    return { valid, bets, cost: bets * 2, multiple: reds.length > 6 || blues.length > 1 };
  }, [reds.length, blues.length]);

  const toggleRed = (number: number) => {
    setHint("");
    setReds((current) => {
      if (current.includes(number)) return current.filter((item) => item !== number);
      if (current.length >= MAX_REDS) {
        setHint(`红球最多选 ${MAX_REDS} 个`);
        return current;
      }
      return [...current, number].sort((a, b) => a - b);
    });
  };

  const toggleBlue = (number: number) => {
    setHint("");
    setBlues((current) => {
      if (current.includes(number)) return current.filter((item) => item !== number);
      if (current.length >= MAX_BLUES) {
        setHint(`蓝球最多选 ${MAX_BLUES} 个`);
        return current;
      }
      return [...current, number].sort((a, b) => a - b);
    });
  };

  return (
    <Sheet
      onClose={onClose}
      eyebrow="轻点号码即可选择或取消"
      title={title}
      className="sheet--picker"
      footer={
        <div className="picker-footer">
          <div className="picker-summary">
            <span>
              已选 <strong className="text-red">{reds.length}</strong> 红 +{" "}
              <strong className="text-blue">{blues.length}</strong> 蓝
            </span>
            <small>
              {metrics.valid
                ? metrics.multiple
                  ? `复式投注 · ${metrics.bets} 注 · ${metrics.cost} 元`
                  : `单式投注 · 1 注 · 2 元`
                : `还需选 ${Math.max(0, 6 - reds.length)} 个红球、${Math.max(0, 1 - blues.length)} 个蓝球`}
            </small>
          </div>
          <button
            type="button"
            className="button button--primary picker-done"
            disabled={!metrics.valid}
            onClick={() => onDone([...reds].sort((a, b) => a - b), [...blues].sort((a, b) => a - b))}
          >
            <Icon name="check" size={18} />
            完成
          </button>
        </div>
      }
    >
      <div className="picker">
        <div className="picker-section">
          <div className="picker-section__head">
            <div>
              <h3>红球</h3>
              <span>从 1–33 中选，至少 6 个</span>
            </div>
            <span className="picker-section__count">{reds.length} 个</span>
          </div>
          <div className="number-grid" role="group" aria-label="红球号码">
            {RED_NUMBERS.map((number) => {
              const selected = reds.includes(number);
              const disabled = !selected && reds.length >= MAX_REDS;
              return (
                <button
                  key={number}
                  type="button"
                  className={`num-cell num-cell--red${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  aria-label={`红球 ${number}${selected ? "，已选" : ""}`}
                  disabled={disabled}
                  onClick={() => toggleRed(number)}
                >
                  {String(number).padStart(2, "0")}
                </button>
              );
            })}
          </div>
        </div>

        <div className="picker-section">
          <div className="picker-section__head">
            <div>
              <h3>蓝球</h3>
              <span>从 1–16 中选，至少 1 个</span>
            </div>
            <span className="picker-section__count picker-section__count--blue">{blues.length} 个</span>
          </div>
          <div className="number-grid number-grid--blue" role="group" aria-label="蓝球号码">
            {BLUE_NUMBERS.map((number) => {
              const selected = blues.includes(number);
              const disabled = !selected && blues.length >= MAX_BLUES;
              return (
                <button
                  key={number}
                  type="button"
                  className={`num-cell num-cell--blue${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  aria-label={`蓝球 ${number}${selected ? "，已选" : ""}`}
                  disabled={disabled}
                  onClick={() => toggleBlue(number)}
                >
                  {String(number).padStart(2, "0")}
                </button>
              );
            })}
          </div>
        </div>

        {hint ? (
          <p className="picker-hint" role="status">
            <Icon name="info" size={14} />
            {hint}
          </p>
        ) : null}
        <div className="picker-tools">
          <button
            type="button"
            className="text-action"
            onClick={() => {
              setReds([]);
              setBlues([]);
              setHint("");
            }}
          >
            清空重选
          </button>
          <span>超过 6 红或 1 蓝会自动按复式投注计算</span>
        </div>
      </div>
    </Sheet>
  );
}
