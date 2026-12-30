import type { TabKey } from "../types";
import { Icon } from "./Icon";

interface BottomNavProps {
  active: TabKey;
  ticketCount: number;
  onTab: (tab: TabKey) => void;
  onScan: () => void;
  onSettings: () => void;
}

export function BottomNav({ active, ticketCount, onTab, onScan, onSettings }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="主导航">
      <button
        type="button"
        className={`nav-item${active === "home" ? " is-active" : ""}`}
        onClick={() => onTab("home")}
        aria-current={active === "home" ? "page" : undefined}
      >
        <Icon name="home" size={23} />
        <span>首页</span>
      </button>
      <button
        type="button"
        className={`nav-item${active === "wallet" ? " is-active" : ""}`}
        onClick={() => onTab("wallet")}
        aria-current={active === "wallet" ? "page" : undefined}
      >
        <span className="nav-item__icon">
          <Icon name="wallet" size={23} />
          {ticketCount > 0 ? <span className="nav-badge">{ticketCount > 99 ? "99+" : ticketCount}</span> : null}
        </span>
        <span>票夹</span>
      </button>
      <div className="nav-scan-slot">
        <button type="button" className="nav-scan" onClick={onScan} aria-label="扫票入夹">
          <span className="nav-scan__ring">
            <Icon name="scan" size={27} strokeWidth={2.1} />
          </span>
          <span className="nav-scan__label">扫票</span>
        </button>
      </div>
      <button
        type="button"
        className={`nav-item${active === "draws" ? " is-active" : ""}`}
        onClick={() => onTab("draws")}
        aria-current={active === "draws" ? "page" : undefined}
      >
        <Icon name="draws" size={23} />
        <span>开奖</span>
      </button>
      <button type="button" className="nav-item" onClick={onSettings}>
        <Icon name="settings" size={23} />
        <span>我的</span>
      </button>
    </nav>
  );
}
