import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND as data } from '../testdata/ecuProfileCanCommand.js';
import { readSeededProfileId } from '../testdata/seededProfiles.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type CanCommandFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandFixtures.js').test>[2]
>[0];

type ProfileListBody = {
  countTotal?: number;
  profiles?: Array<{ id: number; name: string }>;
  folders?: Array<{ id: number; name: string }>;
};

/** Сколько ждать следующей порции списка после прокрутки страницы. */
const NEXT_PORTION_TIMEOUT_MS = 20000;
/** Запрос копирования профиля (копия попадает в DRAFT). */
const COPY_PROFILE_PATH = '/api/ECUProfile/Drafts';
/** Ожидание ответа или обрыва запроса копирования профиля (под нагрузкой — до двух минут). */
const COPY_RESPONSE_TIMEOUT_MS = 150000;
/** Размер порции списка папки: меньшая порция — последняя. */
const LIST_PAGE_SIZE = 15;
/** Попытки прокрутки, если очередная порция списка не пришла. */
const PORTION_SCROLL_ATTEMPTS = 3;
/** Попытки открыть папку, если ответ списка оборвался или не пришёл. */
const FOLDER_OPEN_ATTEMPTS = 3;
/** Сколько раз искать копию в DRAFT после обрыва ответа копирования. */
const DRAFT_LOOKUP_ATTEMPTS = 4;

/**
 * Считает загруженные записи списка папки: профили и подпапки.
 * @param body Загруженная часть списка.
 * @returns Число записей.
 */
function countListed(body: ProfileListBody): number {
  return (body.profiles?.length ?? 0) + (body.folders?.length ?? 0);
}

/**
 * Оставляет первую запись с каждым id.
 * @param items Записи списка.
 * @returns Записи без повторов.
 */
function selectUniqueById<T extends { id: number }>(items: T[]): T[] {
  const seen = new Set<number>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id) !== undefined);
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка "CAN COMMANDS" ECU-профиля, визард создания CAN-команды и подготовка копии профиля. */
export class EcuProfileCanCommandPage extends EcuProfileBinaryDownloadPage {
  private profileId: number | undefined;

  /** Последняя догрузка порций папки остановилась до конца списка: порция не пришла. */
  protected listIncomplete = false;

  private commandCreated = false;

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return (
      this.page
        .locator('app-table-body-row')
        .filter({
          has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
        })
        // Строка может попасть в две порции списка (skip сдвигается параллельными тестами): первая.
        .first()
    );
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
   * Находит модальное окно копирования профиля.
   * @returns Локатор поля "ECU Profile name" окна Copy.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит активную вкладку профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит вкладку "CAN COMMANDS" профиля.
   * @returns Локатор ссылки вкладки.
   */
  get canCommandsTab(): Locator {
    return this.page.locator('a.tab[href$="/can-commands"]');
  }

