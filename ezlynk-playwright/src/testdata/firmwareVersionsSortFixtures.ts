import { FirmwareVersionsSortPage } from '../pages/FirmwareVersionsSortPage.js';
import { test as defineTest } from '../uiFixtures.w6.js';
import { FIRMWARE_VERSIONS_SORT as data } from './firmwareVersionsSort.js';

/**
 * Фикстура кейса AA-901159-001: до теста (Preconditions) входит администратором в раздел
 * "Firmware Versions" и фиксирует исходную сортировку; после теста (Cleanup) возвращает её.
 */
export const test = defineTest.extend<{ firmwareVersionsSortPage: FirmwareVersionsSortPage }>({
  /**
   * Готовит раздел "Firmware Versions" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  firmwareVersionsSortPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sortPage = new FirmwareVersionsSortPage(page);
    try {
      await sortPage.prepareCase();
      await use(sortPage);
    } finally {
      await sortPage.restoreSort();
    }
  },
});
