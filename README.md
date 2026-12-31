<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/orca_print_calculator-hero-dark-en.png">
    <img alt="Print Calculator: price every plate: filament, energy, labour, fees and margin" src="assets/readme/orca_print_calculator-hero-light-en.png" width="100%">
  </picture>
</p>

<h1 align="center">💰 Print Calculator</h1>
<p align="center"><b>Price every plate: filament, energy, labour, fees and margin.</b><br><sub>An OrcaSlicer plugin · by bloodf</sub></p>

<p align="center">
  <a href="https://cloud.orcaslicer.com/p/521c07cf6de2"><img alt="Install from Orca Cloud" src="https://img.shields.io/badge/Orca_Cloud-Install-446600?style=for-the-badge"></a>
  <a href="https://github.com/bloodf/orca_print_calculator/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/bloodf/orca_print_calculator?style=for-the-badge&color=446600"></a>
  <img alt="OrcaSlicer 2.5+" src="https://img.shields.io/badge/OrcaSlicer-2.5%2B-555?style=for-the-badge">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/bloodf/orca_print_calculator?style=for-the-badge&color=555"></a>
</p>

<p align="center">
  <a href="#-install">Install</a> · <a href="#-features">Features</a> · <a href="#-how-to-use">How to use</a> · <a href="#-taxes">Taxes</a> · <a href="#-quote-designs">Quote designs</a> · <a href="#-faq">FAQ</a> · <a href="README.pt-BR.md">Português</a>
</p>

## ✨ What it does

Print Calculator adds a tab to OrcaSlicer that prices every build plate of the open project. Slice a plate and it shows up with its print time, the grams of each filament and what they cost. Filament prices come from your Spoolman spools or from the filament preset, electricity from your printer's power, and you add labour, extras, shipping, tax and the fees of the place where you sell. You get a suggested price per piece with profit, margin and break-even, which you can save as a quote, print, or export.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/calculator-dark-en.png">
    <img alt="The Calculator tab: three sliced plates with their costs on the left, the suggested price of R$92.10 with profit, margin and break-even on the right" src="docs/screenshots/calculator-light-en.png" width="100%">
  </picture>
</p>

## 📦 Install

