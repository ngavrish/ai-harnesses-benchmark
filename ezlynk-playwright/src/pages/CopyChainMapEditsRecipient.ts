import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_COPY_CHAIN_MAP_EDITS as data } from '../testdata/ecuProfileCopyChainMapEdits.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../uiFixtures.js';
import type { ListedProfile } from './CopyChainMapEditsPage.js';
import {
  EcuEditorMapsPanel,
  formatExactText,
  formatIncrementedText,
} from './EcuEditorMapsPanel.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.js';

/**
 * Техник B кейса AA-900763-001 в отдельной сессии браузера: расшаренный профиль 1, его копия
 * profile1_copy (шаг 3), правки мап 3 и 4 копии (шаг 4) и проверка 4.2; Cleanup — удаление копии.
 */
export class CopyChainMapEditsRecipient extends ShareRecipientTechnician {
  /** Идентификатор profile1_copy. */
  private copyId: number | undefined;

  /** Открытая вкладка ECU Editor техника B. */
  private panel: EcuEditorMapsPanel | undefined;

  /** Исходные тексты ячеек мап 3 и 4 (записаны перед шагом 4). */
  private axisInitialTexts: string[] = [];

  /**
   * Построитель адресов техника B по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника B из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Возвращает открытую вкладку ECU Editor техника B.
   * @returns Панель редактора.
   */
  get editorPanel(): EcuEditorMapsPanel {
    if (!this.panel) throw new Error('ECU Editor техника B не открыт');
    return this.panel;
  }

  /**
   * Возвращает идентификатор profile1_copy.
   * @returns Идентификатор копии.
   */
  get caseCopy(): number {
    if (this.copyId === undefined) throw new Error('profile1_copy не создана');
    return this.copyId;
  }

  /**
   * Находит ячейку мапы 4 открытой profile1_copy (последняя проверка кейса).
   * @returns Локатор ячейки.
   */
  get lastAxisCell(): Locator {
    return this.editorPanel.getCell(data.axisCell);
  }

  /**
   * Ожидаемый текст ячейки мапы 4 после шага 4 (исходное значение плюс 1).
   * @returns Регулярное выражение точного текста.
   */
  get lastAxisText(): RegExp {
    const initial = this.axisInitialTexts.at(-1);
    if (initial === undefined) throw new Error('Исходное значение мапы 4 не записано');
    return formatExactText(formatIncrementedText(initial, data.increment));
  }

  /**
   * Находит пункт открытого меню 3dot по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит окно "Create a copy".
   * @returns Локатор окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator('app-copy-ecu-profile-modal');
  }

  /**
   * Находит содержимое информационного окна ("PROFILE CREATED" или "REQUEST NOT COMPLETED").
   * @returns Локатор содержимого окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит содержимое окна "DELETE 1 ITEM".
   * @returns Локатор содержимого окна.
   */
  get deleteItemModal(): Locator {
    return this.page.locator('app-delete-ecu-item-modal .modal-adaptive-content-holder');
  }

  /**
   * Подключает ожидание ответа стенда с тайм-аутом долгих операций.
   * @param method HTTP-метод запроса.
   * @param pathname Путь запроса.
   * @returns Ожидание ответа.
   */
  trackApiResponse(method: string, pathname: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === pathname,
      { timeout: data.copyTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Читает профили корневой папки Cal ID через API стенда в сессии техника B.
   * @param kind Вкладка PUBLIC или DRAFT.
   * @returns Профили папки.
   */
  async readRootProfiles(kind: 'public' | 'draft'): Promise<ListedProfile[]> {
    const url = data.api.buildList(kind);
    const body = await test.step(`Прочитать список профилей техника B [вкладка=${kind}]`, () =>
      this.page.evaluate(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: { id: number; name: string }[] };
      }, url));
    return body.profiles ?? [];
  }

