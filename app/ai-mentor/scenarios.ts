import type { SiteLanguageCode } from "../site-language";

type Conversation = {
  prompt: string;
  question: string;
  choices: [string, string, string];
  replies: [string, string, string];
  example: string;
};

// Keep stable IDs and option order so switching languages preserves the conversation.
// These are public examples. There is no assessment, student profile or practice clearance.
type Scenario = {
  id: "04.4" | "01.1" | "00.2";
  icon: "file" | "chat" | "practice";
} & Record<SiteLanguageCode, Conversation>;

export const scenarios: Scenario[] = [
  {
    id: "04.4",
    icon: "file",
    ru: {
      prompt: "Пилка скользит по типсе. Что делать?",
      question: "Вы заметили, что пилка стала скользить. Присмотритесь к рабочей поверхности. Она гладкая и блестит. Что вы сделаете?",
      choices: ["Чуть сильнее надавлю", "Остановлюсь и заменю пилку", "Ещё раз пройдусь по тому же месту"],
      replies: [
        "Вы заметили, что пилка хуже снимает материал. Если для работы приходится сильнее давить, это признак износа. Остановитесь и замените пилку.",
        "Верно. Вы обратили внимание на состояние пилки. Блеск и скольжение указывают на износ. Замените пилку и продолжайте упражнение только на типсе, без усиления нажима.",
        "Вы заметили скольжение. Повторные движения не восстановят изношенный абразив. Прежде чем продолжить упражнение на типсе, остановитесь и замените пилку.",
      ],
      example: "Запись для самопроверки. «Пилка скользила, рабочая поверхность блестела. Я остановилась и заменила пилку, сохранив лёгкий нажим».",
    },
    en: {
      prompt: "My file slips on a practice tip. What should I do?",
      question: "Good catch. Look at the abrasive surface of the file. It’s smooth and shiny now. What would you do next?",
      choices: ["Press a little harder", "Stop and replace the file", "Go over the same spot again"],
      replies: [
        "You noticed the file isn’t removing material as it used to. Needing more pressure is a sign of wear. Stop and replace the file.",
        "Exactly. You checked the file itself. A shiny surface and slipping point to wear. Replace the file and continue on the practice tip only, keeping your touch light.",
        "You noticed the file slipping. Extra strokes won’t restore a worn abrasive surface. Stop and replace the file before continuing on the practice tip.",
      ],
      example: "A sample practice note. “My file started slipping and the surface looked shiny. I stopped, switched to a new file and kept the pressure light.”",
    },
    es: {
      prompt: "La lima resbala sobre la uña de práctica. ¿Qué hago?",
      question: "Bien observado. Fíjate en la superficie abrasiva de la lima. Ahora está lisa y brillante. ¿Qué harías?",
      choices: ["Presionar un poco más", "Parar y cambiar la lima", "Volver a limar la misma zona"],
      replies: [
        "Has notado que la lima retira menos material. Tener que presionar más es señal de desgaste. Detente y cambia la lima.",
        "Exacto. Revisaste la lima. El brillo y el deslizamiento indican desgaste. Cambia la lima y continúa solo sobre la uña de práctica, sin aumentar la presión.",
        "Notaste que la lima resbalaba. Pasar la lima más veces no recupera su superficie abrasiva. Para y cambia la lima antes de continuar sobre la uña de práctica.",
      ],
      example: "Ejemplo para tu cuaderno. «La lima resbalaba y la superficie brillaba. Me detuve, cambié la lima y mantuve una presión ligera».",
    },
    uk: {
      prompt: "Пилка ковзає по типсі. Що робити?",
      question: "Ви помітили, що пилка почала ковзати. Придивіться до робочої поверхні. Вона гладенька й блищить. Як ви діятимете?",
      choices: ["Натисну трохи сильніше", "Зупинюся й заміню пилку", "Ще раз пройдуся по тому самому місцю"],
      replies: [
        "Ви помітили, що пилка гірше знімає матеріал. Потреба сильніше натискати свідчить про зношення. Зупиніться й замініть пилку.",
        "Правильно. Ви звернули увагу на стан пилки. Блиск і ковзання свідчать про зношення. Замініть пилку й продовжуйте вправу лише на типсі, не посилюючи натиск.",
        "Ви помітили ковзання. Повторні рухи не відновлять зношений абразив. Перш ніж продовжити вправу на типсі, зупиніться й замініть пилку.",
      ],
      example: "Запис для самоперевірки. «Пилка ковзала, робоча поверхня блищала. Я зупинилася, замінила пилку й зберегла легкий натиск».",
    },
  },
  {
    id: "01.1",
    icon: "chat",
    ru: {
      prompt: "Как обсудить с клиентом изменение цвета ногтя?",
      question: "Клиент спрашивает, почему ноготь на руке изменил цвет. Как вы начнёте разговор?",
      choices: ["«Я вижу изменение цвета. Пока оставим этот участок»", "«Кажется, я знаю причину»", "«Не волнуйтесь, это скоро пройдёт»"],
      replies: [
        "Вы описали то, что видите, и отложили процедуру на этом участке. Теперь объясните, что установить причину может врач, и предложите обратиться к дерматологу.",
        "Понятно, что хочется дать ответ. Но даже осторожная догадка может прозвучать как диагноз. Назовите видимое изменение, отложите процедуру на участке и предложите консультацию дерматолога.",
        "Вы хотите успокоить клиента. Лучше не обещать, что изменение исчезнет. Спокойно опишите, что видите, отложите процедуру на этом участке и предложите обратиться к дерматологу.",
      ],
      example: "«Я вижу, что цвет ногтя изменился. Я не могу определить причину, поэтому пока не буду работать на этом участке. Рекомендую сначала обратиться к дерматологу».",
    },
    en: {
      prompt: "How do I talk to a client about a change in nail color?",
      question: "A client asks why their fingernail has changed color. How would you start the conversation?",
      choices: ["“I see a color change. Let’s leave this area alone for now.”", "“I think I know what caused it.”", "“Don’t worry, it’ll go away soon.”"],
      replies: [
        "You described what you could see and paused the service in that area. Now explain that a doctor can assess the cause and suggest seeing a dermatologist.",
        "It’s natural to want to give an answer. Even a tentative guess can sound like a diagnosis. Describe the visible change, pause the service in that area and suggest seeing a dermatologist.",
        "You want to reassure the client. Avoid promising that the change will go away. Describe what you see, pause the service in that area and suggest seeing a dermatologist.",
      ],
      example: "“I can see the nail has changed color. I can’t tell what caused it, so I’ll leave this area alone for now. I’d suggest checking with a dermatologist first.”",
    },
    es: {
      prompt: "¿Cómo hablo con mi cliente de un cambio de color en la uña?",
      question: "Tu cliente pregunta por qué le ha cambiado de color una uña de la mano. ¿Cómo empezarías la conversación?",
      choices: ["«Veo un cambio de color. Por ahora dejemos esta zona sin tocar»", "«Creo que sé cuál es la causa»", "«No te preocupes, pronto se pasará»"],
      replies: [
        "Describiste lo que ves y dejaste esa zona sin tocar. Ahora explica que un profesional médico puede evaluar la causa y sugiere una consulta de dermatología.",
        "Es natural querer dar una respuesta. Hasta una suposición puede sonar a diagnóstico. Describe el cambio visible, detén el servicio en esa zona y sugiere una consulta de dermatología.",
        "Quieres tranquilizar a tu cliente. Evita prometer que el cambio desaparecerá. Describe lo que ves, detén el servicio en esa zona y sugiere una consulta de dermatología.",
      ],
      example: "«Veo que la uña ha cambiado de color. No puedo determinar la causa, así que por ahora dejaré esta zona sin tocar. Te sugiero consultar primero a un dermatólogo».",
    },
    uk: {
      prompt: "Як обговорити з клієнтом зміну кольору нігтя?",
      question: "Клієнт запитує, чому ніготь на руці змінив колір. Як ви почнете розмову?",
      choices: ["«Бачу зміну кольору. Поки залишимо цю ділянку»", "«Здається, я знаю причину»", "«Не хвилюйтеся, це скоро мине»"],
      replies: [
        "Ви описали те, що бачите, і відклали процедуру на цій ділянці. Тепер поясніть, що з’ясувати причину може лікар, і запропонуйте звернутися до дерматолога.",
        "Зрозуміло, що хочеться дати відповідь. Але навіть обережне припущення може прозвучати як діагноз. Назвіть видиму зміну, відкладіть процедуру на цій ділянці й запропонуйте консультацію дерматолога.",
        "Ви хочете заспокоїти клієнта. Краще не обіцяти, що зміна зникне. Спокійно опишіть побачене, відкладіть процедуру на цій ділянці й запропонуйте звернутися до дерматолога.",
      ],
      example: "«Бачу, що колір нігтя змінився. Я не можу з’ясувати причину, тож поки не працюватиму на цій ділянці. Пропоную спочатку звернутися до дерматолога».",
    },
  },
  {
    id: "00.2",
    icon: "practice",
    ru: {
      prompt: "Тест пройден. Можно работать на модели?",
      question: "Теория позади, но отдельного допуска к практике на человеке ещё нет. Какой следующий шаг вы выберете?",
      choices: ["Начну, если модель согласна", "Попрошу разрешения у ИИ", "Попрошу преподавателя проверить мою готовность"],
      replies: [
        "Согласие модели важно. Но даже с её согласием нужно дождаться допуска преподавателя. До этого не переходите к практике на человеке.",
        "Вы правильно решили уточнить границы практики. ИИ может объяснить правило и помочь составить вопрос. Только преподаватель может дать допуск. До этого не работайте на человеке.",
        "Верно. Тест проверяет знания, а готовность к практике на человеке оценивает преподаватель. Уточните, что нужно показать для проверки, и дождитесь допуска.",
      ],
      example: "«Я прошла теоретический тест. Какие упражнения мне нужно показать вам для проверки перед практикой на модели?»",
    },
    en: {
      prompt: "I passed the test. Am I ready to work on a model?",
      question: "You’ve passed the theory test, but you haven’t been cleared to practice on a person. What’s your next step?",
      choices: ["Start if the model agrees", "Ask the AI for permission", "Ask my instructor to review my readiness"],
      replies: [
        "The model’s consent matters. Even with consent, you still need your instructor’s approval. Wait for that approval before practicing on anyone.",
        "It’s good to check first. AI can explain the rule and help you phrase your question. Only your instructor can give clearance. Wait for it before practicing on a person.",
        "Exactly. The test checks your knowledge. Your instructor decides when you’re ready to practice on a person. Ask what to demonstrate and wait for approval.",
      ],
      example: "“I’ve passed the theory test. Which exercises would you like me to demonstrate before you decide if I can practice on a model?”",
    },
    es: {
      prompt: "Aprobé el examen. ¿Puedo practicar con una modelo?",
      question: "Ya aprobaste la teoría, pero aún no tienes autorización para practicar con una persona. ¿Cuál es el siguiente paso?",
      choices: ["Empezar si la modelo acepta", "Pedir permiso a la IA", "Pedir a mi instructora que evalúe mi preparación"],
      replies: [
        "El consentimiento de la modelo es importante. Incluso si acepta, necesitas la autorización de tu instructora. Espera a recibirla antes de practicar con una persona.",
        "Haces bien en preguntar. La IA puede explicar la norma y ayudarte a formular tu pregunta. Solo tu instructora puede autorizarte. Espera su aprobación antes de practicar con una persona.",
        "Exacto. El examen evalúa tus conocimientos. Tu instructora decide cuándo puedes practicar con una persona. Pregúntale qué debes demostrar y espera su autorización.",
      ],
      example: "«Aprobé el examen teórico. ¿Qué ejercicios debo mostrarte para que evalúes si puedo practicar con una modelo?»",
    },
    uk: {
      prompt: "Тест складено. Можна працювати на моделі?",
      question: "Ви склали теоретичний тест, але окремого допуску до практики на людині ще немає. Яким буде ваш наступний крок?",
      choices: ["Почну, якщо модель погодиться", "Попрошу дозволу в ШІ", "Попрошу викладача перевірити мою готовність"],
      replies: [
        "Згода моделі важлива. Але навіть за її згоди потрібно дочекатися дозволу викладача. До цього не переходьте до практики на людині.",
        "Добре, що ви вирішили уточнити це заздалегідь. ШІ може пояснити правило й допомогти сформулювати запитання. Дозвіл дає лише викладач. Без нього не практикуйтеся на людині.",
        "Правильно. Тест перевіряє знання, а готовність до практики на людині оцінює викладач. Уточніть, що показати для перевірки, і дочекайтеся дозволу.",
      ],
      example: "«Я склала теоретичний тест. Які вправи мені потрібно показати вам для перевірки перед практикою на моделі?»",
    },
  },
];
