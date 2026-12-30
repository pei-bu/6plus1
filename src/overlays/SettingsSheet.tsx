import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { ticketMetrics } from "../../shared/lottery.mjs";
import { Icon, type IconName } from "../components/Icon";
import { ConfirmDialog, Sheet } from "../components/Sheet";
import { readFileAsText } from "../lib/files";
import { formatBeijingDateTime, money } from "../lib/format";
import { notificationPermission, notificationSupported } from "../lib/notifications";
import { parseBackup, type ImportResult } from "../lib/storage";
import type { AppState, DrawsMeta, EvaluatedTicket } from "../types";

interface SettingsSheetProps {
  state: AppState;
  evaluated: EvaluatedTicket[];
  meta: DrawsMeta | null;
  syncing: boolean;
  canInstall: boolean;
  onClose: () => void;
  onExport: () => void;
  onImport: (result: ImportResult) => void;
  onSyncNow: () => void;
  onClearAll: () => void;
  onSetNotify: (enabled: boolean) => void;
  onInstall: () => void;
}

interface ActionRowProps {
  icon: IconName;
  tone?: "red" | "blue" | "gold" | "green" | "ink";
  title: string;
  subtitle: string;
  onClick?: () => void;
  disabled?: boolean;
  trailing?: ReactNode;
  danger?: boolean;
}

function ActionRow({ icon, tone = "ink", title, subtitle, onClick, disabled, trailing, danger }: ActionRowProps) {
  const content = (
    <>
      <span className={`action-row__icon action-row__icon--${tone}`}>
        <Icon name={icon} size={20} />
      </span>
      <span className="action-row__text">
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </span>
      {trailing ?? <Icon name="chevronRight" size={17} className="action-row__arrow" />}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        className={`action-row${danger ? " action-row--danger" : ""}`}
        onClick={onClick}
        disabled={disabled}
      >
        {content}
      </button>
    );
  }
  return <div className={`action-row${danger ? " action-row--danger" : ""}`}>{content}</div>;
}

