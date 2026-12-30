import { useMemo } from "react";
import { describeScheduleEntry, getNextDraw } from "../../shared/schedule.mjs";
import { ticketMetrics } from "../../shared/lottery.mjs";
import { Countdown } from "../components/Countdown";
import { DrawBalls } from "../components/Balls";
import { Icon } from "../components/Icon";
import { TicketCard } from "../components/TicketCard";
import { compactCountdown, compactMoney, formatDateLabel, money } from "../lib/format";
import type { Draw, DrawsMeta, EvaluatedTicket, TabKey } from "../types";

interface ScheduleEntry {
  issue: string;
  drawDate: string;
  drawAt: number;
  cutoffAt: number;
  confidence: string;
  confidenceLabel: string;
}

interface HomeViewProps {
  evaluated: EvaluatedTicket[];
  latestDraw: Draw | null;
  meta: DrawsMeta | null;
  nowMs: number;
  syncing: boolean;
  onScan: () => void;
  onManual: () => void;
  onTab: (tab: TabKey) => void;
  onOpenTicket: (id: string) => void;
}

export function HomeView({
  evaluated,
  latestDraw,
  meta,
  nowMs,
  syncing,
  onScan,
  onManual,
  onTab,
  onOpenTicket,
}: HomeViewProps) {
  const nextDraw = useMemo(() => {
    try {
      return describeScheduleEntry(getNextDraw(nowMs)) as ScheduleEntry;
    } catch {
      return null;
    }
  }, [nowMs]);

  const summary = useMemo(() => {
    let cost = 0;
    let pending = 0;
    let unclaimedWinners = 0;
    let unclaimedAmount = 0;
    for (const ev of evaluated) {
      cost += ticketMetrics(ev.ticket).cost;
      if (!ev.draw) pending += 1;
      else if (ev.result?.isWinner && !ev.ticket.claimedAt) {
        unclaimedWinners += 1;
        unclaimedAmount += ev.result.totalAmount;
      }
    }
    return { cost, pending, unclaimedWinners, unclaimedAmount };
  }, [evaluated]);

  const recent = useMemo(
    () => [...evaluated].sort((a, b) => b.ticket.createdAt.localeCompare(a.ticket.createdAt)).slice(0, 2),
    [evaluated],
  );

  return (
    <div className="view home-view">
      <header className="home-head">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-mark__ball brand-mark__ball--red">6</span>
            <span className="brand-mark__ball brand-mark__ball--blue">+1</span>
          </div>
          <div>
            <p className="brand-kicker">双色球 · 拍照记账</p>
            <h1 className="brand-name">6+1</h1>
          </div>
        </div>
        <span className="privacy-chip">
          <Icon name="shield" size={14} />
          本机保管
        </span>
      </header>

      <section className="hero-card" aria-label="下一场开奖倒计时">
        <div className="hero-card__deco hero-card__deco--one" aria-hidden="true" />
        <div className="hero-card__deco hero-card__deco--two" aria-hidden="true" />
        {nextDraw ? (
          <>
            <div className="hero-card__top">
              <span className="hero-card__live">
                <span className="live-dot" aria-hidden="true" />
                下一场开奖
              </span>
              <span className="hero-card__issue">第 {nextDraw.issue} 期</span>
            </div>
            <p className="hero-card__date">
              {formatDateLabel(nextDraw.drawDate)}
              <span className="hero-card__time">21:15</span>
              <span className="hero-card__zone">北京时间</span>
            </p>
            <Countdown targetMs={nextDraw.drawAt} nowMs={nowMs} />
            <div className="hero-card__foot">
              <span>
                <Icon name="clock" size={14} />
                {nowMs < nextDraw.cutoffAt
                  ? `距停售 ${compactCountdown(nextDraw.cutoffAt, nowMs)}`
                  : "本期已停售，等待开奖"}
              </span>
              <span className="hero-card__confidence">日历 · {nextDraw.confidenceLabel}</span>
            </div>
          </>
        ) : (
          <div className="hero-card__loading">正在读取开奖日历…</div>
        )}
      </section>

      <button type="button" className="scan-cta" onClick={onScan}>
        <span className="scan-cta__icon" aria-hidden="true">
          <Icon name="camera" size={28} strokeWidth={1.9} />
        </span>
        <span className="scan-cta__text">
          <strong>扫票入夹</strong>
          <small>拍下票面，自动读出期号和号码</small>
        </span>
        <span className="scan-cta__arrow" aria-hidden="true">
          <Icon name="chevronRight" size={20} />
        </span>
      </button>
      <p className="scan-assure">
        <Icon name="shield" size={13} />
        照片只在本机识别，不上传服务器
      </p>

      {summary.unclaimedWinners > 0 ? (
        <button type="button" className="winner-banner" onClick={() => onTab("wallet")}>
          <span className="winner-banner__icon" aria-hidden="true">
            <Icon name="sparkle" size={22} strokeWidth={2} />
          </span>
          <span className="winner-banner__text">
            <strong>好运来了，有票中奖！</strong>
            <small>
              {summary.unclaimedWinners} 张待领取
              {summary.unclaimedAmount > 0 ? ` · 共 ${money(summary.unclaimedAmount)}` : " · 奖金以官方公告为准"}
            </small>
          </span>
          <span className="winner-banner__go">
            去查看
            <Icon name="chevronRight" size={15} />
          </span>
        </button>
      ) : null}

      <section className="section-block">
        <div className="section-heading">
          <div>
            <p className="eyebrow">开奖结果</p>
            <h2>上期开奖</h2>
          </div>
          <button type="button" className="text-action" onClick={() => onTab("draws")}>
            全部开奖
            <Icon name="chevronRight" size={15} />
          </button>
        </div>
        {latestDraw ? (
          <button type="button" className="latest-card" onClick={() => onTab("draws")}>
            <div className="latest-card__top">
              <div>
                <strong>第 {latestDraw.issue} 期</strong>
                <span>{formatDateLabel(latestDraw.drawDate)}</span>
              </div>
              <span className={`sync-chip${syncing ? " is-syncing" : ""}`}>
                <span className="sync-chip__dot" aria-hidden="true" />
                {syncing
                  ? "同步中"
                  : meta && !meta.stale && (meta.source === "official" || meta.source === "cache")
                    ? "官方已同步"
                    : meta?.stale
                      ? "离线快照"
                      : "已同步"}
              </span>
            </div>
            <DrawBalls draw={latestDraw} size="md" />
            <div className="latest-card__foot">
              <span>
                奖池 <strong>{compactMoney(latestDraw.pool)}</strong>
              </span>
              <span>
                销售额 <strong>{compactMoney(latestDraw.sales)}</strong>
              </span>
              <span className="latest-card__more">
                详情
                <Icon name="chevronRight" size={14} />
              </span>
            </div>
          </button>
        ) : (
          <div className="latest-card latest-card--empty">
            <div className="skeleton skeleton--line" />
            <div className="skeleton skeleton--balls" />
          </div>
        )}
      </section>

      <section className="stat-strip" aria-label="票夹概况">
        <div className="stat-strip__item">
          <span>票夹里的票</span>
          <strong>
            {evaluated.length}
            <small> 张</small>
          </strong>
        </div>
        <div className="stat-strip__item">
          <span>累计投入</span>
          <strong>{money(summary.cost)}</strong>
        </div>
        <div className="stat-strip__item">
          <span>待开奖核对</span>
          <strong>
            {summary.pending}
            <small> 张</small>
          </strong>
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <p className="eyebrow">我的票夹</p>
            <h2>最近存入</h2>
          </div>
          {evaluated.length > 0 ? (
            <button type="button" className="text-action" onClick={() => onTab("wallet")}>
              全部票夹
              <Icon name="chevronRight" size={15} />
            </button>
          ) : null}
        </div>
        {recent.length > 0 ? (
          <div className="ticket-list ticket-list--home">
            {recent.map((ev) => (
              <TicketCard key={ev.ticket.id} ev={ev} nowMs={nowMs} onOpen={onOpenTicket} />
            ))}
          </div>
        ) : (
          <div className="empty-card">
            <div className="empty-card__art" aria-hidden="true">
              <span className="empty-ticket empty-ticket--back" />
              <span className="empty-ticket empty-ticket--front">
                <span className="empty-ticket__dots">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <b />
                </span>
                <span className="empty-ticket__bars" />
              </span>
            </div>
            <div className="empty-card__text">
              <h3>票夹还是空的</h3>
              <p>扫一张票，或手动录入号码。开奖后会自动帮你核对。</p>
              <button type="button" className="text-action text-action--strong" onClick={onManual}>
                <Icon name="edit" size={14} />
                手动录入一注
              </button>
            </div>
          </div>
        )}
      </section>

      <p className="view-disclaimer">理性购彩，量力而行。未成年人不得购买彩票。开奖结果与奖金以中国福利彩票官方公告为准。</p>
    </div>
  );
}
