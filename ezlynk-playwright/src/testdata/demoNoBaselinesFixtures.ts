import { DemoNoBaselinesPage, type VehicleValues } from '../pages/DemoNoBaselinesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_NO_BASELINES as data } from './demoNoBaselines.js';

/** Подготовленные вкладки кейса AA-900454-001. */
type DemoNoBaselinesTabs = {
  /** Первая вкладка техника A: корневая папка Cal ID на вкладке PUBLIC. */
  publicPage: DemoNoBaselinesPage;
  /** Вторая вкладка техника A: тестовая подпапка Cal ID на вкладке DRAFT. */
  draftPage: DemoNoBaselinesPage;
  /** Значения полей шага 1 из GET /api/calIds/{calId}. */
  vehicle: VehicleValues;
  /** Id тестовой подпапки DRAFT. */
  folderId: number;
};

/**
 * Фикстура кейса AA-900454-001: техник A входит, проверяется отсутствие baseline-профилей Cal ID,
 * во второй вкладке того же контекста создаётся и открывается подпапка DRAFT, первая вкладка
 * открывает корень PUBLIC; после теста (Cleanup) визарды закрываются, а подпапка удаляется даже при ошибке.
 */
export const test = defineTest.extend<{ demoNoBaselinesTabs: DemoNoBaselinesTabs }>({
  /**
   * Готовит две вкладки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста (первая вкладка).
   * @param use — Выполняет тест с подготовленными вкладками.
   * @param testInfo — Данные теста для увеличения таймаута на подготовку.
   */
  demoNoBaselinesTabs: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const publicPage = new DemoNoBaselinesPage(page);
    let draftPage: DemoNoBaselinesPage | undefined;
    let prepareError: unknown;
    try {
      await publicPage.logIn();
      await publicPage.ensureNoBaselines();
      const vehicle = await publicPage.readVehicleValues();
      draftPage = new DemoNoBaselinesPage(await page.context().newPage());
      const folderId = await draftPage.prepareDraftFolder();
      await publicPage.openPublicRoot();
      await use({ publicPage, draftPage, vehicle, folderId });
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publicPage.closeWizard(),
        async () => draftPage?.closeWizard(),
        () => (draftPage ?? publicPage).deleteCaseFolders(),
        async () => draftPage?.page.close(),
      ]);
    }
  },
});
