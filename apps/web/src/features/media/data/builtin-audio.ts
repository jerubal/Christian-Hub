import type {
  AudioScriptureRef,
  AudioTrackSummary,
  CreatorSummary,
  PlaylistRecord,
  SeriesSummary,
  TopicSummary,
} from '@christian-hub/shared';

/**
 * C. H. Spurgeon's Prayers, a LibriVox recording read by MaryAnn (Public Domain Mark 1.0).
 * https://archive.org/details/prayers_2107_librivox
 * Durations are estimated from the 64 kbps file size; the player corrects them on load.
 */
const BASE = 'https://archive.org/download/prayers_2107_librivox';
const SPURGEON_ID = 'creator-ch-spurgeon';
const SERIES_ID = 'series-spurgeon-prayers';

const ITEMS: ReadonlyArray<
  readonly [number, string, number, string[], AudioScriptureRef[], string]
> = [
  [1, 'Help from on High', 734, ['Prayer', 'Faith'], [{ osis_range: 'PSA.121.1-2', label: 'Psalm 121:1–2' }], 'A prayer seeking divine strength and guidance from above.'],
  [2, 'Thanks be unto God', 655, ['Praise', 'Grace'], [{ osis_range: '2CO.9.15', label: '2 Corinthians 9:15' }], 'Thanksgiving for God’s faithfulness and daily mercies.'],
  [3, 'The Love Without Measure or End', 655, ['Grace', 'Worship'], [{ osis_range: 'EPH.3.18-19', label: 'Ephesians 3:18–19' }], 'Meditation on the boundless love of Christ.'],
  [4, 'The All-Prevailing Plea', 734, ['Prayer', 'Grace'], [{ osis_range: 'HEB.4.16', label: 'Hebrews 4:16' }], 'Drawing near with confidence to the throne of grace.'],
  [5, 'To the King Eternal', 878, ['Worship', 'Praise'], [{ osis_range: '1TI.1.17', label: '1 Timothy 1:17' }], 'Adoration lifted to the eternal and immortal King.'],
  [6, 'The Wonders of Calvary', 616, ['Grace', 'Scripture'], [{ osis_range: 'JHN.19.30', label: 'John 19:30' }], 'Reverent reflection on the cross and redeeming grace.'],
  [7, 'Let all the People Praise Thee', 629, ['Praise', 'Worship'], [{ osis_range: 'PSA.67.3', label: 'Psalm 67:3' }], 'A corporate call to joyful praise across the nations.'],
  [8, 'A Prayer for Holiness', 603, ['Holiness', 'Prayer'], [{ osis_range: '1PE.1.15-16', label: '1 Peter 1:15–16' }], 'Asking God for a renewed heart and pure walk.'],
  [9, 'Glorious Liberty', 341, ['Grace', 'Faith'], [{ osis_range: '2CO.3.17', label: '2 Corinthians 3:17' }], 'Finding freedom in Christ where the Spirit of the Lord is.'],
  [10, 'The Music of Praise', 564, ['Praise', 'Worship'], [{ osis_range: 'PSA.100.1-5', label: 'Psalm 100' }], 'Lifting hearts in song and grateful worship.'],
  [11, 'Under the Blood', 603, ['Grace', 'Peace'], [{ osis_range: '1JN.1.7', label: '1 John 1:7' }], 'Rest and assurance in cleansing mercy.'],
  [12, 'On Holy Ground', 577, ['Worship', 'Holiness'], [{ osis_range: 'EXO.3.5', label: 'Exodus 3:5' }], 'Entering God’s presence with quiet reverence.'],
  [13, 'The Wings of Prayer', 577, ['Prayer', 'Faith'], [{ osis_range: 'PSA.61.4', label: 'Psalm 61:4' }], 'Trusting God as a shelter in times of need.'],
  [14, 'Bless the Lord, O my Soul!', 564, ['Praise', 'Scripture'], [{ osis_range: 'PSA.103.1-5', label: 'Psalm 103:1–5' }], 'Remembering every benefit and steadfast mercy.'],
  [15, 'The Peace of God', 524, ['Peace', 'Prayer'], [{ osis_range: 'PHP.4.6-7', label: 'Philippians 4:6–7' }], 'Trading anxiety for peace that guards heart and mind.'],
  [16, 'He Ever Liveth', 498, ['Faith', 'Grace'], [{ osis_range: 'HEB.7.25', label: 'Hebrews 7:25' }], 'Confidence in Christ who intercedes continuously.'],
  [17, 'To be like Christ', 564, ['Holiness', 'Scripture'], [{ osis_range: 'ROM.8.29', label: 'Romans 8:29' }], 'Prayer for patience, humility, and Christlikeness.'],
  [18, 'O, for More Grace!', 485, ['Grace', 'Prayer'], [{ osis_range: '2CO.12.9', label: '2 Corinthians 12:9' }], 'Dependence on sufficient grace in human weakness.'],
  [19, "God's Unspeakable Gift", 511, ['Grace', 'Worship'], [{ osis_range: 'JHN.3.16', label: 'John 3:16' }], 'Wonder at the gift of the Son given for the world.'],
  [20, 'The Great Sacrifice', 629, ['Scripture', 'Grace'], [{ osis_range: 'ISA.53.5', label: 'Isaiah 53:5' }], 'A solemn meditation on the suffering servant.'],
  [21, 'Boldness at the Throne of Grace', 551, ['Prayer', 'Faith'], [{ osis_range: 'HEB.4.16', label: 'Hebrews 4:16' }], 'Approaching God boldly for timely help and mercy.'],
  [22, 'The Presence of God', 747, ['Peace', 'Worship'], [{ osis_range: 'PSA.23.1-4', label: 'Psalm 23:1–4' }], 'Walking quietly with the Shepherd through every valley.'],
  [23, 'The Look of Faith', 446, ['Faith', 'Scripture'], [{ osis_range: 'JHN.3.14-16', label: 'John 3:14–16' }], 'Fixing weary eyes upon Christ in simple faith.'],
  [24, 'Deliver us from Evil', 551, ['Prayer', 'Holiness'], [{ osis_range: 'MAT.6.9-13', label: 'Matthew 6:9–13' }], 'Seeking protection, purity, and steadfast endurance.'],
  [25, 'The Washing of Water by the Word', 629, ['Scripture', 'Holiness'], [{ osis_range: 'EPH.5.26', label: 'Ephesians 5:26' }], 'Asking Scripture to cleanse, renew, and anchor our minds.'],
  [26, 'Prayer Answered and Unanswered', 642, ['Prayer', 'Peace'], [{ osis_range: '1JN.5.14', label: '1 John 5:14' }], 'Submitting every petition wisely to the Father’s will.'],
  [27, 'The Golden Key of Prayer', 2569, ['Prayer', 'Faith', 'Scripture'], [{ osis_range: 'MAT.7.7-8', label: 'Matthew 7:7–8' }], 'Extended classic reflection on persistent, trusting prayer.'],
];