  /**
   * Находит кнопку "Accept" окна "Disclaimer" вкладки CAN-команд.
   * @returns Локатор кнопки Accept.
   */
  get disclaimerAcceptButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', 'Accept');
  }

  /**
   * Находит кнопку "+ Add command".
   * @returns Локатор кнопки добавления CAN-команды.
   */
  get addCommandButton(): Locator {
    return this.page.locator('app-button-icon.add-command-button');
  }

  /**
   * Находит визард создания CAN-команды.
   * @returns Локатор компонента визарда.
   */
  get commandWizard(): Locator {
    return this.page.locator('app-add-command-modal');
  }

  /**
   * Находит видимый шаг визарда.
   * @returns Локатор активного шага.
   */
  get activeWizardStep(): Locator {
    return this.commandWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Save").
   * @returns Локатор кнопки шага.
   */
  getStepButton(text: string): Locator {
    return this.activeWizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле ячейки строки команды на шаге "2. Add command".
   * @param column Порядковый номер колонки значения (0 — Arb id).
   * @returns Локатор поля ввода ячейки.
   */
  getLineInput(column: number): Locator {
    return this.activeWizardStep
      .locator('.line')
      .filter({
        has: this.page.locator('.line-number-cell', {
          hasText: formatExactText(data.command.lineNumber),
        }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Находит строку CAN-команды кейса в таблице вкладки.
   * @returns Локатор строки таблицы.
   */
  get commandRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.text-cell', { hasText: formatExactText(data.command.name) }),
    });
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля:
   * засеянные "AAT-REAL …" по возрастанию стоят в конце списка, по убыванию — сразу за папками.
   * Если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    const link = row.locator('.profile-name-link');
    for (let attempt = 1; attempt <= FOLDER_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(`${route}?sortBy=name&sortDir=desc`);
      await this.scrollToListRow(link);
      if ((await link.count()) > 0) return;
    }
  }

  /**
   * Открывает папку Cal ID и дожидается ответа API со списком её профилей.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили папки из ответа API.
   */
  async openFolder(folder: 'public' | 'draft'): Promise<ProfileListBody> {
    const apiPath = folder === 'public' ? data.api.publicList : data.api.draftList;
    // Под нагрузкой шлюз стенда обрывает или не отдаёт ответ списка: тогда папка открывается заново.
    for (let attempt = 1; ; attempt += 1) {
      // Слушатель ставится до перехода: перезагрузка приложения на стенде бывает дольше тайм-аута метода.
      const listLoaded = this.page.waitForResponse(
        (response) => new URL(response.url()).pathname === apiPath && response.ok(),
        { timeout: data.listTimeoutMs },
      );
      listLoaded.catch(() => undefined);
      await this.openRoute(
        folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder,
      );
      const response =
        await test.step(`Дождаться списка профилей [путь=${apiPath}, попытка=${attempt}]`, () =>
          listLoaded.catch((error: unknown) => {
            if (attempt >= FOLDER_OPEN_ATTEMPTS) throw error;
            return undefined;
          }));
      if (response) {
        const body = await this.loadFolderRest(apiPath, (await response.json()) as ProfileListBody);
        // Оборванную шлюзом порцию приложение повторно не запрашивает: папка открывается заново.
        if (!this.listIncomplete || attempt >= FOLDER_OPEN_ATTEMPTS) return body;
      }
    }
  }

  /**
   * Находит id единственного профиля с точным именем в корне папки Cal ID: засеянный профиль
   * берётся по постоянному id, остальные — из списка папки, открытой в UI.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param name Точное имя профиля.
   * @returns Идентификатор профиля.
   */
  async findFolderProfileId(folder: 'public' | 'draft', name: string): Promise<number> {
    const seeded = readSeededProfileId(folder, name);
    if (seeded !== undefined) return seeded;
    const matches = ((await this.openFolder(folder)).profiles ?? []).filter(
      (profile) => profile.name === name,
    );
    const [profile] = matches;
    if (!profile || matches.length !== 1)
      throw new Error(`Профилей "${name}" в ${folder} ${data.calId}: ${matches.length}`);
    return profile.id;
  }

  /**
   * Догружает остальные порции списка папки прокруткой страницы, как пользователь: стенд отдаёт
   * список порциями по 15, и записи других тестов в корне Cal ID вытесняют нужную строку из первой.
   * Если очередная порция не пришла, возвращает уже загруженное.
   * @param apiPath Путь API списка папки.
   * @param first Первая порция списка.
   * @returns Список со всеми загруженными профилями и папками.
   */
  async loadFolderRest(apiPath: string, first: ProfileListBody): Promise<ProfileListBody> {
    const body: ProfileListBody = {
      ...first,
      profiles: [...(first.profiles ?? [])],
      folders: [...(first.folders ?? [])],
    };
    let total = first.countTotal ?? countListed(body);
    this.listIncomplete = false;
    while (countListed(body) < total) {
      const loaded = countListed(body);
      const nextPortion = this.page.waitForResponse(
        (response) => {
          const url = new URL(response.url());
          return (
            url.pathname === apiPath &&
            response.ok() &&
            Number(url.searchParams.get('skip') ?? 0) >= loaded
          );
        },
        { timeout: NEXT_PORTION_TIMEOUT_MS },
      );
      nextPortion.catch(() => undefined);
      let portion: ProfileListBody | undefined;
      // Под нагрузкой стенд не всегда отвечает на прокрутку: список прокручивается наверх и снова
      // вниз, чтобы запрос порции ушёл повторно.
      for (let attempt = 1; attempt <= PORTION_SCROLL_ATTEMPTS && !portion; attempt += 1) {
        const pending =
          attempt === 1
            ? nextPortion
            : this.page.waitForResponse(
                (response) => {
                  const url = new URL(response.url());
                  return (
                    url.pathname === apiPath &&
                    response.ok() &&
                    Number(url.searchParams.get('skip') ?? 0) >= loaded
                  );
                },
                { timeout: NEXT_PORTION_TIMEOUT_MS },
              );
        pending.catch(() => undefined);
        await test.step(`Прокрутить список до конца [загружено=${loaded}, всего=${total}, попытка=${attempt}]`, async () => {
          if (attempt > 1) await this.page.evaluate(() => window.scrollTo(0, 0));
          await this.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        });
        portion = await pending.then(
          async (response) => (await response.json()) as ProfileListBody,
          () => undefined,
        );
      }
      if (!portion) {
        this.listIncomplete = true;
        break;
      }
      body.profiles?.push(...(portion.profiles ?? []));
      body.folders?.push(...(portion.folders ?? []));
      if (countListed(body) === loaded) break;
      // Параллельные тесты удаляют свои профили, пока список грузится: итог — по последнему ответу,
      // а неполная порция — конец списка.
      total = portion.countTotal ?? total;
      if ((portion.profiles?.length ?? 0) + (portion.folders?.length ?? 0) < LIST_PAGE_SIZE) break;
    }
    // Порции со сдвигом skip (параллельные вставки) повторяют строки: каждая запись — один раз.
    return {
      ...body,
      profiles: selectUniqueById(body.profiles ?? []),
      folders: selectUniqueById(body.folders ?? []),
    };
  }

  /**
   * Копирует профиль "AAT-REAL ECMTCM public" без открытия редактора и запоминает id копии.
   */
  async copySourceProfile(): Promise<void> {
    await this.openFolder('public');
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    this.profileId = await this.submitProfileCopy(data.profileName);
  }

  /**
   * Нажимает "Create" окна копирования и возвращает id копии. Шлюз стенда обрывает долгий ответ,
   * хотя копия создаётся: тогда id читается из строки копии в DRAFT.
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  async submitProfileCopy(name: string): Promise<number> {
    const created = this.startRequestOutcomeWait(
      this.page,
      'POST',
      COPY_PROFILE_PATH,
      COPY_RESPONSE_TIMEOUT_MS,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created().catch(() => undefined);
    if (!response) return this.readDraftIdByName(name);
    await this.checkEqual(
      response.ok(),
      true,
      `копирование профиля принято стендом [статус=${response.status()}, ответ=${response.ok() ? '' : (await response.text()).slice(0, 300)}]`,
    );
    const { id } = (await response.json()) as { id: number };
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Находит id draft-профиля по точному имени: открывает DRAFT папки Cal ID и прокручивает список до его
   * строки. После обрыва ответа копирование может завершиться позже, поэтому папка открывается
   * повторно до DRAFT_LOOKUP_ATTEMPTS раз.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async readDraftIdByName(name: string): Promise<number> {
    const row = this.getProfileRow(name);
    for (let attempt = 1; attempt <= DRAFT_LOOKUP_ATTEMPTS; attempt += 1) {
      await this.openFolderAtRow('draft', row);
      if ((await row.count()) === 0) continue;
      const testId = await row.getAttribute('test-id');
      const id = Number(testId?.replace('ecu_profile_id_', ''));
      if (Number.isInteger(id)) return id;
    }
    throw new Error(`Копия ${name} не создана`);
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; на стенде копия попадает в DRAFT, поэтому открывает её оттуда.
   */
  async openCaseProfileCanCommands(): Promise<void> {
    await this.openFolder('draft');
    await this.click(this.getProfileRow(data.profileName).locator('.profile-name-link'));
    await this.checkUrl(this.page, new RegExp(`/profile/${this.profileId}/info`));
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
    await this.checkText(this.activeProfileTab, data.initialCanTab);
  }

  /**
   * Принимает окно "Disclaimer", если оно появилось перед вкладкой CAN-команд.
   */
  async confirmDisclaimerIfShown(): Promise<void> {
    await this.waitFor(this.disclaimerAcceptButton.or(this.addCommandButton));
    if (await this.disclaimerAcceptButton.isVisible()) {
      await this.click(this.disclaimerAcceptButton);
      await this.waitFor(this.addCommandButton);
    }
    await this.checkUrl(this.page, /\/can-commands/);
  }

  /**
   * Открывает визард, заполняет шаг "1. Add command" и строку "Line 1" шага "2. Add command".
   */
  async fillCommandUntilLines(): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), data.command.name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      data.command.description,
    );
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactText(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(
      this.getLineInput(columns.indexOf(data.command.arbIdColumn)),
      data.command.arbId,
    );
    await this.fill(
      this.getLineInput(columns.indexOf(data.command.byte1Column)),
      data.command.byte1,
    );
  }

  /**
   * Выполняет Preconditions: вход, копия профиля без CAN-команд, визард на шаге "2. Add command".
   */
  async prepareCanCommandCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseProfiles();
    await this.copySourceProfile();
    await this.openCaseProfileCanCommands();
    await this.fillCommandUntilLines();
  }

  /**
   * Закрывает визард создания CAN-команды без сохранения, если он остался открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!(await this.activeWizardStep.count())) return;
    await this.click(this.activeWizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.commandWizard, 'detached');
  }

  /**
   * Удаляет созданную CAN-команду через 3dot → "Remove CAN command" → "Delete".
   */
  async removeCommandIfCreated(): Promise<void> {
    if (!this.commandCreated || this.profileId === undefined) return;
    if (!/\/can-commands/.test(this.page.url())) {
      await this.openRoute(`${data.routes.draftFolder}/profile/${this.profileId}/can-commands`);
      await this.confirmDisclaimerIfShown();
    }
    await this.hover(this.commandRow);
    await this.click(this.commandRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.removeCommandOption));
    const removed = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(data.api.canCommands) &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-modal', 'Delete'));
    await removed;
    await this.waitFor(this.commandRow, 'detached');
    this.commandCreated = false;
  }

  /**
   * Удаляет копии "AA-900396 CAN" этого варианта из папки Cal ID: чекбокс, корзина, "Delete".
   */
  async deleteCaseProfiles(): Promise<void> {
    const { profiles = [] } = await this.openFolder('draft');
    if (!profiles.some((profile) => profile.name === data.profileName)) return;
    const rows = this.getProfileRow(data.profileName);
    for (const row of await rows.all()) await this.click(row.locator('app-check-box'));
    await this.click(this.page.locator('.delete-action'));
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    await deleted;
    await this.checkElementCount(rows, 0);
  }

  /**
   * Сценарий AA-900396-001: Next на шаге "2. Add command" и Save на шаге "3. Select repeat rate".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandSave({
    canCommandPage: page,
    expectedResult,
  }: CanCommandFixtures): Promise<void> {
    // Шаг 1: Next.
    await page.click(page.getStepButton('Next'));
    await page.checkText(
      page.activeStepTitle,
      formatExactText(data.step3Title),
      data.expected.repeatRateStep,
    );

    // Шаг 2: Save на шаге "3. Select repeat rate".
    const saved = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${page.profileId}` &&
        response.ok(),
    );
    await page.click(page.getStepButton('Save'));
    await saved;
    page.commandCreated = true;
    await page.checkElementCount(page.commandWizard, 0, data.expected.wizardClosed);
    await page.checkUrl(page.page, new RegExp(`/profile/${page.profileId}/can-commands`));
    await page.checkText(page.activeProfileTab, data.createdCanTab, data.expected.canTabOpened);
    await page.checkVisibility(page.commandRow);
    await page.checkText(
      page.commandRow.locator('.text-cell').nth(1),
      formatExactText(data.command.description),
      expectedResult,
    );
  }
}
