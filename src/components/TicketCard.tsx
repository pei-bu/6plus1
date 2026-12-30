import type { EvaluatedTicket, Ticket } from "../types";
import { matchedNumbersFor, ticketMetrics } from "../../shared/lottery.mjs";
import { formatBeijingClock, formatDateLabel, money } from "../lib/format";
import { drawDateForIssue } from "../lib/format";
import { BallRow } from "./Balls";
import { Icon } from "./Icon";

export type TicketDisplayKind = "pending" | "won" | "claimed" | "lost";

export interface TicketDisplayState {
  kind: TicketDisplayKind;
  label: string;
  tone: "pending" | "won" | "claimed" | "lost";
  amountText?: string;
}

export function displayStateFor(ev: EvaluatedTicket, nowMs: number): TicketDisplayState {
  if (!ev.draw || !ev.result) {
    const drawDate = drawDateForIssue(ev.ticket.issue);
    let label = "待开奖";
    if (drawDate) {
      const drawAt = Date.parse(`${drawDate}T21:15:00+08:00`);
      if (Number.isFinite(drawAt) && nowMs > drawAt + 5 * 60 * 1000) label = "待公布";
    }
    return { kind: "pending", label, tone: "pending" };
  }
  const result = ev.result;
  if (!result.isWinner) return { kind: "lost", label: "未中奖", tone: "lost" };
  const amountText = result.amountUnknown && result.totalAmount === 0 ? "奖金待公告" : money(result.totalAmount);
  if (ev.ticket.claimedAt) {
    return { kind: "claimed", label: `已兑奖 ${amountText}`, tone: "claimed", amountText };
  }
  return { kind: "won", label: `中奖 ${amountText}`, tone: "won", amountText };
}

export function StatusPill({ state }: { state: TicketDisplayState }) {
  return (
    <span className={`status-pill status-pill--${state.tone}`}>
      {state.kind === "won" ? <Icon name="sparkle" size={13} strokeWidth={2.1} /> : null}
      {state.kind === "claimed" ? <Icon name="check" size={13} strokeWidth={2.2} /> : null}
      {state.label}
    </span>
  );
}

export function lineSummary(ticket: Ticket): string {
  const metrics = ticketMetrics(ticket);
  return `${metrics.betCount} 注 · ${metrics.cost} 元`;
}

interface TicketCardProps {
  ev: EvaluatedTicket;
  nowMs: number;
  onOpen: (id: string) => void;
}

export function TicketCard({ ev, nowMs, onOpen }: TicketCardProps) {
  const { ticket } = ev;
  const state = displayStateFor(ev, nowMs);
  const metrics = ticketMetrics(ticket);
  const drawDate = drawDateForIssue(ticket.issue);
  const arialLabel = `第 ${ticket.issue} 期，${ticket.lines.length} 注号码，${state.label}，查看详情`;
  return (
    <article
      className={`ticket-card ticket-card--${state.kind}`}
      role="button"
      tabIndex={0}
      aria-label={arialLabel}
      onClick={() => onOpen(ticket.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(ticket.id);
        }
      }}
    >
      <span className="ticket-card__punch ticket-card__punch--left" aria-hidden="true" />
      <span className="ticket-card__punch ticket-card__punch--right" aria-hidden="true" />
      <header className="ticket-card__head">
        <div className="ticket-card__meta">
          <span className="ticket-card__source">
            <Icon name={ticket.source === "scan" ? "camera" : "edit"} size={13} />
            {ticket.source === "scan" ? "拍照录入" : "手动录入"}
          </span>
          <span className="dot-sep" aria-hidden="true">
            ·
          </span>
          <span title={drawDate ? `开奖日 ${formatDateLabel(drawDate)}` : undefined}>
            {formatBeijingClock(ticket.createdAt)} 存入
          </span>
        </div>
        <StatusPill state={state} />
      </header>

      <div className="ticket-card__lines">
        {ticket.lines.map((line, index) => (
          <div className="ticket-line" key={line.id}>
            <span className="ticket-line__index" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <BallRow reds={line.reds} blues={line.blues} size="sm" hits={matchedNumbersFor(line, ev.draw)} />
          </div>
        ))}
      </div>

      <footer className="ticket-card__foot">
        <span className="ticket-card__cost">
          {metrics.multiplier > 1 ? `${metrics.multiplier} 倍 · ` : ""}
          {metrics.betCount} 注 · {metrics.cost} 元
          {metrics.hasMultiple ? <span className="mini-tag">复式</span> : null}
        </span>
        <span className="ticket-card__more">
          查看票面
          <Icon name="chevronRight" size={15} />
        </span>
      </footer>
    </article>
  );
}
