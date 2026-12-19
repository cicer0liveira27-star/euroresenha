import mongoose, { Schema, Types, InferSchemaType } from 'mongoose';

const ext = { footballData: { type: Number, index: true, sparse: true }, highlightly: { type: Number, index: true, sparse: true }, apiFootball: { type: Number, index: true, sparse: true }, goalApi: { type: String, index: true, sparse: true } };

// ---------- Usuários ----------
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
  },
  { timestamps: true },
);
export const User = mongoose.model('User', userSchema);

// ---------- Competições ----------
const competitionSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    name: String,
    country: String,
    season: Number,
    logo: String,
    externalIds: ext,
  },
  { timestamps: true },
);
export const Competition = mongoose.model('Competition', competitionSchema);

// ---------- Clubes ----------
const clubSchema = new Schema(
  {
    name: { type: String, required: true },
    shortName: String,
    tla: String,
    crest: String,
    leagueKey: { type: String, required: true, index: true },
    normName: { type: String, index: true },
    externalIds: ext,
    needsReview: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const Club = mongoose.model('Club', clubSchema);
export type ClubDoc = InferSchemaType<typeof clubSchema> & { _id: Types.ObjectId };

// ---------- Jogadores ----------
export const POSITIONS = ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'] as const;
export type Position = (typeof POSITIONS)[number];
export const PLAYER_STATUS = ['ativo', 'lesionado', 'suspenso', 'indisponivel', 'nao_informado'] as const;

const playerSchema = new Schema(
  {
    externalIds: ext,
    name: { type: String, required: true },
    fullName: String,
    normName: { type: String, index: true },
    photo: String,
    // origem da foto: 'highlightly' (fonte de dados), 'wikimedia' (licença livre) ou 'manual' (admin)
    wikidataId: String,
    positionCheckedAt: Date, // última consulta da posição no Wikidata
    positionSource: { type: String, enum: ['sumula', 'elenco', 'perfil', 'wikidata', 'admin'] },
    positionLocked: { type: Boolean, default: false }, // posição definida pelo admin: o sync não altera
    photoSource: { type: String, enum: ['highlightly', 'wikimedia', 'manual'] },
    photoCredit: String, // crédito exigido pela licença (autor · licença)
    photoSourceUrl: String, // página do arquivo (ex.: Wikimedia Commons)
    photoCheckedAt: Date, // última busca no Wikimedia
    nationality: String,
    birthDate: Date,
    position: { type: String, enum: POSITIONS, index: true },
    positionDetail: String,
    club: { type: Schema.Types.ObjectId, ref: 'Club', index: true },
    leagueKey: { type: String, index: true },
    shirtNumber: Number,
    foot: String,
    height: String,
    marketValue: { value: Number, currency: String, recordedAt: String },
    status: { type: String, enum: PLAYER_STATUS, default: 'nao_informado', index: true },
    statusLocked: { type: Boolean, default: false }, // status definido pelo admin: o sync não altera
    statusUntil: Date, // fim previsto (lesão/suspensão) definido pelo admin
    statusNote: String,
    price: { type: Number, default: 5, index: true },
    priceSetAt: Date,
    priceChangedAt: Date, // última valorização/desvalorização por rodada
    seasonStats: {
      games: { type: Number, default: 0 },
      minutes: { type: Number, default: 0 },
      goals: { type: Number, default: 0 },
      assists: { type: Number, default: 0 },
      yellow: { type: Number, default: 0 },
      red: { type: Number, default: 0 },
      points: { type: Number, default: 0 },
      avgPoints: { type: Number, default: 0 },
    },
    lastSeenAt: Date, // última partida das 5 ligas em que apareceu
    profileSyncedAt: Date,
    active: { type: Boolean, default: true, index: true }, // false = deixou as 5 ligas
  },
  { timestamps: true },
);
playerSchema.index({ name: 'text', fullName: 'text' });
export const Player = mongoose.model('Player', playerSchema);

// ---------- Partidas ----------
export const MATCH_STATUS = ['agendado', 'ao_vivo', 'encerrado', 'adiado', 'cancelado'] as const;
const matchSchema = new Schema(
  {
    leagueKey: { type: String, required: true, index: true },
    season: Number,
    matchday: Number,
    kickoff: { type: Date, index: true },
    status: { type: String, enum: MATCH_STATUS, default: 'agendado', index: true },
    home: { type: Schema.Types.ObjectId, ref: 'Club' },
    away: { type: Schema.Types.ObjectId, ref: 'Club' },
    score: { home: Number, away: Number },
    externalIds: ext,
    statsStatus: { type: String, enum: ['pendente', 'ok', 'indisponivel'], default: 'pendente', index: true },
    statsSyncedAt: Date,
    statsSource: String, // quem fechou a estatística: api-football ou highlightly
    liveReads: { type: Number, default: 0 }, // leituras parciais do box-score com o jogo rolando
    liveReadAt: Date,
    afPlayersReadAt: Date,
    afFinalReadAt: Date,
    goalFinalReadAt: Date, // leitura final na GOAL API
    fsPending: Boolean, // fechado pela GOAL API; falta a Highlightly completar as faltas sofridas (manual)
    goalStatsReadAt: Date,
    goalEventsScore: String, // placar quando os gols foram lidos pela última vez // leitura final (jogadores) depois do apito na API-Football // última leitura da estatística de jogadores na API-Football
  },
  { timestamps: true },
);
export const Match = mongoose.model('Match', matchSchema);

// ---------- Estatística do jogador por partida (dados reais) ----------
const pmsSchema = new Schema(
  {
    player: { type: Schema.Types.ObjectId, ref: 'Player', index: true },
    match: { type: Schema.Types.ObjectId, ref: 'Match', index: true },
    club: { type: Schema.Types.ObjectId, ref: 'Club' },
    leagueKey: String,
    kickoff: Date,
    position: String,
    minutes: Number,
    started: Boolean,
    goals: Number,
    assists: Number,
    shotsTotal: Number,
    shotsOnTarget: Number,
    shotsOffTarget: Number,
    foulsCommitted: Number,
    foulsSuffered: Number,
    offsides: Number,
    tackles: Number,
    interceptions: Number,
    saves: Number,
    goalsConceded: Number,
    yellow: Number,
    red: Number,
    secondYellow: Number,
    penaltiesMissed: Number,
    penaltiesSaved: Number, // null quando a fonte não informa
    penaltiesWon: Number,
    shotsPost: Number, // bola na trave
    penaltiesCommitted: Number,
    ownGoals: Number,
    cleanSheet: Boolean,
    onFrom: Number, // minuto em que entrou (ao vivo, para SG/GS)
    onTo: Number, // minuto em que saiu (999 = em campo)
    provisional: Boolean, // só lances ao vivo (API-Football) até a estatística completa chegar
    rating: Number,
    points: { type: Number, default: 0 },
    breakdown: [{ rule: String, label: String, qty: Number, points: Number, _id: false }],
  },
  { timestamps: true },
);
pmsSchema.index({ player: 1, match: 1 }, { unique: true });
export const PlayerMatchStat = mongoose.model('PlayerMatchStat', pmsSchema);

// ---------- Técnicos (elenco oficial da football-data.org) ----------
const coachSchema = new Schema(
  {
    name: { type: String, required: true },
    normName: String,
    externalIds: { footballData: { type: Number, index: true, sparse: true } },
    club: { type: Schema.Types.ObjectId, ref: 'Club', index: true },
    leagueKey: { type: String, index: true },
    nationality: String,
    birthDate: Date,
    photo: String,
    active: { type: Boolean, default: true, index: true }, // false = saiu do clube
    price: { type: Number, default: 5 },
    priceSetAt: Date,
    seasonStats: { games: { type: Number, default: 0 }, points: { type: Number, default: 0 }, avgPoints: { type: Number, default: 0 } },
  },
  { timestamps: true },
);
export const Coach = mongoose.model('Coach', coachSchema);

// ---------- Notificações push (Web Push) ----------
const pushSubSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', index: true, required: true },
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: String, auth: String },
    userAgent: String,
  },
  { timestamps: true },
);
export const PushSubscription = mongoose.model('PushSubscription', pushSubSchema);

