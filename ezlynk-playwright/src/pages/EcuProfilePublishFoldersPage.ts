import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_PUBLISH_FOLDERS as data } from '../testdata/ecuProfilePublishFolders.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';
import { RUN_NAME_SUFFIX } from '../testdata/runData.js';

type PublishFoldersFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublishFoldersFixtures.js').test>[2]
>[0];

/** Имя папки, созданной тестом: оканчивается меткой прогона (вариант-время-pid, у агентов ещё -rN). */
const RUN_FOLDER_NAME = RUN_NAME_SUFFIX;

type PublicListBody = { folders?: Array<{ name: string; parentId: number | null }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка INFO draft-копии и шаг "1. Select folder to publish" визарда публикации (AA-900468-001). */
export class EcuProfilePublishFoldersPage extends EcuProfileCanCommandPage {
  private draftId: number | undefined;

  /**
   * Находит кнопку 3dot панели действий вкладки INFO профиля.
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит визард публикации.
   * @returns Локатор компонента визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal');
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.publishWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит корневую папку Cal ID в дереве визарда.
   * @returns Локатор элемента дерева.
   */
  get rootItem(): Locator {
    return this.publishStep
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит названия прямых подпапок корня Cal ID в дереве визарда.
   * @returns Локатор названий подпапок.
   */
  get childFolderNames(): Locator {
    return this.publishStep.locator('app-tree .item.root ~ app-tree-item > div > .item .item-name');
  }

  /**
   * Начинает ждать ответ стенда на запрос до действия; копирование и удаление бывают дольше тайм-аута метода.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса API.
   * @returns Функция, дожидающаяся ответа в отдельном шаге отчёта.
   */
  startStandResponseWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" без открытия редактора и запоминает id draft-копии.
   */
  async createDraftCopy(): Promise<void> {
    await this.openFolder('public');
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startRequestOutcomeWait(
      this.page,
      'POST',
      data.api.copyProfile,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created().catch(() => undefined);
    if (response?.ok()) {
      this.draftId = ((await response.json()) as { id: number }).id;
      await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
      await this.click(this.getModalButton('app-info-modal', 'OK'));
      await this.waitFor(this.infoModalContent, 'detached');
      return;
    }
    // Шлюз стенда обрывает долгий ответ, хотя копия создаётся: id копии читается из строки DRAFT.
    await this.openFolder('draft');
    const row = this.getProfileRow(data.profileName).first();
    await this.waitFor(row);
    const testId = (await row.getAttribute('test-id')) ?? '';
    const id = Number(/ecu_profile_id_(\d+)/u.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Копия ${data.profileName} не создана`);
    this.draftId = id;
  }

  /**
   * Открывает вкладку INFO draft-копии из папки Cal ID на вкладке DRAFT.
   */
  async openDraftInfo(): Promise<void> {
    await this.openFolder('draft');
    await this.click(this.getProfileRow(data.profileName).locator('.profile-name-link'));
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.draftFolder}/profile/${this.draftId}/info(\\?.*)?$`),
    );
    await this.waitFor(this.infoMenuButton);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка старых копий, draft-копия и её вкладка INFO.
   */
  async preparePublishFoldersCase(): Promise<void> {
    await this.logIn();
    await this.deleteDraftCopies();
    await this.createDraftCopy();
    await this.openDraftInfo();
  }

  /**
   * Cleanup: закрывает визард публикации кнопкой "Cancel" без публикации, если он открыт.
   */
  async closePublishWizard(): Promise<void> {
    if (!(await this.publishWizard.count())) return;
    await this.click(
      this.publishStep
        .locator('app-button')
        .filter({ hasText: formatExactText(data.cancelButton) }),
    );
    await this.waitFor(this.publishWizard, 'detached');
  }

  /**
   * Удаляет draft-копии кейса этого варианта и повтора: чекбоксы строк, корзина, "Delete".
   */
  async deleteDraftCopies(): Promise<void> {
    const { profiles = [] } = await this.openFolder('draft');
    if (!profiles.some((profile) => profile.name === data.profileName)) return;
    const rows = this.getProfileRow(data.profileName);
    for (const row of await rows.all()) await this.click(row.locator('app-check-box'));
    await this.click(this.page.locator('.delete-action'));
    const deleted = this.startStandResponseWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление draft-копий принято стендом');
    await this.checkElementCount(rows, 0);
  }

  /**
   * Читает имена папок корня Cal ID на вкладке PUBLIC из списка, который показывает вкладка.
   * @returns Отсортированные имена корневых папок PUBLIC.
   */
  async readPublicRootFolders(): Promise<string[]> {
    return test.step(`Прочитать папки корня PUBLIC [путь=${data.api.publicList}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.publicList, this.page.url()).href,
      );
      const body = (await response.json()) as PublicListBody;
      return (body.folders ?? [])
        .filter((folder) => folder.parentId === null)
        .map((folder) => folder.name)
        .sort();
    });
  }

  /**
   * Сценарий AA-900468-001: 3dot → "Publish" на вкладке INFO draft-копии и шаг выбора папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublishWizardFolders({
    publishFoldersPage: page,
    expectedResult,
  }: PublishFoldersFixtures): Promise<void> {
    // Шаг 1: 3dot.
    await page.click(page.infoMenuButton);
    const publishItem = page.getMenuItem(data.publishOption);
    await page.checkVisibility(publishItem, data.expected.menu);

    // Шаг 2: "Publish".
    const hierarchyLoaded = page.startStandResponseWait('GET', data.api.hierarchy);
    await page.click(publishItem);
    await page.checkText(
      page.publishStep.locator('app-modal-title .title'),
      data.selectFolderTitle,
      data.expected.selectFolder,
    );
    await hierarchyLoaded();

    // Проверка 2.2: корень Cal ID и те же подпапки, что в корне вкладки PUBLIC.
    await page.checkVisibility(page.rootItem, data.expected.folders);
    await page.waitFor(page.childFolderNames.first());
    const treeFolders = (
      await page.childFolderNames.evaluateAll((items) =>
        items.map((item) => item.getAttribute('title') ?? ''),
      )
    ).sort();
    // Папки, которые параллельные тесты создают и удаляют во время шага (имя с меткой прогона),
    // между чтением дерева и чтением PUBLIC могут появиться или исчезнуть: сравниваются остальные.
    const publicFolders = await page.readPublicRootFolders();
    await page.checkDeepEqual(
      treeFolders.filter((name) => !RUN_FOLDER_NAME.test(name)),
      publicFolders.filter((name) => !RUN_FOLDER_NAME.test(name)),
      'подпапки корня Cal ID в визарде и на вкладке PUBLIC',
      data.expected.folders,
    );

    // Проверка 2.3: корень выбран по умолчанию, рядом с ним галочка.
    await page.checkClass(page.rootItem, /\bselected\b/, data.expected.rootSelected);
    await page.checkVisibility(
      page.rootItem.locator('.item-state img[src*="blue-tick"]'),
      expectedResult,
    );
  }
}
