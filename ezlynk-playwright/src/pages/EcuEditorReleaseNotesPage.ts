import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_EDITOR_RELEASE_NOTES as data } from '../testdata/ecuEditorReleaseNotes.js';
import { EcuProfileReadOnlyEditorPage } from './EcuProfileReadOnlyEditorPage.js';

type ReleaseNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuEditorReleaseNotesFixtures.js').test>[2]
>[0];

type ConfigurationFile = { name?: string; type?: string; isLegacy?: boolean } | null;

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
 * ECU Editor draft-профиля "AAT-REAL AA-900676 copy": меню профиля в шапке и окно "Release notes";
 * подготовка и уборка кейса AA-900697-001.
 */
export class EcuEditorReleaseNotesPage extends EcuProfileReadOnlyEditorPage {
  /**
   * Возвращает имя draft-профиля кейса.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает вкладку DRAFT папки Cal ID: профиль кейса — draft-профиль техника A.
   * @returns Вкладка списка профилей.
   */
  protected override get caseFolder(): 'public' | 'draft' {
    return 'draft';
  }

  /**
   * Возвращает адрес API списка DRAFT папки Cal ID.
   * @returns Путь запроса списка профилей с параметрами.
   */
  protected override get caseListUrl(): string {
    return data.api.draftList;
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
   * Находит окно "Release notes".
   * @returns Локатор окна.
   */
  get releaseNotesModal(): Locator {
    return this.editorPage.locator('.configuration-notes-modal');
  }

  /**
   * Находит заголовок окна "Release notes".
   * @returns Локатор заголовка.
   */
  get releaseNotesTitle(): Locator {
    return this.releaseNotesModal.locator('.modal-header h4');
  }

  /**
   * Проверяет данные кейса: ECM-конфигурация профиля — не-legacy extended "AAT-REAL Extended ECM".
   */
  async checkCaseConfiguration(): Promise<void> {
    const url = `${data.api.profile}${this.caseProfile}`;
    const body = await test.step(`Прочитать профиль кейса [путь=${url}]`, () =>
      this.page.evaluate(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Профиль: HTTP ${response.status}`);
        return (await response.json()) as ProfileBody;
      }, url));
    const ecm = body.ecmConfigFile;
    await this.checkDeepEqual(
      { name: ecm?.name, type: ecm?.type, isLegacy: ecm?.isLegacy },
      data.configuration,
      `ECM-конфигурация профиля "${data.profileName}"`,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль кейса и его конфигурация,
   * стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.checkCaseConfiguration();
  }

  /**
   * Нажимает кнопку с именем профиля в шапке и дожидается меню профиля.
   */
  async openProfileMenu(): Promise<void> {
    await this.click(this.profileMenuButton);
    await test.step(`Дождаться меню профиля [профиль=${data.profileName}]`, () =>
      this.getProfileMenuItem(data.releaseNotesOption).waitFor({
        state: 'visible',
        timeout: data.apiTimeoutMs,
      }));
  }

  /**
   * Закрывает окно "Release notes" крестиком, если оно открыто.
   */
  async closeReleaseNotes(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || !(await this.releaseNotesModal.isVisible())) return;
    await this.click(this.releaseNotesModal.locator('.modal-header img'));
    await test.step(`Дождаться закрытия окна [окно=${data.releaseNotesTitle}]`, () =>
      this.releaseNotesModal.waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
  }

  /**
   * Выполняет Cleanup: закрывает окно "Release notes" и ECU Editor без сохранения.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.closeReleaseNotes(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900697-001: в меню профиля с не-legacy extended-конфигурацией опция
   * "Release notes" доступна.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkReleaseNotesAvailable({
    releaseNotesPage: page,
    expectedResult,
  }: ReleaseNotesFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть профиль в ECU Editor.
    await page.openProfileInEditor();

    // Шаг 2: нажать кнопку с именем профиля в шапке; 2.1 — опция "Release notes" доступна.
    await page.openProfileMenu();
    const option = page.getProfileMenuItem(data.releaseNotesOption);
    await page.checkVisibility(option, expected.releaseNotes);
    await page.checkClass(option, /^(?!.*\b(disabled|ng-hide)\b)/, expected.releaseNotes);
    await page.click(option);
    await page.checkText(
      page.releaseNotesTitle,
      formatExactText(data.releaseNotesTitle),
      expectedResult,
    );
  }
}
