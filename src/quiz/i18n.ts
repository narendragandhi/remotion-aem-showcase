/**
 * Every phrase the quiz shows or speaks, per locale. The English strings are also the
 * narration contract for the existing clips, so changing them marks those clips stale.
 */
export const locales = ["en", "es", "fr"] as const;
export type Locale = (typeof locales)[number];

export type Phrases = {
  // Spoken and shown
  questionOf: (number: number, total: number) => string;
  option: (letter: string, text: string) => string;
  chooseAll: string;
  typeAnswer: string;
  correctIs: (answer: string) => string;
  correctAre: (answers: string) => string;
  join: (items: string[]) => string;
  trueLabel: string;
  falseLabel: string;
  complete: string;
  // Page
  checkAnswer: string;
  nextQuestion: string;
  seeResults: string;
  correct: string;
  correctAnswerLabel: (answer: string) => string;
  correctBadge: string;
  yourAnswer: string;
  answerExplained: string;
  reference: string;
  quizComplete: string;
  scoreLine: (score: number, total: number) => string;
  perfect: string;
  reviewMissed: string;
  playAgain: string;
  progress: string;
  answered: (count: number, total: number) => string;
  questionsAnswered: string;
  voiceover: string;
  on: string;
  off: string;
  replay: string;
  voiceUnavailable: string;
  voiceFailed: string;
  answerPlaceholder: string;
  othersCorrect: (percent: number, attempts: number) => string;
  resultsSaved: string;
  resultsNotSaved: string;
  // Video
  howDidYouDo: string;
  questionsCount: (count: number) => string;
  citesSource: (host: string) => string;
  citesSources: string;
  source: string;
};

const englishList = (items: string[], and: string) =>
  items.length <= 1
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;

