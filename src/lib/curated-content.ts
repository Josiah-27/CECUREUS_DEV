import type { Article, ArticleSummary, Video } from '@/api/schemas';

/** Short, original wellbeing reads based on the linked public health resources. */
export const CURATED_ARTICLES: Article[] = [
  {
    id: 'stress-notice-and-reset',
    title: 'A small reset when stress builds up',
    category: 'Stress',
    excerpt: 'Pause, notice what is happening, and choose one manageable next step.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>Stress can make every task feel urgent at once. Give yourself a brief pause and name what is going on: “I feel stretched because I have several things to handle.” Naming the moment is not a way to dismiss it; it can help you respond with a little more room to choose.</p><p>Next, notice what is around you and what matters most right now. Pick one small action you can take in the next few minutes, such as writing down the next task, asking someone for help, or stepping away for a short break. You do not have to solve everything in one go.</p><p>If stress is becoming hard to manage, talk with someone you trust or a qualified health professional. Self-help exercises are not a replacement for care when you need it.</p>',
    sourceTitle: 'WHO: Doing What Matters in Times of Stress',
    sourceUrl: 'https://www.who.int/publications/i/item/9789240003927',
  },
  {
    id: 'stress-build-a-routine',
    title: 'Create a routine with room to breathe',
    category: 'Stress',
    excerpt: 'Use a few steady anchors in your day, while leaving space for plans to change.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>A simple daily rhythm can make a demanding day feel less scattered. Choose a few anchors that suit your life, such as regular meals, a short walk, a check-in with someone, or a wind-down before bed.</p><p>Keep the plan realistic. If the day changes, return to the next useful step instead of treating the whole routine as lost. You might also choose a time to step back from stressful news or social feeds if they are adding to your load.</p><p>Try one small change for a few days and notice whether it helps. Different routines work for different people.</p>',
    sourceTitle: 'WHO: Stress',
    sourceUrl: 'https://www.who.int/news-room/questions-and-answers/item/stress',
  },
  {
    id: 'anxiety-break-worries-into-steps',
    title: 'Turn a worry into one next step',
    category: 'Anxiety',
    excerpt: 'Separate what you can act on from what needs support or can wait.',
    imageUrl: null,
    readMinutes: 4,
    publishedAt: null,
    contentHtml:
      '<p>When worries pile up, write one of them down in a plain sentence. Ask yourself: “Is there a small action I can take today?” If there is, make the action specific, such as sending one question or setting aside ten minutes to plan.</p><p>If there is nothing useful to do right now, note when you will revisit it and bring your attention back to the task in front of you. This does not mean the concern is unimportant; it gives it a place without asking you to solve it all day.</p><p>If anxiety is affecting your daily life or feels difficult to cope with, consider speaking with a health professional. You deserve support.</p>',
    sourceTitle: 'NHS Every Mind Matters: Self-help CBT techniques',
    sourceUrl: 'https://www.nhs.uk/every-mind-matters/mental-wellbeing-tips/self-help-cbt-techniques/',
  },
  {
    id: 'anxiety-ground-in-the-present',
    title: 'A gentle way to return to the present',
    category: 'Anxiety',
    excerpt: 'Use your senses to notice the moment around you, at your own pace.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>If your thoughts are racing, pause and look around. Silently name a few things you can see, then notice sounds, textures, or the feeling of your feet on the floor. There is no right number and no need to force yourself to feel calm.</p><p>Some people also find slow, comfortable breathing useful. Keep it gentle and return to normal breathing if focusing on breath feels uncomfortable. You can try another grounding activity instead, such as describing an object in detail.</p><p>These are simple self-help ideas, not a diagnosis or treatment. If fear or panic is hard to manage, reach out to a trusted person or a health professional.</p>',
    sourceTitle: 'NHS: Anxiety, fear and panic',
    sourceUrl: 'https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/anxiety-fear-panic/',
  },
  {
    id: 'sleep-a-repeatable-wind-down',
    title: 'Build a wind-down that fits your evening',
    category: 'Sleep',
    excerpt: 'A repeatable, low-pressure bedtime routine can help mark a transition to rest.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>There is no perfect bedtime routine. Try choosing one or two quiet activities that are realistic for you, such as dimming lights, preparing for tomorrow, reading, or listening to something calm.</p><p>Keeping your sleep and wake times reasonably regular may help create a steadier rhythm. If you are awake and getting frustrated, give yourself permission to pause and do something relaxing until you feel ready to try again.</p><p>Sleep difficulties can have many causes. If they continue or affect your health and daily life, speak with a qualified health professional for advice that fits your situation.</p>',
    sourceTitle: 'NHS Every Mind Matters: Fall asleep faster and sleep better',
    sourceUrl: 'https://www.nhs.uk/every-mind-matters/mental-wellbeing-tips/how-to-fall-asleep-faster-and-sleep-better/',
  },
  {
    id: 'sleep-lower-the-pressure',
    title: 'When sleep does not go to plan',
    category: 'Sleep',
    excerpt: 'A difficult night does not mean you have failed; focus on gentle, repeatable habits.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>It is frustrating to lie awake and watch the clock. If you notice yourself becoming tense, try shifting from “I must sleep now” to a calmer next step: settle into a comfortable position, relax your shoulders, or get up briefly for a quiet activity until you feel sleepy.</p><p>During the day, notice whether a regular wake time and a calmer evening routine are possible for you. Make one adjustment at a time so you can tell what feels helpful.</p><p>Ongoing sleep problems can be worth discussing with a clinician, especially if they are affecting your wellbeing. An article cannot identify the cause or replace individual care.</p>',
    sourceTitle: 'NHS Every Mind Matters: Fall asleep faster and sleep better',
    sourceUrl: 'https://www.nhs.uk/every-mind-matters/mental-wellbeing-tips/how-to-fall-asleep-faster-and-sleep-better/',
  },
  {
    id: 'workplace-one-boundary',
    title: 'Choose one boundary for a busy workday',
    category: 'Workplace',
    excerpt: 'A clear, small boundary can make expectations easier to discuss.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>Work can feel harder when priorities or availability are unclear. Choose one boundary that would help today: a focused block for a task, a short break, or a time when you will check messages.</p><p>When possible, describe the practical need and suggest a workable option. For example: “I can finish A today. Which task should move if B is also urgent?” A boundary is a conversation about capacity, not a promise that every workplace problem can be solved alone.</p><p>Excessive workload, low control, and limited support can affect wellbeing. If the problem is ongoing, consider documenting what is happening and speaking with a manager, HR contact, worker representative, or another trusted support person.</p>',
    sourceTitle: 'WHO: Mental health at work',
    sourceUrl: 'https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work',
  },
  {
    id: 'workplace-raise-a-concern',
    title: 'How to raise a work concern clearly',
    category: 'Workplace',
    excerpt: 'Prepare the facts, explain the impact, and make a specific request for support.',
    imageUrl: null,
    readMinutes: 4,
    publishedAt: null,
    contentHtml:
      '<p>If something at work is affecting you, writing a few notes before a conversation can help you stay focused. Record what happened, when it happened, and how it affects the work or your wellbeing.</p><p>Then decide what you want from the conversation: clearer priorities, a check-in, a change to a process, or information about the right reporting route. You can ask for a private conversation and bring a support person if your workplace allows it.</p><p>Workplace concerns can involve policies or safety issues that need formal help. Use your organisation’s support channels or seek independent advice when appropriate; this article is general information, not legal advice.</p>',
    sourceTitle: 'WHO: Mental health at work',
    sourceUrl: 'https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work',
  },
  {
    id: 'relationships-listen-with-curiosity',
    title: 'Listen with curiosity in a difficult conversation',
    category: 'Relationships',
    excerpt: 'Slow the conversation down and check that you have understood each other.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>When a conversation feels tense, it can help to pause before preparing your reply. Let the other person finish, then reflect the main point you heard: “It sounds like you felt left out when plans changed.” Ask whether you understood correctly.</p><p>Listening does not require agreeing with everything. You can acknowledge someone’s experience while also describing your own needs calmly. If either person is too upset to continue constructively, suggest a break and agree on when to return to the topic.</p><p>Healthy communication takes practice, and it cannot make an unsafe relationship safe. If you feel threatened or controlled, contact a trusted person or local support service.</p>',
    sourceTitle: 'NHS: How to be happier',
    sourceUrl: 'https://www.nhs.uk/mental-health/self-help/tips-and-support/how-to-be-happier/',
  },
  {
    id: 'relationships-ask-for-support',
    title: 'Ask for support with one clear request',
    category: 'Relationships',
    excerpt: 'Tell someone what is going on and name the kind of help that would feel useful.',
    imageUrl: null,
    readMinutes: 3,
    publishedAt: null,
    contentHtml:
      '<p>Reaching out can feel easier when you do not have to explain everything at once. You might start with: “I have had a difficult week. Could you listen for ten minutes?” or “Would you help me think through one next step?”</p><p>People may not know what would help unless you tell them. You can also ask when they are available, or choose a counsellor or health professional if you would prefer private, professional support.</p><p>If the first person is unavailable, try another trusted person or support service. You do not have to wait until things feel unbearable to ask for help.</p>',
    sourceTitle: 'NHS: How to be happier',
    sourceUrl: 'https://www.nhs.uk/mental-health/self-help/tips-and-support/how-to-be-happier/',
  },
];

