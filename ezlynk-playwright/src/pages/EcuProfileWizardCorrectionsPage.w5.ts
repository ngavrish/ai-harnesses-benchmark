import { join } from 'node:path';
import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { WIZARD_CORRECTIONS_REMOVED_CAL_ID as data } from '../testdata/wizardCorrectionsRemovedCalId.w5.js';
import { EcuProfileFilesCorrectionsPage } from './EcuProfileFilesCorrectionsPage.w5.js';
import { FileCorrectionsAdminSession } from './FileCorrectionsAdminSession.w5.js';

type WizardCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/wizardCorrectionsRemovedCalIdFixtures.w5.js').test>[2]
>[0];

/**
 * Кейс AA-901228-001: администратор в отдельной сессии убирает Cal ID F_SUPERDUTY_1112_67LCA из блока
 * "PERFORM FILE CORRECTIONS PARAMETER", техник A в визарде "Create ECU Profile" на шаге
 * "3. Upload binary files" загружает F1112C67E.bin и видит переключатель "Perform file corrections".
 */
export class EcuProfileWizardCorrectionsPage extends EcuProfileFilesCorrectionsPage {
  /** Отдельная сессия администратора AA. */
  admin?: FileCorrectionsAdminSession;

  /** Вход техника выполнен: без него закрывать визард не нужно. */
  private loggedIn = false;

  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create ECU Profile" открытого дропдауна "+ New".
   * @returns Локатор опции.
   */
  get createProfileOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.newButtonOption });
  }

  /**
   * Находит вопрос "Is this file OEM?" блока "ECM BINARY FILE".
   * @returns Локатор текста вопроса.
   */
  get oemQuestion(): Locator {
    return this.ecmUploadBlock.getByText(data.oemQuestion);
  }

  /**
   * Находит строку "Perform file corrections" блока "ECM BINARY FILE".
   * @returns Локатор строки с подписью и переключателем.
   */
  get correctionsItem(): Locator {
    return this.ecmUploadBlock.locator('.correction__item');
  }

  /**
   * Находит переключатель "Perform file corrections" блока "ECM BINARY FILE".
   * @returns Локатор компонента переключателя.
   */
  get correctionsToggle(): Locator {
    return this.correctionsItem.locator(
      'app-round-switch[formcontrolname="performFileCorrections"]',
    );
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Выполняет Preconditions: администратор убирает Cal ID из конфигурации блока, техник A входит
   * в своей сессии и скачивает binary-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS"
   * профиля "AAT-REAL ECMTCM 1" (строка профиля ищется прокруткой списка PUBLIC).
   * @param outputDir Каталог результатов теста для исходного файла конфигурации.
   */
  async prepareWizardCorrectionsCase(outputDir: string): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Браузер теста недоступен для сессии администратора');
    this.admin = new FileCorrectionsAdminSession(browser);
    await this.admin.prepareRemovedCalId(join(outputDir, 'file-corrections-original.xml'));
    await this.logIn();
    this.loggedIn = true;
    await this.saveCaseEcmFile();
  }

  /**
   * Шаг 1: в папке Cal ID (PUBLIC) "+ New" → "Create ECU Profile", "Next", имя профиля, "Next".
   */
  async openUploadStep(): Promise<void> {
    await this.openRoute(data.routes.publicFolder);
    await this.waitFor(this.newButton);
    await this.trackMapConfigs();
    await this.click(this.newButton);
    await this.click(this.createProfileOption);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
  }

  /**
   * Читает вертикальные границы элемента на странице.
   * @param locator Локатор элемента.
   * @returns Верхняя и нижняя граница элемента.
   */
  readVerticalBounds(locator: Locator): Promise<{ top: number; bottom: number }> {
    return test.step(`Прочитать положение элемента [локатор=${locator}]`, async () => {
      const box = await locator.boundingBox();
      if (!box) throw new Error(`Элемент не отображается: ${locator}`);
      return { top: box.y, bottom: box.y + box.height };
    });
  }

  /**
   * Закрывает визард крестиком без сохранения профиля, если он открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Cleanup: закрывает визард без сохранения, возвращает исходный файл конфигурации блока,
   * удаляет скачанные файлы и закрывает сессию администратора.
   */
  async cleanUpWizardCorrectionsCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeWizardIfOpen(),
      async () => this.admin?.restoreAndClose(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-901228-001: на шаге "3. Upload binary files" после загрузки F1112C67E.bin под вопросом
   * "Is this file OEM?" отображается переключатель "Perform file corrections".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCorrectionsSwitchShown({
    wizardCorrectionsPage: page,
    expectedResult,
  }: WizardCorrectionsFixtures): Promise<void> {
    const { expected } = data;
    const admin = page.admin;
    if (!admin) throw new Error('Сессия администратора не открыта');
    // Условие шагов: Cal ID нет в активной конфигурации блока.
    await admin.checkCalIdAbsent();

    // Шаг 1: "+ New" → "Create ECU Profile" → "Next" → имя → "Next".
    await page.openUploadStep();

    // Шаг 2: загрузка F1112C67E.bin.
    await page.selectEcmFile();

    // 2.1: под вопросом "Is this file OEM?" — переключатель "Perform file corrections".
    await page.checkVisibility(page.oemQuestion, expected.correctionsSwitch);
    await page.checkText(
      page.correctionsItem.locator('.correction__text'),
      data.correctionsLabel,
      expected.correctionsSwitch,
    );
    await page.checkVisibility(page.correctionsToggle, expected.correctionsSwitch);
    const question = await page.readVerticalBounds(page.oemQuestion);
    const item = await page.readVerticalBounds(page.correctionsItem);
    await page.checkMinimum(
      item.top,
      question.bottom,
      'верх строки "Perform file corrections" не выше низа вопроса "Is this file OEM?"',
      expectedResult,
    );
  }
}
