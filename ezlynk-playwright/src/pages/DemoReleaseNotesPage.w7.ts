import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { DEMO_RELEASE_NOTES as data } from '../testdata/demoReleaseNotes.js';
import { DemoAcceptLayoutPage } from './DemoAcceptLayoutPage.w7.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.w7.js';

type DemoReleaseNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/demoReleaseNotesFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Меню профиля и окно "Release notes" в ECU Editor demo-профиля; подготовка и уборка кейса AA-900756-001.
 * Кейс работает только через UI: demo-профиль создаётся визардом "View demo", ссылка берётся из адреса
 * открытого редактора, своя строка в PUBLIC ищется прокруткой с догрузкой порций; прямых запросов к API
 * стенда нет.
 */
export class DemoReleaseNotesPage extends DemoAcceptLayoutPage {
  /**
   * Находит окно "Release notes".
   * @returns Локатор окна.
   */
  get releaseNotesModal(): Locator {
    return this.page.locator('.configuration-notes-modal');
  }

  /**
   * Находит заголовок окна "Release notes".
   * @returns Локатор заголовка.
   */
  get releaseNotesTitle(): Locator {
    return this.releaseNotesModal.locator('.modal-header h4');
  }

  /**
   * Выполняет Preconditions: вход техником A; demo-профиль создан визардом "View demo" (первая
   * не-legacy конфигурация шага 3 — Default ECM), адрес записан, дисклеймер создания закрыт "Cancel".
   * Эталонный редактор обычного профиля (AA-900754) здесь не нужен.
   */
  override async prepareCase(): Promise<void> {
    await DemoLinkDisclaimerPage.prototype.prepareCase.call(this);
  }

  /**
   * Закрывает окно "Release notes" крестиком, если оно открыто.
   */
  async closeReleaseNotes(): Promise<void> {
    if (!(await this.releaseNotesModal.isVisible())) return;
    await this.click(this.releaseNotesModal.locator('.modal-header img'));
    await test.step(`Дождаться закрытия окна [окно=${data.releaseNotesTitle}]`, () =>
      this.releaseNotesModal.waitFor({ state: 'detached', timeout: data.modalTimeoutMs }));
  }

  /**
   * Выполняет Cleanup: закрывает окно "Release notes" и выходит из demo-профиля кнопкой "Exit".
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.closeReleaseNotes(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900756-001: записанная ссылка на demo-профиль, дисклеймер принят, меню профиля открыто —
   * опция "Release notes" видна, не отключена и открывает окно "Release notes".
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkReleaseNotesAvailable({
    demoReleaseNotesPage: demoPage,
    expectedResult,
  }: DemoReleaseNotesFixtures): Promise<void> {
    const expected = data.expected.releaseNotes;

    // Шаг 1: записанная прямая ссылка на demo-профиль, дисклеймер принят.
    await demoPage.openRecordedLink();
    await demoPage.waitFor(demoPage.disclaimer);
    await demoPage.confirmDisclaimer();

    // Шаг 2: кнопка с именем профиля в шапке ECU Editor.
    await demoPage.openProfileMenu(demoPage.page);

    // 2.1: опция "Release notes" доступна.
    const option = demoPage.findMenuItem(demoPage.page, data.releaseNotesOption);
    await demoPage.checkVisibility(option, expected);
    await demoPage.checkClass(option, data.unavailableClassPattern, expected);
    await demoPage.click(option);
    await demoPage.checkText(
      demoPage.releaseNotesTitle,
      formatExactText(data.releaseNotesTitle),
      expectedResult,
    );
  }
}
