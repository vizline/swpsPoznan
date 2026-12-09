/* =====================================================================
   BARNUM / ADHD STUDY — all texts and settings
   Edit wording here; the study logic lives in app.js.
   Text in [square brackets] is a placeholder to fill in before launch.
   ===================================================================== */

window.STUDY = {

  /* ---------- settings ---------- */
  settings: {
    // "manual"  -> participant/researcher picks the condition on the instruction page (pilot)
    // "random"  -> condition assigned at random (50/50)
    // "balanced"-> the data sheet (Apps Script) assigns condition AND voice together, to the least-filled
    //              of the four cells; debug runs (?debug=1) use the coin flip instead
    // The URL parameters ?cond= / ?voice= always override this.
    conditionMode: "balanced",   // "balanced" = the data sheet assigns the least-filled condition × voice cell; "random" = coin flip in the browser
    assignTimeoutMs: 8000,       // if the sheet does not answer in time: coin flip (recorded as "random-fallback")

    // Desktop/laptop only: phones and tablets are blocked, and so are browser windows narrower than this
    // (checked once, before the first page). Add ?device=any to the link to bypass the check when piloting.
    minWindowWidth: 1000,

    minReadingSeconds: 40,      // article: "Next" is enabled only after this time AND scrolling to the end
    autoAdvanceMs: 350,         // CSS-12: delay before moving to the next item after an answer

    // Audio recordings (podcast excerpts). Originals (WAV) are in media/; these are loudness-matched (-18 LUFS),
    // silence-trimmed AAC copies. self = "manipulated" recordings, neutral = "control" recordings.
    // Each participant hears ONE voice in both recordings.
    // voiceMode: "random" -> female/male assigned at random (50/50), independently of the condition
    // (only when conditionMode is not "balanced"; in balanced mode the sheet assigns the voice too).
    // The URL parameter ?voice=female or ?voice=male always overrides this (useful for piloting).
    voiceMode: "random",
    audio: {
      self:    { a1: { female: "media/audio/self1_female.m4a",    male: "media/audio/self1_male.m4a" },
                 a2: { female: "media/audio/self2_female.m4a",    male: "media/audio/self2_male.m4a" } },
      neutral: { a1: { female: "media/audio/neutral1_female.m4a", male: "media/audio/neutral1_male.m4a" },
                 a2: { female: "media/audio/neutral2_female.m4a", male: "media/audio/neutral2_male.m4a" } }
    },

    // What the phone screen shows while a recording plays (same in both conditions)
    podcast: { show: "Health Talks", episode: "ADHD in adults" },

    // Sound check (after the instructions): a spoken letter is played, the participant presses that key.
    // Wrong answer -> a different letter; after maxAttempts wrong answers the participant is excluded.
    soundCheck: { letters: ["H", "K", "L", "O", "R", "W"], file: "media/soundcheck/{L}.m4a", maxAttempts: 3 },

    // ---- Saving data to Google Sheets (Apps Script web app) ----
    // Paste the Web app URL from Apps Script (Deploy → New deployment → Web app) between the quotes.
    // While it is empty, nothing is saved (handy for piloting).
    dataEndpoint: "https://script.google.com/macros/s/AKfycbwTGMh3FN-ujyDGtGF9e5ikd9EQVcp5tq9qVSdF7wCAHqu1Gr0EzPa9cHC8bORrbUPK/exec",
    // Must be identical to TOKEN in the Apps Script code (filters out random requests; not a password).
    dataToken: "barnum-2026",

    // ---- Prolific ----
    // Completion code from Prolific (Study → "Completion paths"). When set, the last page sends participants
    // back to Prolific automatically: https://app.prolific.com/submissions/complete?cc=CODE
    prolificCompletionCode: "C1KZTJ1E"
  },

  /* ---------- 0. device check (shown instead of the first page) ---------- */
  deviceGate: {
    mobile: {
      title: "Please use a computer",
      html: `
        <p class="lead">This study can be completed only on a <strong>desktop computer or laptop</strong>.</p>
        <p>It looks like you are using a phone or a tablet. Please open the study link on a computer. Thank you!</p>
      `
    },
    narrow: {
      title: "Please enlarge your browser window",
      html: `
        <p class="lead">This study can be completed only on a <strong>desktop computer or laptop</strong>, in a sufficiently large browser window.</p>
        <p>Your browser window is currently too narrow. Please maximise it – the study will start automatically as soon as the window is large enough.</p>
      `
    }
  },

  /* ---------- 1. informed consent: given on Prolific (study description) before participants open this page ---------- */

  /* ---------- 2. instruction ---------- */
  /* ---------- 0. about you (first page, before the instructions) ----------
     Saved as demographics_age (years), demographics_gender (woman / man / other / undisclosed),
     demographics_genderOther (free text, only if "other"), demographics_educationYears (years),
     demographics_healthCompared (1 = Much worse … 5 = Much better). */
  demographics: {
    title: "About you",
    intro: `<p class="lead">Before we start, please answer a few questions about yourself.</p>`,
    age: { label: "How old are you?", unit: "years", min: 18, max: 100,
           error: "Please enter your age in whole years (18–100)." },
    gender: { label: "What is your gender?",
              options: [ { value: "woman", label: "Woman" }, { value: "man", label: "Man" },
                         { value: "other", label: "Non-binary / other" }, { value: "undisclosed", label: "Prefer not to say" } ],
              otherPlaceholder: "If you wish, describe your gender (optional)" },
    education: { label: "How many years of formal education have you completed?",
                 hint: "Add up all completed years of school and university (e.g., 12 years of school + 3 years of a bachelor’s degree = 15).",
                 unit: "years", min: 0, max: 35,
                 error: "Please enter the number of years as a whole number (0–35)." },
    health: { label: "Compared to other people of your age, how would you rate your health?",
              options: [ { value: 1, label: "Much worse" }, { value: 2, label: "Somewhat worse" }, { value: 3, label: "About the same" },
                         { value: 4, label: "Somewhat better" }, { value: 5, label: "Much better" } ] }
  },

  instruction: {
    title: "Instructions",
    html: `
      <p class="lead">In this study you will listen to <strong>two short recordings</strong> (podcast excerpts) about ADHD in adults and read <strong>one short article</strong> on the same topic.</p>
      <ol class="sequence">
        <li><span>Recording 1</span></li>
        <li><span>Short article</span></li>
        <li><span>Recording 2</span></li>
      </ol>
      <p>After each of them you will be asked one short question. At the end, there will be a few brief questionnaires.</p>
      <ul class="checklist">
        <li>Please turn on the sound or use headphones.</li>
        <li>Each recording starts automatically and plays once, from beginning to end. It cannot be paused or skipped, so please listen carefully.</li>
        <li>Please complete the study in one sitting, in a quiet place.</li>
      </ul>
    `
  },

  /* ---------- 2a. sound check ---------- */
  soundCheck: {
    title: "Sound check",
    html: `
      <p class="lead">Before we start, let’s make sure you can hear the recordings.</p>
      <p>Click the button to hear a letter, then <strong>press that letter on your keyboard</strong>. You can play the sound again if you need to.</p>
    `
  },
  exclusion: {
    soundCheck: {
      title: "Unfortunately, you cannot take part",
      html: `
        <p class="lead">This study requires listening to audio recordings, and the sound check was not successful.</p>
        <p>Please <strong>return the study on Prolific</strong> (do not submit it as completed). Thank you for your interest!</p>
        <p>If you believe this is a mistake, you can contact the researcher through Prolific’s messaging system.</p>
      `
    }
  },

  /* ---------- 2b. screens before each recording (shown for `seconds`, then move on automatically) ---------- */
  audioIntro: {
    seconds: 10,
    countdown: "The recording will start in {s} s",
    pages: {
      1: {
        title: "Next: a short podcast recording",
        html: `
          <p class="lead">On the next screen, a short recording (about 1 minute) from a health podcast will start automatically.</p>
          <p>Please listen to it <strong>carefully</strong>, from beginning to end. It plays only once and cannot be paused or skipped, so please make sure your sound is on.</p>
        `
      },
      2: {
        title: "Next: the second podcast recording",
        html: `
          <p class="lead">On the next screen, the second short recording (about 1 minute) will start automatically.</p>
          <p>Please listen to it <strong>carefully</strong>, from beginning to end. It plays only once and cannot be paused or skipped.</p>
        `
      }
    }
  },

  /* ---------- 3a. screen before the article (shown for `seconds`, then moves on automatically) ---------- */
  articleIntro: {
    title: "Next: a short article",
    seconds: 10,
    countdown: "The article will appear in {s} s",
    // {seconds} is replaced with settings.minReadingSeconds
    html: `
      <p class="lead">On the next screen you will see a short article on a tablet.</p>
      <p>Please read it <strong>carefully</strong>, from beginning to end. You will be able to continue after <strong>{seconds} seconds</strong> – the “Next” button shows how much time is left.</p>
    `
  },

  /* ---------- 3. article texts ---------- */
  article: {
    title: "An ordinary week",
    kicker: "Health · Psychology",
    // Each array element = one paragraph. Wording identical to the approved stimuli.
    self: [
      "Think about an ordinary week in your life. You start the day with a clear plan, but by noon you have jumped between several tasks and finished none of them. Starting a boring or complex task is hard, so it waits until the deadline is close and then gets done in a last-minute rush. Time is slippery: “five minutes” turns into forty, and you are often late even when you meant to be early.",
      "You keep a calendar, yet appointments and bills still get forgotten. Instructions you heard a moment ago are gone before you can use them. Restlessness has not disappeared; it has moved inside. You can sit through a meeting, but your foot taps, your hands fidget and your thoughts race ahead. Queues and slow conversations feel almost unbearable. Sometimes you speak before thinking, finish other people’s sentences or interrupt without meaning to. You may buy things on impulse or agree to new plans before checking whether there is time.",
      "None of this is laziness or a lack of willpower. Researchers link many of these difficulties to executive functions – the mental skills for planning, organising, holding instructions in mind and stopping an impulse in time. Have you recognised your own week in this description?"
    ],
    neutral: [
      "Think about an ordinary week in the life of an adult with ADHD. They start the day with a clear plan, but by noon they have jumped between several tasks and finished none of them. Starting a boring or complex task is hard, so it waits until the deadline is close and then gets done in a last-minute rush. Time is slippery: “five minutes” turns into forty, and they are often late even when they meant to be early.",
      "They keep a calendar, yet appointments and bills still get forgotten. Instructions they heard a moment ago are gone before they can use them. Restlessness has not disappeared; it has moved inside. They can sit through a meeting, but their foot taps, their hands fidget and their thoughts race ahead. Queues and slow conversations feel almost unbearable. Sometimes they speak before thinking, finish other people’s sentences or interrupt without meaning to. They may buy things on impulse or agree to new plans before checking whether there is time.",
      "None of this is laziness or a lack of willpower. Researchers link many of these difficulties to executive functions – the mental skills for planning, organising, holding instructions in mind and stopping an impulse in time. This is how such a week often looks in adult ADHD."
    ]
  },

  /* ---------- 4. self-identification question (after each material) ---------- */
  selfId: {
    question: {
      audio: "How many of the symptoms described in the recording do you recognise in yourself?",
      article: "How many of the symptoms described in the article do you recognise in yourself?"
    },
    options: [
      { value: 1, label: "None of them" },
      { value: 2, label: "Very few of them" },
      { value: 3, label: "Some of them" },
      { value: 4, label: "Many of them" },
      { value: 5, label: "Almost all of them" }
    ]
  },

  /* ---------- 5. ASRS v1.1 Screener (6 items; Kessler et al., 2005) ----------
     Official items, order and response options (free to use with attribution; attribution is in the debriefing).
     Shown in the site's own style, all six on one page, in the original order.
     Scores saved in the data:
       asrsTotal 0–24 (Never=0 … Very often=4), positive if >= 14 (Harvard scoring update; Kessler et al., 2007)
       asrsSymptomCount 0–6 (items at/above their threshold), positive if >= 4 (original screener rule)
     `positiveFrom` = first response counted as a symptom (2 = Sometimes, 3 = Often), as on the official form. */
  asrs: {
    title: "Attention and activity",
    // Official instructions; "place an X in the box" -> "select the answer"; the scale position and the
    // line about a healthcare professional are omitted (not applicable online).
    instructions: `<p class="lead">Please answer the questions below, rating yourself on each of the criteria shown. As you answer each question, select the answer that best describes how you have felt and conducted yourself <strong>over the past 6 months</strong>.</p>`,
    options: ["Never", "Rarely", "Sometimes", "Often", "Very Often"],
    items: [
      { id: "asrs1", positiveFrom: 2, text: "How often do you have trouble wrapping up the final details of a project, once the challenging parts have been done?" },
      { id: "asrs2", positiveFrom: 2, text: "How often do you have difficulty getting things in order when you have to do a task that requires organization?" },
      { id: "asrs3", positiveFrom: 2, text: "How often do you have problems remembering appointments or obligations?" },
      { id: "asrs4", positiveFrom: 3, text: "When you have a task that requires a lot of thought, how often do you avoid or delay getting started?" },
      { id: "asrs5", positiveFrom: 3, text: "How often do you fidget or squirm with your hands or feet when you have to sit down for a long time?" },
      { id: "asrs6", positiveFrom: 3, text: "How often do you feel overly active and compelled to do things, like you were driven by a motor?" }
    ]
  },

  /* ---------- 6. CSS-12 (McElroy et al., 2019), random order ---------- */
  css12: {
    title: "Online health information",
    intro: `
      <p class="lead">Please read the following statements and indicate how they typically apply to you by selecting the appropriate answer.</p>
      <p>Please note that this questionnaire relates to perceived medical conditions (i.e. conditions you think you might have) rather than conditions that have been diagnosed by a medical profession.</p>
    `,
    scale: [
      { value: 1, label: "Never" },
      { value: 2, label: "Rarely" },
      { value: 3, label: "Sometimes" },
      { value: 4, label: "Often" },
      { value: 5, label: "Always" }
    ],
    items: [
      { id: "css1",  text: "If I notice an unexplained bodily sensation I will search for it on the internet" },
      { id: "css2",  text: "Researching symptoms or perceived medical conditions online distracts me from reading news/sports/entertainment articles online" },
      { id: "css3",  text: "I read different web pages about the same perceived condition" },
      { id: "css4",  text: "I start to panic when I read online that a symptom I have is found in a rare/serious condition" },
      { id: "css5",  text: "Researching symptoms or perceived medical conditions online leads me to consult with my GP" },
      { id: "css6",  text: "I enter the same symptoms into a web search on more than one occasion" },
      { id: "css7",  text: "Researching symptoms or perceived medical conditions online interrupts my work (e.g. writing emails, working on word documents or spreadsheets)" },
      { id: "css8",  text: "I think I am fine until I read about a serious condition online" },
      { id: "css9",  text: "I feel more anxious or distressed after researching symptoms or perceived medical conditions online" },
      { id: "css10", text: "Researching symptoms or perceived medical conditions online interrupts my offline social activities (e.g. reduces time spent with friends/family)" },
      { id: "css11", text: "I suggest to my GP/medical professional that I may need a diagnostic procedure that I read about online (e.g. a biopsy/ a specific blood test)" },
      { id: "css12", text: "Researching symptoms or perceived medical conditions online leads me to consult with other medical specialists (e.g. consultants)" }
    ]
  },

  /* ---------- 7. suspicion probe ---------- */
  suspicion: {
    title: "One last question",
    question: "What do you think this study was about? Please describe in a sentence or two what you think its aim was.",
    note: "Optional – if nothing comes to mind, just leave the field empty and click “Next”.",
    placeholder: "Type your answer here…"
  },

  /* ---------- 8. debriefing (DRAFT) ---------- */
  debrief: {
    title: "Thank you! What this study was really about",
    html: `
      <p class="lead">Thank you for taking part. Here is what we did not tell you at the beginning.</p>

      <h3>The aim of the study</h3>
      <p>We are examining whether the <strong>way health information is phrased</strong> affects how much people recognise symptoms in themselves. Participants see one of two versions of the materials. In one version, the recordings and the article speak to you directly (“you start the day with a clear plan…”, “Have you recognised your own week?”). In the other version, the very same content describes “an adult with ADHD”.</p>
      <p>Short health videos and podcasts on social media often use this direct, personal style. Descriptions that are general enough to fit almost anyone tend to feel personally accurate – a phenomenon known as the <strong>Barnum (or Forer) effect</strong>. We want to find out whether this can lead people to see symptoms in themselves and to feel that they might have a condition. We did not tell you this at the start because knowing it could have changed your answers.</p>
      <p>The recordings were prepared for this study, and the voices in them were generated with text-to-speech software.</p>

      <h3>Important</h3>
      <p>The difficulties described in the materials – getting distracted, putting things off, forgetting, feeling restless or impatient – are <strong>very common</strong>. Almost everyone experiences them from time to time, especially when tired, stressed or busy. <strong>Recognising yourself in such descriptions does not mean that you have ADHD.</strong></p>
      <p>ADHD can be diagnosed only by a qualified professional (a psychiatrist or a clinical psychologist) after a thorough assessment, which takes into account, among other things, whether the difficulties have been present since childhood and how much they affect many areas of life. If this study has left you with any concerns, please talk to your GP or a mental-health professional rather than relying on online materials.</p>

      <h3>Please keep it to yourself</h3>
      <p>Please do not share the details of this study with people who might take part in it – this would affect the results.</p>

      <h3>Withdrawing your data</h3>
      <p>Now that you know the real aim of the study, you may decide that you do not want your responses to be used. If so, please send a message to the researcher through <strong>Prolific’s messaging system</strong> and ask for your data to be deleted. Your responses are linked only to your Prolific ID, so we will be able to find and delete them.</p>

      <p class="small-print">The questionnaire about attention and activity was the Adult ADHD Self-Report Scale (ASRS v1.1) Screener, © New York University and President and Fellows of Harvard College; Kessler, R. C., et al. (2005), <em>Psychological Medicine, 35</em>(2), 245–256. It is a screening tool, not a diagnosis.</p>

      <h3>Contact</h3>
      <p>If you have any questions or comments, please contact the researcher, dr Maciej Kościelniak, through Prolific’s messaging system or by e-mail: <a href="mailto:mkoscielniak@swps.edu.pl">mkoscielniak@swps.edu.pl</a>.</p>
    `,
    finishButton: "Finish"
  },

  thankYou: {
    title: "Thank you!",
    html: `<p class="lead">Your participation is complete. You can now close this window.</p>`
  }
};
