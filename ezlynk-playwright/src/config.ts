import { z } from 'zod';

const slotSchema = z.object({
  id: z.string().min(1),
  provider: z.enum(['local', 'remote']).default('local'),
  platform: z.enum(['Android', 'iOS']),
  appiumUrl: z.url(),
  udid: z.string().min(1).optional(),
  deviceName: z.string().min(1),
  app: z.string().min(1),
  platformVersion: z.string().optional(),
  systemPort: z.number().int().positive().optional(),
  wdaLocalPort: z.number().int().positive().optional(),
  derivedDataPath: z.string().optional(),
  extraCapabilities: z.record(z.string(), z.unknown()).default({}),
});

const optionalUrl = z.preprocess((value) => (value === '' ? undefined : value), z.url().optional());
const optionalText = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().optional(),
);

const envSchema = z.object({
  WEB_BASE_URL: optionalUrl,
  WEB_EXPECTED_TITLE: z.string().default('Log in - EZ LYNK'),
  WEB_USER_EMAIL: optionalText,
  WEB_USER_PASSWORD: optionalText,
  API_BASE_URL: optionalUrl,
  API_TOKEN: optionalText,
  API_SMOKE_PATH: optionalText,
  MOBILE_SLOTS_JSON: z.string().default('[]'),
  MOBILE_SLOT_OFFSET: z.coerce.number().int().nonnegative().default(0),
  MOBILE_NEW_COMMAND_TIMEOUT_SEC: z.coerce.number().int().positive().default(300),
  MOBILE_KEEPALIVE_INTERVAL_SEC: z.coerce.number().int().positive().default(30),
  TEST_RETRIES: z.coerce.number().int().nonnegative().default(0),
  TEST_WORKERS: z.coerce.number().int().positive().default(1),
  ALLURE_RESULTS_DIR: z.string().min(1).default('allure-results'),
  TEST_RUN_ID: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(1).optional(),
  ),
});

export type MobileSlot = z.infer<typeof slotSchema>;

export type FrameworkConfig = {
  webBaseUrl?: string;
  webExpectedTitle: string;
  webUserEmail?: string;
  webUserPassword?: string;
  apiBaseUrl?: string;
  apiToken?: string;
  apiSmokePath?: string;
  mobileSlots: MobileSlot[];
  mobileSlotOffset: number;
  mobileNewCommandTimeoutSec: number;
  mobileKeepaliveIntervalSec: number;
  testRetries: number;
  testWorkers: number;
  allureResultsDir: string;
  testRunId: string;
};

/**
 * Разбирает список мобильных устройств и проверяет уникальность устройств, портов и каталогов сборки.
 * @param raw — JSON из MOBILE_SLOTS_JSON.
 * @returns Проверенные слоты Appium.
 */
function parseSlots(raw: string): MobileSlot[] {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch (cause) {
    throw new Error('MOBILE_SLOTS_JSON must be valid JSON', { cause });
  }
  const slots = z.array(slotSchema).parse(decoded);
  const ids = new Set<string>();
  const endpoints = new Set<string>();
  const androidPorts = new Set<string>();
  const iosPorts = new Set<string>();
  const iosBuildPaths = new Set<string>();
  for (const slot of slots) {
    if (ids.has(slot.id)) throw new Error(`Duplicate mobile slot id: ${slot.id}`);
    ids.add(slot.id);
    if (slot.provider === 'local' && !slot.udid) {
      throw new Error(`Local mobile slot ${slot.id} requires udid`);
    }
    if (slot.udid) {
      const endpoint = `${slot.appiumUrl}|${slot.udid}`;
      if (endpoints.has(endpoint)) {
        throw new Error(`The same Appium device is assigned twice: ${slot.udid}`);
      }
      endpoints.add(endpoint);
    }
    if (slot.platform === 'Android' && slot.wdaLocalPort !== undefined) {
      throw new Error(`Android slot ${slot.id} cannot set wdaLocalPort`);
    }
    if (slot.platform === 'iOS' && slot.systemPort !== undefined) {
      throw new Error(`iOS slot ${slot.id} cannot set systemPort`);
    }
    if (slot.provider === 'local' && slot.platform === 'Android' && slot.systemPort !== undefined) {
      const key = `${slot.appiumUrl}|${slot.systemPort}`;
      if (androidPorts.has(key))
        throw new Error(`Duplicate Android systemPort: ${slot.systemPort}`);
      androidPorts.add(key);
    }
    if (slot.provider === 'local' && slot.platform === 'iOS' && slot.wdaLocalPort !== undefined) {
      const key = `${slot.appiumUrl}|${slot.wdaLocalPort}`;
      if (iosPorts.has(key)) throw new Error(`Duplicate iOS wdaLocalPort: ${slot.wdaLocalPort}`);
      iosPorts.add(key);
    }
    if (slot.provider === 'local' && slot.platform === 'iOS' && slot.derivedDataPath) {
      const key = `${slot.appiumUrl}|${slot.derivedDataPath}`;
      if (iosBuildPaths.has(key))
        throw new Error(`Duplicate iOS derivedDataPath: ${slot.derivedDataPath}`);
      iosBuildPaths.add(key);
    }
  }
  for (const platform of ['Android', 'iOS'] as const) {
    const groups = new Map<string, MobileSlot[]>();
    for (const slot of slots.filter(
      (candidate) => candidate.provider === 'local' && candidate.platform === platform,
    )) {
      groups.set(slot.appiumUrl, [...(groups.get(slot.appiumUrl) ?? []), slot]);
    }
    for (const [appiumUrl, group] of groups) {
      if (group.length < 2) continue;
      const required = platform === 'Android' ? 'systemPort' : 'wdaLocalPort and derivedDataPath';
      if (
        group.some((slot) =>
          platform === 'Android'
            ? slot.systemPort === undefined
            : !slot.wdaLocalPort || !slot.derivedDataPath,
        )
      ) {
        throw new Error(`${platform} slots sharing ${appiumUrl} need unique ${required}`);
      }
    }
  }
  return slots;
}

