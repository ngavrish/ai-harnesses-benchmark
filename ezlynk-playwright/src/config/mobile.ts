import { z } from 'zod';

const schema = z.object({
  ANDROID_APP_PACKAGE: z.string().min(1).default('com.ezlynk.autoagent'),
  MOBILE_UI_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  MOBILE_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(300),
  MOBILE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
});
/**
 * Читает пакет приложения и интервалы ожидания мобильных UI-тестов.
 * @param env — Переменные окружения с настройками Android и Appium.
 * @returns Проверенные настройки мобильного UI.
 */
export function loadMobileUiConfig(env: NodeJS.ProcessEnv = process.env) {
  const value = schema.parse(env);
  return {
    appPackage: value.ANDROID_APP_PACKAGE,
    timeoutMs: value.MOBILE_UI_TIMEOUT_MS,
    pollIntervalMs: value.MOBILE_POLL_INTERVAL_MS,
    connectionTimeoutMs: value.MOBILE_CONNECTION_TIMEOUT_MS,
  };
}
export type MobileUiConfig = ReturnType<typeof loadMobileUiConfig>;
