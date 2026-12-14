const CASE_ID = 'AA-900912-001';

/** Данные кейса AA-900912-001: удаление записи "Send & Receive" из QUEUE с возвратом токенов. */
export const AUTO_LYNK_REMOVE_SEND_RECEIVE = {
  caseId: CASE_ID,
  title: 'Удаление записи с планом "Send & Receive" требует подтверждения и возвращает 10 токенов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  vin: '1FT7W2BT9BEA99004',
  /** Тип машины для Cal ID F_SUPERDUTY_1112_67LCA (6.7L): на стенде шаг 1 предлагает типы, а не Cal ID. */
  vehicleType: 'Diesel vehicles',
  plan: 'Send & Receive',
  /** Подзаголовок колонки плана за 10 токенов (колонка "4-week lynk" стоит 5). */
  planSubtitle: 'Permanent lynk',
  /** Иконка плана "Send & Receive" в строке QUEUE. */
  planIconTitle: 'Permanent lynk for Send & Receive',
  removeOption: /^\s*Remove from the queue\s*$/,
  removeModalTitle: /^\s*Confirm removal\s*$/i,
  /** Предупреждение окна "CONFIRM REMOVAL". */
  removeWarning: /will not be auto-lynked with you\.\s*Are you sure\?/,
  /** Цена записи "Send & Receive" по тексту кейса; возвращается списанная сумма (F.56). */
  priceTokens: 10,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownShown: '1.1 Открывается дропдаун с опцией "Remove from the queue".',
    modalShown: '2.1 Открывается модальное окно "CONFIRM REMOVAL" с предупреждением.',
    recordRemoved: '3.1 Запись VIN 1FT7W2BT9BEA99004 удалена.',
    tokensReturned: '3.2 На баланс возвращено 10 токенов.',
  },
};
