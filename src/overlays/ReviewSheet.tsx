import { useMemo, useState } from "react";
import { ticketMetrics, validateTicket } from "../../shared/lottery.mjs";
import { getIssueByNumber } from "../../shared/schedule.mjs";
import { BallRow } from "../components/Balls";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { formatDateLabel, money } from "../lib/format";
import { createId, createTicket } from "../lib/storage";
import type { ReviewDraft, Ticket, TicketLine } from "../types";
import { NumberPicker } from "./NumberPicker";

interface ReviewSheetProps {
  initial: ReviewDraft;
  onClose: () => void;
  onRescan?: () => void;
  onSave: (ticket: Ticket) => void;
}

interface PickerState {
  key: number;
  index: number; // -1 表示新增
  initialReds: number[];
  initialBlues: number[];
}

function scheduleHint(issue: string): { text: string; ok: boolean } {
  if (!/^20\d{5}$/.test(issue)) return { text: "期号应为 7 位数字，例如 2026151", ok: false };
  try {
    const entry = getIssueByNumber(issue);
    if (!entry) {
      return { text: "未在开奖日历中找到这一期，请确认期号；仍可先保存，开奖后手动刷新核对。", ok: false };
    }
    const confidence =
      entry.confidence === "verified" ? "日历已核验" : entry.confidence === "projected" ? "按休市公告推算" : "按开奖规则推算";
    return { text: `${formatDateLabel(entry.drawDate)} 21:15 开奖 · ${confidence}`, ok: true };
  } catch {
    return { text: "开奖日期以官方公告为准", ok: false };
  }
}