/** Evita mandar o mesmo alerta duas vezes (jogo + jogador + time). */
const notifyLogSchema = new Schema({ key: { type: String, unique: true, required: true } }, { timestamps: true });
export const NotifyLog = mongoose.model('NotifyLog', notifyLogSchema);

// ---------- Rodadas do EuroResenha ----------
const rodadaSchema = new Schema(
  {
    number: { type: Number, required: true, unique: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    lockAt: Date, // mercado fecha no 1º jogo da rodada
    status: { type: String, enum: ['aberta', 'fechada', 'pontuada'], default: 'aberta' },
    manual: { type: Boolean, default: false }, // horário definido pelo admin: o recálculo automático não mexe
    // "Abertura do mercado" pelo admin: a rodada termina e o mercado só reabre a partir desse horário
    marketOpensAt: Date,
    // time(s) que mais pontuaram (empate = todos), definidos quando a rodada é encerrada
    champions: [{ team: { type: Schema.Types.ObjectId, ref: 'FantasyTeam' }, name: String, points: Number, _id: false }],
  },
  { timestamps: true },
);
export const Rodada = mongoose.model('Rodada', rodadaSchema);

// ---------- Configuração do jogo (pontuação, mercado, regras) ----------
const gameConfigSchema = new Schema(
  {
    singleton: { type: String, default: 'main', unique: true },
    initialBudget: Number,
    squad: { maxPlayers: Number, maxPerClub: Number, limits: Schema.Types.Mixed },
    formations: Schema.Types.Mixed,
    captainMultiplier: Number,
    pricing: Schema.Types.Mixed,
    scoring: Schema.Types.Mixed,
  },
  { timestamps: true, minimize: false },
);
export const GameConfig = mongoose.model('GameConfig', gameConfigSchema);

// ---------- Times fantasy ----------
const fantasyTeamSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', unique: true },
    name: { type: String, required: true, trim: true },
    crest: { shape: String, primary: String, secondary: String, initials: String },
    kit: { pattern: String, primary: String, secondary: String, tertiary: String, collar: String, sponsor: String },
    budget: Number,
    squad: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    formation: { type: String, default: '4-3-3' },
    starters: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    captain: { type: Schema.Types.ObjectId, ref: 'Player' },
    luxury: { type: String, enum: ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA', null] }, // posição do reserva de luxo
    coach: { type: Schema.Types.ObjectId, ref: 'Coach' },
    bench: { GOL: { type: Schema.Types.ObjectId, ref: 'Player' }, ZAG: { type: Schema.Types.ObjectId, ref: 'Player' }, LAT: { type: Schema.Types.ObjectId, ref: 'Player' }, MEI: { type: Schema.Types.ObjectId, ref: 'Player' }, ATA: { type: Schema.Types.ObjectId, ref: 'Player' } }, // reservas: 1 por posição
    marketOpenUntil: Date, // mercado reaberto só para este time pelo admin, até este horário
    lineupValid: { type: Boolean, default: false }, // escalação passou na validação completa ao ser salva
    totalPoints: { type: Number, default: 0 },
    // quanto o elenco comprado valorizou/desvalorizou no encerramento da última rodada
    lastPriceChange: { rodadaNumber: Number, up: Number, down: Number },
    // campeão da rodada: a animação de parabéns aparece no próximo acesso até ser vista
    celebrations: [{ rodada: { type: Schema.Types.ObjectId, ref: 'Rodada' }, rodadaNumber: Number, points: Number, seenAt: Date, _id: false }],
  },
  { timestamps: true },
);
export const FantasyTeam = mongoose.model('FantasyTeam', fantasyTeamSchema);

