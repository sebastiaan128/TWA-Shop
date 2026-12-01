import { describe, it, expect } from 'vitest';
import { baseResultEmbed, viewResultsRow } from './base-result-embed.mjs';

const res = {
  rank: 1,
  playerName: 'TW Gold',
  base: { title: 'Adrenaline 4.0' },
  summary: { defenses: 8, avgStars: 2.125, starCounts: [0, 0, 7, 1], avgDestruction: 83.4, trophies: -220 },
  screenshotUrl: 'https://storage.googleapis.com/x/base-results/1.jpg',
  resultsUrl: 'https://twabases.com/admin/base-defenses?base=abc',
};

describe('baseResultEmbed', () => {
  it('shows the numbers like the result post', () => {
    const e = baseResultEmbed(res).toJSON();
    expect(e.author.name).toBe('TW Gold');
    expect(e.title).toContain('Adrenaline 4.0');
    expect(e.description).toBe('**Legend 1**');
    const f = Object.fromEntries(e.fields.map((x) => [x.name, x.value]));
    expect(f).toMatchObject({ Defenses: '8', 'Avg. stars': '2.13 ★', Trophies: '-220', 'Avg. destruction': '83%' });
    expect(f.Stars).toBe('3★ **1** · 2★ **7** · 1★ **0** · 0★ **0**');
    expect(e.image.url).toBe(res.screenshotUrl);
    expect(e.url).toBe(res.resultsUrl);
  });

  it('falls back to the poster and ? for unknowns', () => {
    const e = baseResultEmbed({ ...res, playerName: null, summary: { defenses: 2, avgStars: 2, starCounts: [0, 0, 2, 0], avgDestruction: null, trophies: null } }, { posterName: 'Mirza' }).toJSON();
    expect(e.author.name).toBe('Mirza');
    const f = Object.fromEntries(e.fields.map((x) => [x.name, x.value]));
    expect(f.Trophies).toBe('?');
    expect(f['Avg. destruction']).toBe('?');
  });
});

describe('viewResultsRow', () => {
  it('links to the site', () => {
    expect(viewResultsRow(res.resultsUrl).toJSON().components[0]).toMatchObject({ url: res.resultsUrl, label: 'View results' });
  });
});
