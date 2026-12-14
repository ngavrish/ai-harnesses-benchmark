import { test, type Locator, type Response } from '@playwright/test';
import { SWITCH_CUSTOM_CONFIG as data } from '../testdata/switchCustomConfig.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w2.w6.js';

/** Профиль из списка корня Cal ID. */
type ListedProfile = { id: number; name: string };

/**
 * Профили кейса AA-900496-001 в сессии техника A: исходный профиль — public-копия "AAT-REAL pub 5"
 * "AA-900496 source <вариант>-r<N>", его черновая копия "AA-900496 copy <вариант>-r<N>" и уборка
 * обоих в корнях PUBLIC и DRAFT Cal ID.
 */
export class SwitchCustomConfigCreator extends EcuProfileCreationPage {
  /** Идентификатор исходного профиля (после публикации id не меняется). */
  private sourceProfileId: number | undefined;

  /** Идентификатор черновой копии исходного профиля. */
  private copyProfileId: number | undefined;

  /**
   * Возвращает идентификатор исходного профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.sourceProfileId === undefined)
      throw new Error(`Профиль "${data.sourceName}" не создан`);
    return this.sourceProfileId;
  }

  /**
   * Возвращает идентификатор черновой копии исходного профиля.
   * @returns Идентификатор копии.
   */
  get copyId(): number {
    if (this.copyProfileId === undefined) throw new Error(`Копия "${data.copyName}" не создана`);
    return this.copyProfileId;
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит шаги визарда "Publish" (для ожидания его закрытия).
   * @returns Локатор шагов визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step');
  }

  /**
   * Находит корневую папку Cal ID в дереве видимого шага визарда "Publish".
   * @returns Локатор элемента дерева.
   */
  get publishRootItem(): Locator {
    return this.publishStep
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: data.buildExactPattern(text) });
  }

  /**
   * Ставит ожидание ответа API заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Читает профили корня Cal ID через API списка с параметрами интерфейса.
   * @param folder PUBLIC или DRAFT.
   * @returns Профили корня Cal ID.
   */
  async readRootProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    const path = `${folder === 'public' ? data.api.publicList : data.api.draftList}?${data.api.listQuery}`;
    return test.step(`Прочитать список профилей [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Удаляет из корня Cal ID на вкладке PUBLIC или DRAFT профили кейса этого варианта и повтора.
   * Шаблон исключается по id, даже если его по ошибке назвали именем кейса.
   * @param folder PUBLIC или DRAFT.
   */
  async deleteFolderCaseProfiles(folder: 'public' | 'draft'): Promise<void> {
    const names = [data.sourceName, data.copyName];
    const { profiles = [] } = await this.openFolder(folder);
    const leftovers = profiles.filter(
      (item) => item.id !== data.templateProfileId && names.includes(item.name),
    );
    for (const profile of leftovers)
      await this.deleteProfileRow(this.getProfileRowById(profile.id));
  }

  /**
   * Удаляет профили кейса из корней PUBLIC и DRAFT (удаление исходного профиля снимает и его шару).
   */
  async deleteCaseData(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    await this.deleteFolderCaseProfiles('public');
    await this.deleteFolderCaseProfiles('draft');
    this.sourceProfileId = undefined;
    this.copyProfileId = undefined;
  }

  /**
   * Создаёт исходный профиль кейса — черновую копию "AAT-REAL pub 5" (id 38298). Шаблон ищется по id
   * через API профиля, а не в списке корня: другие варианты временно переносят его в свои папки.
   */
  async copyTemplateProfile(): Promise<void> {
    const path = data.api.buildProfile(data.templateProfileId);
    const isFound = await test.step(`Прочитать шаблон профиля [путь=${path}]`, async () =>
      (await this.page.request.get(new URL(path, data.readEnv('WEB_BASE_URL')).href)).ok());
    if (!isFound) throw new Error(`Нет профиля ${data.templateProfileName} (${path})`);
    this.sourceProfileId = await this.copyProfileToDraft(data.templateProfileId, data.sourceName);
  }

  /**
   * Создаёт черновую копию исходного public-профиля (копия ложится в корень DRAFT Cal ID).
   */
  override async copySourceProfile(): Promise<void> {
    this.copyProfileId = await this.copyProfileToDraft(this.caseId, data.copyName);
  }

  /**
   * Копирует public-профиль: вкладка "INFO" → 3dot → "Copy" без открытия редактора → "Create" → "OK".
   * @param sourceId Идентификатор копируемого профиля.
   * @param name Имя копии.
   * @returns Идентификатор созданной черновой копии.
   */
  async copyProfileToDraft(sourceId: number, name: string): Promise<number> {
    await this.openRoute(data.routes.buildProfileTab('public', sourceId, 'info'));
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.copy));
    await copyName();
    await this.fill(this.copyNameInput, name);
    await this.checkValue(this.copyNameInput, name);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, `копирование профиля ${sourceId} принято стендом`);
    const id = ((await response.json()) as { id: number }).id;
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Дожидается задержки app-button после предыдущего клика: Next и Publish визарда — одна кнопка,
   * и клик раньше clickDelay стенд молча отбрасывает.
   * @param since Время performance.now() страницы сразу после предыдущего клика.
   */
  async waitForButtonClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      );
    });
  }

  /**
   * Публикует исходный профиль из корня DRAFT в корень PUBLIC: 3dot строки → "Publish" → корень Cal ID
   * (выбран по умолчанию) → "Next" → "Publish".
   */
  async publishToPublicRoot(): Promise<void> {
    await this.openFolder('draft');
    const row = this.getProfileRowById(this.caseId);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.menu.publish));
    const title = this.publishStep.locator('app-modal-title .title');
    await this.checkText(title, data.publishTitles.selectFolder);
    await this.checkClass(this.publishRootItem, data.selectedClass);
    await this.click(this.getPublishButton(data.buttons.next));
    const nextClickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(title, data.publishTitles.confirm);
    // Чекбоксы файлов шага подтверждения рисуются позже заголовка; до них "Publish" не реагирует.
    await this.waitFor(this.publishStep.locator('app-check-box input').first(), 'attached');
    await this.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(this.caseId);
    const published = this.startApiWait('POST', publishPath);
    await this.submitPublish(publishPath);
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    await this.waitFor(this.publishWizard.first(), 'detached');
  }

  /**
   * Нажимает "Publish" на шаге подтверждения и убеждается, что запрос публикации ушёл; клик, который
   * стенд молча отбросил, повторяется после задержки кнопки.
   * @param publishPath Путь API публикации профиля.
   */
  async submitPublish(publishPath: string): Promise<void> {
    for (let attempt = 1; attempt <= data.publishClickAttempts; attempt += 1) {
      const sent = this.page
        .waitForRequest(
          (request) =>
            request.method() === 'POST' && new URL(request.url()).pathname === publishPath,
          { timeout: data.publishRequestTimeoutMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.click(this.getPublishButton(data.buttons.publish));
      const isSent = await test.step(`Дождаться запроса публикации [попытка=${attempt}]`, () =>
        sent);
      if (isSent) return;
    }
    throw new Error(
      `Запрос ${publishPath} не отправлен после ${data.publishClickAttempts} нажатий`,
    );
  }
}
