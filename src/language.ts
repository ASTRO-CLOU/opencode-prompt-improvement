export type LanguageCode = "ru" | "en" | "de" | "es" | "fr" | "it" | "pt" | "zh" | "ja" | "ko" | "ar" | "hi"

export interface SectionHeadings {
  role: string
  task: string
  details: string
  avoid: string
  format: string
  files: string
  condition: string
  questions: string
  style: string
}

const HEADINGS: Record<LanguageCode, SectionHeadings> = {
  ru: {
    role: "Роль",
    task: "Задача",
    details: "Важно",
    avoid: "Не делай",
    format: "Формат ответа",
    files: "Файлы",
    condition: "Условие",
    questions: "Вопросы",
    style: "Стиль и тон",
  },
  en: {
    role: "Role",
    task: "Task",
    details: "Important",
    avoid: "Avoid",
    format: "Answer format",
    files: "Files",
    condition: "Given",
    questions: "Questions",
    style: "Style and tone",
  },
  de: {
    role: "Rolle",
    task: "Aufgabe",
    details: "Wichtig",
    avoid: "Vermeide",
    format: "Antwortformat",
    files: "Dateien",
    condition: "Gegeben",
    questions: "Fragen",
    style: "Stil und Ton",
  },
  es: {
    role: "Rol",
    task: "Tarea",
    details: "Importante",
    avoid: "Evita",
    format: "Formato de respuesta",
    files: "Archivos",
    condition: "Datos",
    questions: "Preguntas",
    style: "Estilo y tono",
  },
  fr: {
    role: "Rôle",
    task: "Tâche",
    details: "Important",
    avoid: "À éviter",
    format: "Format de réponse",
    files: "Fichiers",
    condition: "Données",
    questions: "Questions",
    style: "Style et ton",
  },
  it: {
    role: "Ruolo",
    task: "Compito",
    details: "Importante",
    avoid: "Evita",
    format: "Formato della risposta",
    files: "File",
    condition: "Dati",
    questions: "Domande",
    style: "Stile e tono",
  },
  pt: {
    role: "Papel",
    task: "Tarefa",
    details: "Importante",
    avoid: "Evite",
    format: "Formato da resposta",
    files: "Arquivos",
    condition: "Dados",
    questions: "Perguntas",
    style: "Estilo e tom",
  },
  zh: {
    role: "角色",
    task: "任务",
    details: "重要",
    avoid: "避免",
    format: "回答格式",
    files: "文件",
    condition: "已知条件",
    questions: "问题",
    style: "风格和语气",
  },
  ja: {
    role: "役割",
    task: "タスク",
    details: "重要",
    avoid: "避けること",
    format: "回答形式",
    files: "ファイル",
    condition: "条件",
    questions: "質問",
    style: "スタイルとトーン",
  },
  ko: {
    role: "역할",
    task: "작업",
    details: "중요",
    avoid: "피할 것",
    format: "답변 형식",
    files: "파일",
    condition: "조건",
    questions: "질문",
    style: "스타일과 톤",
  },
  ar: {
    role: "الدور",
    task: "المهمة",
    details: "مهم",
    avoid: "تجنب",
    format: "تنسيق الإجابة",
    files: "الملفات",
    condition: "المعطيات",
    questions: "أسئلة",
    style: "الأسلوب والنبرة",
  },
  hi: {
    role: "भूमिका",
    task: "कार्य",
    details: "महत्वपूर्ण",
    avoid: "न करें",
    format: "उत्तर का प्रारूप",
    files: "फ़ाइलें",
    condition: "दिया गया",
    questions: "प्रश्न",
    style: "शैली और लहजा",
  },
}

const SCRIPT_PATTERNS: ReadonlyArray<readonly [LanguageCode, RegExp]> = [
  ["ru", /[а-яё]/giu],
  ["ar", /[\u0600-\u06FF]/gu],
  ["hi", /[\u0900-\u097F]/gu],
  ["ko", /[\uAC00-\uD7AF]/gu],
  ["ja", /[\u3040-\u30FF]/gu],
  ["zh", /[\u4E00-\u9FFF]/gu],
]

const LATIN_MARKERS: ReadonlyArray<readonly [LanguageCode, RegExp]> = [
  ["de", /\b(?:und|nicht|bitte|ich|ist|der|die|das|mit|für|eine?)\b|[äöß]/giu],
  ["es", /\b(?:el|los|las|por|para|con|una?|que|haz|necesito|ñ)\b|[ñ¿¡]/giu],
  ["fr", /\b(?:le|les|des|pour|avec|une?|est|fais|je|pas)\b|[çœ]|[éèê]\w/giu],
  ["it", /\b(?:il|gli|per|con|una?|che|fai|sono|non|della)\b/giu],
  ["pt", /\b(?:os|as|para|com|uma?|não|faça|preciso|você)\b|[ãõ]/giu],
  ["en", /\b(?:the|and|to|of|for|with|please|make|write|fix|add|is|a|an|it)\b/giu],
]

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0
}

function stripAnchors(text: string): string {
  return text
    .replace(/```[\s\S]*?```/gu, " ")
    .replace(/`[^`\n]*`/gu, " ")
    .replace(/https?:\/\/\S+/gu, " ")
    .replace(/@[\w./@-]+/gu, " ")
}

export function detectLanguage(text: string): LanguageCode {
  const plain = stripAnchors(text)
  let best: LanguageCode | undefined
  let bestCount = 0

  for (const [code, pattern] of SCRIPT_PATTERNS) {
    const count = countMatches(plain, pattern)
    if (count > bestCount) {
      best = code
      bestCount = count
    }
  }

  if (best === "zh" && countMatches(plain, /[\u3040-\u30FF]/gu) > 0) return "ja"
  if (best !== undefined && bestCount >= 2) return best

  let latin: LanguageCode = "en"
  let latinCount = 0
  for (const [code, pattern] of LATIN_MARKERS) {
    const count = countMatches(plain, pattern)
    if (count > latinCount) {
      latin = code
      latinCount = count
    }
  }
  return latin
}

export function headingsFor(language: LanguageCode): SectionHeadings {
  return HEADINGS[language]
}

export function isRussian(language: LanguageCode): boolean {
  return language === "ru"
}
