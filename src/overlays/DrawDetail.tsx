import { DrawBalls } from "../components/Balls";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { compactMoney, formatDateLabel, formatYearDate, money } from "../lib/format";
import type { Draw } from "../types";

interface DrawDetailProps {
  draw: Draw;
  onClose: () => void;
}

export function DrawDetail({ draw, onClose }: DrawDetailProps) {
  return (
    <Sheet onClose={onClose} eyebrow={`${formatYearDate(draw.drawDate)} · 21:15 开奖`} title={`第 ${draw.issue} 期开奖详情`} className="sheet--draw">
      <div className="draw-detail">
        <section className="draw-detail__hero">
          <div className="draw-detail__head">
            <div>
              <p className="eyebrow">本期开奖号码</p>
              <h3>第 {draw.issue} 期</h3>
            </div>
            <span className="draw-detail__date">{formatDateLabel(draw.drawDate)}</span>
          </div>
          <DrawBalls draw={draw} size="lg" pop />
          <div className="draw-detail__stats">
            <div>
              <span>奖池滚存</span>
              <strong>{compactMoney(draw.pool)}</strong>
            </div>
            <div>
              <span>本期销售额</span>
              <strong>{compactMoney(draw.sales)}</strong>
            </div>
          </div>
        </section>

        <section className="prize-table" aria-label="奖金明细">
          <div className="prize-table__head">
            <span>奖级</span>
            <span>中奖注数</span>
            <span>单注奖金</span>
          </div>
          {[1, 2, 3, 4, 5, 6].map((tier) => {
            const level = draw.prizeLevels?.find((item) => item.tier === tier);
            const fallback = { 1: "待公告", 2: "待公告", 3: "3,000 元", 4: "200 元", 5: "10 元", 6: "5 元" }[tier];
            return (
              <div className={`prize-table__row${level?.winners ? "" : " is-empty"}`} key={tier}>
                <span className="prize-table__tier">
                  {["", "一等奖", "二等奖", "三等奖", "四等奖", "五等奖", "六等奖"][tier]}
                </span>
                <span>{level ? `${level.winners.toLocaleString("zh-CN")} 注` : "—"}</span>
                <strong>
                  {level && level.amount > 0 ? money(level.amount) : tier <= 2 ? "待公告" : fallback}
                </strong>
              </div>
            );
          })}
          <p className="prize-table__note">固定奖级为单注奖金；一、二等奖为浮动奖金，以当期官方公告为准。</p>
        </section>

        {draw.content ? (
          <div className="draw-detail__note">
            <Icon name="info" size={16} />
            <p>
              <strong>一等奖分布：</strong>
              {draw.content}
            </p>
          </div>
        ) : null}

        <div className="draw-detail__actions">
          {draw.detailsLink ? (
            <a className="button button--ghost button--wide" href={draw.detailsLink} target="_blank" rel="noreferrer noopener">
              <Icon name="external" size={17} />
              查看福彩官网开奖公告
            </a>
          ) : null}
        </div>
        <p className="detail-reminder">
          <Icon name="info" size={15} />
          <span>开奖信息来自中国福利彩票官方网站，奖金以福彩中心实际兑付为准。</span>
        </p>
      </div>
    </Sheet>
  );
}
