import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE_INHERIT_CONFIG as data } from '../testdata/ecuProfileReplaceInheritConfig.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileFullOemPage } from './EcuProfileFullOemPage.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.js';

type ReplaceInheritConfigFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceInheritConfigFixtures.js').test>[2]
>[0];

type ModuleKind = 'ecm' | 'tcm';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Визард "Replace profile" → "Create a new profile" с не-OEM файлами для профиля с ECM Default и TCM OEM,
 * вкладка "BINARIES & CONFIGURATIONS" нового профиля и подготовка кейса AA-900538-001.
 */
export class EcuProfileReplaceInheritConfigPage extends EcuProfileFullOemPage {
  /** Окно "Profile is replaced", шаги визарда замены и ожидание API. */
  readonly replacer = new EcuProfileReplacePage(this.page);

  private sourceId: number | undefined;

  /**
   * Находит открытый визард: "Add ECU Profile" в Preconditions или "Replace profile" в шагах кейса.
   * Одновременно открыт только один из них, поэтому загрузка файлов базового класса работает в обоих.
   * @returns Локатор компонента визарда.
   */
  override get creationWizard(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal, app-replace-ecu-profile-wizard');
  }

  /**
   * Возвращает имя исходного профиля, создаваемого визардом "Add ECU Profile".
   * @returns Имя "AA-900538 source <метка прогона>".
   */
  override get oemProfileName(): string {
    return data.sourceName;
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага 1 визарда замены.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит список конфигураций модуля на шаге "Select configuration".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор списка конфигураций.
   */
  getConfigurationList(kind: ModuleKind): Locator {
    return this.activeStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: data.moduleBadges[kind] }),
    });
  }

  /**
   * Находит пункт Default-конфигурации в списке модуля; выбранный пункт получает класс check.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор пункта списка.
   */
  getDefaultConfigurationItem(kind: ModuleKind): Locator {
    return this.getConfigurationList(kind).locator('.list-item[test-id$="_default-config"]');
  }

  /**
   * Находит пункт "No configuration" в списке модуля; выбранный пункт получает класс check.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор пункта списка.
   */
  getNoConfigurationItem(kind: ModuleKind): Locator {
    return this.getConfigurationList(kind).locator('.list-item[test-id$="_no-config"]');
  }

  /**
   * Находит вкладку "BINARIES & CONFIGURATIONS" страницы профиля.
   * @returns Локатор ссылки вкладки.
   */
  get filesTab(): Locator {
    return this.page.locator('a.tab[href*="/profile/"][href$="/files"]');
  }

  /**
   * Находит поле блока "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор пары подпись–значение.
   */
  getProfileConfigurationField(kind: ModuleKind): Locator {
    const panel = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.profileConfigurationPanel }),
    });
    return panel.locator(':scope > app-pair-group > app-pair').filter({
      has: this.page.locator(':scope > app-pair-key', { hasText: data.configurationKeys[kind] }),
    });
  }

  /**
   * Читает прозрачность иконки галочки пункта списка конфигураций.
   * @param item Пункт списка.
   * @returns Значение CSS opacity иконки.
   */
  async readCheckIconOpacity(item: Locator): Promise<string> {
    return test.step(`Прочитать прозрачность галочки [локатор=${item}]`, () =>
      item.locator('.check-icon').evaluate((icon) => getComputedStyle(icon).opacity));
  }

  /**
   * Читает значение поля "Profile name" шага "4. Adjust profile info".
   * @returns Имя создаваемого профиля.
   */
  async readProfileNameValue(): Promise<string> {
    const field = this.activeStep.locator('input[formcontrolname="name"]');
    return test.step(`Прочитать значение поля [локатор=${field}]`, () => field.inputValue());
  }

  /**
   * Создаёт исходный public-профиль визардом "Add ECU Profile": ECM "No" с Default-конфигурацией, TCM "Yes".
   * @returns Идентификатор созданного профиля.
   */
  async createSourceProfile(): Promise<number> {
    await this.openWizardOnUploadStep();
    await this.click(this.getOemRadio('ecm', 'no').locator('label'));
    await this.checkClass(this.getOemRadio('ecm', 'no').locator('.dot'), /\bchecked\b/);
    await this.click(this.getOemRadio('tcm', 'yes').locator('label'));
    await this.checkClass(this.getOemRadio('tcm', 'yes').locator('.dot'), /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.addStepTitles.configuration);

    const ecmDefault = this.getDefaultConfigurationItem('ecm');
    await this.checkText(
      ecmDefault.locator('.list-item__config-name'),
      formatExactText(data.ecmDefaultConfiguration),
    );
    await this.click(ecmDefault);
    await this.checkClass(ecmDefault, /\bcheck\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.addStepTitles.details);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.addStepTitles.createAs);

    await this.click(this.publicProfileRadio.locator('label'));
    await this.checkClass(this.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    await this.waitFor(this.openInEditorBox.locator('.icon'));
    if (await this.openInEditorBox.locator('.icon.checked').count())
      await this.click(this.openInEditorBox);
    await this.checkElementCount(this.openInEditorBox.locator('.icon.checked'), 0);

    const created = this.replacer.startApiWait('POST', data.api.createProfile);
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание исходного профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    await this.checkUrl(this.page, new RegExp(`${data.routes.publicFolder}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
    return id;
  }

  /**
   * Открывает визард замены на INFO исходного профиля, загружает ECM- и TCM-файлы с "No" в "Is this file OEM?"
   * и переходит на шаг "3. Select configuration".
   */
  async openReplaceConfigurationStep(): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.replace));
    await this.checkText(this.activeTitle, data.stepTitles.option);
    await this.checkClass(this.creatingToggleDot, /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    for (const kind of ['ecm', 'tcm'] as const) {
      await this.selectBinaryFile(kind);
      await this.click(this.getOemRadio(kind, 'no').locator('label'));
      await this.checkClass(this.getOemRadio(kind, 'no').locator('.dot'), /\bchecked\b/);
    }
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.configuration);
    await this.waitFor(this.getNoConfigurationItem('tcm'));
  }

  /**
   * Удаляет исходный и созданный заменой профили этого прогона из PUBLIC и DRAFT корня Cal ID.
   */
  async deleteInheritConfigProfiles(): Promise<void> {
    if (!this.sessionReady || !isRunName(data.sourceName)) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) =>
          profile.name === data.sourceName || profile.name.startsWith(`${data.sourceName}_`),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, скачанные BIN-файлы "AAT-REAL ECMTCM 1",
   * исходный профиль (ECM Default, TCM OEM) и визард замены на шаге "3. Select configuration".
   */
  async prepareInheritConfigCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteInheritConfigProfiles();
    await this.saveSourceFiles();
    this.sourceId = await this.createSourceProfile();
    await this.checkText(this.activeProfileTab, data.infoTab);
    await this.openReplaceConfigurationStep();
  }

  /**
   * Выполняет Cleanup: удаляет профили прогона и скачанные файлы.
   */
  async cleanUpInheritConfigCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteInheritConfigProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900538-001: конфигурации исходного профиля выбраны по умолчанию и наследуются новым профилем.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceInheritsConfig({
    replaceInheritConfigPage: page,
    expectedResult,
  }: ReplaceInheritConfigFixtures): Promise<void> {
    const { expected, stepTitles } = data;

    // 1.1 (до шага 1): ECM Default и TCM "No configuration" отмечены галочкой.
    const ecmDefault = page.getDefaultConfigurationItem('ecm');
    const tcmNone = page.getNoConfigurationItem('tcm');
    await page.checkText(
      ecmDefault.locator('.list-item__config-name'),
      formatExactText(data.ecmDefaultConfiguration),
      expected.configurations,
    );
    await page.checkText(
      ecmDefault.locator('app-badge'),
      data.defaultBadge,
      expected.configurations,
    );
    for (const item of [ecmDefault, tcmNone]) {
      await page.checkClass(item, /\bcheck\b/, expected.configurations);
      const opacity = await page.readCheckIconOpacity(item);
      await page.checkEqual(
        opacity,
        '1',
        'галочка выбранной конфигурации видна',
        expected.configurations,
      );
    }
    await page.checkClass(
      page.getDefaultConfigurationItem('tcm'),
      /^(?!.*\bcheck\b)/,
      expected.configurations,
    );

    // Шаг 1: "Next" без изменения конфигураций; 1.1: шаг "4. Adjust profile info".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.adjust, expected.configurations);
    const createdName = await page.readProfileNameValue();

    // Шаг 2: "Next"; 2.1: шаг "5. Add release notes".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.releaseNotes, expected.notesStep);

    // Шаг 3: "Next"; 3.1: шаг "6. Confirm replacement".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.confirm, expected.confirmStep);

    // Шаг 4: "Confirm"; 4.1: визард закрыт, окно "Profile is replaced".
    const replaced = page.replacer.startApiWait(
      'POST',
      `/api/ECUProfile/${page.sourceId}/Replacement/New`,
    );
    await page.click(page.getActiveButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.replacer.infoModalTitle, data.replacedTitle, expected.replacedModal);
    await page.checkElementCount(page.replacer.wizardSteps, 0, expected.replacedModal);

    // Шаг 5: "OK"; 5.1: окно закрыто.
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.replacer.infoModalTitle, 0, expected.modalClosed);

    // Шаг 6: вкладка "BINARIES & CONFIGURATIONS" нового профиля.
    const { profiles = [] } = await page.readFullList('public');
    const created = profiles.find((profile) => profile.name === createdName);
    if (!created) throw new Error(`Нет профиля ${createdName} в PUBLIC ${data.calId}`);
    await page.openRoute(`${data.routes.publicFolder}/profile/${created.id}/info`);
    await page.click(page.filesTab);
    await page.checkText(page.activeProfileTab, data.filesTab);

    // 6.1: ECM — исходная Default-конфигурация, TCM — "No configuration".
    const ecmField = page.getProfileConfigurationField('ecm');
    await page.checkText(
      ecmField.locator('app-panel-config .truncated-text-inner'),
      formatExactText(data.ecmDefaultConfiguration),
      expected.profileConfiguration,
    );
    await page.checkText(
      ecmField.locator('app-panel-config app-badge-config-type'),
      data.defaultBadge,
      expected.profileConfiguration,
    );
    const tcmField = page.getProfileConfigurationField('tcm');
    await page.checkElementCount(
      tcmField.locator('app-panel-config .truncated-text-inner'),
      0,
      expected.profileConfiguration,
    );
    await page.checkText(
      tcmField.locator('app-panel-config .placeholder-text'),
      data.noConfiguration,
      expectedResult,
    );
  }
}
