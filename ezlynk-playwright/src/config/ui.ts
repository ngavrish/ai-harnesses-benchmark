import { z } from 'zod';

const schema = z.object({
  UI_TEST_TIMEOUT_MS: z.coerce.number().int().positive().default(90_000),
  UI_EXPECT_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  UI_SCREENSHOT_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  UI_SCREENSHOT_ON_SUCCESS: z.enum(['true', 'false']).default('true'),
  UI_METHOD_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  UI_ACTION_DELAY_MS: z.coerce.number().int().nonnegative().default(0),
  UI_STEP_RETRIES: z.coerce.number().int().min(0).max(5).default(1),
  WEB_TEST_RETRIES: z.coerce.number().int().min(0).max(5).default(1),
  WEB_RECOVERY_LAYOUT: z.enum(['combined', 'tabs']).default('combined'),
});

/**
 * Читает и проверяет тайм-ауты, повторы и задержку действий браузерных тестов.
 * @param env — Переменные окружения с настройками UI.
 * @returns Настройки браузерного запуска с применёнными значениями по умолчанию.
 */
export function loadUiConfig(env: NodeJS.ProcessEnv = process.env) {
  const value = schema.parse(env);
  return {
    testTimeoutMs: value.UI_TEST_TIMEOUT_MS,
    expectTimeoutMs: value.UI_EXPECT_TIMEOUT_MS,
    screenshotTimeoutMs: value.UI_SCREENSHOT_TIMEOUT_MS,
    screenshotOnSuccess: value.UI_SCREENSHOT_ON_SUCCESS === 'true',
    methodTimeoutMs: value.UI_METHOD_TIMEOUT_MS,
    actionDelayMs: value.UI_ACTION_DELAY_MS,
    stepRetries: value.UI_STEP_RETRIES,
    testRetries: value.WEB_TEST_RETRIES,
    recoveryLayout: value.WEB_RECOVERY_LAYOUT,
  };
}
export type UiConfig = ReturnType<typeof loadUiConfig>;
export const WEB_ROUTES = {
  recovery: '/account/forgotPassword',
  registration: '/account/signUp',
} as const;
