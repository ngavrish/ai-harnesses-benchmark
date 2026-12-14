import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  ECU_EDITOR_SWITCH_CONFIG_WIZARD as data,
  type SwitchWizardModule,
} from '../testdata/ecuEditorSwitchConfigWizard.js';
import { EcuProfileReadOnlyEditorPage } from './EcuProfileReadOnlyEditorPage.js';

type SwitchWizardFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuEditorSwitchConfigWizardFixtures.js').test>[2]
>[0];

type ConfigurationFile = { name?: string } | null;

type ProfileBody = { ecmConfigFile?: ConfigurationFile; tcmConfigFile?: ConfigurationFile };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor собственного профиля "AAT-REAL ECMTCM 1": меню профиля в шапке и визард
 * "Switch configuration"; подготовка и уборка кейса AA-900699-001.
 */
export class EcuEditorSwitchConfigWizardPage extends EcuProfileReadOnlyEditorPage {
  /**
   * Возвращает имя профиля кейса.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает адрес API списка PUBLIC папки Cal ID.
   * @returns Путь запроса списка профилей с параметрами.
   */
  protected override get caseListUrl(): string {
    return data.api.publicList;
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-toggle')
      .filter({ hasText: formatExactText(data.profileName) });
  }

  /**
   * Находит пункт меню профиля по названию.
   * @param name Название пункта.
   * @returns Локатор пункта меню.
   */
  getProfileMenuItem(name: string): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(name) });
  }

  /**
   * Находит открытый шаг визарда смены конфигурации (скрытые шаги визарда тоже есть в DOM).
   * @returns Локатор активного шага визарда.
   */
  get switchWizard(): Locator {
    return this.editorPage.locator(
      'app-switch-ecu-map-config-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка.
   */
  get switchWizardTitle(): Locator {
    return this.switchWizard.locator('app-modal-header app-modal-title .title');
  }

  /**
   * Находит блок списка конфигураций модуля в визарде.
   * @param module Модуль ECU-профиля.
   * @returns Локатор блока конфигураций модуля.
   */
  getModuleBlock(module: SwitchWizardModule): Locator {
    return this.switchWizard.locator('app-ecu-profile-map-configs .config').filter({
      has: this.editorPage.locator('.head app-badge', { hasText: formatExactText(module) }),
    });
  }

  /**
   * Находит отмеченные (выбранные) строки конфигураций модуля.
   * @param module Модуль ECU-профиля.
   * @returns Локатор отмеченных строк.
   */
  getCheckedRows(module: SwitchWizardModule): Locator {
    return this.getModuleBlock(module).locator('.list-item.check');
  }

  /**
   * Находит кнопку "Cancel" активного шага визарда.
   * @returns Локатор кнопки отмены.
   */
  get cancelButton(): Locator {
    return this.switchWizard.locator('app-modal-footer app-button[test-id$="_back"]');
  }

  /**
   * Проверяет данные кейса: текущие ECM- и TCM-конфигурации профиля совпадают с данными кейса.
   */
  async checkCaseConfigurations(): Promise<void> {
    const url = `${data.api.profile}${this.caseProfile}`;
    const body = await test.step(`Прочитать профиль кейса [путь=${url}]`, () =>
      this.page.evaluate(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Профиль: HTTP ${response.status}`);
        return (await response.json()) as ProfileBody;
      }, url));
    await this.checkDeepEqual(
      { ECM: body.ecmConfigFile?.name, TCM: body.tcmConfigFile?.name },
      data.configurations,
      `текущие конфигурации профиля "${data.profileName}"`,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль кейса и его конфигурации,
   * стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.checkCaseConfigurations();
  }

  /**
   * Нажимает кнопку с именем профиля в шапке и дожидается меню профиля.
   */
  async openProfileMenu(): Promise<void> {
    await this.click(this.profileMenuButton);
    await test.step(`Дождаться меню профиля [профиль=${data.profileName}]`, () =>
      this.getProfileMenuItem(data.switchOption).waitFor({
        state: 'visible',
        timeout: data.apiTimeoutMs,
      }));
  }

  /**
   * Закрывает визард смены конфигурации кнопкой "Cancel" без сохранения, если он открыт.
   */
  async closeSwitchWizard(): Promise<void> {
    if (!this.editorPageIfOpen || !(await this.switchWizard.isVisible())) return;
    await this.click(this.cancelButton);
    await test.step(`Дождаться закрытия визарда [визард=${data.wizardTitle}]`, () =>
      this.editorPage
        .locator('app-switch-ecu-map-config-modal')
        .waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
  }

  /**
   * Выполняет Cleanup: закрывает визард без сохранения и ECU Editor.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.closeSwitchWizard(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900699-001: "Switch configuration" доступна в меню профиля и открывает визард,
   * в котором для ECM и TCM отмечены текущие конфигурации профиля.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkSwitchWizardPrefilled({
    switchWizardPage: page,
    expectedResult,
  }: SwitchWizardFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть собственный профиль в ECU Editor.
    await page.openProfileInEditor();

    // Шаг 2: нажать кнопку с именем профиля в шапке; 2.1 — опция "Switch configuration" доступна.
    await page.openProfileMenu();
    const option = page.getProfileMenuItem(data.switchOption);
    await page.checkVisibility(option, expected.option);
    await page.checkClass(option, /^(?!.*\b(disabled|ng-hide)\b)/, expected.option);

    // Шаг 3: выбрать "Switch configuration"; 3.1 — визард открыт, текущие конфигурации отмечены.
    await page.click(option);
    await page.checkText(
      page.switchWizardTitle,
      formatExactText(data.wizardTitle),
      expected.wizard,
    );
    const ecmChecked = page.getCheckedRows('ECM');
    await page.checkElementCount(ecmChecked, 1, expected.wizard);
    await page.checkText(
      ecmChecked.locator('.list-item__config-name'),
      formatExactText(data.configurations.ECM),
      expected.wizard,
    );
    const tcmChecked = page.getCheckedRows('TCM');
    await page.checkElementCount(tcmChecked, 1, expected.wizard);
    await page.checkText(
      tcmChecked.locator('.list-item__config-name'),
      formatExactText(data.configurations.TCM),
      expectedResult,
    );
  }
}
