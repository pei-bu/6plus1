import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { matchedNumbersFor, ticketMetrics } from "../../shared/lottery.mjs";
import { getIssueByNumber } from "../../shared/schedule.mjs";
import { BallRow, DrawBalls } from "../components/Balls";
import { Countdown, useNow } from "../components/Countdown";
import { Icon } from "../components/Icon";
import { ConfirmDialog, Sheet } from "../components/Sheet";
import { copyToClipboard } from "../lib/files";
import {
  drawDateForIssue,
  formatBeijingDateTime,
  formatDateLabel,
  formatYearDate,
  issueDateText,
  money,
  pad2,
} from "../lib/format";
import type { EvaluatedTicket } from "../types";

interface TicketDetailProps {
  ev: EvaluatedTicket;
  onClose: () => void;
  onClaim: (ticketId: string) => void;
  onUnclaim: (ticketId: string) => void;
  onDelete: (ticketId: string) => void;
}

function copyTextFor(ev: EvaluatedTicket): string {
  const { ticket } = ev;
  const metrics = ticketMetrics(ticket);
  const lines = ticket.lines.map((line, index) => {
    const reds = line.reds.map((n) => pad2(n)).join(" ");
    const blues = line.blues.map((n) => pad2(n)).join(" ");
    return `第${index + 1}注：${reds} + ${blues}`;
  });
  return [
    `6+1 · 双色球第${ticket.issue}期`,
    ...lines,
    `${metrics.multiplier > 1 ? `${metrics.multiplier}倍 · ` : ""}${metrics.betCount}注 · ${metrics.cost}元`,
  ].join("\n");
}

