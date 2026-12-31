import type { BookSummary } from '@christian-hub/shared';

export interface DailyDevotionalExcerpt {
  id: string;
  book_id: string;
  title: string;
  scripture: string;
  scripture_ref: string;
  reflection: string;
  page: number;
}

/**
 * Curated public-domain Christian classics and publisher-partner preview listings.
 * All existing IDs (`classic-pilgrims-progress`, `classic-confessions`, `paid-preview-study-guide`)
 * are preserved so deep links from Home, Bible, Notebook, and Community stay valid.
 */
export const CLASSIC_BOOKS: BookSummary[] = [
  {
    id: 'classic-pilgrims-progress',
    title: "The Pilgrim's Progress",
    author: 'John Bunyan',
    category: 'Classics',
    language: 'en',
    publish_year: '1678',
    cover_theme: 'midnight',
    attribution: 'Public Domain',
    featured_scripture: 'Matthew 7:13–14',
    featured_quote:
      'Keep that light in your eye, and go up directly thereto: so shalt thou see the gate.',
    description:
      'John Bunyan’s enduring allegory of the Christian pilgrimage from the City of Destruction toward the Celestial City, written with vivid warmth and Scripture-shaped hope.',
    page_count: 5,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'As I walked through the wilderness of this world, I lighted on a certain place where was a Den, and I laid me down in that place to sleep: and, as I slept, I dreamed a dream.',
      'I saw a man clothed with rags, standing in a certain place, with his face from his own house, a book in his hand, and a great burden upon his back. I looked, and saw him open the book, and read therein; and as he read, he wept, and trembled.',
      'Then said Evangelist, Keep that light in your eye, and go up directly thereto: so shalt thou see the gate; at which, when thou knockest, it shall be told thee what thou shalt do.',
      'Now I saw in my dream, that the highway up which Christian was to go, was fenced on either side with a wall, and that wall was called Salvation. Up this way therefore did burdened Christian run, but not without great difficulty, because of the load on his back.',
      'He ran thus till he came at a place somewhat ascending, and upon that place stood a Cross, and a little below, in the bottom, a sepulchre. So I saw in my dream, that just as Christian came up with the Cross, his burden loosed from off his shoulders, and fell from off his back.',
    ],
  },
  {
    id: 'classic-confessions',
    title: 'Confessions',
    author: 'Augustine of Hippo',
    category: 'Devotional',
    language: 'en',
    publish_year: '398',
    cover_theme: 'slate',
    attribution: 'Public Domain',
    featured_scripture: 'Psalm 145:3',
    featured_quote:
      'Thou hast made us for Thyself, and our heart is restless, until it repose in Thee.',
    description:
      'A classic spiritual autobiography written directly as prayer—tracing Augustine’s journey through questioning, sorrow, mercy, and lasting rest in God.',
    page_count: 4,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'Great art Thou, O Lord, and greatly to be praised; great is Thy power, and Thy wisdom infinite. And Thee would man praise; man, but a particle of Thy creation.',
      'Thou awakest us to delight in Thy praise; for Thou madest us for Thyself, and our heart is restless, until it repose in Thee.',
      'Late have I loved Thee, O Beauty so ancient and so new, late have I loved Thee! And behold, Thou wert within, and I abroad, and there I searched for Thee.',
      'Thou calledst, and shoutedst, and burstest my deafness. Thou flashedst, shonest, and scatteredst my blindness. I tasted, and now do hunger and thirst. Thou touchedst me, and I burned for Thy peace.',
    ],
  },
  {
    id: 'classic-imitation-of-christ',
    title: 'The Imitation of Christ',
    author: 'Thomas à Kempis',
    category: 'Devotional',
    language: 'en',
    publish_year: '1418',
    cover_theme: 'forest',
    attribution: 'Public Domain',
    featured_scripture: 'John 8:12',
    featured_quote:
      'He who follows Me walks not in darkness, says the Lord.',
    description:
      'Quiet, searching meditations on humility, Scripture, inner stillness, and steadfast devotion to the pattern of Christ’s life.',
    page_count: 4,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'He who follows Me walks not in darkness, says the Lord. These are the words of Christ, by which we are admonished how we ought to imitate His life and manner, if we would be truly enlightened.',
      'Let therefore our chief endeavor be to meditate upon the life of Jesus Christ. What does it avail you to discourse profoundly of the Trinity, if you are lacking in humility?',
      'In silence and in quietness a devout soul advances and learns the hidden things of Scripture. There she finds rivers of tears wherein she may nightly wash and cleanse herself.',
      'Blessed are the eyes that are shut to outward things, but intent on things within. Blessed are they who penetrate into things internal, and endeavor to prepare themselves more and more by daily exercises.',
    ],
  },
  {
    id: 'classic-practice-presence',
    title: 'The Practice of the Presence of God',
    author: 'Brother Lawrence',
    category: 'Prayer',
    language: 'en',
    publish_year: '1692',
    cover_theme: 'sepia',
    attribution: 'Public Domain',
    featured_scripture: '1 Thessalonians 5:17',
    featured_quote:
      'The time of business does not with me differ from the time of prayer.',
    description:
      'Letters and gentle conversations showing how ordinary work, washing dishes, and quiet errands become unbroken fellowship with God.',
    page_count: 3,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'The most holy and necessary practice in our spiritual life is the presence of God. That means finding constant pleasure in His divine company, speaking humbly and loving Him in all seasons.',
      'The time of business does not with me differ from the time of prayer; and in the noise and clatter of my kitchen, while several persons are calling for different things, I possess God in as great tranquility as if I were upon my knees.',
      'We ought not to be weary of doing little things for the love of God, who regards not the greatness of the work, but the love with which it is performed.',
    ],
  },
  {
    id: 'classic-orthodoxy',
    title: 'Orthodoxy',
    author: 'G. K. Chesterton',
    category: 'Theology',
    language: 'en',
    publish_year: '1908',
    cover_theme: 'steel',
    attribution: 'Public Domain',
    featured_scripture: 'Psalm 19:1',
    featured_quote:
      'Because children have abounding vitality, they want things repeated and unchanged.',
    description:
      'A sparkling, wonder-filled defense of historic Christian faith, gratitude, and the surprising sanity of the Gospel.',
    page_count: 3,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'I have often had a fancy for writing a romance about an English yachtsman who slightly miscalculated his course and discovered England under the impression that it was a new island in the South Seas.',
      'Because children have abounding vitality, because they are in spirit fierce and free, therefore they want things repeated and unchanged. It is possible that God says every morning, “Do it again” to the sun.',
      'Joy, which was the small publicity of the pagan, is the gigantic secret of the Christian.',
    ],
  },
  {
    id: 'classic-grace-abounding',
    title: 'Grace Abounding',
    author: 'John Bunyan',
    category: 'Biography',
    language: 'en',
    publish_year: '1666',
    cover_theme: 'burgundy',
    attribution: 'Public Domain',
    featured_scripture: 'Romans 5:20',
    featured_quote:
      'Where sin abounded, grace did much more abound.',
    description:
      'Bunyan’s candid memoir of wrestling with doubt, discovering mercy in Scripture, and enduring imprisonment with steady peace.',
    page_count: 3,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'In this relation of the merciful working of God upon my soul, it will not be amiss, if, in the first place, I do give you a hint of my pedigree, and manner of bringing up.',
      'That word fell with weight upon my spirit: “My grace is sufficient for thee.” Though I had many fears, yet whenever this scripture came to mind, I found quietness and strength.',
      'Look at the generations of old and see: did ever any trust in the Lord, and was confounded? Grace held me fast through dark nights and bright mornings alike.',
    ],
  },
  {
    id: 'paid-preview-study-guide',
    title: 'Walking in Wisdom Study Guide',
    author: 'Publisher Partner Catalog',
    category: 'Bible Study',
    language: 'en',
    publish_year: '2026',
    cover_theme: 'slate',
    attribution: 'Publisher preview — licensing pending',
    description:
      'A structured 12-week devotional guide through Proverbs and James designed for quiet mornings or small-group study.',
    page_count: 140,
    has_text_layer: true,
    is_free: false,
    price_cents: 900,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'Chapter 1 Preview: Wisdom begins with reverent humility before God and attentive reading of Scripture in daily decisions, speech, and stewardship.',
    ],
  },
  {
    id: 'paid-preview-psalms-evenings',
    title: 'Psalms for Quiet Evenings',
    author: 'Publisher Partner Catalog',
    category: 'Devotional',
    language: 'en',
    publish_year: '2026',
    cover_theme: 'midnight',
    attribution: 'Publisher preview — licensing pending',
    description:
      'Gentle evening readings pairing selected Psalms with brief prayers for rest, peace, and renewal after long days.',
    page_count: 96,
    has_text_layer: true,
    is_free: false,
    price_cents: 45000,
    currency: 'ETB',
    pdf_url: null,
    sample_pages: [
      'Evening 1 Preview (Psalm 4:8): In peace I will lie down and sleep, for you alone, Lord, make me dwell in safety. Release tomorrow’s burdens into His faithful hands.',
    ],
  },
];

