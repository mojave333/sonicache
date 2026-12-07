"use strict";

// Russian and English for the window. The Russian line is the key, so the rest
// of the code reads as it always did and an English build looks it up here;
// anything missing falls back to Russian rather than to an empty box.
//
// Placeholders are named: {count}, {name}. The two languages are free to put
// them in different places.

const TRANSLATIONS = {
  // Sections and chrome
  "Разделы": "Sections",
  "Загрузка": "Download",
  "Библиотека": "Library",
  "Очередь": "Queue",
  "Настройки": "Settings",
  "Загрузка (Ctrl+1)": "Download (Ctrl+1)",
  "Библиотека (Ctrl+3)": "Library (Ctrl+3)",
  "Настройки (Ctrl+4)": "Settings (Ctrl+4)",
  "Синхронизация": "Sync",
  "Музыка из библиотеки — на плеер, iPod или телефон": "The library's music, onto a player, an iPod or a phone",
  "Плеер, SD-карта, флешка": "Player, SD card, flash drive",
  "— вставьте, и они появятся здесь сами": "— plug it in and it shows up here by itself",
  "— подключите кабелем в режиме диска, iTunes не нужен": "— connect it by cable in disk mode, iTunes is not needed",
  "— по кабелю; разблокируйте телефон и выберите в уведомлении «Передача файлов»": "— by cable; unlock the phone and choose \"File transfer\" in its notification",
  "— по Wi-Fi, без кабеля: откройте «Телефон по Wi-Fi» в списке": "— over Wi-Fi, no cable: open \"Phone over Wi-Fi\" in the list",
  "Для телефона или плеера, который не виден как съёмный диск": "For a phone or a player that does not show up as a removable drive",
  "Выбрать папку…": "Choose a folder…",
  "Добавится": "Will be added",
  "Свободно": "Free",
  "Что взять": "What to take",
  "Всю библиотеку": "The whole library",
  "Все альбомы, треки и плейлисты": "All albums, tracks and playlists",
  "Выбрать": "Choose",
  "Что выбрать": "What to choose from",
  "Все альбомы, треки и плейлисты — и всё, что появится в библиотеке потом": "Every album, track and playlist, and whatever comes into the library later",
  "Как подключить телефон": "How to connect a phone",
  "Включено": "On",
  "Папка": "Folder",
  "Уже синхронизировалось": "Synced before",
  "Ещё не синхронизировалось": "Not synced yet",
  "Синхронизация: {done} из {total}": "Syncing: {done} of {total}",
  "не отключайте устройство": "do not disconnect the device",

  "Нужны для треков с возрастным ограничением: YouTube отдаёт их только после входа в аккаунт. Пока идёт загрузка, браузер лучше закрыть":
    "Needed for age-restricted tracks: YouTube only serves them to a signed-in account. Close the browser while downloading",

  // Loudness
  "Выравнивание громкости": "Loudness levelling",
  "Записывает теги ReplayGain, по которым плеер делает треки одинаково громкими. Сам звук не меняется. Такие теги читают foobar2000, MusicBee, AIMP и VLC":
    "Writes ReplayGain tags, which a player uses to play every track at the same volume. The audio itself is not changed. foobar2000, MusicBee, AIMP and VLC read these tags",
  "Ищем источник": "Looking for a source",
  "Выравниваем громкость": "Levelling the loudness",

  // Lists from a file
  "Скачать список из файла…": "Download a list from a file…",
  "В файле {name} не нашлось ни ссылок, ни названий": "{name} has neither links nor names in it",
  "Из {name} в очередь: {count}": "From {name} to the queue: {count}",
  "Из {name} в очередь: {count}, не разобрано строк: {skipped}":
    "From {name} to the queue: {count}, lines not understood: {skipped}",

  // Watching
  "Плейлисты, альбомы и исполнители под наблюдением":
    "Watched playlists, albums and artists",
  "Раз в 12 часов программа снова открывает ссылку и докачивает в ту же папку только новое. Чтобы следить за релизом, нажмите на глаз на его карточке загрузки. За исполнителем можно следить с его страницы в поиске":
    "Every 12 hours the program opens the link again and downloads only what is new, into the same folder. To watch a release, press the eye on its download card. An artist can be watched from their page in Search",
  "Проверить сейчас": "Check now",
  "Пока ни за чем не следим": "Nothing is being watched yet",
  "Следить за новыми треками": "Watch for new tracks",
  "Перестать следить": "Stop watching",
  "Следим за «{title}»": "Watching \"{title}\"",
  "Больше не следим за «{title}»": "No longer watching \"{title}\"",
  "Проверяем…": "Checking…",
  "Проверено {when}": "Checked {when}",
  "Проверено {when}, новых треков: {count}": "Checked {when}, new tracks: {count}",
  "Проверено {when}, новых треков нет": "Checked {when}, nothing new",
  "Проверяем плейлисты под наблюдением": "Checking the watched playlists",

  // Profiles
  "Профили": "Profiles",
  "Сохранить текущие настройки": "Save the current settings",
  "Запоминает папку, формат и правила имён под одним названием. Вернуть их можно одним нажатием в панели загрузки":
    "Keeps the folder, the format and the naming rules under one name, to bring back with one click in the download toolbar",
  "Например: на диск D, mp3": "For example: D drive, mp3",
  "Название профиля": "Profile name",
  "Сохранить": "Save",
  "Применить": "Apply",
  "Удалить профиль": "Delete the profile",
  "Профилей пока нет. Сохранить текущие настройки можно в разделе «Настройки»":
    "No profiles yet. The settings section saves the current ones",
  "Профиль «{name}»": "Profile \"{name}\"",
  "Профиль «{name}» сохранён": "Profile \"{name}\" saved",
  "Исполнитель - Альбом (Год)": "Artist - Album (Year)",
  "Исполнитель → Альбом (Год)": "Artist → Album (Year)",
  "Альбом (Год)": "Album (Year)",

  // Updating
  "Страница релиза": "Release page",
  "Обновить программу": "Update the program",
  "Программа скачает установщик с GitHub и сверит его хеш. Потом она закроется, обновится и откроется снова":
    "The program downloads the installer from GitHub and checks its hash. Then it closes, updates and opens again",
  "Скачиваем…": "Downloading…",
  "Скачиваем… {percent}%": "Downloading… {percent}%",
  "Проверяем хеш…": "Checking the hash…",
  "Запускаем установщик": "Starting the installer",
  "Окно сейчас закроется: установщик заменит файлы и откроет новую версию сам":
    "The window is about to close: the installer replaces the files and opens the new version itself",
  "Не получилось обновиться: {error}": "The update did not go through: {error}",

  // Download view
  "Ссылка": "Link",
  "Ссылка на трек, альбом или плейлист — или «Исполнитель - Альбом»":
    "A link to a track, album or playlist — or \"Artist - Album\"",
  "Вставить из буфера обмена": "Paste from the clipboard",
  "Формат": "Format",
  "Открыть папку": "Open the folder",
  "Скачать": "Download",
  "Проверить": "Check",
  "Режим": "Mode",
  "Только проверить, что найдётся": "Only check what would be found",
  "Загрузки": "Downloads",
  "Убрать завершённые": "Clear the finished ones",
  "Пауза": "Pause",
  "Продолжить": "Resume",
  "Остановить": "Stop",
  "Запустить": "Start",
  "Повторить": "Try again",
  "Загрузок нет": "No downloads",
  "Вставьте ссылку (Ctrl+V) или перетащите её в окно":
    "Paste a link (Ctrl+V) or drag one into the window",
  "Показать треки": "Show the tracks",
  "Скрыть треки": "Hide the tracks",
  "Прогресс": "Progress",
  "проверка": "check",
  "трек": "track",

  // Library view
  "Поиск": "Search",
  "Открыть папку в проводнике": "Open the folder in the file manager",
  "Обновить": "Refresh",
  "Удалить": "Delete",
  "Показать в проводнике": "Show in the file manager",
  "Альбомы и треки": "Albums and tracks",
  "Действия с выделенным": "Actions for the selection",
  "Название": "Title",
  "Год": "Year",
  "Треков": "Tracks",
  "Размер": "Size",
  "В папке пока нет музыки": "No music in this folder yet",
  "Ничего не найдено": "Nothing found",
  "По запросу «{query}»": "For \"{query}\"",
  "Читаем папку…": "Reading the folder…",
  "Удалить {what}?": "Delete {what}?",
  "{size} уйдёт в корзину — оттуда файлы можно вернуть.":
    "{size} goes to the trash — files can be brought back from there.",
  "Отмена": "Cancel",
  "Удалено: {count}": "Deleted: {count}",
  "Не удалось удалить: {names}": "Could not delete: {names}",
  "Добавлено в очередь: {count}": "Added to the queue: {count}",
  "Выбрано: {count} · {size}": "Selected: {count} · {size}",
  "Найдено: {shown} из {total}": "Found: {shown} of {total}",
  "Найдено: {text}": "Found: {text}",
  "{albums} {albumWord}": "{albums} {albumWord}",
  "{tracks} {trackWord}": "{tracks} {trackWord}",
  "{count} {recordWord}": "{count} {recordWord}",

  // Queue view
  "Показать": "Show",
  "Готово": "Done",
  "Трек": "Track",

  // Track and job states
  "В очереди": "Queued",
  "Ищем": "Searching",
  "Ищем везде": "Searching everywhere",
  "Качаем": "Downloading",
  "Пробуем {source}": "Trying {source}",
  "Найден": "Found",
  "Уже есть": "Already here",
  "Не найден": "Not found",
  "Ошибка": "Error",
  "Отменён": "Cancelled",
  "Отменено": "Cancelled",
  "Остановлено": "Stopped",
  "Останавливаем…": "Stopping…",
  "Читаем ссылку…": "Reading the link…",
  "читаем ссылку…": "reading the link…",
  "Всё найдено": "Everything was found",
  "Уже скачано": "Already downloaded",
  "Всё уже было скачано раньше": "All of it had been downloaded before",
  "Файл уже есть в папке": "The file is already in the folder",
  "Нет в открытом доступе на YouTube Music и SoundCloud":
    "Not openly available on YouTube Music or SoundCloud",
  "Ошибка: {message}": "Error: {message}",
  "Остановлено · {done} из {total}": "Stopped · {done} of {total}",
  "{done} из {total} · {percent}%": "{done} of {total} · {percent}%",
  "{done} из {total}": "{done} of {total}",
  "Скачано: {title}": "Downloaded: {title}",
  "Сейчас: {tracks}": "Now: {tracks}",
  "в работе: {count}": "under way: {count}",
  "Формат, папка и профили": "Format, folder and profiles",
  "Все результаты в поиске": "All results in Search",
  "В буфере ссылка: {link}": "A link in the clipboard: {link}",
  "Исполнитель": "Artist",
  "Найдено": "Found",
  "Скачано не всё: {title}": "Not all of it downloaded: {title}",
  "Не скачалось: {title}": "Did not download: {title}",
  "Не найдено: {failed}": "Not found: {failed}",
  "Не скачано: {failed}": "Not downloaded: {failed}",
  "Найдено {ok} из {total} · не найдено: {failed}":
    "Found {ok} of {total} · not found: {failed}",
  "Найдены все треки: {ok}": "Every track was found: {ok}",
  "Скачано {ok} {trackWord}": "Downloaded {ok} {trackWord}",
  "уже были: {skipped}": "already here: {skipped}",
  "не удалось: {failed}": "failed: {failed}",
  "не найдено: {failed}": "not found: {failed}",
  "из «{album}»": "from \"{album}\"",

  // Status bar
  "Проверено {done} из {total}": "Checked {done} of {total}",
  "Загружено {done} из {total}": "Downloaded {done} of {total}",
  "найдено {found} из {total}": "found {found} of {total}",
  "скачано {ok} {trackWord}": "downloaded {ok} {trackWord}",
  "осталось {eta}": "{eta} left",
  "ещё {queued} {linkWord} в очереди": "{queued} more {linkWord} queued",
  "{links} с ошибкой: {errors}": "{links} with an error: {errors}",
  "~{seconds} сек": "~{seconds} sec",
  "~{minutes} мин": "~{minutes} min",
  "~{hours} ч {minutes} мин": "~{hours} h {minutes} min",
  // Library tabs, sorting and pages
  "Альбомы": "Albums",
  "Треки": "Tracks",
  "Исполнители": "Artists",
  "Фильтр": "Filter",
  "Назад: {where}": "Back: {where}",
  "Всё сохраняется сразу, отдельная кнопка не нужна": "Everything is saved at once, there is no button for it",
  "Разделы настроек": "Settings sections",
  "Куда сохранять": "Where music goes",
  "Звук и тексты": "Sound and lyrics",
  "Слежение и фон": "Watching and background",
  "Что дописывается к каждому скачанному треку": "What every downloaded track gets besides its sound",
  "Где ещё лежит ваша музыка": "Where else your music is",
  "Показывать в Discord, что играет": "Show on Discord what plays",
  "В профиле появится «Слушает» с названием трека, исполнителем и обложкой альбома. На паузе статус пропадает. Нужен запущенный Discord на этом компьютере":
    "Your profile shows \"Listening to\" with the track, the artist and the album's cover. It goes away while paused. Discord must be running on this computer",
  "Новые треки приходят сами, без вашего участия": "New tracks arrive by themselves",
  "Папка, формат и имена под одним названием, на один щелчок": "A folder, a format and names under one name, a click away",
  "Так будет выглядеть альбом:": "An album will look like this:",
  "Удалить (Delete)": "Delete (Delete)",
  "Уже в библиотеке": "Already in the library",
  "В библиотеке": "In the library",
  "в библиотеке": "in the library",
  "Скачать ещё раз": "Download again",
  "Показать все жанры": "Show all genres",
  "В жанре «{genre}»": "In the genre “{genre}”",
  "Вид": "View",
  "Список": "List",
  "Докачать недостающее": "Fetch what is missing",
  "Следить": "Watch",
  "Следим": "Watching",
  "Время": "Time",
  "Треки альбома": "Album tracks",
  "по добавлению": "by date added",
  "по названию": "by title",
  "по исполнителю": "by artist",
  "по году": "by year",
  "по числу треков": "by track count",
  "по размеру": "by size",
  "по альбому": "by album",
  "по длительности": "by length",
  "по имени": "by name",
  "по числу альбомов": "by album count",
  "Без исполнителя": "No artist",
  "Диск {number}": "Disc {number}",
  "нет в папке": "not in the folder",
  "Ещё {count} {trackWord} нет в папке": "{count} more {trackWord} not in the folder",
  "{count} {albumWord}": "{count} {albumWord}",
  "{count} {trackWord}": "{count} {trackWord}",
  "{count} {artistWord}": "{count} {artistWord}",
  "{minutes} мин": "{minutes} min",
  "{hours} ч {minutes} мин": "{hours} h {minutes} min",
  "{value} КБ": "{value} KB",
  "{value} МБ": "{value} MB",
  "{value} ГБ": "{value} GB",

  // Settings
  "Тема": "Theme",
  "Как в системе": "As in the system",
  "Светлая": "Light",
  "Тёмная": "Dark",
  "Язык": "Language",
  "Русский": "Русский",
  "English": "English",
  "Треков одновременно": "Tracks at once",
  "Чем больше, тем быстрее, но YouTube может начать ограничивать скорость":
    "More is faster, but YouTube may start to slow the downloads",
  "Больше": "More",
  "Меньше": "Fewer",
  "Папки альбомов": "Album folders",
  "Как называть папку альбома внутри папки для музыки":
    "How to name an album's folder inside the music folder",
  "Исполнитель - Альбом (Год)": "Artist - Album (Year)",
  "Исполнитель → Альбом (Год)": "Artist → Album (Year)",
  "Альбом (Год)": "Album (Year)",
  "Имена файлов": "File names",
  "Номер и название есть в имени всегда. Варианты отличаются тем, когда в него попадает исполнитель":
    "The number and title are always in the name. The choices differ in when the artist is added",
  "01. Название (исполнитель только у гостей)":
    "01. Title (artist only for guests)",
  "01. Исполнитель - Название": "01. Artist - Title",
  "01. Название": "01. Title",
  "Ограничение скорости": "Speed limit",
  "Чтобы загрузка не занимала весь канал": "So a download does not take the whole line",
  "Без ограничения": "No limit",
  "500 КБ/с": "500 KB/s",
  "1 МБ/с": "1 MB/s",
  "2 МБ/с": "2 MB/s",
  "5 МБ/с": "5 MB/s",
  "10 МБ/с": "10 MB/s",
  "Прокси": "Proxy",
  "Через него идут поиск и загрузка. Например:":
    "Searches and downloads go through it. For example:",
  "или": "or",
  ". Если поле пустое, работают настройки системы":
    ". When it is empty, the system's settings apply",
  "Cookies из браузера": "Cookies from a browser",
  "Не использовать": "Do not use any",
  "В буфере обмена пусто. Скопируйте ссылку на альбом или трек: «Поделиться» → «Копировать ссылку».":
    "The clipboard is empty. Copy a link to an album or a track: \"Share\" → \"Copy link\".",
  "Всё необходимое установлено": "Everything needed is installed",
  "Не хватает компонентов": "Components are missing",
  "ffmpeg, Deno или Node.js, yt-dlp-ejs": "ffmpeg, Deno or Node.js, yt-dlp-ejs",
  "YouTube часто меняется. Если загрузки перестали работать, сначала обновите Sonicache":
    "YouTube changes often. If downloads stop working, update Sonicache first",
  "Звук скачивает yt-dlp. Он обновляется вместе с Sonicache":
    "yt-dlp downloads the audio. It is updated together with Sonicache",
  "Этой сборке {days} {dayWord}, а YouTube за такое время обычно что-то меняет. Если загрузки перестали работать, обновите Sonicache":
    "This build is {days} {dayWord} old, and YouTube usually changes something in that time. If downloads stop working, update Sonicache",
  "Доступ к сервисам": "Access to the services",
  "Проверяет, открываются ли из этой сети Spotify, YouTube и SoundCloud и есть ли на компьютере прокси VPN-клиента":
    "Checks whether Spotify, YouTube and SoundCloud open from this network, and whether a VPN client runs a proxy on this computer",
  "Spotify: плеер открывается":
    "Spotify: the player opens",
  "Spotify: плеер закрыт для этой сети. Альбомы и треки соберутся со страниц-превью, а из плейлиста только первые 30 треков":
    "Spotify: the player is closed to this network. Albums and tracks are read from the preview pages, but only the first 30 tracks of a playlist",
  "Spotify: не открывается. Вставляйте ссылки из Apple Music, Deezer или YouTube Music либо пишите «Исполнитель - Альбом»":
    "Spotify: does not open. Paste links from Apple Music, Deezer or YouTube Music, or write \"Artist - Album\"",
  "YouTube: открывается":
    "YouTube: opens",
  "YouTube: не открывается. Звук будет только с SoundCloud, а там есть не всё":
    "YouTube: does not open. The audio can only come from SoundCloud, which does not have everything",
  "SoundCloud: открывается":
    "SoundCloud: opens",
  "SoundCloud: не открывается":
    "SoundCloud: does not open",
  "плеер открывается": "the player opens",
  "только страницы-превью": "only the preview pages",
  "не открывается": "does not open",
  "Прокси {client}: {url}. Spotify через него: {state}":
    "{client} proxy: {url}. Spotify through it: {state}",
  "включён": "in use",
  "Использовать": "Use it",
  "Использовать и повторить": "Use it and try again",
  "Тексты песен": "Lyrics",
  "Тексты берутся из LRCLIB. Обычный записывается в теги, его покажут плеер и телефон. Синхронный сохраняется в файл .lrc рядом с треком, и плееры прокручивают его вместе с песней":
    "Lyrics come from LRCLIB. Plain lyrics go into the tags, where a player or a phone shows them. Synced lyrics are saved to an .lrc file beside the track, and players scroll them along with the song",
  "Дописать теги": "Fill in tags",
  "несколько секунд": "a few seconds",
  "{progress} · ещё {eta}": "{progress} · {eta} left",
  "Папка для музыки": "Music folder",
  "В iTunes": "To iTunes",
  "→ Скопировано в iTunes: {name}": "→ Copied to iTunes: {name}",
  "! Не удалось скопировать в iTunes: {error}": "! Failed to copy to iTunes: {error}",
  "Другие папки с музыкой": "Other music folders",
  "Библиотека покажет музыку и из этих папок. Файлы остаются там, где лежат":
    "The library shows the music in these folders too. The files stay where they are",
  "Добавить папку…": "Add a folder…",
  "Убрать из библиотеки": "Remove from the library",
  "Исполнитель, альбом или трек": "Artist, album or track",
  "Найдите, что скачать": "Find something to download",
  "Ищем…": "Searching…",
  "Поиск не удался": "The search failed",
  "Каталог: {service}": "Catalogue: {service}",
  "Альбом": "Album",
  "Сингл": "Single",
  "Сборник": "Compilation",
  "В очереди": "Queued",
  "Читаем список треков…": "Reading the tracklist…",
  "Сейчас играет": "Now playing",
  "Назад (Esc)": "Back (Esc)",
  "Во весь экран": "Full screen",
  "Выйти из полноэкранного режима": "Leave full screen",
  "{kbps} кбит/с": "{kbps} kbit/s",
  "{khz} кГц": "{khz} kHz",
  "Моно": "Mono",
  "Назад": "Back",
  "Предыдущий": "Previous",
  "Следующий": "Next",
  "Играть вперемешку": "Shuffle",
  "Слушать всю библиотеку вперемешку": "Shuffle the whole library",
  "Играть по порядку": "Play in order",
  "Повторять очередь": "Repeat the queue",
  "Повторять этот трек": "Repeat this track",
  "Не повторять": "Don't repeat",
  "Позиция": "Position",
  "Текст песни": "Lyrics",
  "Без звука": "Mute",
  "Со звуком": "Unmute",
  "Громкость": "Volume",
  "Закрыть плеер": "Close the player",
  "Слушать": "Play",
  "Не получилось сыграть «{title}»": "Could not play \"{title}\"",
  "Ищем текст…": "Looking for the lyrics…",
  "Текста для этой песни не нашлось": "No lyrics found for this song",
  "Скачать дискографию": "Download the discography",
  "Скачать дискографию: {count}": "Download the discography: {count}",
  "Следить за новыми релизами": "Watch for new releases",
  "Следим за новыми релизами": "Watching for new releases",
  "Новые альбомы, EP и синглы скачаются сами: раз в 12 часов программа смотрит, что вышло":
    "New albums, EPs and singles download by themselves: every 12 hours the program looks at what came out",
  "Читаем релизы…": "Reading the releases…",
  "{count} {releaseWord}": "{count} {releaseWord}",
  "поклонников: {count}": "fans: {count}",
  "Синглы и EP": "Singles and EPs",
  "Сборники": "Compilations",
  "Проверено {when}, новых релизов: {count}": "Checked {when}, new releases: {count}",
  "Проверено {when}, новых релизов нет": "Checked {when}, no new releases",
  "исполнитель": "artist",
  "Работать в фоне после закрытия окна": "Keep running when the window is closed",
  "Если идут загрузки или что-то под наблюдением, закрытое окно сворачивается в значок у часов. Загрузки доходят до конца, проверки идут по расписанию. Чтобы выйти, выберите «Выход» в меню значка":
    "While something downloads or is watched, closing the window leaves an icon by the clock. Downloads run to the end and checks keep their schedule. To quit, choose Quit in the icon's menu",
  "Уведомления о завершении": "Notify when done",
  "Сообщает, что загрузки закончились, если окно свёрнуто, закрыто или спрятано под другими":
    "Says the downloads have finished when the window is minimized, closed or behind other windows",
  "Добро пожаловать в Sonicache": "Welcome to Sonicache",
  "Показывает музыку из ваших папок и играет её.": "Shows the music in your folders and plays it.",
  "Ищет исполнителей и альбомы, показывает новинки и чарт.": "Searches artists and albums, and shows what is new and the chart.",
  "Принимает ссылку или название, находит запись в открытом доступе и сохраняет с тегами, обложкой и текстом песни.":
    "Takes a link or a name, finds the recording in open sources and saves it with its tags, cover and lyrics.",
  "Музыка будет здесь": "The music goes here",
  "Изменить…": "Change…",
  "Формат, названия файлов, прокси и остальное — в настройках.": "The format, file names, proxy and the rest are in Settings.",
  "Начать": "Start",
  "Дописать жанры, обложки, тексты и недостающие теги, ничего не скачивая заново":
    "Fill in genres, covers, lyrics and missing tags, downloading nothing again",
  "Дописываем теги: {done} из {total} · {title}": "Filling in tags: {done} of {total} · {title}",
  "Дописать теги во всю библиотеку?": "Fill in tags across the whole library?",
  "Жанры, годы, обложки и тексты допишутся туда, где их нет: {count} {recordWord}. Уже записанное не меняется, ничего не скачивается заново.":
    "Genres, years, covers and lyrics go where they are missing: {count} {recordWord}. Nothing already written is changed, and nothing is downloaded again.",
  "Дописать": "Fill in",
  "Дописано: файлов {files}, обложек {covers}, текстов {lyrics}":
    "Filled in: {files} files, {covers} covers, {lyrics} lyrics",
  "не нашлись в каталогах: {names}": "not found in the catalogues: {names}",
  "Дописывать нечего: всё уже на месте": "Nothing to fill in: everything is there already",
  "Остановлено. {text}": "Stopped. {text}",
  "Дописываем…": "Filling in…",
  "Зеркало Spotify": "Spotify relay",
  "Помогает открыть релизы, которые Spotify не показывает в вашей стране. Запрос к Spotify отправляется с сервера во Франкфурте":
    "Opens releases that Spotify does not show in your country. The request to Spotify is sent from a server in Frankfurt",
  "Зеркало Spotify: работает":
    "Spotify relay: works",
  "Зеркало Spotify: не отвечает":
    "Spotify relay: does not answer",
  "Зеркало Spotify: не задано":
    "Spotify relay: not set",
  "Spotify: плеер закрыт для этой сети, но релизы целиком приходят через зеркало":
    "Spotify: the player is closed to this network, but whole releases come through the relay",
  "На компьютере работает {client}: через его прокси Spotify открывается":
    "{client} is running on this computer, and Spotify opens through its proxy",
  "На этом компьютере не нашлось прокси VPN-клиента. VPN в режиме TUN или «системного прокси» программа использует сама. В других режимах впишите адрес прокси выше":
    "No VPN client's proxy was found on this computer. The program uses a VPN in TUN or system-proxy mode by itself. In other modes, enter the proxy address above",
  "Журнал работы": "Log",
  "Здесь записаны подробности загрузок и ошибок. Журнал никуда не отправляется":
    "Details of downloads and errors are written here. The log is not sent anywhere",
  "Открыть": "Open",
  "Скопировать отчёт": "Copy the report",
  "Скопировано": "Copied",
  "Не удалось скопировать": "Could not copy",
  "Отчёт скопирован в буфер обмена": "The report is on the clipboard",
  "Не удалось скопировать отчёт": "The report could not be copied",
  "О программе": "About",
  "Доступна версия {version}": "Version {version} is available",
  "Названия, обложки и номера треков программа берёт со страницы по ссылке. Звук берётся оттуда же, если он там в открытом доступе, а иначе с YouTube Music или SoundCloud":
    "Titles, covers and track numbers come from the page behind the link. The audio comes from there too when it is openly available, and otherwise from YouTube Music or SoundCloud",
  "Папка для музыки: {folder}": "Music folder: {folder}",
  "{folder}\nНажмите, чтобы выбрать другую папку": "{folder}\nClick to choose another folder",

  // Messages
  "Вставьте ссылку на альбом, сингл или трек — или напишите, что искать: «Исполнитель - Альбом».":
    "Paste a link to an album, a single or a track — or write what to look for: \"Artist - Album\".",
  "Интерфейс не запустился: {error}": "The interface did not start: {error}",
  "Загрузка на паузе": "The download is paused",
  "Загрузка продолжается": "The download continues",
  "m4a — AAC 256 кбит/с из полной дорожки, до 20 кГц. Подходит почти всем плеерам":
    "m4a — AAC 256 kbit/s from the full-band stream, up to 20 kHz. Almost every player takes it",
  "mp3 — 320 кбит/с из полной дорожки, до 20 кГц. Играет везде, включая магнитолы":
    "mp3 — 320 kbit/s from the full-band stream, up to 20 kHz. Plays anywhere, car stereos included",
  "opus — дорожка YouTube как есть, без перекодирования. Понимают его не все плееры":
    "opus — YouTube's stream as it is, no re-encoding. Not every player understands it",
  // The player: the queue, the playlists, the equaliser, the listens
  "Плейлисты": "Playlists",
  "Новый плейлист": "New playlist",
  "Новый плейлист…": "New playlist…",
  "Сохранить как плейлист": "Save as a playlist",
  "Плеер": "Player",
  "Как звучит музыка и кто узнаёт, что вы слушаете": "How the music sounds, and who hears what you play",
  "Альбомы без пауз": "Albums without gaps",
  "Следующий трек альбома начинается ровно там, где кончился предыдущий. Концертные записи и альбомы, где песни перетекают одна в другую, звучат как на диске": "The next track of an album starts exactly where the last one ended. Live recordings and albums whose songs run into each other sound as they do on the record",
  "Плавный переход": "Crossfade",
  "Конец трека затихает, пока начинается следующий. Альбом, который играет по порядку, идёт без перехода": "A track's end fades out while the next one begins. An album played in its own order goes on without it",
  "Эквалайзер": "Equalizer",
  "Эквалайзер включён": "Equalizer on",
  "Настроить…": "Adjust…",
  "Настройка": "Preset",
  "Подключить": "Connect",
  "Отключить": "Disconnect",
  "Играть следующим": "Play next",
  "Добавить в очередь": "Add to queue",
  "Добавить в плейлист…": "Add to playlist…",
  "Открыть альбом": "Open the album",
  "Убрать из плейлиста": "Remove from playlist",
  "Открыть плейлист .m3u8 из другого плеера": "Open an .m3u8 playlist from another player",
  "Открыть плейлист .m3u8": "Open an .m3u8 playlist",
  "Слушать вперемешку": "Play shuffled",
  "Переименовать": "Rename",
  "Сменить обложку": "Change cover",
  "Вернуть обложку по умолчанию": "Restore the default cover",
  "Обложка плейлиста изменена": "Playlist cover changed",
  "Обложка плейлиста возвращена": "Playlist cover restored",
  "Сохранить как .m3u8 для других плееров": "Save as .m3u8 for other players",
  "Сохранить как .m3u8": "Save as .m3u8",
  "Удалить плейлист": "Delete playlist",
  "Токен из настроек профиля": "Token from your profile settings",
  "Токен ListenBrainz": "ListenBrainz token",
  "Очередь (Q)": "Queue (Q)",
  "Сохранить очередь как плейлист": "Save the queue as a playlist",
  "Убрать всё, что дальше": "Clear what comes next",
  "Закрыть (Esc)": "Close (Esc)",
  "Закрыть": "Close",
  "Свернуть": "Minimize",
  "Развернуть": "Maximize",
  "Восстановить": "Restore",
  "Действия с треком": "Track actions",
  "В какой плейлист": "Which playlist",
  "Читаем плейлисты…": "Reading the playlists…",
  "Плейлистов пока нет": "No playlists yet",
  "Создайте свой или добавьте треки правым щелчком: «Добавить в плейлист». Плейлист .m3u8 из другого плеера тоже подойдёт": "Make one, or right-click tracks and choose \"Add to playlist\". An .m3u8 playlist from another player works too",
  "{hertz} Гц": "{hertz} Hz",
  "Своя": "Custom",
  "своя": "custom",
  "Включён: {preset}": "On: {preset}",
  "Выключен": "Off",
  "Очередь от {date}": "Queue of {date}",
  "Убрать из очереди": "Remove from queue",
  "дальше {count} {trackWord}": "{count} {trackWord} to come",
  "дальше ничего": "nothing to come",
  "Альбома этого трека нет в библиотеке": "This track's album is not in the library",
  "Создать": "Create",
  "Плейлист «{name}»: {count}": "Playlist \"{name}\": {count}",
  "Плейлист {number}": "Playlist {number}",
  "Плейлист": "Playlist",
  "Сохранено: {path}": "Saved: {path}",
  "Название плейлиста": "Playlist name",
  "Удалить плейлист «{name}»?": "Delete the playlist \"{name}\"?",
  "Сами треки останутся в библиотеке": "The tracks themselves stay in the library",
  "Добавлено в «{name}»: {count}": "Added to \"{name}\": {count}",
  "{seconds} с": "{seconds} s",
  "нет": "off",
  " · ждут отправки: {count}": " · waiting to be sent: {count}",
  "Прослушивания уходят в профиль {name}": "Listens go to the profile {name}",
  "Отправляет прослушанные треки в ваш профиль Last.fm. Подключение откроет страницу Last.fm, где нужно разрешить доступ": "Sends the tracks you listen to to your Last.fm profile. Connecting opens Last.fm's page, where you allow access",
  "Открытая замена Last.fm. Токен — на странице listenbrainz.org/settings": "The open alternative to Last.fm. The token is on listenbrainz.org/settings",
  "Жду разрешения на Last.fm…": "Waiting for Last.fm…",
  "Last.fm подключён: {name}": "Last.fm connected: {name}",
  "ListenBrainz подключён: {name}": "ListenBrainz connected: {name}",
  "по прослушиваниям": "by plays",
  "по изменению": "by last change",
  "Ровно": "Flat",
  "Больше баса": "More bass",
  "Больше высоких": "More treble",
  "Голос": "Vocal",
  "Рок": "Rock",
  "Электроника": "Electronic",
  "Акустика": "Acoustic",
  "Тихо, но разборчиво": "Quiet but clear",
  "«{title}» заиграет следующим": "\"{title}\" plays next",
  "«{title}» в очереди": "\"{title}\" is in the queue",
  "Заиграют следующими: {count}": "Playing next: {count}",
  "По последнему прослушиванию": "Latest first",
  "По числу прослушиваний": "Most played first",
  "Часто слушаю": "Most played",
  "Шрифт названий": "Font for titles",
  "Им набраны заголовки, названия альбомов и вкладки. Мелкий текст остаётся системным, чтобы легко читался": "Headings, album titles and tabs are set in it. Small text stays in the system font, which reads easily",
  "Картинки на пустых экранах": "Pictures on empty screens",
  "Что показывать, пока список пуст": "What to show while a list is empty",
  "Рисунок мелком": "Crayon drawing",
  "ASCII-арт": "ASCII art",
  "Только текст": "Words only",
  // The song the faces are shown on
  "Джан": "In Rainbows",
  "Жарок · 2017": "Radiohead · 2007",
  "Продвинутые": "Advanced",
  "Каталог (Ctrl+2)": "Catalogue (Ctrl+2)",
  "Каталог": "Catalogue",
  "Поиск в каталоге": "Search the catalogue",
  "Новое у ваших исполнителей": "New from your artists",
  "Популярные альбомы": "Popular albums",
  "Популярные треки": "Popular tracks",
  "Популярные исполнители": "Popular artists",
  "Выбор редакции": "Editors' picks",
  "чарт Deezer": "Deezer chart",
  "Все": "All",
  "Загружаем каталог…": "Loading the catalogue…",
  "Каталог сейчас недоступен": "The catalogue is not available right now",
  "Жанры": "Genres",
  "Ещё от {artist}": "More by {artist}",
  "Главная": "Home",
  "Обновить подборки (F5)": "Refresh the rows (F5)",
  "Обновить подборки": "Refresh the rows",
  "Недавно слушали": "Recently played",
  "Лучший результат": "Top result",
  "Всё": "All",
  "Что показать": "What to show",
  "Ещё": "More",
  "Музыки пока нет": "No music yet",
  "Новое": "New",
  "Не хватает треков: {count}": "Tracks missing: {count}",
  "Скорость, сеть и журнал: трогать, когда что-то не работает": "Speed, network and the log: for when something does not work",
  "Установлено через Scoop. Обновите командой scoop update sonicache": "Installed with Scoop. Update it with scoop update sonicache",
  "Установлено из AUR. Обновите пакет sonicache-bin, например командой yay -Syu sonicache-bin":
    "Installed from the AUR. Update the sonicache-bin package, for example with yay -Syu sonicache-bin",
  "Счётчик": "Plays",
  // Settings (General, Download & iTunes)
  "Основные": "General",
  "Язык программы": "App language",
  "Меняется сразу, перезапуск не нужен": "Takes effect right away, no restart needed",
  "Формат, папка для музыки и имена файлов": "Format, music folder and file names",
  "Что делать со скачанными треками, если на компьютере есть iTunes": "What to do with downloaded tracks when iTunes is installed",
  "Не добавлять в iTunes": "Do not add to iTunes",
  "Треки лежат только в папке для музыки": "Tracks stay only in your music folder",
  "Сохранять у себя и копию в iTunes": "Keep in your folder and copy to iTunes",
  "Треки остаются в папке для музыки, а копия сама появляется в медиатеке iTunes. Удобно, чтобы потом перенести их на iPhone или iPod":
    "Tracks stay in your music folder, and a copy appears in the iTunes library. Handy for syncing to an iPhone or iPod",
  "Сохранять только в iTunes": "Save only to iTunes",
  "Треки сразу уходят в медиатеку iTunes, отдельной копии не остаётся. iTunes сам разложит их по своим папкам":
    "Tracks go straight into the iTunes library with no separate copy. iTunes organizes them into its own folders",
  "iTunes принимает только mp3 и m4a: если выбран opus, формат сменится на mp3":
    "iTunes only accepts mp3 and m4a: if opus is selected, the format switches to mp3",
  "iTunes не принимает opus": "iTunes does not accept opus",
  "Формат сменён на mp3: iTunes не принимает opus": "Format switched to mp3: iTunes does not accept opus",
  "Куда сохранять музыку": "Where to save music",
  "В свою папку": "My folder",
  "В папку + iTunes": "Folder + iTunes",
  "Только в iTunes": "iTunes only",
  "Треки лежат только в вашей папке. iTunes не затрагивается":
    "Tracks stay only in your folder. iTunes is not touched",
  "Треки остаются в вашей папке, а копия сразу появляется в медиатеке iTunes":
    "Tracks stay in your folder, and a copy appears in your iTunes library",
  "Треки сразу уходят в медиатеку iTunes без отдельной копии":
    "Tracks go straight into your iTunes library with no separate copy",
  // Notification sound, Tag Editor & Drag-and-drop
  "Звук уведомления": "Notification sound",
  "Встроенный сигнал при завершении загрузок": "Built-in chime when downloads finish",
  "Стандартный звук уведомлений системы": "System default notification sound",
  "Выберите WAV-файл на компьютере": "Choose a WAV file on your computer",
  "Уведомление появляется без звука": "Notification appears silently",
  "Встроенный": "Built-in",
  "Системный": "System",
  "Свой файл…": "Custom file…",
  "Выбрать…": "Choose…",
  "Сведения (теги)…": "Get Info (Tags)…",
  "Сведения о треке": "Track Info",
  "Сведения": "Get Info",
  "Сменить обложку…": "Change artwork…",
  "Исполнитель альбома": "Album artist",
  "Трек №": "Track #",
  "Диск №": "Disc #",
  "Выберите трек или включите воспроизведение": "Select a track or start playback first",
  "На «{name}» уже синхронизируется вся библиотека": "\"{name}\" already syncs the whole library",
  "Добавлено на «{name}»: {title}": "Added to \"{name}\": {title}",
  "Не удалось сохранить теги": "Could not save tags",
  "Теги сохранены": "Tags saved",
  "Файл не найден": "File not found",
  "{count} {timesWord}": "{count} {timesWord}",
  "{count} {playlistWord}": "{count} {playlistWord}",
  "Здесь появятся треки, когда вы их послушаете": "Tracks show up here once you have listened to them",
  "Пока пусто. Треки добавляются правым щелчком в альбоме, во вкладке «Треки» или в библиотеке": "Empty for now. Tracks are added with a right click on an album's page, in the Tracks tab or in the library",
  // Devices
  "Устройства": "Devices",
  "Выбрать папку": "Choose a folder",
  "Свободно {free} из {total}": "{free} free of {total}",
  "Вся библиотека": "The whole library",
  "Пережимать в MP3": "Convert to MP3",
  "Для плееров, которые не играют opus и m4a, и чтобы больше влезло. Файлы в библиотеке не меняются":
    "For players that do not play opus or m4a, and to fit more. The files in the library stay as they are",
  "Для пережатия нужен ffmpeg": "Converting needs ffmpeg",
  "Битрейт MP3": "MP3 bitrate",
  "128 кбит/с": "128 kbit/s",
  "192 кбит/с": "192 kbit/s",
  "256 кбит/с": "256 kbit/s",
  "320 кбит/с": "320 kbit/s",
  "{chosen} из {total}": "{chosen} of {total}",
  "Синхронизировать": "Sync",
  "Убрать из списка": "Remove from the list",
  "По кабелю · папка Music/Sonicache": "By cable · the Music/Sonicache folder",
  "iPod · {root}": "iPod · {root}",
  "iPod играет только mp3 и m4a: остальное пережимается всегда. Включите, чтобы пережимать и m4a":
    "An iPod plays only mp3 and m4a: anything else is always converted. Turn this on to convert m4a too",
  "iPod не сыграет без ffmpeg: {count}": "the iPod cannot play without ffmpeg: {count}",
  // Phones over Wi-Fi
  "Телефон по Wi-Fi": "Phone over Wi-Fi",
  "iPhone и Android слушают библиотеку по домашней сети": "An iPhone or an Android phone plays the library over the home network",
  "Открыть библиотеку по Wi-Fi": "Open the library over Wi-Fi",
  "Пока включено и Sonicache открыт, телефоны в этой сети могут слушать библиотеку с логином и паролем ниже":
    "While this is on and Sonicache is open, phones on this network can play the library with the login and password below",
  "Адрес сервера": "Server address",
  "Логин": "Login",
  "Пароль": "Password",
  "Скопировать": "Copy",
  "Новый пароль": "New password",
  "Как подключить телефон": "How to connect a phone",
  "Поставьте на телефон плеер, который умеет Subsonic: на iPhone — Amperfy (бесплатно), на Android — Ultrasonic (бесплатно) или Symfonium.":
    "Install a player that speaks Subsonic: Amperfy (free) on an iPhone, Ultrasonic (free) or Symfonium on Android.",
  "Добавьте в нём сервер Subsonic с адресом, логином и паролем отсюда.":
    "Add a Subsonic server in it with the address, login and password from here.",
  "Альбомы и плейлисты, которые нужны без сети, скачайте в самом плеере.":
    "Download the albums and playlists you want without a network in the player itself.",
  "Телефон и компьютер должны быть в одной сети Wi-Fi, а Sonicache — открыт: его можно свернуть в область уведомлений. Если Windows спросит про брандмауэр, разрешите доступ в частных сетях.":
    "The phone and the computer have to be on the same Wi-Fi network, and Sonicache open: it can be left in the notification area. If Windows asks about the firewall, allow access on private networks.",
  "вкл": "on",
  "Компьютер не подключён к сети": "The computer is not connected to a network",
  "Сменить пароль?": "Change the password?",
  "Телефоны, подключённые со старым паролем, перестанут слушать, пока в плеере не введут новый.":
    "Phones connected with the old password stop playing until the new one is typed into the player.",
  "Сменить": "Change",
  "Скопировано: {text}": "Copied: {text}",
  "Считаем…": "Counting…",
  "Не хватает {size}": "{size} more room is needed",
  "Отметьте, что взять на устройство": "Tick what the device should get",
  "Всё уже на устройстве": "Everything is on the device already",
  "Добавится {tracks} {trackWord} ({size})": "{tracks} {trackWord} to add ({size})",
  "уберётся {deleted}": "{deleted} to remove",
  "после синхронизации свободно {free}": "{free} free afterwards",
  "чужих файлов на месте: {conflicts}": "files of someone else in the way: {conflicts}",
  "нет на диске: {missing}": "missing from the disk: {missing}",
  "Синхронизация: {done} из {total} · {title} · не отключайте устройство":
    "Syncing: {done} of {total} · {title} · do not disconnect the device",
  "На «{name}» записано {copied}, удалено {deleted}": "On “{name}”: {copied} written, {deleted} removed",
  // iTunes 9–10 «Aluminium» interface
  "Медиатека": "Library",
  "Музыка": "Music",
  "Песни": "Songs",
  "Жанр": "Genre",
  "Добавлен": "Date Added",
  "Сетка": "Grid",
  "Поиск в медиатеке": "Search Library",
  "Раздел медиатеки": "Library section",
  "Размер обложек": "Grid size",
  "Сейчас исполняется": "Now Playing",
  "Перемешать": "Shuffle",
  "Повтор": "Repeat",
  "Обложка": "Artwork",
  "Обложки": "Artwork",
  "Текст": "Lyrics",
  "Закрыть настройки": "Close settings",
  "В вашей медиатеке": "In your library",
  "СКАЧАТЬ": "DOWNLOAD",
  "✓ В МЕДИАТЕКЕ": "✓ IN LIBRARY",
  "✓ В ОЧЕРЕДИ": "✓ QUEUED",
  "Скачайте альбом в разделе «Загрузка»": "Download an album in the Download section",
  "Без исполнителя": "Unknown Artist",
  "сегодня, {time}": "today, {time}",
  "вчера, {time}": "yesterday, {time}",
  "186 альбомов, 2 083 объекта, 15,3 ГБ": "186 albums, 2,083 items, 15.3 GB",
  "{format} {bitrate} кбит/с": "{format} {bitrate} kbps",
  "Ёмкость": "Capacity",
  "База iPod": "iPod Database",
  "Sonicache записывает собственную базу iPod: песни появятся в":
    "Sonicache writes its own iPod database: songs will appear in",
  "Музыка → Исполнители, Альбомы и Плейлисты": "Music → Artists, Albums and Playlists",
  ", а всё, что положил туда iTunes, останется на месте. Обложки рисуются на экране iPod.":
    ", while everything iTunes put there stays in place. Album artwork is drawn on the iPod screen.",
  "Как подключить устройство": "How to connect a device",
  "Аудио": "Audio",
  "Устройство": "Device",
  "Параметры": "Options",
  "Музыка для синхронизации": "Music to sync",
  "Телефон по Wi-Fi (Subsonic)": "Phone over Wi-Fi (Subsonic)",
  // iTunes Top Menu Bar
  "Меню": "Menu",
  "Файл": "File",
  "Правка": "Edit",
  "Песня": "Song",
  "Управление": "Controls",
  "Справка": "Help",
  "Настройки (Ctrl+,)": "Preferences (Ctrl+,)",
  "Добавить папку в медиатеку…": "Add Folder to Library…",
  "Указать папку для музыки…": "Choose Music Folder…",
  "Импортировать плейлист (.m3u8)…": "Import Playlist (.m3u8)…",
  "Обновить медиатеку": "Refresh Library",
  "Дописать недостающие теги": "Complete Missing Tags",
  "Открыть папку с музыкой": "Open Music Folder",
  "Синхронизировать устройства": "Sync Devices",
  "Телефон по Wi-Fi…": "Phone over Wi-Fi…",
  "Вставить ссылку": "Paste Link",
  "Выбрать все": "Select All",
  "Снять выделение": "Deselect All",
  "Найти в медиатеке": "Find in Library",
  "Настройки…": "Preferences…",
  "Сведения об альбоме": "Album Info",
  "Как список песен": "as Songs",
  "Как сетку альбомов": "as Album Grid",
  "Как список альбомов": "as Album List",
  "Как исполнителей": "as Artists",
  "Как плейлисты": "as Playlists",
  "Как Cover Flow": "as Cover Flow",
  "Устройства / iPod": "Devices / iPod",
  "Показать эквалайзер": "Show Equalizer",
  "Показать очередь": "Show Queue",
  "Мини-обложка в углу": "Show Artwork Dock",
  "Воспроизвести / Пауза": "Play / Pause",
  "Следующая дорожка": "Next Track",
  "Предыдущая дорожка": "Previous Track",
  "Остановить плеер": "Stop Player",
  "Увеличить громкость": "Increase Volume",
  "Уменьшить громкость": "Decrease Volume",
  "Проверить доступ к сервисам": "Check Service Access",
  "Проверить подписки на релизы": "Check Watched Releases",
  "Открыть журнал работы": "Open Log File",
  "Выход": "Exit",
  "Ничего не подключено": "Nothing connected",
  // Mp3tag-style tag editor & selective iTunes sync
  "Редактор тегов": "Tag Editor",
  "Редактировать теги…": "Edit Tags…",
  "Редактировать теги альбома (как в Mp3tag)": "Edit album tags (Mp3tag-style)",
  "Теги": "Tags",
  "Инструменты тегов": "Tag tools",
  "Панель тегов": "Tag panel",
  "Имя → Теги": "Filename → Tag",
  "Теги → Имя": "Tag → Filename",
  "Автонумерация": "Auto-numbering",
  "Действия…": "Actions…",
  "Есть несохранённые изменения": "Unsaved changes",
  "Выбрано {count} из {total}": "Selected {count} of {total}",
  "Заменить…": "Replace…",
  "Обновить cover.jpg в папке": "Update cover.jpg in folder",
  "Трек": "Track",
  "Диск": "Disc",
  "Композитор": "Composer",
  "Комментарий": "Comment",
  "Сборник (Compilation)": "Compilation",
  "<оставить>": "<keep>",
  "Разные обложки": "Different artwork",
  "Нет обложки": "No artwork",
  "Новая обложка (не сохранена)": "New artwork (unsaved)",
  "Обложка папки": "Folder artwork",
  "Закрыть панель": "Close panel",
  "Результат": "Result",
  "Применить к выбранным": "Apply to selected",
  "Применить к таблице": "Apply to table",
  "Переименовать файлы": "Rename files",
  "Двойной клик по ячейке — правка · Ctrl+S — сохранить": "Double-click a cell to edit · Ctrl+S to save",
  "Имя файла → Теги": "Filename → Tag",
  "Теги → Имя файла": "Tag → Filename",
  "Автонумерация треков": "Auto-number tracks",
  "Быстрые действия": "Quick actions",
  "Плейсхолдеры: %track%, %title%, %artist%, %album%, %year%, %genre%, %discnumber%, %dummy%":
    "Placeholders: %track%, %title%, %artist%, %album%, %year%, %genre%, %discnumber%, %dummy%",
  "Переименует файлы на диске (включая .lrc) и обновит плейлисты":
    "Renames files on disk (including .lrc) and updates playlists",
  "Нумерует выбранные треки в текущем порядке таблицы": "Numbers selected tracks in their current table order",
  "Применяется к выбранным трекам в таблице до нажатия «Сохранить»":
    "Applied to selected tracks in the table until you click Save",
  "Шаблон": "Pattern",
  "Пресет": "Preset",
  "Начать с": "Start at",
  "Ведущие нули (01, 02)": "Leading zeros (01, 02)",
  "Записать общее число (01/12)": "Save total count (01/12)",
  "Сбрасывать по дискам": "Reset per disc",
  "Действие": "Action",
  "Смена регистра": "Change case",
  "Поиск и замена": "Find and replace",
  "Убрать лишние пробелы": "Trim extra spaces",
  "Очистить выбранные поля": "Clear selected fields",
  "Регистр": "Case",
  "Поле": "Field",
  "Все текстовые поля": "All text fields",
  "Найти": "Find",
  "Заменить на": "Replace with",
  "Учитывать регистр": "Match case",
  "Удалит пробелы по краям и двойные пробелы во всех текстовых полях":
    "Trims leading/trailing spaces and collapses double spaces in all text fields",
  "Очистить поле": "Clear field",
  "Выберите хотя бы один трек": "Select at least one track",
  "Выберите альбом или трек": "Select an album or track",
  "Аудиофайлы не найдены": "No audio files found",
  "Ошибка шаблона": "Pattern error",
  "Без изменений": "No changes",
  "Найдены конфликты имён файлов — уточните шаблон": "Filename collisions detected — adjust the pattern",
  "Переименовано файлов: {count}": "Files renamed: {count}",
  "Теги сохранены ({count})": "Tags saved ({count})",
  "Не удалось сохранить теги": "Could not save tags",
  "В iTunes": "To iTunes",
  "В iTunes ✓": "In iTunes ✓",
  "Обновить в iTunes": "Update in iTunes",
  "Синхронизировать с iTunes": "Sync with iTunes",
  "Синхронизировать альбом с iTunes": "Sync album with iTunes",
  "Синхронизация с iTunes: {done} из {total} · {title}": "Syncing with iTunes: {done} of {total} · {title}",
  "Синхронизация с iTunes завершена": "iTunes sync complete",
  "iTunes: добавлено {added}, обновлено {updated}": "iTunes: {added} added, {updated} updated",
  "iTunes: уже актуально": "iTunes: already up to date",
  "iTunes: ошибок {count}": "iTunes: {count} failed",
  "Обновить принудительно": "Force re-sync",
  "Забыть статус синхронизации": "Forget sync status",
  "Статус iTunes сброшен": "iTunes sync status cleared",
  "Apple Music не поддерживает обновление тегов без дублей. Отправить файлы повторно?":
    "Apple Music cannot update tags without creating duplicates. Send files again?",
  "Отправить повторно": "Send again",
  "Изменён": "Modified",
};

