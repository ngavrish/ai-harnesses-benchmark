import { EcuProfileOemSharePage } from '../pages/EcuProfileOemSharePage.js';
import { OemShareRecipientTechnician } from '../pages/OemShareRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OEM_SHARE as data } from './ecuProfileOemShare.js';

/**
 * Фикстуры кейса AA-900491-001: техник B в отдельной сессии браузера и вкладка INFO public OEM-профиля техника A
 * "AA-900491 OEM" с меткой прогона. Cleanup: "Unshare" технику B, удаление писем прогона, профиля и файла.
 */
export const test = defineTest.extend<{
  oemShareRecipient: OemShareRecipientTechnician;
  oemSharePage: EcuProfileOemSharePage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с сессией техника B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  oemShareRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new OemShareRecipientTechnician(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовой вкладкой INFO OEM-профиля.
   * @param testInfo — Данные теста: номер повтора.
   */
  oemSharePage: async ({ page, oemShareRecipient }, use, testInfo) => {
    void oemShareRecipient;
    const oemSharePage = new EcuProfileOemSharePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await oemSharePage.prepareOemShareCase();
      await use(oemSharePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => oemSharePage.cleanUpOemShareCase(),
      ]);
    }
  },
});
