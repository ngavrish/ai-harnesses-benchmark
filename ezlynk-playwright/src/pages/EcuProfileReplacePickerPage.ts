import { test, type Locator, type Request } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE } from '../testdata/ecuProfileReplace.js';
import { ECU_PROFILE_REPLACE_PICKER as data } from '../testdata/ecuProfileReplacePicker.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';

type PickerFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplacePickerFixtures.js').test>[2]
>[0];

type ScrollMetrics = { scrollHeight: number; clientHeight: number; scrollTop: number };

/** Список "Replace with" визарда "Replace profile" и подготовка профилей кейса AA-900510-001. */
/** Первая порция списка папки: адрес запроса и тело ответа. */
type ListedPortion = { url: string; body: { profiles?: Array<{ id: number; name: string }> } };

export class EcuProfileReplacePickerPage extends EcuProfileReplacePage {
  private readonly pickerProfiles = new Map<number, string>();

  private pickerSourceId: number | undefined;

  private pickerEmptyId: number | undefined;

  private replacementPosts = 0;

  /**
   * Находит точку переключателя "Create a new profile" шага 1.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит подпись переключателя "Choose from existing profiles (N profiles available)".
   * @returns Локатор подписи переключателя.
   */
  get existingToggleLabel(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-existing"] .text');
  }

  /**
   * Находит плейсхолдер пустого списка "Replace with".
   * @returns Локатор плейсхолдера.
   */
  get emptyPickerPlaceholder(): Locator {
    return this.wizardStep.locator('app-ecu-profile-picker .no-profiles');
  }

  /**
   * Находит строки списка "Replace with".
   * @returns Локатор строк списка.
   */
  get pickerRows(): Locator {
    return this.wizardStep.locator('app-ecu-profile-picker .list-item');
  }

  /**
   * Находит прокручиваемый контейнер списка "Replace with".
   * @returns Локатор контейнера со скроллом.
   */
  get pickerScroll(): Locator {
    return this.wizardStep.locator('app-ecu-profile-picker .scrollbar');
  }

  /**
   * Находит имя профиля в поле "Current profile" шага 2.
   * @returns Локатор имени текущего профиля.
   */
  get currentProfileName(): Locator {
    return this.wizardStep.locator('[test-id$="_original_name"]');
  }

  /**
   * Находит ошибку в подвале видимого шага визарда.
   * @returns Локатор текста ошибки.
   */
  get footerError(): Locator {
    return this.wizardStep.locator('app-modal-footer-error');
  }

