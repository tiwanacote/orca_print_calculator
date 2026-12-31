<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/orca_print_calculator-hero-dark-pt-BR.png">
    <img alt="Print Calculator: preço de cada mesa: filamento, energia, mão de obra, taxas e margem" src="assets/readme/orca_print_calculator-hero-light-pt-BR.png" width="100%">
  </picture>
</p>

<h1 align="center">💰 Print Calculator</h1>
<p align="center"><b>Preço de cada mesa: filamento, energia, mão de obra, taxas e margem.</b><br><sub>Um plugin para o OrcaSlicer · by bloodf</sub></p>

<p align="center">
  <a href="https://cloud.orcaslicer.com/p/521c07cf6de2"><img alt="Instalar pelo Orca Cloud" src="https://img.shields.io/badge/Orca_Cloud-Instalar-446600?style=for-the-badge"></a>
  <a href="https://github.com/bloodf/orca_print_calculator/releases/latest"><img alt="Última versão" src="https://img.shields.io/github/v/release/bloodf/orca_print_calculator?style=for-the-badge&color=446600"></a>
  <img alt="OrcaSlicer 2.5+" src="https://img.shields.io/badge/OrcaSlicer-2.5%2B-555?style=for-the-badge">
  <a href="LICENSE"><img alt="Licença" src="https://img.shields.io/github/license/bloodf/orca_print_calculator?style=for-the-badge&color=555"></a>
</p>

<p align="center">
  <a href="#-instalação">Instalação</a> · <a href="#-recursos">Recursos</a> · <a href="#-como-usar">Como usar</a> · <a href="#-impostos">Impostos</a> · <a href="#-modelos-de-orcamento">Modelos de orçamento</a> · <a href="#-perguntas-frequentes">Perguntas</a> · <a href="README.md">English</a>
</p>

## ✨ O que faz

O Print Calculator cria uma aba no OrcaSlicer que precifica cada mesa do projeto aberto. Fatie uma mesa e ela aparece com o tempo de impressão, os gramas de cada filamento e quanto eles custam. O preço do filamento vem dos seus carretéis no Spoolman ou do perfil de filamento, a energia vem da potência da impressora, e você soma mão de obra, extras, frete, imposto e as taxas de onde você vende. O resultado é um preço sugerido por peça, com lucro, margem e ponto de empate, que você salva como orçamento, imprime ou exporta.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/calculator-dark-pt-BR.png">
    <img alt="A aba Calculadora: três mesas fatiadas com seus custos à esquerda, o preço sugerido de R$ 92,10 com lucro, margem e empate à direita" src="docs/screenshots/calculator-light-pt-BR.png" width="100%">
  </picture>
</p>

## 📦 Instalação

