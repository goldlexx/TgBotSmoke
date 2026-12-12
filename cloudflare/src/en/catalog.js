// GENERATED from the approved catalogs and control commit; do not edit by hand.
const validation = new Map([
  [
    "Не удалось рассчитать время уведомления.",
    "Couldn't calculate the notification time."
  ],
  [
    "Введи дату и время, например 15.11.2026 21:30, или выбери «Сейчас».",
    "Enter the date and time, for example 15.11.2026 21:30, or choose “Now”."
  ],
  [
    "Укажи дату начиная с 1900 года.",
    "Enter a date from 1900 onward."
  ],
  [
    "Такой даты или времени нет. Проверь ввод или выбери «Сейчас».",
    "That date or time doesn't exist. Check your input or choose “Now”."
  ],
  [
    "Укажи допустимое смещение UTC, например +0300.",
    "Enter a valid UTC offset, for example +0300."
  ],
  [
    "Смещение UTC не соответствует выбранному часовому поясу.",
    "The UTC offset doesn't match the selected time zone."
  ],
  [
    "Время отсутствует или неоднозначно из-за перевода часов. Выбери другое время или укажи смещение, например +0200 или +0100.",
    "The time doesn't exist or is ambiguous due to a clock change. Choose a different time or enter an offset, for example +0200 or +0100."
  ],
  [
    "Последняя сигарета не может быть в будущем.",
    "The last cigarette cannot be in the future."
  ],
  [
    "Введи число (не больше двух знаков после запятой).",
    "Enter a number (with no more than two decimal places)."
  ],
  [
    "Введи целое число.",
    "Enter a whole number."
  ],
  [
    "Введи цену и валюту через пробел, например 250 ₽ или 5,50 EUR.",
    "Enter the price and currency separated by a space, for example 250 ₽ or 5,50 EUR."
  ],
  [
    "Неизвестный пояс. Пример: Europe/Moscow или Asia/Yekaterinburg.",
    "Unknown time zone. Example: Europe/Moscow or Asia/Yekaterinburg."
  ],
  [
    "Введи время от 0:00 до 23:59, например 6:00 или 18:30.",
    "Enter a time from 0:00 to 23:59, for example 6:00 or 18:30."
  ],
  [
    "Неизвестное поле.",
    "Unknown field."
  ],
  [
    "Запись уже изменилась или недоступна. Открой историю заново.",
    "This record has already changed or is unavailable. Open your history again."
  ],
  [
    "Запись уже изменилась. Открой историю заново.",
    "This record has already changed. Open your history again."
  ],
  [
    "Начало отслеживания должно быть не позже первого срыва и не в будущем.",
    "Tracking must start no later than the first lapse and cannot start in the future."
  ],
  [
    "Проверь порядок дат. Срыв должен быть между соседними границами серий, а даты не могут быть в будущем.",
    "Check the order of the dates. The lapse must fall between the boundaries of adjacent streaks, and the dates cannot be in the future."
  ],
  [
    "Этот срыв нельзя удалить: у соседних серий разные параметры привычки. При объединении потерялись бы исторические данные. Даты и количество можно исправить.",
    "This lapse cannot be deleted: the adjacent streaks have different smoking habit settings. Merging them would lose historical data. You can edit the dates and quantity."
  ],
  [
    "Укажи количество от 1 до 10 000 или оставь его неизвестным.",
    "Enter a number from 1 to 10 000 or leave it unknown."
  ],
  [
    "Неизвестная настройка.",
    "Unknown setting."
  ],
  [
    "Последняя сигарета не может быть в будущем.",
    "The last cigarette cannot be in the future."
  ],
  [
    "Дата не может быть раньше окончания предыдущей серии.",
    "The date cannot be earlier than the end of the previous streak."
  ],
  [
    "Последняя сигарета должна быть не раньше начала срыва и не в будущем.",
    "The last cigarette must not be earlier than the start of the lapse or be in the future."
  ],
  [
    "Серия уже изменилась. Открой настройки заново.",
    "The streak has already changed. Open settings again."
  ],
  [
    "Начало срыва не может быть раньше начала текущей серии.",
    "The lapse cannot start before the beginning of the current streak."
  ]
]);
export const localizeValidation = message => message === 'Дата и время не могут быть в будущем.' ? 'The date and time cannot be in the future.' : validation.get(message) ?? message;
export const menuAliases = new Map([
  [
    "📊 My progress",
    "📊 Мой прогресс"
  ],
  [
    "🏆 Achievements",
    "🏆 Достижения"
  ],
  [
    "🆘 I want to smoke",
    "🆘 Хочу закурить"
  ],
  [
    "⚙️ Settings",
    "⚙️ Настройки"
  ],
  [
    "🫁 Recovery",
    "🫁 Восстановление"
  ],
  [
    "Back",
    "Назад"
  ],
  [
    "Cancel",
    "Отмена"
  ]
]);
export const cityAliases = new Map([
  [
    "москва",
    "Europe/Moscow"
  ],
  [
    "moscow",
    "Europe/Moscow"
  ],
  [
    "калининград",
    "Europe/Kaliningrad"
  ],
  [
    "kaliningrad",
    "Europe/Kaliningrad"
  ],
  [
    "екатеринбург",
    "Asia/Yekaterinburg"
  ],
  [
    "yekaterinburg",
    "Asia/Yekaterinburg"
  ],
  [
    "новосибирск",
    "Asia/Novosibirsk"
  ],
  [
    "novosibirsk",
    "Asia/Novosibirsk"
  ],
  [
    "владивосток",
    "Asia/Vladivostok"
  ],
  [
    "vladivostok",
    "Asia/Vladivostok"
  ],
  [
    "берлин",
    "Europe/Berlin"
  ],
  [
    "berlin",
    "Europe/Berlin"
  ]
]);
export const manualLabels = Object.freeze({"now":"Now","other":"Other","notSpecified":"Not specified","dateTime":"Enter date and time"});
export const commandDescriptions = Object.freeze({"start":"Main menu","morning":"Today's report","cancel":"Cancel current action"});
