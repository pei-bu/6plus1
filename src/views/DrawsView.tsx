import { describeScheduleEntry, getNextDraw } from "../../shared/schedule.mjs";
import { DrawBalls, BallRow } from "../components/Balls";
import { Icon } from "../components/Icon";
import { compactCountdown, compactMoney, formatBeijingDateTime, formatDateLabel, money } from "../lib/format";
import type { Draw, DrawsMeta } from "../types";

interface ScheduleEntry {
  issue: string;
  drawDate: string;
  drawAt: number;
  cutoffAt: number;
  confidenceLabel: string;
}

interface DrawsViewProps {
  draws: Draw[];
  meta: DrawsMeta | null;
  nowMs: number;
  syncing: boolean;
  onRefresh: () => void;
  onOpenDraw: (draw: Draw) => void;
}

export function DrawsView({ draws, meta, nowMs, syncing, onRefresh, onOpenDraw }: DrawsViewProps) {
  const latest = draws[0] ?? null;
  const history = draws.slice(1);
  let nextDraw: ScheduleEntry | null = null;
  try {
    nextDraw = describeScheduleEntry(getNextDraw(nowMs)) as ScheduleEntry;
  } catch {
    nextDraw = null;
  }
  const firstPrize = latest?.prizeLevels.find((level) => level.tier === 1);
  const secondPrize = latest?.prizeLevels.find((level) => level.tier === 2);

  return (
    <div className="view draws-view">
      <header className="page-head">
        <div>
          <p className="eyebrow">开奖数据</p>
          <h1>开奖与日历</h1>
          <p className="page-sub">每周二、四、日 21:15 开奖（休市日除外）</p>
        </div>
        <button
          type="button"
          className={`round-action${syncing ? " is-spinning" : ""}`}
          onClick={onRefresh}
          aria-label="刷新开奖结果"
          disabled={syncing}
        >
          <Icon name="refresh" size={21} />
        </button>
      </header>

      {meta?.warning ? (
        <div className="notice notice--info" role="status">
          <Icon name="info" size={17} />
          <span>{meta.warning}</span>
        </div>
      ) : null}

      {nextDraw ? (
        <section className="next-inline" aria-label="下一场开奖">
          <span className="next-inline__icon" aria-hidden="true">
            <Icon name="clock" size={20} />
          </span>
          <div className="next-inline__main">
            <span className="next-inline__label">下一场开奖 · 第 {nextDraw.issue} 期</span>
            <strong>{formatDateLabel(nextDraw.drawDate)} 21:15</strong>
          </div>
          <div className="next-inline__count">
            <span>还有</span>
            <strong>{compactCountdown(nextDraw.drawAt, nowMs)}</strong>
          </div>
        </section>
      ) : null}

      {latest ? (
        <section className="draw-feature" aria-label={`第 ${latest.issue} 期开奖结果`}>
          <div className="draw-feature__glow" aria-hidden="true" />
          <header className="draw-feature__head">
            <div>
              <p className="draw-feature__eyebrow">最新开奖</p>
              <h2>第 {latest.issue} 期</h2>
            </div>
            <span className="draw-feature__date">
              {formatDateLabel(latest.drawDate)}
              <small>21:15 开奖</small>
            </span>
          </header>
          <div className="draw-feature__balls">
            <DrawBalls draw={latest} size="lg" />
          </div>
          <div className="draw-feature__prizes">
            <div>
              <span>一等奖</span>
              <strong>{firstPrize && firstPrize.winners > 0 ? `${firstPrize.winners} 注` : "本期空缺"}</strong>
              <small>{firstPrize && firstPrize.amount > 0 ? `单注 ${money(firstPrize.amount)}` : "以官方公告为准"}</small>
            </div>
            <div className="draw-feature__divider" aria-hidden="true" />
            <div>
              <span>二等奖</span>
              <strong>{secondPrize && secondPrize.winners > 0 ? `${secondPrize.winners} 注` : "本期空缺"}</strong>
              <small>{secondPrize && secondPrize.amount > 0 ? `单注 ${money(secondPrize.amount)}` : "以官方公告为准"}</small>
            </div>
          </div>
          <div className="draw-feature__foot">
            <span>
              奖池 <strong>{compactMoney(latest.pool)}</strong>
            </span>
            <span>
              销售额 <strong>{compactMoney(latest.sales)}</strong>
            </span>
            <button type="button" className="draw-feature__more" onClick={() => onOpenDraw(latest)}>
              奖金明细
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
        </section>
      ) : (
        <section className="draw-feature draw-feature--loading" aria-label="正在加载开奖结果">
          <div className="skeleton skeleton--line skeleton--light" />
          <div className="skeleton skeleton--balls skeleton--light" />
          <div className="skeleton skeleton--line skeleton--light skeleton--short" />
        </section>
      )}

      <section className="section-block">
        <div className="section-heading">
          <div>
            <p className="eyebrow">历史记录</p>
            <h2>往期开奖</h2>
          </div>
          <span className="section-count">{history.length > 0 ? `近 ${history.length} 期` : ""}</span>
        </div>
        {history.length > 0 ? (
          <div className="history-list">
            {history.map((draw) => (
              <button type="button" className="history-row" key={draw.issue} onClick={() => onOpenDraw(draw)}>
                <span className="history-row__issue">
                  <strong>第 {draw.issue} 期</strong>
                  <small>{formatDateLabel(draw.drawDate)}</small>
                </span>
                <span className="history-row__balls">
                  <BallRow reds={draw.reds} blues={[draw.blue]} size="xs" compact />
                </span>
                <Icon name="chevronRight" size={16} className="history-row__arrow" />
              </button>
            ))}
          </div>
        ) : latest ? (
          <div className="empty-filter">
            <p>暂无更多历史开奖记录。</p>
          </div>
        ) : (
          <div className="history-list">
            {[0, 1, 2, 3].map((index) => (
              <div className="history-row history-row--skeleton" key={index}>
                <div className="skeleton skeleton--line" />
                <div className="skeleton skeleton--balls" />
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="source-note">
        <Icon name="info" size={15} />
        <div>
          <p>
            开奖数据来自中国福利彩票官方网站。{meta?.fetchedAt ? `最近同步：${formatBeijingDateTime(meta.fetchedAt)}` : "正在获取最新数据…"}
          </p>
          <a href="https://www.cwl.gov.cn/ygkj/wqkjgg/" target="_blank" rel="noreferrer noopener">
            查看福彩官网开奖公告
            <Icon name="external" size={13} />
          </a>
        </div>
      </div>
      <p className="view-disclaimer">奖金以福彩中心实际兑付为准。未满 18 周岁不得购买彩票。开奖日历中 2027 年按休市安排推算，之后年份按周二、四、日推算，请以官方公告为准。</p>
    </div>
  );
}