O plugin está no Orca Cloud: [cloud.orcaslicer.com/p/521c07cf6de2](https://cloud.orcaslicer.com/p/521c07cf6de2). Assine por lá e depois, no OrcaSlicer, abra **Plugins**, atualize e ative o plugin. No macOS, **Plugins** fica no menu **Arquivo** da barra de menus, no alto da tela. No Windows e no Linux, clique na setinha ao lado de **Arquivo**, no canto superior esquerdo da janela do OrcaSlicer, e depois em **Plugins**. Para instalar a partir de um arquivo:

1. Baixe `orca_print_calculator_any.whl` da [última versão](https://github.com/bloodf/orca_print_calculator/releases/latest). O `SHA256SUMS` ao lado traz o checksum.
2. Copie o arquivo para `~/Library/Application Support/OrcaSlicer/orca_plugins/orca_print_calculator/` (crie a pasta e apague qualquer `.whl` antigo que esteja nela).
3. Reinicie o OrcaSlicer, abra **Plugins** e ative **orca_print_calculator**. O OrcaSlicer mostra um pedido de permissões. Deixe o acesso total desligado.

| Requisito | Detalhe |
|---|---|
| OrcaSlicer | 2.5 ou mais novo |
| Spoolman | Opcional. Sem ele, o plugin usa o custo guardado em cada perfil de filamento ou um preço que você digitar |
| Impressora | Qualquer uma. Só o G-code de uma Snapmaker U1 foi conferido com arquivos reais (veja as [perguntas frequentes](#-perguntas-frequentes)) |
| Capturas | Todas as capturas daqui são da página do plugin num navegador, com dados de exemplo e um host simulado |

## 🧰 Recursos

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-01-filament-pt-BR.png" alt="Calcule o custo do filamento: a mesa 1 aberta, com os gramas, o preço por kg e o carretel do Spoolman de cada slot de filamento" width="100%"><br>
      <b>Custo do filamento</b><br>
      Cada slot de filamento recebe o preço por kg do carretel do Spoolman correspondente. Sem correspondência, vale um preço digitado por você ou o custo do perfil, e a aba diz qual.
    </td>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-02-costs-pt-BR.png" alt="Inclua o trabalho de cada impressão: a seção Impressora e energia aberta, com potência média, preço da impressora, vida útil, preço do kWh e taxa de falha" width="100%"><br>
      <b>Máquina, energia e mão de obra</b><br>
      Potência da impressora, preço do kWh, desgaste da impressora, taxa de falha, mão de obra, extras e frete entram no custo de cada peça.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-03-price-pt-BR.png" alt="Defina um preço com margem: o painel Preço com o preço sugerido de R$ 92,10, lucro por peça, margem, empate, canal de venda e markup" width="100%"><br>
      <b>Preço com margem</b><br>
      Um markup sobre o custo dá um preço por peça que mantém o lucro depois da taxa do canal e do imposto, com a margem e o empate ao lado.
    </td>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-04-quotes-pt-BR.png" alt="Salve orçamentos para o próximo pedido: a aba Orçamentos com dois orçamentos salvos e o menu da linha aberto em Duplicar, Imprimir orçamento, CSV e Apagar" width="100%"><br>
      <b>Orçamentos salvos</b><br>
      O orçamento guarda as próprias mesas, preços e moeda. Abra depois, duplique, imprima ou exporte.
    </td>
  </tr>
</table>

| | Recurso | O que você tem |
|---|---|---|
| | Placas | Uma linha por mesa fatiada, com tempo, gramas por slot de filamento, custo e uma caixa para incluir. Cada mesa lista suas partes e peças, lidas do OrcaSlicer, com uma imagem delas em perspectiva: para mudá-las, edite a mesa lá e fatie de novo. |
| | Produtos e partes avulsas | A tabela **Orçamento** tem uma linha para cada coisa que você vende, com preço, quantidade pedida, lucro e total. Um **produto** é um conjunto de partes, de uma ou de várias mesas, com quantas de cada ele leva: o cliente só vê o nome dele. Qualquer parte também pode ser vendida avulsa. Cada linha começa com um desenho das suas peças, que sai na folha de orçamento; você pode trocá-lo por uma foto sua. Uma mesa com várias partes começa como um produto; **Ajustes › Preço › Ao fatiar** muda isso ([como funciona](#-perguntas-frequentes)). |
| | Fatiamento | O plugin lê o G-code que o OrcaSlicer gera quando você fatia. O "Fatiar tudo" preenche todas as mesas, uma depois da outra. |
| | Aviso de desatualizado | Quando algo muda depois de um fatiamento, a aba marca o projeto como "pode estar desatualizado". |
| | Importar arquivo fatiado | **Importar arquivo fatiado** lê as mesas de um `.gcode.3mf` exportado em Arquivo, Exportar, Exportar todos os arquivos fatiados (até 100 MB). As mesas importadas continuam na tela quando você fatia; um aviso de "Novo fatiamento" oferece "Usar". |
| | Entrada manual | **Adicionar entrada manual** (no painel Placas vazio e no cabeçalho dele) orça uma peça já impressa, ou um orçamento personalizado, sem arquivo fatiado: um nome, o peso do filamento em gramas, o tempo de impressão em horas e minutos, de quantas peças são os dois e, se quiser, o material, uma cor e um preço por kg. Ela é calculada como uma mesa fatiada (energia, desgaste, mão de obra, falhas, extras, taxas e margem), é vendida avulsa ou entra em um produto, continua na tela quando você fatia, é salva com o orçamento, e **Editar** na linha dela altera ou remove a entrada, também em um orçamento reaberto. Sem preço por kg, escolha um carretel do Spoolman ou informe o preço na mesa. |
| | Potência da impressora | Os watts médios são sugeridos pelo modelo da impressora, com o selo "Estimado". Modelos sem entrada recebem 120 W genéricos. O seu valor prevalece. Cada impressora aceita duas potências, uma para PLA e similares e outra para ABS e similares; o plugin escolhe pelo material de cada mesa fatiada e a reduz em uma porcentagem definida por você quando a mesa aquecida está fria. |
| | Suas impressoras | Liste as impressoras da sua oficina com potência, preço e vida útil. O OrcaSlicer informa para qual delas cada mesa foi fatiada, e a mesa paga por essa; dá para trocar na própria mesa. Uma impressora fora da lista usa a potência sugerida, sem desgaste. |
| | Seções de custo | **Impressora e energia** (potência, preço e vida útil da impressora, preço do kWh, manutenção, custo fixo por hora de impressão, taxa de falha), **Mão de obra**, **Extras e acessórios**, **Frete** e **Taxas do canal e imposto**. |
| | Imposto do cliente | ICMS, ISS, IVA ou outro nome, com a alíquota, em **Ajustes › Preço**. Ele é somado depois do subtotal, em uma linha própria, ou seus preços já o incluem e a folha diz quanto do total é imposto. Pode valer ou não para o frete, e cada orçamento pode mudá-lo ou ficar sem ele ([como funcionam os impostos](#-impostos)). |
| | Extras e estoque | Um catálogo de extras com a quantidade em estoque opcional e um resumo somente leitura do filamento no Spoolman. Um extra é cobrado por unidade vendida (de todas as linhas, ou do produto ou parte que você escolher), por mesa impressa ou uma vez por pedido. A calculadora avisa quando um orçamento precisa de mais do que você tem. Nada é descontado. |
| | Canais de venda | Os seus canais, cada um com taxa percentual, taxa fixa, imposto e faixas de preço opcionais. **Comparar canais** mostra todos lado a lado. |
| | Arredondamento e mínimo | Pedido mínimo e quatro modos de arredondamento: Exato, Arredondar para 3 dígitos significativos, Termina em 9, Termina em 0 ou 5. O arredondamento sempre sobe. |
| | Descontos por volume | Faixas de desconto, aplicadas a cada produto ou parte avulsa pela própria quantidade. |
| | Folha de orçamento | **Imprimir orçamento** abre a folha e a janela de impressão, onde dá para salvar em PDF. Ela tem uma linha por produto ou parte avulsa, nunca as partes de um produto. A folha leva seu logo, dados da empresa, condições de pagamento e cor de destaque. Escolha um dos três modelos em **Ajustes › Folha de orçamento** ou envie o seu em HTML ([como fazer](#-modelos-de-orcamento)). Ao lado da prévia, cada orçamento pode ter seu próprio modelo, nomes dos itens, material, cor e fotos. |
| | Exportação | Os arquivos CSV e HTML vão para a pasta `exports`, dentro da pasta de dados do plugin. O caminho da última exportação fica sob os botões de exportar, com **Copiar caminho**, e **Ajustes › Geral** mostra a pasta. **Exportar lista**, na aba Orçamentos, grava uma linha de CSV por orçamento listado, com nome até o minuto (`quotes-AAAA-MM-DD-HHMM.csv`). Os CSV usam ";" e vírgula decimal em português, espanhol, alemão, polonês, russo e italiano, como o Excel espera, e "," com "." nos outros idiomas; **Ajustes › Geral › Separador do CSV** muda isso. Nomes de coluna, tipos de linha e yes/no ficam em inglês; os nomes dos itens seguem o idioma da página. |
| | Valores iniciais | Em BRL, USD e EUR todo custo começa com um valor típico (preço do kWh, mão de obra, 5% de falha, 100% de markup, e o preço e a vida útil de uma impressora que você adicionar). Outras moedas começam vazias. |
| | Ajustes | Uma página com todos os grupos (conexões, custos, preço, canais de venda, impressoras, folha de orçamento, geral) e um índice que leva a cada um. As alterações são salvas sozinhas. |
| | Moeda e tema | Qualquer moeda, vinda do Spoolman ou definida nos Ajustes. A página segue os temas escuro e claro do OrcaSlicer, em lima com uma barra verde-escura; os dois são conferidos no Chrome headless, ainda não numa execução registrada dentro do OrcaSlicer. |

<a id="-como-usar"></a>

## 🛠️ Como usar

1. Abra a aba **Print Calculator**. No primeiro uso, **Configure uma vez** pede três coisas: o preço do filamento (conecte o Spoolman, ou pule e use o preço dos perfis), o preço da energia e o valor da sua hora. Se o Spooler estiver instalado, ele oferece o endereço do Spoolman que o Spooler já usa. **Ajustes › Conexões** mostra se o Spooler está em execução neste OrcaSlicer ("O Spooler não está em execução neste OrcaSlicer." quando não está) e **Verificar de novo** procura outra vez.
2. Para conectar o Spoolman depois, abra **Ajustes › Conexões**, digite o **Endereço do Spoolman** (por exemplo `http://localhost:7912`) e use **Testar conexão**. O OrcaSlicer pergunta uma vez se o plugin pode acessar esse endereço.
3. Fatie uma mesa, ou use "Fatiar tudo". Cada mesa aparece em **Placas**. Use **Atualizar** se faltar alguma, ou **Importar arquivo fatiado** para um `.gcode.3mf`. Se você cancelar a importação, as mesas atuais serão mantidas. Para uma peça sem arquivo fatiado, **Adicionar entrada manual** recebe o peso do filamento e o tempo de impressão.
4. Clique nos filamentos de uma mesa para ver o preço por kg de cada slot e de onde ele veio. **Trocar** escolhe o carretel do Spoolman que está naquele slot (os mais parecidos primeiro), volta para **Automático** ou deixa você digitar um preço por kg.
5. Abra as seções em **Custos** e preencha o que se aplica: **Impressora e energia**, **Mão de obra**, **Extras e acessórios**, **Frete**, **Taxas do canal e imposto**, **Imposto do cliente**. [Impostos](#-impostos) diz quais custos informar com imposto e quais sem.
6. Em **Orçamento**, informe o nome e a quantidade pedida de cada produto ou parte. **Novo produto** junta partes: quantas de cada um produto leva.
7. Em **Preço**, escolha o **Canal de venda** e o **Markup**. **Para onde vai o preço** divide o preço por linha de custo, taxas, imposto e lucro.
8. Use **Salvar orçamento**. Depois, **Imprimir orçamento** para uma folha ou um PDF, ou **CSV** para um arquivo. Os orçamentos salvos ficam na aba **Orçamentos**.

Se outra janela alterar ou apagar o orçamento que você está editando, o rascunho continua aberto. Use **Salvar como novo** para guardar as alterações com outro número. Para ver a versão salva mais recente, abra **Orçamentos** e selecione **Recarregar orçamentos** se a lista estiver desatualizada.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/quotes-dark-pt-BR.png">
    <img alt="A aba Orçamentos: a busca, Exportar lista e dois orçamentos salvos com número, título, data, quantidade, canal, total e margem" src="docs/screenshots/quotes-light-pt-BR.png" width="100%">
  </picture>
</p>

## 🧮 Impostos

O plugin trata de dois impostos, e eles não são o mesmo:

| | Imposto do cliente | Imposto de um canal de venda |
|---|---|---|
| O que é | ICMS, ISS, IVA: o que o cliente paga | Um percentual de cada venda que você mesmo paga |
| Onde se define | **Ajustes › Preço**, em **Imposto do cliente** | **Ajustes › Canais de venda**, ou **Taxas do canal e imposto** no painel Custos |
| O que faz | Nunca muda o preço por peça. É somado ao pedido, ou já está dentro dos seus preços | Aumenta o preço sugerido, para que seu lucro continue depois de pagá-lo |
| No orçamento | Impresso, com o nome e a alíquota que você digitou | Nunca é impresso |

Defina cada imposto em um lugar só. Se um canal desconta a mesma alíquota do imposto do cliente, a calculadora avisa que ele pode estar contando duas vezes.

### Configure o imposto do cliente

1. Abra **Ajustes › Preço** e, em **Imposto do cliente**, digite o **Nome do imposto** como deve aparecer no orçamento e a **Alíquota**. Alíquota 0 quer dizer sem imposto.
2. Escolha como você trabalha:
   - **Meus preços já incluem o imposto** desmarcado: o imposto é somado no final. O orçamento mostra subtotal, frete, imposto e total.
   - **Meus preços já incluem o imposto** marcado: o total não muda. Uma linha abaixo dele diz quanto é imposto, como "IVA 21% incluído: R$ 840,00".
3. Desmarque **Aplicar também ao frete** se você não cobra imposto sobre o frete. A linha do imposto passa a dizer "(sobre o subtotal)".

Para um só orçamento, como o de um cliente isento, abra **Imposto do cliente** no fim do painel Custos e mude-o ou deixe-o em 0. Seus ajustes continuam como estão.

### Informe os custos com ou sem imposto?

O plugin usa cada custo exatamente como você o digita, e nunca soma nem tira imposto dele. Isso inclui os preços de filamento que vêm do Spoolman ou de um perfil do Orca.

| Seu caso | Filamento, energia, insumos, impressora | Valor da hora |
|---|---|---|
| O imposto é somado no final | Sem o imposto | Como está: não leva imposto |
| Seus preços já o incluem | Com o imposto | Some o imposto a ele, ou ele sai do seu lucro |
| Você não cobra imposto (alíquota 0) | O que você paga de fato, com imposto | Como está |

Os dois jeitos chegam ao mesmo total quando os custos são informados assim. Com imposto de 21%, markup de 100%, sem taxas de canal e com arredondamento exato:

| | Somado no final | Já incluído |
|---|---:|---:|
| Materiais, energia e impressora | 1.000 | 1.210 |
| Mão de obra | 1.000 | 1.210 |
| Preço | 4.000 | 4.840 |
| Imposto | + 840 | 840 dentro do preço |
| **O cliente paga** | **4.840** | **4.840** |
| Lucro mostrado | 2.000 | 2.420, dos quais 420 são imposto |

Se os seus preços incluem o imposto, o lucro da página ainda contém imposto, como mostra a última linha. Se ele é somado no final, o lucro não contém nenhum.

### Bom saber

- O arredondamento e o pedido mínimo valem para o preço antes do imposto somado, então o total pode não ficar redondo.
- A taxa percentual do canal é calculada sem o imposto somado. Um marketplace que cobra sobre o valor cheio fica com um pouco mais do que o mostrado.
- Os totais do pedido no painel Preço, em **Preço por lote**, na aba **Orçamentos** e no CSV contêm o imposto. O CSV de um orçamento o traz em uma linha própria, `sales_tax` ou `sales_tax_included`.
- Um orçamento salvo mantém o próprio imposto. Mudar os ajustes não mexe nele, e os orçamentos salvos antes desta opção não têm nenhum.
- Há um só imposto do cliente por orçamento. O orçamento não é uma nota fiscal, e o plugin não conhece as alíquotas nem as regras do seu país: confirme com seu contador.

<a id="-modelos-de-orcamento"></a>

## 🧾 Modelos de orçamento em HTML

Um orçamento é impresso com um dos três modelos prontos ou com o seu. Um modelo é um arquivo HTML: HTML e CSS comuns, com um nome entre chaves duplas, como `{{total}}`, onde entram os dados de cada orçamento. O plugin preenche os nomes na hora de imprimir.

1. Abra **Ajustes › Folha de orçamento**, escolha o modelo mais próximo do que você quer e use **Baixar HTML**. Também dá para copiar o exemplo abaixo em um arquivo de texto e salvar como `meu-orcamento.html`.
2. Edite o arquivo em um editor de texto ou entregue a um assistente de IA. Um pedido que funciona: *"Mude a aparência deste orçamento para … Mantenha todos os nomes entre chaves duplas exatamente como estão e devolva o arquivo inteiro."*
3. Use **Enviar HTML**. O modelo passa a ser o padrão de todos os orçamentos, com uma amostra ao lado. A mensagem avisa se algum nome está errado ou se algo foi removido.
4. Abra um orçamento com **Imprimir orçamento**. Em **Este orçamento**, escolha o modelo, mude o nome dos itens e adicione o material, a cor e a foto de cada um. Depois use **Imprimir ou salvar PDF** para o PDF, ou **Salvar HTML** para o orçamento pronto em um arquivo HTML.

### Exemplo

Este arquivo funciona do jeito que está.

```html
<!doctype html>
<html lang="{{lang}}">
<head>
<meta charset="utf-8">
<style>
  @page { margin: 14mm; }                       /* margens do papel */
  body { margin: 0; padding: 36px; background: #fff; color: #222; font: 11pt/1.5 Georgia, serif; }
  h1, p { margin: 0; }
  h1 { color: {{accent}}; font-size: 24pt; line-height: 1.2; }
  .top, .info { display: flex; justify-content: space-between; align-items: center; }
  .top { padding-bottom: 18px; border-bottom: 4px solid {{accent}}; }
  .info { margin: 20px 0; }
  .logo { max-width: 160px; max-height: 72px; }
  table { width: 100%; border-collapse: collapse; }
  th { color: #666; font-size: 9pt; text-align: left; border-bottom: 1px solid #222; }
  td { padding: 12px 0; border-bottom: 1px solid #ddd; vertical-align: top; }
  tr { break-inside: avoid; }                   /* um item nunca se divide entre páginas */
  .photo { float: left; width: 84px; height: 84px; margin-right: 16px; object-fit: cover; }
  .small { color: #666; font-size: 9.5pt; }
  .right { text-align: right; }
  .total { margin: 18px 0; color: {{accent}}; font-size: 20pt; text-align: right; }
  .text { margin-top: 12px; white-space: pre-line; }   /* mantém as quebras de linha */
</style>
</head>
<body>
  <div class="top">
    <div>
      {{#logo}}<img class="logo" src="{{logo}}" alt="">{{/logo}}
      <h1>{{shop}}</h1>
    </div>
    <div class="small right">{{#contact}}<p>{{.}}</p>{{/contact}}</div>
  </div>

  <div class="info">
    <p><strong>{{heading}}</strong><br>{{#customer}}{{labels.for}} {{customer}}{{/customer}}</p>
    <p class="right">{{labels.date}} {{date}}{{#validUntil}}<br>{{labels.validUntil}} {{validUntil}}{{/validUntil}}</p>
  </div>

  <table>
    <thead>
      <tr><th>{{labels.item}}</th><th class="right">{{labels.amount}}</th></tr>
    </thead>
    <tbody>
      {{#rows}}
      <tr>
        <td>
          {{#photo}}<img class="photo" src="{{photo}}" alt="">{{/photo}}
          <strong>{{label}}</strong>
          {{#material}}<p class="small">{{labels.material}}: {{material}}</p>{{/material}}
          {{#color}}<p class="small">{{labels.color}}: {{color}}</p>{{/color}}
          {{#qty}}<p class="small">{{qty}} × {{unit}}</p>{{/qty}}
        </td>
        <td class="right">{{amount}}</td>
      </tr>
      {{/rows}}
    </tbody>
  </table>

  {{#shipping}}<p class="right">{{labels.shipping}} {{shipping}}</p>{{/shipping}}
  <p class="total">{{labels.total}} {{total}}</p>

  {{#note}}<p class="text">{{note}}</p>{{/note}}
  {{#payment}}<p class="text"><strong>{{labels.payment}}</strong><br>{{payment}}</p>{{/payment}}
  <p class="text"><strong>Garantia</strong><br>{{field:Garantia|30 dias contra defeitos de impressão}}</p>
  <p class="text small">{{footer}}</p>
</body>
</html>
```

Com dados de exemplo, ele sai assim:

<p align="center"><img alt="O modelo de exemplo impresso: nome da loja e contato no topo, um item com foto, material e cor, o total, as condições de pagamento e a garantia" src="docs/screenshots/quote-design-pt-BR.png" width="640"></p>

### Adapte ao seu orçamento

Se você já tem um orçamento em HTML, troque cada texto que muda de um orçamento para outro pelo nome correspondente:

| No seu arquivo | Escreva assim |
|---|---|
| `<h1>Studio Layer</h1>` | `<h1>{{shop}}</h1>` |
| `<img src="logo.png">` | `{{#logo}}<img src="{{logo}}">{{/logo}}` |
| `Orçamento nº 0042` | `{{heading}}` |
| `Data: 10 nov. 2026` | `{{labels.date}}: {{date}}` |
| `Para: Ana Souza` | `{{#customer}}{{labels.for}}: {{customer}}{{/customer}}` |
| Um `<tr>` para cada peça | Um só `<tr>` entre `{{#rows}}` e `{{/rows}}`, com `{{label}}` e `{{amount}}` nas células. Ele se repete uma vez por item. |
| `Total: R$ 514,00` | `{{labels.total}}: {{total}}` |
| `ISS 5%: R$ 24,45` | `{{#tax}}{{taxName}}: {{tax}}{{/tax}}` |
| `Garantia: 30 dias` | `Garantia: {{field:Garantia\|30 dias}}` |
| `color: #00675B` nos estilos | `color: {{accent}}` |

Há quatro formas de escrever um nome:

| Escreva | O que faz |
|---|---|
| `{{note}}` | Imprime o valor. |
| `{{#note}} … {{/note}}` | Imprime o conteúdo só quando há um valor. Com `rows` e `contact`, repete uma vez por item; dentro de `contact`, `{{.}}` é cada linha. |
| `{{^logo}} … {{/logo}}` | Imprime o conteúdo só quando não há valor. |
| `{{field:Garantia\|30 dias}}` | Cria um texto seu. Um campo **Garantia** aparece nos Ajustes, para todos os orçamentos, e em **Este orçamento**, para um só. O texto depois da barra é o valor inicial. |

### Nomes disponíveis

| Onde | Nomes |
|---|---|
| Sua loja | `shop` (nome), `logo`, `accent` (cor de destaque), `contact` (todos os contatos, em linhas), `taxId` (CPF ou CNPJ), `phone`, `email`, `website`, `address`, `payment` (condições de pagamento), `footer` (rodapé) |
| O orçamento | `heading` (a palavra "Orçamento" e o número), `title`, `customer` (cliente), `date`, `validUntil` (validade), `quantity`, `note` (observação) |
| Dentro de `{{#rows}}` | `label` (nome do item), `amount` (valor), `material`, `color` (cor), `photo` (foto) e, no resumido, `qty` (quantidade) e `unit` (preço unitário) |
| Valores | `subtotal`, `shipping` (frete), `discountNote` (aviso de desconto), `total` |
| Imposto do cliente | `taxName` (nome e alíquota) e `tax` (valor) quando ele é somado no final; `taxNote` (uma linha) quando seus preços já o incluem |
| Legendas no idioma do plugin | `labels.for`, `labels.date`, `labels.validUntil`, `labels.item`, `labels.qty`, `labels.unitPrice`, `labels.amount`, `labels.material`, `labels.color`, `labels.subtotal`, `labels.shipping`, `labels.total`, `labels.payment` |
| Outros | `itemized` (para `{{#itemized}}`: orçamento detalhado), `made` ("Feito com…"), `lang` (idioma) |

- Escreva cada nome exatamente como na tabela, com as maiúsculas. Um nome errado sai em branco.
- Feche todo `{{#nome}}` com o seu `{{/nome}}`, ou o arquivo é recusado.
- Coloque imagens e fontes dentro do arquivo como URIs `data:`. Scripts, links e tudo o que vem da internet são removidos.
- Custos, taxas, margem, pesos e tempos de impressão não têm nome, então um modelo não pode mostrá-los ao cliente.

[docs/quote-templates.md](docs/quote-templates.md) (em inglês) traz os limites e as regras para o papel.

## 🔒 Privacidade e segurança

Sem telemetria. Nada sai da sua máquina, a não ser as requisições ao endereço do Spoolman que você informou. O plugin só lê do Spoolman e nunca grava nele. Ele não se conecta a nenhum marketplace: as taxas dos canais são os números que você digita.

| Acesso | Para quê |
|---|---|
| `threading` | Buscar no Spoolman sem travar a janela. |
| Leitura na pasta temporária de fatiamento do OrcaSlicer | Ler o G-code que o OrcaSlicer gera para cada mesa. |
| Rede, só para o endereço do Spoolman que você informar | Ler carretéis, filamentos e moeda. Só redirecionamentos dentro do mesmo endereço são seguidos. |
| Arquivos na pasta de dados do próprio plugin | Guardar ajustes e orçamentos, gravar exportações e o log. |
| Leitura dos arquivos do Spooler (`spooler/profiles.json` e `spooler/spooler_settings.json` na pasta de dados do OrcaSlicer), só enquanto o Spooler roda | Pegar o endereço do Spoolman e os vínculos de perfis que o Spooler criou. O OrcaSlicer 2.5 deixa plugins lerem a pasta de dados dele sem perguntar; se mesmo assim a leitura for recusada, Ajustes › Conexões mostra "Arquivos não lidos" em vez de "Conectado". |

O plugin não pede acesso total.

A pasta de dados dele fica em `orca_plugins/plugin_data/`, dentro da pasta de dados do OrcaSlicer (uma instalação pelo Orca Cloud acrescenta uma pasta por conta). A pasta de exportações aparece em **Ajustes › Geral**, com **Copiar caminho**.

| Arquivo | O que guarda |
|---|---|
| `settings.json`, `quotes.json` | Seus ajustes e orçamentos salvos. Cada arquivo tem limite de 16 MiB ao salvar; se os orçamentos passarem disso, apague os antigos. |
| `quote-number.json` e sua cópia `.bak` | O próximo número de orçamento disponível. Apagar um orçamento ou redefinir os ajustes mantém o contador. Uma gravação interrompida pode pular um número. |
| `quote-deletions.json` | O hash do identificador de cada orçamento apagado e um marcador aleatório. Isso impede que outra janela restaure um orçamento apagado. Só a janela que apagou aquela versão pode desfazer a exclusão. Mantenha esse arquivo junto dos orçamentos ao movê-los ou restaurá-los. |
| `templates/`, `photos/` | Os modelos de orçamento que você enviou, e as fotos e os desenhos dos orçamentos. Mantenha essas pastas junto de `settings.json` e `quotes.json` ao movê-los. Uma foto com mais de 30 dias que nenhum orçamento usa é apagada. |
| `exports/` | Arquivos CSV e HTML exportados. Se o nome já existir, o próximo arquivo recebe `-2`, `-3` e assim por diante. **Copiar caminho** usa o novo nome. |
| `plugin.log` | Um log rotativo de 512 kB com um backup. Registra capturas de mesas e erros, e nunca o endereço do seu Spoolman. |

Os preços da calculadora são sugestões. Revise antes de passar um orçamento ao cliente e confira as taxas dos canais com a tabela atual de cada plataforma.

## ❓ Perguntas frequentes

<details>
<summary>Onde fica o arquivo no Linux e no Windows, e por que o Orca Cloud está atrás do GitHub?</summary>

No macOS os passos acima usam `~/Library/Application Support/OrcaSlicer/orca_plugins/orca_print_calculator/`. No Linux e no Windows a pasta é `orca_plugins/orca_print_calculator/`, dentro da pasta de dados do OrcaSlicer. Esses caminhos não foram verificados.

O Orca Cloud só lista uma versão depois que ela é publicada, então ele pode estar atrás deste repositório.
</details>

<details>
<summary>Como ligo um slot de filamento a um carretel do Spoolman?</summary>

Clique nos filamentos de uma mesa, depois em **Trocar** no slot. A lista mostra seus carretéis do Spoolman, primeiro os do mesmo material e da cor mais próxima. Escolha o carretel que está naquele slot, ou **Automático**. A escolha fica guardada para aquele perfil de impressora e número de slot, então quatro slots com o mesmo perfil de filamento podem ter cada um seu carretel, e ela continua lá depois de reiniciar. Você também pode digitar um preço por kg.

Se o slot não tiver nome de perfil, o preço digitado ou o carretel escolhido vale apenas para aquele slot naquela mesa. Ao substituir a mesa, escolha novamente. O arquivo fatiado mantém o preço e as notas do perfil usado no fatiamento.

Um carretel escolhido dá ao slot o próprio preço (preço do carretel dividido pelo peso inicial, senão o preço do filamento), e o aviso de estoque compara os gramas do slot com o que resta nesse carretel.

Em **Automático**, cada slot é ligado nesta ordem, e a primeira correspondência vale:

1. Um filamento ou carretel escolhido para aquele perfil numa versão anterior ("Escolhido").
2. Os vínculos do Spooler, se você usa o Spooler: o perfil que o Spooler criou para um carretel, depois o criado para um filamento ("Vínculo do Spooler").
3. `(#ID)` no nome do perfil de filamento.
4. `Spoolman filament N` nas `filament_notes` do perfil.
5. O campo extra `orca_filament_preset` do Spoolman num carretel ou filamento, quando ele nomeia o perfil do slot ("Perfil no Spoolman").
6. O único filamento do Spoolman com o material do slot e mais ou menos a mesma cor ("Material e cor").
7. Sem correspondência: um preço por kg digitado por você para esse perfil ("Digitado"), senão o `filament_cost` do perfil por kg, marcado como "perfil do Orca" com uma dica para escolher um carretel.

Cada slot diz de onde veio o preço: "Carretel do Spoolman", "Filamento do Spoolman", "perfil do Orca" ou "digitado". Os ids do Spoolman não aparecem.

Um slot sem preço conta como 0 e o painel de preço avisa. Um slot ligado a um filamento do Spoolman sem preço (nenhum carretel com preço, nenhum preço no filamento) segue a mesma regra: preço digitado, depois preço do perfil.

Sem carretel escolhido ou vinculado, o preço por kg vem do carretel do filamento usado mais recentemente que não esteja arquivado (preço do carretel dividido pelo peso inicial). Sem carretel, vem do preço do filamento dividido pelo peso dele.

O preço por kg exibido é arredondado. O cálculo do material usa o preço e o peso originais. Um carretel de 2 kg comprado por R$ 16,99 aparece como R$ 8,50/kg e custa R$ 16,99 se você usar tudo.
</details>

<details>
<summary>Como o preço sugerido é calculado?</summary>

Markup sobre o custo. O preço sugerido é o menor preço cujo lucro, depois das taxas do canal e do imposto, é pelo menos o markup vezes o custo. Sem taxas, 100% vende pelo dobro do custo. Num canal com taxa de 20%, um custo de 10,00 vende a 25,00, e os 10,00 de lucro ficam depois da taxa. Os números de "Margem" são o lucro como parte do preço.

Digite o markup com até duas casas decimais. O pedido mínimo pode elevar o preço até uma faixa com taxa maior. A calculadora aumenta o preço até manter pelo menos o lucro que você teria após o desconto e o arredondamento.
</details>

<details>
<summary>Quanto cada parte rende por dia, e cada uma pode ter o seu markup?</summary>

A linha embaixo de cada item da tabela **Orçamento** diz: **Markup**, **Lucro por dia** em uma impressora, **Peças por dia** e **Hora de máquina**, o preço dividido pelo tempo de impressão.

De dia alguém troca as mesas, então a impressora não para. À noite só conta a mesa que ficou imprimindo. Com 7 horas com alguém presente e 13 sem ninguém:

| | Bandeja, 2 em 3 h | Gancho, 20 em 10 h |
| --- | --- | --- |
| Tempo de uma peça | 1,5 h | 0,5 h |
| Peças de dia | 7 ÷ 1,5 = 4,67 | 7 ÷ 0,5 = 14 |
| Peças à noite | 2 | 20 |
| **Peças por dia** | **6,67** | **34** |
| Lucro por dia com markup de 100%, se cada uma custa R$ 20 | 6,67 × R$ 20 = R$ 133 | 34 × R$ 20 = R$ 680 |

Informe o que você espera que cada impressora renda em um dia em **Ajustes › Preço › Lucro por dia**, e o markup de cada parte é calculado para chegar lá. Para R$ 300 por dia, a bandeja precisa de R$ 45 de lucro, um markup de 225%, e o gancho de R$ 8,83, um de 44%. Digite outro markup em qualquer linha, ou em uma parte de um produto, e a linha mostra quanto ela rende; a seta laranja volta ao calculado. O que você digita fica salvo só naquele orçamento.

O painel **Preço** tem o mesmo valor e as mesmas horas para um orçamento só, por exemplo para um dia com hora extra. Ele também volta a um markup único com **Markup fixo**. Sem valor informado, nada muda nos seus preços. O cliente não vê nada disso.
</details>

<details>
<summary>Como as taxas do canal são cobradas num pedido de várias peças?</summary>

As taxas são calculadas sobre o preço de um produto ou parte e multiplicadas pela quantidade dele. A taxa fixa vale por unidade vendida, não uma vez por pedido, e as faixas de preço escolhem a faixa pelo preço unitário.
</details>

<details>
<summary>Como orçar algo feito de várias partes?</summary>

Como um **produto**. Se uma mesa tem ele inteiro, não há nada a fazer: a mesa começa como um produto que custa o que a mesa custa. Informe o nome e quantos foram pedidos.

Se as partes estão em mesas diferentes, use **Novo produto**, informe o nome e diga quantas de cada parte vão em um produto. Digamos que 12 laterais saem de uma mesa de R$ 12,00 e 6 bases de uma mesa de R$ 9,00, já com a mão de obra: R$ 1,00 por lateral e R$ 1,50 por base. Um organizador de mesa com 2 laterais e 1 base custa R$ 3,50. Com markup de 50%, sai a R$ 5,25, e 10 deles a R$ 52,50, com R$ 17,50 de lucro. O orçamento mostra "Organizador de mesa", 10, R$ 5,25 e R$ 52,50. Abra a linha para ver o que cada parte custa e põe no preço: só você vê isso.

Uma parte vendida sozinha fica como parte avulsa. A mesma parte pode estar em um produto e também ser vendida avulsa.

Quando uma mesa mistura partes e nenhum produto a leva inteira, o custo dela é dividido por volume, porque o OrcaSlicer informa o peso e o tempo da mesa inteira: diferenças de preenchimento ou de suportes não entram. Para um custo exato, ponha cada parte na sua própria mesa.
</details>

<details>
<summary>O que acontece quando uma mesa rende mais peças do que o pedido pede?</summary>

Nada é acrescentado. A calculadora faz o orçamento, não planeja a impressão: cada peça custa a sua parcela da mesa, e o pedido paga as peças que leva. Se uma mesa de R$ 2,00 rende 10 peças, 3 delas custam R$ 0,60, imprima você as outras 7 ou não.

Um orçamento salvo antes de existirem os produtos mantém a regra antiga e os seus números: uma só quantidade para todas as mesas, com o custo das peças que a rodada rende além do pedido descontado do lucro. **Usar fatiamento atual** passa esse orçamento para produtos e partes avulsas.

A versão 2 do cálculo arredonda cada linha de custo uma vez por pedido. A versão 3 usa o markup sobre o custo após taxas e impostos. A versão 4 separa o custo das sobras. A versão 5 considerava a taxa de falha como a chance de perder uma peça, e o orçamento podia cobrar só a peça que falhou ou a mesa inteira. A versão 6 conta as peças impressas juntas em cada mesa. A versão 7 usa a probabilidade integral de perder a mesa, mantém o markup e o custo exato do material nos preços novos e preserva o lucro ao aplicar um mínimo que mude a faixa de taxas. A versão 8 verifica novamente o valor líquido depois de arredondar as taxas e os impostos separadamente. A versão 9 faz da taxa de falha uma porcentagem somada ao filamento, à eletricidade, ao desgaste da impressora, à manutenção e aos custos fixos: com 5%, esses cinco custam 5% a mais. Mão de obra e extras ficam fora dela. Um orçamento antigo que cobra a mesa inteira ainda avisa quando a chance de perdê-la ultrapassa 95%. Os orçamentos antigos mantêm o cálculo original até você escolher **Reprecificar com o cálculo atual**. O preço por kg já arredondado permanece como foi salvo.
</details>

<details>
<summary>Por que não consigo imprimir ou exportar um orçamento?</summary>

O que o fatiamento não informou (tempo de impressão, peso ou uso de filamento, preço do filamento) é salvo como desconhecido, nunca como zero. Dá para salvar esse rascunho, mas ele não pode ser exportado, impresso nem enviado enquanto estiver incompleto. A lista abaixo do preço diz o que falta.

Fatie novamente se faltar o peso de algum slot ou se a soma dos pesos divergir do total informado. Corrija os campos destacados ou pressione Esc para recuperar o último valor válido. Ao salvar um rascunho com erro de preenchimento, os últimos números válidos ficam guardados para revisão. Se reabrir o rascunho, confira os números antes de escolher **Usar os últimos valores válidos**. Defina uma quantidade inicial diferente para cada faixa de desconto. Enquanto houver quantidades repetidas, a estimativa fica sem descontos.
</details>

<details>
<summary>Um orçamento salvo muda quando eu mudo os ajustes?</summary>

Não. O orçamento guarda os próprios dados, mesas, preços e moeda. Ao abrir depois, os números aparecem como foram salvos, mesmo que você tenha mudado ajustes ou moeda.

**Usar os ajustes atuais** copia as impressoras, as taxas dos canais e os custos padrão para o orçamento quando as moedas coincidem. Aplique os ajustes outra vez para incluir mudanças posteriores. Não há conversão de moeda. A impressão usa a versão salva, inclusive o número e o título. Se deixar o título em branco, o número identifica o orçamento mesmo com outro projeto aberto.

**Tentar novamente** repete a mesma gravação. Se o primeiro pedido já chegou ao disco, a nova tentativa mantém o número.
</details>

<details>
<summary>Como descubro a potência certa da minha impressora?</summary>

Meça uma impressão com uma tomada inteligente: kWh dividido pelas horas de impressão, vezes 1000, dá os watts médios. Digite esse valor e ele substitui a estimativa. Meça uma impressão em PLA para **Potência com PLA e similares** (também PETG e TPU) e uma em ABS para **Potência com ABS e similares** (também ASA, PC, nylon e PP). Deixe a segunda vazia se você só imprime o primeiro tipo. Se também usa a mesa fria, a 45 °C ou menos, informe em porcentagem quanto a impressora consome a menos com ela.
</details>

<details>
<summary>O que o aviso de estoque conta?</summary>

A calculadora soma os usos de cada extra pelas unidades vendidas, pelas mesas impressas e pelo pedido. Para um carretel escolhido ou vinculado, só vale o saldo dele. Nos outros casos, a calculadora soma os carretéis ativos do filamento após descontar a demanda já atribuída a carretéis específicos. O orçamento salva a origem do preço, a escolha do carretel e o endereço local do servidor Spoolman para conferir o estoque atual ao reabrir. Esses dados ficam fora dos documentos do cliente. Se o servidor mudar ou o estoque original não puder ser verificado, confira os carretéis. Nada é baixado do estoque automaticamente.
</details>

<details>
<summary>O que o aviso "pode estar desatualizado" não percebe?</summary>

O OrcaSlicer não diz qual mesa mudou, então a aba marca o projeto inteiro. Ela não percebe espelhar, centralizar, mudanças de ajuste sem salvar e mesas reordenadas por arrastar. Fatie de novo depois dessas ações.
</details>

<details>
<summary>O plugin já foi testado dentro do OrcaSlicer?</summary>

Ele está publicado no Orca Cloud e roda dentro do OrcaSlicer 2.5 para quem assina. Os testes automáticos rodam fora do OrcaSlicer: a página e o motor de preços contra um host simulado, o host em Python contra um módulo `orca` falso, o Spoolman contra um servidor falso local. Como o host encontra fatiamentos, mesas e os arquivos do Spooler foi conferido no código-fonte do OrcaSlicer 2.5.3 no macOS. Uma execução completa e registrada do roteiro em [docs/live-run.md](docs/live-run.md) (em inglês) ainda falta.

Limites conhecidos:

- A leitura de G-code de impressoras Bambu Lab se baseia em arquivos sintéticos, e a saída real da Bambu pode ser diferente. Os únicos arquivos reais vêm de uma Snapmaker U1.
- Os caminhos temporários no Linux e no Windows, a impressão e o seletor de arquivos não foram verificados.
- As miniaturas das mesas não são exibidas.
- A API de plugins do OrcaSlicer não permite juntar nem esconder abas, então esta aba fica ao lado das de outros plugins (Spooler, U1 Control).
</details>

<details>
<summary>Nenhuma mesa aparece. E agora?</summary>

Fatie uma mesa no OrcaSlicer, use **Atualizar** ou importe um `.gcode.3mf` fatiado. No `plugin.log`, procure `G-code read failed` (o arquivo não pôde ser lido), `slice written outside the temp folder this plugin may read` (a página também avisa), `the sliced plate is unknown` ou `slicing job complete with no export stashed`.
</details>

<details>
<summary>O que significam os erros do Spoolman?</summary>

"Não foi possível acessar o Spoolman nesse endereço" indica endereço ou rede errados. "O endereço respondeu, mas não é o Spoolman" indica que outro serviço respondeu. "O OrcaSlicer não permitiu o acesso a este endereço. Tente de novo e escolha Sim quando o OrcaSlicer perguntar." indica que você respondeu Não ao pedido do OrcaSlicer (o primeiro acesso a um endereço novo pergunta de novo sozinho, então o pedido aparece sem um segundo clique). "O Spoolman redirecionou para outro endereço" pede que você informe o endereço final. Com o Spoolman fora do ar, o filamento usa o preço dos perfis.
</details>

<details>
<summary>O que significam as outras mensagens de erro?</summary>

"Não foi possível falar com o OrcaSlicer": a aba perdeu a conexão com o host. Reabra a aba ou reinicie o OrcaSlicer se repetir. "Detalhes" mostra o erro.

"Os dados salvos ... não puderam ser lidos, então as alterações não estão sendo salvas": o plugin não consegue ler `settings.json` ou `quotes.json`. Confira as permissões dos arquivos na pasta de dados do OrcaSlicer. Os arquivos não são sobrescritos.

"Alguns ajustes salvos eram inválidos e voltaram ao padrão": um valor de `settings.json` não passou na validação e voltou ao padrão. O aviso diz quais ajustes.
</details>

## 🌍 Idiomas

Português do Brasil, inglês, espanhol, alemão, chinês simplificado, polonês, russo e italiano. Com o idioma em Automático, segue o OrcaSlicer; nos Ajustes dá para escolher um.

## 🧩 Mais plugins do bloodf

| | Plugin | O que faz | |
|:-:|---|---|---|
| <img src="https://raw.githubusercontent.com/bloodf/orca_organizer/main/assets/orca-cloud/orca_organizer-tile.png" alt="Ícone do Organizer" width="40"> | 🧩 [Organizer](https://github.com/bloodf/orca_organizer) | Organize as peças pelo contorno real e encha a mesa com mais cópias. | [Instalar](https://cloud.orcaslicer.com/p/5bf381fd42d4) |
| <img src="https://raw.githubusercontent.com/bloodf/embedder/main/assets/orca-cloud/embedder-tile.png" alt="Ícone do Embedder" width="40"> | 🧲 [Embedder](https://github.com/bloodf/embedder) | Bolsos para ímãs e NFC, com a pausa na camada certa. | [Instalar](https://cloud.orcaslicer.com/p/58222d4f9e52) |
| <img src="assets/orca-cloud/orca_print_calculator-tile.png" alt="Ícone do Print Calculator" width="40"> | 💰 **Print Calculator** · você está aqui | Preço de cada mesa: filamento, energia, mão de obra, taxas e margem. | |
| <img src="https://raw.githubusercontent.com/bloodf/spooler/main/assets/orca-cloud/spooler-tile.png" alt="Ícone do Spooler" width="40"> | 🧵 [Spooler](https://github.com/bloodf/spooler) | Seu estoque do Spoolman dentro do OrcaSlicer, com o que resta em cada bobina. | [Instalar](https://cloud.orcaslicer.com/p/50c35dcbd6f3) |
| <img src="https://raw.githubusercontent.com/bloodf/kobracontrol/main/assets/orca-cloud/kobracontrol-tile.png" alt="Ícone do Kobra Control" width="40"> | 🟣 [Kobra Control](https://github.com/bloodf/kobracontrol) | Controle a Anycubic Kobra X pelo OrcaSlicer na sua rede. | [Instalar](https://cloud.orcaslicer.com/p/59c786285255) |
| <img src="https://raw.githubusercontent.com/bloodf/u1control/main/assets/orca-cloud/u1control-tile.png" alt="Ícone do U1 Control" width="40"> | 🔵 [U1 Control](https://github.com/bloodf/u1control) | Controle a Snapmaker U1 pelo OrcaSlicer: cabeças, câmera, arquivos. | [Instalar](https://cloud.orcaslicer.com/p/55b8c347d443) |

Cada plugin funciona sozinho; instalados juntos, compartilham dados onde ajuda.

## 🤝 Contribuir

Comece pelo [CONTRIBUTING.md](CONTRIBUTING.md). Build, testes e o contrato com o host estão em [docs/development.md](docs/development.md), a publicação de versões em [docs/release.md](docs/release.md), a especificação da interface em [docs/ux.md](docs/ux.md) e as regras da marca em [brand/BRAND.md](brand/BRAND.md). Esses documentos estão em inglês. As mudanças de cada versão estão no [CHANGELOG.md](CHANGELOG.md).

## 📄 Licença

MIT. Veja [LICENSE](LICENSE).

<p align="center"><sub>by bloodf</sub></p>
