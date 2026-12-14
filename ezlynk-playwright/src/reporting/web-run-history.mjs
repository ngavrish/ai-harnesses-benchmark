export const WEB_RUN_HISTORY = Object.freeze({
  limit: 10,
  timeZone: 'Europe/Moscow',
  locale: 'ru-RU',
  background: { red: 1, green: 1, blue: 1 },
  // Regression conditional-format fills: PASSED and FAILED.
  colors: {
    passed: { red: 0.7176471, green: 0.88235295, blue: 0.8039216 },
    failed: { red: 0.91764706, green: 0.6, blue: 0.6 },
    broken: { red: 0.91764706, green: 0.6, blue: 0.6 },
    skipped: { red: 0.4, green: 0.4, blue: 0.4 },
    unknown: { red: 0.4, green: 0.4, blue: 0.4 },
  },
  legacyColors: {
    passed: { red: 0.08, green: 0.4, blue: 0.2 },
    failed: { red: 0.7, green: 0.08, blue: 0.08 },
    broken: { red: 0.7, green: 0.08, blue: 0.08 },
    skipped: { red: 0.4, green: 0.4, blue: 0.4 },
    unknown: { red: 0.4, green: 0.4, blue: 0.4 },
  },
  legacyBackgrounds: {
    passed: { red: 0.7176471, green: 0.88235295, blue: 0.8039216 },
    failed: { red: 0.95686275, green: 0.8, blue: 0.8 },
  },
  colorTolerance: 0.005,
});

const dateFormatter = new Intl.DateTimeFormat(WEB_RUN_HISTORY.locale, {
  timeZone: WEB_RUN_HISTORY.timeZone,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const timestampPattern = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2}):(\d{2})$/;
