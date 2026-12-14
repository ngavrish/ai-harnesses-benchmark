import { BASELINE_PROFILE_CREATION as creation } from '../testdata/baselineProfileCreation.w5-1.js';
import { DEMO_BINARY_REQUIRED as data } from '../testdata/demoBinaryRequired.w5.js';
import { BaselineProfileCreationPage } from './BaselineProfileCreationPage.w5-1.js';

type BinaryKind = keyof typeof creation.binaries;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Страница Cal ID администратора: создание и удаление baseline-профилей A и B кейса AA-900453-001.
 */
export class DemoBaselineAdminPage extends BaselineProfileCreationPage {
  /**
   * Создаёт baseline-профиль мастером "Add Baseline profile" на странице Cal ID.
   * @param name Имя профиля.
   * @param kinds Загружаемые калибровочные файлы.
   * @param description Публичное описание; без него шаг 4 остаётся пустым.
   */
  async createBaseline(name: string, kinds: BinaryKind[], description?: string): Promise<void> {
    await this.openCalIdPage();
    await this.click(this.addBaselineButton);
    await this.checkText(this.wizardStepTitle, creation.stepTitles.name);
    await this.fill(this.nameInput, name);
    const nameValidated = this.waitForResponse(
      this.page,
      (response) => new URL(response.url()).pathname === creation.api.validateName && response.ok(),
    );
    await this.clickWizardButton('Next', creation.stepTitles.upload);
    await nameValidated;
    for (const kind of kinds) await this.selectBinary(kind);
    await this.clickWizardButton('Next', creation.stepTitles.access);
    await this.clickWizardButton('Next', creation.stepTitles.description);
    if (description) await this.fill(this.wizardStep.locator('textarea'), description);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === creation.api.create &&
        response.ok(),
    );
    await this.click(this.getWizardButton('Submit'));
    await created;
    await this.checkElementCount(this.wizardStep, 0);
    await this.checkElementCount(
      this.profileTitles.filter({ hasText: buildExactPattern(name) }),
      1,
    );
  }

  /**
   * Удаляет все baseline-профили с именами A и B кейса; повторяет при сбое стенда и проверяет, что их нет.
   */
  async deleteCaseBaselines(): Promise<void> {
    const names = [data.baselineA, data.baselineB];
    for (let attempt = 1; attempt <= creation.attempts; attempt++) {
      const leftovers = (await this.openCalIdPage()).filter((record) =>
        names.includes(record.name),
      );
      if (!leftovers.length) break;
      try {
        for (const record of leftovers) await this.deleteProfile(record);
      } catch (error) {
        if (attempt === creation.attempts) throw error;
      }
    }
    const records = await this.openCalIdPage();
    await this.checkDeepEqual(
      records.filter((record) => names.includes(record.name)).map((record) => record.name),
      [],
      `Профили "${names.join('", "')}" удалены`,
    );
  }

  /**
   * Выполняет Preconditions администратора: вход, файлы техника A, удаление остатков,
   * профиль A (ECM + TCM, описание) и профиль B (только ECM, без описания).
   */
  async prepareCase(): Promise<void> {
    // Сначала вход администратором: если скачивание упадёт, Cleanup всё равно сможет войти на страницу.
    await this.logIn();
    await this.saveSourceBinaries();
    await this.deleteCaseBaselines();
    await this.checkDeepEqual(
      (await this.breadcrumbs.allInnerTexts()).map((text) => text.trim()),
      creation.breadcrumbs,
      'Хлебные крошки страницы Cal ID',
    );
    await this.createBaseline(data.baselineA, ['ecm', 'tcm'], data.description);
    await this.createBaseline(data.baselineB, ['ecm']);
  }
}
