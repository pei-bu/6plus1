import { useMemo } from "react";
import { ticketMetrics } from "../../shared/lottery.mjs";
import { BallRow } from "../components/Balls";
import { Icon } from "../components/Icon";
import { TicketCard, displayStateFor } from "../components/TicketCard";
import { drawDateForIssue, formatDateLabel, money } from "../lib/format";
import type { EvaluatedTicket, WalletFilter } from "../types";

interface WalletViewProps {
  evaluated: EvaluatedTicket[];
  nowMs: number;
  filter: WalletFilter;
  onFilter: (filter: WalletFilter) => void;
  onOpenTicket: (id: string) => void;
  onScan: () => void;
  onManual: () => void;
}

const FILTER_META: Array<{ key: WalletFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "pending", label: "待开奖" },
  { key: "won", label: "中奖" },
  { key: "lost", label: "未中奖" },
];

export function WalletView({ evaluated, nowMs, filter, onFilter, onOpenTicket, onScan, onManual }: WalletViewProps) {
  const counts = useMemo(() => {
    const result = { all: evaluated.length, pending: 0, won: 0, lost: 0 } as Record<WalletFilter, number>;
    for (const ev of evaluated) {
      const kind = displayStateFor(ev, nowMs).kind;
      if (kind === "pending") result.pending += 1;
      else if (kind === "lost") result.lost += 1;
      else result.won += 1;
    }
    return result;
  }, [evaluated, nowMs]);

  const totalCost = useMemo(
    () => evaluated.reduce((sum, ev) => sum + ticketMetrics(ev.ticket).cost, 0),
    [evaluated],
  );

  const shown = useMemo(
    () =>
      evaluated
        .filter((ev) => {
          if (filter === "all") return true;
          const kind = displayStateFor(ev, nowMs).kind;
          if (filter === "pending") return kind === "pending";
          if (filter === "lost") return kind === "lost";
          return kind === "won" || kind === "claimed";
        })
        .sort((a, b) => b.ticket.issue.localeCompare(a.ticket.issue) || b.ticket.createdAt.localeCompare(a.ticket.createdAt)),
    [evaluated, filter, nowMs],
  );

  const groups = useMemo(() => {
    const map = new Map<string, EvaluatedTicket[]>();
    for (const ev of shown) {
      const list = map.get(ev.ticket.issue);
      if (list) list.push(ev);
      else map.set(ev.ticket.issue, [ev]);
    }
    return [...map.entries()].map(([issue, tickets]) => ({
      issue,
      tickets,
      draw: tickets.find((ev) => ev.draw)?.draw ?? null,
      cost: tickets.reduce((sum, ev) => sum + ticketMetrics(ev.ticket).cost, 0),
    }));
  }, [shown]);

  return (
    <div className="view wallet-view">
      <header className="page-head">
        <div>
          <p className="eyebrow">本地票夹</p>
          <h1>我的票夹</h1>
          <p className="page-sub">
            {evaluated.length > 0 ? (
              <>
                共 {evaluated.length} 张票 · 累计投入 <strong>{money(totalCost)}</strong>
              </>
            ) : (
              "存好每一注，开奖后自动对奖"
            )}
          </p>
        </div>
        <button type="button" className="round-action" onClick={onScan} aria-label="扫票入夹">
          <Icon name="camera" size={22} />
        </button>
      </header>

      <div className="filter-row" role="tablist" aria-label="按开奖状态筛选">
        {FILTER_META.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={filter === item.key}
            className={`filter-chip${filter === item.key ? " is-active" : ""}`}
            onClick={() => onFilter(item.key)}
          >
            {item.label}
            <span className="filter-chip__count">{counts[item.key]}</span>
          </button>
        ))}
      </div>

      {evaluated.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__art" aria-hidden="true">
            <span className="big-ticket big-ticket--back" />
            <span className="big-ticket big-ticket--front">
              <span className="big-ticket__title" />
              <span className="big-ticket__row">
                <i />
                <i />
                <i />
                <i />
                <i />
                <i />
                <b />
              </span>
              <span className="big-ticket__row big-ticket__row--short">
                <i />
                <i />
                <i />
                <i />
                <i />
                <i />
                <b />
              </span>
              <span className="big-ticket__barcode" />
            </span>
          </div>
          <h2>票夹里还没有票</h2>
          <p>用摄像头拍下纸质彩票，识别号码后存进来；也可以手动录入。</p>
          <div className="empty-state__actions">
            <button type="button" className="button button--primary" onClick={onScan}>
              <Icon name="camera" size={18} />
              扫票入夹
            </button>
            <button type="button" className="button button--ghost" onClick={onManual}>
              <Icon name="edit" size={17} />
              手动录入
            </button>
          </div>
        </div>
      ) : groups.length === 0 ? (
        <div className="empty-filter">
          <div className="empty-filter__icon" aria-hidden="true">
            <Icon name="ticket" size={30} />
          </div>
          <h2>这里还没有票</h2>
          <p>
            {filter === "won"
              ? "目前没有中奖的票。保持好心情，好运也许就在下一期。"
              : filter === "lost"
                ? "目前没有已核对且未中奖的票。"
                : "当前没有待开奖的票，换一个筛选看看吧。"}
          </p>
          <button type="button" className="text-action text-action--strong" onClick={() => onFilter("all")}>
            查看全部票据
            <Icon name="chevronRight" size={15} />
          </button>
        </div>
      ) : (
        <div className="issue-groups">
          {groups.map((group) => {
            const date = drawDateForIssue(group.issue);
            return (
              <section className="issue-group" key={group.issue} aria-label={`第 ${group.issue} 期票据`}>
                <header className="issue-group__head">
                  <div className="issue-group__title">
                    <h2>第 {group.issue} 期</h2>
                    <span>{date ? `${formatDateLabel(date)} 开奖` : "开奖日期以官方公告为准"}</span>
                  </div>
                  <span className="issue-group__sum">
                    {group.tickets.length} 张 · {money(group.cost)}
                  </span>
                </header>
                {group.draw ? (
                  <div className="issue-group__draw">
                    <span className="issue-group__draw-label">开奖号码</span>
                    <BallRow reds={group.draw.reds} blues={[group.draw.blue]} size="xs" />
                    <span className="issue-group__draw-date">{formatDateLabel(group.draw.drawDate)}</span>
                  </div>
                ) : null}
                <div className="ticket-list">
                  {group.tickets.map((ev) => (
                    <TicketCard key={ev.ticket.id} ev={ev} nowMs={nowMs} onOpen={onOpenTicket} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <p className="view-disclaimer">票据只保存在这台设备上。卸载、清理应用数据或更换设备前，请在「我的」里导出备份。</p>
    </div>
  );
}
