import { test, type Locator, type Response } from '@playwright/test';
import {
  NEW_SHARE_CAL_ID_CHOICE as data,
  type ProfileListKind,
} from '../testdata/newShareCalIdChoice.js';
import { expect } from '../uiFixtures.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type NewShareCalIdChoiceFixtures = Parameters<
  Parameters<typeof import('../testdata/newShareCalIdChoiceFixtures.js').test>[2]
>[0];

/** Профиль корневой папки Cal ID из ответа списка. */
type ProfileRecord = { id: number; name: string };

/** Cal ID кейса и public-профиль техника A — источник копии. */
type CaseCalId = (typeof data.calIds)[number];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Визард "NEW SHARE" техника A, открытый с вкладки "SHARED BY ME" (кейс AA-900852-001): шаг
 * "2. CHOOSE CAL ID" и подготовка public-копий, которые делают Cal ID кейса доступными для шаринга.
 */
export class NewShareCalIdChoicePage extends SupportedVehiclesPage {
  /** Email техника B из окружения; читается в Preconditions. */
  protected technicianBEmail = '';

  /**
   * Находит кнопку "New share" вкладки "SHARED BY ME".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page
      .locator('.new-share-button app-button-icon')
      .filter({ hasText: data.newShareButtonText });
  }

  /**
   * Находит хост-компонент визарда "NEW SHARE" (отсоединяется от DOM при закрытии).
   * @returns Локатор компонента визарда.
   */
  get wizardHost(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard');
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.wizardHost.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка "NEW SHARE".
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title');
  }

