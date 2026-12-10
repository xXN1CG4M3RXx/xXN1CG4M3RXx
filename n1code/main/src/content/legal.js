/**
 * Legal copy for n1code.dev.
 *
 * Everything here describes only the data flows that actually exist in this
 * repository. If a flow changes (the contact form goes live, a provider is
 * swapped), update the matching section in the same commit — the text is meant
 * to be checkable against the code, including the literal storage keys below.
 *
 * CONTROLLER is the single place to change the person behind the site: both
 * the privacy notice and the imprint read their name and email from here.
 */
export const CONTROLLER = {
  name: "Nico Jans",
  email: "inbox@n1code.dev",
};

const { name: CONTROLLER_NAME, email: CONTROLLER_EMAIL } = CONTROLLER;

export const LEGAL_DOCS = {
  privacy: {
    title: "Privacy Notice",
    summary:
      "What n1code.dev processes, why, who receives it and how long it is kept — written against the site's actual behaviour.",
    lastUpdated: "10 December 2026",
    sections: [
      {
        id: "controller",
        heading: "Who is responsible",
        body: [
          "This site is n1code.dev, a personal portfolio. The person responsible for the processing described here is " +
            `${CONTROLLER_NAME}, who can be reached at ${CONTROLLER_EMAIL}.`,
          "There is no company behind the site and no data protection officer. For any question about this notice or your data, write to the address above.",
        ],
      },
      {
        id: "data",
        heading: "What is collected",
        body: [
          "Only the data that the features of this site actually produce is processed. There are no user accounts, no advertising, no fingerprinting and no profiling.",
          {
            list: [
              "Contact form: the name, email address and message you type, plus the time you send it.",
              "Server and function logs: Netlify, which hosts the site, and its serverless functions record the usual request data — IP address, user agent, requested URL and timestamp — whenever your browser loads a page or submits a form.",
              "Aggregate counters: a Google Firestore (Firebase) document counts page views once per browser session and counts clicks on the outbound links in the social link row that appears in the hero and on the contact page. The counters store numbers only — no IP address, no identifier, nothing that points back to a visitor.",
              "Browser local storage: n1code_cache_profile, n1code_cache_projects, n1code_cache_skills, n1code_cache_setup and n1code_cache_interests each hold a copy of the public site content so pages open faster. They contain only the content I publish.",
              "Browser session storage: hasTrackedView remembers, for the current tab session, that the view counter has already been incremented.",
            ],
          },
          "The contact form is currently disabled while it is being secured against spam. Until it is switched back on, no message can be submitted; the form entries above describe what happens when it is live.",
        ],
      },
      {
        id: "purposes",
        heading: "Why it is processed, and on what basis",
        body: [
          "Under the Swiss Federal Act on Data Protection (nDSG), personal data may be processed when there is a legitimate interest, a contract, consent or a legal obligation. In practice:",
          {
            list: [
              "Running, securing and improving the site — a legitimate interest in a working website (the request logs and the anonymous counters).",
              "Answering a message you send through the contact form — processing at your request in view of a possible contract, and a legitimate interest in replying to correspondence.",
              "Caching public content in your browser — a legitimate interest in pages that load quickly; the cache holds only content you have already been shown.",
            ],
          },
          "Visitors from the EU or EEA also have the rights granted by the GDPR, and those rights apply to them in full alongside the nDSG. This notice does not claim certification, an adequacy decision or compliance with any framework beyond what is described on this page.",
        ],
      },
      {
        id: "recipients",
        heading: "Who receives data, and where it goes",
        body: [
          "The site is hosted and its data stored in the United States. These providers process data on my behalf or as independent controllers:",
          {
            list: [
              "Google Firebase (Firestore, and Cloud Storage for images) — stores the settings documents that fill the public pages, the message documents and the aggregate counters.",
              "Netlify — hosts the site and runs the serverless functions that receive form submissions, and keeps request logs.",
              "Resend — sends the notification email when the contact form is submitted (inactive while the form is disabled).",
              "Cloudflare Turnstile — the invisible bot check in front of the contact form, used when the form is live.",
              "AniList (graphql.anilist.co) — your browser fetches the public anime and manga lists from it.",
              "Steam image hosts (steamcdn-a.akamaihd.net, media.steampowered.com) — your browser loads game cover images from them.",
              "Google Fonts (fonts.googleapis.com, fonts.gstatic.com) — delivers the fonts used on every page.",
            ],
          },
          "Because these providers are based in the United States, data may be transferred outside Switzerland and outside the EU/EEA. Each provider publishes its own safeguards and transfer terms; this notice does not assert that any particular adequacy decision covers a transfer.",
        ],
      },
      {
        id: "retention",
        heading: "How long it is kept",
        body: [
          {
            list: [
              "Contact messages: around 12 months after the conversation is resolved, then deleted.",
              "Aggregate view and click counters: kept indefinitely — they are numbers attached to the site, not to a person.",
              "Server and function logs: kept according to Netlify's default retention for the plan in use.",
              "Browser caches: they stay in your browser until you clear them or the site overwrites them.",
            ],
          },
        ],
      },
      {
        id: "rights",
        heading: "Your rights",
        body: [
          `You can ask what data is held about you, request a copy, have it corrected or deleted, and object to processing that rests on a legitimate interest. Write to ${CONTROLLER_EMAIL} and I will answer within the period the law allows.`,
          "If you believe the processing is unlawful, you can complain to the Swiss Federal Data Protection and Information Commissioner (FDPIC), Feldeggweg 1, 3003 Bern, Switzerland. Visitors in the EU/EEA may instead complain to the supervisory authority of their country of residence.",
        ],
      },
      {
        id: "cookies",
        heading: "Cookies and analytics",
        body: [
          "This site sets no tracking cookies. The only things stored in your browser are the local-storage and session-storage keys listed above, and they are never sent to a third party.",
          "Firebase Analytics is not active here: no analytics script is loaded, no measurement ID is used by the pages and there is no consent banner, because there is nothing to consent to. If that ever changes, this page changes first.",
        ],
      },
      {
        id: "changes",
        heading: "Changes to this notice",
        body: [
          "When the site starts doing something new — for example switching the contact form back on with a different mail provider — this page is updated and the date at the top moves with it.",
        ],
      },
    ],
  },

  imprint: {
    title: "Imprint",
    summary: "Who runs n1code.dev, how to reach them, and the disclaimer for external links.",
    lastUpdated: "10 December 2026",
    sections: [
      {
        id: "responsible",
        heading: "Responsible for this site",
        body: [
          `n1code.dev is a personal portfolio run by ${CONTROLLER_NAME}.`,
          `Contact: ${CONTROLLER_EMAIL}.`,
        ],
      },
      {
        id: "purpose",
        heading: "What this site is",
        body: [
          "This is my own portfolio: projects I build, the stack I use, my setup, and the games and shows I follow. Nothing is sold through this site and no services are offered for purchase here at the moment.",
        ],
      },
      {
        id: "links",
        heading: "External links",
        body: [
          "Pages here link to other sites — GitHub, AniList, Steam and others. I have no control over their content or over how they handle data; the operator of the linked site is responsible for both.",
        ],
      },
    ],
  },
};