export function SettingsSheet({
  state,
  evaluated,
  meta,
  syncing,
  canInstall,
  onClose,
  onExport,
  onImport,
  onSyncNow,
  onClearAll,
  onSetNotify,
  onInstall,
}: SettingsSheetProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmMode, setConfirmMode] = useState<"import" | "clear" | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState("");
  const [clearing, setClearing] = useState(false);

  const summary = useMemo(() => {
    let cost = 0;
    let pending = 0;
    let winners = 0;
    for (const ev of evaluated) {
      cost += ticketMetrics(ev.ticket).cost;
      if (!ev.draw) pending += 1;
      else if (ev.result?.isWinner) winners += 1;
    }
    return { cost, pending, winners };
  }, [evaluated]);

  const notifySupported = notificationSupported();
  const permission = notificationPermission();
  const notifyOn = notifySupported && permission !== "denied" && state.settings.notifyOnWin;

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportError("");
    try {
      const text = await readFileAsText(file);
      const parsed = parseBackup(text);
      if (parsed.tickets.length === 0) {
        setImportResult(null);
        setImportError(
          parsed.total === 0 ? "这个备份里没有票据。" : "备份里的票据格式都不正确，未导入任何内容。",
        );
        return;
      }
      setImportResult(parsed);
      setConfirmMode("import");
    } catch (error) {
      setImportResult(null);
      setImportError(error instanceof Error ? error.message : "备份文件无法读取");
    }
  };

  return (
    <>
      <Sheet onClose={onClose} eyebrow="6+1 · 本地优先" title="我的票夹" className="sheet--settings">
        <div className="settings">
          <section className="profile-card">
            <div className="profile-card__top">
              <div className="profile-card__brand">
                <span className="profile-card__mark" aria-hidden="true">
                  票
                </span>
                <div>
                  <strong>本机票夹</strong>
                  <small>无需注册 · 数据不上云</small>
                </div>
              </div>
              <span className="privacy-chip privacy-chip--onDark">
                <Icon name="shield" size={14} />
                隐私优先
              </span>
            </div>
            <div className="profile-stats">
              <div>
                <span>票据</span>
                <strong>
                  {state.tickets.length}
                  <small> 张</small>
                </strong>
              </div>
              <div>
                <span>累计投入</span>
                <strong>{money(summary.cost)}</strong>
              </div>
              <div>
                <span>待开奖</span>
                <strong>
                  {summary.pending}
                  <small> 张</small>
                </strong>
              </div>
              <div>
                <span>中奖票</span>
                <strong className={summary.winners > 0 ? "text-gold" : undefined}>
                  {summary.winners}
                  <small> 张</small>
                </strong>
              </div>
            </div>
          </section>

          <section className="settings-section" aria-label="开奖核对">
            <h3 className="settings-section__title">开奖与提醒</h3>
            <div className="action-list">
              <ActionRow
                icon="refresh"
                tone="blue"
                title={syncing ? "正在核对开奖结果…" : "立即核对开奖"}
                subtitle={
                  meta?.fetchedAt
                    ? `最近同步 ${formatBeijingDateTime(meta.fetchedAt)} · 开奖日自动刷新更频繁`
                    : "联网获取福彩官方开奖数据"
                }
                onClick={onSyncNow}
                disabled={syncing}
              />
              {notifySupported ? (
                <div className="action-row action-row--static">
                  <span className="action-row__icon action-row__icon--gold">
                    <Icon name="bell" size={20} />
                  </span>
                  <span className="action-row__text">
                    <strong>中奖本机提醒</strong>
                    <small>
                      {permission === "denied"
                        ? "系统通知权限已被拒绝，请在浏览器或系统设置里重新允许"
                        : "首次发现中奖票时提醒；应用彻底关闭后需等下次打开核对"}
                    </small>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notifyOn}
                    aria-label="中奖本机提醒"
                    className={`switch${notifyOn ? " is-on" : ""}`}
                    disabled={permission === "denied"}
                    onClick={() => onSetNotify(!notifyOn)}
                  >
                    <span className="switch__knob" />
                  </button>
                </div>
              ) : (
                <div className="action-row action-row--static">
                  <span className="action-row__icon action-row__icon--gold">
                    <Icon name="bell" size={20} />
                  </span>
                  <span className="action-row__text">
                    <strong>中奖本机提醒</strong>
                    <small>当前容器不支持系统通知；回到应用时会自动核对并展示中奖结果</small>
                  </span>
                </div>
              )}
            </div>
            <p className="settings-note">
              <Icon name="info" size={14} />
              应用打开或在后台切回前台时会自动拉取最新开奖并核对；停留在前台时每分钟检查一次。系统彻底关闭应用后不会在后台联网。
            </p>
          </section>

          <section className="settings-section" aria-label="数据与备份">
            <h3 className="settings-section__title">数据与备份</h3>
            <div className="action-list">
              <ActionRow
                icon="download"
                tone="green"
                title="导出备份"
                subtitle={`把 ${state.tickets.length} 张票据保存为 JSON 文件（含票面缩略图）`}
                onClick={onExport}
              />
              <ActionRow
                icon="upload"
                tone="green"
                title="导入备份"
                subtitle="从 JSON 备份恢复；导入会替换当前票夹"
                onClick={() => fileInputRef.current?.click()}
              />
              <ActionRow
                icon="trash"
                tone="red"
                title="清空全部票据"
                subtitle={state.tickets.length > 0 ? "删除本机全部票据和照片，操作前会再次确认" : "票夹目前是空的"}
                onClick={() => setConfirmMode("clear")}
                disabled={state.tickets.length === 0}
                danger
              />
            </div>
            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept="application/json,.json"
              onChange={(event) => void handleImportFile(event)}
              tabIndex={-1}
              aria-hidden="true"
            />
            {importError ? (
              <p className="settings-error" role="alert">
                <Icon name="alert" size={15} />
                {importError}
              </p>
            ) : null}
          </section>

          {canInstall ? (
            <section className="settings-section" aria-label="安装应用">
              <h3 className="settings-section__title">安装到桌面</h3>
              <div className="action-list">
                <ActionRow
                  icon="download"
                  tone="gold"
                  title="安装 6+1"
                  subtitle="添加到主屏幕，像原生 App 一样启动"
                  onClick={onInstall}
                />
              </div>
            </section>
          ) : null}

          <section className="settings-section" aria-label="识别小贴士">
            <h3 className="settings-section__title">拍得更准的小贴士</h3>
            <div className="tips-card">
              <div>
                <span>01</span>
                <p>
                  <strong>光线充足，避免反光</strong>
                  热敏纸容易反光，侧一点角度、让票面均匀受光，数字边缘会更清楚。
                </p>
              </div>
              <div>
                <span>02</span>
                <p>
                  <strong>票面放平，拍全期号和号码</strong>
                  尽量让整张票都在画面内，重点对准号码行；不必把手指和桌面拍进去。
                </p>
              </div>
              <div>
                <span>03</span>
                <p>
                  <strong>一定要核对再存入</strong>
                  识别结果只是草稿。逐注核对号码、期号和倍数后，再存入票夹。
                </p>
              </div>
            </div>
          </section>

          <section className="about-card">
            <p className="about-card__title">6+1 <span>v1.0.0</span></p>
            <p>
              拍照识别使用本机 Tesseract 引擎完成，票面照片不会上传。开奖数据来自中国福利彩票官方网站，应用仅做记录与辅助核算，不代购、不预测、不自动兑奖。
            </p>
            <p className="about-card__small">
              安装提示：Android / 鸿蒙浏览器可在菜单里选择“安装应用”或“添加到桌面”；iPhone / iPad 请用 Safari 的分享菜单选择“添加到主屏幕”。也可以使用随附的 Android APK 或鸿蒙工程。
            </p>
          </section>
          <p className="view-disclaimer">理性购彩，量力而行。未成年人不得购买彩票。奖金及开奖结果以福彩中心官方公告与实际兑付为准。</p>
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmMode === "import" && importResult !== null}
        title="导入并替换当前票夹？"
        message={
          importResult ? (
            <>
              <p>
                备份里共有 {importResult.total} 张票据，其中 <strong>{importResult.tickets.length} 张有效</strong>
                {importResult.skipped > 0 ? `，${importResult.skipped} 张格式异常会被跳过` : ""}。
              </p>
              <p>
                导入后会<strong>替换当前票夹里的 {state.tickets.length} 张票据</strong>
                {state.tickets.length > 0 ? "。建议先导出当前备份。" : "。"}
              </p>
            </>
          ) : null
        }
        confirmLabel="确认导入"
        onCancel={() => {
          setConfirmMode(null);
          setImportResult(null);
        }}
        onConfirm={() => {
          if (importResult) onImport(importResult);
          setConfirmMode(null);
          setImportResult(null);
        }}
      />

      <ConfirmDialog
        open={confirmMode === "clear"}
        title="清空全部票据？"
        message={
          <>
            <p>
              将删除本机全部 <strong>{state.tickets.length} 张票据</strong>
              、票面缩略图和兑奖标记，删除后无法恢复。
            </p>
            <p>如果这些票据还需要保留，请先取消并导出备份。</p>
          </>
        }
        confirmLabel="全部删除"
        tone="danger"
        busy={clearing}
        onCancel={() => setConfirmMode(null)}
        onConfirm={() => {
          setClearing(true);
          onClearAll();
          setClearing(false);
          setConfirmMode(null);
        }}
      />
    </>
  );
}
