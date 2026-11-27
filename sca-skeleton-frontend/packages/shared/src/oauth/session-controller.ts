/**
 * 会话失效的统一出口。
 *
 * 认证失效有三条入口：HTTP 401（响应拦截器）、HTTP 200 + 业务码 40100（oauthRequest）、
 * 以及其他标签页登出（storage 事件）。三条路径必须共用同一套副作用，否则会出现
 * 「清了令牌却不跳转」或「弹了加载失败却没登出」这类行为漂移。
 *
 * 去重采用 once 语义：不能用「本地还有没有 token」来推断副作用是否已执行，
 * 因为同源的 localStorage 会被其他标签页清空，那会把本标签页误判为"已登出"而跳过跳转。
 */

/** 与 axios-oauth.ts 的 NotificationType 结构一致（此处不 import，避免双向依赖）。 */
export type SessionNotificationType = "positive" | "negative" | "warning";

/** 会话结束原因：令牌失效 vs 其他标签页主动登出。 */
export type SessionEndReason = "expired" | "elsewhere";

export interface SessionControllerOptions {
  /** 清除本地令牌。必须幂等：重复调用不应产生副作用或再次触发 storage 事件。 */
  clearTokens: () => void;
  /** 同步 Pinia 等内存态；传空串表示"已登出"。 */
  onTokensUpdated?: (accessToken: string, refreshToken?: string) => void;
  /** 全局通知，仅在会话结束瞬间调用一次。 */
  showNotification?: (type: SessionNotificationType, message: string) => void;
  /** 跳转到登录页；reason 供调用方携带 query 或做埋点。 */
  redirectToLogin?: (reason: SessionEndReason) => void;
  /** i18n 文案解析，未注入时回退中文兜底。 */
  translate?: (key: string) => string;
}

export interface SessionController {
  /** 结束会话：清理令牌 → 同步内存态 → 弹一次提示 → 跳登录页。重复调用安全。 */
  endSession: (reason: SessionEndReason) => void;
  /** 本标签页是否已处于"会话已结束"状态，供并发请求去重。 */
  isEnding: () => boolean;
  /** 重新登录后复位，使下一次真正的会话失效仍能触发完整流程。 */
  reset: () => void;
}

const MESSAGE_KEY: Record<SessionEndReason, string> = {
  expired: "api.unauthorized",
  elsewhere: "api.sessionEndedElsewhere"
};

const MESSAGE_FALLBACK: Record<SessionEndReason, string> = {
  expired: "登录已过期，请重新登录",
  elsewhere: "您的登录已在其他标签页结束，请重新登录"
};

export function createSessionController(
  options: SessionControllerOptions
): SessionController {
  let ending = false;

  return {
    isEnding: () => ending,
    reset: () => {
      ending = false;
    },
    endSession: (reason) => {
      // 并发 401 / 多个 storage 事件 / 401 与 40100 同时到达时只执行一次。
      if (ending) return;
      ending = true;

      // 1) 先清共享存储，storage 事件会顺带通知其他标签页
      options.clearTokens();
      // 2) 同步内存态，避免路由守卫仍认为已登录而把 /login 重定向回首页
      options.onTokensUpdated?.("", undefined);
      // 3) 全局只弹一次提示；会话失效是终态错误，不能落到"请稍后重试"的兜底文案
      const key = MESSAGE_KEY[reason];
      const translated = options.translate?.(key);
      const message = translated && translated !== key ? translated : MESSAGE_FALLBACK[reason];
      options.showNotification?.("negative", message);
      // 4) 最后跳登录页。各 app 应注入 SPA 路由跳转，整页 location.href 会冲掉上面的通知
      options.redirectToLogin?.(reason);
    }
  };
}