  /**
   * Открывает корень Cal ID техника B (PUBLIC), пока в нём не появится расшаренный профиль 1.
   * У нового техника B вкладок "PUBLIC"/"DRAFT" может не быть, поэтому ожидается только строка.
   */
  async openSharedProfileList(): Promise<void> {
    const row = this.getProfileRow(data.profileName);
    await test.step(`Дождаться профиля в списке техника B [профиль=${data.profileName}]`, () =>
      expect(async () => {
        await this.openRoute(data.routes.buildRoot('public'));
        await row.waitFor({ state: 'visible', timeout: 15_000 });
      }).toPass({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Шаг 3: копия профиля 1 через 3dot строки → "Copy" → имя "profile1_copy" → "Create". Чекбокс
   * "Open in editor" снимается: шаг 4 открывает копию в редакторе отдельно.
   */
  async copySharedProfile(): Promise<void> {
    const row = this.getProfileRow(data.profileName);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    // Окно Copy само подставляет имя ответом CopyName; имя вводится только после него.
    const named = this.trackApiResponse('PUT', data.api.copyName);
    await this.click(this.getMenuItem(data.menu.copy));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    await this.fill(this.copyModal.locator('input[formcontrolname="name"]'), data.copyName);
    const checkbox = this.copyModal.locator('app-check-box.open-in-editor');
    await this.click(checkbox);
    await this.checkElementCount(checkbox.locator('.icon.checked'), 0);
    const created = this.trackApiResponse('POST', data.api.copyProfile);
    await this.click(this.copyModal.locator('app-button').filter({ hasText: /^\s*Create\s*$/ }));
    const response = await test.step(`Дождаться копии профиля [путь=${data.api.copyProfile}]`, () =>
      created);
    await this.checkEqual(response.ok(), true, 'копирование профиля 1 принято стендом');
    this.copyId = ((await response.json()) as { id: number }).id;
    await this.waitFor(this.infoModalContent.first());
    await this.click(
      this.infoModalContent
        .first()
        .locator('app-button')
        .filter({ hasText: /^\s*OK\s*$/i }),
    );
    await this.waitFor(this.infoModalContent.first(), 'detached');
  }

  /**
   * Открывает профиль в ECU Editor: корень Cal ID на вкладке → 3dot строки → "Open in Editor".
   * @param kind Вкладка, на которой лежит профиль.
   * @param name Имя профиля.
   * @param id Идентификатор профиля у техника B (для ожидания сохранения правок).
   * @returns Панель редактора.
   */
  async openProfileEditor(
    kind: 'public' | 'draft',
    name: string,
    id: number,
  ): Promise<EcuEditorMapsPanel> {
    const row = this.getProfileRow(name);
    await test.step(`Дождаться профиля в списке техника B [профиль=${name}]`, () =>
      expect(async () => {
        await this.openRoute(data.routes.buildRoot(kind));
        await row.waitFor({ state: 'visible', timeout: 15_000 });
      }).toPass({ timeout: data.apiTimeoutMs }));
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [профиль=${name}]`, () => opened);
    const panel = new EcuEditorMapsPanel(editor, id);
    this.panel = panel;
    await panel.waitForEditorReady();
    await panel.checkProfileOpened(name);
    return panel;
  }

  /**
   * Шаг 4: открывает profile1_copy в ECU Editor.
   */
  async openCopyInEditor(): Promise<void> {
    await this.openProfileEditor('draft', data.copyName, this.caseCopy);
  }

  /**
   * Шаг 4: правки мап 3 и 4 (первая строка, первый столбец +1) с записью исходных значений, "Exit".
   */
  async applyAxisEdits(): Promise<void> {
    const panel = this.editorPanel;
    this.axisInitialTexts = [];
    for (const map of data.axisMaps)
      this.axisInitialTexts.push(await panel.applyCellIncrement(map, data.axisCell));
    await panel.closeWithExit();
    this.panel = undefined;
  }

  /**
   * Проверка 4.2: в корне Cal ID техника B есть профиль 1 и profile1_copy.
   * @param expected Текст пункта 4.2.
   */
  async checkCaseProfilesListed(expected: string): Promise<void> {
    const caseNames = [data.profileName, data.copyName];
    const listed = [
      ...(await this.readRootProfiles('public')),
      ...(await this.readRootProfiles('draft')),
    ];
    await this.checkDeepEqual(
      listed
        .map((profile) => profile.name)
        .filter((name) => caseNames.includes(name))
        .sort(),
      [...caseNames].sort(),
      'профили кейса в корне Cal ID техника B (PUBLIC и DRAFT)',
      expected,
    );
  }

  /**
   * Проверка 4.2: профиль 1 техника B в ECU Editor содержит правки мап 1 и 2.
   * @param fuelText Ожидаемый текст ячейки мапы 2.
   * @param expected Текст пункта 4.2.
   */
  async checkProfileOneEdits(fuelText: string, expected: string): Promise<void> {
    const shared = (await this.readRootProfiles('public')).find(
      (profile) => profile.name === data.profileName,
    );
    if (!shared) throw new Error(`Профиль "${data.profileName}" не найден у техника B`);
    const panel = await this.openProfileEditor('public', data.profileName, shared.id);
    await panel.checkProfileOneEdits(fuelText, expected);
    await panel.closeWithExit();
    this.panel = undefined;
  }

  /**
   * Проверка 4.2: profile1_copy в ECU Editor содержит правки мап 1, 2 и 3; мапа 4 остаётся открытой
   * для последней проверки сценария.
   * @param fuelText Ожидаемый текст ячейки мапы 2.
   * @param expected Текст пункта 4.2.
   */
  async checkCopyEdits(fuelText: string, expected: string): Promise<void> {
    const panel = await this.openProfileEditor('draft', data.copyName, this.caseCopy);
    await panel.checkProfileOneEdits(fuelText, expected);
    const [mapThree, mapFour] = data.axisMaps;
    const [initialThree] = this.axisInitialTexts;
    if (!mapThree || !mapFour || initialThree === undefined)
      throw new Error('Мапы 3 и 4 не изменены на шаге 4');
    await panel.selectMap(mapThree);
    await panel.checkText(
      panel.getCell(data.axisCell),
      formatExactText(formatIncrementedText(initialThree, data.increment)),
      expected,
    );
    await panel.selectMap(mapFour);
  }

  /**
   * Удаляет профиль из корня Cal ID техника B: 3dot строки → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param kind Вкладка, на которой лежит профиль.
   * @param name Имя профиля.
   */
  async deleteProfileWithMenu(kind: 'public' | 'draft', name: string): Promise<void> {
    await this.openRoute(data.routes.buildRoot(kind));
    const row = this.getProfileRow(name);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(
      this.deleteItemModal.locator('app-modal-title'),
      data.deleteItemModalTitle,
    );
    const deleted = this.trackApiResponse('DELETE', data.api.deleteItems);
    await this.click(
      this.deleteItemModal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }),
    );
    const response = await test.step(`Дождаться удаления профиля [профиль=${name}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'удаление profile1_copy принято стендом');
    await this.waitFor(this.deleteItemModal, 'detached');
  }

  /**
   * Cleanup техника B: закрывает ECU Editor и удаляет profile1_copy этого прогона (3dot → "Delete").
   */
  async cleanUpCopy(): Promise<void> {
    await cleanUpAll([
      async () => this.panel?.closeIfOpen(),
      async () => {
        if (!this.email) return;
        for (const kind of ['draft', 'public'] as const) {
          const left = (await this.readRootProfiles(kind)).filter(
            (profile) =>
              profile.id === this.copyId ||
              (profile.name === data.copyName && isRunName(profile.name)),
          );
          for (const profile of left) await this.deleteProfileWithMenu(kind, profile.name);
        }
      },
    ]);
    this.panel = undefined;
  }
}
