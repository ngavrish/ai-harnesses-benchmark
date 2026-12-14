import { CopyChainMapEditsPage } from '../pages/CopyChainMapEditsPage.js';
import { CopyChainMapEditsRecipient } from '../pages/CopyChainMapEditsRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_CHAIN_MAP_EDITS as data } from './ecuProfileCopyChainMapEdits.js';

/**
 * Фикстуры кейса AA-900763-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * с собственным профилем 1 и стартовой страницей "ECU Profiles".
 * Cleanup: profile1_copy техника B удаляется, "Delete shares" в записи техника B, профиль 1 прогона
 * удаляется. Шаг Cleanup кейса "верните исходные значения мап 1 и 2" выполняется удалением профиля 1
 * прогона: правки шага 1 вносятся только в него, общий "AAT-REAL ECMTCM 1" не меняется.
 */
export const test = defineTest.extend<{
  copyChainMapEditsRecipient: CopyChainMapEditsRecipient;
  copyChainMapEditsPage: CopyChainMapEditsPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  copyChainMapEditsRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new CopyChainMapEditsRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanUpCopy(), () => recipient.cleanCase()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса даже при ошибке теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест после Preconditions.
   * @param testInfo — Данные теста: номер повтора.
   */
  copyChainMapEditsPage: async ({ page, copyChainMapEditsRecipient }, use, testInfo) => {
    const copyChainMapEditsPage = new CopyChainMapEditsPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await copyChainMapEditsPage.prepareCopyChainCase(copyChainMapEditsRecipient.email);
      await use(copyChainMapEditsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => copyChainMapEditsRecipient.cleanUpCopy(),
        () => copyChainMapEditsPage.cleanUpCase(),
      ]);
    }
  },
});
