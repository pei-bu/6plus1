export function notificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (!notificationSupported()) return "unsupported";
  return Notification.permission;
}

/** 只在用户主动开启提醒时调用，避免一打开应用就弹权限询问。 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!notificationSupported()) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    const result = await Notification.requestPermission();
    return result === "granted";
  } catch {
    return false;
  }
}

/**
 * 应用在前台或刚回到前台、首次发现中奖票时发一条本机提醒。
 * 这不是远程推送：应用被系统彻底关闭后，提醒要等下次打开并完成核奖才会出现。
 */
export async function showLocalNotification(title: string, body: string, tag: string): Promise<boolean> {
  if (!notificationSupported() || Notification.permission !== "granted") return false;
  const options: NotificationOptions = {
    body,
    tag,
    icon: new URL("icons/icon-192.png", document.baseURI).href,
    badge: new URL("icons/favicon-32.png", document.baseURI).href,
    data: { url: new URL(".", document.baseURI).href },
  };
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, options);
        return true;
      }
    }
    // Android Chrome 的 new Notification 会抛错，此时只能依赖 Service Worker。
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
