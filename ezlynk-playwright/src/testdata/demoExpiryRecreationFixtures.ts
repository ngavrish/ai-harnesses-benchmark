import type { BrowserContext } from '@playwright/test';
import { DemoExpiryRecreationPage } from '../pages/DemoExpiryRecreationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_EXPIRY_RECREATION as data } from './demoExpiryRecreation.js';

/** Подготовленные сеансы кейса AA-900461-001. */
type DemoExpirySessions = {
  /** Сессия техника A: корневая папка тестового Cal ID. */
  techA: DemoExpiryRecreationPage;
  /** Сессия техника B: корневая папка тестового Cal ID. */
  techB: DemoExpiryRecreationPage;
  /** Сохранённый адрес ECU Editor demo-профиля из baseline-профиля A и конфигурации A. */
  savedUrl: string;
  /** ID demo-профиля, созданного в Preconditions. */
  deletedDemoId: number;
  /** Время создания demo-профиля (Date.now) — начало отсчёта 48 часов. */
  createdAt: number;
};

/**
 * Фикстура кейса AA-900461-001: техник A создаёт demo-профиль из baseline-профиля A и
 * конфигурации A, сохраняет адрес ECU Editor, ID и время создания и возвращается в корневую
 * папку Cal ID; техник B в отдельном браузерном контексте открывает корневую папку Cal ID.
 * Cleanup закрывает ECU Editor в обеих сессиях даже при ошибке; demo-профили стенд удаляет сам.
 */
export const test = defineTest.extend<{ demoExpirySessions: DemoExpirySessions }>({
  /**
   * Готовит два сеанса кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures Браузерная страница теста (сессия техника A) и браузер для сессии техника B.
   * @param use Выполняет тест с подготовленными сеансами.
   * @param testInfo Данные теста для таймаута с ожиданием 48 часов.
   */
  demoExpirySessions: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const techA = new DemoExpiryRecreationPage(page, 'TECH_A');
    const contexts: BrowserContext[] = [];
    const sessions = [techA];
    let prepareError: unknown;
    try {
      const techBContext = await browser.newContext();
      contexts.push(techBContext);
      const techB = new DemoExpiryRecreationPage(await techBContext.newPage(), 'TECH_B');
      sessions.push(techB);
      await techA.prepareSession();
      const savedUrl = await techA.createInitialDemo();
      const createdAt = Date.now();
      const deletedDemoId = techA.readDemoProfileId();
      // Подготовка: API состояния demo-профиля работает — иначе ожидание 48 часов бессмысленно.
      const initialState = await techA.readDemoState(deletedDemoId);
      if (initialState !== 'exists') {
        throw new Error(
          `Нет данных кейса ${data.caseId}: demo-профиль ${deletedDemoId} по API — ${initialState}`,
        );
      }
      await techA.openCalIdRoot();
      await techB.prepareSession();
      await use({ techA, techB, savedUrl, deletedDemoId, createdAt });
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => DemoExpiryRecreationPage.closeAllEditors(sessions),
        ...contexts.map((context) => () => context.close()),
      ]);
    }
  },
});