export const CURATED_VIDEOS: Video[] = [
  {
    id: 'who-stress-guide',
    title: 'Doing What Matters in Times of Stress',
    category: 'Stress · World Health Organization',
    thumbnailUrl: 'https://img.youtube.com/vi/E3Cts45FNrk/hqdefault.jpg',
    videoUrl: 'https://www.youtube.com/watch?v=E3Cts45FNrk',
    durationSeconds: null,
  },
  {
    id: 'who-searo-stress-1',
    title: 'Managing Stress Better: Introduction',
    category: 'Stress · WHO South-East Asia',
    thumbnailUrl: 'https://img.youtube.com/vi/GVGcdAAAER0/hqdefault.jpg',
    videoUrl: 'https://www.youtube.com/watch?v=GVGcdAAAER0',
    durationSeconds: null,
  },
  {
    id: 'who-searo-stress-2',
    title: 'Managing Stress Better: Notice Difficult Thoughts',
    category: 'Stress · WHO South-East Asia',
    thumbnailUrl: 'https://img.youtube.com/vi/puEm4-4xtzA/hqdefault.jpg',
    videoUrl: 'https://www.youtube.com/watch?v=puEm4-4xtzA',
    durationSeconds: null,
  },
];

const PAGE_SIZE = 10;

export function listCuratedArticles(params: { category?: string; search?: string; page?: number }) {
  const category = params.category?.trim().toLowerCase();
  const search = params.search?.trim().toLowerCase();
  const matching = CURATED_ARTICLES.filter((article) => {
    if (category && article.category?.toLowerCase() !== category) return false;
    if (!search) return true;
    return [article.title, article.category, article.excerpt, article.contentHtml]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(search);
  });
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const offset = (page - 1) * PAGE_SIZE;
  return {
    items: matching.slice(offset, offset + PAGE_SIZE).map(toSummary),
    nextPage: offset + PAGE_SIZE < matching.length ? page + 1 : null,
  };
}

export function getCuratedArticle(id: string) {
  return CURATED_ARTICLES.find((article) => article.id === id) ?? null;
}

export function listCuratedVideos(params: { category?: string; page?: number }) {
  const category = params.category?.trim().toLowerCase();
  const matching = CURATED_VIDEOS.filter((video) => !category || video.category?.toLowerCase().includes(category));
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const offset = (page - 1) * PAGE_SIZE;
  return {
    items: matching.slice(offset, offset + PAGE_SIZE),
    nextPage: offset + PAGE_SIZE < matching.length ? page + 1 : null,
  };
}

function toSummary(article: Article): ArticleSummary {
  const { id, title, category, excerpt, imageUrl, readMinutes, publishedAt } = article;
  return { id, title, category, excerpt, imageUrl, readMinutes, publishedAt };
}
