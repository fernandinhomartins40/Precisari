# Precisari: plano de produto
> Gerado em 13/12/2026 a partir da auditoria FUSE e de pesquisa de mercado. Commit: 44b2d05. Para implementar com o Claude Code: comece pela seção 9.

## 1. Resumo em uma página

**O que é.** App (iOS, Android e web) que diz ao anfitrião de Airbnb quanto cobrar em cada noite e explica o motivo em português simples. Cruza o calendário do anúncio (iCal) com feriados e emendas, férias escolares por estado, eventos locais e clima. O anfitrião aprova com um toque; na fase 2, os preços vão sozinhos ao Airbnb pelo Channex. O preço é calculado por um motor determinístico (`packages/pricing-engine`); a IA só explica e classifica eventos (`CLAUDE.md`, regra 3).

**Para quem.** Anfitrião pequeno com 1 a 3 imóveis, renda complementar, que gerencia pelo celular e define preço "no feeling" (`docs/modelo-de-negocios.md` §3).

**Por que alguém pagaria.** Porque cobra o mesmo preço todo dia e perde nos feriados e nos dias vazios; o Preço Inteligente do Airbnb não explica e tende a baixar o preço; o PriceLabs é feito para gestor profissional e custa R$ 47,50 por anúncio no Brasil ([PriceLabs](https://hello.pricelabs.co/plans/)). A Precisari custaria R$ 29,90 e fala a língua do anfitrião.

**Estado atual em uma frase.** MVP completo em código (API NestJS, web Next.js, app Expo, worker BullMQ, motor com testes, checkout Asaas, admin), publicado em precisari.com.br e api.precisari.com.br, mas com adapters falsos para endereço, push e IA em produção, sem beta com anfitriões reais (marco M6) e com a publicação nas lojas parada em 8 itens (`docs/publicacao-lojas.md`).

**Nota na matriz FUSE:** 71 (operacional, classe C). Segurança 13/18 (2FA do admin já feito no piloto, patch pendente de push), completude 6/15.

**Recomendação: levar ao mercado como beta pago, com foco em web e PWA primeiro.** A tese é boa e o produto está pronto para 20 anfitriões reais. O maior risco não é técnico: é provar ganho de receita e resolver a regra das lojas. Começar pelo navegador evita a rejeição na Apple e acelera o beta.

**Três próximos passos.**
1. Ativar as integrações reais em produção (Google Places, push Expo com `eas init`, IA Anthropic, Velomail) e publicar o 2FA do admin.
2. Beta fechado (M6) com 20 anfitriões em 3 cidades com eventos curados, medindo receita contra os 90 dias anteriores.
3. Lançar a "calculadora de quanto você está perdendo" como isca e abrir a lista de espera.

## 2. Nome, marca e domínio

- **Domínio:** `precisari.com.br` (apex, `www` redireciona) e `api.precisari.com.br`, na VPS-A 72.60.10.108. O e-mail transacional sai por adapter (Velomail ou Resend, `apps/api/src/integrations/email`). O código cita também `demo.precisari.com.br` como endereço de uma foto de demonstração (`apps/mobile/src/lib/mock-data.ts`, `DEMO_PHOTO_URL`); esse hostname não consta entre os do inventário FUSE.
- **Nome:** fica Precisari.
- **O nome combina?** Sim. Remete a "preço" e "precisão", tem sonoridade italiana que lembra hospitalidade e não colide com termos genéricos. Ponto de atenção: a grafia não é óbvia ao ouvir (pode virar "Precisare" ou "Precisary"). Sugestão: registrar variações de grafia comuns como domínio que redireciona, o que já está no próprio plano (`docs/modelo-de-negocios.md` §13), e garantir o @ nas redes.
- **Pendências:** registro no INPI (classe 42) e identidade visual definitiva (PRD §12; há `docs/brand-guide.md`).

## 3. O que o produto faz hoje

Stack: pnpm + Turborepo, NestJS + Prisma (20 modelos) + PostgreSQL, BullMQ + Redis, Next.js App Router, Expo Router (`CLAUDE.md`).

| Módulo | O que faz | Evidência |
|---|---|---|
| Contas | Login por código no e-mail (OTP), refresh token, exclusão de conta no app e na web | `apps/api/src/auth`, `apps/api/test/auth.spec.ts`; `apps/web/src/app/excluir-conta` |
| Imóveis | Cadastro com endereço, tipo de destino, mínimo e máximo de preço, custos | `apps/api/src/properties`; `apps/api/src/integrations/geo/destination-type.ts` |
| Calendário | Importação iCal (datas ocupadas), noites órfãs | `apps/api/src/calendar`; `apps/api/test/properties-calendar.spec.ts` |
| Motor de preço | Fórmula determinística com sazonalidade, demanda, ocupação, clima, arredondamento e mapa de calor | `packages/pricing-engine/src/{engine,seasonality,demand,occupancy,weather,heat,rounding}.ts`, testes em `__tests__` |
| Dados locais | Feriados (BrasilAPI), férias escolares, clima (Open-Meteo), eventos com curadoria no admin | `apps/api/src/integrations/{holidays,weather}`; modelos `Holiday`, `SchoolVacation`, `Event`, `WeatherForecast` em `apps/api/prisma/schema.prisma` |
| Recomendações | Ações por noite com aprovação, explicação por LLM com saída validada e template de reserva | `apps/api/src/recommendations`, `explanations`; `apps/api/src/integrations/llm/{anthropic.adapter,templates}.ts` |
| Notificações | Push Expo e e-mail (Velomail ou Resend) | `apps/api/src/integrations/{push,email}` |
| Resultados | Insights de receita e lucro | `apps/api/src/insights`; `apps/web/src/app/app/resultados` |
| Assinaturas | Planos Grátis, Pro (R$ 29,90/imóvel) e Automático (R$ 44,90/imóvel), anual com 2 meses grátis, 14 dias de teste, checkout web pelo Asaas com conta compartilhada e prefixo `precisari:` | `apps/api/src/billing/plans.ts`; `apps/api/src/integrations/billing/{asaas.adapter.ts,README.md}`; `apps/web/src/app/checkout` |
| Channex (fase 2) | Esqueleto do adapter e controller | `apps/api/src/integrations/channex`, `apps/api/src/billing/channex.controller.ts` |
| Admin interno | Curadoria de eventos e CRUD, auditoria antes e depois, 2FA TOTP (piloto, sem push) | `apps/web/src/app/admin`; `apps/api/src/admin`; registro do piloto |
| App nativo | Onboarding, abas, detalhe da noite, imóvel, conta; modo demonstração | `apps/mobile/src/app`; `apps/mobile/src/lib/mock-data.ts` |
| Lojas | Política, termos, exclusão de conta, privacy manifest iOS, conta de revisão por código fixo | `docs/publicacao-lojas.md` |
| Integração FUSE | Conector Fuse Admin v1 | `apps/api/src/fuse-admin`; `apps/api/test/fuse-admin.spec.ts` |
| Operação | CI, deploy GHCR → VPS, build mobile | `.github/workflows` (CI, Deploy, Mobile build) |

Testes: 50 arquivos (matriz FUSE); no piloto, API com 193 testes e `turbo run lint typecheck test build` com 30 de 30 tarefas verdes.

## 4. O que falta ou está quebrado

| Item | Evidência | Gravidade |
|---|---|---|
| Busca de endereço falsa em produção: todo endereço vira um imóvel no Campeche | `docs/publicacao-lojas.md` ("Ativar a busca de endereço real") | P0 |
| Push sem `projectId` do EAS: sem token nos builds de loja | `docs/publicacao-lojas.md` | P0 para lojas |
| IA e push em adapter falso em produção | `docs/publicacao-lojas.md`; backlog FUSE item 2 | P1 |
| 2FA do admin pronto mas sem push | Registro do piloto §5 | P1 |
| Razão social, CNPJ e endereço não publicados na política | `docs/publicacao-lojas.md` | P1 |
| `privacidade@precisari.com.br` não recebe mensagens | idem | P1 |
| Revisão jurídica de privacidade e termos | idem | P1 |
| Regra de compras da Apple (3.1.3(b)) e do Google para venda fora do app não decidida | idem; backlog FUSE item 3 | P1 |
| Sem dados de concorrência (decisão correta: sem scraping) e eventos dependem de curadoria manual | `docs/modelo-de-negocios.md` §12 | P2 |
| Channex é só esqueleto; sem resposta sobre certificação | PRD §12 | P2 (fase 2) |
| Beta com 20 anfitriões (M6) não feito; nenhuma prova de ganho de receita | PRD §11 | P1 |
| Sem calculadora de perda nem lista de espera na landing | busca no código sem resultado (`apps/web/src`) | P1 |
| Cinco cidades de lançamento não definidas | PRD §12 | P1 |
| Sem painel de superadmin com métricas de negócio (só curadoria) | backlog FUSE item 4 | P2 |
| Sem rollback automático no deploy | Matriz FUSE, ci_cd | P2 |

## 5. Pesquisa de mercado

### 5.1 Público e problema
- O Airbnb movimentou R$ 113 bilhões na economia brasileira em 2025, alta de 13% sobre 2024 (estudo FGV, [Airbnb News](https://news.airbnb.com/br/airbnb-movimentou-r-113-bilhoes-na-economia-brasileira-em-2025-aponta-est/)).
- Mais de 76 mil anfitriões ativos com 60 anos ou mais no Brasil em dezembro de 2025, crescimento de 155% entre 2020 e 2025 ([Airbnb News, 09/03/2026](https://news.airbnb.com/br/no-brasil-mais-de-76-mil-anfitrioes-no-airbnb-tem-mais-de-60-anos/)). O número total de anfitriões no Brasil não foi encontrado com fonte pública nesta pesquisa.
- **Problema:** preço fixo, Preço Inteligente com tendência a baixar preços e sem considerar as metas do anfitrião ([PriceLabs, artigo comparativo, fonte com interesse comercial](https://hello.pricelabs.co/pt-br/blog/airbnb-precos-inteligentes-vs-pricelabs/)), ferramentas profissionais complexas.
- **Regulação:** pela reforma tributária, só será contribuinte de IBS e CBS a pessoa física com mais de 3 imóveis e receita anual de aluguel acima de R$ 240 mil, a partir de 2027 ([CRC-SP](https://online.crcsp.org.br/portal/noticias/noticia.asp?c=11008)). O público de 1 a 3 imóveis da Precisari fica fora, o que vira mensagem de tranquilidade e possível recurso ("alerta de limite").

### 5.2 Concorrentes
Preços vistos em 12 e 13/12/2026.

| Nome | País | O que faz | Preço público | Ponto forte | Ponto fraco | Fonte |
|---|---|---|---|---|---|---|
| Preço Inteligente (Airbnb) | Global | Ajuste automático dentro do Airbnb | Grátis | Sem integração | Tende a baixar preço, não explica, só Airbnb | [PriceLabs, comparativo](https://hello.pricelabs.co/pt-br/blog/airbnb-precos-inteligentes-vs-pricelabs/) |
| PriceLabs | EUA/Índia | Precificação dinâmica para gestores | R$ 47,50 por anúncio/mês no Brasil; ou 1% da receita; 30 dias grátis | Muito completo, multicanal | Complexo, jargão, painel web | [hello.pricelabs.co/plans](https://hello.pricelabs.co/plans/) |
| AirDNA Adapt | EUA | Precificação com dados de mercado | US$ 20 por anúncio/mês; 30 dias grátis | Base de dados de mercado | Em dólar, foco profissional | [airdna.co/pt-br/pricing](https://www.airdna.co/pt-br/pricing) |
| Stays | BR | PMS e channel manager com precificação inteligente | R$ 79/mês + 2% por reserva (Super Anfitrião) a R$ 249 + 1,7% (Agência); fidelidade de 6 meses | Brasileiro, completo, 300+ canais | Caro para 1 imóvel; fidelidade; demo só para quem tem mais de um imóvel | [stays.net/precos](https://stays.net/precos/) |
| Beyond, Wheelhouse | EUA | Precificação dinâmica | Não consultado nesta etapa | Marcas fortes | Sem foco no Brasil | Citados em `docs/modelo-de-negocios.md` |

### 5.3 Tamanho e tendências
- Impacto de R$ 113 bilhões em 2025, crescimento de 13% (FGV). Noites reservadas por brasileiros cresceram mais de 20% no 1º trimestre de 2026 (mesma fonte).
- Se 10 mil imóveis pagassem o Pro (R$ 29,90), a receita seria ~R$ 3,6 milhões/ano (cálculo inferido de ordem de grandeza).
- **Tendências:** precificação baseada em receita (PriceLabs oferece 1% da receita), crescimento do anfitrião sênior (que precisa de simplicidade e explicação), reforma tributária gerando dúvidas no anfitrião.

### 5.4 O que faz o cliente pagar e o que reclama dos concorrentes
- **Paga por:** ganho de receita visível, menos tempo, entender o porquê, não errar no Carnaval e feriados.
- **Reclama de:** Preço Inteligente baixa demais e não explica (fonte PriceLabs); PriceLabs e AirDNA complexos e em dólar; Stays caro para quem tem 1 imóvel e com fidelidade de 6 meses ([Stays](https://stays.net/precos/)).

### 5.5 Diferencial possível
1. **Explicação em português simples em cada noite** ("Sábado R$ 340: show a 2 km"), com a IA só redigindo e o motor decidindo.
2. **Calendário brasileiro profundo:** emendas, férias por estado, eventos curados por cidade.
3. **Lucro, não só receita:** faxina e custos fixos na conta.
4. **Preço para o pequeno:** R$ 29,90 contra R$ 47,50 do PriceLabs, sem fidelidade.
5. **Prova de resultado:** relatório "você ganhou R$ X a mais que nos 90 dias anteriores" (meta do PRD §1).

## 6. Proposta de produto

**Posicionamento em uma frase.** "A Precisari diz quanto cobrar em cada noite do seu Airbnb e explica o porquê, em português, em menos de um minuto por dia."

**Cliente ideal.** Anfitrião com 1 a 3 imóveis em destino com sazonalidade forte (praia, serra, cidade com eventos), Superhost ou perto disso, que usa o celular para tudo e nunca usou ferramenta de precificação.

**Proposta de valor.** Mais receita sem mais tempo; confiança (você aprova, com limites mínimo e máximo); feito para o Brasil.

**Planos e preços** (os do código, `apps/api/src/billing/plans.ts`, que parecem bem calibrados frente ao mercado):

| Plano | Preço | Lógica |
|---|---|---|
| Grátis | R$ 0, 1 imóvel, 30 dias à frente, resumo semanal | Isca e boca a boca |
| Pro | R$ 29,90 por imóvel/mês (anual com 2 meses grátis) | ~37% abaixo do PriceLabs no Brasil |
| Automático | R$ 44,90 por imóvel/mês | Só quando o Channex estiver certificado; até lá, mostrar como "em breve" |
| Coanfitrião (sugestão nova) | A partir de 4 imóveis: R$ 24,90 por imóvel | Desconto por volume já previsto no plano de negócio §7 |
| Por resultado (experimento) | 10% do ganho comprovado sobre os 90 dias anteriores, com teto | Previsto no plano §7; reduz a objeção de preço |

Teste: 14 dias do Pro sem cartão (já no código). O beta (M6) pode ser grátis por 60 dias em troca de feedback e autorização para casos.

**Canais.** Criadores de conteúdo do nicho Airbnb com link de afiliado; reels "uma técnica por vídeo"; calculadora de perda; grupos de anfitriões; parcerias com coanfitriões, faxineiras e lavanderias; indicação com 1 mês grátis para os dois (plano §9).

**Funil.** Reel ou busca → calculadora (link do iCal ou dados básicos) → "você deixou de ganhar ~R$ X" → cadastro por código no e-mail → imóvel com iCal → primeira recomendação em menos de 3 minutos → push diário → fim do teste → assinatura no site.

## 7. Inventário completo de melhorias

| ID | Área | Melhoria | Por que importa | Prior. | Esf. | Critério de pronto |
|---|---|---|---|---|---|---|
| P-01 | produto | Ligar Google Places em produção (`GEO_PROVIDER=google`) com cache | Endereço falso hoje | P0 | P | Endereço real geocodificado; custo por chamada registrado |
| P-02 | mobile | `eas init` e `projectId` no app | Sem push nos builds de loja | P0 | P | Token de push obtido em build de loja |
| P-03 | produto | Ligar push Expo, IA Anthropic e Velomail em produção | Adapters falsos | P1 | P | Health do admin mostra provedores reais |
| P-04 | segurança | Publicar o 2FA do admin (patch do piloto) | Painel interno sem segundo fator | P1 | P | Admin exige TOTP; testes 193/193 |
| P-05 | LGPD | Publicar razão social, CNPJ e endereço na política | Exigência das lojas e da LGPD | P1 | P | Seção "Quem somos" completa |
| P-06 | LGPD | Caixa `privacidade@` recebendo e respondendo | Política cita o endereço | P1 | P | E-mail de teste recebido |
| P-07 | LGPD | Revisão jurídica de privacidade e termos | Lojas e confiança | P1 | M | Parecer e textos atualizados |
| P-08 | vendas/cobrança | ADR sobre venda fora do app (Apple 3.1.3(b) e Google Play) | Risco de rejeição | P1 | P | ADR com decisão e plano B |
| P-09 | vendas/cobrança | Testar o Asaas ponta a ponta no sandbox (Pix, cartão, boleto, atraso, cancelamento) | Receita | P1 | M | Roteiro registrado e testes com eventos gravados |
| P-10 | produto | Curadoria de eventos das 5 cidades de lançamento | Fator de demanda principal | P1 | M | 5 cidades com eventos de 6 meses à frente |
| P-11 | produto | Sugestão de eventos pelos próprios anfitriões, com moderação | Escala da curadoria | P2 | M | Formulário no app e fila no admin |
| P-12 | produto | Fontes abertas de eventos (prefeituras, calendários oficiais) por importação | Menos trabalho manual | P2 | M | Importador para 1 fonte por cidade |
| P-13 | produto | Relatório de ganho comprovado contra os 90 dias anteriores | Métrica-chave e prova de venda | P1 | M | Relatório mensal com metodologia explicada |
| P-14 | produto | Estadia mínima inteligente e desconto de última hora calibrados | Lucro | P2 | M | Regras no motor com testes |
| P-15 | produto | Alerta do limite da reforma tributária (3 imóveis, R$ 240 mil/ano) | Valor percebido e confiança | P3 | P | Aviso quando a receita anual se aproximar do limite, com fonte |
| P-16 | produto | Channex: certificação, aplicar preço e receber reservas | Plano Automático | P2 | G | Preço aprovado aparece no Airbnb em < 5 min (M7) |
| P-17 | produto | Booking.com (fase 3) | Multicanal | P3 | G | Sincronização via Channex |
| P-18 | produto | Calibração por imóvel com o histórico de reservas | Moat do plano §5 | P3 | G | Fatores ajustados por imóvel com teste |
| P-19 | produto | Dados agregados de mercado da própria base (sem scraping) | Concorrência legal | P3 | G | Benchmark com mínimo de N imóveis por região |
| P-20 | UX | Onboarding em menos de 3 minutos medido | Meta do PRD | P1 | P | Tempo mediano medido < 3 min |
| P-21 | UX | Atalho "copiar preço e abrir o Airbnb" testado em Android e iPhone | Fluxo manual do MVP | P1 | P | Teste em aparelho real |
| P-22 | UX | PWA instalável da web como canal principal enquanto as lojas não aprovam | Evita bloqueio | P1 | M | Manifesto e service worker; instalação em Android e iPhone |
| P-23 | UX | Explicações com teste de leitura por anfitriões | Diferencial | P2 | P | 10 anfitriões entendem sem ajuda |
| P-24 | marketing/SEO | Calculadora "quanto você está perdendo" na landing | Isca do plano §9 | P1 | M | Calculadora sem scraping (iCal ou dados digitados), com resultado e CTA |
| P-25 | marketing/SEO | Lista de espera do beta | Captação | P1 | P | Formulário com consentimento e e-mail de confirmação |
| P-26 | marketing/SEO | Páginas "preço de Airbnb no Carnaval em <cidade>" e calendário de feriados | SEO sazonal | P2 | M | 10 páginas publicadas |
| P-27 | marketing/SEO | Programa de afiliados para criadores | Canal principal | P2 | M | Link com rastreio e comissão |
| P-28 | vendas/cobrança | Indicação: 1 mês grátis para os dois | Plano §9 | P2 | M | Código aplicado no Asaas |
| P-29 | vendas/cobrança | Plano coanfitrião com desconto por volume | Fase 2 do público | P2 | P | Preço por faixa no checkout |
| P-30 | vendas/cobrança | Experimento de cobrança por resultado | Objeção de preço | P3 | M | Cálculo auditável e cobrança mensal |
| P-31 | onboarding | Guia do iCal com vídeo por plataforma | Ativação depende do iCal | P1 | P | Taxa de iCal conectado > 60% |
| P-32 | onboarding | E-mails do teste (D1, D7, D13) com ganho estimado | Conversão | P1 | P | Régua ativa e testada |
| P-33 | suporte | Central de ajuda e contato | Suporte | P1 | P | 15 artigos |
| P-34 | segurança | Painel admin com métricas de negócio e auditoria completa | Backlog FUSE 4 | P2 | M | Painel com ativação, conversão, churn |
| P-35 | segurança | Remover a conta de revisão quando as lojas aprovarem | Código fixo é risco | P2 | P | Variáveis `REVIEW_LOGIN_*` apagadas |
| P-36 | infraestrutura | Decidir `demo.precisari.com.br` (criar no DNS ou trocar a foto de demonstração por um arquivo local) | Referência solta | P2 | P | DNS ou código coerentes |
| P-37 | infraestrutura | Rollback automático no deploy | Matriz ci_cd | P2 | M | Saúde falha volta à imagem anterior |
| P-38 | infraestrutura | Backup cifrado com cópia externa | Dados de clientes | P1 | M | Restore testado |
| P-39 | infraestrutura | Monitor externo | Alerta | P1 | P | Alerta em 5 min |
| P-40 | qualidade | E2E com a API real (hoje o E2E web roda em modo mock) | Confiança | P2 | M | Spec do fluxo diário contra a API |
| P-41 | qualidade | Testes de regressão do motor com cenários reais do beta | Qualidade do preço | P2 | M | 50 cenários reais anonimizados |
| P-42 | mobile | Publicar nas lojas após P-02, P-05 a P-08 | Distribuição | P2 | M | App aprovado nas duas lojas |
| P-43 | produto | Beta fechado com 20 anfitriões (M6) | Validação | P1 | M | Métricas da seção 10 coletadas |
| P-44 | produto | Modo "férias do anfitrião" e bloqueio de datas | Pedido comum (inferido) | P3 | P | Datas bloqueadas sem recomendação |
| P-45 | produto | Clima com efeito por tipo de destino calibrado | Diferencial | P2 | M | Fator de clima com teste por tipo |
| P-46 | marketing/SEO | Casos do beta com números | Prova social | P2 | P | 3 casos publicados |
| P-47 | suporte | WhatsApp de suporte proibido pela regra 1; usar chat no app e e-mail | Coerência com a regra | P2 | P | Canal de suporte no app |
| P-48 | produto | Exportação dos dados do anfitrião | LGPD | P2 | P | CSV com imóveis, preços e ações |

## 8. Roteiro em fases

### Fase 0: arrumar a casa (1 semana)
- **Itens:** P-01, P-02, P-03, P-04, P-38, P-39.
- **Critério de saída:** nenhum adapter falso em produção; 2FA no admin; backup e monitor ativos.

### Fase 1: produto vendável mínimo (2 a 3 semanas)
- **Itens:** P-05, P-06, P-07, P-08, P-09, P-10, P-13, P-20, P-21, P-22, P-24, P-25, P-31, P-32, P-33.
- **Critério de saída:** checkout testado; 5 cidades curadas; calculadora e lista de espera no ar; PWA instalável.

### Fase 2: lançamento (4 a 8 semanas)
- **Itens:** P-43, P-11, P-12, P-14, P-23, P-26, P-27, P-28, P-29, P-34, P-35, P-36, P-37, P-40, P-41, P-42, P-45, P-46, P-47, P-48.
- **Critério de saída:** beta com 20 anfitriões e ganho médio de receita visível; 100 assinantes Pro; app nas lojas.

### Fase 3: crescimento
- **Itens:** P-15, P-16, P-17, P-18, P-19, P-30, P-44.
- **Critério de saída:** plano Automático ativo com Channex; 1.000 imóveis pagantes.

## 9. Plano de execução para o Claude Code

Regras do repositório (`CLAUDE.md`): nada de WhatsApp; nada de scraping; preço só pelo `packages/pricing-engine` (a IA nunca define preço); todo preço respeita mínimo e máximo; toda recomendação com explicação; integrações atrás de adapters em `apps/api/src/integrations/` com fake; código e commits em inglês, interface em pt-BR via i18n; dinheiro em centavos; sem `any`; componentes só com tokens de `packages/design-tokens`; deploy só pela `main`.

### Tarefa 1: integrações reais em produção
- **Objetivo:** nenhum adapter falso em produção.
- **Fecha:** P-01, P-03.
- **Arquivos prováveis:** `apps/api/src/integrations/integrations.module.ts`, `geo/google-places.adapter.ts`, `apps/api/src/admin` (health), `.env.example`.
- **Passos:** garantir que em produção um provedor sem credencial falha na subida (regra do README de integrações); cache agressivo do Places; health mostrando provedor real de cada porta.
- **Critério de aceite:** com `NODE_ENV=production` e provedor falso configurado para geo, a API não sobe; health lista os provedores.
- **Como testar:** testes de configuração; `curl` no health em homologação.
- **Prompt para o Claude Code:**
```
Read CLAUDE.md and apps/api/src/integrations/README.md. Make production refuse to start when GEO, LLM, PUSH or EMAIL providers are set to fake (keep fakes for dev and tests). Add a TTL cache for Google Places geocoding results keyed by normalized address, and expose each adapter's provider name and healthCheck on /admin/health. Update .env.example with variable names only. Add tests for the config guard. Run pnpm lint, typecheck and test. UI text stays in pt-BR via i18n.
```

### Tarefa 2: push nos builds de loja
- **Objetivo:** token de push nos builds EAS.
- **Fecha:** P-02.
- **Arquivos prováveis:** `apps/mobile/app.config.ts`, `apps/mobile/src/lib`.
- **Passos:** ler o `projectId` do ambiente (`EXPO_PUBLIC_EAS_PROJECT_ID` ou `extra.eas.projectId`), documentar o `eas init`.
- **Critério de aceite:** build de loja obtém token (teste manual em aparelho).
- **Prompt para o Claude Code:**
```
In apps/mobile, read the EAS projectId from configuration (app.config.ts extra.eas.projectId fed by an env var) and use it when requesting the Expo push token. Document in docs/publicacao-lojas.md the exact steps for the owner to run eas init. Do not commit any real id or token. Run the mobile typecheck and export:web.
```

### Tarefa 3: calculadora e lista de espera
- **Objetivo:** isca de aquisição sem scraping.
- **Fecha:** P-24, P-25.
- **Arquivos prováveis:** `apps/web/src/app/page.tsx`, nova `apps/web/src/app/calculadora`, `apps/api/src/` (rota pública), `packages/pricing-engine`.
- **Passos:** entrada por link do iCal ou por dados digitados (cidade, preço atual, ocupação média); simular com o motor para 90 dias; mostrar a diferença estimada com aviso de que é estimativa; lista de espera com consentimento.
- **Critério de aceite:** nenhuma chamada ao site do Airbnb; o cálculo usa o mesmo motor; rate limit na rota pública.
- **Como testar:** testes do endpoint; E2E da página.
- **Prompt para o Claude Code:**
```
Build the "quanto você está perdendo" calculator on the web landing without any scraping: the user pastes an iCal URL (read only, same iCal parser as the product) or types city, current nightly price and average occupancy. A public, rate-limited API endpoint runs packages/pricing-engine for the next 90 days with local holidays and events and returns the estimated difference versus a flat price, clearly labeled as an estimate with the method explained. Add a waitlist form with explicit consent stored with its text and timestamp. All strings via i18n in pt-BR. Tests for the endpoint and a Playwright test for the page.
```

### Tarefa 4: relatório de ganho comprovado
- **Objetivo:** provar valor e sustentar a cobrança.
- **Fecha:** P-13.
- **Arquivos prováveis:** `apps/api/src/insights`, `apps/web/src/app/app/resultados`, `apps/mobile/src/app/(tabs)`.
- **Passos:** comparar receita e ocupação dos últimos 30 dias com os 90 anteriores ao uso, por imóvel, separando noites com recomendação aprovada; explicar a metodologia; e-mail mensal.
- **Critério de aceite:** números reproduzíveis em teste com dados fictícios; texto de metodologia na tela.
- **Prompt para o Claude Code:**
```
Add a "ganho comprovado" report in insights: per property, compare revenue, occupancy and average nightly rate for the last 30 days against the 90 days before the user started, and break down nights with approved recommendations versus not. Show the methodology in plain pt-BR (i18n). Send it monthly by email through the existing email port. Cover the calculation with unit tests using fixed fixtures. Money in cents.
```

### Tarefa 5: ADR das lojas e PWA
- **Objetivo:** não depender da aprovação da Apple para vender.
- **Fecha:** P-08, P-22.
- **Arquivos prováveis:** `docs/adr/` (novo), `apps/web/src/app/layout.tsx`, manifesto e service worker.
- **Passos:** ADR com as opções (venda só no site como serviço multiplataforma; compra no app; distribuição só por PWA no iPhone); PWA instalável com push web onde houver suporte.
- **Critério de aceite:** ADR revisado pelo Charles; Lighthouse indica instalável.
- **Prompt para o Claude Code:**
```
Write an ADR in docs/adr comparing store strategies: (a) web-only sales with the app only recognizing the subscription (Apple 3.1.3(b) multiplatform services), (b) in-app purchase, (c) PWA-first on iPhone. Quote the current policy text from the official Apple and Google pages and date it. Then make the Next.js web app an installable PWA (manifest, icons from design tokens, service worker for the app shell only). Do not decide for the owner: mark the decision as pending his approval.
```

### Tarefa 6: curadoria de eventos em escala
- **Objetivo:** 5 cidades curadas e caminho para mais.
- **Fecha:** P-10, P-11, P-12.
- **Arquivos prováveis:** `apps/web/src/app/admin/crud-section.tsx`, `apps/api/src/admin`, modelo `Event`.
- **Passos:** importação CSV de eventos; sugestão de eventos pelos anfitriões com moderação; classificação de impacto pela IA (só classificação, nunca preço).
- **Critério de aceite:** evento sugerido só entra no motor depois de aprovado; auditoria antes e depois.
- **Prompt para o Claude Code:**
```
Scale event curation: (1) CSV import of events in the admin with preview and per-row errors; (2) hosts can suggest an event from the night detail screen; suggestions go to a moderation queue in the admin and only approved events reach the pricing engine; (3) the LLM may classify an event's expected impact (low/medium/high) as a suggestion for the curator, validated with Zod, never setting prices. Audit before/after on approval. Tests for the queue and import.
```

### Tarefa 7: checkout Asaas validado
- **Objetivo:** receita testada.
- **Fecha:** P-09, P-29, P-32.
- **Arquivos prováveis:** `apps/api/src/billing`, `apps/api/src/integrations/billing/asaas.adapter.ts`, `apps/web/src/app/checkout`.
- **Passos:** testes com eventos gravados do Asaas (prefixo `precisari:`, eventos de outros produtos ignorados); faixa de coanfitrião; régua de e-mails do teste.
- **Critério de aceite:** evento repetido não duplica; evento sem prefixo é ignorado com 200.
- **Prompt para o Claude Code:**
```
Harden billing with recorded Asaas webhook fixtures: duplicate events are idempotent, events without the "precisari:" externalReference prefix return 200 and are ignored (shared account, see billing/README.md), and payment, overdue and cancel states update the subscription. Add a volume price tier for 4+ properties in plans.ts and the checkout. Add trial emails on day 1, 7 and 13 with the estimated gain. Check the current Asaas docs before changing calls. Tests required.
```

### Tarefa 8: backup, monitor e rollback
- **Objetivo:** operação segura.
- **Fecha:** P-37, P-38, P-39.
- **Arquivos prováveis:** `deploy/`, `.github/workflows/deploy.yml`, `docker-compose.yml`.
- **Passos:** backup cifrado com age e cópia externa (mesmo padrão já aplicado em Kondify e Bora Marca); rollback quando a saúde falhar; workflow de monitor.
- **Critério de aceite:** restore testado; rollback simulado com docker falso.
- **Prompt para o Claude Code:**
```
Add encrypted daily Postgres backups (age public key read from the server env, never committed), a script to pull only encrypted dumps to an external machine, and a restore check. Make deploy.yml roll back to the previous image when the health check fails after the update, with a test using a fake docker. Add a scheduled uptime workflow for https://api.precisari.com.br health. Document what the owner must do on the server; do not run anything on the VPS.
```

## 10. Métricas de sucesso
Metas do próprio plano de negócio (§10), que valem como critério do beta:

| Métrica | Meta |
|---|---|
| Ativação (iCal conectado e primeira recomendação vista) | > 60% dos cadastros |
| Aprovação de recomendações | > 50% |
| Retenção D30 | > 40% |
| Conversão Grátis → Pro | > 5% |
| Churn mensal Pro | < 5% |
| Ganho de receita comprovado por imóvel | +10% ou mais |
| Tempo até a primeira recomendação | < 3 min |

## 11. Riscos, dependências e decisões do Charles
**Só o Charles pode fazer:**
1. Chaves reais: Google Maps, Anthropic, Expo (e `eas init`), Velomail, Asaas de produção.
2. Autorizar o push do 2FA do admin.
3. Dados da empresa para a política, caixa `privacidade@` e revisão jurídica.
4. Decidir a estratégia das lojas (ADR) e escolher as 5 cidades de lançamento.
5. Recrutar os 20 anfitriões do beta.
6. Conversar com o Channex sobre certificação (fase 2).
7. Registro da marca no INPI.
8. Decidir se o repositório (`fernandinhomartins40/Precisari`, público segundo o inventário FUSE) continua aberto.

**Riscos:** o Airbnb melhorar o Preço Inteligente; o PriceLabs simplificar para o pequeno; eventos incompletos; iCal só traz datas ocupadas; rejeição na App Store; desconfiança em preço automático.

## 12. Fontes
Consultadas em 12 e 13/12/2026.
- PriceLabs, planos (Brasil R$ 47,50 por anúncio): https://hello.pricelabs.co/plans/
- PriceLabs, Preço Inteligente x PriceLabs: https://hello.pricelabs.co/pt-br/blog/airbnb-precos-inteligentes-vs-pricelabs/
- AirDNA, planos: https://www.airdna.co/pt-br/pricing
- Stays, preços: https://stays.net/precos/
- Airbnb e FGV, R$ 113 bilhões em 2025: https://news.airbnb.com/br/airbnb-movimentou-r-113-bilhoes-na-economia-brasileira-em-2025-aponta-est/
- Airbnb, 76 mil anfitriões 60+: https://news.airbnb.com/br/no-brasil-mais-de-76-mil-anfitrioes-no-airbnb-tem-mais-de-60-anos/
- CRC-SP, reforma tributária e aluguel por temporada: https://online.crcsp.org.br/portal/noticias/noticia.asp?c=11008
- Documentos do repositório: `CLAUDE.md`, `docs/modelo-de-negocios.md`, `docs/prd.md`, `docs/publicacao-lojas.md`, `apps/api/src/billing/plans.ts`, `apps/api/src/integrations/README.md`.
