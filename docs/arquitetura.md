# Arquitetura

## Diagnóstico inicial
O repositório `euroresenha` estava **vazio** em 10/12/2026, sem nenhum commit. Não havia código para preservar, então o projeto foi criado do zero com a stack pedida.

## Visão geral

```
euroresenha/
├── server/  Node.js + Express + TypeScript + Zod + Mongoose
│   └── src/
│       ├── config/     env (Zod), as 5 ligas permitidas
│       ├── db/         MongoDB (Atlas/local ou embutido em ./data/db)
│       ├── models/     usuários, competições, clubes, jogadores, partidas, estatísticas,
│       │               rodadas, configuração, times, escalações, ligas, logs, uso de API
│       ├── providers/  integrações externas (football-data.org, Highlightly) + interface comum
│       ├── services/   sync (importação/atualização), vinculação entre fontes, jogadores,
│       │               rodadas, fantasy (mercado/escalação), configuração do jogo
│       ├── scoring/    motor de pontuação + regras padrão (editáveis no admin)
│       ├── routes/     auth, dados públicos, time, ligas, rankings, admin
│       ├── jobs/       agendador (cron)
│       └── scripts/    test:providers (requisições reais)
├── web/     React + TypeScript + Vite + Tailwind
│   └── src/pages: Início, Mercado, Meu time (campo), Calendário, Rodadas, Ligas, Rankings, Perfil, Jogador, Admin
├── scripts/setup.mjs  configuração guiada das chaves
└── docs/
```

## Fluxo dos dados
1. **Calendário** (football-data.org): clubes e partidas das 5 ligas, com `season=2026`.
2. **Partidas na Highlightly**: as mesmas partidas, vinculadas pelo par de clubes ± 3 dias, para obter o id que dá acesso ao box-score.
3. **Estatísticas**: o box-score de cada partida encerrada cria ou atualiza o jogador (id da Highlightly, sem duplicar), o clube atual (o da partida mais recente) e a estatística da partida, e calcula os pontos.
4. **Perfis**: nascimento, nacionalidade, pé, altura, posição detalhada (zagueiro × lateral), valor de mercado, lesão ativa e clube atual. Um clube fora das 5 ligas, sem o jogador aparecer em 30 dias, deixa o jogador inativo.
5. **Rodadas**: janelas semanais de terça a segunda (horário de Brasília) geradas a partir do calendário real. O mercado fecha no primeiro jogo da janela, a escalação é congelada e a rodada é pontuada quando todas as estatísticas chegam (ou 4 dias depois do fim).

## Deduplicação
- Clubes: id do fornecedor e, na falta dele, nome normalizado (acentos, sufixos como FC/CF/AC e apelidos conhecidos). Casos duvidosos vão para **Admin → Clubes** para unir ou separar.
- Jogadores: um único registro por id da Highlightly.
- Partidas: um registro com `externalIds.footballData` e `externalIds.highlightly`.

## Segurança
- As chaves das APIs ficam só no `.env` do backend. O frontend nunca as recebe.
- Senhas com bcrypt (custo 12), JWT com segredo gerado pelo setup.
- Validação de entrada com Zod em todas as rotas, helmet (CSP), rate limit e CORS restrito ao localhost.
- Admin por papel (`role=admin`), concedido a quem está em `ADMIN_EMAILS` ou ao primeiro cadastro, se a lista estiver vazia.

## Trocar de fornecedor
Implemente `CalendarProvider` ou `StatsProvider` (`server/src/providers/types.ts`) e registre em `providers/index.ts`. Modelos, pontuação, mercado e telas não dependem do fornecedor.
