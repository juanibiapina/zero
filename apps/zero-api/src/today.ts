import type { Env } from "./types";
import { getUserDO } from "./UserDO/stub";

export type ResolveToday = (env: Env, userId: string) => Promise<string>;

export const userToday: ResolveToday = (env, userId) => getUserDO(env, userId).today();
