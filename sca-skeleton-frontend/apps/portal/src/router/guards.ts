import { createAuthGuard } from "@repo/shared";
import { getPortalOAuthConfig } from "../config/oauth";
import { WHITE_LIST_ROUTE_NAMES } from "./routes";
import { usePortalAuthStore } from "../stores/auth";
import { sessionController } from "../apis/http";
import { collectLeafMenuPaths } from "../utils/menu-tree";
import type { MenuItem } from "../types/auth";
import {
  REFRESH_TOKEN_STORAGE_KEY,
  TOKEN_STORAGE_KEY
} from "../constants/auth-storage";

const setupRouterGuards = createAuthGuard({
  useStore: usePortalAuthStore,
  getOAuthConfig: getPortalOAuthConfig,
  whiteListRouteNames: WHITE_LIST_ROUTE_NAMES,
  collectLeafMenuPaths: (menus) => collectLeafMenuPaths(menus as MenuItem[]),
  tokenStorageKey: TOKEN_STORAGE_KEY,
  refreshTokenStorageKey: REFRESH_TOKEN_STORAGE_KEY,
  // fetchProfile 抛出"已弹通知"错误且会话已被 endSession 结束时，守卫改道 Login，
  // 避免目标业务页在 endSession 的跳转生效前短暂渲染一帧
  isSessionEnding: () => sessionController.isEnding()
});

export { setupRouterGuards };
