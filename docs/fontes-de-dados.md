# Fontes de dados — comparação e escolha

Pesquisa feita em 10/12/2026 nas páginas oficiais de cada serviço. Preços e limites mudam: confira antes de contratar.

## Comparação

| Critério | API-Football | football-data.org | Sportmonks | ESPN | **Highlightly** |
|---|---|---|---|---|---|
| 5 ligas na temporada 2026/27 (grátis) | ❌ grátis só 2022–2024 | ✅ | ❌ grátis só Dinamarca e Escócia | — (não oficial) | ✅ (segundo o fornecedor) |
| Elencos / jogadores | Pago | Só a partir do plano Deep Data | Pago (€29) | Não documentado | ✅ via box-score e `/players/{id}` |
| Minutos, titularidade | Pago | Pago | Pago | Não documentado | ✅ `minutesPlayed`, `isSubstitute` |
| Gols, assistências, cartões | Pago | Pago | Pago | Não documentado | ✅ box-score + `/events` |
| Desarmes, interceptações, defesas, finalizações | Pago | ❌ | Pago | Não documentado | ✅ box-score |
| Escalações e resultados | Pago | Resultados ✅ / escalações pagas | Pago | Não documentado | ✅ |
| Lesões | Pago | ❌ | Pago (lesões e suspensões) | — | Lesões ✅ (`injuries`); **suspensões ❌** |
| Limite grátis | 100 req/dia, 10/min | 10 req/min | 180 req/h por endpoint | Sem regras públicas | 100 req/dia |
| Plano pago mais barato | US$ 16/mês (7.500/dia) | Deep Data ~€29/mês | €29/mês (5 ligas) | — | US$ 9,49/mês |
| Uso e redistribuição | Contas individuais; proibido multiplicar contas grátis | Exige crédito "Football data provided by the Football-Data.org API" | — | Sem termos para terceiros | Pode guardar e mostrar aos usuários do app; proibido revender/republicar como API ou feed; imagens: o fornecedor não é dono e o uso comercial é responsabilidade do app |

Fontes oficiais: api-football.com/pricing e guia "How to get all data from a league" (restrição de temporadas do plano grátis); football-data.org/coverage e /pricing; sportmonks.com/football-api/plans-pricing e FAQ; highlightly.net/football-api/documentation (OpenAPI `docs.json`) e highlightly.net/terms (seções 4, 6.1, 6.3 e 6.4); docs.football-data.org (endpoints v4).

## Escolha

- **Fonte principal (jogadores e estatísticas): Highlightly.** É a única com plano grátis que, segundo o fornecedor, cobre a temporada atual das 5 ligas com estatísticas individuais por partida. Ela só passa a valer como fonte depois que `npm run test:providers` confirmar isso com requisições reais.
- **Fonte secundária (calendário, resultados, clubes e escudos): football-data.org.** É grátis e estável, cobre as 5 ligas e custa só ~10 requisições por sincronização completa. Assim a cota diária da Highlightly fica livre para as estatísticas.
- **Plano B:** se a Highlightly não servir, o caminho mais barato é a API-Football Pro (US$ 16/mês). Basta escrever `server/src/providers/apiFootball.ts` implementando a interface `StatsProvider`. O restante da aplicação não muda.

## O que NÃO está disponível no plano atual (e como o app trata)

| Informação | Situação | No app |
|---|---|---|
| Suspensões | Nenhuma das duas fontes informa | Status "suspenso" nunca é atribuído automaticamente |
| Pênaltis defendidos | Highlightly não informa no box-score | Regra existe, mas não pontua (campo `null`) |
| Bloqueios, cortes e recuperações (CBIT do FPL) | Só há desarmes e interceptações | A regra de contribuição defensiva usa só essas duas |
| Valor de mercado, pé, altura, nacionalidade | Vêm do perfil (`/players/{id}`), 1 requisição por jogador | Aparece "Não informado" até o perfil ser sincronizado |
| Elenco completo antes de o jogador entrar em campo | A Highlightly não filtra jogadores por clube | O jogador entra na base quando aparece no box-score de uma partida das 5 ligas |

## Orçamento de requisições (plano grátis da Highlightly: 100/dia)

- Partidas da temporada: ~5 req por liga (a cada 2 dias).
- Estatísticas: 2 req por partida encerrada (box-score + eventos). Uma rodada das 5 ligas tem ~48 jogos, ou ~96 requisições.
- Perfis: 1 req por jogador, com 20% da cota diária reservada para isso.
- Na primeira carga, o sistema importa as partidas mais recentes primeiro e completa o histórico ao longo dos dias. O limite nunca é ultrapassado: o contador fica no banco e zera às 00:00 UTC.

## Fotos dos jogadores

Ordem de prioridade:

1. **Manual (Admin)**: na página do jogador, o admin cola a URL de uma imagem que tem direito de usar e o crédito. Essa foto fica travada e nenhuma sincronização a sobrescreve.
2. **Highlightly**: o campo `logo` do jogador, quando a API envia (a documentação diz "se disponível"; no plano gratuito praticamente não vem).
3. **Wikimedia Commons** (operação `fotos` no Admin e na rotina diária): procura o jogador no Wikidata e só aceita quando ele é jogador de futebol (P106 = Q937857) e bate a data de nascimento ou o clube (P54). Pega a imagem P18 no Commons e só usa com licença livre: CC0, CC BY, CC BY-SA ou domínio público. Licenças NC/ND ficam de fora. O crédito (autor · licença · Wikimedia Commons) aparece com link na página do jogador. Cada jogador é verificado no máximo a cada 30 dias.
4. Sem foto: as iniciais do jogador.

Não usamos imagens de sites como Sofascore ou FootyLogos, porque não há licença de uso para elas.

## Elencos completos

A Highlightly só cria jogadores a partir das súmulas das partidas sincronizadas. Quem não jogou nem foi relacionado nessas partidas (lesionado, suspenso ou fora da lista) não aparece. Por isso a operação "Calendário e clubes" usa o `squad` que a football-data.org devolve junto com `/competitions/{code}/teams`, sem requisição extra. Todo jogador inscrito vira jogador do mercado. Quando a mesma pessoa aparece depois numa súmula da Highlightly, os dois registros são unidos pelo nome e pela data de nascimento (`samePerson`); não é criado jogador duplicado.