const hyperlinkPattern = /^=HYPERLINK\("([^"]+)"\s*[,;]\s*"([^"]+)"\)$/i;

/**
 * Форматирует время завершения запуска в московском часовом поясе с точностью до секунды.
 * @param finishedAt — Время завершения в миллисекундах Unix.
 * @returns Дата и время в формате ДД.ММ.ГГГГ ЧЧ:ММ:СС.
 */
export function formatRunTimestamp(finishedAt) {
  if (!Number.isFinite(finishedAt)) throw new Error('У запуска нет времени завершения');
  const p = Object.fromEntries(
    dateFormatter.formatToParts(finishedAt).map((part) => [part.type, part.value]),
  );
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Разбирает дату из истории запусков и проверяет обратным форматированием, что дата существует.
 * @param timestamp — Дата в формате ДД.ММ.ГГГГ ЧЧ:ММ:СС по московскому времени.
 * @returns Время завершения в миллисекундах Unix.
 */
function parseTimestamp(timestamp) {
  const match = timestampPattern.exec(timestamp);
  if (!match) throw new Error('Неизвестный формат времени в истории запусков');
  const [, day, month, year, hour, minute, second] = match;
  const value = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}+03:00`);
  if (!Number.isFinite(value) || formatRunTimestamp(value) !== timestamp) {
    throw new Error('Некорректная дата в истории запусков');
  }
  return value;
}

/**
 * Проверяет, что ссылка результата использует HTTP или HTTPS и не содержит учётных данных.
 * @param url — Ссылка на результат теста.
 * @returns Исходная проверенная ссылка.
 */
function validateUrl(url) {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Некорректная ссылка на результат теста');
  }
  return url;
}

/**
 * Определяет статус по RGB с допустимой погрешностью; для текущей палитры поддерживает прежние цвета.
 * @param color — RGB-цвет сохранённого результата.
 * @param palette — Соответствие статусов цветам исходного документа.
 * @returns Статус, соответствующий цвету; неизвестный цвет вызывает ошибку.
 */
function getStatusFromColor(color, palette) {
  const status = Object.entries(palette).find(([, candidate]) =>
    ['red', 'green', 'blue'].every(
      (channel) =>
        Math.abs((color?.[channel] ?? 0) - (candidate[channel] ?? 0)) <
        WEB_RUN_HISTORY.colorTolerance,
    ),
  );
  if (!status && palette === WEB_RUN_HISTORY.colors)
    return getStatusFromColor(color, WEB_RUN_HISTORY.legacyColors);
  if (!status) throw new Error('Не удалось определить результат сохранённого запуска по цвету');
  return status[0];
}

/**
 * Читает RGB-цвет текста из нового или прежнего формата ячейки Google Sheets.
 * @param format — Формат текста ячейки или фрагмента.
 * @returns RGB-цвет либо undefined при отсутствии цвета.
 */
function getTextColor(format) {
  return format?.foregroundColorStyle?.rgbColor ?? format?.foregroundColor;
}

/**
 * Собирает запись истории с проверенной датой и безопасной ссылкой результата.
 * @param timestamp — Отображаемая дата завершения.
 * @param url — Ссылка на отчёт.
 * @param status — Статус выполнения теста.
 * @returns Запись истории с датой, Unix-временем, ссылкой и статусом.
 */
function createRunEntry(timestamp, url, status) {
  return { timestamp, finishedAt: parseTimestamp(timestamp), url: validateUrl(url), status };
}

/**
 * Читает историю из прежней ячейки со ссылкой или многострочного форматированного текста, отклоняя неизвестные форматы.
 * @param cell — Данные ячейки Google Sheets со значением и форматированием.
 * @returns Запуски, восстановленные из ячейки.
 */
export function readRunHistory(cell = {}) {
  const value = cell.userEnteredValue;
  if (!value || value.stringValue === '') return [];
  const format = cell.userEnteredFormat ?? {};
  if (value.formulaValue) {
    const match = hyperlinkPattern.exec(value.formulaValue);
    if (!match) throw new Error('Нельзя заменить неизвестную формулу истории запусков');
    const background = format.backgroundColorStyle?.rgbColor ?? format.backgroundColor;
    return [
      createRunEntry(match[2], match[1], getStatusFromColor(background, WEB_RUN_HISTORY.legacyBackgrounds)),
    ];
  }
  if (typeof value.stringValue !== 'string')
    throw new Error('История запусков должна содержать текст');
  const runs = cell.textFormatRuns ?? [];
  const singleFormat = runs[0]?.format ?? format.textFormat;
  if (
    !value.stringValue.includes('\n') &&
    singleFormat?.link?.uri &&
    ['red', 'green', 'blue'].every((channel) => getTextColor(singleFormat)?.[channel] === 1)
  ) {
    const background = format.backgroundColorStyle?.rgbColor ?? format.backgroundColor;
    return [
      createRunEntry(
        value.stringValue,
        singleFormat.link.uri,
        getStatusFromColor(background, WEB_RUN_HISTORY.colors),
      ),
    ];
  }
  let offset = 0;
  return value.stringValue.split('\n').map((timestamp) => {
    const active = runs.filter((run) => (run.startIndex ?? 0) <= offset).at(-1)?.format ?? {};
    const url = active.link?.uri ?? format.textFormat?.link?.uri;
    if (!url) throw new Error('Сохранённый запуск не содержит ссылки на отчёт');
    if (
      runs.some(
        (run) =>
          (run.startIndex ?? 0) > offset && (run.startIndex ?? 0) < offset + timestamp.length,
      )
    ) {
      throw new Error('Внутри строки запуска обнаружено несколько форматов');
    }
    const status = getStatusFromColor(
      getTextColor(active) ?? getTextColor(format.textFormat),
      WEB_RUN_HISTORY.colors,
    );
    offset += timestamp.length + '\n'.length;
    return createRunEntry(timestamp, url, status);
  });
}

/**
 * Объединяет историю по ссылкам, заменяет повторную запись актуальными данными и оставляет последние десять запусков.
 * @param cell — Ячейка с сохранённой историей.
 * @param additions — Новые записи запусков.
 * @returns История по убыванию времени завершения.
 */
export function mergeRunHistory(cell, additions) {
  const byUrl = new Map(readRunHistory(cell).map((run) => [run.url, run]));
  for (const run of additions) {
    if (!Object.hasOwn(WEB_RUN_HISTORY.colors, run.status))
      throw new Error('Неизвестный результат запуска');
    const timestamp = formatRunTimestamp(run.finishedAt);
    byUrl.set(validateUrl(run.url), { ...run, timestamp });
  }
  return [...byUrl.values()]
    .sort((a, b) => b.finishedAt - a.finishedAt || a.url.localeCompare(b.url))
    .slice(0, WEB_RUN_HISTORY.limit);
}

/**
 * Строит многострочную ячейку истории с отдельными ссылками и цветами каждого результата.
 * @param cell — Исходная ячейка для сохранения прочего форматирования.
 * @param additions — Новые записи запусков.
 * @returns Значение, формат и фрагменты текста для записи через Sheets API.
 */
export function buildRunHistoryCell(cell, additions) {
  const history = mergeRunHistory(cell, additions);
  if (!history.length) throw new Error('Нет запусков для записи в чеклист');
  const format = structuredClone(cell?.userEnteredFormat ?? {});
  format.backgroundColor = WEB_RUN_HISTORY.background;
  format.backgroundColorStyle = { rgbColor: WEB_RUN_HISTORY.background };
  format.wrapStrategy = 'WRAP';
  format.verticalAlignment = 'TOP';
  format.textFormat = { ...format.textFormat, bold: false };
  delete format.textFormat.link;
  delete format.textFormat.foregroundColor;
  delete format.textFormat.foregroundColorStyle;
  format.hyperlinkDisplayType = 'LINKED';
  let startIndex = 0;
  const textFormatRuns = history.map((run) => {
    const result = {
      startIndex,
      format: {
        bold: false,
        underline: true,
        foregroundColorStyle: { rgbColor: WEB_RUN_HISTORY.colors[run.status] },
        link: { uri: run.url },
      },
    };
    startIndex += run.timestamp.length + '\n'.length;
    return result;
  });
  return {
    userEnteredValue: { stringValue: history.map((run) => run.timestamp).join('\n') },
    userEnteredFormat: format,
    textFormatRuns,
  };
}

/**
 * Размещает историю в десяти отдельных ячейках, используя цвета результатов из исходного документа.
 * @param cells — Сохранённые ячейки истории, включая прежний формат.
 * @param additions — Новые записи запусков.
 * @returns Десять ячеек со ссылками и фоном по статусу; оставшиеся позиции пустые.
 */
export function buildRunHistoryRows(cells, additions) {
  const saved = cells.flatMap((cell) => readRunHistory(cell));
  const history = mergeRunHistory({}, [...saved, ...additions]);
  return Array.from({ length: WEB_RUN_HISTORY.limit }, (_, index) => {
    const run = history[index];
    const background = run ? WEB_RUN_HISTORY.colors[run.status] : WEB_RUN_HISTORY.background;
    return {
      userEnteredValue: { stringValue: run?.timestamp ?? '' },
      userEnteredFormat: {
        backgroundColor: background,
        backgroundColorStyle: { rgbColor: background },
        horizontalAlignment: 'LEFT',
        verticalAlignment: 'MIDDLE',
        wrapStrategy: 'CLIP',
        hyperlinkDisplayType: 'LINKED',
        textFormat: {
          bold: false,
          foregroundColorStyle: { rgbColor: WEB_RUN_HISTORY.background },
          ...(run ? { link: { uri: run.url } } : {}),
        },
      },
      textFormatRuns: run
        ? [
            {
              startIndex: 0,
              format: {
                bold: false,
                foregroundColorStyle: { rgbColor: WEB_RUN_HISTORY.background },
                link: { uri: run.url },
              },
            },
          ]
        : [],
    };
  });
}
