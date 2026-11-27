/**
 * 跨标签页会话同步。
 *
 * localStorage 同源共享，但 storage 事件只在"其他"标签页触发、不会在发起修改的标签页自触发，
 * 因此用它广播登出既无需额外引入 BroadcastChannel，也能覆盖「清缓存 / 别处登出」等场景。
 *
 * 只监听"原本有值 → 被移除或清空"的变更：登录写入新令牌、静默续期刷新令牌都不应触发登出。
 *
 * 已知不覆盖的场景：localStorage.clear() 事件的 key 为 null，会被 key 过滤拦下（有意为之，
 * 避免引入额外的判定分支）。该场景下本标签页的下一个受保护请求会收到 40100，
 * 由 oauthRequest → endSession("expired") 兜底，仅提示文案降级，登出链路仍然闭合。
 */

export interface CrossTabSessionOptions {
  tokenStorageKey: string;
  refreshTokenStorageKey: string;
  /** 本标签页是否仍认为已登录。必须读 Pinia 内存态，不要读 localStorage（后者已被清空）。 */
  isLoggedIn: () => boolean;
  /** 其他标签页结束会话时调用，通常接 sessionController.endSession("elsewhere")。 */
  onSessionEndedElsewhere: () => void;
}

/**
 * 安装 storage 监听，返回卸载函数。
 *
 * 连锁场景：A 登出清存储 → B 收到事件并 endSession("elsewhere") → B 清存储（幂等，
 * 值未变化不再产生新事件）→ 各标签页的 once 标志挡住重复处理，不会形成事件循环。
 */
export function setupCrossTabSessionSync(
  options: CrossTabSessionOptions
): () => void {
  const watchedKeys = new Set([options.tokenStorageKey, options.refreshTokenStorageKey]);

  const handler = (event: StorageEvent): void => {
    // 只关心 localStorage；sessionStorage 的变更不应触发登出。
    // storageArea 为 null 时放行，由下方 key / oldValue / newValue 过滤兜底
    // （只有目标键"原本有值 → 被清空"能通过，正是要捕获的事件特征）。
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    if (!event.key || !watchedKeys.has(event.key)) return;
    // 只有"原本有值 → 被移除/清空"才算登出
    if (!event.oldValue) return;
    if (event.newValue !== null && event.newValue !== "") return;
    // 本标签页已是未登录态（例如停在登录页）：无需重复清理与跳转
    if (!options.isLoggedIn()) return;
    options.onSessionEndedElsewhere();
  };

  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}
