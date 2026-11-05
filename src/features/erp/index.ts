import { ADMIN_SCREENS } from "./screens-admin";
import { OPS_SCREENS, overviewFigures } from "./screens-ops";
import { MASTER_SCREENS } from "./screens-masters";
import { PLANNING_SCREENS } from "./screens-planning";
import { PRODUCTION_SCREENS } from "./screens-production";
import { STOCK_SCREENS } from "./screens-stock";
import { MENUS, type MenuId, type Screen } from "./types";

export const ALL_SCREENS: readonly Screen[] = [...MASTER_SCREENS, ...PLANNING_SCREENS, ...STOCK_SCREENS, ...PRODUCTION_SCREENS, ...OPS_SCREENS];

export const getScreen = (slug: string) => [...ALL_SCREENS, ...ADMIN_SCREENS].find((s) => s.slug === slug);

export const screensFor = (menu: MenuId) => ALL_SCREENS.filter((s) => s.menu === menu);

export const erpHref = (slug: string) => `/erp/${slug}`;

export { MENUS, overviewFigures };