const trackId = (n: number) => `librivox-spurgeon-prayer-${n}`;

export const BUILTIN_CREATORS: CreatorSummary[] = [
  {
    id: SPURGEON_ID,
    name: 'C. H. Spurgeon',
    ministry: 'Read by MaryAnn · LibriVox (Public Domain)',
    bio: 'Charles Haddon Spurgeon (1834–1892) was a British pastor known for warm, Scripture-rich sermons and devotional prayers. This public-domain collection is read by MaryAnn via LibriVox and streamed from the Internet Archive.',
    image_url: '/artwork/evening-reflection.jpg',
  },
];

export const BUILTIN_TOPICS: TopicSummary[] = [
  { id: 'topic-prayer', slug: 'prayer', name: 'Prayer', description: 'Petitions, intercession, and trusting communion.' },
  { id: 'topic-praise', slug: 'praise', name: 'Praise', description: 'Thanksgiving, joy, and adoration.' },
  { id: 'topic-peace', slug: 'peace', name: 'Peace', description: 'Rest and stillness in anxious seasons.' },
  { id: 'topic-faith', slug: 'faith', name: 'Faith', description: 'Courage and confidence in God’s promises.' },
  { id: 'topic-grace', slug: 'grace', name: 'Grace', description: 'Redemption, mercy, and strength in weakness.' },
  { id: 'topic-holiness', slug: 'holiness', name: 'Holiness', description: 'Renewal of heart and Christlike living.' },
  { id: 'topic-worship', slug: 'worship', name: 'Worship', description: 'Reverent awe before the eternal King.' },
  { id: 'topic-scripture', slug: 'scripture', name: 'Scripture', description: 'Meditations rooted directly in the Word.' },
];

export const BUILTIN_AUDIO_TRACKS: AudioTrackSummary[] = ITEMS.map(
  ([n, title, duration, topics, scriptureRefs, description]) => ({
    id: trackId(n),
    title,
    speaker_or_artist: 'C. H. Spurgeon · read by MaryAnn',
    category: topics.includes('Worship') ? 'worship' : 'sermon',
    duration_sec: duration,
    stream_url: `${BASE}/prayers_${String(n).padStart(2, '0')}_spurgeon_64kb.mp3`,
    artwork_url: topics.includes('Worship')
      ? '/artwork/quiet-dawn-worship.jpg'
      : '/artwork/evening-reflection.jpg',
    creator_id: SPURGEON_ID,
    series_id: SERIES_ID,
    series_position: n,
    language: 'en',
    description,
    published_at: `2026-12-${String(Math.max(1, Math.min(28, n))).padStart(2, '0')}T06:00:00Z`,
    file_size_bytes: Math.round(duration * 8000), // ~64 kbps MP3 estimate
    license_type: 'public_domain',
    attribution: 'Public Domain Mark 1.0 · LibriVox (archive.org/details/prayers_2107_librivox)',
    topics,
    scripture_refs: scriptureRefs,
    source_kind: 'builtin',
  })
);

export const BUILTIN_SERIES: SeriesSummary[] = [
  {
    id: SERIES_ID,
    creator_id: SPURGEON_ID,
    title: "Spurgeon's Prayers",
    description: 'Twenty-seven classic devotional prayers read aloud in order for quiet morning and evening listening.',
    cover_url: '/artwork/evening-reflection.jpg',
    track_ids: ITEMS.map(([n]) => trackId(n)),
  },
];

const makePlaylist = (
  id: string,
  title: string,
  description: string,
  numbers: number[],
  artworkUrl: string
): PlaylistRecord => ({
  id,
  title,
  description,
  is_curated: true,
  track_ids: numbers.map(trackId),
  updated_at: '2026-12-30T00:00:00Z',
  artwork_url: artworkUrl,
});

export const BUILTIN_PLAYLISTS: PlaylistRecord[] = [
  makePlaylist('curated-praise', 'Praise', 'Prayers of thanksgiving and adoration.', [2, 7, 10, 14], '/artwork/quiet-dawn-worship.jpg'),
  makePlaylist('curated-peace', 'Evening devotion', 'Quiet prayers to close the day in peace.', [12, 15, 22, 26], '/artwork/evening-reflection.jpg'),
  makePlaylist('curated-faith', 'Prayer & Faith', 'Bold confidence at the throne of grace.', [1, 4, 13, 21, 23, 27], '/artwork/evening-reflection.jpg'),
];