  /**
   * Находит кнопку X видимого шага визарда.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.wizardStep.locator('app-modal-close-button');
  }

  /**
   * Находит поле "Rate" вкладки INFO.
   * @returns Локатор пары "подпись — содержимое" поля.
   */
  get rateField(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: formatExactText(data.rateKey) }),
      })
      .first();
  }

  /**
   * Находит плашку текущего рейт-тега поля "Rate".
   * @returns Локатор названия рейт-тега.
   */
  get currentRateTag(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Назначает открытому на вкладке INFO профилю рейт-тег через дропдаун поля "Rate".
   * @param tag Название рейт-тега.
   */
  async applyRateTag(tag: string): Promise<void> {
    await this.waitFor(this.currentRateTag);
    if ((await this.currentRateTag.innerText()).trim() === tag) return;
    await this.click(this.currentRateTag);
    await this.waitFor(this.rateField.locator('.rates-container_opened'));
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        data.rateTagPath.test(new URL(response.url()).pathname),
      { timeout: ECU_PROFILE_REPLACE.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    const item = this.rateField.locator('.rate-item').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }),
    });
    await this.click(item.locator('app-radio'));
    // Для расшаренного профиля стенд спрашивает подтверждение; свой нерасшаренный сохраняется сразу.
    const confirm = this.page
      .locator('app-rate-change-confirm .modal-adaptive-content-holder app-button')
      .filter({ hasText: formatExactText(data.confirmButton) });
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${tag}]`, () =>
        Promise.race([
          saved.then(() => false),
          confirm.waitFor({ timeout: ECU_PROFILE_REPLACE.apiTimeoutMs }).then(() => true),
        ]));
    if (needsConfirm) await this.click(confirm);
    const response = await test.step(`Дождаться сохранения рейт-тега [тег=${tag}]`, () => saved);
    await this.checkEqual(response.ok(), true, 'рейт-тег принят стендом');
    await this.waitFor(this.currentRateTag.filter({ hasText: formatExactText(tag) }));
  }

  /**
   * Подключает подсчёт POST-запросов замены профиля на странице.
   */
  trackReplacementPosts(): void {
    this.replacementPosts = 0;
    this.page.on('request', (request: Request) => {
      if (
        request.method() === 'POST' &&
        new URL(request.url()).pathname.includes(data.replacementPath)
      )
        this.replacementPosts++;
    });
  }

  /**
   * Дожидается загрузки строк списка "Replace with" с тайм-аутом API.
   */
  async waitForPickerRows(): Promise<void> {
    await test.step(`Дождаться строк списка [локатор=${this.pickerRows}]`, () =>
      this.pickerRows.first().waitFor({ timeout: ECU_PROFILE_REPLACE.apiTimeoutMs }));
  }

  /**
   * Прокручивает список "Replace with" так, чтобы строка оказалась в видимой области.
   * @param row Строка списка.
   */
  async scrollToPickerRow(row: Locator): Promise<void> {
    await test.step(`Прокрутить список до строки [локатор=${row}]`, () =>
      row.scrollIntoViewIfNeeded());
  }

  /**
   * Читает высоту содержимого, видимую высоту и позицию прокрутки контейнера.
   * @param locator Прокручиваемый контейнер.
   * @returns Метрики прокрутки.
   */
  async readScrollMetrics(locator: Locator): Promise<ScrollMetrics> {
    return test.step(`Прочитать метрики прокрутки [локатор=${locator}]`, () =>
      locator.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        scrollTop: element.scrollTop,
      })));
  }

  /**
   * Читает вычисленную прозрачность элемента.
   * @param locator Локатор элемента.
   * @returns Значение CSS opacity.
   */
  async readOpacity(locator: Locator): Promise<string> {
    return test.step(`Прочитать прозрачность элемента [локатор=${locator}]`, () =>
      locator.evaluate((element) => getComputedStyle(element).opacity));
  }

  /**
   * Проверяет, что элемент находится в видимой области окна.
   * @param locator Локатор проверяемого элемента.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkInViewport(locator: Locator, expectedResult?: string): Promise<void> {
    await this.verify(
      `Проверить положение элемента в окне [локатор=${locator}]`,
      () => expect(locator).toBeInViewport(),
      expectedResult,
    );
  }

  /**
   * Сохраняет "RELEASE NOTES" на открытой вкладке INFO профиля.
   * @param id Идентификатор профиля.
   * @param notes Текст release notes.
   */
  async saveReleaseNotes(id: number, notes: string): Promise<void> {
    await this.click(this.infoNotesBlock.locator('.textarea__content__controls img'));
    await this.fill(this.infoNotesBlock.locator('textarea'), notes);
    const saved = this.startApiWait('PUT', `/api/ECUProfile/${id}/ReleaseNotes`);
    await this.click(this.infoNotesBlock.locator('.textarea__content__field__actions__button-ok'));
    await this.checkEqual((await saved()).ok(), true, 'release notes сохранены стендом');
    await this.checkText(this.infoNotesText, formatExactText(notes));
  }

  /**
   * Создаёт public-профиль кейса; при сбое стенда повторяет создание один раз.
   * Стенд изредка не отвечает на POST копирования (запрос отменяется через 30 с) — это подготовка, не проверка.
   * Перед повтором удаляются профили с тем же именем: стенд отклоняет копию с занятым именем (405).
   * @param templateId Идентификатор шаблона "AAT-REAL ECMTCM public".
   * @param name Имя нового профиля.
   * @returns Идентификатор созданного профиля.
   */
  async createCaseProfile(templateId: number, name: string): Promise<number> {
    try {
      return await this.createPublicProfile(templateId, name);
    } catch (error) {
      test.info().annotations.push({ type: 'stand-retry', description: `${name}: ${error}` });
      await this.deleteProfilesNamed([name]);
      return await this.createPublicProfile(templateId, name);
    }
  }

  /**
   * Закрывает визард замены кнопкой X без подтверждения, если его шаг открыт.
   */
  async closeWizardWithoutReplacing(): Promise<void> {
    if (!(await this.wizardStep.count())) return;
    await this.click(this.wizardCloseButton);
    await this.checkElementCount(this.wizardSteps, 0);
  }

  /**
   * Удаляет профили, созданные этим прогоном кейса, по их id.
   */
  async deletePickerProfiles(): Promise<void> {
    // Только свои профили, по id: поиск по имени в списках, которые стенд отдаёт порциями, ненадёжен.
    for (const id of [...this.pickerProfiles.keys()].reverse())
      await this.deleteOwnProfileById(this.page, id);
    this.pickerProfiles.clear();
    this.pickerSourceId = undefined;
    this.pickerEmptyId = undefined;
  }

  /**
   * Удаляет профили с заданными именами из PUBLIC и DRAFT папки Cal ID.
   * @param names Имена удаляемых профилей.
   */
  async deleteProfilesNamed(names: string[]): Promise<void> {
    // Таблица грузит только первую порцию: остаток с именем в конце алфавита (например, "Z …")
    // виден лишь при обратной сортировке, поэтому папка просматривается с обоих концов.
    for (const folder of ['public', 'draft'] as const) {
      for (const direction of ['asc', 'desc'] as const) {
        let { profiles = [] } = await this.openSortedFolder(folder, direction);
        let leftover = profiles.find((profile) => names.includes(profile.name));
        while (leftover) {
          await this.deleteProfileRow(this.getProfileRowById(leftover.id));
          this.pickerProfiles.delete(leftover.id);
          ({ profiles = [] } = await this.openSortedFolder(folder, direction));
          leftover = profiles.find((profile) => names.includes(profile.name));
        }
      }
    }
  }

  /**
   * Открывает папку Cal ID и дожидается первой порции списка, отсортированного по имени в заданном
   * направлении. Приложение запоминает сортировку и игнорирует её в адресе, поэтому направление
   * переключается кликом по заголовку "Name" (не больше двух кликов).
   * @param folder Вкладка PUBLIC или DRAFT.
   * @param direction Направление сортировки по имени.
   * @returns Профили первой порции списка.
   */
  async openSortedFolder(
    folder: 'public' | 'draft',
    direction: 'asc' | 'desc',
  ): Promise<{ profiles?: Array<{ id: number; name: string }> }> {
    const apiPath = `/api/ECUProfile/list/${folder}/${ECU_PROFILE_REPLACE.calId}`;
    /**
     * Подключает ожидание очередного ответа со списком папки до действия, которое его запрашивает.
     * @returns Ответ API со списком.
     */
    const waitList = (): Promise<ListedPortion> => {
      // Первая порция (skip=0); тело читается сразу: после перехода стенд его уже не отдаёт.
      const listed = this.page
        .waitForResponse(
          (response) => {
            const url = new URL(response.url());
            return (
              url.pathname === apiPath &&
              response.ok() &&
              Number(url.searchParams.get('skip') ?? 0) === 0
            );
          },
          { timeout: ECU_PROFILE_REPLACE.apiTimeoutMs },
        )
        .then(async (response) => ({
          url: response.url(),
          body: (await response.json()) as ListedPortion['body'],
        }));
      listed.catch(() => undefined);
      return listed;
    };
    let listed = waitList();
    await this.openRoute(
      folder === 'public'
        ? ECU_PROFILE_REPLACE.routes.publicFolder
        : ECU_PROFILE_REPLACE.routes.draftFolder,
    );
    let response = await test.step(`Дождаться списка профилей [путь=${apiPath}]`, () => listed);
    for (let clicks = 0; clicks < 2; clicks += 1) {
      const sort = new URL(response.url).searchParams;
      if (sort.get('sortBy') === 'name' && (sort.get('sortDir') ?? 'asc') === direction) break;
      listed = waitList();
      await this.click(this.nameHeader);
      response =
        await test.step(`Дождаться списка профилей после сортировки [путь=${apiPath}, сортировка=${direction}]`, () =>
          listed);
    }
    const sort = new URL(response.url).searchParams;
    if ((sort.get('sortDir') ?? 'asc') !== direction)
      throw new Error(`Список ${apiPath} не отсортирован по имени (${direction})`);
    return response.body;
  }

  /** Заголовок столбца "Name" таблицы папки: клик переключает сортировку по имени. */
  get nameHeader(): Locator {
    return this.page
      .locator('app-table-header-cell .cell.cursor-pointer')
      .filter({ hasText: /^\s*Name\s*$/ });
  }

  /**
   * Выполняет Cleanup: закрывает визард без замены и удаляет профили кейса.
   */
  async cleanUpPickerCase(): Promise<void> {
    await cleanUpAll([() => this.closeWizardWithoutReplacing(), () => this.deletePickerProfiles()]);
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, свежий второй профиль, три подходящих профиля
   * и профиль с release notes, открытая вкладка INFO первого профиля.
   */
  async preparePickerCase(): Promise<void> {
    await this.logIn();
    const template = findSeededProfile(ECU_PROFILE_REPLACE.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${ECU_PROFILE_REPLACE.templateProfileName} в PUBLIC`);
    for (const name of [data.sourceName, ...data.matchNames, data.notesProfileName]) {
      const id = await this.createCaseProfile(template.id, name);
      this.pickerProfiles.set(id, name);
      if (name === data.sourceName) this.pickerSourceId = id;
    }
    // createPublicProfile завершается на INFO созданного профиля: последний — профиль с release notes.
    const notesId = [...this.pickerProfiles.keys()].pop() ?? 0;
    await this.saveReleaseNotes(notesId, data.replacementNotes);
    // Первый профиль — свой, с рейт-тегом, которого нет у других профилей: список замены пуст.
    const emptyId = await this.createCaseProfile(template.id, data.emptyName);
    this.pickerProfiles.set(emptyId, data.emptyName);
    this.pickerEmptyId = emptyId;
    await this.openProfileInfo('public', emptyId);
    await this.applyRateTag(data.emptyRateTag);
    await this.openProfileInfo('public', emptyId);
    await this.checkText(this.activeProfileTab, ECU_PROFILE_REPLACE.infoTab);
  }

  /**
   * Сценарий AA-900510-001: пустой список "Replace with" закрывается через Finish, длинный список
   * требует выбора, прокручивается и предзаполняет release notes выбранного профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplacePicker({
    pickerPage: page,
    expectedResult,
  }: PickerFixtures): Promise<void> {
    const sourceId = page.pickerSourceId;
    const emptyId = page.pickerEmptyId;
    if (sourceId === undefined || emptyId === undefined)
      throw new Error('Профили кейса не созданы');
    const titles = ECU_PROFILE_REPLACE.stepTitles;
    const replaceOption = ECU_PROFILE_REPLACE.options.replace;

    // Шаг 1: 3dot первого профиля.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.replaceMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.getMenuItem(replaceOption), data.expected.menu);

    // Шаг 2: "Replace profile".
    await page.click(page.getMenuItem(replaceOption));
    await page.checkText(page.wizardTitle, titles.option, data.expected.optionStep);
    await page.checkClass(page.creatingToggleDot, /\bchecked\b/, data.expected.optionStep);
    await page.checkText(
      page.existingToggleLabel,
      data.existingOptionLabel,
      data.expected.optionStep,
    );

    // Шаг 3: тоггл "Choose from existing profiles (0 profiles available)".
    await page.click(page.existingToggleDot);
    await page.checkClass(page.existingToggleDot, /\bchecked\b/, data.expected.existingSelected);

    // Шаг 4: "Next".
    await page.click(page.getWizardButton(data.buttons.next));
    await page.checkText(page.wizardTitle, titles.selectProfile, data.expected.emptySelectStep);
    await page.checkText(
      page.emptyPickerPlaceholder,
      data.emptyPlaceholder,
      data.expected.emptySelectStep,
    );
    await page.checkVisibility(
      page.getWizardButton(data.buttons.finish),
      data.expected.emptySelectStep,
    );

    // Шаг 5: "Finish" без запроса замены.
    page.trackReplacementPosts();
    await page.click(page.getWizardButton(data.buttons.finish));
    await page.checkElementCount(page.wizardSteps, 0, data.expected.finished);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.emptyName),
      data.expected.finished,
    );
    await page.checkEqual(
      page.replacementPosts,
      0,
      `POST-запросы ${data.replacementPath}`,
      data.expected.finished,
    );
    // Профиль не заменён: его строка по-прежнему в PUBLIC (список грузится порциями — догружаем).
    const emptyRow = page.getProfileRowById(emptyId);
    await page.openFolderAtRow('public', emptyRow);
    await page.checkElementCount(emptyRow, 1, data.expected.finished);

    // Шаг 6: вкладка INFO второго профиля.
    await page.openProfileInfo('public', sourceId);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${sourceId}/info$`),
      {},
      data.expected.sourceInfo,
    );
    await page.checkText(
      page.activeProfileTab,
      ECU_PROFILE_REPLACE.infoTab,
      data.expected.sourceInfo,
    );
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.sourceName),
      data.expected.sourceInfo,
    );

    // Шаг 7: 3dot второго профиля.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.replaceMenuDropdown, data.expected.secondMenu);
    await page.checkVisibility(page.getMenuItem(replaceOption), data.expected.secondMenu);

    // Шаг 8: "Replace profile".
    await page.click(page.getMenuItem(replaceOption));
    await page.checkText(page.wizardTitle, titles.option, data.expected.secondOptionStep);

    // Шаг 9: тоггл "Choose from existing profiles".
    await page.click(page.existingToggleDot);
    await page.checkClass(
      page.existingToggleDot,
      /\bchecked\b/,
      data.expected.secondExistingSelected,
    );

    // Шаг 10: "Next".
    await page.click(page.getWizardButton(data.buttons.next));
    await page.checkText(page.wizardTitle, titles.selectProfile, data.expected.listSelectStep);
    await page.checkText(
      page.currentProfileName,
      formatExactText(data.sourceName),
      data.expected.listSelectStep,
    );
    await page.waitForPickerRows();
    for (const name of [...data.matchNames, data.notesProfileName])
      await page.checkElementCount(page.getPickerRow(name), 1, data.expected.listSelectStep);
    await page.checkElementCount(
      page.pickerRows.filter({
        hasNot: page.page.locator('app-rate-label-name', { hasText: data.unratedLabel }),
      }),
      0,
      data.expected.listSelectStep,
    );

    // Шаг 11: "Next" без выбора профиля.
    await page.click(page.getWizardButton(data.buttons.next));
    const nextClickedAt = await page.readPageTime();
    await page.checkText(
      page.footerError,
      data.missingSelectionError,
      data.expected.missingSelection,
    );
    await page.checkText(page.wizardTitle, titles.selectProfile, data.expected.missingSelection);

    // Шаг 12: прокрутка до профиля с release notes.
    const notesRow = page.getPickerRow(data.notesProfileName);
    const before = await page.readScrollMetrics(page.pickerScroll);
    await page.checkBelow(
      before.clientHeight,
      before.scrollHeight,
      'видимая высота списка Replace with',
      data.expected.scrollable,
    );
    await page.scrollToPickerRow(notesRow);
    const after = await page.readScrollMetrics(page.pickerScroll);
    await page.checkMinimum(
      after.scrollTop,
      1,
      'позиция прокрутки списка Replace with',
      data.expected.scrollable,
    );
    await page.checkInViewport(notesRow, data.expected.scrollable);

    // Шаг 13: выбор профиля.
    await page.click(notesRow);
    await page.checkClass(notesRow, /\bcheck\b/, data.expected.picked);
    const tickOpacity = await page.readOpacity(notesRow.locator('.check-icon'));
    await page.checkEqual(
      tickOpacity,
      '1',
      'галочка выбранного профиля видна',
      data.expected.picked,
    );

    // Шаг 14: "Next" — та же кнопка шага 2: повторный клик раньше задержки app-button теряется.
    await page.waitForButtonDelay(nextClickedAt);
    await page.click(page.getWizardButton(data.buttons.next));
    await page.checkText(page.wizardTitle, titles.releaseNotes, data.expected.notesStep);
    await page.checkValue(
      page.wizardNotesInput,
      formatExactText(data.replacementNotes),
      expectedResult,
    );
  }
}