// Foto da escalação congelada no fechamento da rodada + pontuação
const lineupSnapshotSchema = new Schema(
  {
    team: { type: Schema.Types.ObjectId, ref: 'FantasyTeam', index: true },
    rodada: { type: Schema.Types.ObjectId, ref: 'Rodada', index: true },
    rodadaNumber: Number,
    formation: String,
    starters: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    captain: { type: Schema.Types.ObjectId, ref: 'Player' },
    luxury: { type: String, enum: ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA', null] }, // posição do reserva de luxo
    coach: { type: Schema.Types.ObjectId, ref: 'Coach' },
    bench: { GOL: { type: Schema.Types.ObjectId, ref: 'Player' }, ZAG: { type: Schema.Types.ObjectId, ref: 'Player' }, LAT: { type: Schema.Types.ObjectId, ref: 'Player' }, MEI: { type: Schema.Types.ObjectId, ref: 'Player' }, ATA: { type: Schema.Types.ObjectId, ref: 'Player' } },
    coachPoints: { type: Number, default: 0 },
    points: { type: Number, default: 0 },
    players: [{ player: { type: Schema.Types.ObjectId, ref: 'Player' }, points: Number, captain: Boolean, subFor: { type: Schema.Types.ObjectId, ref: 'Player' }, luxury: Boolean, _id: false }],
  },
  { timestamps: true },
);
lineupSnapshotSchema.index({ team: 1, rodada: 1 }, { unique: true });
export const LineupSnapshot = mongoose.model('LineupSnapshot', lineupSnapshotSchema);

const transactionSchema = new Schema(
  {
    team: { type: Schema.Types.ObjectId, ref: 'FantasyTeam', index: true },
    player: { type: Schema.Types.ObjectId, ref: 'Player' },
    type: { type: String, enum: ['compra', 'venda'] },
    price: Number,
  },
  { timestamps: true },
);
export const Transaction = mongoose.model('Transaction', transactionSchema);

// ---------- Ligas ----------
const fantasyLeagueSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['publica', 'privada'], default: 'privada' },
    inviteCode: { type: String, unique: true, index: true },
    owner: { type: Schema.Types.ObjectId, ref: 'User' },
    members: [{ type: Schema.Types.ObjectId, ref: 'FantasyTeam' }],
    description: String,
  },
  { timestamps: true },
);
export const FantasyLeague = mongoose.model('FantasyLeague', fantasyLeagueSchema);

