import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ceilingFeet, countIfrHours, isIfr } from './ifr';

describe('IFR conditions', () => {
  it('uses the lowest broken or overcast layer as the ceiling', () => {
    const ceiling = ceilingFeet([
      { cover: 'FEW', heightFeet: 300 },
      { cover: 'BKN', heightFeet: 1100 },
      { cover: 'OVC', heightFeet: 900 },
    ]);
    assert.equal(ceiling, 900);
  });

  it('is IFR under 3 miles visibility or under a 1,000 ft ceiling', () => {
    assert.equal(isIfr(2.5, null), true);
    assert.equal(isIfr(10, 800), true);
    assert.equal(isIfr(10, 1000), false);
    assert.equal(isIfr(null, null), false);
  });

  it('counts each hour once', () => {
    const csvText = [
      'station,valid,vsby,skyc1,skyl1,skyc2,skyl2,skyc3,skyl3,skyc4,skyl4',
      'SFO,2026-08-01 00:56,10.00,FEW,600.00,M,M,M,M,M,M',
      'SFO,2026-08-01 01:20,1.50,OVC,200.00,M,M,M,M,M,M',
      'SFO,2026-08-01 01:56,10.00,FEW,800.00,M,M,M,M,M,M',
      'SFO,2026-08-01 02:56,10.00,BKN,900.00,M,M,M,M,M,M',
    ].join('\n');
    const counts = countIfrHours(csvText);
    assert.deepEqual(counts, { observedHours: 3, ifrHours: 2 });
  });
});
