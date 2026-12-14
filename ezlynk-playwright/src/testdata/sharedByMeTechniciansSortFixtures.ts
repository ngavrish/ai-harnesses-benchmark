import { SharedByMeTechniciansSortPage } from '../pages/SharedByMeTechniciansSortPage.js';
import { SharedByMeTechniciansSortRecipient } from '../pages/SharedByMeTechniciansSortRecipient.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_BY_ME_TECHNICIANS_SORT as data } from './sharedByMeTechniciansSort.js';

/**
 * Фикстуры кейса AA-900836-001: техник C, подготовленный в отдельной сессии браузера, и стартовая
 * страница "Sharing To Techs" техника A с шарой технику C. Cleanup: вернуть исходную сортировку списка
 * и удалить шары техника A технику C ("Delete shares").
 */
export const test = defineTest.extend<{
  sharedByMeTechniciansSortRecipient: SharedByMeTechniciansSortRecipient;
  sharedByMeTechniciansSortPage: SharedByMeTechniciansSortPage;
}>({
  /**
   * Готовит техника C в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником C.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedByMeTechniciansSortRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedByMeTechniciansSortRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanCase()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса после теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник C.
   * @param use — Выполняет тест со стартовой страницей "Sharing To Techs".
   * @param testInfo — Данные теста: номер повтора.
   */
  sharedByMeTechniciansSortPage: async (
    { page, sharedByMeTechniciansSortRecipient },
    use,
    testInfo,
  ) => {
    const sortPage = new SharedByMeTechniciansSortPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await sortPage.prepareTechniciansList(sharedByMeTechniciansSortRecipient.email);
      await use(sortPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sortPage.restoreSort(),
        () => sortPage.cleanUpShares(),
      ]);
    }
  },
});
