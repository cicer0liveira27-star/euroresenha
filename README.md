# ⚽ EuroResenha — Fantasy 2026/2027

Fantasy football da Premier League, La Liga e Serie A (até a rodada 15 também Bundesliga e Ligue 1), com **jogadores reais** e **pontuação calculada a partir dos eventos reais** de cada partida. Moeda fictícia: **Créditos (CR)**.

- Dados de calendário e resultados: **football-data.org**
- Jogadores, estatísticas por partida, perfis e lesões: **Highlightly**
- Comparação das fontes e o que falta em cada plano: [`docs/fontes-de-dados.md`](docs/fontes-de-dados.md)
- Arquitetura: [`docs/arquitetura.md`](docs/arquitetura.md)

---

## Passo a passo (Windows, Mac ou Linux)

### 1. Instale o Node.js (só na primeira vez)
Baixe a versão **LTS** em https://nodejs.org e instale. Para conferir, abra o terminal (no Windows, "Prompt de Comando" ou "PowerShell") e rode:
```bash
node -v
```
Tem que aparecer `v20` ou maior.

### 2. Baixe o projeto
```bash
git clone https://github.com/cicer0liveira27-star/euroresenha.git
cd euroresenha
npm install
```
Na primeira vez, o `npm install` também baixa um MongoDB embutido (~100 MB). Por isso você **não precisa instalar banco de dados**.

### 3. Cole as chaves
```bash
npm run setup
```
O assistente pede:
1. a chave da **football-data.org**
2. a chave da **Highlightly** (ele descobre sozinho se é do site da Highlightly ou do RapidAPI)
3. o limite diário do seu plano Highlightly (Enter = 100, plano grátis)
4. o **seu e-mail**, que vira administrador quando você se cadastrar no site
5. MongoDB: só aperte Enter para usar o banco embutido

Ele testa cada chave na hora (✅/❌) e grava o arquivo `.env`.

### 4. Confirme os dados reais
```bash
npm run test:providers
```
Faz requisições reais e mostra os clubes das 5 ligas, as partidas da temporada 2026/27, um box-score com estatísticas de jogadores e um perfil. Usa ~8 requisições da cota diária da Highlightly.

### 5. Abra o site
```bash
npm run dev
```
Acesse **http://localhost:5173** e cadastre-se com o e-mail do passo 3.

### 6. Primeira importação (uma vez)
No site, vá em **Admin → Sincronização** e clique, nesta ordem:
1. **Calendário e clubes** (~1 minuto)
2. **Partidas na Highlightly**
3. **Estatísticas e jogadores**: o mercado começa a ganhar jogadores reais
4. **Perfis dos jogadores**

Depois disso, tudo roda sozinho (`AUTO_SYNC=true`): calendário a cada 3 horas, rotina completa todo dia às 03:10 (horário de Brasília) e fechamento/pontuação das rodadas a cada 10 minutos.

> **Plano grátis da Highlightly (100 req/dia):** a primeira carga leva alguns dias para cobrir todas as partidas já jogadas da temporada. As mais recentes entram primeiro. O app nunca passa do limite diário.

---

## Link público (Vercel)

O projeto está ligado à Vercel: **cada push na `main` publica sozinho**.
- Endereço: **https://euroresenha.vercel.app**
- Banco: MongoDB Atlas (`MONGODB_URI`). Na Vercel não existe banco embutido.
- Chaves e segredos ficam em **Vercel → Project → Settings → Environment Variables**, nunca no código.
- Rotina diária automática: Vercel Cron em `/api/cron/daily` (06:10 UTC = 03:10 em Brasília). O fechamento e a pontuação das rodadas também rodam conforme o site recebe visitas.
- No MongoDB Atlas, em **Network Access**, libere `0.0.0.0/0` (a Vercel não tem IP fixo no plano grátis).

## Comandos

| Comando | O que faz |
|---|---|
| `npm run setup` | Configura ou atualiza as chaves no `.env` |
| `npm run test:providers` | Teste com requisições reais às duas fontes |
| `npm run dev` | Site (5173) + API (4000) em modo desenvolvimento |
| `npm test` | Testes automatizados (lógica + integração com banco embutido) |
| `npm run build` e `npm start` | Versão de produção: a API serve o site em http://localhost:4000 |

## Regras do jogo (padrão, editáveis em Admin)
- Orçamento inicial de **100 CR**; elenco de até 15 jogadores (2 GOL, 4 ZAG, 3 LAT, 5 MEI, 4 ATA), no máximo 3 por clube.
- Escalação: 11 titulares numa formação válida (4-3-3, 4-4-2, 3-5-2…) e um **capitão (pontos ×2)**.
- **Rodada EuroResenha**: de terça a segunda (horário de Brasília). O mercado fecha no primeiro jogo da rodada.
- **Abertura do mercado** (Admin → Sincronização): encerra a rodada em andamento no horário escolhido. A pontuação fica final, os jogadores valorizam/desvalorizam, o time que mais pontuou recebe uma notificação e uma animação de parabéns no próximo acesso, e o mercado só reabre nesse horário.
- **Vender time todo** (Meu time e Mercado): com o mercado aberto, vende de uma vez todos os titulares e o técnico pelo preço atual; o valor volta para o saldo. Os reservas continuam no banco (não custam saldo).
- **Ligas em jogo** (`server/src/config/leagues.ts`): desde a rodada 16 só Premier League, La Liga e Serie A. Bundesliga e Ligue 1 ficam no histórico: os jogos delas até a rodada 15 continuam valendo, mas saem do calendário, do mercado, das sincronizações e da pontuação. Quem ainda tem jogador delas no elenco vê o aviso no Meu time e pode vendê-lo; ele não pontua mais.
- **Adversário da rodada**: no mercado, na troca de jogador e na escalação, cada jogador mostra contra quem o clube dele joga na rodada (casa ou fora, dia e hora). Com o mercado aberto, vale a próxima rodada; com ele fechado, a rodada em andamento.
- **Pontuação**: valores padrão do Fantasy Premier League (gol, assistência, jogo sem sofrer gol, defesas, cartões, gol contra etc.). Tudo é configurável em **Admin → Pontuação**, com botão para recalcular tudo.
- Informação que a fonte não fornece aparece como **"Não informado"**. Nada é inventado ou simulado.

## Variáveis de ambiente
Veja [`.env.example`](.env.example). Nunca commite o `.env`, porque ele está no `.gitignore`.

## Créditos
Football data provided by the Football-Data.org API. Dados de jogadores e estatísticas: Highlightly. Fotos e escudos são fornecidos pelas fontes para identificação; verifique os direitos antes de qualquer uso comercial.
