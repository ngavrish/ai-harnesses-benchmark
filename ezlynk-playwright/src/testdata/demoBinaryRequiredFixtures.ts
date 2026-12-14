import { DemoBaselineAdminPage } from '../pages/DemoBaselineAdminPage.js';
import { DemoBinaryRequiredPage, type CalIdRow } from '../pages/DemoBinaryRequiredPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_BINARY_REQUIRED as data } from './demoBinaryRequired.js';

/** Подготовленные сессии кейса AA-900453-001. */
type DemoBinaryRequiredSessions = {
  /** Первая сессия техника A: таблица Cal ID на вкладке PUBLIC. */
  publicPage: DemoBinaryRequiredPage;
  /** Вторая сессия техника A: таблица Cal ID на вкладке DRAFT. */
  draftPage: DemoBinaryRequiredPage;
  /** Столбцы "Cal ID" и "Applicable Vehicles" строки Cal ID, записанные на вкладке PUBLIC. */
  recorded: CalIdRow;
  /** Даты прогона (MM/DD/YYYY), прочитанные до и после создания baseline-профилей. */
  runDates: string[];
};

/**
 * Фикстура кейса AA-900453-001: администратор создаёт baseline-профили A и B, техник A входит
 * в двух независимых контекстах на вкладках PUBLIC и DRAFT; после теста (Cleanup) визарды
 * закрываются, а профили A и B удаляются даже при ошибке.
 */
export const test = defineTest.extend<{
  demoBinaryRequiredSessions: DemoBinaryRequiredSessions;
}>({
  /**
   * Готовит профили и сессии кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Страница администратора и браузер для контекстов техника.
   * @param use — Выполняет тест с подготовленными сессиями.
   * @param testInfo — Данные теста для увеличения таймаута на подготовку.
   */
  demoBinaryRequiredSessions: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const admin = new DemoBaselineAdminPage(page, browser);
    const publicContext = await browser.newContext();
    const draftContext = await browser.newContext();
    const publicPage = new DemoBinaryRequiredPage(await publicContext.newPage());
    const draftPage = new DemoBinaryRequiredPage(await draftContext.newPage());
    let prepareError: unknown;
    try {
      const dateBefore = await publicPage.readRunDate();
      await admin.prepareCase();
      const dateAfter = await publicPage.readRunDate();
      await publicPage.prepareSession('public');
      await draftPage.prepareSession('draft');
      const recorded = await publicPage.readCalIdRow();
      await use({ publicPage, draftPage, recorded, runDates: [dateBefore, dateAfter] });
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publicPage.closeWizard(),
        () => draftPage.closeWizard(),
        () => publicContext.close(),
        () => draftContext.close(),
        () => admin.deleteCaseBaselines(),
      ]);
    }
  },
});
