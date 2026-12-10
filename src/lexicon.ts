export type TaskType =
  | "code"
  | "debug"
  | "review"
  | "math"
  | "analysis"
  | "writing"
  | "translation"
  | "explanation"
  | "extraction"
  | "planning"
  | "design"
  | "research"
  | "general"

const LETTER_BEFORE = "(?<![\\p{L}\\p{N}_])"
const LETTER_AFTER = "(?![\\p{L}\\p{N}_])"

export function wordPattern(source: string, flags = "iu"): RegExp {
  return new RegExp(`${LETTER_BEFORE}(?:${source})${LETTER_AFTER}`, flags)
}

export function stemPattern(source: string, flags = "iu"): RegExp {
  return new RegExp(`${LETTER_BEFORE}(?:${source})`, flags)
}

export const RUSSIAN_IMPERATIVES = new Set(
  `сделай создай напиши перепиши допиши исправь поправь добавь удали убери покажи объясни расскажи опиши
  сравни проверь реши найди посчитай подсчитай вычисли докажи придумай подумай переведи улучши составь
  разработай реализуй выведи верни дай сократи перечисли оцени учти используй сохрани оставь замени вынеси
  раздели объедини сгенерируй нарисуй оформи подготовь собери построй определи выбери предложи приведи
  укажи помоги настрой установи обнови запусти протестируй проанализируй проанализуй оптимизируй отрефактори
  отрефакторь спроектируй сформулируй переформулируй структурируй выпиши извлеки распиши разбери набросай
  изучи прочитай прочти посмотри подскажи ответь напомни продолжи начни заверши закончи подключи отключи
  включи выключи перенеси скопируй переименуй задокументируй опиши сократи расширь дополни уточни исследуй
  спланируй распредели переведи отсортируй сгруппируй посоветуй порекомендуй сформируй поясни докажи напиши
  скажи назови пиши делай думай учитывай следи вспомни сравнивай проверяй объясняй добавляй`
    .split(/\s+/u)
    .filter(Boolean),
)

const RUSSIAN_NOUN_EXCEPTIONS = new Set(
  "случай обычай урожай сарай трамвай китай попугай негодяй лентяй самурай бугай раздолбай".split(" "),
)

export const ENGLISH_VERBS = new Set(
  `make create write rewrite fix add remove delete show explain describe compare check analyze analyse solve find
  calculate compute prove design build implement refactor optimize test translate summarize summarise list review
  generate update improve use keep give return suggest help plan draft convert extract outline evaluate identify
  propose configure install run debug investigate research tell rename move document clarify expand shorten
  sort group recommend outline prepare draw format structure split merge replace answer continue finish start`
    .split(/\s+/u)
    .filter(Boolean),
)

export function isRussianImperative(word: string): boolean {
  const lower = word.toLowerCase().replace(/те$/u, "")
  if (RUSSIAN_IMPERATIVES.has(lower) || RUSSIAN_IMPERATIVES.has(word.toLowerCase())) return true
  if (RUSSIAN_NOUN_EXCEPTIONS.has(lower)) return false
  return /^[а-яё]{4,}(?:ируй|изуй|уй)$/u.test(lower) || /^[а-яё]{3,}[ая]й$/u.test(lower)
}

export function isEnglishVerb(word: string): boolean {
  return ENGLISH_VERBS.has(word.toLowerCase())
}

