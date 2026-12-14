import { loadMobileUiConfig } from '../config/mobile.js';
import { remote } from 'webdriverio';
import type { MobileSlot } from '../config.js';

export type MobileDriver = Awaited<ReturnType<typeof remote>>;

/**
 * Собирает возможности Appium для выбранного Android- или iOS-устройства.
 * @param slot - Конфигурация выделенного мобильного устройства.
 * @param newCommandTimeoutSec - Время ожидания следующей команды Appium в секундах.
 * @returns Набор возможностей для создания мобильной сессии.
 */
export function buildCapabilities(
  slot: MobileSlot,
  newCommandTimeoutSec: number,
): Record<string, unknown> {
  const capabilities: Record<string, unknown> = {
    'appium:noReset': false,
    ...slot.extraCapabilities,
    platformName: slot.platform,
    'appium:automationName': slot.platform === 'iOS' ? 'XCUITest' : 'UiAutomator2',
    'appium:deviceName': slot.deviceName,
    'appium:app': slot.app,
    'appium:newCommandTimeout': newCommandTimeoutSec,
  };
  if (slot.udid) capabilities['appium:udid'] = slot.udid;
  if (slot.platformVersion) capabilities['appium:platformVersion'] = slot.platformVersion;
  if (slot.platform === 'Android' && slot.systemPort)
    capabilities['appium:systemPort'] = slot.systemPort;
  if (slot.platform === 'iOS' && slot.wdaLocalPort)
    capabilities['appium:wdaLocalPort'] = slot.wdaLocalPort;
  if (slot.platform === 'iOS' && slot.derivedDataPath) {
    capabilities['appium:derivedDataPath'] = slot.derivedDataPath;
  }
  return capabilities;
}

export class MobileSession {
  private closed = false;

  /**
   * Сохраняет устройство и созданный для него драйвер Appium.
   * @param slot - Конфигурация мобильного устройства.
   * @param driver - Подключённый драйвер WebdriverIO.
   */
  constructor(
    readonly slot: MobileSlot,
    readonly driver: MobileDriver,
  ) {}

  /**
   * Возвращает идентификатор текущей сессии Appium.
   * @returns Идентификатор сессии драйвера.
   */
  get id(): string {
    return this.driver.sessionId;
  }

  /**
   * Удаляет мобильную сессию, пропуская повторное закрытие.
   * @returns Завершение закрытия сессии.
   */
  async close(): Promise<void> {
    if (this.closed) return;
    await this.driver.deleteSession();
    this.closed = true;
  }
}

/**
 * Подключается к Appium и создаёт сессию для выделенного устройства.
 * @param slot - Конфигурация устройства и адрес сервера Appium.
 * @param newCommandTimeoutSec - Время ожидания следующей команды в секундах.
 * @returns Созданную мобильную сессию с драйвером и конфигурацией устройства.
 */
export async function startMobileSession(
  slot: MobileSlot,
  newCommandTimeoutSec: number,
): Promise<MobileSession> {
  const endpoint = new URL(slot.appiumUrl);
  const driver = await remote({
    protocol: endpoint.protocol.slice(0, -1) as 'http' | 'https',
    hostname: endpoint.hostname,
    port: Number(endpoint.port) || (endpoint.protocol === 'https:' ? 443 : 80),
    path: endpoint.pathname || '/',
    logLevel: 'error',
    connectionRetryTimeout: loadMobileUiConfig().connectionTimeoutMs,
    capabilities: buildCapabilities(slot, newCommandTimeoutSec),
  });
  return new MobileSession(slot, driver);
}