export const phrases: Record<Locale, Phrases> = {
  en: {
    questionOf: (n, total) => `Question ${n} of ${total}.`,
    option: (letter, text) => `Option ${letter}. ${text}.`,
    chooseAll: "Choose all that apply.",
    typeAnswer: "Type your answer.",
    correctIs: (answer) => `The correct answer is ${answer}.`,
    correctAre: (answers) => `The correct answers are ${answers}.`,
    join: (items) => englishList(items, "and"),
    trueLabel: "True",
    falseLabel: "False",
    complete: "Quiz complete. Your score is on screen. Select Play again to try another round.",
    checkAnswer: "Check answer",
    nextQuestion: "Next question",
    seeResults: "See results",
    correct: "Correct",
    correctAnswerLabel: (answer) => `Correct answer: ${answer}`,
    correctBadge: "Correct answer",
    yourAnswer: "Your answer",
    answerExplained: "Answer explained",
    reference: "Reference",
    quizComplete: "Quiz complete",
    scoreLine: (score, total) => `You got ${score} out of ${total} right.`,
    perfect: "You answered every question correctly.",
    reviewMissed: "Review missed questions",
    playAgain: "Play again",
    progress: "Progress",
    answered: (count, total) => `${count} / ${total} answered`,
    questionsAnswered: "Questions answered",
    voiceover: "Voiceover",
    on: "On",
    off: "Off",
    replay: "Replay narration",
    voiceUnavailable: "Voiceover is unavailable for this step.",
    voiceFailed: "Voiceover couldn’t play. Try Replay narration.",
    answerPlaceholder: "Your answer",
    othersCorrect: (percent, attempts) =>
      `${percent}% of ${attempts} ${attempts === 1 ? "attempt" : "attempts"} got this right.`,
    resultsSaved: "Your result was saved to the local results database.",
    resultsNotSaved: "Results aren’t saved on this site.",
    howDidYouDo: "How did you do?",
    questionsCount: (count) => `${count} questions`,
    citesSource: (host) => `Every answer cites its source on ${host}.`,
    citesSources: "Every answer cites its source.",
    source: "Source"
  },
  es: {
    questionOf: (n, total) => `Pregunta ${n} de ${total}.`,
    option: (letter, text) => `Opción ${letter}. ${text}.`,
    chooseAll: "Elige todas las que correspondan.",
    typeAnswer: "Escribe tu respuesta.",
    correctIs: (answer) => `La respuesta correcta es ${answer}.`,
    correctAre: (answers) => `Las respuestas correctas son ${answers}.`,
    join: (items) => englishList(items, "y"),
    trueLabel: "Verdadero",
    falseLabel: "Falso",
    complete:
      "Cuestionario completado. Tu puntuación está en pantalla. Selecciona Jugar de nuevo para intentar otra ronda.",
    checkAnswer: "Comprobar respuesta",
    nextQuestion: "Siguiente pregunta",
    seeResults: "Ver resultados",
    correct: "Correcto",
    correctAnswerLabel: (answer) => `Respuesta correcta: ${answer}`,
    correctBadge: "Respuesta correcta",
    yourAnswer: "Tu respuesta",
    answerExplained: "Respuesta explicada",
    reference: "Referencia",
    quizComplete: "Cuestionario completado",
    scoreLine: (score, total) => `Acertaste ${score} de ${total}.`,
    perfect: "Respondiste correctamente todas las preguntas.",
    reviewMissed: "Repasa las preguntas falladas",
    playAgain: "Jugar de nuevo",
    progress: "Progreso",
    answered: (count, total) => `${count} / ${total} respondidas`,
    questionsAnswered: "Preguntas respondidas",
    voiceover: "Narración",
    on: "Activada",
    off: "Desactivada",
    replay: "Repetir narración",
    voiceUnavailable: "La narración no está disponible en este paso.",
    voiceFailed: "No se pudo reproducir la narración. Prueba Repetir narración.",
    answerPlaceholder: "Tu respuesta",
    othersCorrect: (percent, attempts) =>
      `El ${percent} % de ${attempts} ${attempts === 1 ? "intento" : "intentos"} acertó esta pregunta.`,
    resultsSaved: "Tu resultado se guardó en la base de datos local de resultados.",
    resultsNotSaved: "Este sitio no guarda resultados.",
    howDidYouDo: "¿Qué tal te fue?",
    questionsCount: (count) => `${count} preguntas`,
    citesSource: (host) => `Cada respuesta cita su fuente en ${host}.`,
    citesSources: "Cada respuesta cita su fuente.",
    source: "Fuente"
  },
  fr: {
    questionOf: (n, total) => `Question ${n} sur ${total}.`,
    option: (letter, text) => `Option ${letter}. ${text}.`,
    chooseAll: "Choisissez toutes les réponses qui s’appliquent.",
    typeAnswer: "Saisissez votre réponse.",
    correctIs: (answer) => `La bonne réponse est ${answer}.`,
    correctAre: (answers) => `Les bonnes réponses sont ${answers}.`,
    join: (items) => englishList(items, "et"),
    trueLabel: "Vrai",
    falseLabel: "Faux",
    complete:
      "Quiz terminé. Votre score s’affiche à l’écran. Sélectionnez Rejouer pour faire une autre partie.",
    checkAnswer: "Vérifier la réponse",
    nextQuestion: "Question suivante",
    seeResults: "Voir les résultats",
    correct: "Correct",
    correctAnswerLabel: (answer) => `Bonne réponse : ${answer}`,
    correctBadge: "Bonne réponse",
    yourAnswer: "Votre réponse",
    answerExplained: "Réponse expliquée",
    reference: "Référence",
    quizComplete: "Quiz terminé",
    scoreLine: (score, total) => `Vous avez ${score} bonnes réponses sur ${total}.`,
    perfect: "Vous avez répondu correctement à toutes les questions.",
    reviewMissed: "Revoir les questions manquées",
    playAgain: "Rejouer",
    progress: "Progression",
    answered: (count, total) => `${count} / ${total} répondues`,
    questionsAnswered: "Questions répondues",
    voiceover: "Narration",
    on: "Activée",
    off: "Désactivée",
    replay: "Réécouter la narration",
    voiceUnavailable: "La narration n’est pas disponible pour cette étape.",
    voiceFailed: "Impossible de lire la narration. Essayez Réécouter la narration.",
    answerPlaceholder: "Votre réponse",
    othersCorrect: (percent, attempts) =>
      `${percent} % des ${attempts} ${attempts === 1 ? "tentative" : "tentatives"} ont réussi cette question.`,
    resultsSaved: "Votre résultat a été enregistré dans la base de résultats locale.",
    resultsNotSaved: "Ce site n’enregistre pas les résultats.",
    howDidYouDo: "Comment ça s’est passé ?",
    questionsCount: (count) => `${count} questions`,
    citesSource: (host) => `Chaque réponse cite sa source sur ${host}.`,
    citesSources: "Chaque réponse cite sa source.",
    source: "Source"
  }
};