export const NEGATION_START = /^(?:не|без|никогда|нельзя|ни в коем случае|запрещено|don't|dont|do not|never|avoid|without|no|not|mustn't|shouldn't|must not|should not)(?![\p{L}\p{N}_])/iu

export const NEGATION_TOKEN = wordPattern(
  "не|нет|без|никогда|нельзя|ни|запрещено|not|no|never|don't|dont|without|avoid|mustn't|shouldn't|can't|cannot",
  "giu",
)

export const FORMAT_PATTERN = stemPattern(
  "таблиц|списк|список|json|markdown|маркдаун|yaml|csv|по шагам|пошагов|кратко|коротко|подробно|развернут|развёрнут|в виде|формат|нумерованн|по пунктам|абзац|table|bullet|step by step|step-by-step|briefly|concise|in detail|numbered|paragraph|as a list|in a list",
)

export const QUESTION_START = /^(?:что|как|почему|зачем|какой|какая|какое|какие|каков|сколько|где|когда|кто|ли|можно ли|what|how|why|which|where|when|who|is|are|can|could|does|do|should|will)(?![\p{L}\p{N}_])/iu

export const GREETING_PATTERN = wordPattern(
  "привет|приветик|здравствуй|здравствуйте|здарова|хай|добрый день|доброе утро|добрый вечер|hello|hi|hey|yo|greetings|good morning|good evening",
  "giu",
)

export const POLITENESS_PATTERN = wordPattern(
  "пожалуйста|плиз|пж|пжлст|спасибо|благодарю|заранее спасибо|please|pls|plz|thanks|thank you|thx",
  "giu",
)

export const FLATTERY_PATTERN = wordPattern(
  "ты умный|ты умница|ты лучший|ты гений|ты крутой|ты топ|ты молодец|you're smart|you are smart|you're the best|you are the best|you're a genius|you are a genius|you're awesome|you are awesome",
  "giu",
)

export const INTENSIFIER_PATTERN = wordPattern(
  "прям|очень|реально|короче|ну|вообще|как бы|really|very|basically|literally|totally",
  "giu",
)

export const HYPE_PATTERN = wordPattern(
  "крут(?:ой|ая|ое|ые|ого|ую|ым|ыми|о)|топ(?![\\p{L}\\p{N}_])(?!\\s*(?:\\d|\\uE000))|топов(?:ый|ая|ое|ые|ого|ую|ым|о)|прикольн\\p{L}*|офигенн\\p{L}*|шикарн\\p{L}*|охуенн\\p{L}*|пушечн\\p{L}*|бомбическ\\p{L}*|гениальн\\p{L}*|awesome|amazing|top-notch|epic|killer|insane",
  "giu",
)

export const DIMINUTIVES: ReadonlyArray<readonly [RegExp, string]> = [
  [wordPattern("сайтик", "giu"), "сайт"],
  [wordPattern("сайтика", "giu"), "сайта"],
  [wordPattern("проектик", "giu"), "проект"],
  [wordPattern("текстик", "giu"), "текст"],
  [wordPattern("кодик", "giu"), "код"],
  [wordPattern("четенько|чётенько|четко|чётко", "giu"), "точно"],
]

export const LEADING_CONNECTORS = /^(?:и|а|но|а также|также|потом|затем|ещё|еще|и ещё|и еще|плюс|and|but|also|then|plus|so|and also)(?![\p{L}\p{N}_])[\s,]*/iu

export const TRAILING_CONNECTORS = /(?:[\s,;:]+(?:и|а|но|или|and|but|or))?[\s,;:.]*$/iu

export const LABEL_PREFIX = /^(?:кто|роль|задача|важно|контекст|детали|требования|role|who|task|important|context|details|requirements)\s*:\s*/iu

export const ROLE_PREFIX = /^(?:представь,?\s+что\s+ты|выступи\s+в\s+роли|будь(?![\p{L}\p{N}_])|ты(?![\p{L}\p{N}_])\s*(?:[—–-]|это)?|you(?:'re|\s+are)\s+(?:an?\s+)?|act\s+as\s+(?:an?\s+)?|imagine\s+you(?:'re|\s+are)\s+(?:an?\s+)?)\s*/iu

export const NEED_PREFIX = /^(?:мне\s+)?(?:нужно|надо|необходимо|хочу|хотелось\s+бы|требуется)(?![\p{L}\p{N}_])\s*|^(?:i\s+)?(?:need|want)(?:\s+you)?\s+to\s+|^(?:can|could|would)\s+you\s+/iu

export const STOP_WORDS = new Set(
  `и в во на с со к ко по за из у о об от до для при без над под про что как это то же ли бы не ни а но или
  мне меня мой моя моё мои ты тебя твой вы вас все всё всего так там тут его её их он она они оно был была было были
  быть есть чтобы когда где который которая которые the a an and or but of to in on for with by at from is are was
  were be been it its this that these those as if then than so do does did can could should would will you your
  me my i we our they them their he she his her not no`
    .split(/\s+/u)
    .filter(Boolean),
)

export interface TaskSignal {
  type: TaskType
  pattern: RegExp
  weight: number
}

export const TASK_SIGNALS: readonly TaskSignal[] = [
  { type: "debug", pattern: stemPattern("баг|ошибк|исправ|не работает|падает|вылетает|сломал|bug|error|fix|broken|crash|exception|stack trace|fails?"), weight: 4 },
  { type: "review", pattern: stemPattern("ревью|code review|проверь код|review"), weight: 3 },
  { type: "code", pattern: stemPattern("код|функци|класс|скрипт|api|typescript|javascript|python|react|node|sql|luau|roblox|тест|рефактор|компонент|бэкенд|фронтенд|сайт|лендинг|приложени|code|function|class|script|test|refactor|component|backend|frontend|website|landing|apps?(?![\\p{L}])|repo|endpoint|database"), weight: 2 },
  { type: "math", pattern: stemPattern("уравнени|вычисл|посчита|интеграл|производн|доказ|теорем|вероятност|логическ|загадк|equation|calculate|compute|integral|derivative|prove|theorem|probability|puzzle|riddle"), weight: 3 },
  { type: "analysis", pattern: stemPattern("сравни|проанализ|анализ|оцени|выгодн|плюсы и минусы|compare|analy|evaluate|pros and cons|trade-?off"), weight: 2 },
  { type: "writing", pattern: stemPattern("стать[яиюе]|пост(?:а|ы|ов)?(?![\\p{L}])|письм|эссе|рассказ|стих|слоган|текст|article|blog|posts?(?![\\p{L}])|email|essay|story|poem|slogan|copy"), weight: 2 },
  { type: "translation", pattern: stemPattern("переведи|перевод|translate|translation"), weight: 4 },
  { type: "explanation", pattern: stemPattern("объясни|расскажи|что такое|почему|как работает|поясни|explain|what is|why|how does"), weight: 2 },
  { type: "extraction", pattern: stemPattern("извлеки|выпиши|вытащи|extract|parse|pull out"), weight: 3 },
  { type: "planning", pattern: stemPattern("план(?:а|ы|у|ом|е|ов|ам)?(?![\\p{L}])|спланируй|роадмап|roadmap|этап|plan(?:s|ning)?(?![\\p{L}])|schedule|milestone"), weight: 2 },
  { type: "design", pattern: stemPattern("дизайн|макет|интерфейс|логотип|ui(?![\\p{L}])|ux(?![\\p{L}])|design|mockup|layout|logo"), weight: 2 },
  { type: "research", pattern: stemPattern("исследуй|исследован|источник|research|sources|literature"), weight: 2 },
]

export interface RoleRule {
  pattern: RegExp
  ru: string
  en: string
}

export const EXTENSION_ROLES: ReadonlyArray<readonly [RegExp, string, string]> = [
  [/\.tsx?$/iu, "Разработчик TypeScript", "TypeScript developer"],
  [/\.(?:jsx?|mjs|cjs)$/iu, "Разработчик JavaScript", "JavaScript developer"],
  [/\.py$/iu, "Разработчик Python", "Python developer"],
  [/\.luau?$/iu, "Разработчик Roblox (Luau)", "Roblox (Luau) developer"],
  [/\.go$/iu, "Разработчик Go", "Go developer"],
  [/\.rs$/iu, "Разработчик Rust", "Rust developer"],
  [/\.java$/iu, "Разработчик Java", "Java developer"],
  [/\.cs$/iu, "Разработчик C#", "C# developer"],
  [/\.(?:cpp|cc|hpp|h)$/iu, "Разработчик C++", "C++ developer"],
  [/\.sql$/iu, "Специалист по базам данных", "Database specialist"],
]

export const TOPIC_ROLES: readonly RoleRule[] = [
  { pattern: stemPattern("typescript"), ru: "Разработчик TypeScript", en: "TypeScript developer" },
  { pattern: stemPattern("python"), ru: "Разработчик Python", en: "Python developer" },
  { pattern: stemPattern("luau|roblox"), ru: "Разработчик Roblox (Luau)", en: "Roblox (Luau) developer" },
  { pattern: stemPattern("react|vue|svelte|frontend|фронтенд"), ru: "Frontend-разработчик", en: "Frontend developer" },
  { pattern: stemPattern("javascript"), ru: "Разработчик JavaScript", en: "JavaScript developer" },
  { pattern: stemPattern("sql|postgres|mysql|sqlite|баз[аыу] данных|database"), ru: "Специалист по базам данных", en: "Database specialist" },
  { pattern: stemPattern("лендинг|landing"), ru: "Веб-дизайнер", en: "Web designer" },
  { pattern: stemPattern("сайт|website|веб-|web "), ru: "Веб-разработчик", en: "Web developer" },
  { pattern: stemPattern("логическ\\p{L}* задач|загадк|logic puzzle|riddle"), ru: "Специалист по формальной логике", en: "Formal logic expert" },
  { pattern: stemPattern("уравнени|интеграл|производн|алгебр|геометр|теорем|математ|equation|integral|derivative|algebra|geometry|theorem|math"), ru: "Преподаватель математики", en: "Mathematics teacher" },
  { pattern: stemPattern("физик|спутник|орбит|гравитац|physics|orbit|gravity"), ru: "Преподаватель физики", en: "Physics teacher" },
  { pattern: stemPattern("хими|метан|молекул|реакци[яиюей] горени|chemistry|molecule"), ru: "Преподаватель химии", en: "Chemistry teacher" },
  { pattern: stemPattern("истори\\p{L}* (?:рим|древн|средн|росси|мира|войн|импери|стран)|римск|импери|history of|empire"), ru: "Преподаватель истории", en: "History teacher" },
  { pattern: stemPattern("тариф|бюджет|финанс|инвест|кредит|pricing|budget|financ|invest"), ru: "Финансовый аналитик", en: "Financial analyst" },
  { pattern: stemPattern("маркетинг|seo|продвижени|marketing"), ru: "Специалист по маркетингу", en: "Marketing specialist" },
  { pattern: stemPattern("логотип|ui(?![\\p{L}])|ux(?![\\p{L}])|logo"), ru: "Дизайнер интерфейсов", en: "Interface designer" },
]

export const TYPE_ROLES: Partial<Record<TaskType, readonly [string, string]>> = {
  code: ["Опытный разработчик", "Experienced software developer"],
  debug: ["Опытный разработчик", "Experienced software developer"],
  review: ["Ревьюер кода", "Code reviewer"],
  math: ["Преподаватель математики", "Mathematics teacher"],
  translation: ["Профессиональный переводчик", "Professional translator"],
  writing: ["Автор текстов", "Content writer"],
}

export const DETAIL_HEADINGS: Record<TaskType, readonly [string, string]> = {
  code: ["Требования", "Requirements"],
  debug: ["Детали проблемы", "Problem details"],
  review: ["На что смотреть", "Focus on"],
  math: ["Условие", "Given"],
  analysis: ["Критерии", "Criteria"],
  writing: ["Стиль и тон", "Style and tone"],
  translation: ["Требования к переводу", "Translation requirements"],
  explanation: ["Уточнения", "Clarifications"],
  extraction: ["Что извлечь", "What to extract"],
  planning: ["Ограничения", "Constraints"],
  design: ["Требования к дизайну", "Design requirements"],
  research: ["Рамки исследования", "Research scope"],
  general: ["Важно", "Important"],
}

export const QUALITY_LINE: readonly [string, string] = ["Высокое качество результата", "High-quality result"]
