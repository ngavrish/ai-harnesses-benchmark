import { EcuProfileReplaceConfigAccessPage } from '../pages/EcuProfileReplaceConfigAccessPage.js';
import { ReplaceConfigAccessRecipient } from '../pages/ReplaceConfigAccessRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_CONFIG_ACCESS as data } from './ecuProfileReplaceConfigAccess.js';

/**
 * Фикстуры кейса AA-900539-001: техник B, авторизованный в отдельной сессии браузера, и визард замены
 * расшаренного технику B (тир "Tier #3") исходного профиля техника A на шаге "3. Select configuration".
 * Cleanup: ECU Editor техника B закрывается; "Unshare" технику B, удаление профилей, конфигураций и
 * скачанных файлов кейса.
 */
export const test = defineTest.extend<{
  replaceConfigAccessRecipient: ReplaceConfigAccessRecipient;
  replaceConfigAccessPage: EcuProfileReplaceConfigAccessPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера; после теста закрывает ECU Editor и контекст.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  replaceConfigAccessRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ReplaceConfigAccessRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeConfigCaseEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A и техника B, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест с визардом замены на шаге "3. Select configuration".
   * @param testInfo — Данные теста: номер повтора входит в имена профиля и конфигураций.
   */
  replaceConfigAccessPage: async ({ page, replaceConfigAccessRecipient }, use, testInfo) => {
    data.repeat.index = testInfo.repeatEachIndex;
    const replaceConfigAccessPage = new EcuProfileReplaceConfigAccessPage(
      page,
      testInfo.repeatEachIndex,
    );
    let failure: unknown;
    try {
      await replaceConfigAccessPage.prepareConfigAccessCase();
      await replaceConfigAccessRecipient.waitForSharedProfile(data.sourceName);
      await replaceConfigAccessPage.openConfigStep();
      await use(replaceConfigAccessPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => replaceConfigAccessRecipient.closeConfigCaseEditor(),
        () => replaceConfigAccessPage.cleanUpConfigAccessCase(),
      ]);
    }
  },
});