The plugin is on Orca Cloud: [cloud.orcaslicer.com/p/521c07cf6de2](https://cloud.orcaslicer.com/p/521c07cf6de2). Subscribe there, then in OrcaSlicer open **Plugins**, refresh and enable it. On macOS, **Plugins** is in the **File** menu of the menu bar at the top of the screen. On Windows and Linux, click the small arrow next to **File** at the top left of the OrcaSlicer window, then **Plugins**. To install from a file instead:

1. Download `orca_print_calculator_any.whl` from the [latest release](https://github.com/bloodf/orca_print_calculator/releases/latest). `SHA256SUMS` beside it has the checksum.
2. Copy it into `~/Library/Application Support/OrcaSlicer/orca_plugins/orca_print_calculator/` (create the folder, and remove any older `.whl` in it).
3. Restart OrcaSlicer, open **Plugins** and enable **orca_print_calculator**. OrcaSlicer shows a permission prompt. Leave full access off.

| Requirement | Detail |
|---|---|
| OrcaSlicer | 2.5 or newer |
| Spoolman | Optional. Without it the plugin uses the cost stored in each filament preset, or a price you type |
| Printer | Any. Only G-code from a Snapmaker U1 has been checked against real files (see the [FAQ](#-faq)) |
| Screenshots | Every screenshot here is the plugin's page in a browser with sample data and a mock host |

## 🧰 Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-01-filament-en.png" alt="Account for filament costs: plate 1 open, showing each filament slot with its grams, price per kg and the Spoolman spool it came from" width="100%"><br>
      <b>Filament cost</b><br>
      Each filament slot is priced per kg from the Spoolman spool it matches. With no match it uses a price you typed or the preset cost, and labels which one.
    </td>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-02-costs-en.png" alt="Include the work behind each print: the Printer and energy section open, with average power, printer price, lifetime, price per kWh and failure rate" width="100%"><br>
      <b>Machine, energy and labour</b><br>
      Printer power, price per kWh, printer wear, failure rate, labour, extras and shipping are added to every piece.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-03-price-en.png" alt="Set a price with margin: the Price panel with a suggested price of R$92.10, profit per piece, margin, break-even, sales channel and markup" width="100%"><br>
      <b>Price with margin</b><br>
      A markup over cost gives a price per piece that keeps its profit after the channel's fee and tax, with margin and break-even beside it.
    </td>
    <td width="50%" valign="top">
      <img src="assets/orca-cloud/orca_print_calculator-feature-04-quotes-en.png" alt="Keep quotes for the next order: the Quotes tab with two saved quotes and the row menu open on Duplicate, Print quote, CSV and Delete" width="100%"><br>
      <b>Saved quotes</b><br>
      A quote keeps its own plates, prices and currency. Open it later, duplicate it, print it or export it.
    </td>
  </tr>
</table>

| | Feature | What you get |
|---|---|---|
| | Plates | One row per sliced plate with its time, grams per filament slot, cost and an include checkbox. Each plate lists its parts and pieces, read from OrcaSlicer, with a picture of them in perspective: to change them, edit the plate there and slice again. |
| | Products and loose parts | The **Quote** table has one row per thing you sell, with its price, quantity ordered, profit and total. A **product** is a set of parts, from one plate or several, with how many of each it takes: the customer sees only its name. Any part can also be sold loose. Each row starts with a drawing of its pieces, which the quote sheet prints; you can put a photo of yours in its place. A plate with several parts starts as one product; **Settings › Pricing › After slicing** changes that ([how it works](#-faq)). |
| | Slicing | The plugin reads the G-code OrcaSlicer writes when you slice. "Slice all" fills every plate, one after another. |
| | Out-of-date warning | When something changes after a slice, the tab marks the project "may be out of date". |
| | Sliced file import | **Import sliced file** reads plates from a `.gcode.3mf` exported with File, Export, Export all sliced file (up to 100 MB). Imported plates stay on screen when you slice; a "New slice" notice offers "Use it". |
| | Manual entry | **Add manual entry** (on the empty Plates panel and in its header) prices a part already printed, or a custom quote, with no sliced file: a name, the filament weight in grams, the print time in hours and minutes, how many pieces both are for, and optionally the material, a color and a price per kg. It is priced like a sliced plate (energy, wear, labour, failure, extras, fees and margin), is sold loose or goes into a product, stays when you slice, is saved with the quote, and **Edit** on its row changes or removes it, also on a reopened quote. With no price per kg, pick a Spoolman spool or type the price on the plate. |
| | Printer power | Average watts are suggested from the printer model and marked "Estimated". Models with no entry get a generic 120 W. Your own value wins. Each printer takes two powers, one for PLA and similar and one for ABS and similar; the plugin picks from the material of each plate, and lowers it by a percentage you set when the bed is cold. |
| | Your printers | List the printers of your workshop with their power, price and lifetime. OrcaSlicer says which one each plate was sliced for, and the plate pays for that one; you can change it on the plate. A printer that is not in the list uses the suggested power, without wear. |
| | Cost sections | **Printer and energy** (power, printer price and lifetime, price per kWh, maintenance, fixed cost per print hour, failure rate), **Labor**, **Extras and accessories**, **Shipping** and **Channel fees and tax**. |
| | Customer tax | IVA, VAT, GST or any other name, with its rate, in **Settings › Pricing**. It is added after the subtotal, on a line of its own, or your prices already include it and the sheet says how much of the total is tax. It can apply to shipping or not, and each quote can change it or leave it out ([how taxes work](#-taxes)). |
| | Extras and stock | A catalogue of extras with an optional count on hand, and a read-only summary of your Spoolman filament. An extra is charged per unit sold (of every row, or of the product or part you choose), per printed plate or once per order. The calculator warns when a quote needs more than you have. Nothing is deducted. |
| | Sales channels | Your own channels, each with a percent fee, a fixed fee, tax and optional price tiers. **Compare channels** shows them side by side. |
| | Rounding and minimum | A minimum order amount and four rounding modes: Exact, Round to 3 significant digits, Ends in 9, Ends in 0 or 5. Rounding always goes up. |
| | Volume discounts | Discount tiers, applied to each product or loose part by its own quantity. |
| | Quote sheet | **Print quote** opens the sheet and the print dialog, where you can save a PDF. It has one row per product or loose part, never what a product is made of. The sheet carries your logo, company details, payment terms and accent colour. Pick one of three designs in **Settings › Quote sheet** or upload your own HTML ([how to](#-quote-designs)). Beside the preview, each quote can have its own design, row names, material, colour and photos. |
| | Export | CSV and HTML files go to the `exports` folder in the plugin's data folder. The path of the last export stays under the export buttons with **Copy path**, and **Settings › General** shows the folder. **Export list** in the Quotes tab writes one CSV row per quote shown, named to the minute (`quotes-YYYY-MM-DD-HHMM.csv`). CSV files use ";" and a decimal comma in Portuguese, Spanish, German, Polish, Russian and Italian, where Excel expects them, and "," with "." otherwise; **Settings › General › CSV separator** changes it. Column names, row kinds and yes/no stay in English; item names follow the page language. |
| | Starting values | In BRL, USD and EUR every cost starts with a typical value (price per kWh, labour rate, 5% failure rate, 100% markup, and the price and lifetime of a printer you add). Other currencies start empty. |
| | Settings | One page with every group (connections, costs, pricing, sales channels, printers, quote sheet, general) and an index that jumps to each. Changes save on their own. |
| | Currency and theme | Any currency, taken from Spoolman or set in Settings. The page follows OrcaSlicer's dark and light themes, in lime with a deep green bar; both are checked in headless Chrome, not yet on a recorded run inside OrcaSlicer. |

<a id="-how-to-use"></a>

## 🛠️ How to use

1. Open the **Print Calculator** tab. On the first run, **Set up once** asks for three things: filament prices (connect Spoolman, or skip and use preset prices), the energy price and your hourly rate. If Spooler is installed, it offers the Spoolman address Spooler already uses. **Settings › Connections** shows whether Spooler is running in this OrcaSlicer ("Spooler isn't running in this OrcaSlicer." when it is not) and **Check again** looks once more.
2. To connect Spoolman later, open **Settings › Connections**, type the **Spoolman address** (for example `http://localhost:7912`) and press **Test connection**. OrcaSlicer asks once whether the plugin may reach that address.
3. Slice a plate, or use "Slice all". Each plate appears under **Plates**. Press **Refresh** if one is missing, or use **Import sliced file** for a `.gcode.3mf`. Cancelling the import leaves the current plates in place. For a part with no sliced file, **Add manual entry** takes the filament weight and print time instead.
4. Click the filament chips of a plate to see the price per kg of each slot and what priced it. **Change** picks the Spoolman spool loaded in that slot (best matches first), goes back to **Auto**, or lets you type a price per kg.
5. Open the sections under **Costs** and fill in what applies: **Printer and energy**, **Labor**, **Extras and accessories**, **Shipping**, **Channel fees and tax**, **Customer tax**. [Taxes](#-taxes) says which costs to enter with tax and which without.
6. In **Quote**, type the name and the quantity ordered of each product or part. **New product** puts parts together: how many of each one product takes.
7. In **Price**, choose the **Sales channel** and the **Markup**. **Where the price goes** splits the price by cost line, fees, tax and profit.
8. Press **Save quote**. Then **Print quote** for a sheet or a PDF, or **CSV** for a file. Saved quotes are in the **Quotes** tab.

If another window edits or deletes a quote you are working on, your draft stays open. Choose **Save as new** to keep your edits under a new quote number. To see the latest saved version, open **Quotes** and select **Reload quotes** if the list is out of date.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/quotes-dark-en.png">
    <img alt="The Quotes tab: a search box, Export list, and two saved quotes with number, title, date, quantity, channel, total and margin" src="docs/screenshots/quotes-light-en.png" width="100%">
  </picture>
</p>

## 🧮 Taxes

The plugin handles two taxes, and they are not the same one:

| | Customer tax | Tax of a sales channel |
|---|---|---|
| What it is | IVA, VAT, GST, sales tax: what the customer pays | A percent of each sale that you pay yourself |
| Where you set it | **Settings › Pricing**, under **Customer tax** | **Settings › Sales channels**, or **Channel fees and tax** in the Costs panel |
| What it does | Never changes the price per piece. It is added to the order, or it is already inside your prices | Raises the suggested price, so that your profit stays after paying it |
| On the quote | Printed, with the name and rate you typed | Never printed |

Set each tax in one place only. If a channel takes the same rate as the customer tax, the calculator warns that it may be counted twice.

### Set up the customer tax

1. Open **Settings › Pricing** and, under **Customer tax**, type the **Tax name** as it has to appear on the quote, and the **Tax rate**. A rate of 0 means no tax.
2. Choose how you work:
   - **My prices already include it** not ticked: the tax is added at the end. The quote reads subtotal, shipping, tax, total.
   - **My prices already include it** ticked: the total does not change. A line under it says how much of it is tax, such as "IVA 21% included: $840.00".
3. Untick **Apply it to shipping too** if you do not charge tax on shipping. The tax line then says "(on the subtotal)".

For one quote only, such as a customer who is exempt, open **Customer tax** at the end of the Costs panel and change it or set it to 0. Your settings stay as they are.

### Enter your costs with or without tax?

The plugin uses every cost exactly as you type it, and never adds or removes tax from it. That includes filament prices that come from Spoolman or from an Orca preset.

| Your case | Filament, electricity, supplies, printer | Labor rate |
|---|---|---|
| The tax is added at the end | Without the tax | As it is: it carries none |
| Your prices already include it | With the tax | Add the tax to it, or it comes out of your profit |
| You do not charge tax (rate 0) | What you really pay, tax included | As it is |

Both ways reach the same total when the costs are entered like this. With a 21% tax, a 100% markup, no channel fees and exact rounding:

| | Added at the end | Already included |
|---|---:|---:|
| Materials, energy and printer | 1,000 | 1,210 |
| Labor | 1,000 | 1,210 |
| Price | 4,000 | 4,840 |
| Tax | + 840 | 840 inside the price |
| **The customer pays** | **4,840** | **4,840** |
| Profit shown | 2,000 | 2,420, of which 420 is tax |

If your prices include the tax, the profit on the page still has tax in it, as the last row shows. If it is added at the end, the profit has none.

### Good to know

- Rounding and the minimum order apply to the price before an added tax, so the total may not be a round number.
- A channel's percent fee is worked out without the added tax. A marketplace that charges its fee on the full amount keeps a little more than shown.
- Order totals in the Price panel, **Batch pricing**, the **Quotes** tab and the CSV contain the tax. The CSV of a quote has it on a row of its own, `sales_tax` or `sales_tax_included`.
- A saved quote keeps its own tax. Changing the settings does not touch it, and quotes saved before this option existed have none.
- There is one customer tax per quote. The quote is not a tax invoice, and the plugin does not know the rates or rules of your country: check them with your accountant.

<a id="-quote-designs"></a>

## 🧾 Quote designs in HTML

A quote prints with one of three designs, or with your own. A design is one HTML file: ordinary HTML and CSS, with a name in double braces, such as `{{total}}`, wherever the data of each quote goes. The plugin fills in the names when you print.

1. Open **Settings › Quote sheet**, pick the design closest to what you want and press **Download HTML**. You can also copy the example below into a text file and save it as `my-quote.html`.
2. Edit the file in a text editor, or give it to an AI assistant. A request that works: *"Change the look of this quote to … Keep every name in double braces exactly as it is, and give me the whole file back."*
3. Press **Upload HTML**. The design becomes the default for every quote, with a live sample beside it. The message says if a name is misspelled or if something was removed.
4. Open a quote with **Print quote**. In **This quote**, choose the design, rename the rows and add the material, color and photo of each. Then press **Print or save PDF** for the PDF, or **Save HTML** for the finished quote as an HTML file.

### Example

This file works as it is.

```html
<!doctype html>
<html lang="{{lang}}">
<head>
<meta charset="utf-8">
<style>
  @page { margin: 14mm; }                       /* paper margins */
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
  tr { break-inside: avoid; }                   /* a row never splits between pages */
  .photo { float: left; width: 84px; height: 84px; margin-right: 16px; object-fit: cover; }
  .small { color: #666; font-size: 9.5pt; }
  .right { text-align: right; }
  .total { margin: 18px 0; color: {{accent}}; font-size: 20pt; text-align: right; }
  .text { margin-top: 12px; white-space: pre-line; }   /* keeps line breaks */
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
  <p class="text"><strong>Warranty</strong><br>{{field:Warranty|30 days against printing defects}}</p>
  <p class="text small">{{footer}}</p>
</body>
</html>
```

With sample data it prints like this:

<p align="center"><img alt="The example design printed: shop name and contact on top, one row with photo, material and color, the total, payment terms and the warranty" src="docs/screenshots/quote-design-en.png" width="640"></p>

### Fit it to your own quote

If you already have a quote in HTML, replace each text that changes from quote to quote with its name:

| In your file | Write this instead |
|---|---|
| `<h1>Studio Layer</h1>` | `<h1>{{shop}}</h1>` |
| `<img src="logo.png">` | `{{#logo}}<img src="{{logo}}">{{/logo}}` |
| `Quote #0042` | `{{heading}}` |
| `Date: 10 Nov 2026` | `{{labels.date}}: {{date}}` |
| `For: Ana Souza` | `{{#customer}}{{labels.for}}: {{customer}}{{/customer}}` |
| A `<tr>` for each piece | One `<tr>` between `{{#rows}}` and `{{/rows}}`, with `{{label}}` and `{{amount}}` in its cells. It repeats once per row. |
| `Total: $514.00` | `{{labels.total}}: {{total}}` |
| `VAT 20%: $85.67` | `{{#tax}}{{taxName}}: {{tax}}{{/tax}}` |
| `Warranty: 30 days` | `Warranty: {{field:Warranty\|30 days}}` |
| `color: #00675B` in the styles | `color: {{accent}}` |

There are four ways to write a name:

| Write | What it does |
|---|---|
| `{{note}}` | Prints the value. |
| `{{#note}} … {{/note}}` | Prints what is inside only when there is a value. With `rows` and `contact`, repeats it once per item; inside `contact`, `{{.}}` is each line. |
| `{{^logo}} … {{/logo}}` | Prints what is inside only when there is no value. |
| `{{field:Warranty\|30 days}}` | Creates a text of your own. A **Warranty** box appears in Settings, for every quote, and in **This quote**, for one quote. The text after the bar is its starting value. |

### Names you can use

| Where | Names |
|---|---|
| Your shop | `shop` (name), `logo`, `accent` (colour), `contact` (every contact detail, as lines), `taxId`, `phone`, `email`, `website`, `address`, `payment` (terms), `footer` (note) |
| The quote | `heading` (the word "Quote" and its number), `title`, `customer`, `date`, `validUntil`, `quantity`, `note` |
| Inside `{{#rows}}` | `label` (item name), `amount`, `material`, `color`, `photo` and, on a summary, `qty` and `unit` (unit price) |
| Amounts | `subtotal`, `shipping`, `discountNote`, `total` |
| Customer tax | `taxName` (name and rate) and `tax` (amount) when it is added at the end; `taxNote` (one line) when your prices include it |
| Captions in the language of the plugin | `labels.for`, `labels.date`, `labels.validUntil`, `labels.item`, `labels.qty`, `labels.unitPrice`, `labels.amount`, `labels.material`, `labels.color`, `labels.subtotal`, `labels.shipping`, `labels.total`, `labels.payment` |
| Other | `itemized` (for `{{#itemized}}`: an itemized quote), `made` ("Made with Orca Print Calculator"), `lang` |

- Write each name exactly as in the table, capitals included. A misspelled name prints blank.
- Close every `{{#name}}` with its `{{/name}}`, or the file is refused.
- Put images and fonts inside the file as `data:` URIs. Scripts, links and anything from the internet are removed.
- Costs, fees, margin, weights and print times have no name, so a design cannot show them to a customer.

[docs/quote-templates.md](docs/quote-templates.md) has the limits and the rules for paper.

## 🔒 Privacy and safety

No telemetry. Nothing leaves your machine except requests to the Spoolman address you entered. The plugin only reads from Spoolman and never writes to it. It is not connected to any marketplace: channel fees are the numbers you type.

| Access | Why |
|---|---|
| `threading` | Fetch from Spoolman without freezing the window. |
| Read access to OrcaSlicer's temporary slicing folder | Read the G-code OrcaSlicer writes for each plate. |
| Network, only to the Spoolman address you enter | Read spools, filaments and currency. Only redirects within the same address are followed. |
| Files in the plugin's own data folder | Store settings and quotes, write exports and the log. |
| Read Spooler's files (`spooler/profiles.json` and `spooler/spooler_settings.json` in OrcaSlicer's data folder), only while Spooler runs | Take the Spoolman address and the preset links Spooler made. OrcaSlicer 2.5 lets plugins read its data folder without a prompt; if a read is refused anyway, Settings › Connections says "Files not readable" instead of "Connected". |

The plugin does not ask for full access.

Its data folder is under `orca_plugins/plugin_data/` inside OrcaSlicer's data folder (an Orca Cloud install adds a folder per account). The exports folder in it is shown in **Settings › General** with **Copy path**.

| File | What it holds |
|---|---|
| `settings.json`, `quotes.json` | Your settings and saved quotes. Each file is capped at 16 MiB when saved; if quotes grow past that, delete old ones. |
| `quote-number.json` and its `.bak` copy | The next available quote number. Deleting a quote or resetting settings keeps this counter. An interrupted save may skip a number. |
| `quote-deletions.json` | A hash of each deleted quote ID and a random marker. This keeps another window from bringing back a deleted quote. Only the window that deleted that revision can undo it. Keep this file with your saved quotes when moving or restoring them. |
| `templates/`, `photos/` | The quote designs you uploaded, and the photos and drawings of quotes. Keep them with `settings.json` and `quotes.json` when moving them. A photo older than 30 days that no quote uses is deleted. |
| `exports/` | CSV and HTML exports. If a name is taken, the next file gets `-2`, `-3` and so on. **Copy path** uses the new name. |
| `plugin.log` | A rotating log of 512 kB with one backup. It records plate captures and errors, and never your Spoolman address. |

Prices from the calculator are suggestions. Review them before you quote a customer, and check channel fees against each platform's current fee table.

## ❓ FAQ

<details>
<summary>Where does the file go on Linux and Windows, and why is Orca Cloud behind GitHub?</summary>

On macOS the steps above use `~/Library/Application Support/OrcaSlicer/orca_plugins/orca_print_calculator/`. On Linux and Windows the folder is `orca_plugins/orca_print_calculator/` inside OrcaSlicer's data folder. Those paths are not verified.

Orca Cloud lists a version only after its release is published, so it can be behind this repository.
</details>

<details>
<summary>How do I link a filament slot to a Spoolman spool?</summary>

Click the filament chips of a plate, then **Change** on the slot. The list shows your Spoolman spools, the ones with the slot's material and the nearest colour first. Pick the spool that is loaded in that slot, or **Auto**. The pick is remembered for that printer preset and slot number, so four slots that share one filament preset can each have their own spool, and it is still there after a restart. You can also type a price per kg.

A slot without a preset name keeps its manual price or reel selection on that plate only. When you replace the plate, choose again. A sliced file keeps the price and notes of the preset used to slice it.

A picked spool prices the slot with its own price (spool price divided by its initial weight, else the filament price), and the stock note compares the slot's grams with what is left on that spool.

With **Auto**, each slot is matched in this order and the first match wins:

1. A filament or spool picked for that preset in an older version ("Picked").
2. Spooler's links, if you use Spooler: the preset Spooler made for a spool, then the one it made for a filament ("Spooler link").
3. `(#ID)` in the filament preset name.
4. `Spoolman filament N` in the preset's `filament_notes`.
5. The Spoolman extra field `orca_filament_preset` on a spool or a filament, when it names the slot's preset ("Preset in Spoolman").
6. The only Spoolman filament with the slot's material and about the same colour ("Material and color").
7. No match: a price per kg you typed for that preset ("Typed"), else the preset `filament_cost` per kg, labelled "Orca preset" with a hint to pick a spool.

Each slot says what priced it: "Spoolman spool", "Spoolman filament", "Orca preset" or "typed". Spoolman ids are not shown.

A slot with no price counts as 0 and the price panel says so. A slot matched to a Spoolman filament that has no price (no priced spool, no filament price) is priced the same way: typed price, then preset price.

Without a picked or linked spool, the price per kg comes from the most recently used spool of the filament that is not archived (spool price divided by initial weight). Without one it comes from the filament price divided by the filament weight.

The displayed price per kg is rounded. The material line uses the original price and weight. A 2 kg spool bought for $16.99 displays $8.50/kg and costs $16.99 if you use it all.
</details>

<details>
<summary>How is the suggested price worked out?</summary>

Markup over cost. The suggested price is the lowest price whose profit, after the channel's fees and tax, is at least the markup times the cost. With no fees, 100% sells for twice the cost. A channel with a 20% fee sells a 10.00 cost at 25.00, so 10.00 profit stays after the fee. The "Margin" figures are profit as a share of the price.

Enter markup with up to two decimal places. A minimum order can raise the price past a fee increase. The calculator keeps raising the price until the order earns at least as much profit as it would have earned after your discount and rounding.
</details>

<details>
<summary>How much does each part make a day, and can each have its own markup?</summary>

The line under each row of the **Quote** table says it: **Markup**, **Profit per day** on one printer, **Pieces per day** and **Machine hour**, the price divided by the print time.

By day somebody changes the plates, so the printer never stops. At night only the plate left printing counts. With 7 hours with someone there and 13 with nobody:

| | Tray, 2 in 3 h | Hook, 20 in 10 h |
| --- | --- | --- |
| Time of one piece | 1.5 h | 0.5 h |
| Pieces by day | 7 ÷ 1.5 = 4.67 | 7 ÷ 0.5 = 14 |
| Pieces at night | 2 | 20 |
| **Pieces per day** | **6.67** | **34** |
| Profit per day at a 100% markup, if each costs $20 | 6.67 × $20 = $133 | 34 × $20 = $680 |

Type what you expect each printer to earn in a day under **Settings › Pricing › Profit per day**, and the markup of each part is worked out to reach it. For $300 a day the tray needs $45 of profit, a 225% markup, and the hook $8.83, a 44% one. Type another markup on any row, or on one part of a product, and the line shows what it makes; the orange arrow goes back to the one worked out. What you type is saved with that quote only.

**Price** has the same amount and hours for one quote, for a day with overtime, for example. It also goes back to one markup for all with **Fixed markup**. With no amount, nothing changes in your prices. The customer sees none of this.
</details>

<details>
<summary>How are channel fees charged on an order of several pieces?</summary>

Fees are worked out on the price of one product or part and multiplied by its quantity. The fixed fee is charged per unit sold, not once per order, and price tiers pick their band from the unit price.
</details>

<details>
<summary>How do I quote something made of several parts?</summary>

As a **product**. If one plate holds all of it, there is nothing to do: the plate starts as a product that costs what the plate costs. Type its name and how many were ordered.

If its parts are on different plates, press **New product**, type its name and say how many of each part one product takes. Say 12 sides come out of a $12 plate and 6 bases out of a $9 plate, labor included: $1 a side and $1.50 a base. A desk organizer with 2 sides and 1 base costs $3.50. At a 50% markup it sells for $5.25, and 10 of them for $52.50, with $17.50 of profit. The quote reads "Desk organizer", 10, $5.25 and $52.50. Open the row to see what each part costs and puts into the price: only you see that.

A part that is sold on its own stays as a loose part. The same part can be in a product and be sold loose too.

When a plate mixes parts and no product takes it whole, its cost is split by volume, because OrcaSlicer gives the weight and time of the whole plate: differences in infill or supports are not counted. Put each part on its own plate for an exact cost.
</details>

<details>
<summary>What happens when a plate makes more pieces than the order needs?</summary>

Nothing is added. The calculator quotes, it does not plan the printing: every piece costs its share of the plate, and the order pays for the pieces it takes. If a $2 plate makes 10 pieces, 3 of them cost $0.60 whether or not you print the other 7.

A quote saved before products existed keeps the older rule and its numbers: one quantity for all its plates, with the pieces a run makes beyond the order taken off the profit. **Use current slice** moves it to products and loose parts.

Calculation version 2 rounds each cost line once per order. Version 3 uses markup on cost after fees and tax. Version 4 separates the cost of spare pieces. Version 5 treated the failure rate as the chance of losing one part, and a quote could charge the failed part alone or the whole plate. Version 6 counts the parts printed together on each plate. Version 7 uses the full probability of losing a plate, keeps the exact markup and material rate for new prices, and preserves profit across fee increases when applying a minimum. Version 8 checks the net amount again after rounding fees and tax separately. Version 9 makes the failure rate a percentage added to filament, electricity, printer wear, maintenance and fixed costs: with 5%, those five cost 5% more. Labor and extras are left out of it. An older quote that charges the whole plate still warns when the chance of losing it exceeds 95%. Older quotes retain their calculation until you choose **Reprice with current calculation**. An old rounded price per kg stays as saved.
</details>

<details>
<summary>Why can't I print or export a quote?</summary>

Something the slice did not report (print time, filament weight or usage, a filament price) is saved as unknown, never as zero. You can save such a draft, but it cannot be exported, printed or sent until it is complete. The list under the price says what is missing.

Slice again if any slot lacks a weight or the reported total disagrees with the slot weights. Correct highlighted fields or press Esc to restore the last valid value. A draft saved during an invalid edit keeps the last valid numbers for review. If you reopen it, check them before choosing **Use last valid values**. Give each discount tier a different starting quantity. While thresholds repeat, the estimate excludes discounts.
</details>

<details>
<summary>Will a saved quote change when I change my settings?</summary>

No. A quote keeps its own inputs, plates, prices and currency. Opening it later shows the numbers as saved, even if you changed settings or currency since.

**Use current settings** copies the printers, channel fees and cost defaults into the quote when the currencies agree. Apply them again to take later changes. There is no currency conversion. Printing uses the saved revision, including its number and title. If you left the title blank, the number identifies the quote even when another project is open.

**Try again** retries the same save. If the first request already reached disk, the retry keeps its number.
</details>

<details>
<summary>How do I get the right power for my printer?</summary>

Measure a print with a smart plug: kWh divided by print hours, times 1000, is the average watts. Type that value and it replaces the estimate. Measure a PLA print for **Power with PLA and similar** (also PETG and TPU) and an ABS one for **Power with ABS and similar** (also ASA, PC, nylon and PP). Leave the second empty if you only print the first kind. If you also use a cold bed, at 45 °C or less, enter how much less the printer draws with it, as a percentage.
</details>

<details>
<summary>What does the stock warning count?</summary>

The calculator adds up all uses of each extra across the units sold, the printed plates and the order. For a chosen or linked reel, only that reel's remaining weight counts. Otherwise it pools the active reels for the filament, after allowing for pinned demand. A saved quote keeps its price source, reel choice and local Spoolman server address so reopening can check today's stock. These details stay out of customer documents. When the server changes or the original inventory cannot be verified, check the reels yourself. Nothing is deducted automatically.
</details>

<details>
<summary>What does "may be out of date" miss?</summary>

OrcaSlicer does not say which plate changed, so the tab marks the whole project. It misses mirroring, centring, unsaved setting changes and plates reordered by drag. Slice again after those.
</details>

<details>
<summary>Has it been tested inside OrcaSlicer?</summary>

It is released on Orca Cloud and runs inside OrcaSlicer 2.5 for its subscribers. The automated tests run outside OrcaSlicer: the page and the pricing engine against a mock host, the Python host against a fake `orca` module, Spoolman against a local fake server. How the host finds slices, plates and Spooler's files was checked against OrcaSlicer 2.5.3's source on macOS. A full recorded run of the checklist in [docs/live-run.md](docs/live-run.md) is still to be done.

Known limits:

- G-code parsing for Bambu Lab printers rests on synthetic fixtures, and real Bambu output may differ. The only real fixtures come from a Snapmaker U1.
- Linux and Windows temp-folder paths, printing and the file picker are unverified.
- Plate thumbnails are not shown.
- OrcaSlicer's plugin API has no call to merge or hide tabs, so this tab sits beside the tabs of other plugins (Spooler, U1 Control).
</details>

<details>
<summary>No plates appear. What now?</summary>

Slice a plate in OrcaSlicer, press **Refresh**, or import a sliced `.gcode.3mf`. In `plugin.log`, look for `G-code read failed` (the file could not be read), `slice written outside the temp folder this plugin may read` (the page also says so), `the sliced plate is unknown` or `slicing job complete with no export stashed`.
</details>

<details>
<summary>What do the Spoolman errors mean?</summary>

"Can't reach Spoolman at that address" means the address or network is wrong. "That address answered, but it isn't Spoolman" means a different service answered. "OrcaSlicer didn't allow access to this address. Try again and choose Yes when OrcaSlicer asks." means you answered No to OrcaSlicer's prompt (the first request to a new address asks again on its own, so the prompt appears without a second click). "Spoolman redirected to another address" means you should enter the final address. While Spoolman is offline, filament uses preset prices.
</details>

<details>
<summary>What do the other error messages mean?</summary>

"Couldn't reach OrcaSlicer": the tab lost its connection to the host. Reopen the tab, or restart OrcaSlicer if it repeats. "Details" shows the error.

"Saved ... could not be read, so changes are not being saved": the plugin cannot read `settings.json` or `quotes.json`. Check the file permissions in OrcaSlicer's data folder. The files are not overwritten.

"Some saved settings were invalid and were reset to defaults": a value in `settings.json` failed validation and went back to its default. The notice names the settings.
</details>

## 🌍 Languages

English, Brazilian Portuguese, Spanish, German, Simplified Chinese, Polish, Russian and Italian. With Language set to Auto it follows OrcaSlicer; Settings lets you pick one.

## 🧩 More plugins by bloodf

| | Plugin | What it does | |
|:-:|---|---|---|
| <img src="https://raw.githubusercontent.com/bloodf/orca_organizer/main/assets/orca-cloud/orca_organizer-tile.png" alt="Organizer icon" width="40"> | 🧩 [Organizer](https://github.com/bloodf/orca_organizer) | Arrange parts by their real outline and fill a plate with more copies. | [Install](https://cloud.orcaslicer.com/p/5bf381fd42d4) |
| <img src="https://raw.githubusercontent.com/bloodf/embedder/main/assets/orca-cloud/embedder-tile.png" alt="Embedder icon" width="40"> | 🧲 [Embedder](https://github.com/bloodf/embedder) | Magnet and NFC pockets, with the pause at the right layer. | [Install](https://cloud.orcaslicer.com/p/58222d4f9e52) |
| <img src="assets/orca-cloud/orca_print_calculator-tile.png" alt="Print Calculator icon" width="40"> | 💰 **Print Calculator** · you are here | Price every plate: filament, energy, labour, fees and margin. | |
| <img src="https://raw.githubusercontent.com/bloodf/spooler/main/assets/orca-cloud/spooler-tile.png" alt="Spooler icon" width="40"> | 🧵 [Spooler](https://github.com/bloodf/spooler) | Your Spoolman stock inside OrcaSlicer, with what is left on each spool. | [Install](https://cloud.orcaslicer.com/p/50c35dcbd6f3) |
| <img src="https://raw.githubusercontent.com/bloodf/kobracontrol/main/assets/orca-cloud/kobracontrol-tile.png" alt="Kobra Control icon" width="40"> | 🟣 [Kobra Control](https://github.com/bloodf/kobracontrol) | Run the Anycubic Kobra X from OrcaSlicer over your LAN. | [Install](https://cloud.orcaslicer.com/p/59c786285255) |
| <img src="https://raw.githubusercontent.com/bloodf/u1control/main/assets/orca-cloud/u1control-tile.png" alt="U1 Control icon" width="40"> | 🔵 [U1 Control](https://github.com/bloodf/u1control) | Run the Snapmaker U1 from OrcaSlicer: toolheads, camera, files. | [Install](https://cloud.orcaslicer.com/p/55b8c347d443) |

Each plugin works on its own; installed together they share data where it helps.

## 🤝 Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md). Build, tests and the host contract are in [docs/development.md](docs/development.md), releases in [docs/release.md](docs/release.md), the interface specification in [docs/ux.md](docs/ux.md) and brand rules in [brand/BRAND.md](brand/BRAND.md). Changes per version are in [CHANGELOG.md](CHANGELOG.md).

## 📄 License

MIT. See [LICENSE](LICENSE).

<p align="center"><sub>by bloodf</sub></p>
