// Respostas no formato do OpenAPI oficial da Highlightly (docs.json) — usadas só nos testes.
export const matchesPage = {
  data: [
    {
      id: 1001,
      round: 'Regular Season - 15',
      date: '2026-12-06T15:00:00.000Z',
      country: { code: 'GB', name: 'England', logo: '' },
      homeTeam: { id: 11, name: 'Arsenal', logo: 'https://img/ars.png' },
      awayTeam: { id: 12, name: 'Chelsea', logo: 'https://img/che.png' },
      league: { id: 33973, season: 2026, name: 'Premier League', logo: '' },
      state: { description: 'Finished', clock: 90, score: { current: '2 - 0', penalties: null } },
    },
    {
      id: 1002,
      round: 'Regular Season - 16',
      date: '2026-12-13T17:30:00.000Z',
      homeTeam: { id: 12, name: 'Chelsea' },
      awayTeam: { id: 13, name: 'Liverpool' },
      state: { description: 'Not started', score: { current: null } },
    },
  ],
  pagination: { totalCount: 2, offset: 0, limit: 100 },
  plan: { tier: 'BASIC', message: '' },
};

export const boxScore = [
  {
    team: { id: 11, name: 'Arsenal', logo: '' },
    players: [
      {
        id: 501, name: 'D. Raya', fullName: 'David Raya', logo: 'https://img/501.png', matchRating: '7.10', shirtNumber: 22,
        isCaptain: false, position: 'Goalkeeper', minutesPlayed: 90, isSubstitute: false, offsides: 0,
        statistics: [{ goalsSaved: 4, goalsConceded: 0, cardsYellow: 0, cardsRed: 0, cardsSecondYellow: 0 }],
      },
      {
        id: 502, name: 'B. Saka', fullName: 'Bukayo Saka', matchRating: '8.40', shirtNumber: 7, isCaptain: false,
        position: 'Forward', minutesPlayed: 84, isSubstitute: false, offsides: 1,
        statistics: [{ goalsScored: 1, assists: 1, shotsTotal: 4, shotsOnTarget: 2, tacklesTotal: 1, interceptionsTotal: 0, cardsYellow: 1, cardsRed: 0, cardsSecondYellow: 0, penaltiesMissed: 0 }],
      },
      {
        id: 503, name: 'Sub', minutesPlayed: 0, isSubstitute: true, isCaptain: false, offsides: 0, position: 'Midfielder', statistics: [],
      },
    ],
  },
];
