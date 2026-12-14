import { EcuProfileReplacePickerPage } from '../pages/EcuProfileReplacePickerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE } from './ecuProfileReplace.js';
import { ECU_PROFILE_REPLACE_PICKER } from './ecuProfileReplacePicker.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900510-001: вход техником A, свежий второй public-профиль, три подходящих
 * профиля и профиль с release notes, INFO первого профиля до теста; закрытие визарда и удаление после.
 */
export const test = defineTest.extend<{ pickerPage: EcuProfileReplacePickerPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше минуты.
   */
  pickerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE.testTimeoutMs);
    ECU_PROFILE_REPLACE_PICKER.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const pickerPage = new EcuProfileReplacePickerPage(page);
    let prepareError: unknown;
    try {
      await pickerPage.preparePickerCase();
      await use(pickerPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => pickerPage.cleanUpPickerCase(),
      ]);
    }
  },
});