export function TicketDetail({ ev, onClose, onClaim, onUnclaim, onDelete }: TicketDetailProps) {
  const { ticket, draw, result } = ev;
  const nowMs = useNow(1000);
  const metrics = ticketMetrics(ticket);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const copyTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  let scheduleEntry: { drawDate: string; drawAt: number; cutoffAt: number } | null = null;
  try {
    scheduleEntry = getIssueByNumber(ticket.issue) as { drawDate: string; drawAt: number; cutoffAt: number } | null;
  } catch {
    scheduleEntry = null;
  }
  const drawDate = draw?.drawDate ?? scheduleEntry?.drawDate ?? drawDateForIssue(ticket.issue);
  const drawAt = scheduleEntry?.drawAt ?? (drawDate ? Date.parse(`${drawDate}T21:15:00+08:00`) : NaN);
  const awaitingResult = !draw && Number.isFinite(drawAt) && nowMs > drawAt + 5 * 60 * 1000;
  const isWinner = Boolean(result?.isWinner);
  const claimed = Boolean(ticket.claimedAt);

  const copy = async () => {
    const ok = await copyToClipboard(copyTextFor(ev));
    if (!ok) return;
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const footer = isWinner ? (
    claimed ? (
      <div className="detail-claimed" role="status">
        <span className="detail-claimed__icon">
          <Icon name="check" size={18} strokeWidth={2.2} />
        </span>
        <div>
          <strong>已标记为兑奖</strong>
          <small>兑奖记录只保存在本机，可随时撤销标记</small>
        </div>
        <button type="button" className="text-action" onClick={() => onUnclaim(ticket.id)}>
          撤销
        </button>
      </div>
    ) : (
      <button type="button" className="button button--primary button--wide" onClick={() => onClaim(ticket.id)}>
        <Icon name="check" size={19} />
        标记为已兑奖
      </button>
    )
  ) : undefined;

  return (
    <>
      <Sheet
        onClose={onClose}
        eyebrow={`双色球 · 第 ${ticket.issue} 期`}
        title="票面详情"
        className="sheet--detail"
        footer={footer}
      >
        <div className="detail">
          {isWinner && result ? (
            <section className={`winner-panel${claimed ? " is-claimed" : ""}`} aria-label="中奖结果">
              <span className="winner-panel__spark winner-panel__spark--one" aria-hidden="true">
                <Icon name="sparkle" size={22} />
              </span>
              <span className="winner-panel__spark winner-panel__spark--two" aria-hidden="true">
                <Icon name="sparkle" size={14} />
              </span>
              <p className="winner-panel__eyebrow">
                <span className="confetti-dot confetti-dot--red" aria-hidden="true" />
                {claimed ? "已兑奖" : "恭喜中奖"}
                <span className="confetti-dot confetti-dot--blue" aria-hidden="true" />
              </p>
              <h3 className="winner-panel__amount">
                {result.amountUnknown && result.totalAmount === 0 ? "奖金待官方公告" : money(result.totalAmount)}
              </h3>
              <p className="winner-panel__sub">
                第 {result.checkedIssue} 期 · 共中 {result.winningBets} 注 · 含 {metrics.multiplier} 倍投注
              </p>
              <div className="winner-panel__tiers">
                {result.tiers.map((tier) => (
                  <div className="winner-tier" key={tier.tier}>
                    <span className="winner-tier__name">{tier.name}</span>
                    <span className="winner-tier__count">
                      {tier.count} 注{tier.unitAmount > 0 ? ` × ${money(tier.unitAmount)}` : tier.amountUnknown ? " · 单注奖金待公告" : ""}
                    </span>
                    <strong>{tier.amount > 0 ? money(tier.amount) : tier.amountUnknown ? "待公告" : "—"}</strong>
                  </div>
                ))}
              </div>
            </section>
          ) : draw && !isWinner ? (
            <section className="outcome-panel outcome-panel--lost" aria-label="开奖核对结果">
              <span className="outcome-panel__icon" aria-hidden="true">
                <Icon name="ticket" size={26} />
              </span>
              <div>
                <h3>本期未中奖</h3>
                <p>谢谢参与，好运也许就在下一期。保持理性，量力而行。</p>
              </div>
            </section>
          ) : (
            <section className="outcome-panel outcome-panel--pending" aria-label="开奖状态">
              <span className="outcome-panel__icon" aria-hidden="true">
                <Icon name="clock" size={26} />
              </span>
              <div className="outcome-panel__pending-text">
                <h3>{awaitingResult ? "官方结果同步中" : "等待开奖"}</h3>
                <p>
                  {drawDate ? `${formatDateLabel(drawDate)} 21:15 开奖` : "开奖日期以官方公告为准"}
                  {awaitingResult
                    ? " · 结果公布后会自动核对"
                    : " · 打开应用或回到前台时会自动核对"}
                </p>
                {!awaitingResult && Number.isFinite(drawAt) && drawAt > nowMs ? (
                  <Countdown targetMs={drawAt} nowMs={nowMs} variant="inline" />
                ) : null}
              </div>
            </section>
          )}

          {draw ? (
            <section className="draw-result-strip" aria-label="本期开奖号码">
              <div className="draw-result-strip__head">
                <span>第 {draw.issue} 期开奖号码</span>
                <small>{formatDateLabel(draw.drawDate)} 21:15</small>
              </div>
              <DrawBalls draw={draw} size="md" pop />
              {draw.prizeLevels?.length ? (
                <div className="draw-result-strip__prizes">
                  {draw.prizeLevels
                    .filter((level) => level.tier <= 2)
                    .map((level) => (
                      <span key={level.tier}>
                        {level.name} {level.amount > 0 ? `单注 ${money(level.amount)}` : "以公告为准"}
                      </span>
                    ))}
                </div>
              ) : null}
            </section>
          ) : null}

          <article className="detail-slip">
            <span className="detail-slip__punch detail-slip__punch--left" aria-hidden="true" />
            <span className="detail-slip__punch detail-slip__punch--right" aria-hidden="true" />
            <header className="detail-slip__head">
              <div>
                <p className="detail-slip__kicker">中国福利彩票 · 双色球</p>
                <h3>第 {ticket.issue} 期</h3>
                <span>{issueDateText(ticket.issue)}</span>
              </div>
              <span className={`slip-stamp${isWinner && !claimed ? " slip-stamp--won" : claimed ? " slip-stamp--claimed" : ""}`}>
                {isWinner ? (claimed ? "已兑奖" : "中奖票") : draw ? "已核对" : "待开奖"}
              </span>
            </header>
            <div className="detail-slip__lines">
              {ticket.lines.map((line, index) => (
                <div className="detail-slip__line" key={line.id}>
                  <span className="detail-slip__index">{String(index + 1).padStart(2, "0")}</span>
                  <BallRow reds={line.reds} blues={line.blues} size="md" hits={matchedNumbersFor(line, draw)} />
                </div>
              ))}
            </div>
            <div className="detail-slip__grid">
              <div>
                <span>投注方式</span>
                <strong>{metrics.hasMultiple ? "复式" : "单式"}</strong>
              </div>
              <div>
                <span>投注倍数</span>
                <strong>{metrics.multiplier} 倍</strong>
              </div>
              <div>
                <span>总注数</span>
                <strong>{metrics.betCount} 注</strong>
              </div>
              <div>
                <span>购彩金额</span>
                <strong>{money(metrics.cost)}</strong>
              </div>
              <div>
                <span>录入方式</span>
                <strong>{ticket.source === "scan" ? "拍照识别" : "手动录入"}</strong>
              </div>
              <div>
                <span>存入时间</span>
                <strong>{formatBeijingDateTime(ticket.createdAt)}</strong>
              </div>
            </div>
            {ticket.photoThumb ? (
              <button type="button" className="detail-slip__photo" onClick={() => setPhotoOpen(true)}>
                <img src={ticket.photoThumb} alt={`第 ${ticket.issue} 期票面缩略图`} />
                <span>
                  <Icon name="gallery" size={15} />
                  查看票面照片
                </span>
              </button>
            ) : null}
            <footer className="detail-slip__foot">
              <span>保存好纸质彩票，兑奖时以原件为准</span>
              <span className="detail-slip__serial" aria-hidden="true">
                {ticket.id.replace(/[^a-zA-Z0-9]/g, "").slice(-8).toUpperCase()}
              </span>
            </footer>
          </article>

          <div className="detail-actions">
            <button type="button" className="button button--ghost" onClick={() => void copy()}>
              <Icon name={copied ? "check" : "copy"} size={17} />
              {copied ? "号码已复制" : "复制号码"}
            </button>
            <button type="button" className="button button--danger-ghost" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={17} />
              删除这张票
            </button>
          </div>

          {isWinner ? (
            <p className="detail-reminder">
              <Icon name="info" size={15} />
              <span>
                奖金按官方开奖公告核算，实际兑付以福彩中心为准。请保管好纸质彩票，并在规定兑奖期内兑奖。
              </span>
            </p>
          ) : (
            <p className="detail-reminder">
              <Icon name="shield" size={15} />
              <span>票据数据与票面照片只保存在这台设备上，不会上传服务器。</span>
            </p>
          )}
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        title="删除这张票？"
        message={
          <p>
            将删除第 {ticket.issue} 期的这张票据
            {ticket.photoThumb ? "和对应的票面缩略图" : ""}，删除后无法恢复。
          </p>
        }
        confirmLabel="确认删除"
        tone="danger"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete(ticket.id);
        }}
      />

      {photoOpen && ticket.photoThumb
        ? createPortal(
            <div className="lightbox" role="dialog" aria-modal="true" aria-label="票面照片预览" onClick={() => setPhotoOpen(false)}>
              <button type="button" className="lightbox__close" onClick={() => setPhotoOpen(false)} aria-label="关闭照片预览">
                <Icon name="close" size={24} />
              </button>
              <img src={ticket.photoThumb} alt={`第 ${ticket.issue} 期票面照片`} onClick={(event) => event.stopPropagation()} />
              <p>本机保存的票面缩略图 · 点击空白处关闭</p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