// Russian has three plural forms and English two. The Russian singular is the
// key here, the same word the code passes to plural().
const PLURALS = {
  "трек": ["track", "tracks"],
  "альбом": ["album", "albums"],
  "исполнитель": ["artist", "artists"],
  "жанр": ["genre", "genres"],
  "загрузка": ["download", "downloads"],
  "объект": ["item", "items"],
  "запись": ["item", "items"],
  "релиз": ["release", "releases"],
  "ссылка": ["link", "links"],
  "день": ["day", "days"],
  "плейлист": ["playlist", "playlists"],
  "раз": ["time", "times"],
};

// Two Russian lines can share one English word ("Загрузка" and "Скачать" are
// both "Download"), so the first one wins here and the markup is remembered
// word for word below — the reverse map is only a fallback.
const RUSSIAN_BY_ENGLISH = {};
for (const [russian, english] of Object.entries(TRANSLATIONS)) {
  if (!(english in RUSSIAN_BY_ENGLISH)) RUSSIAN_BY_ENGLISH[english] = russian;
}

// What the markup said before any translation: nodes and attributes as written
const ORIGINAL_TEXT = new WeakMap();
const ORIGINAL_ATTRS = new WeakMap();

let LANGUAGE = "ru";

function setLanguage(code) {
  LANGUAGE = code === "en" ? "en" : "ru";
  applyLanguage();
  return LANGUAGE;
}

