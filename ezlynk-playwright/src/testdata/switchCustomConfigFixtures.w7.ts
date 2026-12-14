import { SwitchCustomConfigPage } from '../pages/SwitchCustomConfigPage.w7.js';
import { SwitchCustomConfigRecipient } from '../pages/SwitchCustomConfigRecipient.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { SWITCH_CUSTOM_CONFIG as data } from './switchCustomConfig.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900496-001: техник B в отдельной сессии браузера и вкладка
 * "BINARIES & CONFIGURATIONS" исходного профиля техника A с подготовленными Custom-конфигурациями,
 * копией и шарой. Cleanup: закрыть ECU Editor, вернуть исходные конфигурации, удалить данные кейса.
 */
export const test = defineTest.extend<{
  switchConfigRecipient: SwitchCustomConfigRecipient;
  switchConfigPage: SwitchCustomConfigPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  switchConfigRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    try {
      const recipient = new SwitchCustomConfigRecipient(await context.newPage());
      await recipient.logIn();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и техника B, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест со стартовой вкладкой исходного профиля.
   * @param testInfo — Данные теста: номер повтора в именах данных кейса.
   */
  switchConfigPage: async ({ page, switchConfigRecipient }, use, testInfo) => {
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const switchConfigPage = new SwitchCustomConfigPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await switchConfigPage.prepareSourceWithCopyAndShare();
      await switchConfigRecipient.resolveSharedProfile();
      await switchConfigPage.rememberShareBefore(
        await switchConfigRecipient.snapshotSharedFilesTab(),
      );
      await switchConfigPage.openStartPage();
      await use(switchConfigPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => switchConfigPage.cleanUpSwitchCase(),
      ]);
    }
  },
});
