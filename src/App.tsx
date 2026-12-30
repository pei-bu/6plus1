import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { evaluateTicket, validateTicket } from "../shared/lottery.mjs";
import { getTargetIssue } from "../shared/schedule.mjs";
import { BottomNav } from "./components/BottomNav";
import { Toast } from "./components/Toast";
import { useNow } from "./components/Countdown";
import { fetchDraws, prizeAmountsForDraw } from "./lib/api";
import { downloadTextFile } from "./lib/files";
import { money } from "./lib/format";
import { requestNotificationPermission, showLocalNotification } from "./lib/notifications";
import {
  buildBackup,
  emptyState,
  loadAppState,
  saveAppState,
  type ImportResult,
} from "./lib/storage";
import { DrawDetail } from "./overlays/DrawDetail";
import { ReviewSheet } from "./overlays/ReviewSheet";
import { Scanner } from "./overlays/Scanner";
import { SettingsSheet } from "./overlays/SettingsSheet";
import { TicketDetail } from "./overlays/TicketDetail";
import { DrawsView } from "./views/DrawsView";
import { HomeView } from "./views/HomeView";
import { WalletView } from "./views/WalletView";
import type {
  AppState,
  Draw,
  DrawsMeta,
  EvaluatedTicket,
  ReviewDraft,
  TabKey,
  Ticket,
  ToastMessage,
  ToastTone,
  WalletFilter,
} from "./types";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const NOTIFIED_KEY = "qiupiaojia.notified.v1";

function readNotified(): Record<string, string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function evaluateAll(tickets: Ticket[], drawMap: Map<string, Draw>): EvaluatedTicket[] {
  return tickets
    .map((ticket) => {
      const draw = drawMap.get(ticket.issue) ?? null;
      if (!draw) return { ticket, draw: null, result: null };
      try {
        return { ticket, draw, result: evaluateTicket(ticket, draw, prizeAmountsForDraw(draw)) };
      } catch (error) {
        console.warn("[evaluate] 票据核算失败", error);
        return { ticket, draw, result: null };
      }
    })
    .sort((a, b) => b.ticket.createdAt.localeCompare(a.ticket.createdAt));
}

