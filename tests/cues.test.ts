import { describe, expect, it } from 'vitest';
import { soundsFor } from '../src/audio/cues';

describe('sound cues', () => {
  it('maps signals to sounds without repeats', () => {
    expect(soundsFor(['served_item', 'order_complete', 'thali_served'])).toEqual(['clink', 'success']);
    expect(soundsFor(['fail'])).toEqual([]);
    expect(soundsFor(['clap_good', 'clap_good'])).toEqual(['clap']);
  });
});