/**
 * Читает настройки окружения и проверяет согласованность тайм-аутов мобильной сессии.
 * @param env — Переменные окружения; по умолчанию process.env.
 * @returns Общая конфигурация запуска.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): FrameworkConfig {
  const values = envSchema.parse(env);
  if (values.MOBILE_KEEPALIVE_INTERVAL_SEC >= values.MOBILE_NEW_COMMAND_TIMEOUT_SEC) {
    throw new Error('MOBILE_KEEPALIVE_INTERVAL_SEC must be below MOBILE_NEW_COMMAND_TIMEOUT_SEC');
  }
  return {
    webBaseUrl: values.WEB_BASE_URL,
    webExpectedTitle: values.WEB_EXPECTED_TITLE,
    webUserEmail: values.WEB_USER_EMAIL,
    webUserPassword: values.WEB_USER_PASSWORD,
    apiBaseUrl: values.API_BASE_URL,
    apiToken: values.API_TOKEN,
    apiSmokePath: values.API_SMOKE_PATH,
    mobileSlots: parseSlots(values.MOBILE_SLOTS_JSON),
    mobileSlotOffset: values.MOBILE_SLOT_OFFSET,
    mobileNewCommandTimeoutSec: values.MOBILE_NEW_COMMAND_TIMEOUT_SEC,
    mobileKeepaliveIntervalSec: values.MOBILE_KEEPALIVE_INTERVAL_SEC,
    testRetries: values.TEST_RETRIES,
    testWorkers: values.TEST_WORKERS,
    allureResultsDir: values.ALLURE_RESULTS_DIR,
    testRunId: values.TEST_RUN_ID ?? env.CI_PIPELINE_ID ?? 'local',
  };
}

/**
 * Проверяет наличие адресов стенда и свободных устройств для выбранного проекта; при нехватке настроек выбрасывает ошибку.
 * @param config — Проверенная конфигурация запуска.
 * @param project — Имя запускаемого проекта; при отсутствии проверка не выполняется.
 */
export function validateLiveProject(config: FrameworkConfig, project?: string): void {
  if (!project) return;
  const needsWeb = project === 'web' || project === 'api' || project === 'umbrella';
  const needsApi = project === 'umbrella';
  const needsMobile = project === 'mobile' || project === 'umbrella';
  if (needsWeb && !config.webBaseUrl) throw new Error(`${project} requires WEB_BASE_URL`);
  if (needsApi && (!config.apiBaseUrl || !config.apiSmokePath)) {
    throw new Error(`${project} requires API_BASE_URL and API_SMOKE_PATH`);
  }
  if (needsMobile && config.mobileSlots.length === 0) {
    throw new Error(`${project} requires MOBILE_SLOTS_JSON`);
  }
  if (needsMobile && config.testWorkers > config.mobileSlots.length - config.mobileSlotOffset) {
    throw new Error(`${project} has more workers than available mobile slots`);
  }
}
