import { describe, expect, it } from 'vitest';
import {
  INITIAL_PLAYER_STATE,
  mediaPlayerReducer,
  reorderById,
  searchMediaCatalog,
  type AudioTrackSummary,
  type CreatorSummary,
  type SeriesSummary,
} from '../index';

const makeTrack = (id: string, title: string, extra: Partial<AudioTrackSummary> = {}): AudioTrackSummary => ({
  id,
  title,
  speaker_or_artist: 'C. H. Spurgeon',
  category: 'sermon',
  duration_sec: 600,
  stream_url: `https://example.org/${id}.mp3`,
  creator_id: 'spurgeon',
  language: 'en',
  topics: ['Prayer'],
  scripture_refs: [{ osis_range: 'JHN.3.16', label: 'John 3:16' }],
  ...extra,
});

describe('mediaPlayerReducer (BUG-04, BUG-05, MED-QUE-01..05, MED-PLY-06)', () => {
  const t1 = makeTrack('t1', 'First');
  const t2 = makeTrack('t2', 'Second');
  const t3 = makeTrack('t3', 'Third');
  let seq = 0;
  const idGen = (id: string) => `${id}-${++seq}`;

  it('plays user queue items ("Play next" / "Add to queue") before collection items (AT-04)', () => {
    let s = mediaPlayerReducer(INITIAL_PLAYER_STATE, {
      type: 'PLAY_COLLECTION',
      tracks: [t1, t2],
      makeItemId: idGen,
    });
    s = mediaPlayerReducer(s, { type: 'ADD_TO_QUEUE', track: t3, makeItemId: idGen });
    const nextUrgent = makeTrack('t4', 'Urgent');
    s = mediaPlayerReducer(s, { type: 'PLAY_NEXT', track: nextUrgent, makeItemId: idGen });

    expect(s.currentItem?.track.id).toBe('t1');
    s = mediaPlayerReducer(s, { type: 'NEXT' });
    expect(s.currentItem?.track.id).toBe('t4');
    s = mediaPlayerReducer(s, { type: 'NEXT' });
    expect(s.currentItem?.track.id).toBe('t3');
    s = mediaPlayerReducer(s, { type: 'NEXT' });
    expect(s.currentItem?.track.id).toBe('t2');
    s = mediaPlayerReducer(s, { type: 'NEXT', fromEnded: true });
    expect(s.status).toBe('ended');
  });

  it('increments loadSeq when removing the current track EVEN while paused (BUG-05)', () => {
    let s = mediaPlayerReducer(INITIAL_PLAYER_STATE, {
      type: 'PLAY_COLLECTION',
      tracks: [t1, t2],
      makeItemId: idGen,
    });
    s = mediaPlayerReducer(s, { type: 'SET_STATUS', status: 'paused' });
    const beforeLoadSeq = s.loadSeq;
    const removedId = s.currentItem!.queueItemId;

    s = mediaPlayerReducer(s, { type: 'REMOVE_ITEM', queueItemId: removedId });
    expect(s.currentItem?.track.id).toBe('t2');
    expect(s.status).toBe('paused');
    expect(s.loadSeq).toBe(beforeLoadSeq + 1);
  });

  it('reorders by item ID safely even when IDs are missing (BUG-04)', () => {
    expect(reorderById(['a', 'missing', 'b', 'c'], 'b', 'up')).toEqual(['a', 'b', 'missing', 'c']);
    expect(reorderById(['a', 'b'], 'nope', 'down')).toEqual(['a', 'b']);
  });

  it('restores saved queue without autoplaying (MED-QUE-04) and handles Repeat One / All', () => {
    let s = mediaPlayerReducer(INITIAL_PLAYER_STATE, {
      type: 'RESTORE_SESSION',
      currentItem: { queueItemId: 'r1', track: t1, source: 'context' },
      userQueue: [],
      contextQueue: [{ queueItemId: 'r2', track: t2, source: 'context' }],
      positionSec: 120,
    });
    expect(s.status).toBe('paused');
    expect(s.pendingSeekSec).toBe(120);

    s = mediaPlayerReducer(s, { type: 'CYCLE_REPEAT' }); // all
    s = mediaPlayerReducer(s, { type: 'CYCLE_REPEAT' }); // one
    expect(s.repeat).toBe('one');
    const prevSeq = s.loadSeq;
    s = mediaPlayerReducer(s, { type: 'NEXT', fromEnded: true });
    expect(s.currentItem?.track.id).toBe('t1');
    expect(s.pendingSeekSec).toBe(0);
    expect(s.loadSeq).toBe(prevSeq + 1);
  });
});

describe('searchMediaCatalog (typo-tolerance, Bible refs, Amharic UTF-8)', () => {
  const creators: CreatorSummary[] = [
    { id: 'spurgeon', name: 'C. H. Spurgeon', bio: 'Prince of preachers', ministry: 'LibriVox' },
  ];
  const series: SeriesSummary[] = [
    { id: 's1', creator_id: 'spurgeon', title: 'Spurgeon Prayers', description: 'Classic prayers', track_ids: ['t1'] },
  ];
  const tracks = [
    makeTrack('t1', 'The Golden Key of Prayer', { topics: ['Prayer'] }),
    makeTrack('t2', 'የሰላም ጸሎት (Peace Prayer)', { language: 'am', topics: ['Peace'], scripture_refs: [] }),
  ];

  it('tolerates minor typos and matches Bible references and Amharic text', () => {
    const typo = searchMediaCatalog({ tracks, creators, series, playlists: [] }, { query: 'paryer' });
    expect(typo.tracks.map((t) => t.id)).toContain('t1');

    const ref = searchMediaCatalog({ tracks, creators, series, playlists: [] }, { query: 'John 3' });
    expect(ref.tracks.map((t) => t.id)).toEqual(['t1']);

    const am = searchMediaCatalog({ tracks, creators, series, playlists: [] }, { query: 'የሰላም' });
    expect(am.tracks.map((t) => t.id)).toEqual(['t2']);
  });
});