function currentIssue(): string {
  try {
    return (getTargetIssue() as { issue: string }).issue;
  } catch {
    const now = new Date(Date.now() + 8 * 3600 * 1000);
    return `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}`;
  }
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<TabKey>("home");
  const [walletFilter, setWalletFilter] = useState<WalletFilter>("all");
  const [draws, setDraws] = useState<Draw[]>([]);
  const [meta, setMeta] = useState<DrawsMeta | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [reviewDraft, setReviewDraft] = useState<ReviewDraft | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedDraw, setSelectedDraw] = useState<Draw | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const stateRef = useRef<AppState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const toastId = useRef(0);
  const syncingRef = useRef(false);
  const notifiedRef = useRef<Record<string, string>>({});
  const tabRef = useRef<TabKey>("home");
  const closeTopRef = useRef<() => boolean>(() => false);
  const nowMs = useNow(1000);

  tabRef.current = tab;

  const showToast = useCallback((text: string, tone: ToastTone = "default", duration = 3200) => {
    toastId.current += 1;
    setToast({ id: toastId.current, text, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), duration);
  }, []);

  const applyState = useCallback((updater: (current: AppState) => AppState) => {
    const current = stateRef.current;
    if (!current) return;
    const next = updater(current);
    stateRef.current = next;
    setState(next);
    // 票据变更是低频操作，直接写入 IndexedDB，避免去抖窗口内刷新/杀进程丢失最后一次修改。
    void saveAppState(next).catch((error) => console.warn("[storage] 保存失败", error));
  }, []);

  // 初次读取本机票夹
  useEffect(() => {
    let alive = true;
    void loadAppState()
      .then((loaded) => {
        if (!alive) return;
        stateRef.current = loaded;
        setState(loaded);
      })
      .catch(() => {
        if (!alive) return;
        const fallback = emptyState();
        stateRef.current = fallback;
        setState(fallback);
      });
    notifiedRef.current = readNotified();
    return () => {
      alive = false;
    };
  }, []);

  // 页面隐藏或关闭前再落盘一次，覆盖刚完成但尚未结束的异步写入竞争。
  useEffect(() => {
    const flush = () => {
      const current = stateRef.current;
      if (current) void saveAppState(current).catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const drawMap = useMemo(() => new Map(draws.map((draw) => [draw.issue, draw])), [draws]);
  const tickets = state?.tickets ?? [];
  const evaluated = useMemo(() => evaluateAll(tickets, drawMap), [tickets, drawMap]);
  const latestDraw = draws[0] ?? null;
  const selectedEv = useMemo(
    () => (selectedTicketId ? evaluated.find((ev) => ev.ticket.id === selectedTicketId) ?? null : null),
    [evaluated, selectedTicketId],
  );

  const notifyNewWinners = useCallback(
    (list: EvaluatedTicket[]) => {
      const notified = notifiedRef.current;
      const freshWinners: EvaluatedTicket[] = [];
      for (const ev of list) {
        if (ev.draw && ev.result?.isWinner && ev.result.winningBets > 0 && !ev.ticket.claimedAt) {
          if (notified[ev.ticket.id] !== ev.ticket.issue) {
            notified[ev.ticket.id] = ev.ticket.issue;
            freshWinners.push(ev);
          }
        }
      }
      if (freshWinners.length === 0) return;
      try {
        localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
      } catch {
        // 忽略本地存储失败；本次会话仍会提示。
      }
      const totalAmount = freshWinners.reduce((sum, ev) => sum + (ev.result?.totalAmount ?? 0), 0);
      const issues = [...new Set(freshWinners.map((ev) => ev.ticket.issue))];
      const issuePart = issues.length === 1 ? `第 ${issues[0]} 期` : `${issues.length} 期`;
      if (freshWinners.length === 1) {
        const ev = freshWinners[0];
        showToast(
          totalAmount > 0
            ? `${issuePart}中奖啦！${money(totalAmount)} 待领取，详情见票夹`
            : `${issuePart}中奖啦！奖金以官方公告为准，详情见票夹`,
          "win",
          5600,
        );
      } else {
        showToast(
          `${issuePart}共有 ${freshWinners.length} 张票中奖${totalAmount > 0 ? `，合计 ${money(totalAmount)}` : ""}，快去票夹看看`,
          "win",
          5600,
        );
      }
      if (stateRef.current?.settings.notifyOnWin) {
        for (const ev of freshWinners.slice(0, 3)) {
          const amount = ev.result?.totalAmount ?? 0;
          const body =
            amount > 0
              ? `第 ${ev.ticket.issue} 期中奖 ${money(amount)}，打开 6+1 查看票面并记得兑奖。`
              : `第 ${ev.ticket.issue} 期有票中奖，打开 6+1 查看奖金详情。`;
          void showLocalNotification("6+1 · 中奖啦", body, `win-${ev.ticket.id}-${ev.ticket.issue}`);
        }
      }
    },
    [showToast],
  );

  const syncDraws = useCallback(
    async (force = false, silent = false): Promise<void> => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      try {
        const primary = await fetchDraws({ count: 30, force });
        const map = new Map<string, Draw>();
        for (const draw of primary.draws) map.set(draw.issue, draw);

        // 票夹里可能有超过最近 30 期的旧票：按期补拉，最多一次补 6 期，避免请求过多。
        const knownTarget = currentIssue();
        const ticketList = stateRef.current?.tickets ?? [];
        const missingIssues = [
          ...new Set(
            ticketList
              .map((ticket) => ticket.issue)
              .filter((issue) => !map.has(issue) && issue < knownTarget),
          ),
        ].slice(0, 6);
        for (const issue of missingIssues) {
          try {
            const extra = await fetchDraws({ issue, count: 1 });
            const draw = extra.draws[0];
            if (draw) map.set(draw.issue, draw);
          } catch {
            // 某一期暂未查到不影响其他期
          }
        }

        const merged = [...map.values()].sort((a, b) => b.issue.localeCompare(a.issue));
        setDraws(merged);
        setMeta(primary.meta);
        const freshEvaluation = evaluateAll(stateRef.current?.tickets ?? [], map);
        notifyNewWinners(freshEvaluation);
        if (!silent) {
          if (primary.meta.source === "seed") {
            showToast("暂时连不上开奖数据源，已展示随包快照", "info");
          } else if (primary.meta.source === "official") {
            showToast("已同步最新开奖结果", "success");
          } else {
            showToast(primary.meta.warning || "已展示最近缓存的开奖结果", "info");
          }
        }
      } catch (error) {
        if (!silent) {
          showToast(error instanceof Error ? error.message : "开奖数据同步失败，请稍后再试", "error");
        }
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [notifyNewWinners, showToast],
  );

  const ready = state !== null;

  // 首次就绪同步 + 前台定时核对 + 回到前台/联网时立即核对
  useEffect(() => {
    if (!ready) return;
    void syncDraws(false, true);
    const tick = () => {
      if (document.visibilityState === "visible") void syncDraws(false, true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncDraws(false, true);
    };
    const onOnline = () => void syncDraws(false, true);
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", tick);
    };
  }, [ready, syncDraws]);

  // PWA 安装提示
  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      showToast("6+1 已安装到桌面", "success");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [showToast]);

  const scan = useCallback(() => {
    setSettingsOpen(false);
    setSelectedTicketId(null);
    setSelectedDraw(null);
    setScannerOpen(true);
  }, []);

  const openManual = useCallback(() => {
    setScannerOpen(false);
    setSettingsOpen(false);
    setReviewDraft({
      issue: currentIssue(),
      multiplier: 1,
      lines: [],
      source: "manual",
      issueDetected: false,
      recognizedCount: 0,
    });
  }, []);

  const handleRecognized = useCallback((draft: ReviewDraft) => {
    setScannerOpen(false);
    setReviewDraft(draft);
  }, []);

  const handleRescan = useCallback(() => {
    setReviewDraft(null);
    setScannerOpen(true);
  }, []);

  const handleSaveTicket = useCallback(
    (ticket: Ticket) => {
      const errors = validateTicket(ticket) as string[];
      if (errors.length > 0) {
        showToast(errors[0], "error");
        return;
      }
      applyState((current) => ({ ...current, tickets: [ticket, ...current.tickets] }));
      setReviewDraft(null);
      setWalletFilter("all");
      setTab("wallet");
      showToast(`已存入票夹 · 第 ${ticket.issue} 期`, "success");
      window.scrollTo({ top: 0, behavior: "auto" });
      void syncDraws(false, true);
    },
    [applyState, showToast, syncDraws],
  );

  const handleClaim = useCallback(
    (ticketId: string) => {
      applyState((current) => ({
        ...current,
        tickets: current.tickets.map((ticket) =>
          ticket.id === ticketId ? { ...ticket, claimedAt: new Date().toISOString() } : ticket,
        ),
      }));
      showToast("已标记为兑奖，请继续保管好纸质彩票", "success");
    },
    [applyState, showToast],
  );

  const handleUnclaim = useCallback(
    (ticketId: string) => {
      applyState((current) => ({
        ...current,
        tickets: current.tickets.map((ticket) =>
          ticket.id === ticketId ? { ...ticket, claimedAt: null } : ticket,
        ),
      }));
      showToast("已撤销兑奖标记", "info");
    },
    [applyState, showToast],
  );

  const handleDelete = useCallback(
    (ticketId: string) => {
      applyState((current) => ({ ...current, tickets: current.tickets.filter((ticket) => ticket.id !== ticketId) }));
      setSelectedTicketId(null);
      showToast("已删除这张票据", "default");
    },
    [applyState, showToast],
  );

  const handleClearAll = useCallback(() => {
    applyState((current) => ({ ...current, tickets: [] }));
    notifiedRef.current = {};
    try {
      localStorage.removeItem(NOTIFIED_KEY);
    } catch {
      // ignore
    }
    setSelectedTicketId(null);
    showToast("已清空全部票据", "default");
  }, [applyState, showToast]);

  const handleExport = useCallback(() => {
    const current = stateRef.current;
    if (!current) return;
    const stamp = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-:T]/g, "");
    downloadTextFile(`6+1备份-${stamp}.json`, buildBackup(current), "application/json");
    showToast("备份文件已生成，请妥善保存", "success");
  }, [showToast]);

  const handleImport = useCallback(
    (result: ImportResult) => {
      applyState((current) => ({
        version: 1,
        tickets: result.tickets,
        settings: { ...current.settings, notifyOnWin: result.settings.notifyOnWin },
      }));
      notifiedRef.current = {};
      try {
        localStorage.removeItem(NOTIFIED_KEY);
      } catch {
        // ignore
      }
      setWalletFilter("all");
      showToast(
        `已导入 ${result.tickets.length} 张票据${result.skipped > 0 ? `，跳过 ${result.skipped} 张异常票据` : ""}`,
        "success",
      );
      void syncDraws(false, true);
    },
    [applyState, showToast, syncDraws],
  );

  const handleSetNotify = useCallback(
    async (enabled: boolean) => {
      if (enabled) {
        const granted = await requestNotificationPermission();
        if (!granted) {
          showToast("没有获得系统通知权限，中奖结果仍会在应用内显示", "info");
          return;
        }
      }
      applyState((current) => ({ ...current, settings: { ...current.settings, notifyOnWin: enabled } }));
      showToast(enabled ? "已开启中奖本机提醒" : "已关闭中奖本机提醒", enabled ? "success" : "info");
    },
    [applyState, showToast],
  );

  const handleInstall = useCallback(async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") showToast("正在安装 6+1…", "success");
      else showToast("已取消安装，可随时在「我的」里再次安装", "info");
    } catch {
      setInstallPrompt(null);
    }
  }, [installPrompt, showToast]);

  const changeTab = useCallback(
    (next: TabKey) => {
      setTab(next);
      setScannerOpen(false);
      setSettingsOpen(false);
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    [],
  );

  const openTicket = useCallback((id: string) => {
    setSettingsOpen(false);
    setSelectedTicketId(id);
  }, []);

  // Android 原生壳的返回键：优先关闭浮层，其次回到首页，最后退出应用。
  closeTopRef.current = () => {
    if (reviewDraft) {
      setReviewDraft(null);
      return true;
    }
    if (scannerOpen) {
      setScannerOpen(false);
      return true;
    }
    if (selectedDraw) {
      setSelectedDraw(null);
      return true;
    }
    if (selectedTicketId) {
      setSelectedTicketId(null);
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | undefined;
    let disposed = false;
    void CapacitorApp.addListener("backButton", () => {
      if (closeTopRef.current()) return;
      if (tabRef.current !== "home") {
        setTab("home");
        return;
      }
      void CapacitorApp.exitApp();
    }).then((listener) => {
      if (disposed) void listener.remove();
      else handle = listener;
    });
    return () => {
      disposed = true;
      if (handle) void handle.remove();
    };
  }, []);

  if (!state) {
    return (
      <div className="app-loading">
        <div className="app-loading__mark">票</div>
        <p>正在打开票夹…</p>
      </div>
    );
  }

  return (
    <>
      <div className="app-backdrop" aria-hidden="true">
        <span className="backdrop-ball backdrop-ball--red" />
        <span className="backdrop-ball backdrop-ball--blue" />
        <span className="backdrop-ball backdrop-ball--outline" />
      </div>

      <div className="app-shell">
        <main id="main-content" className="app-main">
          {tab === "home" ? (
            <HomeView
              evaluated={evaluated}
              latestDraw={latestDraw}
              meta={meta}
              nowMs={nowMs}
              syncing={syncing}
              onScan={scan}
              onManual={openManual}
              onTab={changeTab}
              onOpenTicket={openTicket}
            />
          ) : null}
          {tab === "wallet" ? (
            <WalletView
              evaluated={evaluated}
              nowMs={nowMs}
              filter={walletFilter}
              onFilter={setWalletFilter}
              onOpenTicket={openTicket}
              onScan={scan}
              onManual={openManual}
            />
          ) : null}
          {tab === "draws" ? (
            <DrawsView
              draws={draws}
              meta={meta}
              nowMs={nowMs}
              syncing={syncing}
              onRefresh={() => void syncDraws(true, false)}
              onOpenDraw={setSelectedDraw}
            />
          ) : null}
        </main>

        <BottomNav
          active={tab}
          ticketCount={state.tickets.length}
          onTab={changeTab}
          onScan={scan}
          onSettings={() => {
            setSelectedTicketId(null);
            setSettingsOpen(true);
          }}
        />
      </div>

      {scannerOpen ? (
        <Scanner
          onClose={() => setScannerOpen(false)}
          onRecognized={handleRecognized}
          onManual={openManual}
        />
      ) : null}

      {reviewDraft ? (
        <ReviewSheet
          initial={reviewDraft}
          onClose={() => setReviewDraft(null)}
          onRescan={handleRescan}
          onSave={handleSaveTicket}
        />
      ) : null}

      {selectedEv ? (
        <TicketDetail
          ev={selectedEv}
          onClose={() => setSelectedTicketId(null)}
          onClaim={handleClaim}
          onUnclaim={handleUnclaim}
          onDelete={handleDelete}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsSheet
          state={state}
          evaluated={evaluated}
          meta={meta}
          syncing={syncing}
          canInstall={Boolean(installPrompt)}
          onClose={() => setSettingsOpen(false)}
          onExport={handleExport}
          onImport={handleImport}
          onSyncNow={() => void syncDraws(true, false)}
          onClearAll={handleClearAll}
          onSetNotify={(enabled) => void handleSetNotify(enabled)}
          onInstall={() => void handleInstall()}
        />
      ) : null}

      {selectedDraw ? <DrawDetail draw={selectedDraw} onClose={() => setSelectedDraw(null)} /> : null}

      <Toast toast={toast} />
    </>
  );
}