// ---------- Sincronização ----------
const syncLogSchema = new Schema(
  {
    provider: String,
    operation: String,
    trigger: { type: String, enum: ['manual', 'automatico'] },
    status: { type: String, enum: ['rodando', 'ok', 'parcial', 'erro'], default: 'rodando' },
    requests: { type: Number, default: 0 },
    summary: Schema.Types.Mixed,
    message: String,
    errors: [{ at: Date, message: String, context: String, _id: false }],
    finishedAt: Date,
  },
  { timestamps: true, suppressReservedKeysWarning: true },
);
export const SyncLog = mongoose.model('SyncLog', syncLogSchema);

const apiUsageSchema = new Schema({ provider: String, day: String, count: { type: Number, default: 0 } });
apiUsageSchema.index({ provider: 1, day: 1 }, { unique: true });
export const ApiUsage = mongoose.model('ApiUsage', apiUsageSchema);

/** Mapeamento manual/resolvido de ids de liga nos provedores (ex.: id da Premier League na Highlightly). */
const providerMapSchema = new Schema({ provider: String, kind: String, key: String, externalId: Number, label: String });
providerMapSchema.index({ provider: 1, kind: 1, key: 1 }, { unique: true });
export const ProviderMap = mongoose.model('ProviderMap', providerMapSchema);

/** Ajustes de dados que rodam uma única vez (ex.: correção de uma rodada). */
const migrationSchema = new Schema({ key: { type: String, unique: true }, ranAt: Date, result: Schema.Types.Mixed });
export const Migration = mongoose.model('Migration', migrationSchema);
