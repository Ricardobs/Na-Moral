# Na Moral

Chat que acolhe e orienta pessoas sobre assédio no trabalho: o que é, quais são os direitos, como guardar provas, onde denunciar e onde buscar apoio emocional.

*Na Moral is an interactive bot, in Brazilian Portuguese, that helps people understand workplace harassment and find legal and mental health support.*

## Como rodar

Você precisa do [Node.js](https://nodejs.org) 22 ou mais novo. Não há dependências para instalar.

```bash
npm start
```

Abra http://localhost:3000. Sem chave de API, o bot responde com o roteiro guiado.

### Ligar a IA gratuita

1. Crie uma chave em https://console.groq.com/keys.
2. Copie `.env.example` para `.env` e preencha `GROQ_API_KEY`.
3. Em https://console.groq.com/settings/data-controls, ative **Zero Data Retention**.
4. Reinicie com `npm start`.

A [Groq](https://console.groq.com/docs) foi escolhida na lista [public-apis](https://github.com/public-apis/public-apis) por ter plano gratuito e, por padrão, não reter as conversas. Os [limites](https://console.groq.com/docs/rate-limits) valem para a conta inteira. Quando acabam, o bot passa sozinho para o roteiro. Se o modelo for desativado, troque `GROQ_MODEL` por um da [lista atual](https://console.groq.com/docs/models).

## Como funciona

1. A pessoa escolhe conversar com ou sem IA.
2. Cada mensagem passa por uma verificação local de risco. Sinais de suicídio ou violência recebem uma resposta fixa com 188, 190, 192 ou 180, sem passar pela IA. A verificação usa padrões de texto e pode deixar passar algum caso, por isso os telefones ficam sempre na tela.
3. Com IA, o servidor mascara e-mail, telefone, CPF e CNPJ e envia o fim da conversa à Groq. Nomes não são mascarados.
4. Sem IA, sem chave ou em caso de falha, a resposta vem do roteiro.

O servidor não grava conversas, e o navegador só as mantém na memória da página. O botão **Sair rápido** (ou Esc duas vezes) troca a página por uma busca comum, mas não apaga o histórico do navegador.

| Arquivo | O que contém |
|---|---|
| `src/conteudo.js` | Textos, links, palavras-chave e instruções da IA |
| `src/roteiro.js` | Detecção de risco e escolha do tema |
| `src/groq.js` | Chamada à API e máscara de dados |
| `src/servidor.js` | Servidor HTTP, validação e limite de uso |
| `public/` | Tela do chat |
| `public/diario.*`, `cofre.js`, `cripto.js`, `relatorio.js` | Diário de provas |
| `public/voz.js`, `voz-worker.js` | Ditado por voz |
| `scripts/baixar-voz.js` | Baixa o Whisper e o motor de voz (`npm run voz`) |

## Diário de provas

Em `/diario`, a pessoa registra o que aconteceu, com data e hora, e gera uma linha do tempo para imprimir ou salvar em PDF. Os registros ficam **só no navegador dela**, criptografados com uma senha (AES-GCM, chave derivada por PBKDF2). O servidor não recebe nada, e quem esquecer a senha não tem como recuperá-los. Há cópia de segurança criptografada, bloqueio por inatividade e botão de sair rápido.

### Calendário e horas

Em "Calendário e horas", a pessoa informa o expediente (dias, horário e almoço) e entrega um ou mais arquivos `.ics`, que o Google Agenda, o Outlook e o Apple Calendário exportam. O programa expande as reuniões repetidas e mostra compromissos antes ou depois do expediente, em dias de folga, no horário do almoço e com menos de 11 horas de descanso até o dia seguinte (CLT, art. 66). O resumo pode ser salvo no diário.

O arquivo é lido no aparelho e não é guardado: só o resumo que a pessoa escolher salvar entra no diário. O resultado mostra o que estava **marcado** na agenda, e não as horas realmente trabalhadas. Eventos de dia inteiro, cancelados e marcados como "livre" são ignorados, e os feriados não são considerados. Cargos de confiança e alguns regimes de teletrabalho têm regras diferentes, então o texto na tela sempre manda procurar o sindicato ou um advogado.

A leitura usa a biblioteca [ical.js](https://github.com/kewisch/ical.js) 2.2.1 (MPL-2.0, sem alterações), copiada para `public/vendor/ical/` com a licença.

### Ditado por voz (opcional)

O botão **Ditar o relato** transcreve a fala no próprio aparelho, com o [Whisper](https://github.com/openai/whisper) (modelo `whisper-base`, quantizado) rodando em WebAssembly pelo [Transformers.js](https://github.com/huggingface/transformers.js). O áudio não é enviado nem guardado: só o texto vai para o campo, para a pessoa revisar. A transcrição pode errar, principalmente com ruído ou sotaques fortes.

Os arquivos (cerca de 105 MB) não ficam no Git. Baixe uma vez, com os hashes conferidos:

```bash
npm run voz
```

Sem isso, o botão simplesmente não aparece. Em hospedagem, rode o comando no passo de build. O microfone exige HTTPS (em `localhost` funciona sem).

## Testes

```bash
npm test
```

## Publicar

Serve qualquer hospedagem que rode Node.js. O comando de início é `npm start`. Cadastre `GROQ_API_KEY` como variável secreta e use `TRUST_PROXY=1` se houver um proxy na frente. O GitHub Pages não serve, porque não roda o servidor que protege a chave. Use HTTPS.

Antes de divulgar ao público, peça a revisão dos textos a um advogado trabalhista e a um profissional de saúde mental.

## Continuar em outro computador

1. Instale o [Node.js](https://nodejs.org) 22 ou mais novo (versão LTS) e o [Git](https://git-scm.com).
2. Baixe o projeto:

```bash
git clone https://github.com/Ricardobs/Na-Moral.git
cd Na-Moral
```

3. Se as mudanças ainda estiverem num ramo que não foi para a `main`, entre nele com `git switch nome-do-ramo`.
4. Crie o arquivo de configuração e inicie:

```bash
cp .env.example .env
npm start
```

5. Para ligar a IA, crie uma chave em https://console.groq.com/keys e cole em `GROQ_API_KEY` no `.env`. O `.env` não vai para o GitHub, então cada computador precisa do seu. Não envie a chave por e-mail nem por chat.
6. Rode `npm test` para conferir que tudo passa.

Antes de trocar de computador, envie o que estiver pendente (`git push`) para não perder trabalho. Nunca coloque o `.env` ou tokens no GitHub.

## Fontes

Consultadas em dezembro de 2026: [CLT](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452compilado.htm), [Código Penal](https://www.planalto.gov.br/ccivil_03/decreto-lei/del2848compilado.htm), [Lei 14.457/2022](https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2022/lei/l14457.htm), [Lei 9.029/1995](https://www.planalto.gov.br/ccivil_03/leis/l9029.htm), [MPT](https://mpt.mp.br/pgt/servicos/servico-denuncie), [denúncia trabalhista](https://www.gov.br/pt-br/servicos/realizar-denuncia-trabalhista), [CVV](https://cvv.org.br/), [Ligue 180](https://www.gov.br/mulheres/pt-br/ligue180), [atendimento a vítimas de violência sexual](https://www.gov.br/mulheres/pt-br/central-de-conteudos/noticias/2026/agosto-defeso-eleitoral/lei-do-minuto-seguinte-conheca-os-direitos-de-quem-sofre-violencia-sexual).

## Licença

[MIT](LICENSE)