  /**
   * Находит активный шаг в цепочке шагов визарда.
   * @returns Локатор названия текущего шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит отображаемый шаг визарда.
   * @returns Локатор текущего шага.
   */
  get currentStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
  }

  /**
   * Находит кнопку "Next" текущего шага визарда.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.currentStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.nextText) });
  }

  /**
   * Находит кнопку "Cancel" текущего шага визарда.
   * @returns Локатор кнопки "Cancel".
   */
  get cancelButton(): Locator {
    return this.currentStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.cancelText) });
  }

  /**
   * Находит окно подтверждения "CANCEL SHARING".
   * @returns Локатор окна подтверждения.
   */
  get cancelSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title .title', {
        hasText: formatExactText(data.cancelSharingTitle),
      }),
    });
  }

  /**
   * Находит кнопку "Yes" окна "CANCEL SHARING".
   * @returns Локатор кнопки подтверждения.
   */
  get cancelSharingYesButton(): Locator {
    return this.cancelSharingModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.confirmYesText) });
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Открывает вкладку "SHARED BY ME" и дожидается списка шар и ухода глобального спиннера.
   */
  async openSharedByMe(): Promise<void> {
    const listed = this.trackSlowResponse('GET', (path) => path === data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    await test.step(`Дождаться вкладки SHARED BY ME [путь=${data.routes.sharedByMe}]`, async () => {
      await listed;
      await this.newShareButton.waitFor({ timeout: data.loadTimeoutMs });
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Вводит Email техника B и дожидается ответа подсказок Email, после которого стенд обновляет кнопку "Next".
   */
  async fillTechnicianBEmail(): Promise<void> {
    const suggested = this.trackSlowResponse('GET', (path) => path === data.api.technicianEmails);
    await this.fill(this.technicianEmailInput, this.technicianBEmail, { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${data.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Закрывает визард "NEW SHARE" кнопкой Cancel и подтверждает "CANCEL SHARING" кнопкой Yes,
   * если визард открыт; окно подтверждения, оставшееся открытым, сразу подтверждается.
   */
  async closeWizardWithCancel(): Promise<void> {
    await test.step(`Закрыть визард без создания шары [визард=${data.wizardTitle}, подтверждение=${data.cancelSharingTitle}]`, async () => {
      if (!(await this.wizardHost.count())) return;
      if (!(await this.cancelSharingModal.count())) {
        await this.waitFor(this.globalSpinner, 'hidden');
        await this.click(this.cancelButton);
        // Визард с пустым шагом может закрыться и без подтверждения.
        await Promise.race([
          this.cancelSharingModal.waitFor({ timeout: data.loadTimeoutMs }),
          this.wizardHost.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }),
        ]);
      }
      if (await this.cancelSharingModal.count()) await this.click(this.cancelSharingYesButton);
      await this.waitFor(this.wizardHost, 'detached');
    });
  }

  /**
   * Находит строки Cal ID шага "2. CHOOSE CAL ID".
   * @returns Локатор строк Cal ID.
   */
  get calIdItems(): Locator {
    return this.currentStep.locator('li.state-choose-calId-item');
  }

  /**
   * Находит строку Cal ID шага "2. CHOOSE CAL ID" по названию.
   * @param calId Название Cal ID.
   * @returns Локатор строки Cal ID.
   */
  getCalIdItem(calId: string): Locator {
    return this.calIdItems.filter({
      has: this.page.locator('.state-choose-calId-item__name', {
        hasText: formatExactText(calId),
      }),
    });
  }

  /**
   * Находит галочку выбранной строки Cal ID.
   * @param calId Название Cal ID.
   * @returns Локатор изображения галочки.
   */
  getCalIdCheckmark(calId: string): Locator {
    return this.getCalIdItem(calId).locator('.wizard-row__checkmark img');
  }

  /**
   * Находит строку профиля в таблице корневой папки Cal ID (папки с тем же именем не учитываются).
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит окно "Create a copy" профиля.
   * @returns Локатор компонента окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator('app-copy-ecu-profile-modal');
  }

  /**
   * Находит поле имени копии в окне "Create a copy".
   * @returns Локатор поля имени.
   */
  get copyNameInput(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна "Create a copy".
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.copyModal.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит кнопку "Create" окна "Create a copy".
   * @returns Локатор кнопки.
   */
  get copyCreateButton(): Locator {
    return this.copyModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.createText) });
  }

  /**
   * Находит заголовок информационного окна ("PROFILE CREATED" или "REQUEST NOT COMPLETED").
   * @returns Локатор заголовка; хост app-info-modal стенд считает скрытым.
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит кнопку "OK" информационного окна.
   * @returns Локатор кнопки.
   */
  get infoModalOkButton(): Locator {
    return this.page
      .locator('app-info-modal .app-modal__content app-button')
      .filter({ hasText: formatExactText(data.okText) });
  }

  /**
   * Находит кнопку 3dot на странице ECU-профиля.
   * @returns Локатор кнопки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит активный шаг визарда публикации.
   * @returns Локатор шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку подвала активного шага визарда публикации по тексту.
   * @param text Текст кнопки: Next или Publish.
   * @returns Локатор кнопки.
   */
  findPublishButton(text: string): Locator {
    return this.publishStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`, 'i') });
  }

  /**
   * Находит содержимое окна "DELETE 1 ITEM".
   * @returns Локатор содержимого окна удаления профиля.
   */
  get deleteItemModal(): Locator {
    return this.page.locator('app-delete-ecu-item-modal .modal-adaptive-content-holder');
  }

  /**
   * Подключает ожидание ответа стенда с собственным тайм-аутом для долгих операций.
   * @param method HTTP-метод запроса.
   * @param isPath Проверка пути запроса.
   * @returns Ожидание ответа.
   */
  trackSlowResponse(method: string, isPath: (path: string) => boolean): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && isPath(new URL(response.url()).pathname),
      { timeout: data.operationTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает страницу стенда по пути с тайм-аутом загрузки.
   * @param path Путь страницы.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, this.page.url()).href, { timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Читает JSON-ответ GET-запроса к API стенда в сессии техника A.
   * @param path Путь запроса.
   * @param params Параметры строки запроса.
   * @returns Тело ответа или undefined, если стенд ответил 404.
   */
  async readApi<T>(path: string, params: Record<string, string> = {}): Promise<T | undefined> {
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const url = new URL(path, this.page.url());
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      // Список корня Cal ID с 200 записями стенд отдаёт дольше минуты.
      const response = await this.page.request.get(url.href, {
        timeout: data.operationTimeoutMs,
      });
      if (response.status() === 404) return undefined;
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as T;
    });
  }

  /**
   * Читает Cal ID, которые стенд предлагает в визарде для шаринга технику B.
   * @returns Названия доступных Cal ID.
   */
  async readAvailableCalIds(): Promise<string[]> {
    const email = data.readTechnicianBEmail();
    const company = await this.readApi<{ value?: number }>(data.api.companyId, { email });
    if (company?.value === undefined) throw new Error('Не найден Id компании техника B');
    const body = await this.readApi<{ items?: { name: string }[] }>(data.api.availableCalIds, {
      receiverCompanyId: String(company.value),
      ecuProfileIdToInclude: '',
    });
    return (body?.items ?? []).map((item) => item.name);
  }

  /**
   * Читает профили корневой папки Cal ID на вкладке PUBLIC или DRAFT.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param calId Cal ID.
   * @returns Профили корневой папки (пустой список, если папки нет).
   */
  async readRootProfiles(kind: ProfileListKind, calId: string): Promise<ProfileRecord[]> {
    const body = await this.readApi<{ profiles?: ProfileRecord[] }>(
      data.api.buildList(kind, calId),
      data.api.listQuery,
    );
    return body?.profiles ?? [];
  }

  /**
   * Ищет профиль по имени в корневой папке Cal ID.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param calId Cal ID.
   * @param name Имя профиля.
   * @returns Идентификатор профиля или undefined, если его нет.
   */
  async findRootProfileId(
    kind: ProfileListKind,
    calId: string,
    name: string,
  ): Promise<number | undefined> {
    return (await this.readRootProfiles(kind, calId)).find((profile) => profile.name === name)?.id;
  }

  /**
   * Открывает корневую папку Cal ID и дожидается строки профиля.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param calId Cal ID.
   * @param name Имя профиля, строка которого нужна на странице.
   */
  async openRootWithProfile(kind: ProfileListKind, calId: string, name: string): Promise<void> {
    await this.openRoute(data.routes.buildRoot(kind, calId));
    await test.step(`Дождаться строки профиля [профиль=${name}, cal_id=${calId}]`, async () => {
      await this.getProfileRow(name).waitFor({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Копирует public-профиль Cal ID через меню 3dot → "Copy" → "Create". Копия попадает в DRAFT;
   * долгий ответ стенд показывает окном "REQUEST NOT COMPLETED", но копия создаётся, поэтому она
   * ищется в списке DRAFT.
   * @param entry Cal ID и исходный профиль.
   * @param name Имя копии.
   * @returns Идентификатор draft-копии.
   */
  async copyBaseProfile(entry: CaseCalId, name: string): Promise<number> {
    const { calId, baseProfile } = entry;
    await this.openRootWithProfile('public', calId, baseProfile);
    const row = this.getProfileRow(baseProfile).first();
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    // Окно Copy само подставляет имя ответом CopyName; имя вводится только после него.
    const named = this.trackSlowResponse('PUT', (path) => path === data.api.copyName);
    await this.click(this.getMenuItem(data.menu.copy));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    await this.fill(this.copyNameInput, name);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    await this.click(this.copyCreateButton);
    await test.step(`Дождаться окна результата копирования [профиль=${name}]`, () =>
      this.infoModalTitle.first().waitFor({ timeout: data.copyTimeoutMs }));
    // Иной заголовок (ошибка копирования) останавливает подготовку сразу, без 180 с ожидания копии.
    await this.checkText(this.infoModalTitle.first(), data.copyResultTitle);
    await this.click(this.infoModalOkButton.first());
    await this.waitFor(this.infoModalTitle.first(), 'detached');
    let id: number | undefined;
    await test.step(`Дождаться копии на вкладке DRAFT [профиль=${name}, cal_id=${calId}]`, () =>
      expect(async () => {
        id = await this.findRootProfileId('draft', calId, name);
        expect(id, `копия "${name}" на вкладке DRAFT`).toBeDefined();
      }).toPass({ timeout: data.copyTimeoutMs, intervals: data.copyPollIntervalsMs }));
    if (id === undefined) throw new Error(`Копия "${name}" не найдена на вкладке DRAFT`);
    return id;
  }

  /**
   * Публикует draft-профиль в корень Cal ID: меню 3dot → "Publish" → "Next" → "Publish";
   * после публикации стенд сам открывает вкладку "INFO" public-профиля.
   * @param calId Cal ID профиля.
   * @param id Идентификатор draft-профиля.
   */
  async publishDraftProfile(calId: string, id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo('draft', calId, id));
    await test.step(`Дождаться страницы профиля [id=${id}]`, () =>
      this.profileMenuButton.waitFor({ timeout: data.loadTimeoutMs }));
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.publish));
    await this.click(this.findPublishButton(data.publishNextText));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.publishConfirmStepTitle,
    );
    const suffix = `/${id}${data.api.publishSuffix}`;
    const published = this.trackSlowResponse('POST', (path) => path.endsWith(suffix));
    await this.click(this.findPublishButton(data.publishText));
    const response = await test.step(`Дождаться публикации профиля [путь=${suffix}]`, () =>
      published.catch(() => undefined));
    if (!response?.ok()) {
      // Шлюз стенда обрывает долгую публикацию, а сама операция на сервере обычно завершается:
      // результат проверяется по странице профиля на вкладке PUBLIC.
      await this.openRoute(data.routes.buildInfo('public', calId, id));
      await test.step(`Дождаться опубликованного профиля [id=${id}]`, () =>
        this.profileMenuButton.waitFor({ timeout: data.loadTimeoutMs }));
    }
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.buildInfo('public', calId, id)}(?:[?#].*)?$`),
    );
  }

  /**
   * Делает Cal ID доступным для шаринга public-копией кейса: public-копия, оставшаяся от
   * прервавшегося прогона, переиспользуется, draft-копия публикуется, иначе копия создаётся.
   * @param entry Cal ID и исходный профиль.
   */
  async ensureCalIdCopy(entry: CaseCalId): Promise<void> {
    const name = data.buildCopyName(entry.calId);
    if ((await this.findRootProfileId('public', entry.calId, name)) !== undefined) return;
    const draftId =
      (await this.findRootProfileId('draft', entry.calId, name)) ??
      (await this.copyBaseProfile(entry, name));
    await this.publishDraftProfile(entry.calId, draftId);
  }

  /**
   * Preconditions: каждый Cal ID кейса есть в available/calIds техника B; для отсутствующих
   * создаются public-копии кейса.
   * @returns Признак того, что подготовка уходила со вкладки "SHARED BY ME".
   */
  async ensureCalIdsAvailable(): Promise<boolean> {
    const available = await this.readAvailableCalIds();
    const missing: CaseCalId[] = [];
    for (const entry of data.calIds) {
      // Cal ID может быть доступен только благодаря копии другого варианта, которую тот удалит
      // посреди прогона; тогда вариант делает свою копию.
      const foreignCopy = (await this.readRootProfiles('public', entry.calId)).some(
        (profile) =>
          profile.name.startsWith(data.copyNamePrefix) &&
          profile.name !== data.buildCopyName(entry.calId),
      );
      if (!available.includes(entry.calId) || foreignCopy) missing.push(entry);
    }
    for (const entry of missing) await this.ensureCalIdCopy(entry);
    if (!missing.length) return false;
    await test.step(`Дождаться Cal ID в списке доступных для шаринга [cal_ids=${missing.map((e) => e.calId).join(',')}]`, () =>
      expect
        .poll(
          async () => {
            const after = await this.readAvailableCalIds();
            return data.calIds.filter((entry) => !after.includes(entry.calId)).map((e) => e.calId);
          },
          { timeout: data.operationTimeoutMs, intervals: data.copyPollIntervalsMs },
        )
        .toEqual([]));
    return true;
  }

  /**
   * Preconditions кейса: вход техником A, Cal ID кейса доступны для шаринга технику B, стартовая
   * вкладка "SHARED BY ME" с доступной кнопкой "New share".
   */
  async prepareCalIdChoice(): Promise<void> {
    // Email техника B читается до входа: без переменной окружения кейс падает на подготовке.
    this.technicianBEmail = data.readTechnicianBEmail();
    await this.prepareCase();
    await this.ensureCalIdsAvailable();
    await this.openSharedByMe();
  }

  /**
   * Шаги 2–4: вводит Email техника B, нажимает "Next" и дожидается списка Cal ID шага
   * "2. CHOOSE CAL ID".
   * @returns Cal ID из ответа стенда, которым визард заполнил список.
   */
  async openCalIdChoice(): Promise<string[]> {
    await this.fillTechnicianBEmail();
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    const listed = this.trackSlowResponse('GET', (path) => path === data.api.availableCalIds);
    await this.click(this.nextButton);
    const response =
      await test.step(`Дождаться списка Cal ID [путь=${data.api.availableCalIds}]`, () => listed);
    const body = (await response.json()) as { items?: { name: string }[] };
    await test.step(`Дождаться шага визарда [шаг=${data.chooseCalIdStep}]`, async () => {
      await this.activeBreadcrumb
        .filter({ hasText: formatExactText(data.chooseCalIdStep) })
        .waitFor({ timeout: data.loadTimeoutMs });
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: data.loadTimeoutMs });
    });
    return (body.items ?? []).map((item) => item.name);
  }

  /**
   * Cleanup: закрывает визард "NEW SHARE" без создания шары. На шаге "2. CHOOSE CAL ID" кнопки
   * "Cancel" нет (только "Back"/"Next"), поэтому окно "CANCEL SHARING" открывается клавишей Escape,
   * дальше подтверждение "Yes" — как на шаге 1.
   */
  async closeNewShareWizard(): Promise<void> {
    if (
      (await this.wizardHost.count()) &&
      !(await this.cancelSharingModal.count()) &&
      !(await this.cancelButton.count())
    ) {
      await test.step(`Нажать клавишу Escape в визарде [визард=${data.wizardTitle}]`, async () => {
        await this.page.keyboard.press('Escape');
        await this.cancelSharingModal.waitFor({ timeout: data.loadTimeoutMs });
      });
    }
    await this.closeWizardWithCancel();
  }

  /**
   * Удаляет профиль из корневой папки Cal ID: меню 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param kind Вкладка раздела "ECU Profiles".
   * @param calId Cal ID.
   * @param name Имя профиля.
   */
  async deleteProfileWithMenu(kind: ProfileListKind, calId: string, name: string): Promise<void> {
    await this.openRootWithProfile(kind, calId, name);
    const row = this.getProfileRow(name).first();
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(
      this.deleteItemModal.locator('app-modal-title'),
      data.deleteItemModalTitle,
    );
    const deleted = this.trackSlowResponse('DELETE', (path) => path === data.api.deleteProfile);
    await this.click(
      this.deleteItemModal
        .locator('app-button')
        .filter({ hasText: formatExactText(data.deleteText) }),
    );
    const response = await test.step(`Дождаться удаления профиля [профиль=${name}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'успешный ответ удаления профиля');
    // Окно закрывается только после перезагрузки списка, она бывает дольше тайм-аута метода.
    await test.step(`Дождаться закрытия окна удаления [профиль=${name}]`, () =>
      this.deleteItemModal.waitFor({ state: 'detached', timeout: data.operationTimeoutMs }));
    await test.step(`Дождаться исчезновения профиля из списка [профиль=${name}]`, () =>
      expect
        .poll(() => this.findRootProfileId(kind, calId, name), {
          timeout: data.operationTimeoutMs,
          intervals: data.copyPollIntervalsMs,
        })
        .toBeUndefined());
  }

  /**
   * Cleanup: удаляет копии кейса этого варианта (созданные прогоном и оставшиеся от прервавшихся)
   * на вкладках DRAFT и PUBLIC всех Cal ID кейса.
   */
  async deleteCaseCopies(): Promise<void> {
    for (const { calId } of data.calIds) {
      const name = data.buildCopyName(calId);
      for (const kind of ['draft', 'public'] as const) {
        while ((await this.findRootProfileId(kind, calId, name)) !== undefined)
          await this.deleteProfileWithMenu(kind, calId, name);
      }
    }
  }

  /**
   * Сценарий AA-900852-001: "New share" открывает визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN";
   * после Email техника B и "Next" на шаге выбора Cal ID можно выбрать каждый Cal ID кейса.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEachCalIdSelectable({
    newShareCalIdChoicePage: page,
    expectedResult,
  }: NewShareCalIdChoiceFixtures): Promise<void> {
    const expected11 = data.expected.wizardOpened;
    const expected41 = data.expected.calIdSelectable;

    // Шаг 1: кнопка "New share".
    await page.click(page.newShareButton);

    // 1.1: визард "NEW SHARE" открыт на шаге "1. CHOOSE TECHNICIAN".
    await page.checkVisibility(page.wizard, expected11);
    await page.checkText(page.wizardTitle, formatExactText(data.wizardTitle), expected11);
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(data.chooseTechnicianStep),
      expected11,
    );

    // Шаги 2–4: Email техника B, "Next" и выбор Cal ID.
    const offered = await page.openCalIdChoice();
    await page.checkText(page.activeBreadcrumb, formatExactText(data.chooseCalIdStep), expected41);

    // 4.1: в списке столько строк, сколько Cal ID с доступным профилем вернул стенд; каждый из них
    // (и оба Cal ID кейса) выбирается кликом: до клика строка не выбрана, после — выделена и
    // отмечена галочкой.
    const calIds = [...new Set([...data.calIds.map((entry) => entry.calId), ...offered])];
    await page.checkElementCount(page.calIdItems, offered.length, expected41);
    for (const calId of calIds) {
      const row = page.getCalIdItem(calId);
      await page.checkVisibility(row, expected41);
      await page.checkClass(row, data.notSelectedRowClass, expected41);
      await page.click(row);
      await page.checkClass(row, data.selectedRowClass, expected41);
      await page.checkVisibility(page.getCalIdCheckmark(calId), expected41);
    }
    const lastCalId = String(calIds.at(-1));
    await page.checkClass(page.getCalIdItem(lastCalId), data.selectedRowClass, expectedResult);
  }
}