export const DAILY_DEVOTIONAL_EXCERPTS: DailyDevotionalExcerpt[] = [
  {
    id: 'devo-restless-heart',
    book_id: 'classic-confessions',
    title: 'Rest for a Weary Heart',
    scripture: 'Come to me, all you who are weary and burdened, and I will give you rest.',
    scripture_ref: 'Matthew 11:28',
    reflection:
      'Augustine reminds us that hurried hearts settle only when they stop striving and return to God’s quiet presence.',
    page: 2,
  },
  {
    id: 'devo-ordinary-work',
    book_id: 'classic-practice-presence',
    title: 'Prayer in Ordinary Moments',
    scripture: 'Pray continually, give thanks in all circumstances.',
    scripture_ref: '1 Thessalonians 5:17–18',
    reflection:
      'Brother Lawrence found that quiet errands and daily labor become spaces of fellowship when offered in simple love.',
    page: 2,
  },
  {
    id: 'devo-light-ahead',
    book_id: 'classic-pilgrims-progress',
    title: 'Keep the Light in View',
    scripture: 'Your word is a lamp for my feet, a light on my path.',
    scripture_ref: 'Psalm 119:105',
    reflection:
      'When the road feels steep, fixing our eyes on Christ’s promise keeps every small step oriented toward home.',
    page: 3,
  },
];

export function pickDailyDevotional(now = new Date()): DailyDevotionalExcerpt {
  const start = new Date(now.getFullYear(), 0, 0);
  const diffDays = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return DAILY_DEVOTIONAL_EXCERPTS[Math.abs(diffDays) % DAILY_DEVOTIONAL_EXCERPTS.length]!;
}