function language() {
  return LANGUAGE;
}

// The line in the current language, with {named} placeholders filled in
function t(text, values) {
  const russian = RUSSIAN_BY_ENGLISH[text] || text;
  const line = LANGUAGE === "en" ? (TRANSLATIONS[russian] || russian) : russian;
  if (!values) return line;
  return line.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? values[name] : whole));
}

function plural(count, one, few, many) {
  if (LANGUAGE === "en") {
    const forms = PLURALS[one];
    return forms ? forms[count === 1 ? 0 : 1] : one;
  }
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const TRANSLATED_ATTRIBUTES = ["placeholder", "title", "aria-label"];

// Everything written in the markup, translated in place. Text the script
// writes goes through t() instead, so both directions of a switch work.
function applyLanguage(root = document) {
  document.documentElement.lang = LANGUAGE;
  for (const template of root.querySelectorAll("template")) applyLanguage(template.content);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const shown = node.nodeValue.trim();
    if (!shown) continue;
    if (!ORIGINAL_TEXT.has(node)) ORIGINAL_TEXT.set(node, shown);
    // Long sentences are wrapped in the markup, so the text node carries the
    // newline and the indent with it. The keys here are single lines, so the
    // lookup is done on a single-spaced copy; without it every wrapped
    // description stayed in Russian.
    const original = ORIGINAL_TEXT.get(node).replace(/\s+/g, " ");
    node.nodeValue = node.nodeValue.replace(shown, t(original));
  }
  for (const element of root.querySelectorAll("*")) {
    let originals = ORIGINAL_ATTRS.get(element);
    if (!originals) ORIGINAL_ATTRS.set(element, originals = {});
    for (const name of TRANSLATED_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (!value) continue;
      if (!(name in originals)) originals[name] = value;
      element.setAttribute(name, t(originals[name]));
    }
  }
}