export function ReviewSheet({ initial, onClose, onRescan, onSave }: ReviewSheetProps) {
  const [issue, setIssue] = useState(initial.issue);
  const [multiplier, setMultiplier] = useState(Math.min(99, Math.max(1, initial.multiplier || 1)));
  const [lines, setLines] = useState<TicketLine[]>(initial.lines);
  const [picker, setPicker] = useState<PickerState | null>(null);

  const hint = useMemo(() => scheduleHint(issue), [issue]);
  const tentative: Ticket = useMemo(
    () => ({
      id: "preview",
      issue,
      multiplier,
      lines,
      source: initial.source,
      createdAt: new Date().toISOString(),
    }),
    [issue, multiplier, lines, initial.source],
  );
  const errors = useMemo(() => validateTicket(tentative) as string[], [tentative]);
  const metrics = useMemo(() => ticketMetrics(tentative), [tentative]);
  const issueValid = /^20\d{5}$/.test(issue);

  const openPickerForLine = (index: number) => {
    const line = lines[index];
    setPicker({
      key: Date.now() + index,
      index,
      initialReds: line?.reds ?? [],
      initialBlues: line?.blues ?? [],
    });
  };

  const openPickerForNew = () => {
    setPicker({ key: Date.now(), index: -1, initialReds: [], initialBlues: [] });
  };

  const handlePickerDone = (reds: number[], blues: number[]) => {
    if (!picker) return;
    if (picker.index === -1) {
      setLines((current) => [...current, { id: createId("line"), reds, blues }]);
    } else {
      setLines((current) =>
        current.map((line, index) => (index === picker.index ? { ...line, reds, blues } : line)),
      );
    }
    setPicker(null);
  };

  const removeLine = (index: number) => {
    setLines((current) => current.filter((_, i) => i !== index));
  };

  const changeMultiplier = (delta: number) => {
    setMultiplier((current) => Math.min(99, Math.max(1, current + delta)));
  };

  const save = () => {
    if (errors.length > 0) return;
    const ticket = createTicket({
      issue,
      multiplier,
      lines,
      source: initial.source,
      photoThumb: initial.photoThumb,
    });
    onSave(ticket);
  };

  const firstError = errors[0];

  return (
    <>
      <Sheet
        onClose={onClose}
        eyebrow="识别结果仅作草稿，请对照纸质票核对"
        title="核对票面"
        className="sheet--review"
        closeOnBackdrop={false}
        footer={
          <div className="review-footer">
            <div className="review-total">
              <span>合计</span>
              <strong>
                {metrics.betCount} 注 <i>·</i> {money(metrics.cost)}
              </strong>
              {errors.length > 0 ? <small className="text-danger">{firstError}</small> : <small>确认后存入本机票夹</small>}
            </div>
            <div className="review-footer__actions">
              {onRescan ? (
                <button type="button" className="button button--ghost" onClick={onRescan}>
                  重新扫码
                </button>
              ) : null}
              <button type="button" className="button button--primary" onClick={save} disabled={errors.length > 0}>
                <Icon name="check" size={18} />
                存入票夹
              </button>
            </div>
          </div>
        }
      >
        <div className="review">
          {initial.notice ? (
            <div className="notice notice--warn" role="status">
              <Icon name="info" size={17} />
              <span>{initial.notice}</span>
            </div>
          ) : initial.source === "scan" ? (
            <div className="notice notice--success" role="status">
              <Icon name="sparkle" size={17} />
              <span>
                {initial.recognizedCount > 0
                  ? `已识别 ${initial.recognizedCount} 注号码${initial.issueDetected ? "和期号" : ""}。请重点核对每个号码，必要时点「修改」。`
                  : "没有读到完整号码，请点下方号码行手动补选。"}
              </span>
            </div>
          ) : (
            <div className="notice notice--info" role="status">
              <Icon name="edit" size={17} />
              <span>手动录入模式：点「选择号码」打开选号盘，选好后存入票夹。</span>
            </div>
          )}

          <section className="form-card" aria-label="期号与倍数">
            <div className="field-block">
              <label htmlFor="review-issue">开奖期号</label>
              <div className="issue-field">
                <span className="issue-field__prefix">第</span>
                <input
                  id="review-issue"
                  className="issue-input"
                  value={issue}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={7}
                  placeholder="2026151"
                  aria-describedby="review-issue-hint"
                  aria-invalid={!issueValid}
                  onChange={(event) => setIssue(event.target.value.replace(/\D/g, "").slice(0, 7))}
                />
                <span className="issue-field__suffix">期</span>
              </div>
              <p id="review-issue-hint" className={`field-hint${hint.ok ? "" : " field-hint--warn"}`}>
                {hint.text}
              </p>
            </div>
            <div className="field-divider" />
            <div className="multiplier-row">
              <div>
                <span className="field-label">投注倍数</span>
                <small>整张票的倍数，1–99 倍</small>
              </div>
              <div className="stepper" role="group" aria-label="投注倍数">
                <button
                  type="button"
                  className="stepper__btn"
                  onClick={() => changeMultiplier(-1)}
                  disabled={multiplier <= 1}
                  aria-label="减少倍数"
                >
                  <Icon name="minus" size={17} />
                </button>
                <output className="stepper__value" aria-live="polite">
                  {multiplier}
                  <small> 倍</small>
                </output>
                <button
                  type="button"
                  className="stepper__btn"
                  onClick={() => changeMultiplier(1)}
                  disabled={multiplier >= 99}
                  aria-label="增加倍数"
                >
                  <Icon name="plus" size={17} />
                </button>
              </div>
            </div>
          </section>

          <div className="review-lines-head">
            <div>
              <h3>投注号码</h3>
              <span>共 {lines.length} 注 · 红球至少 6 个、蓝球至少 1 个</span>
            </div>
            <button type="button" className="add-line-button" onClick={openPickerForNew}>
              <Icon name="plus" size={16} />
              添加一注
            </button>
          </div>

          {lines.length === 0 ? (
            <button type="button" className="review-empty" onClick={openPickerForNew}>
              <span className="review-empty__icon" aria-hidden="true">
                <Icon name="plus" size={22} />
              </span>
              <strong>还没有投注号码</strong>
              <small>点这里选择红球和蓝球</small>
            </button>
          ) : (
            <div className="review-lines">
              {lines.map((line, index) => {
                const empty = line.reds.length === 0 && line.blues.length === 0;
                const multiple = line.reds.length > 6 || line.blues.length > 1;
                return (
                  <div className="review-line" key={line.id}>
                    <div className="review-line__top">
                      <span className="review-line__no">第 {index + 1} 注</span>
                      {multiple ? <span className="mini-tag mini-tag--blue">复式</span> : null}
                      {!empty ? (
                        <span className="review-line__kind">
                          {line.reds.length}+{line.blues.length}
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className={`review-line__balls${empty ? " is-empty" : ""}`}
                      onClick={() => openPickerForLine(index)}
                      aria-label={`修改第 ${index + 1} 注号码`}
                    >
                      {empty ? (
                        <span className="review-line__placeholder">
                          <Icon name="plus" size={17} />
                          点击选择号码
                        </span>
                      ) : (
                        <BallRow reds={line.reds} blues={line.blues} size="md" />
                      )}
                      <span className="review-line__edit">
                        <Icon name="edit" size={14} />
                        修改
                      </span>
                    </button>
                    <div className="review-line__actions">
                      <span className="review-line__unit">
                        {empty ? "尚未选号" : multiple ? `${line.reds.length} 红 + ${line.blues.length} 蓝 · 复式` : "单式 1 注 · 2 元"}
                      </span>
                      <button
                        type="button"
                        className="line-delete"
                        onClick={() => removeLine(index)}
                        aria-label={`删除第 ${index + 1} 注`}
                      >
                        <Icon name="trash" size={15} />
                        删除
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="review-tip">
            <Icon name="info" size={15} />
            <span>OCR 偶尔会把题号或倍数误当成号码。请以纸质票为准逐注核对；复式票会按所有单注组合自动核算奖金。</span>
          </p>
        </div>
      </Sheet>

      {picker ? (
        <NumberPicker
          key={picker.key}
          title={picker.index === -1 ? `添加第 ${lines.length + 1} 注` : `修改第 ${picker.index + 1} 注`}
          initialReds={picker.initialReds}
          initialBlues={picker.initialBlues}
          onClose={() => setPicker(null)}
          onDone={handlePickerDone}
        />
      ) : null}
    </>
  );
}
