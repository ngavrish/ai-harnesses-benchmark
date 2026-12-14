import { createHash } from 'node:crypto';
import {
  SupportFirmwareCommentsPage,
  type FirmwareRecord,
} from '../pages/SupportFirmwareCommentsPage.w4.js';
import { test as defineTest } from '../uiFixtures.w4.js';
import { SUPPORT_FIRMWARE_COMMENTS as data } from './supportFirmwareComments.w4.js';

/**
 * Выбирает тестовую прошивку варианта харнеса: параллельные варианты меняют разные прошивки.
 * @param records Кандидаты — самые старые прошивки вкладки.
 * @returns Тестовая прошивка.
 */
function selectVariantFirmware(records: FirmwareRecord[]): FirmwareRecord {
  const candidates = records.filter((record) => (record.privateComments ?? '').length <= 1000);
  const hash = createHash('sha256').update(data.variant).digest().readUInt32BE(0);
  const firmware = candidates[hash % Math.max(candidates.length, 1)];
  if (!firmware) throw new Error('На вкладке нет прошивок для кейса');
  return firmware;
}

/**
 * Фикстуры кейса AA-901372-001.
 * Preconditions: вход эмплои администратора (SUPPORT_*), стартовая страница "Firmware Versions",
 * выбрана тестовая прошивка и зафиксировано исходное значение PRIVATE COMMENTS; администратор
 * (ADMIN_*) входит во втором браузерном контексте для сравнения.
 * Cleanup: исходное значение PRIVATE COMMENTS вводится и сохраняется в finally, контекст администратора закрывается.
 */
export const test = defineTest.extend<{
  supportFirmwarePage: SupportFirmwareCommentsPage;
  testFirmware: FirmwareRecord;
  adminFirmwarePage: SupportFirmwareCommentsPage;
}>({
  /**
   * Входит эмплои администратора; после теста возвращает исходный комментарий.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  supportFirmwarePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const support = new SupportFirmwareCommentsPage(page, data.accounts.support.emailEnv);
    await support.submitLogin(data.accounts.support);
    await use(support);
  },
  /**
   * Фиксирует тестовую прошивку и её исходный комментарий; Cleanup восстанавливает значение.
   * Кандидатов читает эмплои в отдельном контексте: сортировка списка запоминается в браузере
   * и не должна менять отображение сравниваемой страницы.
   * @param fixtures — Браузер, страница теста (для размера окна) и страница эмплои администратора.
   * @param use — Выполняет тест с тестовой прошивкой.
   */
  testFirmware: async ({ browser, page, supportFirmwarePage }, use) => {
    const context = await browser.newContext({ viewport: page.viewportSize() });
    let candidates: FirmwareRecord[];
    try {
      const reader = new SupportFirmwareCommentsPage(
        await context.newPage(),
        data.accounts.support.emailEnv,
      );
      await reader.submitLogin(data.accounts.support);
      candidates = await reader.readCandidateFirmware();
    } finally {
      await context.close();
    }
    const firmware = selectVariantFirmware(candidates);
    try {
      await use(firmware);
    } finally {
      await supportFirmwarePage.restorePrivateComments(firmware);
    }
  },
  /**
   * Входит администратором во втором браузерном контексте.
   * @param fixtures — Браузер и страница теста (для размера окна).
   * @param use — Выполняет тест со страницей администратора.
   */
  adminFirmwarePage: async ({ browser, page }, use) => {
    const context = await browser.newContext({ viewport: page.viewportSize() });
    try {
      const admin = new SupportFirmwareCommentsPage(
        await context.newPage(),
        data.accounts.admin.emailEnv,
      );
      await admin.submitLogin(data.accounts.admin);
      await use(admin);
    } finally {
      await context.close();
    }
  },
});
